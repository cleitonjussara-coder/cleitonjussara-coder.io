<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Custo da folha por pessoa e mês (29/11/2026, pedido do Cleiton): entra no faturamento da Equipe. Gestor, admin e
 * contador veem e preenchem; o colaborador não vê nem o próprio.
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

    private function salvar(Colaborador $quem, array $itens, int $ano = 2026, int $mes = 11)
    {
        return $this->actingAs($quem, 'sanctum')->putJson('/api/custo-folha', compact('ano', 'mes', 'itens'));
    }

    public function test_gestor_salva_e_le_o_ano(): void
    {
        $g = $this->usuario('gestor');
        $a = $this->usuario('colaborador');
        $b = $this->usuario('colaborador');

        $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => 4350.00], ['colaborador_id' => $b->id, 'valor' => 3980.55]])->assertOk();
        $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => 100]], 2026, 10)->assertOk();
        $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => 7]], 2025, 11)->assertOk();

        $linhas = collect($this->actingAs($g, 'sanctum')->getJson('/api/custo-folha?ano=2026')->assertOk()->json());
        $this->assertCount(3, $linhas);
        $this->assertSame(3980.55, (float) $linhas->firstWhere('colaborador_id', $b->id)['valor']);
        $this->assertEqualsCanonicalizing([10, 11], $linhas->where('colaborador_id', $a->id)->pluck('mes')->all());
    }

    public function test_regravar_troca_o_valor_e_so_mexe_em_quem_veio(): void
    {
        $g = $this->usuario('admin');
        $a = $this->usuario('colaborador');
        $b = $this->usuario('colaborador');
        $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => 10], ['colaborador_id' => $b->id, 'valor' => 20]])->assertOk();

        $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => 11.5]])->assertOk();

        $this->assertSame(2, DB::table('custos_folha')->count());
        $this->assertSame(11.5, (float) DB::table('custos_folha')->where('colaborador_id', $a->id)->value('valor'));
        $this->assertSame(20.0, (float) DB::table('custos_folha')->where('colaborador_id', $b->id)->value('valor'));
        $this->assertSame($g->id, DB::table('custos_folha')->where('colaborador_id', $a->id)->value('alterado_por'));
    }

    public function test_vazio_ou_zero_apaga(): void
    {
        $g = $this->usuario('gestor');
        $a = $this->usuario('colaborador');
        $b = $this->usuario('colaborador');
        $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => 10], ['colaborador_id' => $b->id, 'valor' => 20]])->assertOk();

        $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => null], ['colaborador_id' => $b->id, 'valor' => 0]])->assertOk()->assertExactJson([]);

        $this->assertSame(0, DB::table('custos_folha')->count());
    }

    public function test_contador_ve_e_preenche(): void
    {
        $c = $this->usuario('contabilidade');
        $a = $this->usuario('colaborador');

        $this->salvar($c, [['colaborador_id' => $a->id, 'valor' => 50]])->assertOk();
        $this->actingAs($c, 'sanctum')->getJson('/api/custo-folha?ano=2026')->assertOk()->assertJsonCount(1);
    }

    public function test_colaborador_nao_ve_nem_grava(): void
    {
        $a = $this->usuario('colaborador');

        $this->actingAs($a, 'sanctum')->getJson('/api/custo-folha?ano=2026')->assertForbidden();
        $this->salvar($a, [['colaborador_id' => $a->id, 'valor' => 9999]])->assertForbidden();
        $this->assertSame(0, DB::table('custos_folha')->count());
    }

    public function test_sem_login(): void
    {
        $this->getJson('/api/custo-folha?ano=2026')->assertUnauthorized();
    }

    public function test_recusa_valor_ruim_sem_gravar_nada(): void
    {
        $g = $this->usuario('gestor');
        $a = $this->usuario('colaborador');
        $b = $this->usuario('colaborador');

        foreach ([-1, 'abc', 10.555, 100000000] as $ruim) {
            $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => 10], ['colaborador_id' => $b->id, 'valor' => $ruim]])->assertStatus(422);
        }
        $this->salvar($g, [['colaborador_id' => (string) Str::uuid(), 'valor' => 10]])->assertStatus(422);
        $this->salvar($g, [['colaborador_id' => $a->id, 'valor' => 10]], 2026, 13)->assertStatus(422);
        $this->salvar($g, [['colaborador_id' => $a->id]])->assertStatus(422);   // sem a chave valor não é "apagar"

        $this->assertSame(0, DB::table('custos_folha')->count());
    }
}
