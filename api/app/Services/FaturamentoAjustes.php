<?php

namespace App\Services;

use App\Models\Nota;
use Illuminate\Contracts\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * O que o Resumo da Equipe marca no faturamento (build 686, 01/12/2026) e que a Planilha de Faturamento, o PDF do mês e a
 * pasta Faturamento seguem: as linhas da folha por mês (folha_lancamentos) e as notas marcadas "fora do faturamento"
 * (notas_fora_faturamento), que saem dos valores. Valores como gravados (2 casas), sem arredondar.
 *
 * Build 687 (03/12/2026): a nota extra é uma nota de Faturamento marcada (notas.nota_extra) e só soma com a chave
 * "incluir notas extras" (parâmetro extras=1); a marcada "fora" nunca soma. As notas extras digitadas do 686
 * (tabela notas_extras) saíram de uso: a tabela e os dados ficam, nada mais as lê.
 */
class FaturamentoAjustes
{
    public const FOLHA = 'Folha de pagamento';

    public const EMPRESA = 'Empresa (folha de pagamento)';

    /**
     * Cada parte olha só a própria tabela (build 687): as marcas "fora" (notas_fora_faturamento, do 686) continuam valendo
     * mesmo antes da migração da folha por linhas. Sem cache: é uma consulta leve.
     */
    private static function temFora(): bool
    {
        return Schema::hasTable('notas_fora_faturamento');
    }

    /**
     * De onde vem a folha: folha_lancamentos (687) ou, antes dessa migração, folha_totais (686, um total por mês), para a
     * folha não sumir dos relatórios no intervalo. null = nenhuma das duas.
     */
    private static function linhasDaFolha(int $ano, ?int $mes)
    {
        if (Schema::hasTable('folha_lancamentos')) {
            /* build 693: a linha apagada (exclusão lógica) sai de todos os totais; antes da migração não há coluna */
            return DB::table('folha_lancamentos')->where('ano', $ano)->when($mes, fn ($q) => $q->where('mes', $mes))
                ->when(Schema::hasColumn('folha_lancamentos', 'deleted_at'), fn ($q) => $q->whereNull('deleted_at'))
                ->orderBy('mes')->orderByRaw('data_pagamento IS NULL')->orderBy('data_pagamento')->orderBy('created_at')->get();
        }
        if (Schema::hasTable('folha_totais')) {
            return DB::table('folha_totais')->where('ano', $ano)->when($mes, fn ($q) => $q->where('mes', $mes))->orderBy('mes')
                ->get(['mes', 'valor'])->map(fn ($l) => (object) ['mes' => $l->mes, 'valor' => $l->valor, 'descricao' => null, 'data_pagamento' => null]);
        }

        return null;
    }

    /** Tira da consulta de notas as notas extras. Sem a coluna (antes da migração) nenhuma nota é extra. */
    public static function semExtras($q)
    {
        if (! Nota::temNotaExtra()) {
            return $q;
        }

        return $q->where(fn ($w) => $w->where('notas.nota_extra', false)->orWhereNull('notas.nota_extra'));
    }

    /** Só as notas extras. */
    public static function soExtras($q)
    {
        if (! Nota::temNotaExtra()) {
            return $q->whereRaw('1 = 0');
        }

        return $q->where('notas.nota_extra', true);
    }

    /** A chave "incluir notas extras": ligada, a consulta fica como está; desligada, as extras saem. */
    public static function comExtras($q, bool $incluir)
    {
        return $incluir ? $q : self::semExtras($q);
    }

    /** Tira da consulta de notas as marcadas "fora do faturamento". */
    public static function semFora($q)
    {
        if (! self::temFora()) {
            return $q;
        }

        return $q->whereNotIn('id', fn (Builder $s) => $s->select('nota_id')->from('notas_fora_faturamento'));
    }

    /** Só as notas marcadas "fora do faturamento" (para contar quantas e quanto). */
    public static function soFora($q)
    {
        if (! self::temFora()) {
            return $q->whereRaw('1 = 0');
        }

        return $q->whereIn('id', fn (Builder $s) => $s->select('nota_id')->from('notas_fora_faturamento'));
    }

    /** Dos ids pedidos, os marcados "fora do faturamento", como [id => true]. */
    public static function foraEntre(array $ids): array
    {
        if (! $ids || ! self::temFora()) {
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
        $linhas = self::linhasDaFolha($ano, $mes);
        if ($linhas === null) {
            return [];
        }
        $out = [];
        foreach ($linhas as $l) {
            $out[(int) $l->mes] = ($out[(int) $l->mes] ?? 0.0) + (float) $l->valor;
        }
        /* tira só o ruído de ponto flutuante da soma (os valores gravados já têm 2 casas) */
        $out = array_map(fn ($v) => round($v, 2), $out);

        return array_filter($out, fn ($v) => $v != 0.0);
    }

    /** Último dia do mês, a data da linha da folha. */
    public static function dataDaFolha(int $ano, int $mes): string
    {
        return Carbon::create($ano, $mes, 1)->endOfMonth()->format('Y-m-d');
    }

    /**
     * Uma linha por lançamento da folha (build 687, para a planilha e o PDF): [mes => [{data, tipo: 'Folha', categoria: 'folha',
     * descricao, valor}]]. A data é o último dia do mês escolhido na linha; a descrição leva o texto da linha e a data de
     * pagamento, quando houver. A soma por mês é a mesma de folha().
     */
    public static function linhasFolha(int $ano, ?int $mes = null): array
    {
        $linhas = self::linhasDaFolha($ano, $mes);
        if ($linhas === null) {
            return [];
        }
        $out = [];
        foreach ($linhas as $l) {
            if ((float) $l->valor == 0.0) {
                continue;
            }
            $desc = self::FOLHA;
            if (trim((string) $l->descricao) !== '') {
                $desc .= ' — '.trim($l->descricao);
            }
            if ($l->data_pagamento) {
                $desc .= ' (pago em '.Carbon::parse($l->data_pagamento)->format('d/m/Y').')';
            }
            $out[(int) $l->mes][] = ['data' => self::dataDaFolha($ano, (int) $l->mes), 'tipo' => 'Folha', 'categoria' => 'folha', 'descricao' => $desc, 'valor' => (float) $l->valor];
        }

        return $out;
    }
}
