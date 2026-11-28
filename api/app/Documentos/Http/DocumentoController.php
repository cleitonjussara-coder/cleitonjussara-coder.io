<?php

namespace App\Documentos\Http;

use App\Documentos\Aceite;
use App\Documentos\Arquivos;
use App\Documentos\ConflitoException;
use App\Documentos\Fluxo;
use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Notificador;
use App\Documentos\Pdf\LeitorPdf;
use App\Documentos\Permissoes;
use App\Http\Controllers\Controller;
use App\Models\Colaborador;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Documentos e Avisos (10/11/2026): envio (contabilidade/gestor/admin), lista e detalhe.
 * Colaborador só enxerga o que foi enviado a ele; documento de outra pessoa responde 404, não 403.
 */
class DocumentoController extends Controller
{
    use ExigeMotivo;

    /** POST /documentos (multipart) */
    public function store(Request $r, Notificador $notificador): JsonResponse
    {
        $u = $r->user();
        abort_unless(Permissoes::podeEnviar($u), 403, 'Só a contabilidade e a gestão enviam documentos.');

        $entrada = $r->all();
        if ($r->input('tipo') !== 'contrato') {
            $entrada = array_diff_key($entrada, array_flip(self::CAMPOS_LOCAL)); // ciência não tem assinatura: local ignorado (13/11/2026)
        }
        $v = Validator::make($entrada, [
            'arquivo' => ['required', 'file', 'max:10240'], // 10 MB (em KB)
            'tipo' => ['required', 'in:contrato,ciencia'],
            'titulo' => ['required', 'string', 'max:120'],
            'descricao' => ['nullable', 'string', 'max:2000'],
            'competencia' => ['nullable', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
            'destinatarios' => ['nullable', 'array', 'max:500'],
            'destinatarios.*' => ['string', 'max:36'],
            'todos' => ['nullable', 'boolean'],
            /* local da assinatura (13/11/2026): só vale em contrato; tudo ou nada, conferido no after() */
            'assinatura_pagina' => ['nullable', 'integer', 'min:1', 'max:65535'],
            'assinatura_x' => ['nullable', 'numeric', 'between:0,1'],
            'assinatura_y' => ['nullable', 'numeric', 'between:0,1'],
            'assinatura_largura' => ['nullable', 'numeric', 'between:0,1'],
            'assinatura_altura' => ['nullable', 'numeric', 'between:0,1'],
        ], [
            'assinatura_pagina.integer' => 'A página da assinatura deve ser um número inteiro.',
            'assinatura_pagina.min' => 'A página da assinatura deve ser 1 ou maior.',
            'assinatura_x.between' => 'O local da assinatura precisa ficar dentro da página.',
            'assinatura_y.between' => 'O local da assinatura precisa ficar dentro da página.',
            'assinatura_largura.between' => 'O local da assinatura precisa ficar dentro da página.',
            'assinatura_altura.between' => 'O local da assinatura precisa ficar dentro da página.',
            'arquivo.required' => 'Escolha o arquivo PDF.',
            'arquivo.max' => 'O PDF passa de 10 MB.',
            'tipo.in' => 'O tipo deve ser contrato ou ciência.',
            'titulo.required' => 'Informe o título.',
            'titulo.max' => 'O título passa de 120 caracteres.',
            'competencia.regex' => 'A competência deve ser AAAA-MM.',
        ]);
        $localIlegivel = false;   // 13/11/2026: local marcado num PDF que o LeitorPdf não lê
        $v->after(function ($v) use ($r, &$localIlegivel) {
            $f = $r->file('arquivo');
            if ($f && $f->isValid() && ! str_starts_with((string) @file_get_contents($f->getRealPath(), false, null, 0, 5), '%PDF-')) {
                $v->errors()->add('arquivo', 'O arquivo precisa ser um PDF.');
            }
            if (! $r->boolean('todos') && ! $r->filled('destinatarios')) {
                $v->errors()->add('destinatarios', 'Escolha quem vai receber, ou marque todos.');
            }
            if ($r->input('tipo') === 'contrato' && $f && $f->isValid() && ! $v->errors()->hasAny(self::CAMPOS_LOCAL)) {
                $localIlegivel = $this->conferirLocal($v, $r, $f);
            }
        });
        $d = $v->validate();

        $pessoas = $r->boolean('todos')
            ? Colaborador::where('ativo', true)->get()
            : Colaborador::whereIn('id', array_unique($d['destinatarios']))->get();
        $pessoas = $pessoas->filter(fn (Colaborador $c) => Permissoes::podeReceber($c))->values();
        if (! $r->boolean('todos') && $pessoas->count() !== count(array_unique($d['destinatarios']))) {
            return response()->json(['message' => 'Há destinatário inválido, inativo, pendente de confirmação ou da contabilidade.', 'errors' => ['destinatarios' => ['Há destinatário inválido, inativo, pendente de confirmação ou da contabilidade.']]], 422);
        }
        if ($pessoas->isEmpty()) {
            return response()->json(['message' => 'Nenhum destinatário elegível.', 'errors' => ['destinatarios' => ['Nenhum destinatário elegível.']]], 422);
        }

        $agora = now('America/Sao_Paulo');
        $local = $d['tipo'] === 'contrato' && ! $localIlegivel ? $this->localDoRequest($r) : null; // ciência não tem assinatura: campos ignorados
        $doc = new Documento([
            'id' => (string) Str::uuid(), 'tipo' => $d['tipo'], 'titulo' => trim($d['titulo']),
            'descricao' => $d['descricao'] ?? null, 'competencia' => $d['competencia'] ?? null,
            'arquivo_original_path' => '', 'hash_original' => '', 'enviado_por' => $u->id, 'enviado_em' => $agora,
            'assinatura_pagina' => $local['pagina'] ?? null, 'assinatura_x' => $local['x'] ?? null, 'assinatura_y' => $local['y'] ?? null,
            'assinatura_largura' => $local['largura'] ?? null, 'assinatura_altura' => $local['altura'] ?? null,
        ]);
        $arq = Arquivos::guardarOriginal($doc, $r->file('arquivo'));
        $doc->arquivo_original_path = $arq['path'];
        $doc->hash_original = $arq['hash'];

        $linhas = DB::transaction(function () use ($doc, $pessoas) {
            $doc->save();

            return $pessoas->map(fn (Colaborador $c) => DocumentoDestinatario::create([
                'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $c->id, 'situacao' => 'enviado',
            ]));
        });

        /* depois da resposta (defer): a Locaweb não tem worker, e muita gente + Resend lento estouraria o proxy (504) */
        \Illuminate\Support\defer(function () use ($linhas, $notificador) {
            @set_time_limit(0); ignore_user_abort(true);   // 13/11/2026: a lista pode demorar mais que o limite do PHP
            foreach ($linhas as $linha) {
                $notificador->documentoNovo($linha); // nunca lança
            }
        });

        $saida = ['documento' => $this->formatar($doc->fresh(), $u, true)];
        if ($localIlegivel) {
            /* 13/11/2026: o local foi descartado (gravado null); o carimbo vai no rodapé da última página */
            $saida['aviso_local'] = 'Não foi possível usar o local marcado neste PDF. A assinatura vai no fim da última página.';
        }

        return response()->json($saida, 201);
    }

    private const CAMPOS_LOCAL = ['assinatura_pagina', 'assinatura_x', 'assinatura_y', 'assinatura_largura', 'assinatura_altura'];

    /**
     * Local escolhido no envio (13/11/2026): os 5 campos ou nenhum; retângulo inteiro dentro da página; página existente.
     * Devolve true quando veio local completo e válido mas o LeitorPdf não lê o PDF: o envio segue, sem o local, com aviso.
     */
    private function conferirLocal($v, Request $r, $arquivo): bool
    {
        $preenchidos = array_filter(self::CAMPOS_LOCAL, fn ($c) => $r->filled($c));
        if (! $preenchidos) {
            return false;
        }
        if (count($preenchidos) !== count(self::CAMPOS_LOCAL)) {
            $v->errors()->add('assinatura_pagina', 'Informe o local da assinatura completo (página, posição e tamanho) ou nenhum.');

            return false;
        }
        $l = $this->localDoRequest($r);
        $tol = 1e-6;
        if ($l['largura'] <= 0 || $l['altura'] <= 0 || $l['x'] + $l['largura'] > 1 + $tol || $l['y'] + $l['altura'] > 1 + $tol) {
            $v->errors()->add('assinatura_pagina', 'O local da assinatura precisa ficar inteiro dentro da página.');

            return false;
        }
        /* se o leitor entende o PDF, a página tem de existir; se não entende, o local não serve (o carimbo cairá no rodapé) */
        try {
            $paginas = LeitorPdf::abrir((string) file_get_contents($arquivo->getRealPath()))->paginas();
        } catch (\Throwable) {
            return true;
        }
        if ($l['pagina'] > $paginas) {
            $v->errors()->add('assinatura_pagina', "O PDF tem só {$paginas} página(s); a assinatura está na página {$l['pagina']}.");
        }

        return false;
    }

    /** @return array{pagina:int, x:float, y:float, largura:float, altura:float}|null */
    private function localDoRequest(Request $r): ?array
    {
        foreach (self::CAMPOS_LOCAL as $c) {
            if (! $r->filled($c)) {
                return null;
            }
        }

        return [
            'pagina' => (int) $r->input('assinatura_pagina'), 'x' => (float) $r->input('assinatura_x'), 'y' => (float) $r->input('assinatura_y'),
            'largura' => (float) $r->input('assinatura_largura'), 'altura' => (float) $r->input('assinatura_altura'),
        ];
    }

    /** GET /documentos?tipo=&situacao=&competencia=&colaborador_id= */
    public function index(Request $r): JsonResponse
    {
        $u = $r->user();
        $q = Documento::query()->orderByDesc('enviado_em');

        if (Permissoes::podeEnviar($u)) {
            /* folha de pagamento (28/11/2026): o que não pede assinatura vive só na pasta; apagado some para o contador */
            $q->where('tipo', '!=', 'arquivo');
            if (! Permissoes::podeApagarDaFolha($u)) {
                $q->where(fn ($x) => $x->whereNull('categoria')->orWhereNull('cancelado_em'));
            }
            if ($r->filled('tipo')) {
                $q->where('tipo', $r->query('tipo'));
            }
            if ($r->filled('competencia')) {
                $q->where('competencia', $r->query('competencia'));
            }
            /* colaborador_id e situacao valem para a MESMA pessoa: uma subquery só */
            if ($r->filled('colaborador_id') || $r->filled('situacao')) {
                $sub = DocumentoDestinatario::query()->select('documento_id');
                if ($r->filled('colaborador_id')) {
                    $sub->where('colaborador_id', $r->query('colaborador_id'));
                }
                if ($r->filled('situacao')) {
                    $sub->whereIn('situacao', $r->query('situacao') === 'concluido' ? ['assinado', 'ciente'] : [$r->query('situacao')]);
                }
                $q->whereIn('id', $sub);
            }
        } else {
            /* cancelado some da lista do colaborador (continua no painel de quem envia) */
            $q->whereNull('cancelado_em')
                ->whereIn('id', DocumentoDestinatario::where('colaborador_id', $u->id)->select('documento_id'));
            if ($r->filled('tipo')) {
                $q->where('tipo', $r->query('tipo'));
            }
        }

        $docs = $q->with('destinatarios')->limit(500)->get();

        return response()->json(['documentos' => $docs->map(fn (Documento $d) => $this->formatar($d, $u, false))->values()]);
    }

    /** GET /documentos/{id} */
    public function show(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        $doc = Documento::with('destinatarios')->find($id);
        abort_unless($doc && ! Permissoes::escondido($u, $doc), 404, 'Documento não encontrado.');
        if (! Permissoes::podeEnviar($u)) {
            abort_unless(Permissoes::destinatario($u, $doc) && ! $doc->cancelado_em, 404, 'Documento não encontrado.');
        }

        return response()->json(['documento' => $this->formatar($doc, $u, true)]);
    }

    /**
     * GET /documentos/{id}/arquivo?qual=original|assinado[&colaborador_id=] — link temporário do PDF.
     * É a abertura real do documento: quando o dono abre o original, vira "visualizado".
     */
    public function arquivo(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        $doc = Documento::find($id);
        abort_unless($doc && ! Permissoes::escondido($u, $doc), 404, 'Documento não encontrado.');
        $qual = $r->query('qual', 'original');
        abort_unless(in_array($qual, ['original', 'assinado'], true), 422, 'Escolha original ou assinado.');

        [$linha, $dono] = $this->linhaPedida($r, $doc);

        if ($qual === 'assinado') {
            abort_unless($linha && $linha->arquivo_assinado_path, 404, 'Ainda não há arquivo assinado.');
            $path = $linha->arquivo_assinado_path;
        } else {
            $path = $doc->arquivo_original_path;
            if ($dono) {
                Fluxo::visualizar($linha, $r);
            }
        }

        return response()->json(['url' => Arquivos::link($path)]);
    }

    /** GET /documentos/{id}/comprovante[?colaborador_id=] — link temporário do comprovante; 404 enquanto não houver. */
    public function comprovante(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        $doc = Documento::find($id);
        abort_unless($doc && ! Permissoes::escondido($u, $doc), 404, 'Documento não encontrado.');

        [$linha] = $this->linhaPedida($r, $doc);
        abort_unless($linha, 404, 'Destinatário não encontrado.');
        abort_unless($linha->comprovante_path, 404, 'Ainda não há comprovante.');

        return response()->json(['url' => Arquivos::link($linha->comprovante_path)]);
    }

    /** POST /documentos/{id}/ciente — só tipo ciência, depois de abrir o PDF. */
    public function ciente(Request $r, string $id): JsonResponse
    {
        [$doc, $linha] = $this->meuDocumento($r, $id);
        if ($doc->tipo !== 'ciencia') {
            return response()->json(['message' => 'Contrato exige assinatura, não ciência.', 'errors' => ['tipo' => ['Contrato exige assinatura, não ciência.']]], 422);
        }
        Fluxo::concluir($linha, 'ciente', 'ciencia', $r);

        return response()->json(['documento' => $this->formatar($doc->fresh('destinatarios'), $r->user(), true)]);
    }

    /** POST /documentos/{id}/recusar {motivo} — vale para contrato e ciência. */
    public function recusar(Request $r, string $id): JsonResponse
    {
        [$doc, $linha] = $this->meuDocumento($r, $id);
        $motivo = $this->motivoObrigatorio($r, 'Conte o motivo da recusa.');
        Fluxo::concluir($linha, 'recusado', null, $r, ['recusa_motivo' => $motivo]);

        return response()->json(['documento' => $this->formatar($doc->fresh('destinatarios'), $r->user(), true)]);
    }

    /** POST /documentos/{id}/lembrar [{colaborador_id}] — só a gestão; só pendentes; no máximo 1 vez a cada 12 h por pessoa. */
    public function lembrar(Request $r, string $id, Notificador $notificador): JsonResponse
    {
        abort_unless(Permissoes::podeEnviar($r->user()), 403, 'Só a contabilidade e a gestão mandam lembrete.');
        $doc = Documento::find($id);
        abort_unless($doc, 404, 'Documento não encontrado.');
        if ($doc->cancelado_em) {
            throw new ConflitoException('Este documento foi cancelado.');
        }

        $q = DocumentoDestinatario::where('documento_id', $doc->id)->whereIn('situacao', ['enviado', 'visualizado'])
            ->whereIn('colaborador_id', Colaborador::where('ativo', true)->select('id')); // inativo não recebe lembrete nem conta;
        if ($r->filled('colaborador_id')) {
            $q->where('colaborador_id', $r->input('colaborador_id'));
        }
        $enviados = 0;
        $ignorados = 0;
        $avisar = [];
        foreach ($q->get() as $linha) {
            /* 13/11/2026: quem perdeu o acesso ao módulo (rebaixado no piloto) não é avisado nem contado */
            $quem = Colaborador::find($linha->colaborador_id);
            if (! $quem || ! Permissoes::podeVerModulo($quem)) {
                $ignorados++;

                continue;
            }
            $agora = now('America/Sao_Paulo');
            $ok = DB::transaction(function () use ($linha, $agora, $r) {
                $x = DocumentoDestinatario::lockForUpdate()->find($linha->id);
                if (! $x || ! in_array($x->situacao, ['enviado', 'visualizado'], true)
                    || ($x->ultimo_lembrete_em && $x->ultimo_lembrete_em->format('Y-m-d H:i:s') > $agora->copy()->subHours(12)->format('Y-m-d H:i:s'))) {
                    return false;
                }
                $x->forceFill(['lembretes' => (int) $x->lembretes + 1, 'ultimo_lembrete_em' => $agora])->save();
                Fluxo::registrar($x, 'lembrete', $r);

                return $x;
            });
            if ($ok) {
                $avisar[] = $ok;
                $enviados++;
            } else {
                $ignorados++;
            }
        }

        \Illuminate\Support\defer(function () use ($avisar, $notificador) {
            @set_time_limit(0); ignore_user_abort(true);
            foreach ($avisar as $ok) {
                $notificador->lembrete($ok); // nunca lança
            }
        });

        return response()->json(['enviados' => $enviados, 'ignorados' => $ignorados]);
    }

    /** POST /documentos/{id}/cancelar {motivo} — nada é apagado: só marca como cancelado. */
    public function cancelar(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless(Permissoes::podeEnviar($u), 403, 'Só a contabilidade e a gestão cancelam documentos.');
        $motivo = $this->motivoObrigatorio($r, 'Informe o motivo do cancelamento.');

        DB::transaction(function () use ($id, $u, $motivo, $r) {
            $doc = Documento::lockForUpdate()->find($id);
            abort_unless($doc, 404, 'Documento não encontrado.');
            abort_if($doc->categoria && ! Permissoes::podeApagarDaFolha($u), 403, 'Só a gestão apaga documentos da folha de pagamento.');
            if ($doc->cancelado_em) {
                throw new ConflitoException('Este documento já foi cancelado.');
            }
            $doc->forceFill(['cancelado_em' => now('America/Sao_Paulo'), 'cancelado_por' => $u->id, 'cancelado_motivo' => $motivo])->save();
            foreach ($doc->destinatarios as $linha) {
                Fluxo::registrar($linha, 'cancelado', $r, ['motivo' => $motivo]);
            }
        });

        return response()->json(['documento' => $this->formatar(Documento::with('destinatarios')->find($id), $u, true)]);
    }

    /**
     * Linha pedida em arquivo/comprovante e se quem pede é o dono dela.
     * Gestão com colaborador_id: acompanhamento da linha daquela pessoa (não é dono, nada muda).
     * Gestão sem colaborador_id: a própria linha, quando ela também é destinatária (todos=1) — trata como dona.
     * Colaborador: só a própria linha; documento de outra pessoa ou cancelado = 404.
     *
     * @return array{0: ?DocumentoDestinatario, 1: bool}
     */
    private function linhaPedida(Request $r, Documento $doc): array
    {
        $u = $r->user();
        if (Permissoes::podeEnviar($u) && $r->filled('colaborador_id')) {
            $linha = DocumentoDestinatario::where('documento_id', $doc->id)->where('colaborador_id', $r->query('colaborador_id'))->first();
            abort_unless($linha, 404, 'Destinatário não encontrado.');

            return [$linha, false];
        }
        $linha = Permissoes::destinatario($u, $doc);
        if (Permissoes::podeEnviar($u)) {
            return [$linha, $linha !== null && ! $doc->cancelado_em];
        }
        abort_unless($linha && ! $doc->cancelado_em, 404, 'Documento não encontrado.');

        return [$linha, true];
    }

    /** Documento + linha do colaborador logado; documento de outra pessoa = 404. @return array{0: Documento, 1: DocumentoDestinatario} */
    private function meuDocumento(Request $r, string $id): array
    {
        $doc = Documento::find($id);
        $linha = $doc ? Permissoes::destinatario($r->user(), $doc) : null;
        abort_unless($doc && $linha, 404, 'Documento não encontrado.');

        return [$doc, $linha];
    }

    /** GET /documentos/arquivo/{path} — link assinado (a assinatura é a autorização; fica fora do login). */
    public function baixar(Request $r, string $path): StreamedResponse
    {
        abort_unless($r->hasValidSignature(), 403, 'Link inválido ou vencido.');
        abort_if(str_contains($path, '..') || str_starts_with($path, '/'), 404);
        $disco = Storage::disk('documentos');
        abort_unless($disco->exists($path), 404, 'Arquivo não encontrado.');

        return $disco->response($path, basename($path), ['Content-Type' => $this->tipoDe($path)], 'inline');
    }

    private function tipoDe(string $path): string
    {
        return match (strtolower(pathinfo($path, PATHINFO_EXTENSION))) {
            'png' => 'image/png',
            'jpg', 'jpeg' => 'image/jpeg',
            default => 'application/pdf',
        };
    }

    /** Documento para o app: quem envia vê todos os destinatários e os contadores; o colaborador, só a própria linha. */
    private function formatar(Documento $d, Colaborador $u, bool $detalhe): array
    {
        $gestao = Permissoes::podeEnviar($u);
        $dest = $d->destinatarios;
        $out = [
            'id' => $d->id, 'tipo' => $d->tipo, 'titulo' => $d->titulo, 'descricao' => $d->descricao,
            'categoria' => $d->categoria, // folha de pagamento (28/11/2026)
            'competencia' => $d->competencia, 'hash_original' => $d->hash_original,
            'enviado_por' => $d->enviado_por, 'enviado_em' => $d->enviado_em?->format('d/m/Y H:i'),
            'cancelado_em' => $d->cancelado_em?->format('d/m/Y H:i'), 'cancelado_motivo' => $d->cancelado_motivo,
        ];

        /* local da assinatura escolhido no envio (13/11/2026); null = rodapé da última página */
        $out['local_assinatura'] = $d->localAssinatura();

        /* quem recebe vê a própria situação já na lista (a tela mostra "Para assinar", "Assinado"…) */
        if ($minha = $dest->firstWhere('colaborador_id', $u->id)) {
            $out['minha_situacao'] = $minha->situacao;
        }

        if ($gestao) {
            $conta = fn (array $sits) => $dest->whereIn('situacao', $sits)->count();
            $out += [
                'enviados' => $conta(['enviado']), 'visualizados' => $conta(['visualizado']),
                'concluidos' => $conta(['assinado', 'ciente']), 'recusados' => $conta(['recusado']),
            ];
        }

        if ($detalhe) {
            /* o colaborador só chega ao PDF por GET /{id}/arquivo (que marca "visualizado") */
            if ($gestao) {
                $out['arquivo_url'] = Arquivos::link($d->arquivo_original_path);
            }
            if ($d->tipo === 'contrato') {
                $out['aceite_app'] = Aceite::paraTela(); // texto que a pessoa aceita ao assinar pelo app
            }
            $linhas = $gestao ? $dest : $dest->where('colaborador_id', $u->id);
            $nomes = Colaborador::whereIn('id', $linhas->pluck('colaborador_id'))->get()->keyBy('id');
            $out['destinatarios'] = $linhas->map(function (DocumentoDestinatario $x) use ($nomes) {
                $c = $nomes->get($x->colaborador_id);

                return [
                    'id' => $x->id, 'colaborador_id' => $x->colaborador_id, 'nome' => $c?->nome,
                    'cpf' => self::mascararCpf($c?->cpf), 'ativo' => (bool) ($c?->ativo),
                    'situacao' => $x->situacao, 'metodo' => $x->metodo, 'recusa_motivo' => $x->recusa_motivo,
                    /* assinatura pelo app: carimbado=false quando o PDF não pôde ser carimbado (fica só a folha anexa, no comprovante) */
                    'carimbado' => $x->carimbado, 'tem_assinado' => (bool) $x->arquivo_assinado_path,
                    'visualizado_em' => $x->visualizado_em?->format('d/m/Y H:i'),
                    'concluido_em' => $x->concluido_em?->format('d/m/Y H:i'),
                    'lembretes' => (int) $x->lembretes,
                    'ultimo_lembrete_em' => $x->ultimo_lembrete_em?->format('d/m/Y H:i'),
                ];
            })->values()->all();
        }

        return $out;
    }

    /** 12345678909 → ***.456.789-** */
    public static function mascararCpf(?string $cpf): ?string
    {
        $n = preg_replace('/\D/', '', (string) $cpf);

        return strlen($n) === 11 ? '***.'.substr($n, 3, 3).'.'.substr($n, 6, 3).'-**' : null;
    }
}
