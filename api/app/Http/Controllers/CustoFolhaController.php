<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Total da folha por mês (build 686, 01/12/2026, pedido do Cleiton; antes era por pessoa, 29/11/2026).
 *
 *   GET /custo-folha?ano=2026                        → {totais:[{mes, valor}]};
 *   PUT /custo-folha/total {ano, mes, valor|null}    → grava o total do mês (null ou 0 apaga) e devolve o mesmo JSON do GET.
 *
 * Gestor, admin e contador (veTudo). O colaborador não vê.
 */
class CustoFolhaController extends Controller
{
    private const NEGADO = 'Só a gestão e a contabilidade veem isto';

    public function index(Request $r): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $d = $r->validate(['ano' => ['required', 'integer', 'between:2000,2099']]);

        return $this->doAno((int) $d['ano']);
    }

    public function salvarTotal(Request $r): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->veTudo(), 403, self::NEGADO);
        /* mais de 2 casas é recusado, nunca arredondado */
        $d = $r->validate([
            'ano' => ['required', 'integer', 'between:2000,2099'],
            'mes' => ['required', 'integer', 'between:1,12'],
            'valor' => ['present', 'nullable', 'numeric', 'decimal:0,2', 'between:0,9999999.99'],
        ], [
            'valor.numeric' => 'Valor inválido.',
            'valor.decimal' => 'O valor aceita até 2 casas depois da vírgula.',
            'valor.between' => 'Valor fora do limite.',
        ]);

        $chave = ['ano' => (int) $d['ano'], 'mes' => (int) $d['mes']];
        if ((float) $d['valor'] <= 0) {
            DB::table('folha_totais')->where($chave)->delete();
        } else {
            $agora = now();
            $dados = ['valor' => $d['valor'], 'alterado_por' => $u->id, 'updated_at' => $agora];
            if (! DB::table('folha_totais')->where($chave)->update($dados)) {
                DB::table('folha_totais')->insert($chave + $dados + ['created_at' => $agora]);
            }
        }

        return $this->doAno((int) $d['ano']);
    }

    private function doAno(int $ano): JsonResponse
    {
        return response()->json(['totais' => DB::table('folha_totais')->where('ano', $ano)->orderBy('mes')
            ->get(['mes', 'valor'])
            ->map(fn ($l) => ['mes' => (int) $l->mes, 'valor' => (float) $l->valor])->values()]);
    }
}
