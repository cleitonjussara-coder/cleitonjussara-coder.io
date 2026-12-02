<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Notas extras (build 686, 01/12/2026): lançamentos só para o faturamento; ano/mes sempre saem da data. */
class NotasExtrasTest extends TestCase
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

    private function corpo(array $extra = []): array
    {
        return $extra + ['data' => '2026-11-15', 'descricao' => 'Peças avulsas', 'categoria' => 'manutencao', 'valor' => 120.5];
    }

    public function test_nota_extra_criar_editar_apagar(): void
    {
        $g = $this->usuario('gestor');
        $lista = $this->actingAs($g, 'sanctum')->postJson('/api/notas-extras', $this->corpo())->assertOk()->json();
        $this->assertCount(1, $lista);
        $id = $lista[0]['id'];
        $this->assertSame(['id', 'data', 'mes', 'descricao', 'categoria', 'valor', 'soma_faturamento'], array_keys($lista[0]));
        $this->assertSame(120.5, $lista[0]['valor']);

        $lista = $this->actingAs($g, 'sanctum')->putJson("/api/notas-extras/$id", $this->corpo(['descricao' => 'Outra', 'valor' => 99]))->assertOk()->json();
        $this->assertSame('Outra', $lista[0]['descricao']);
        $this->assertEquals(99.0, $lista[0]["valor"]);
        $this->assertSame($g->id, DB::table('notas_extras')->value('alterado_por'));

        $this->actingAs($g, 'sanctum')->deleteJson("/api/notas-extras/$id")->assertOk()->assertExactJson([]);
        $this->assertSame(0, DB::table('notas_extras')->count());
    }

    public function test_nota_extra_nasce_sem_somar(): void
    {
        $g = $this->usuario('gestor');
        $lista = $this->actingAs($g, 'sanctum')->postJson('/api/notas-extras', $this->corpo())->assertOk()->json();
        $this->assertFalse($lista[0]['soma_faturamento']);
        $lista = $this->actingAs($g, 'sanctum')->postJson('/api/notas-extras', $this->corpo(['soma_faturamento' => true]))->assertOk()->json();
        $this->assertTrue(collect($lista)->contains('soma_faturamento', true));
    }

    public function test_soma_em_lote_marca_e_desmarca(): void
    {
        $g = $this->usuario('gestor');
        $this->actingAs($g, 'sanctum')->postJson('/api/notas-extras', $this->corpo());
        $this->actingAs($g, 'sanctum')->postJson('/api/notas-extras', $this->corpo(['descricao' => 'B']));
        $ids = DB::table('notas_extras')->pluck('id')->all();

        $lista = $this->actingAs($g, 'sanctum')->putJson('/api/notas-extras/soma', ['ids' => $ids, 'soma' => true])->assertOk()->json();
        $this->assertSame([true, true], array_column($lista, 'soma_faturamento'));
        $lista = $this->actingAs($g, 'sanctum')->putJson('/api/notas-extras/soma', ['ids' => [$ids[0]], 'soma' => false])->assertOk()->json();
        $this->assertSame(1, collect($lista)->where('soma_faturamento', true)->count());

        $this->actingAs($g, 'sanctum')->putJson('/api/notas-extras/soma', ['ids' => range(1, 501), 'soma' => true])->assertStatus(422);
    }

    public function test_mes_da_extra_sai_da_data(): void
    {
        $g = $this->usuario('gestor');
        $lista = $this->actingAs($g, 'sanctum')->postJson('/api/notas-extras', $this->corpo(['data' => '2026-03-02', 'ano' => 1999, 'mes' => 12]))->assertOk()->json();
        $this->assertSame(3, $lista[0]['mes']);
        $this->assertSame(2026, (int) DB::table('notas_extras')->value('ano'));
        $id = $lista[0]['id'];

        $this->actingAs($g, 'sanctum')->putJson("/api/notas-extras/$id", $this->corpo(['data' => '2025-08-31']))->assertOk();
        $l = DB::table('notas_extras')->first();
        $this->assertSame([2025, 8], [(int) $l->ano, (int) $l->mes]);

        $this->assertCount(0, $this->actingAs($g, 'sanctum')->getJson('/api/notas-extras?ano=2026')->assertOk()->json());
        $this->assertCount(1, $this->actingAs($g, 'sanctum')->getJson('/api/notas-extras?ano=2025')->assertOk()->json());
    }

    public function test_validacoes(): void
    {
        $g = $this->usuario('gestor');
        foreach ([
            ['valor' => 1.234], ['valor' => -1], ['valor' => 100000000], ['descricao' => ''], ['descricao' => str_repeat('a', 121)],
            ['categoria' => 'inventada'], ['data' => '15/11/2026'],
        ] as $ruim) {
            $this->actingAs($g, 'sanctum')->postJson('/api/notas-extras', $this->corpo($ruim))->assertStatus(422);
        }
        $this->assertSame(0, DB::table('notas_extras')->count());
    }

    public function test_colaborador_comum_recebe_403_em_todas_as_rotas(): void
    {
        $a = $this->usuario('colaborador');
        $this->actingAs($a, 'sanctum');
        $this->getJson('/api/notas-extras?ano=2026')->assertForbidden();
        $this->postJson('/api/notas-extras', $this->corpo())->assertForbidden();
        $this->putJson('/api/notas-extras/1', $this->corpo())->assertForbidden();
        $this->deleteJson('/api/notas-extras/1')->assertForbidden();
        $this->putJson('/api/notas-extras/soma', ['ids' => [1], 'soma' => true])->assertForbidden();
        $this->getJson('/api/custo-folha?ano=2026')->assertForbidden();
        $this->putJson('/api/custo-folha/total', ['ano' => 2026, 'mes' => 1, 'valor' => 1])->assertForbidden();
    }

    public function test_contador_pode(): void
    {
        $c = $this->usuario('contabilidade');
        $this->actingAs($c, 'sanctum')->postJson('/api/notas-extras', $this->corpo())->assertOk()->assertJsonCount(1);
    }
}
