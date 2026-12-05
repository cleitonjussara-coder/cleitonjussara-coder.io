<?php

namespace App\Documentos\Http;

use App\Documentos\Arquivos;
use App\Documentos\Fluxo;
use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Notificador;
use App\Documentos\Permissoes;
use App\Http\Controllers\Controller;
use App\Models\Colaborador;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Folha de pagamento por colaborador (28/11/2026): a pasta dentro de Arquivos.
 * Quem vê e envia: gestor, admin e contador (Permissoes::podeEnviar). O colaborador nunca vê a pasta; quando o envio
 * pede assinatura ele vira destinatário e enxerga só aquele documento, pelo fluxo normal do módulo.
 */
class FolhaController extends Controller
{
    public const CATEGORIAS = [
        'holerite' => 'Holerite', 'comprovante' => 'Comprovante de pagamento', 'ferias' => 'Férias',
        'decimo' => '13º salário', 'rescisao' => 'Rescisão', 'outro' => 'Outro',
    ];

    private const MESES = [1 => 'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

    /** GET /documentos/folha?colaborador_id=&ano= */
    public function index(Request $r): JsonResponse
    {
        [$dono, $ano] = $this->pasta($r);
        $docs = $this->doAno($dono, $ano);
        [$apagados, $itens] = $docs->partition(fn (Documento $d) => $d->cancelado_em !== null);
        $nomes = Colaborador::whereIn('id', $docs->pluck('enviado_por')->unique())->pluck('nome', 'id');
        $fmt = fn (Documento $d) => $this->item($d, $nomes[$d->enviado_por] ?? null);
        $apaga = Permissoes::podeApagarDaFolha($r->user());

        return response()->json([
            'itens' => $itens->map($fmt)->values(),
            /* só quem apaga vê o que foi apagado */
            'apagados' => $apaga ? $apagados->map($fmt)->values() : [],
            'pode_apagar' => $apaga,
            'pode_pedir_assinatura' => Permissoes::podeReceber($dono),
            'tem_cpf' => strlen((string) preg_replace('/\D/', '', (string) $dono->cpf)) === 11,
        ]);
    }

    /** POST /documentos/folha (multipart) */
    public function store(Request $r, Notificador $notificador): JsonResponse
    {
        $u = $r->user();
        abort_unless(Permissoes::podeEnviar($u), 403, 'Só a contabilidade e a gestão enviam para a folha de pagamento.');
        $assinar = $r->boolean('assinatura');
        $dono = Colaborador::find((string) $r->input('colaborador_id'));
        $ext = null;

        $v = Validator::make($r->all(), [
            'colaborador_id' => ['required', 'string', 'max:36'],
            'categoria' => ['required', 'in:'.implode(',', array_keys(self::CATEGORIAS))],
            'competencia' => ['required', 'regex:/^20\d{2}-(0[1-9]|1[0-2])$/'],
            'arquivo' => ['required', 'file', 'max:10240'], // 10 MB (em KB)
            'observacao' => ['nullable', 'string', 'max:2000'],
            'assinatura' => ['nullable', 'boolean'],
        ], [
            'categoria.required' => 'Escolha o tipo do documento.',
            'categoria.in' => 'Tipo de documento desconhecido.',
            'competencia.required' => 'Informe o mês de referência.',
            'competencia.regex' => 'O mês de referência deve ser AAAA-MM.',
            'arquivo.required' => 'Escolha o arquivo.',
            'arquivo.max' => 'O arquivo passa de 10 MB.',
        ]);
        $v->after(function ($v) use ($r, $dono, $assinar, &$ext) {
            if (! $dono) {
                $v->errors()->add('colaborador_id', 'Colaborador não encontrado.');
            } elseif ($assinar && ! Permissoes::podeReceber($dono)) {
                $v->errors()->add('assinatura', 'Não dá para pedir assinatura a esta pessoa (desativada, sem confirmação de entrada ou sem acesso a Documentos). Envie sem assinatura.');
            }
            $f = $r->file('arquivo');
            if ($f && $f->isValid()) {
                $ini = (string) @file_get_contents($f->getRealPath(), false, null, 0, 8);
                $ext = match (true) {
                    str_starts_with($ini, '%PDF-') => 'pdf',
                    str_starts_with($ini, "\xFF\xD8\xFF") => 'jpg',
                    str_starts_with($ini, "\x89PNG") => 'png',
                    default => null,
                };
                if ($assinar && $ext !== 'pdf') {
                    $v->errors()->add('arquivo', 'Para pedir assinatura o arquivo precisa ser PDF.');
                } elseif ($ext === null) {
                    $v->errors()->add('arquivo', 'Envie um PDF ou uma foto (JPEG ou PNG).');
                }
            }
        });
        $d = $v->validate();

        [$ano, $mes] = array_map('intval', explode('-', $d['competencia']));
        $bytes = (string) file_get_contents($r->file('arquivo')->getRealPath());
        $hash = hash('sha256', $bytes);
        /* 04/12/2026 (verificação de 30/11, defeito 8): o MESMO arquivo para a mesma pessoa, categoria e mês (toque duplo,
           reenvio com sinal ruim) criava outro documento e outro pedido de assinatura. Agora devolve o que já existe. A trava
           por arquivo cobre os dois pedidos chegando juntos; nada é gravado antes de conferir. */
        $trava = Cache::lock('folha-envio:'.$dono->id.':'.$hash, 30);
        $trava->block(15);
        try {
            $existente = Documento::where('colaborador_id', $dono->id)->where('categoria', $d['categoria'])
                ->where('competencia', $d['competencia'])->where('hash_original', $hash)->whereNull('cancelado_em')
                ->first();
            if ($existente) {
                return response()->json(['item' => $this->item($existente->fresh('destinatarios'), $u->nome), 'ja_existia' => true], 200);
            }

            return $this->gravarEnvio($d, $dono, $u, $assinar, $ext, $bytes, $hash, $ano, $mes, $notificador);
        } finally {
            $trava->release();
        }
    }

    private function gravarEnvio(array $d, Colaborador $dono, Colaborador $u, bool $assinar, string $ext, string $bytes, string $hash, int $ano, int $mes, Notificador $notificador): JsonResponse
    {
        $doc = new Documento([
            'id' => (string) Str::uuid(), 'tipo' => $assinar ? 'contrato' : 'arquivo',
            'categoria' => $d['categoria'], 'colaborador_id' => $dono->id, 'competencia' => $d['competencia'],
            'titulo' => self::CATEGORIAS[$d['categoria']].' — '.self::MESES[$mes].'/'.$ano,
            'descricao' => $d['observacao'] ?? null, 'enviado_por' => $u->id, 'enviado_em' => now('America/Sao_Paulo'),
        ]);
        $doc->arquivo_original_path = Arquivos::guardar('originais/'.$doc->id, 'original.'.$ext, $bytes);
        $doc->hash_original = $hash;

        $linha = DB::transaction(function () use ($doc, $dono, $assinar) {
            $doc->save();

            return $assinar ? DocumentoDestinatario::create([
                'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $dono->id, 'situacao' => 'enviado',
            ]) : null;
        });
        if ($linha) {
            /* depois da resposta, como no envio comum do módulo */
            \Illuminate\Support\defer(function () use ($linha, $notificador) {
                @set_time_limit(0);
                ignore_user_abort(true);
                $notificador->documentoNovo($linha); // nunca lança
            });
        }

        return response()->json(['item' => $this->item($doc->fresh('destinatarios'), $u->nome)], 201);
    }

    /** POST /documentos/folha/{id}/restaurar — só gestor e admin. */
    public function restaurar(Request $r, string $id): JsonResponse
    {
        abort_unless(Permissoes::podeApagarDaFolha($r->user()), 403, 'Só a gestão restaura documentos da folha.');
        DB::transaction(function () use ($id, $r) {
            $doc = Documento::lockForUpdate()->find($id);
            abort_unless($doc && $doc->categoria && $doc->cancelado_em, 404, 'Documento não encontrado.');
            $doc->forceFill(['cancelado_em' => null, 'cancelado_por' => null, 'cancelado_motivo' => null])->save();
            foreach ($doc->destinatarios as $linha) {
                Fluxo::registrar($linha, 'restaurado', $r);
            }
        });

        return response()->json(['ok' => true]);
    }

    /** GET /documentos/folha/zip?colaborador_id=&ano= — uma pasta por mês; assinado vai no lugar do original, com o comprovante. */
    public function zip(Request $r): BinaryFileResponse
    {
        [$dono, $ano] = $this->pasta($r);
        $docs = $this->doAno($dono, $ano)->whereNull('cancelado_em')->sortBy('competencia');
        abort_if($docs->isEmpty(), 404, 'Não há documentos neste ano.');

        $arquivo = $this->temporario('folha', 'zip');
        $zip = new \ZipArchive;
        abort_unless($zip->open($arquivo, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) === true, 500, 'Não foi possível montar o ZIP.');
        $disco = Storage::disk('documentos');
        $usados = [];
        foreach ($docs as $d) {
            $mes = (int) substr($d->competencia, 5, 2);
            $base = sprintf('%02d %s/', $mes, self::MESES[$mes]).str_replace(['/', '\\'], '-', $d->titulo);
            $linha = $d->destinatarios->first();
            $partes = $linha?->arquivo_assinado_path
                ? [' (assinado)' => $linha->arquivo_assinado_path, ' (comprovante)' => $linha->comprovante_path]
                : ['' => $d->arquivo_original_path];
            foreach (array_filter($partes) as $sufixo => $path) {
                /* arquivo sumido do disco não pode virar um ZIP incompleto sem aviso: falha inteiro */
                abort_unless($disco->exists($path), 500, 'Falta um arquivo no servidor: '.$d->titulo);
                $ext = pathinfo($path, PATHINFO_EXTENSION);
                $nome = $base.$sufixo.'.'.$ext;
                for ($n = 2; isset($usados[mb_strtolower($nome)]); $n++) {
                    $nome = $base.$sufixo." ({$n}).".$ext;
                }
                $usados[mb_strtolower($nome)] = true;
                $zip->addFromString($nome, (string) $disco->get($path));
            }
        }
        $zip->close();

        return response()->download($arquivo, "folha-{$ano}-".Str::slug($dono->nome ?: 'colaborador').'.zip')->deleteFileAfterSend(true);
    }

    /** Pasta pedida na query, só para quem pode vê-la. @return array{0: Colaborador, 1: int} */
    private function pasta(Request $r): array
    {
        abort_unless(Permissoes::podeEnviar($r->user()), 403, 'Só a contabilidade e a gestão veem a folha de pagamento.');
        $dono = Colaborador::find((string) $r->query('colaborador_id'));
        abort_unless($dono, 404, 'Colaborador não encontrado.');
        $ano = (int) $r->query('ano');
        abort_unless($ano >= 2000 && $ano <= 2099, 422, 'Ano inválido.');

        return [$dono, $ano];
    }

    private function doAno(Colaborador $dono, int $ano): Collection
    {
        return Documento::with('destinatarios')->where('colaborador_id', $dono->id)->whereNotNull('categoria')
            ->whereBetween('competencia', ["{$ano}-01", "{$ano}-12"])
            ->orderByDesc('competencia')->orderByDesc('enviado_em')->get();
    }

    private function item(Documento $d, ?string $enviadoPor): array
    {
        $linha = $d->destinatarios->first();

        return [
            'id' => $d->id, 'categoria' => $d->categoria, 'titulo' => $d->titulo, 'competencia' => $d->competencia,
            'observacao' => $d->descricao, 'enviado_em' => $d->enviado_em?->format('d/m/Y H:i'), 'enviado_por' => $enviadoPor,
            'extensao' => pathinfo($d->arquivo_original_path, PATHINFO_EXTENSION),
            'assinatura' => $d->tipo === 'contrato', 'colaborador_id' => $d->colaborador_id,
            'situacao' => $linha?->situacao ?? 'guardado', 'metodo' => $linha?->metodo,
            'concluido_em' => $linha?->concluido_em?->format('d/m/Y H:i'), 'recusa_motivo' => $linha?->recusa_motivo,
            'tem_assinado' => (bool) $linha?->arquivo_assinado_path, 'tem_comprovante' => (bool) $linha?->comprovante_path,
            'cancelado_em' => $d->cancelado_em?->format('d/m/Y H:i'), 'cancelado_motivo' => $d->cancelado_motivo,
        ];
    }
}
