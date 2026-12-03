<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Folha de pagamento por linhas (build 687, 03/12/2026, pedido do Paulo; no 686 era um total por mês).
 * Cada linha vale no mês escolhido (não no mês da data de pagamento) e soma ao faturamento da Equipe.
 *
 *   GET    /folha?ano=2026  → {lancamentos:[{id, ano, mes, descricao, valor, data_pagamento}]} (ano padrão: o atual);
 *   POST   /folha           → cria (ano?, mes, descricao?, valor, data_pagamento?) e devolve a linha (201);
 *   PUT    /folha/{id}      → troca os campos enviados;
 *   DELETE /folha/{id}      → apaga a linha.
 *
 * Gestor, admin e contador (veTudo; o contador gravava a folha já no 686). O colaborador não vê.
 * Valor maior que zero e com no máximo 2 casas: mais que isso é recusado, nunca arredondado.
 */
class FolhaLancamentosController extends Controller
{
    private const NEGADO = 'Só a gestão e a contabilidade veem isto';

    public function index(Request $r): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $d = $r->validate(['ano' => ['nullable', 'integer', 'between:2000,2099']]);
        $ano = (int) ($d['ano'] ?? now('America/Sao_Paulo')->year);

        return response()->json(['lancamentos' => DB::table('folha_lancamentos')->where('ano', $ano)
            ->orderBy('mes')->orderByRaw('data_pagamento IS NULL')->orderBy('data_pagamento')->orderBy('created_at')
            ->get()->map(fn ($l) => $this->linha($l))->values()]);
    }

    public function store(Request $r): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $d = $this->validar($r);
        $agora = now();
        $id = (string) Str::uuid();
        DB::table('folha_lancamentos')->insert([
            'id' => $id,
            'ano' => (int) ($d['ano'] ?? now('America/Sao_Paulo')->year),
            'mes' => (int) $d['mes'],
            'descricao' => $this->texto($d['descricao'] ?? null),
            'valor' => $d['valor'],
            'data_pagamento' => $d['data_pagamento'] ?? null,
            'created_by' => $r->user()->id,
            'created_at' => $agora,
            'updated_at' => $agora,
        ]);

        return response()->json($this->linha(DB::table('folha_lancamentos')->where('id', $id)->first()), 201);
    }

    public function update(Request $r, string $id): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        $atual = DB::table('folha_lancamentos')->where('id', $id)->first();
        abort_unless($atual, 404, 'Linha da folha não encontrada.');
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
        DB::table('folha_lancamentos')->where('id', $id)->update($dados);

        return response()->json($this->linha(DB::table('folha_lancamentos')->where('id', $id)->first()));
    }

    public function destroy(Request $r, string $id): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $this->exigirTabela();
        abort_unless(DB::table('folha_lancamentos')->where('id', $id)->delete(), 404, 'Linha da folha não encontrada.');

        return response()->json(['ok' => true]);
    }

    /** Antes da migração (2026_12_03_000002) a tabela não existe: 503 com o caminho para atualizar, não um 500. */
    private function exigirTabela(): void
    {
        abort_unless(Schema::hasTable('folha_lancamentos'), 503, 'Aplique a atualização do banco (Perfil → Atualizar estrutura do banco)');
    }

    /** $completo: na criação mês e valor são obrigatórios; na edição só valem os campos enviados. */
    private function validar(Request $r, bool $completo = true): array
    {
        $obrig = $completo ? 'required' : 'sometimes';

        return $r->validate([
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
