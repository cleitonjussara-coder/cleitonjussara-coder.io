<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Custo da folha por pessoa e mês (29/11/2026, pedido do Cleiton).
 *
 *   GET /custo-folha?ano=2026                              → [{colaborador_id, mes, valor}] do ano;
 *   PUT /custo-folha {ano, mes, itens:[{colaborador_id, valor}]} → grava só quem veio (valor null ou 0 apaga) e devolve o ano.
 *
 * Gestor, admin e contador (veTudo). O colaborador não vê nem o próprio.
 */
class CustoFolhaController extends Controller
{
    private const NEGADO = 'Só a gestão e a contabilidade veem o custo da folha';

    public function index(Request $r): JsonResponse
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
        $d = $r->validate(['ano' => ['required', 'integer', 'between:2000,2099']]);

        return $this->doAno((int) $d['ano']);
    }

    public function salvar(Request $r): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->veTudo(), 403, self::NEGADO);
        /* mais de 2 casas é recusado, nunca arredondado */
        $d = $r->validate([
            'ano' => ['required', 'integer', 'between:2000,2099'],
            'mes' => ['required', 'integer', 'between:1,12'],
            'itens' => ['required', 'array', 'max:500'],
            'itens.*.colaborador_id' => ['required', 'string', 'distinct', 'exists:colaboradores,id'],
            'itens.*.valor' => ['present', 'nullable', 'numeric', 'decimal:0,2', 'between:0,9999999.99'],
        ], [
            'itens.*.colaborador_id.exists' => 'Pessoa não encontrada.',
            'itens.*.valor.numeric' => 'Valor inválido.',
            'itens.*.valor.decimal' => 'O valor aceita até 2 casas depois da vírgula.',
            'itens.*.valor.between' => 'Valor fora do limite.',
        ]);

        DB::transaction(function () use ($d, $u) {
            foreach ($d['itens'] as $i) {
                $chave = ['colaborador_id' => $i['colaborador_id'], 'ano' => (int) $d['ano'], 'mes' => (int) $d['mes']];
                if ((float) $i['valor'] <= 0) {
                    DB::table('custos_folha')->where($chave)->delete();

                    continue;
                }
                $agora = now();
                $dados = ['valor' => $i['valor'], 'alterado_por' => $u->id, 'updated_at' => $agora];
                if (! DB::table('custos_folha')->where($chave)->update($dados)) {
                    DB::table('custos_folha')->insert($chave + $dados + ['created_at' => $agora]);
                }
            }
        });

        return $this->doAno((int) $d['ano']);
    }

    private function doAno(int $ano): JsonResponse
    {
        return response()->json(DB::table('custos_folha')->where('ano', $ano)->orderBy('mes')
            ->get(['colaborador_id', 'mes', 'valor'])
            ->map(fn ($l) => ['colaborador_id' => $l->colaborador_id, 'mes' => (int) $l->mes, 'valor' => (float) $l->valor]));
    }
}
