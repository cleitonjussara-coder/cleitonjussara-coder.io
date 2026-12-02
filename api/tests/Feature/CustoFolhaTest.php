<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Total da folha por mês (build 686, 01/12/2026): um valor por mês, entra no faturamento da Equipe.
 * Gestor, admin e contador veem e preenchem; o colaborador não.
 */
class CustoFolhaTest extends TestCase
{
    use RefreshDatabase;

    private function usuario(string $role): Colaborador
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'email' => Str::random(8).'@x.com']);
        $c->fill(['nome' => ucfirst($role), 'password' => 'segredo-123456', 'role' => $role, 'ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function gravar(Colaborador $quem, $valor, int $ano = 2026, int $mes = 11)
    {
        return $this->actingAs($quem, 'sanctum')->putJson('/api/custo-folha/total', compact('ano', 'mes', 'valor'));
    }

    public function test_total_do_mes_grava_e_zero_apaga(): void
    {
        $g = $this->usuario('gestor');

        $this->gravar($g, 4350.55)->assertOk()->assertExactJson(['totais' => [['mes' => 11, 'valor' => 4350.55]]]);
        $this->gravar($g, 100, 2026, 10)->assertOk();
        $this->gravar($g, 7, 2025, 11)->assertOk();
        $this->gravar($g, 4400)->assertOk();   // regravar troca
        $this->assertSame(3, DB::table('folha_totais')->count());
        $this->assertSame($g->id, DB::table('folha_totais')->where(['ano' => 2026, 'mes' => 11])->value('alterado_por'));

        $this->actingAs($g, 'sanctum')->getJson('/api/custo-folha?ano=2026')->assertOk()
            ->assertExactJson(['totais' => [['mes' => 10, 'valor' => 100.0], ['mes' => 11, 'valor' => 4400.0]]]);

        $this->gravar($g, 0)->assertOk();
        $this->gravar($g, null, 2026, 10)->assertOk()->assertExactJson(['totais' => []]);
        $this->assertSame(1, DB::table('folha_totais')->count());   // só o de 2025 sobra
    }

    public function test_valor_com_tres_casas_e_recusado(): void
    {
        $g = $this->usuario('gestor');
        foreach ([10.555, 'abc', 100000000] as $ruim) {
            $this->gravar($g, $ruim)->assertStatus(422);
        }
        $this->gravar($g, 10, 2026, 13)->assertStatus(422);
        $this->assertSame(0, DB::table('folha_totais')->count());
    }

    public function test_valor_negativo_e_recusado(): void
    {
        $g = $this->usuario('admin');
        $this->gravar($g, -1)->assertStatus(422);
        $this->assertSame(0, DB::table('folha_totais')->count());
    }

    public function test_contador_pode(): void
    {
        $c = $this->usuario('contabilidade');

        $this->gravar($c, 50)->assertOk();
        $this->actingAs($c, 'sanctum')->getJson('/api/custo-folha?ano=2026')->assertOk()->assertJsonCount(1, 'totais');
    }

    public function test_colaborador_nao_ve_nem_grava(): void
    {
        $a = $this->usuario('colaborador');

        $this->actingAs($a, 'sanctum')->getJson('/api/custo-folha?ano=2026')->assertForbidden();
        $this->gravar($a, 9999)->assertForbidden();
        $this->assertSame(0, DB::table('folha_totais')->count());
    }

    public function test_sem_login(): void
    {
        $this->getJson('/api/custo-folha?ano=2026')->assertUnauthorized();
    }

    public function test_rota_por_pessoa_foi_removida(): void
    {
        $g = $this->usuario('gestor');
        $this->actingAs($g, 'sanctum')->putJson('/api/custo-folha', ['ano' => 2026, 'mes' => 11, 'itens' => []])->assertStatus(405);
    }
}
