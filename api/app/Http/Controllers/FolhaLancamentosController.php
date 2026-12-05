<?php

namespace App\Http\Controllers;

use App\Models\Colaborador;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Folha de pagamento por linhas (build 687, 03/12/2026, pedido do Paulo; no 686 era um total por mês).
 * Cada linha vale no mês escolhido (não no mês da data de pagamento) e soma ao faturamento da Equipe.
 *
 *   GET    /folha?ano=2026  → {lancamentos:[{id, ano, mes, descricao, valor, data_pagamento}]} (ano padrão: o atual);
 *   POST   /folha           → cria (id?, ano?, mes, descricao?, valor, data_pagamento?) e devolve a linha (201);
 *   PUT    /folha/{id}      → troca os campos enviados;
 *   DELETE /folha/{id}      → apaga a linha (build 693: exclusão lógica, deleted_at/deleted_by; sai das listas e dos totais);
 *   GET    /folha/historico?ano=  → quem criou, alterou, apagou ou restaurou, quando e os valores (build 693);
 *   POST   /folha/{id}/restaurar  → devolve a linha apagada por engano (build 693).
 *
 * Build 693 (04/12/2026): o POST aceita o `id` (UUID) gerado no app e é idempotente — a internet cai depois de gravar, o
 * app tenta de novo com o mesmo id e recebe 200 com a linha que já existe (sem duplicar e sem trocar nada; se os dados não
 * baterem, o app faz PUT). Id de linha apagada responde 409 (não ressuscita sem querer: restaurar é pelo Histórico).
 * Antes da migração 2026_12_04_000001 (sem deleted_at e sem folha_historico) a folha lista, soma, cria e edita como no
 * 687, sem histórico; apagar, histórico e restaurar respondem 503 pedindo a atualização do banco — apagar sem rastro
 * era justamente o problema, então ele espera a migração em vez de apagar de vez.
 *
 * Gestor, admin e contador (veTudo; o contador gravava a folha já no 686). O colaborador não vê.
 * Valor maior que zero e com no máximo 2 casas: mais que isso é recusado, nunca arredondado.
 */
class FolhaLancamentosController extends Controller
{
    private const NEGADO = 'Só a gestão e a contabilidade veem isto';

    private const ATUALIZAR = 'Aplique a atualização do banco (Perfil → Atualizar estrutura do banco)';

    private const CAMPOS = ['ano', 'mes', 'descricao', 'valor', 'data_pagamento'];

    public function index(Request $r): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $d = $r->validate(['ano' => ['nullable', 'integer', 'between:2000,2099']]);
        $ano = (int) ($d['ano'] ?? now('America/Sao_Paulo')->year);

        return response()->json(['lancamentos' => $this->ativas()->where('ano', $ano)
            ->orderBy('mes')->orderByRaw('data_pagamento IS NULL')->orderBy('data_pagamento')->orderBy('created_at')
            ->get()->map(fn ($l) => $this->linha($l))->values()]);
    }

    public function store(Request $r): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $d = $this->validar($r);
        $id = isset($d['id']) ? strtolower($d['id']) : (string) Str::uuid();

        /* repetição do app (mesmo id): devolve o que existe, sem duplicar nem trocar nada */
        if ($existente = $this->repetida($id)) {
            return $existente;
        }
        $ano = (int) ($d['ano'] ?? now('America/Sao_Paulo')->year);
        $this->travarMesFechado($r, $ano, (int) $d['mes']);
        $agora = now();
        try {
            DB::table('folha_lancamentos')->insert([
                'id' => $id,
                'ano' => $ano,
                'mes' => (int) $d['mes'],
                'descricao' => $this->texto($d['descricao'] ?? null),
                'valor' => $d['valor'],
                'data_pagamento' => $d['data_pagamento'] ?? null,
                'created_by' => $r->user()->id,
                'created_at' => $agora,
                'updated_at' => $agora,
            ]);
        } catch (QueryException $e) {
            /* duas tentativas ao mesmo tempo com o mesmo id: a segunda acha a primeira */
            if ($existente = $this->repetida($id)) {
                return $existente;
            }
            throw $e;
        }
        $nova = DB::table('folha_lancamentos')->where('id', $id)->first();
        $this->registrar($r->user(), $id, 'criacao', null, $nova);

        return response()->json($this->linha($nova), 201);
    }

    /** Mês fechado não aceita criar, mudar, apagar nem restaurar linha da folha (04/12/2026, defeito 11): 423, como notas e repasses. */
    private function travarMesFechado(Request $r, int $ano, int $mes): void
    {
        $f = app(\App\Services\FechamentoMes::class);
        if ($f->mesFechado($ano, $mes)) {
            throw new \Illuminate\Http\Exceptions\HttpResponseException($f->recusaFolha($ano, $mes, $r->user()));
        }
    }

    /** Resposta para um id que já existe: 200 com a linha, ou 409 se ela foi apagada. null = id novo. */
    private function repetida(string $id): ?JsonResponse
    {
        $atual = DB::table('folha_lancamentos')->where('id', $id)->first();
        if (! $atual) {
            return null;
        }
        abort_if(! empty($atual->deleted_at), 409, 'Esta linha da folha foi apagada. Para trazê-la de volta, use "Restaurar" no Histórico da folha.');

        return response()->json($this->linha($atual));
    }

    public function update(Request $r, string $id): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $atual = DB::table('folha_lancamentos')->where('id', $id)->first();
        abort_unless($atual, 404, 'Linha da folha não encontrada.');
        abort_if(! empty($atual->deleted_at), 409, 'Esta linha da folha foi apagada. Para trazê-la de volta, use "Restaurar" no Histórico da folha.');
        $d = $this->validar($r, false);

        $dados = ['updated_at' => now()];
        /* ano nulo/vazio na edição é ignorado (a linha mantém o ano); mes e valor, quando enviados, são obrigatórios */
        foreach (['ano', 'mes'] as $k) {
            if (isset($d[$k])) {
                $dados[$k] = (int) $d[$k];
            }
        }
        if (array_key_exists('valor', $d)) {
            $dados['valor'] = $d['valor'];
        }
        if (array_key_exists('descricao', $d)) {
            $dados['descricao'] = $this->texto($d['descricao']);
        }
        if (array_key_exists('data_pagamento', $d)) {
            $dados['data_pagamento'] = $d['data_pagamento'];
        }
        /* mês fechado de onde a linha sai e para onde ela vai: os dois mudariam */
        $this->travarMesFechado($r, (int) $atual->ano, (int) $atual->mes);
        $this->travarMesFechado($r, $dados['ano'] ?? (int) $atual->ano, $dados['mes'] ?? (int) $atual->mes);
        /* a linha pode ter sido apagada entre a leitura e aqui (outra pessoa ao mesmo tempo): com o rastro, a gravação só vale
           para a linha ativa e, se não pegou nenhuma, é 409 — sem gravar nem registrar edição */
        $afetadas = DB::table('folha_lancamentos')->where('id', $id)->when(self::temRastro(), fn ($q) => $q->whereNull('deleted_at'))->update($dados);
        abort_if($afetadas === 0 && self::temRastro(), 409, 'Esta linha da folha foi apagada. Para trazê-la de volta, use "Restaurar" no Histórico da folha.');
        $depois = DB::table('folha_lancamentos')->where('id', $id)->first();
        if ($this->retrato($atual) !== $this->retrato($depois)) {
            $this->registrar($r->user(), $id, 'edicao', $atual, $depois);
        }

        return response()->json($this->linha($depois));
    }

    public function destroy(Request $r, string $id): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $this->exigirRastro();
        $atual = $this->ativas()->where('id', $id)->first();
        abort_unless($atual, 404, 'Linha da folha não encontrada.');
        $this->travarMesFechado($r, (int) $atual->ano, (int) $atual->mes);
        $afetadas = DB::table('folha_lancamentos')->where('id', $id)->whereNull('deleted_at')
            ->update(['deleted_at' => now(), 'deleted_by' => $r->user()->id, 'updated_at' => now()]);
        /* 0 = outra requisição apagou no meio: responde como a linha já apagada (404), sem um segundo "Apagou" no histórico */
        abort_if($afetadas === 0, 404, 'Linha da folha não encontrada.');
        $this->registrar($r->user(), $id, 'exclusao', $atual, null);

        return response()->json(['ok' => true]);
    }

    /** Devolve a linha apagada por engano (o mesmo id). Já ativa: 200 sem mudar nada. */
    public function restaurar(Request $r, string $id): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $this->exigirRastro();
        $atual = DB::table('folha_lancamentos')->where('id', $id)->first();
        abort_unless($atual, 404, 'Linha da folha não encontrada.');
        if (! empty($atual->deleted_at)) {
            $this->travarMesFechado($r, (int) $atual->ano, (int) $atual->mes);
            $afetadas = DB::table('folha_lancamentos')->where('id', $id)->whereNotNull('deleted_at')
                ->update(['deleted_at' => null, 'deleted_by' => null, 'updated_at' => now()]);
            $atual = DB::table('folha_lancamentos')->where('id', $id)->first();
            /* 0 = outra requisição restaurou no meio: 200 com a linha ativa (como "já ativa"), sem histórico repetido */
            if ($afetadas > 0) {
                $this->registrar($r->user(), $id, 'restauracao', null, $atual);
            }
        }

        return response()->json($this->linha($atual));
    }

    /**
     * Histórico do ano, do mais novo para o mais velho: as ações das linhas que estão (ou estavam, na exclusão) no ano, e as
     * das linhas que hoje são do ano (uma linha que mudou de ano aparece nos dois). Datas em ISO (o app mostra no fuso de
     * Brasília); pode_restaurar diz se a exclusão ainda vale (a linha continua apagada).
     */
    public function historico(Request $r): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $this->exigirRastro();
        $d = $r->validate(['ano' => ['nullable', 'integer', 'between:2000,2099']]);
        $ano = (int) ($d['ano'] ?? now('America/Sao_Paulo')->year);

        $h = DB::table('folha_historico')
            ->where(fn ($q) => $q->where('ano', $ano)->orWhereIn('folha_id', fn ($s) => $s->select('id')->from('folha_lancamentos')->where('ano', $ano)))
            ->orderByDesc('alterado_em')->orderByDesc('id')->limit(500)->get();
        $nomes = Colaborador::whereIn('id', $h->pluck('alterado_por')->filter()->unique()->values()->all())->get(['id', 'nome', 'email'])
            ->mapWithKeys(fn ($c) => [$c->id => $c->nome ?: $c->email])->all();
        $apagadas = DB::table('folha_lancamentos')->whereIn('id', $h->pluck('folha_id')->unique()->values()->all())
            ->whereNotNull('deleted_at')->pluck('id')->flip()->all();
        $ultima = [];   // a exclusão mais recente de cada linha (só ela pode ser desfeita)
        foreach ($h as $x) {
            if ($x->acao === 'exclusao' && ! isset($ultima[$x->folha_id])) {
                $ultima[$x->folha_id] = $x->id;
            }
        }
        $papel = ['gestor' => 'Gestor', 'admin' => 'Admin', 'contabilidade' => 'Contador', 'colaborador' => 'Colaborador'];

        return response()->json(['ano' => $ano, 'historico' => $h->map(fn ($x) => [
            'id' => (int) $x->id,
            'folha_id' => $x->folha_id,
            'acao' => $x->acao,
            'alterado_em' => \Illuminate\Support\Carbon::parse($x->alterado_em, 'UTC')->toISOString(),
            'por_nome' => $x->alterado_por === null ? 'Sistema' : ($nomes[$x->alterado_por] ?? 'Colaborador excluído'),
            'por_papel' => $papel[$x->alterado_papel] ?? '',
            'antes' => $x->antes ? json_decode($x->antes, true) : null,
            'depois' => $x->depois ? json_decode($x->depois, true) : null,
            'pode_restaurar' => $x->acao === 'exclusao' && isset($apagadas[$x->folha_id]) && ($ultima[$x->folha_id] ?? null) === $x->id,
        ])->values()]);
    }

    /** Linhas que não foram apagadas (antes da migração do 693 não há exclusão lógica: todas). */
    private function ativas()
    {
        $q = DB::table('folha_lancamentos');

        return self::temRastro() ? $q->whereNull('deleted_at') : $q;
    }

    /** As colunas da exclusão lógica e a tabela do histórico existem (migração 2026_12_04_000001)? */
    public static function temRastro(): bool
    {
        return Schema::hasColumn('folha_lancamentos', 'deleted_at') && Schema::hasTable('folha_historico');
    }

    private function exigirRastro(): void
    {
        abort_unless(self::temRastro(), 503, self::ATUALIZAR);
    }

    /** Os valores da linha que o histórico guarda (normalizados: "10" e 10.00 são o mesmo valor). */
    private function retrato(?object $l): ?array
    {
        if (! $l) {
            return null;
        }

        return [
            'ano' => (int) $l->ano, 'mes' => (int) $l->mes, 'descricao' => $l->descricao,
            'valor' => number_format((float) $l->valor, 2, '.', ''),
            'data_pagamento' => $l->data_pagamento ? substr((string) $l->data_pagamento, 0, 10) : null,
        ];
    }

    /** Grava uma linha no histórico. Nunca derruba a gravação da folha: sem a tabela, ou com erro, só deixa um aviso no log. */
    private function registrar(Colaborador $por, string $id, string $acao, ?object $antes, ?object $depois): void
    {
        try {
            if (! Schema::hasTable('folha_historico')) {
                return;
            }
            $json = function (?object $l) {
                $x = $this->retrato($l);
                if ($x) {
                    $x['valor'] = (float) $x['valor'];
                }

                return $x ? json_encode($x, JSON_UNESCAPED_UNICODE) : null;
            };
            DB::table('folha_historico')->insert([
                'folha_id' => $id, 'ano' => (int) ($depois ?? $antes)->ano, 'acao' => $acao,
                'antes' => $json($antes), 'depois' => $json($depois),
                'alterado_por' => $por->id, 'alterado_papel' => $por->role, 'alterado_em' => now(),
            ]);
        } catch (\Throwable $e) {
            Log::warning('histórico da folha não gravado', ['folha' => $id, 'acao' => $acao, 'por' => $por->email, 'erro' => $e->getMessage()]);
        }
    }

    /** Antes da migração (2026_12_03_000002) a tabela não existe: 503 com o caminho para atualizar, não um 500. */
    private function exigirTabela(): void
    {
        abort_unless(Schema::hasTable('folha_lancamentos'), 503, self::ATUALIZAR);
    }

    /** $completo: na criação mês e valor são obrigatórios; na edição só valem os campos enviados. */
    private function validar(Request $r, bool $completo = true): array
    {
        $obrig = $completo ? 'required' : 'sometimes';

        return $r->validate([
            /* id gerado no app (só na criação): UUID estrito, vira texto em atributo HTML no app */
            'id' => $completo ? ['nullable', 'string', 'size:36', 'regex:/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/D'] : ['nullable'],   // na edição o id é o da rota: o do corpo é ignorado
            'ano' => $completo ? ['nullable', 'integer', 'between:2000,2099'] : ['sometimes', 'nullable', 'integer', 'between:2000,2099'],
            'mes' => [$obrig, 'integer', 'between:1,12'],
            'descricao' => ['nullable', 'string', 'max:60'],
            'valor' => [$obrig, 'numeric', 'decimal:0,2', 'gt:0', 'max:9999999.99'],
            'data_pagamento' => ['nullable', 'date_format:Y-m-d'],
        ], [
            'valor.numeric' => 'Valor inválido.',
            'valor.decimal' => 'O valor aceita até 2 casas depois da vírgula.',
            'valor.gt' => 'O valor precisa ser maior que zero.',
            'valor.max' => 'Valor fora do limite.',
            'descricao.max' => 'A descrição aceita até 60 caracteres.',
            'id.size' => 'Identificador inválido.',
            'id.regex' => 'Identificador inválido.',
        ]);
    }

    private function texto(?string $s): ?string
    {
        $s = trim((string) $s);

        return $s === '' ? null : $s;
    }

    private function linha(object $l): array
    {
        return [
            'id' => $l->id, 'ano' => (int) $l->ano, 'mes' => (int) $l->mes, 'descricao' => $l->descricao,
            'valor' => (float) $l->valor, 'data_pagamento' => $l->data_pagamento ? substr((string) $l->data_pagamento, 0, 10) : null,
        ];
    }
}
