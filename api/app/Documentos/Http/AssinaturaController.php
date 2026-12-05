<?php

namespace App\Documentos\Http;

use App\Documentos\Aceite;
use App\Documentos\Arquivos;
use App\Documentos\AssinaturaApp;
use App\Documentos\ConflitoException;
use App\Documentos\Fluxo;
use App\Documentos\Pdf\CarimboIncremental;
use App\Documentos\Pdf\LeitorPdf;
use App\Documentos\Pdf\PdfNaoSuportado;
use App\Documentos\PdfAssinado;
use App\Documentos\Permissoes;
use App\Documentos\VerificadorGovbr;
use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Http\Controllers\Controller;
use App\Models\Colaborador;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Assinatura pelo gov.br (10/11/2026): o colaborador assina o PDF no gov.br e devolve o arquivo;
 * o servidor confere integridade, cadeia ICP-Brasil e CPF antes de aceitar.
 * Assinatura pelo app (reserva): código por e-mail, nome e CPF conferidos, desenho e selfie.
 */
class AssinaturaController extends Controller
{
    /** POST /documentos/{id}/govbr (multipart, campo "arquivo") */
    public function govbr(Request $r, string $id, VerificadorGovbr $verificador, PdfAssinado $comprovante): JsonResponse
    {
        $doc = Documento::find($id);
        $linha = $doc ? Permissoes::destinatario($r->user(), $doc) : null;
        abort_unless($doc && $linha, 404, 'Documento não encontrado.');

        if ($doc->tipo !== 'contrato') {
            return response()->json(['message' => 'Este documento é de ciência: não precisa de assinatura.', 'errors' => ['tipo' => ['Este documento é de ciência: não precisa de assinatura.']]], 422);
        }
        Fluxo::exigirAberto($linha, $doc); // 409 antes de gastar a conferência

        $v = Validator::make($r->all(), ['arquivo' => ['required', 'file', 'max:10240']], [
            'arquivo.required' => 'Escolha o PDF assinado.',
            'arquivo.file' => 'Escolha o PDF assinado.',
            'arquivo.max' => 'O PDF passa de 10 MB.',
        ]);
        $bytes = '';
        $v->after(function ($v) use ($r, &$bytes) {
            $f = $r->file('arquivo');
            if ($f && $f->isValid()) {
                $bytes = (string) file_get_contents($f->getRealPath()); // lido uma vez só
                if (! str_starts_with($bytes, '%PDF-')) {
                    $v->errors()->add('arquivo', 'O arquivo precisa ser um PDF.');
                }
            }
        });
        $v->validate();

        /** @var Colaborador $u */
        $u = $r->user();
        $res = $verificador->verificar($bytes, $this->originalIntegro($doc), (string) $u->cpf);
        if (! $res->ok) {
            Fluxo::registrar($linha, 'govbr_rejeitado', $r, ['motivo' => $res->motivo]);

            return response()->json(['message' => $res->motivo, 'errors' => ['arquivo' => [$res->motivo]]], 422);
        }

        /* caminho único por tentativa: quem perde a corrida não sobrescreve o arquivo de quem ganhou */
        $path = Arquivos::guardar('assinados/'.$doc->id.'/'.$linha->id, 'assinado-govbr-'.Str::uuid().'.pdf', $bytes);
        $hash = hash('sha256', $bytes);
        try {
            Fluxo::concluir($linha, 'assinado', 'govbr', $r, [
                'arquivo_assinado_path' => $path, 'hash_assinado' => $hash,
                'govbr_cpf' => $res->cpf, 'govbr_nome' => $res->nome, 'govbr_assinado_em' => $res->assinadoEm,
            ], 'assinado_govbr', ['hash' => $hash]);
        } catch (\Throwable $e) {
            try {
                Storage::disk('documentos')->delete($path); // só o arquivo desta tentativa
            } catch (\Throwable $ex) {
                Log::warning('Documentos: arquivo da tentativa não apagado', ['path' => $path, 'erro' => $ex->getMessage()]);
            }
            throw $e;
        }

        try {
            $comprovante->comprovante($linha->fresh()); // arquivo separado: o assinado do gov.br não muda; a assinatura já está gravada
        } catch (\Throwable $e) {
            Log::warning('Documentos: comprovante não gerado', ['destinatario' => $linha->id, 'erro' => $e->getMessage()]);
        }

        return response()->json(['situacao' => 'assinado', 'metodo' => 'govbr']);
    }

    /** POST /documentos/{id}/codigo — código de 6 dígitos por e-mail para assinar pelo app (204). */
    public function codigo(Request $r, string $id, AssinaturaApp $app): Response
    {
        [, $linha] = $this->contratoAberto($r, $id);
        /** @var Colaborador $u */
        $u = $r->user();
        if ($semCpf = $this->semCpf($u)) {
            return $semCpf;
        }
        if (! $u->email) {
            return response()->json(['message' => 'Seu cadastro não tem e-mail para receber o código.', 'errors' => ['email' => ['Seu cadastro não tem e-mail para receber o código.']]], 422);
        }
        /* 04/12/2026 (defeito 9): e-mail que não saiu vira erro claro, em vez de "código enviado" */
        if (! $app->enviarCodigo($linha, $r)) {
            $msg = 'Não conseguimos enviar o código por e-mail agora. Tente de novo em alguns minutos.';

            return response()->json(['message' => $msg, 'errors' => ['email' => [$msg]]], 503);
        }

        return response()->noContent();
    }

    /** POST /documentos/{id}/assinar-app (multipart: codigo, nome, cpf digitado, aceite_versao, desenho PNG, selfie JPEG/PNG) */
    public function assinarApp(Request $r, string $id, AssinaturaApp $app, PdfAssinado $pdf): JsonResponse
    {
        [$doc, $linha] = $this->contratoAberto($r, $id);
        /** @var Colaborador $u */
        $u = $r->user();
        if ($semCpf = $this->semCpf($u)) {
            return $semCpf;
        }

        $v = Validator::make($r->all(), [
            'codigo' => ['required', 'string'],
            'nome' => ['required', 'string', 'max:200'],
            'cpf' => ['required', 'string', 'max:20'],
            'aceite_versao' => ['required', 'string', 'max:40'],
            'desenho' => ['required', 'file', 'max:500'],   // 500 KB
            'selfie' => ['required', 'file', 'max:5120'],   // 5 MB
        ], [
            'codigo.required' => 'Digite o código que chegou por e-mail.',
            'nome.required' => 'Confirme seu nome completo.',
            'cpf.required' => 'Digite seu CPF.',
            'aceite_versao.required' => 'Marque "Li e concordo" para assinar.',
            'desenho.required' => 'Desenhe sua assinatura.',
            'desenho.file' => 'Desenhe sua assinatura.',
            'desenho.max' => 'O desenho passa de 500 KB.',
            'selfie.required' => 'Tire a selfie.',
            'selfie.file' => 'Tire a selfie.',
            'selfie.max' => 'A selfie passa de 5 MB.',
        ]);
        $desenho = '';
        $selfie = '';
        $v->after(function ($v) use ($r, $u, $app, &$desenho, &$selfie) {
            if ($r->filled('nome') && ! AssinaturaApp::mesmoNome($r->input('nome'), $u->nome)) {
                $v->errors()->add('nome', 'O nome não confere com o seu cadastro.');
            }
            if ($r->filled('cpf') && ! AssinaturaApp::mesmoCpf($u->cpf, $r->input('cpf'))) {
                $v->errors()->add('cpf', 'O CPF não confere com o seu cadastro.');
            }
            /* só a versão vigente do texto de aceite: se o texto mudou, a pessoa precisa ler de novo */
            if ($r->filled('aceite_versao') && ! hash_equals(Aceite::versao(), (string) $r->input('aceite_versao'))) {
                $v->errors()->add('aceite_versao', 'O texto de aceite mudou. Atualize a tela, leia de novo e marque "Li e concordo".');
            }
            $f = $r->file('desenho');
            if ($f && $f->isValid() && ! $v->errors()->has('desenho')) {
                $desenho = (string) file_get_contents($f->getRealPath());
                if (! $app->desenhoValido($desenho)) {
                    $v->errors()->add('desenho', 'A assinatura está em branco ou com poucos traços. Desenhe de novo.');
                }
            }
            $f = $r->file('selfie');
            if ($f && $f->isValid() && ! $v->errors()->has('selfie')) {
                $bruta = (string) file_get_contents($f->getRealPath());
                $info = @getimagesizefromstring($bruta) ?: [0, 0, null];
                $tipo = $info[2] ?? null;
                $ok = ($tipo === IMAGETYPE_JPEG && str_starts_with($bruta, "\xFF\xD8\xFF"))
                    || ($tipo === IMAGETYPE_PNG && str_starts_with($bruta, "\x89PNG"));
                if (! $ok) {
                    $v->errors()->add('selfie', 'A selfie precisa ser uma foto JPEG ou PNG.');
                } elseif (! AssinaturaApp::selfieCabe((int) $info[0], (int) $info[1])) {
                    /* conferido ANTES de o GD decodificar: imagem enorme estouraria a memória */
                    $v->errors()->add('selfie', 'A selfie passa de 4096 px por lado ou de 12 megapixels.');
                } elseif (($selfie = (string) $app->reduzirSelfie($bruta)) === '') {
                    $v->errors()->add('selfie', 'Não foi possível ler a selfie. Tire de novo.');
                }
            }
        });
        $v->validate();
        $original = $this->originalIntegro($doc); // 409 antes de gastar o código
        /* 13/11/2026: o LeitorPdf abre o original ANTES de gastar o código. Um PDF que derrubasse o processo
           (memória) cairia aqui, com o código ainda valendo; ilegível só vira "não proíbe" (segue a cascata). */
        $proibe = $this->proibeAlteracoes($original);

        if (! $app->conferirCodigo($linha, trim((string) $r->input('codigo')))) {
            $msg = 'Código errado, vencido ou já usado. Peça um novo código.';

            return response()->json(['message' => $msg, 'errors' => ['codigo' => [$msg]]], 422);
        }

        /* arquivos com nome único por tentativa: quem perde a corrida não sobrescreve os de quem ganhou */
        $pasta = 'assinados/'.$doc->id.'/'.$linha->id;
        $criados = [];
        try {
            $criados[] = $pathDesenho = Arquivos::guardar($pasta, 'desenho-'.Str::uuid().'.png', $desenho);
            $criados[] = $pathSelfie = Arquivos::guardar($pasta, 'selfie-'.Str::uuid().'.jpg', $selfie); // já reduzida, em JPEG e sem EXIF

            $agora = now('America/Sao_Paulo');
            $dados = [
                'nome' => (string) $u->nome, 'cpf' => (string) DocumentoController::mascararCpf($u->cpf), 'data' => $agora->format('d/m/Y H:i'),
            ];
            $pathAssinado = null;
            $hash = null;

            /* 13/11/2026: primeiro o carimbo INCREMENTAL (acrescenta ao fim do original, sem reescrever nada: as
               assinaturas digitais que já estão no PDF seguem válidas e o desenho vai no local que quem enviou
               escolheu). Parte sempre do original, nunca da cópia de outro destinatário. O comprovante vai separado
               (como no gov.br), não junto ao arquivo. */
            /* a classe só tem método estático (construtor privado): o container só entrega o que alguém registrou (o teste troca por um falso) */
            $carimbador = app()->bound(CarimboIncremental::class) ? app(CarimboIncremental::class) : CarimboIncremental::class;
            $incremental = [$carimbador, 'carimbar']($original, $desenho, $dados, $doc->localAssinatura());
            if ($incremental !== null) {
                $criados[] = $pathAssinado = Arquivos::guardar($pasta, 'assinado-app-'.Str::uuid().'.pdf', $incremental);
                $hash = hash('sha256', $incremental);
            } elseif (! $proibe && ! str_contains($original, '/ByteRange')) {
                /* o incremental não leu o PDF: caminho de antes (FPDI reescreve as páginas e junta o comprovante).
                   13/11/2026: original com /ByteRange (assinatura digital) nunca é regravado pelo FPDI, que a
                   destruiria: vai direto para a folha anexa. */
                $carimbado = $pdf->carimbar($original, $desenho, $dados);
                if ($carimbado !== null) {
                    try {
                        /* comprovante anexado ao fim do carimbado (o separado, com o hash deste arquivo, sai depois) */
                        $previa = (clone $linha)->forceFill(['situacao' => 'assinado', 'metodo' => 'app', 'carimbado' => true, 'concluido_em' => $agora]);
                        $final = $pdf->juntar($carimbado, $pdf->gerar($previa, $desenho, $selfie, true, Aceite::registro()));
                        $criados[] = $pathAssinado = Arquivos::guardar($pasta, 'assinado-app-'.Str::uuid().'.pdf', $final);
                        $hash = hash('sha256', $final);
                    } catch (\Throwable $e) {
                        Log::warning('Documentos: cópia carimbada não montada', ['destinatario' => $linha->id, 'erro' => $e->getMessage()]);
                        $pathAssinado = null;
                        $hash = null;
                    }
                }
            }
            /* PDF com assinatura digital (que proíbe alterações ou não) e sem incremental: reescrever pelo FPDI
               derrubaria a assinatura dele; fica só a folha anexa (comprovante), sem cópia carimbada. */

            Fluxo::concluir($linha, 'assinado', 'app', $r, [
                'assinatura_desenho_path' => $pathDesenho, 'selfie_path' => $pathSelfie,
                'carimbado' => $pathAssinado !== null, 'arquivo_assinado_path' => $pathAssinado, 'hash_assinado' => $hash,
            ], 'assinado_app', ['carimbado' => $pathAssinado !== null, 'hash' => $hash] + Aceite::registro());
        } catch (\Throwable $e) {
            foreach ($criados as $p) {
                try {
                    Storage::disk('documentos')->delete($p); // só os arquivos desta tentativa
                } catch (\Throwable $ex) {
                    Log::warning('Documentos: arquivo da tentativa não apagado', ['path' => $p, 'erro' => $ex->getMessage()]);
                }
            }
            throw $e;
        }

        try {
            $pdf->comprovante($linha->fresh()); // a assinatura já está gravada
        } catch (\Throwable $e) {
            Log::warning('Documentos: comprovante não gerado', ['destinatario' => $linha->id, 'erro' => $e->getMessage()]);
        }

        return response()->json(['situacao' => 'assinado', 'metodo' => 'app', 'carimbado' => $pathAssinado !== null]);
    }

    /** O PDF tem assinatura que proíbe alterações? Se o leitor não entende o arquivo, não proíbe (segue o FPDI de antes). */
    private function proibeAlteracoes(string $original): bool
    {
        try {
            return LeitorPdf::abrir($original)->proibeAlteracoes();
        } catch (PdfNaoSuportado) {
            return false;
        }
    }

    /**
     * Bytes do original, conferidos contra o hash gravado no envio. Se o arquivo do disco mudou,
     * ninguém assina por cima: 409 e log de erro (a contabilidade precisa reenviar).
     *
     * @throws ConflitoException
     */
    private function originalIntegro(Documento $doc): string
    {
        $original = Arquivos::bytes($doc->arquivo_original_path);
        if (! hash_equals((string) $doc->hash_original, hash('sha256', $original))) {
            Log::error('Documentos: original diferente do hash gravado no envio', ['documento' => $doc->id, 'path' => $doc->arquivo_original_path]);

            throw new ConflitoException('O arquivo original foi alterado; avise a contabilidade.');
        }

        return $original;
    }

    /** Cadastro sem CPF de 11 dígitos não assina pelo app (mesma mensagem do gov.br). */
    private function semCpf(Colaborador $u): ?JsonResponse
    {
        if (strlen((string) preg_replace('/\D/', '', (string) $u->cpf)) === 11) {
            return null;
        }

        return response()->json(['message' => VerificadorGovbr::SEM_CPF, 'errors' => ['cpf' => [VerificadorGovbr::SEM_CPF]]], 422);
    }

    /** Contrato do colaborador logado que ainda aceita assinatura (404 de outra pessoa, 422 ciência, 409 fechado). @return array{0: Documento, 1: DocumentoDestinatario} */
    private function contratoAberto(Request $r, string $id): array
    {
        $doc = Documento::find($id);
        $linha = $doc ? Permissoes::destinatario($r->user(), $doc) : null;
        abort_unless($doc && $linha, 404, 'Documento não encontrado.');
        if ($doc->tipo !== 'contrato') {
            throw ValidationException::withMessages(['tipo' => 'Este documento é de ciência: não precisa de assinatura.']);
        }
        Fluxo::exigirAberto($linha, $doc);

        return [$doc, $linha];
    }
}
