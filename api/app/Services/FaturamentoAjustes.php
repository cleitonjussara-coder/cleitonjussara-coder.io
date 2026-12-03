<?php

namespace App\Services;

use Illuminate\Contracts\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * O que o Resumo da Equipe marca no faturamento (build 686, 01/12/2026) e que a Planilha de Faturamento, o PDF do mês e a
 * pasta Faturamento seguem: as linhas da folha por mês (folha_lancamentos), as notas extras marcadas para somar
 * (notas_extras.soma_faturamento) e as notas marcadas "fora do faturamento" (notas_fora_faturamento), que saem dos
 * valores. Valores como gravados (2 casas), sem arredondar.
 */
class FaturamentoAjustes
{
    public const FOLHA = 'Folha de pagamento';

    public const EMPRESA = 'Empresa (folha e notas extras)';

    /** Sem as tabelas (migração ainda não rodou) tudo fica como antes, sem erro. Sem cache: é uma consulta leve. */
    private static function temTabelas(): bool
    {
        return Schema::hasTable('folha_lancamentos') && Schema::hasTable('notas_extras') && Schema::hasTable('notas_fora_faturamento');
    }

    /** Tira da consulta de notas as marcadas "fora do faturamento". */
    public static function semFora($q)
    {
        if (! self::temTabelas()) {
            return $q;
        }

        return $q->whereNotIn('id', fn (Builder $s) => $s->select('nota_id')->from('notas_fora_faturamento'));
    }

    /** Só as notas marcadas "fora do faturamento" (para contar quantas e quanto). */
    public static function soFora($q)
    {
        if (! self::temTabelas()) {
            return $q->whereRaw('1 = 0');
        }

        return $q->whereIn('id', fn (Builder $s) => $s->select('nota_id')->from('notas_fora_faturamento'));
    }

    /** Dos ids pedidos, os marcados "fora do faturamento", como [id => true]. */
    public static function foraEntre(array $ids): array
    {
        if (! $ids || ! self::temTabelas()) {
            return [];
        }
        $out = [];
        foreach (array_chunk(array_values($ids), 500) as $parte) {
            foreach (DB::table('notas_fora_faturamento')->whereIn('nota_id', $parte)->pluck('nota_id') as $id) {
                $out[$id] = true;
            }
        }

        return $out;
    }

    /** [mes => soma das linhas] dos meses com folha digitada (do ano, ou só do mês pedido). */
    public static function folha(int $ano, ?int $mes = null): array
    {
        if (! self::temTabelas()) {
            return [];
        }
        $out = [];
        $linhas = DB::table('folha_lancamentos')->where('ano', $ano)->when($mes, fn ($q) => $q->where('mes', $mes))->orderBy('mes')->get(['mes', 'valor']);
        foreach ($linhas as $l) {
            $out[(int) $l->mes] = ($out[(int) $l->mes] ?? 0.0) + (float) $l->valor;
        }
        /* tira só o ruído de ponto flutuante da soma (os valores gravados já têm 2 casas) */
        $out = array_map(fn ($v) => round($v, 2), $out);

        return array_filter($out, fn ($v) => $v != 0.0);
    }

    /**
     * Notas extras marcadas para somar, por data: [{data: 'Y-m-d', mes, descricao, categoria, valor}].
     * A categoria que não é das conhecidas vira 'outros'.
     */
    public static function extras(int $ano, ?int $mes = null): array
    {
        if (! self::temTabelas()) {
            return [];
        }

        return DB::table('notas_extras')->where('ano', $ano)->where('soma_faturamento', true)
            ->when($mes, fn ($q) => $q->where('mes', $mes))
            ->orderBy('data')->orderBy('id')->get()
            ->map(fn ($e) => [
                'data' => substr((string) $e->data, 0, 10), 'mes' => (int) $e->mes, 'descricao' => (string) $e->descricao,
                'categoria' => array_key_exists((string) $e->categoria, RelatorioFaturamentoXlsx::ROTULO_CAT) ? (string) $e->categoria : 'outros',
                'valor' => (float) $e->valor,
            ])->all();
    }

    /** Último dia do mês, a data da linha da folha. */
    public static function dataDaFolha(int $ano, int $mes): string
    {
        return Carbon::create($ano, $mes, 1)->endOfMonth()->format('Y-m-d');
    }

    /**
     * As linhas da empresa de um mês, já em ordem de data (a folha no último dia, depois dos extras do mesmo dia):
     * [{data, tipo: 'Folha'|'Extra', categoria (chave ou 'folha'), descricao, valor}].
     */
    public static function linhasDoMes(int $ano, int $mes, ?float $folha, array $extras): array
    {
        $out = [];
        foreach ($extras as $e) {
            $out[] = ['data' => $e['data'], 'tipo' => 'Extra', 'categoria' => $e['categoria'], 'descricao' => $e['descricao'], 'valor' => $e['valor'], 'ordem' => 0];
        }
        if ($folha) {
            $out[] = ['data' => self::dataDaFolha($ano, $mes), 'tipo' => 'Folha', 'categoria' => 'folha', 'descricao' => self::FOLHA, 'valor' => $folha, 'ordem' => 1];
        }
        usort($out, fn ($a, $b) => [$a['data'], $a['ordem']] <=> [$b['data'], $b['ordem']]);

        return $out;
    }
}
