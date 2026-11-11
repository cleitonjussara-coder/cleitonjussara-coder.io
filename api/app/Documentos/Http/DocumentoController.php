<?php

namespace App\Documentos\Http;

use App\Documentos\Arquivos;
use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Notificador;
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
    /** POST /documentos (multipart) */
    public function store(Request $r, Notificador $notificador): JsonResponse
    {
        $u = $r->user();
        abort_unless(Permissoes::podeEnviar($u), 403, 'Só a contabilidade e a gestão enviam documentos.');

        $v = Validator::make($r->all(), [
            'arquivo' => ['required', 'file', 'max:10240'], // 10 MB (em KB)
            'tipo' => ['required', 'in:contrato,ciencia'],
            'titulo' => ['required', 'string', 'max:120'],
            'descricao' => ['nullable', 'string', 'max:2000'],
            'competencia' => ['nullable', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
            'destinatarios' => ['nullable', 'array', 'max:500'],
            'destinatarios.*' => ['string', 'max:36'],
            'todos' => ['nullable', 'boolean'],
        ], [
            'arquivo.required' => 'Escolha o arquivo PDF.',
            'arquivo.max' => 'O PDF passa de 10 MB.',
            'tipo.in' => 'O tipo deve ser contrato ou ciência.',
            'titulo.required' => 'Informe o título.',
            'titulo.max' => 'O título passa de 120 caracteres.',
            'competencia.regex' => 'A competência deve ser AAAA-MM.',
        ]);
        $v->after(function ($v) use ($r) {
            $f = $r->file('arquivo');
            if ($f && $f->isValid() && ! str_starts_with((string) @file_get_contents($f->getRealPath(), false, null, 0, 5), '%PDF-')) {
                $v->errors()->add('arquivo', 'O arquivo precisa ser um PDF.');
            }
            if (! $r->boolean('todos') && ! $r->filled('destinatarios')) {
                $v->errors()->add('destinatarios', 'Escolha quem vai receber, ou marque todos.');
            }
        });
        $d = $v->validate();

        $pessoas = $r->boolean('todos')
            ? Colaborador::where('ativo', true)->where('role', '!=', 'contabilidade')->get()
            : Colaborador::whereIn('id', array_unique($d['destinatarios']))->get();
        $pessoas = $pessoas->filter(fn (Colaborador $c) => Permissoes::podeReceber($c))->values();
        if (! $r->boolean('todos') && $pessoas->count() !== count(array_unique($d['destinatarios']))) {
            return response()->json(['message' => 'Há destinatário inválido, inativo, pendente de confirmação ou da contabilidade.', 'errors' => ['destinatarios' => ['Há destinatário inválido, inativo, pendente de confirmação ou da contabilidade.']]], 422);
        }
        if ($pessoas->isEmpty()) {
            return response()->json(['message' => 'Nenhum destinatário elegível.', 'errors' => ['destinatarios' => ['Nenhum destinatário elegível.']]], 422);
        }

        $agora = now('America/Sao_Paulo');
        $doc = new Documento([
            'id' => (string) Str::uuid(), 'tipo' => $d['tipo'], 'titulo' => trim($d['titulo']),
            'descricao' => $d['descricao'] ?? null, 'competencia' => $d['competencia'] ?? null,
            'arquivo_original_path' => '', 'hash_original' => '', 'enviado_por' => $u->id, 'enviado_em' => $agora,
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

        foreach ($linhas as $linha) {
            $notificador->documentoNovo($linha); // nunca lança
        }

        return response()->json(['documento' => $this->formatar($doc->fresh(), $u, true)], 201);
    }

    /** GET /documentos?tipo=&situacao=&competencia=&colaborador_id= */
    public function index(Request $r): JsonResponse
    {
        $u = $r->user();
        $q = Documento::query()->orderByDesc('enviado_em');

        if (Permissoes::podeEnviar($u)) {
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
            $q->whereIn('id', DocumentoDestinatario::where('colaborador_id', $u->id)->select('documento_id'));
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
        abort_unless($doc, 404, 'Documento não encontrado.');
        if (! Permissoes::podeEnviar($u)) {
            abort_unless(Permissoes::destinatario($u, $doc), 404, 'Documento não encontrado.');
        }

        return response()->json(['documento' => $this->formatar($doc, $u, true)]);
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
            'competencia' => $d->competencia, 'hash_original' => $d->hash_original,
            'enviado_por' => $d->enviado_por, 'enviado_em' => $d->enviado_em?->format('d/m/Y H:i'),
            'cancelado_em' => $d->cancelado_em?->format('d/m/Y H:i'), 'cancelado_motivo' => $d->cancelado_motivo,
        ];

        if ($gestao) {
            $conta = fn (array $sits) => $dest->whereIn('situacao', $sits)->count();
            $out += [
                'enviados' => $conta(['enviado']), 'visualizados' => $conta(['visualizado']),
                'concluidos' => $conta(['assinado', 'ciente']), 'recusados' => $conta(['recusado']),
            ];
        }

        if ($detalhe) {
            $out['arquivo_url'] = Arquivos::link($d->arquivo_original_path);
            $linhas = $gestao ? $dest : $dest->where('colaborador_id', $u->id);
            $nomes = Colaborador::whereIn('id', $linhas->pluck('colaborador_id'))->get()->keyBy('id');
            $out['destinatarios'] = $linhas->map(function (DocumentoDestinatario $x) use ($nomes) {
                $c = $nomes->get($x->colaborador_id);

                return [
                    'id' => $x->id, 'colaborador_id' => $x->colaborador_id, 'nome' => $c?->nome,
                    'cpf' => self::mascararCpf($c?->cpf), 'ativo' => (bool) ($c?->ativo),
                    'situacao' => $x->situacao, 'metodo' => $x->metodo, 'recusa_motivo' => $x->recusa_motivo,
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
