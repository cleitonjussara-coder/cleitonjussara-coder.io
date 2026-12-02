<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Notas extras (build 686, 01/12/2026): lançamentos digitados só para o faturamento, sem foto nem saldo.
 * ano/mes saem SEMPRE da data. Nascem sem somar; o gestor marca "soma_faturamento".
 *
 *   GET /notas-extras?ano=2026; POST /notas-extras; PUT /notas-extras/{id}; DELETE /notas-extras/{id};
 *   PUT /notas-extras/soma {ids, soma}. Todas devolvem a lista do ano (do ano da nota mexida, no POST/PUT/DELETE).
 *
 * Gestor, admin e contador (veTudo).
 */
class NotasExtrasController extends Controller
{
    private const NEGADO = 'Só a gestão e a contabilidade veem isto';

    /* as mesmas categorias do faturamento (RelatorioFaturamentoXlsx::CATS) */
    private const CATEGORIAS = ['alimentacao', 'abastecimento', 'hospedagem', 'locacao', 'pedagio', 'manutencao', 'exames', 'contabilidade', 'impostos', 'outros'];

    public function index(Request $r): JsonResponse
    {
        $this->liberar($r);
        $d = $r->validate(['ano' => ['required', 'integer', 'between:2000,2099']]);

        return $this->doAno((int) $d['ano']);
    }

    public function criar(Request $r): JsonResponse
    {
        $this->liberar($r);
        $d = $this->validar($r);
        DB::table('notas_extras')->insert($this->linha($d, $r) + ['created_at' => now()]);

        return $this->doAno((int) substr($d['data'], 0, 4));
    }

    public function editar(Request $r, int $id): JsonResponse
    {
        $this->liberar($r);
        abort_unless(DB::table('notas_extras')->where('id', $id)->exists(), 404, 'Nota extra não encontrada.');
        $d = $this->validar($r);
        DB::table('notas_extras')->where('id', $id)->update($this->linha($d, $r));

        return $this->doAno((int) substr($d['data'], 0, 4));
    }

    public function apagar(Request $r, int $id): JsonResponse
    {
        $this->liberar($r);
        $ano = DB::table('notas_extras')->where('id', $id)->value('ano');
        abort_if($ano === null, 404, 'Nota extra não encontrada.');
        DB::table('notas_extras')->where('id', $id)->delete();

        return $this->doAno((int) $ano);
    }

    public function soma(Request $r): JsonResponse
    {
        $this->liberar($r);
        $d = $r->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'integer', 'distinct'],
            'soma' => ['required', 'boolean'],
        ]);
        $ano = DB::table('notas_extras')->whereIn('id', $d['ids'])->orderBy('data', 'desc')->value('ano');
        DB::table('notas_extras')->whereIn('id', $d['ids'])->update([
            'soma_faturamento' => (bool) $d['soma'], 'alterado_por' => $r->user()->id, 'updated_at' => now(),
        ]);

        return $this->doAno((int) ($ano ?? now('America/Sao_Paulo')->year));
    }

    private function liberar(Request $r): void
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
    }

    private function validar(Request $r): array
    {
        /* mais de 2 casas é recusado, nunca arredondado */
        return $r->validate([
            'data' => ['required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01', 'before_or_equal:2099-12-31'],
            'descricao' => ['required', 'string', 'max:120'],
            'categoria' => ['required', 'in:'.implode(',', self::CATEGORIAS)],
            'valor' => ['required', 'numeric', 'decimal:0,2', 'between:0,9999999.99'],
            'soma_faturamento' => ['sometimes', 'boolean'],
        ], [
            'valor.numeric' => 'Valor inválido.',
            'valor.decimal' => 'O valor aceita até 2 casas depois da vírgula.',
            'valor.between' => 'Valor fora do limite.',
            'categoria.in' => 'Categoria inválida.',
        ]);
    }

    private function linha(array $d, Request $r): array
    {
        $data = Carbon::createFromFormat('Y-m-d', $d['data']);
        $linha = [
            'data' => $d['data'], 'ano' => (int) $data->format('Y'), 'mes' => (int) $data->format('n'),
            'descricao' => trim($d['descricao']), 'categoria' => $d['categoria'], 'valor' => $d['valor'],
            'alterado_por' => $r->user()->id, 'updated_at' => now(),
        ];
        if (array_key_exists('soma_faturamento', $d)) {
            $linha['soma_faturamento'] = (bool) $d['soma_faturamento'];
        }

        return $linha;
    }

    private function doAno(int $ano): JsonResponse
    {
        return response()->json(DB::table('notas_extras')->where('ano', $ano)->orderBy('data')->orderBy('id')
            ->get(['id', 'data', 'mes', 'descricao', 'categoria', 'valor', 'soma_faturamento'])
            ->map(fn ($l) => [
                'id' => (int) $l->id, 'data' => substr((string) $l->data, 0, 10), 'mes' => (int) $l->mes,
                'descricao' => $l->descricao, 'categoria' => $l->categoria, 'valor' => (float) $l->valor,
                'soma_faturamento' => (bool) $l->soma_faturamento,
            ])->values());
    }
}
