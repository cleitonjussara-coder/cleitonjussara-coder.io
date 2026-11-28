<?php

namespace App\Documentos\Http;

use App\Documentos\Arquivos;
use App\Documentos\ConflitoException;
use App\Documentos\Models\AvisoGeral;
use App\Documentos\Models\AvisoGeralLeitura;
use App\Documentos\Notificador;
use App\Documentos\Permissoes;
use App\Http\Controllers\Controller;
use App\Models\Colaborador;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/**
 * Avisos gerais (10/11/2026): comunicado com ciência opcional. Quem envia (contabilidade/gestor/admin) acompanha
 * quem visualizou e quem deu ciente; o colaborador só enxerga o que foi enviado a ele (de outra pessoa: 404).
 * Nada é apagado: o aviso só é cancelado, e some para o colaborador.
 */
class AvisoGeralController extends Controller
{
    use ExigeMotivo;

    /** POST /documentos/avisos (multipart) */
    public function store(Request $r, Notificador $notificador): JsonResponse
    {
        $u = $r->user();
        abort_unless(Permissoes::podeEnviar($u), 403, 'Só a contabilidade e a gestão enviam avisos.');

        $v = Validator::make($r->all(), [
            'titulo' => ['required', 'string', 'max:120'],
            'texto' => ['required', 'string', 'max:5000'],
            'anexo' => ['nullable', 'file', 'max:10240'], // 10 MB (em KB)
            'destinatarios' => ['nullable', 'array', 'max:500'],
            'destinatarios.*' => ['string', 'max:36'],
            'todos' => ['nullable', 'boolean'],
        ], [
            'titulo.required' => 'Informe o título.',
            'titulo.max' => 'O título passa de 120 caracteres.',
            'texto.required' => 'Escreva o aviso.',
            'texto.max' => 'O texto passa de 5000 caracteres.',
            'anexo.max' => 'O anexo passa de 10 MB.',
        ]);
        $extensao = null;
        $v->after(function ($v) use ($r, &$extensao) {
            $f = $r->file('anexo');
            if ($f && $f->isValid()) {
                $extensao = self::extensaoPorBytes((string) @file_get_contents($f->getRealPath(), false, null, 0, 8));
                if (! $extensao) {
                    $v->errors()->add('anexo', 'O anexo precisa ser PDF, JPEG ou PNG.');
                }
            }
            if (! $r->boolean('todos') && ! $r->filled('destinatarios')) {
                $v->errors()->add('destinatarios', 'Escolha quem vai receber, ou marque todos.');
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

        $aviso = new AvisoGeral([
            'id' => (string) Str::uuid(), 'titulo' => trim($d['titulo']), 'texto' => trim($d['texto']),
            'enviado_por' => $u->id, 'enviado_em' => now('America/Sao_Paulo'),
        ]);
        if ($extensao) {
            $aviso->anexo_path = Arquivos::guardar('avisos/'.$aviso->id, 'anexo.'.$extensao, (string) file_get_contents($r->file('anexo')->getRealPath()));
        }

        DB::transaction(function () use ($aviso, $pessoas) {
            $aviso->save();
            foreach ($pessoas as $c) {
                AvisoGeralLeitura::create(['id' => (string) Str::uuid(), 'aviso_id' => $aviso->id, 'colaborador_id' => $c->id]);
            }
        });

        \Illuminate\Support\defer(function () use ($aviso, $pessoas, $notificador) {
            @set_time_limit(0); ignore_user_abort(true);   // 13/11/2026: a lista pode demorar mais que o limite do PHP
            foreach ($pessoas as $c) {
                $notificador->avisoNovo($aviso, $c); // nunca lança
            }
        });

        return response()->json(['aviso' => $this->formatar($aviso->fresh('leituras'), $u, true)], 201);
    }

    /** GET /documentos/avisos — quem envia vê todos (inclusive cancelados) com contadores; o colaborador, os seus. */
    public function index(Request $r): JsonResponse
    {
        $u = $r->user();
        $q = AvisoGeral::query()->orderByDesc('enviado_em')->with('leituras');
        if (! Permissoes::podeEnviar($u)) {
            $q->whereNull('cancelado_em')
                ->whereIn('id', AvisoGeralLeitura::where('colaborador_id', $u->id)->select('aviso_id'));
        }

        return response()->json(['avisos' => $q->limit(500)->get()->map(fn (AvisoGeral $a) => $this->formatar($a, $u, false))->values()]);
    }

    /** GET /documentos/avisos/{id} — a primeira abertura do destinatário marca "visualizado". */
    public function show(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        $aviso = $this->doUsuario($u, $id);
        $this->marcarVisualizado($aviso, $u);

        return response()->json(['aviso' => $this->formatar($aviso->fresh('leituras'), $u, true)]);
    }

    /** POST /documentos/avisos/{id}/ciente — repetir não muda a hora (idempotente). */
    public function ciente(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        $aviso = AvisoGeral::find($id);
        $existe = $aviso && ! $aviso->cancelado_em
            && AvisoGeralLeitura::where('aviso_id', $id)->where('colaborador_id', $u->id)->exists();
        abort_unless($existe, 404, 'Aviso não encontrado.');

        $agora = now('America/Sao_Paulo');
        DB::transaction(function () use ($id, $u, $agora) {
            $l = AvisoGeralLeitura::lockForUpdate()->where('aviso_id', $id)->where('colaborador_id', $u->id)->first();
            $l->visualizado_em ??= $agora;
            $l->ciente_em ??= $agora;
            $l->save();
        });

        return response()->json(['aviso' => $this->formatar($aviso->fresh('leituras'), $u, true)]);
    }

    /** POST /documentos/avisos/{id}/lembrar — só quem envia; só quem ainda não deu ciência; no máximo 1 vez a cada 12 h por aviso. */
    public function lembrar(Request $r, string $id, Notificador $notificador): JsonResponse
    {
        abort_unless(Permissoes::podeEnviar($r->user()), 403, 'Só a contabilidade e a gestão mandam lembrete.');

        $agora = now('America/Sao_Paulo');
        $alvos = DB::transaction(function () use ($id, $agora) {
            $aviso = AvisoGeral::lockForUpdate()->find($id);
            abort_unless($aviso, 404, 'Aviso não encontrado.');
            if ($aviso->cancelado_em) {
                throw new ConflitoException('Este aviso foi cancelado.');
            }
            $pendentes = AvisoGeralLeitura::where('aviso_id', $id)->whereNull('ciente_em')
                ->whereIn('colaborador_id', Colaborador::where('ativo', true)->select('id'))
                ->pluck('colaborador_id'); // inativo não recebe lembrete nem conta
            /* 13/11/2026: quem perdeu o acesso ao módulo (rebaixado no piloto) também não é avisado nem contado */
            $semAcesso = Colaborador::whereIn('id', $pendentes)->get()
                ->reject(fn ($c) => Permissoes::podeVerModulo($c))->pluck('id');
            $ignoradosAcesso = $semAcesso->count();
            $pendentes = $pendentes->diff($semAcesso)->values();
            if ($aviso->ultimo_lembrete_em
                && $aviso->ultimo_lembrete_em->format('Y-m-d H:i:s') > $agora->copy()->subHours(12)->format('Y-m-d H:i:s')) {
                return [$aviso, collect(), $pendentes->count() + $ignoradosAcesso];
            }
            if ($pendentes->isNotEmpty()) {
                $aviso->forceFill(['ultimo_lembrete_em' => $agora])->save();
            }

            return [$aviso, $pendentes, $ignoradosAcesso];
        });
        [$aviso, $pendentes, $ignorados] = $alvos;

        $alvosEmail = Colaborador::whereIn('id', $pendentes)->get();
        $enviados = $alvosEmail->count();
        \Illuminate\Support\defer(function () use ($aviso, $alvosEmail, $notificador) {
            @set_time_limit(0); ignore_user_abort(true);
            foreach ($alvosEmail as $c) {
                $notificador->avisoLembrete($aviso, $c); // nunca lança
            }
        });

        return response()->json(['enviados' => $enviados, 'ignorados' => $ignorados]);
    }

    /** POST /documentos/avisos/{id}/cancelar {motivo} — só marca como cancelado. */
    public function cancelar(Request $r, string $id): JsonResponse
    {
        $u = $r->user();
        abort_unless(Permissoes::podeEnviar($u), 403, 'Só a contabilidade e a gestão cancelam avisos.');
        $motivo = $this->motivoObrigatorio($r, 'Informe o motivo do cancelamento.');

        DB::transaction(function () use ($id, $u, $motivo) {
            $aviso = AvisoGeral::lockForUpdate()->find($id);
            abort_unless($aviso, 404, 'Aviso não encontrado.');
            if ($aviso->cancelado_em) {
                throw new ConflitoException('Este aviso já foi cancelado.');
            }
            $aviso->forceFill(['cancelado_em' => now('America/Sao_Paulo'), 'cancelado_por' => $u->id, 'cancelado_motivo' => $motivo])->save();
        });

        return response()->json(['aviso' => $this->formatar(AvisoGeral::with('leituras')->find($id), $u, true)]);
    }

    /** Aviso visível ao usuário: quem envia vê qualquer um; o colaborador só o seu e não cancelado (senão 404). */
    private function doUsuario(Colaborador $u, string $id): AvisoGeral
    {
        $aviso = AvisoGeral::find($id);
        abort_unless($aviso, 404, 'Aviso não encontrado.');
        if (! Permissoes::podeEnviar($u)) {
            abort_unless(! $aviso->cancelado_em && AvisoGeralLeitura::where('aviso_id', $id)->where('colaborador_id', $u->id)->exists(), 404, 'Aviso não encontrado.');
        }

        return $aviso;
    }

    private function marcarVisualizado(AvisoGeral $aviso, Colaborador $u): void
    {
        if ($aviso->cancelado_em) {
            return;
        }
        DB::transaction(function () use ($aviso, $u) {
            $l = AvisoGeralLeitura::lockForUpdate()->where('aviso_id', $aviso->id)->where('colaborador_id', $u->id)->first();
            if ($l && ! $l->visualizado_em) {
                $l->forceFill(['visualizado_em' => now('America/Sao_Paulo')])->save();
            }
        });
    }

    /** pdf, jpg ou png pelos bytes iniciais (nunca pelo nome); null se for outra coisa. */
    private static function extensaoPorBytes(string $b): ?string
    {
        return match (true) {
            str_starts_with($b, '%PDF-') => 'pdf',
            str_starts_with($b, "\xFF\xD8\xFF") => 'jpg',
            str_starts_with($b, "\x89PNG\r\n\x1A\n") => 'png',
            default => null,
        };
    }

    /** Aviso para o app: quem envia vê contadores e a lista de leitura; o colaborador, só a própria linha. */
    private function formatar(AvisoGeral $a, Colaborador $u, bool $detalhe): array
    {
        $gestao = Permissoes::podeEnviar($u);
        $leituras = $a->leituras;
        $out = [
            'id' => $a->id, 'titulo' => $a->titulo, 'texto' => $a->texto, 'tem_anexo' => (bool) $a->anexo_path,
            'enviado_por' => $a->enviado_por, 'enviado_em' => $a->enviado_em?->format('d/m/Y H:i'),
            'cancelado_em' => $a->cancelado_em?->format('d/m/Y H:i'), 'cancelado_motivo' => $a->cancelado_motivo,
        ];
        if ($gestao) {
            $out['ultimo_lembrete_em'] = $a->ultimo_lembrete_em?->format('d/m/Y H:i');
        }
        if ($detalhe && $a->anexo_path) {
            $out['anexo_url'] = Arquivos::link($a->anexo_path);
        }

        if ($gestao) {
            $out += [
                'destinatarios_total' => $leituras->count(),
                'visualizados' => $leituras->whereNotNull('visualizado_em')->count(),
                'cientes' => $leituras->whereNotNull('ciente_em')->count(),
            ];
            if ($detalhe) {
                $nomes = Colaborador::whereIn('id', $leituras->pluck('colaborador_id'))->get()->keyBy('id');
                $out['destinatarios'] = $leituras->map(fn (AvisoGeralLeitura $l) => [
                    'colaborador_id' => $l->colaborador_id, 'nome' => $nomes->get($l->colaborador_id)?->nome,
                    'visualizado_em' => $l->visualizado_em?->format('d/m/Y H:i'),
                    'ciente_em' => $l->ciente_em?->format('d/m/Y H:i'),
                ])->values()->all();
            }
        }

        /* quem recebe (inclusive gestor/admin que estejam na lista) vê a própria situação */
        $minha = $leituras->firstWhere('colaborador_id', $u->id);
        if ($minha || ! $gestao) {
            $out['visualizado_em'] = $minha?->visualizado_em?->format('d/m/Y H:i');
            $out['ciente_em'] = $minha?->ciente_em?->format('d/m/Y H:i');
        }

        return $out;
    }
}
