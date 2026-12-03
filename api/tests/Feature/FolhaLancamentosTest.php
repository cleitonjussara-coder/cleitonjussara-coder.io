<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Services\FaturamentoAjustes;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Folha por linhas (build 687, 03/12/2026): várias linhas por mês, cada uma com descrição, valor e data de pagamento.
 * Gestor, admin e contador leem e gravam (como no 686); o colaborador não.
 */
class FolhaLancamentosTest extends TestCase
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

    public function test_crud_com_duas_linhas_no_mesmo_mes(): void
    {
        $g = $this->usuario('gestor');
        $this->actingAs($g, 'sanctum');

        $a = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 11, 'descricao' => '1ª parcela do 13º', 'valor' => 1500.5, 'data_pagamento' => '2026-11-30'])
            ->assertCreated()->json();
        $b = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 11, 'descricao' => 'Folha de novembro', 'valor' => 4000])->assertCreated()->json();
        $this->postJson('/api/folha', ['ano' => 2025, 'mes' => 11, 'valor' => 9])->assertCreated();

        $this->assertTrue(Str::isUuid($a['id']));
        $this->assertNotSame($a['id'], $b['id']);
        $this->assertSame($g->id, DB::table('folha_lancamentos')->where('id', $a['id'])->value('created_by'));

        $lista = $this->getJson('/api/folha?ano=2026')->assertOk()->json('lancamentos');
        $this->assertCount(2, $lista);
        $this->assertEqualsCanonicalizing(['1ª parcela do 13º', 'Folha de novembro'], array_column($lista, 'descricao'));
        $this->assertEqualsCanonicalizing([1500.5, 4000.0], array_map('floatval', array_column($lista, 'valor')));
        $this->assertContains('2026-11-30', array_column($lista, 'data_pagamento'));
        $this->assertSame(['id', 'ano', 'mes', 'descricao', 'valor', 'data_pagamento'], array_keys($lista[0]));

        $this->putJson('/api/folha/'.$b['id'], ['ano' => 2026, 'mes' => 12, 'descricao' => 'Folha de dezembro', 'valor' => 4100.25, 'data_pagamento' => null])->assertOk();
        $this->assertSame(12, (int) DB::table('folha_lancamentos')->where('id', $b['id'])->value('mes'));
        $this->assertSame(4100.25, (float) DB::table('folha_lancamentos')->where('id', $b['id'])->value('valor'));

        $this->deleteJson('/api/folha/'.$a['id'])->assertOk();
        /* build 693: exclusão lógica (a linha fica no banco com deleted_at e sai da lista; ver FolhaHistoricoTest) */
        $this->assertNotNull(DB::table('folha_lancamentos')->where('id', $a['id'])->value('deleted_at'));
        $this->assertCount(1, $this->getJson('/api/folha?ano=2026')->json('lancamentos'));
        $this->putJson('/api/folha/nao-existe', ['ano' => 2026, 'mes' => 1, 'valor' => 1])->assertNotFound();
        $this->deleteJson('/api/folha/nao-existe')->assertNotFound();
    }

    public function test_ano_padrao_e_o_de_brasilia_e_descricao_opcional(): void
    {
        $this->actingAs($this->usuario('admin'), 'sanctum');
        $r = $this->postJson('/api/folha', ['mes' => 3, 'valor' => 10])->assertCreated()->json();
        $this->assertSame((int) now('America/Sao_Paulo')->year, (int) $r['ano']);
        $this->assertNull($r['descricao']);
        $this->getJson('/api/folha')->assertOk()->assertJsonCount(1, 'lancamentos');
    }

    public function test_validacao(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        $ok = ['ano' => 2026, 'mes' => 11, 'valor' => 10];
        foreach ([['valor' => 0], ['valor' => -5], ['valor' => 10.555], ['valor' => 'abc'], ['mes' => 13], ['mes' => 0],
            ['descricao' => str_repeat('a', 61)], ['data_pagamento' => 'ontem']] as $ruim) {
            $this->postJson('/api/folha', $ruim + $ok)->assertStatus(422);
        }
        $this->assertSame(0, DB::table('folha_lancamentos')->count());
        $this->postJson('/api/folha', ['valor' => 10.55, 'descricao' => str_repeat('a', 60)] + $ok)->assertCreated();
        $this->assertSame(10.55, (float) DB::table('folha_lancamentos')->value('valor'));
    }

    public function test_edicao_com_ano_nulo_ou_vazio_mantem_o_ano(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 4, 'valor' => 10])->json('id');
        foreach ([null, ''] as $vazio) {
            $this->putJson('/api/folha/'.$id, ['ano' => $vazio, 'valor' => 11])->assertOk()->assertJsonPath('ano', 2026);
            $this->assertSame(2026, (int) DB::table('folha_lancamentos')->where('id', $id)->value('ano'));
        }
        $this->getJson('/api/folha?ano=2026')->assertJsonCount(1, 'lancamentos');
        $this->putJson('/api/folha/'.$id, ['ano' => 2027])->assertOk()->assertJsonPath('ano', 2027);
    }

    public function test_valores_com_duas_casas_sao_gravados_exatos(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        foreach ([100.10, '100.10', 0.30, '0.30', 0.01] as $v) {
            $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 2, 'valor' => $v])->assertCreated()->json('id');
            $this->assertSame(number_format((float) $v, 2, '.', ''), number_format((float) DB::table('folha_lancamentos')->where('id', $id)->value('valor'), 2, '.', ''));
            $this->assertSame((float) $v, (float) DB::table('folha_lancamentos')->where('id', $id)->value('valor'));
        }
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 2, 'valor' => 10.555])->assertStatus(422);
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 2, 'valor' => '10.555'])->assertStatus(422);
    }

    public function test_ano_e_data_invalidos_sao_recusados(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        foreach ([1999, 2100] as $ano) {
            $this->postJson('/api/folha', ['ano' => $ano, 'mes' => 1, 'valor' => 1])->assertStatus(422);
        }
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 1, 'valor' => 1, 'data_pagamento' => '2026-02-31'])->assertStatus(422);
        $this->getJson('/api/folha?ano=1999')->assertStatus(422);
        $this->assertSame(0, DB::table('folha_lancamentos')->count());
    }

    public function test_migracao_rodada_duas_vezes_nao_duplica(): void
    {
        $arquivo = require database_path('migrations/2026_12_03_000002_create_folha_lancamentos.php');
        $arquivo->down();
        DB::table('folha_totais')->insert(['ano' => 2026, 'mes' => 10, 'valor' => 5, 'created_at' => now(), 'updated_at' => now()]);
        $arquivo->up();
        $arquivo->up();
        $this->assertSame(1, DB::table('folha_lancamentos')->count());
    }

    public function test_colaborador_nao_ve_nem_grava(): void
    {
        $c = $this->usuario('colaborador');
        $g = $this->usuario('gestor');
        $id = $this->actingAs($g, 'sanctum')->postJson('/api/folha', ['ano' => 2026, 'mes' => 1, 'valor' => 1])->json('id');

        $this->actingAs($c, 'sanctum');
        $this->getJson('/api/folha?ano=2026')->assertForbidden();
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 1, 'valor' => 1])->assertForbidden();
        $this->putJson('/api/folha/'.$id, ['ano' => 2026, 'mes' => 1, 'valor' => 2])->assertForbidden();
        $this->deleteJson('/api/folha/'.$id)->assertForbidden();
        $this->assertSame(1, DB::table('folha_lancamentos')->count());
    }

    /** Política do 686 mantida: o contador lê e grava a folha. */
    public function test_contador_le_e_grava_como_no_686(): void
    {
        $this->actingAs($this->usuario('contabilidade'), 'sanctum');
        $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 5, 'valor' => 50])->assertCreated()->json('id');
        $this->putJson('/api/folha/'.$id, ['ano' => 2026, 'mes' => 5, 'valor' => 60])->assertOk();
        $this->getJson('/api/folha?ano=2026')->assertOk()->assertJsonCount(1, 'lancamentos');
        $this->deleteJson('/api/folha/'.$id)->assertOk();
    }

    public function test_rotas_antigas_do_total_unico_sairam(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        $this->getJson('/api/custo-folha?ano=2026')->assertNotFound();
        $this->putJson('/api/custo-folha/total', ['ano' => 2026, 'mes' => 1, 'valor' => 1])->assertStatus(404);
    }

    public function test_migracao_copia_folha_totais_sem_apagar(): void
    {
        $arquivo = require database_path('migrations/2026_12_03_000002_create_folha_lancamentos.php');
        $arquivo->down();
        $agora = now();
        DB::table('folha_totais')->insert([
            ['ano' => 2026, 'mes' => 10, 'valor' => 100.5, 'created_at' => $agora, 'updated_at' => $agora],
            ['ano' => 2026, 'mes' => 11, 'valor' => 200, 'created_at' => $agora, 'updated_at' => $agora],
        ]);

        $arquivo->up();

        $l = DB::table('folha_lancamentos')->orderBy('mes')->get();
        $this->assertCount(2, $l);
        $this->assertSame('Folha', $l[0]->descricao);
        $this->assertNull($l[0]->data_pagamento);
        $this->assertSame(100.5, (float) $l[0]->valor);
        $this->assertSame(11, (int) $l[1]->mes);
        $this->assertTrue(Str::isUuid($l[0]->id));
        $this->assertSame(2, DB::table('folha_totais')->count(), 'folha_totais não é apagada');
    }

    public function test_folha_do_faturamento_soma_as_linhas_do_mes(): void
    {
        $g = $this->usuario('gestor');
        $this->actingAs($g, 'sanctum');
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 11, 'descricao' => '13º', 'valor' => 1000.10]);
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 11, 'descricao' => 'Folha', 'valor' => 2000.20]);
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 12, 'valor' => 5]);
        $this->postJson('/api/folha', ['ano' => 2025, 'mes' => 11, 'valor' => 7]);

        $this->assertEqualsWithDelta(3000.30, FaturamentoAjustes::folha(2026)[11], 0.001);
        $this->assertSame([11, 12], array_keys(FaturamentoAjustes::folha(2026)));
        $this->assertSame([12 => 5.0], FaturamentoAjustes::folha(2026, 12));
        $this->assertSame([], FaturamentoAjustes::folha(2024));
    }
}
