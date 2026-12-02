<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Notas reais tiradas da soma do faturamento sem serem apagadas (build 686, 01/12/2026). */
class FaturamentoForaTest extends TestCase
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

    private function nota(Colaborador $dono): string
    {
        $id = (string) Str::uuid();
        DB::table('notas')->insert([
            'id' => $id, 'user_id' => $dono->id, 'tipo' => 'RDA', 'subtipo' => 'Outros', 'valor' => 10,
            'data' => '2026-11-01', 'mes' => 11, 'ano' => 2026, 'deleted' => false,
            'created_at' => now(), 'updated_at' => now(),
        ]);

        return $id;
    }

    public function test_marcar_e_desmarcar(): void
    {
        $g = $this->usuario('gestor');
        $a = $this->nota($g);
        $b = $this->nota($g);

        $this->actingAs($g, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => [$a, $b], 'fora' => true])
            ->assertOk()->assertJsonCount(2, 'ids');
        $this->actingAs($g, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => [$a], 'fora' => false])
            ->assertOk()->assertExactJson(['ids' => [$b]]);
        $this->actingAs($g, 'sanctum')->getJson('/api/faturamento/fora')->assertOk()->assertExactJson(['ids' => [$b]]);
        $this->assertSame($g->id, DB::table('notas_fora_faturamento')->value('alterado_por'));
    }

    public function test_marcar_duas_vezes_nao_duplica(): void
    {
        $g = $this->usuario('gestor');
        $a = $this->nota($g);
        $this->actingAs($g, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => [$a], 'fora' => true])->assertOk();
        $this->actingAs($g, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => [$a, $a], 'fora' => true])
            ->assertOk()->assertExactJson(['ids' => [$a]]);
        $this->assertSame(1, DB::table('notas_fora_faturamento')->count());
    }

    public function test_id_inexistente_e_ignorado(): void
    {
        $g = $this->usuario('gestor');
        $a = $this->nota($g);
        $this->actingAs($g, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => [$a, (string) Str::uuid()], 'fora' => true])
            ->assertOk()->assertExactJson(['ids' => [$a]]);
    }

    public function test_mais_de_500_ids_e_recusado(): void
    {
        $g = $this->usuario('gestor');
        $ids = array_map(fn () => (string) Str::uuid(), range(1, 501));
        $this->actingAs($g, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => $ids, 'fora' => true])->assertStatus(422);
    }

    public function test_colaborador_comum_403(): void
    {
        $c = $this->usuario('colaborador');
        $a = $this->nota($c);
        $this->actingAs($c, 'sanctum')->getJson('/api/faturamento/fora')->assertForbidden();
        $this->actingAs($c, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => [$a], 'fora' => true])->assertForbidden();
        $this->assertSame(0, DB::table('notas_fora_faturamento')->count());
    }

    public function test_contador_marca(): void
    {
        $dono = $this->usuario('colaborador');
        $a = $this->nota($dono);
        $k = $this->usuario('contabilidade');
        $this->actingAs($k, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => [$a], 'fora' => true])
            ->assertOk()->assertExactJson(['ids' => [$a]]);
    }

    public function test_lista_de_ids_vazia_e_recusada(): void
    {
        $g = $this->usuario('gestor');
        $this->actingAs($g, 'sanctum')->putJson('/api/faturamento/fora', ['ids' => [], 'fora' => true])->assertStatus(422);
    }
}
