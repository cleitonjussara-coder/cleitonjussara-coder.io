<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * Total da folha por mês, notas extras e notas fora do faturamento (build 686): a migração cria as três tabelas e
 * leva a soma do custo por pessoa (custos_folha) para o total do mês, sem apagar nada.
 */
class FolhaTotalMigracaoTest extends TestCase
{
    use RefreshDatabase;

    public function test_migracao_soma_custos_por_pessoa_em_total_do_mes(): void
    {
        // Volta ao estado anterior à migração e semeia o custo por pessoa.
        $arquivo = require database_path('migrations/2026_12_01_000001_create_folha_total_extras_fora.php');
        $arquivo->down();

        $agora = now();
        $linha = fn (string $c, int $ano, int $mes, float $v) => [
            'colaborador_id' => $c, 'ano' => $ano, 'mes' => $mes, 'valor' => $v,
            'created_at' => $agora, 'updated_at' => $agora,
        ];
        DB::table('custos_folha')->insert([
            $linha('a0000000-0000-0000-0000-000000000001', 2026, 11, 100.50),
            $linha('a0000000-0000-0000-0000-000000000002', 2026, 11, 200.25),
            $linha('a0000000-0000-0000-0000-000000000001', 2026, 10, 7.00),
        ]);

        $arquivo->up();

        $this->assertSame(300.75, (float) DB::table('folha_totais')->where('ano', 2026)->where('mes', 11)->value('valor'));
        $this->assertSame(7.0, (float) DB::table('folha_totais')->where('ano', 2026)->where('mes', 10)->value('valor'));
        $this->assertSame(2, DB::table('folha_totais')->count());
        $this->assertSame(3, DB::table('custos_folha')->count(), 'custos_folha não é apagada');
    }

    public function test_cria_as_tres_tabelas_com_unicidade(): void
    {
        $this->assertTrue(Schema::hasTable('folha_totais'));
        $this->assertTrue(Schema::hasTable('notas_extras'));
        $this->assertTrue(Schema::hasTable('notas_fora_faturamento'));

        $agora = now();
        DB::table('folha_totais')->insert(['ano' => 2026, 'mes' => 11, 'valor' => 1, 'created_at' => $agora, 'updated_at' => $agora]);
        $this->expectException(\Illuminate\Database\QueryException::class);
        DB::table('folha_totais')->insert(['ano' => 2026, 'mes' => 11, 'valor' => 2, 'created_at' => $agora, 'updated_at' => $agora]);
    }

    public function test_nota_fora_do_faturamento_aceita_uma_vez_so_por_nota(): void
    {
        $agora = now();
        DB::table('notas_fora_faturamento')->insert(['nota_id' => 'abc', 'created_at' => $agora, 'updated_at' => $agora]);
        $this->expectException(\Illuminate\Database\QueryException::class);
        DB::table('notas_fora_faturamento')->insert(['nota_id' => 'abc', 'created_at' => $agora, 'updated_at' => $agora]);
    }
}
