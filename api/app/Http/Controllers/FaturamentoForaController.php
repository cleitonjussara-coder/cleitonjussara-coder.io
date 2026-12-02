<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Notas fora do faturamento (build 686, 01/12/2026): o gestor tira uma nota real da soma sem apagá-la.
 *
 *   GET /faturamento/fora              -> {ids:[...]} (todas as marcadas; são poucas)
 *   PUT /faturamento/fora {ids, fora}  -> marca/desmarca (máx. 500; ids que não existem em notas são ignorados)
 *
 * Gestor, admin e contador (veTudo).
 */
class FaturamentoForaController extends Controller
{
    private const NEGADO = 'Só a gestão e a contabilidade veem isto';

    public function index(Request $r): JsonResponse
    {
        $this->liberar($r);

        return $this->lista();
    }

    public function marcar(Request $r): JsonResponse
    {
        $this->liberar($r);
        $d = $r->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'max:64'],
            'fora' => ['required', 'boolean'],
        ]);
        $ids = array_values(array_unique($d['ids']));

        DB::transaction(function () use ($ids, $d, $r) {
            if ($d['fora']) {
                $existentes = DB::table('notas')->whereIn('id', $ids)->pluck('id')->all();
                $ja = DB::table('notas_fora_faturamento')->whereIn('nota_id', $existentes)->pluck('nota_id')->all();
                $agora = now();
                $novas = array_map(fn ($id) => [
                    'nota_id' => $id, 'alterado_por' => $r->user()->id, 'created_at' => $agora, 'updated_at' => $agora,
                ], array_values(array_diff($existentes, $ja)));
                if ($novas) {
                    DB::table('notas_fora_faturamento')->insertOrIgnore($novas);
                }
            } else {
                DB::table('notas_fora_faturamento')->whereIn('nota_id', $ids)->delete();
            }
        });

        return $this->lista();
    }

    private function lista(): JsonResponse
    {
        return response()->json(['ids' => DB::table('notas_fora_faturamento')->orderBy('id')->pluck('nota_id')->all()]);
    }

    private function liberar(Request $r): void
    {
        abort_unless($r->user()->veTudo(), 403, self::NEGADO);
    }
}
