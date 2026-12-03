<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Services\FaturamentoAjustes;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Build 693 (04/12/2026): a folha deixa rastro. Apagar é lógico (deleted_at/deleted_by; some das listas e de todos os
 * totais), o histórico guarda criação, edição (antes/depois) e exclusão com quem e quando, e a linha apagada por engano
 * volta pelo "Restaurar". O POST aceita o id gerado no app e é idempotente (a internet cai e o app tenta de novo).
 */
class FolhaHistoricoTest extends TestCase
{
    use RefreshDatabase;

    private function usuario(string $role, string $nome = ''): Colaborador
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'email' => Str::random(8).'@x.com']);
        $c->fill(['nome' => $nome ?: ucfirst($role), 'password' => 'segredo-123456', 'role' => $role, 'ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function migracao(): object
    {
        return require database_path('migrations/2026_12_04_000001_folha_exclusao_logica_e_historico.php');
    }

    public function test_apagar_e_logico_e_a_linha_some_da_lista_e_de_todos_os_totais(): void
    {
        $g = $this->usuario('gestor');
        $this->actingAs($g, 'sanctum');
        $fica = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'descricao' => 'Folha', 'valor' => 1000.10])->assertCreated()->json('id');
        $sai = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'descricao' => '13º', 'valor' => 500.25])->assertCreated()->json('id');

        $this->deleteJson('/api/folha/'.$sai)->assertOk();

        $linha = DB::table('folha_lancamentos')->where('id', $sai)->first();
        $this->assertNotNull($linha, 'a linha continua no banco');
        $this->assertNotNull($linha->deleted_at);
        $this->assertSame($g->id, $linha->deleted_by);

        $this->assertSame([$fica], array_column($this->getJson('/api/folha?ano=2026')->assertOk()->json('lancamentos'), 'id'));
        $this->assertSame([3 => 1000.10], FaturamentoAjustes::folha(2026));
        $this->assertCount(1, FaturamentoAjustes::linhasFolha(2026)[3]);
        $this->assertEqualsWithDelta(1000.10, $this->getJson('/api/arquivos/soma-total?ano=2026')->assertOk()->json('meses.2.folha'), 0.001);

        /* apagar de novo: já não está na lista */
        $this->deleteJson('/api/folha/'.$sai)->assertNotFound();
        /* editar a apagada: não volta sem querer */
        $this->putJson('/api/folha/'.$sai, ['valor' => 1])->assertStatus(409);
        $this->assertSame(500.25, (float) DB::table('folha_lancamentos')->where('id', $sai)->value('valor'));
    }

    public function test_historico_registra_criacao_edicao_e_exclusao_com_quem_quando_e_valores(): void
    {
        $g = $this->usuario('gestor', 'Gestora Ana');
        $this->actingAs($g, 'sanctum');
        $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 11, 'descricao' => 'Folha', 'valor' => 4000])->json('id');
        $this->putJson('/api/folha/'.$id, ['valor' => 4100.25, 'descricao' => 'Folha de novembro', 'data_pagamento' => '2026-12-05'])->assertOk();
        $this->deleteJson('/api/folha/'.$id)->assertOk();
        $this->postJson('/api/folha', ['ano' => 2025, 'mes' => 1, 'valor' => 9])->assertCreated();   // outro ano

        $h = $this->getJson('/api/folha/historico?ano=2026')->assertOk()->json('historico');
        $this->assertSame(['exclusao', 'edicao', 'criacao'], array_column($h, 'acao'));
        foreach ($h as $x) {
            $this->assertSame('Gestora Ana', $x['por_nome']);
            $this->assertSame($id, $x['folha_id']);
            $this->assertNotEmpty($x['alterado_em']);
        }
        $this->assertNull($h[2]['antes']);
        $this->assertSame(4000.0, (float) $h[2]['depois']['valor']);
        $this->assertSame(4000.0, (float) $h[1]['antes']['valor']);
        $this->assertSame(4100.25, (float) $h[1]['depois']['valor']);
        $this->assertSame('Folha de novembro', $h[1]['depois']['descricao']);
        $this->assertSame('2026-12-05', $h[1]['depois']['data_pagamento']);
        $this->assertSame(4100.25, (float) $h[0]['antes']['valor']);
        $this->assertNull($h[0]['depois']);
        $this->assertTrue($h[0]['pode_restaurar']);
        $this->assertFalse($h[1]['pode_restaurar']);

        /* edição que não muda nada não vira linha no histórico */
        $id2 = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 1, 'valor' => 10])->json('id');
        $this->putJson('/api/folha/'.$id2, ['valor' => '10.00', 'mes' => 1])->assertOk();
        $this->assertSame(1, DB::table('folha_historico')->where('folha_id', $id2)->count());
    }

    public function test_restaurar_devolve_a_linha_a_lista_e_aos_totais(): void
    {
        $g = $this->usuario('admin');
        $this->actingAs($g, 'sanctum');
        $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 4, 'valor' => 250.5])->json('id');
        $this->deleteJson('/api/folha/'.$id)->assertOk();
        $this->assertSame([], FaturamentoAjustes::folha(2026));

        $this->postJson('/api/folha/'.$id.'/restaurar')->assertOk()->assertJsonPath('id', $id);
        $this->assertSame([4 => 250.5], FaturamentoAjustes::folha(2026));
        $this->assertCount(1, $this->getJson('/api/folha?ano=2026')->json('lancamentos'));
        $this->assertNull(DB::table('folha_lancamentos')->where('id', $id)->value('deleted_at'));
        $h = $this->getJson('/api/folha/historico?ano=2026')->json('historico');
        $this->assertSame('restauracao', $h[0]['acao']);
        $this->assertFalse($h[1]['pode_restaurar'], 'a exclusão já foi desfeita');

        /* restaurar de novo não faz nada e não grava outra linha no histórico */
        $this->postJson('/api/folha/'.$id.'/restaurar')->assertOk();
        $this->assertSame(3, DB::table('folha_historico')->where('folha_id', $id)->count());
        $this->postJson('/api/folha/'.Str::uuid().'/restaurar')->assertNotFound();
    }

    public function test_permissoes_do_historico_e_do_restaurar(): void
    {
        $g = $this->usuario('gestor');
        $id = $this->actingAs($g, 'sanctum')->postJson('/api/folha', ['ano' => 2026, 'mes' => 2, 'valor' => 5])->json('id');
        $this->deleteJson('/api/folha/'.$id)->assertOk();

        $this->actingAs($this->usuario('colaborador'), 'sanctum');
        $this->getJson('/api/folha/historico?ano=2026')->assertForbidden();
        $this->postJson('/api/folha/'.$id.'/restaurar')->assertForbidden();

        /* o contador grava a folha (686/687): lê o histórico e restaura */
        $this->actingAs($this->usuario('contabilidade'), 'sanctum');
        $this->getJson('/api/folha/historico?ano=2026')->assertOk()->assertJsonCount(2, 'historico');
        $this->postJson('/api/folha/'.$id.'/restaurar')->assertOk();
    }

    public function test_post_com_id_do_app_e_idempotente(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        $id = (string) Str::uuid();
        $corpo = ['id' => $id, 'ano' => 2026, 'mes' => 11, 'descricao' => 'Folha', 'valor' => 1234.56];

        $this->postJson('/api/folha', $corpo)->assertCreated()->assertJsonPath('id', $id);
        /* a internet caiu depois de gravar e o app manda de novo: mesmo registro, sem duplicar */
        $this->postJson('/api/folha', $corpo)->assertOk()->assertJsonPath('id', $id)->assertJsonPath('valor', 1234.56);
        $this->assertSame(1, DB::table('folha_lancamentos')->count());
        $this->assertSame(1, DB::table('folha_historico')->where('folha_id', $id)->count(), 'a repetição não é outra criação');

        /* mesmo id com outros dados: devolve o que existe, sem trocar nada (o app compara e faz PUT) */
        $this->postJson('/api/folha', ['valor' => 99] + $corpo)->assertOk()->assertJsonPath('valor', 1234.56);
        $this->assertSame(1234.56, (float) DB::table('folha_lancamentos')->where('id', $id)->value('valor'));

        /* id em maiúsculas é o mesmo id */
        $this->postJson('/api/folha', ['id' => strtoupper($id)] + $corpo)->assertOk()->assertJsonPath('id', $id);
        $this->assertSame(1, DB::table('folha_lancamentos')->count());

        /* app antigo, sem id: continua criando */
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 11, 'valor' => 1])->assertCreated();
        $this->assertSame(2, DB::table('folha_lancamentos')->count());
    }

    public function test_post_com_id_invalido_ou_de_linha_apagada(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        foreach (['abc', '123', "x'\"><script>", str_repeat('a', 36), Str::uuid().'x', '{'.Str::uuid().'}'] as $ruim) {
            $this->postJson('/api/folha', ['id' => $ruim, 'ano' => 2026, 'mes' => 1, 'valor' => 1])->assertStatus(422);
        }
        $this->assertSame(0, DB::table('folha_lancamentos')->count());

        $id = (string) Str::uuid();
        $this->postJson('/api/folha', ['id' => $id, 'ano' => 2026, 'mes' => 1, 'valor' => 1])->assertCreated();
        $this->deleteJson('/api/folha/'.$id)->assertOk();
        $r = $this->postJson('/api/folha', ['id' => $id, 'ano' => 2026, 'mes' => 1, 'valor' => 1])->assertStatus(409);
        $this->assertStringContainsString('apagada', $r->json('message'));
        $this->assertNotNull(DB::table('folha_lancamentos')->where('id', $id)->value('deleted_at'), 'não ressuscita sem querer');
    }

    public function test_antes_da_migracao_lista_e_soma_como_antes_e_apagar_responde_503(): void
    {
        $this->migracao()->down();
        $this->assertTrue(Schema::hasTable('folha_historico'), 'o down() guarda o histórico (nada é apagado de vez)');
        $this->assertFalse(Schema::hasColumn('folha_lancamentos', 'deleted_at'));

        $this->actingAs($this->usuario('gestor'), 'sanctum');
        $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'valor' => 10])->assertCreated()->json('id');
        $this->putJson('/api/folha/'.$id, ['valor' => 20])->assertOk();
        $uuid = (string) Str::uuid();
        $this->postJson('/api/folha', ['id' => $uuid, 'ano' => 2026, 'mes' => 3, 'valor' => 5])->assertCreated();
        $this->postJson('/api/folha', ['id' => $uuid, 'ano' => 2026, 'mes' => 3, 'valor' => 5])->assertOk();
        $this->assertCount(2, $this->getJson('/api/folha?ano=2026')->assertOk()->json('lancamentos'));
        $this->assertSame([3 => 25.0], FaturamentoAjustes::folha(2026));
        $this->getJson('/api/arquivos/soma-total?ano=2026')->assertOk();

        $msg = 'Aplique a atualização do banco (Perfil → Atualizar estrutura do banco)';
        $this->deleteJson('/api/folha/'.$id)->assertStatus(503)->assertJsonPath('message', $msg);
        $this->assertSame(2, DB::table('folha_lancamentos')->count(), 'sem rastro, não apaga');
        $this->getJson('/api/folha/historico?ano=2026')->assertStatus(503)->assertJsonPath('message', $msg);
        $this->postJson('/api/folha/'.$id.'/restaurar')->assertStatus(503);

        /* depois da migração, tudo volta a funcionar com os dados que já estavam */
        $this->migracao()->up();
        $this->migracao()->up();   // idempotente
        $this->deleteJson('/api/folha/'.$id)->assertOk();
        $this->assertSame([3 => 5.0], FaturamentoAjustes::folha(2026));
        /* o down() guarda a tabela do histórico (sem as colunas ele não vale: 503 acima), então a criação e a edição feitas
           nesse intervalo ficam registradas; a exclusão é a de depois da migração */
        $h = $this->getJson('/api/folha/historico?ano=2026')->assertOk()->json('historico');
        $this->assertSame('exclusao', $h[0]['acao']);
        $this->assertSame(1, count(array_filter($h, fn ($x) => $x['acao'] === 'exclusao')));
    }

    /**
     * Revisão do 693 (I1): o código 692 não conhece deleted_at. O down() da migração não pode "ressuscitar" a linha apagada:
     * ela vai para folha_lancamentos_apagadas (nada é apagado de vez) e sai de folha_lancamentos, e assim o 692 soma certo.
     */
    public function test_down_da_migracao_guarda_as_apagadas_fora_da_folha(): void
    {
        $g = $this->usuario('gestor');
        $this->actingAs($g, 'sanctum');
        $fica = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'descricao' => 'Folha', 'valor' => 100.10])->json('id');
        $sai = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'descricao' => '13º', 'valor' => 50.25, 'data_pagamento' => '2026-03-30'])->json('id');
        $this->deleteJson('/api/folha/'.$sai)->assertOk();

        $this->migracao()->down();

        $this->assertFalse(Schema::hasColumn('folha_lancamentos', 'deleted_at'));
        $this->assertSame([$fica], DB::table('folha_lancamentos')->pluck('id')->all(), 'só a ativa fica para o 692');
        $this->assertSame([3 => 100.10], FaturamentoAjustes::folha(2026));
        $guardada = DB::table('folha_lancamentos_apagadas')->where('id', $sai)->first();
        $this->assertNotNull($guardada, 'a apagada é guardada, não some');
        $this->assertSame(50.25, (float) $guardada->valor);
        $this->assertSame('13º', $guardada->descricao);
        $this->assertSame('2026-03-30', substr((string) $guardada->data_pagamento, 0, 10));
        $this->assertSame($g->id, $guardada->deleted_by);
        $this->assertNotNull($guardada->deleted_at);

        /* down de novo (e up/down outra vez) não duplica nem perde nada */
        $this->migracao()->down();
        $this->migracao()->up();
        $this->migracao()->down();
        $this->assertSame(1, DB::table('folha_lancamentos_apagadas')->count());
        $this->assertSame(1, DB::table('folha_lancamentos')->count());
    }

    /** Executa $antes uma única vez, logo antes da primeira consulta SQL que casa com $padrao (simula outra requisição no meio). */
    private function antesDe(string $padrao, \Closure $antes): void
    {
        $feito = false;
        DB::connection()->beforeExecuting(function ($sql) use ($padrao, $antes, &$feito) {
            if (! $feito && preg_match($padrao, $sql)) {
                $feito = true;
                $antes();
            }
        });
    }

    /** M1: duas exclusões ao mesmo tempo — a segunda não afeta linha nenhuma: 404 e nenhum histórico a mais. */
    public function test_exclusao_concorrente_nao_grava_historico_duplicado(): void
    {
        $g = $this->usuario('gestor');
        $this->actingAs($g, 'sanctum');
        $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'valor' => 10])->json('id');
        $this->antesDe('/^update .folha_lancamentos. set .deleted_at./i', fn () => DB::table('folha_lancamentos')->where('id', $id)
            ->update(['deleted_at' => now(), 'deleted_by' => 'outra-req']));

        $this->deleteJson('/api/folha/'.$id)->assertNotFound();
        $this->assertSame(0, DB::table('folha_historico')->where('folha_id', $id)->where('acao', 'exclusao')->count());
        $this->assertSame('outra-req', DB::table('folha_lancamentos')->where('id', $id)->value('deleted_by'));
    }

    /** M1: restauração concorrente — quem não restaurou de fato não grava histórico. */
    public function test_restauracao_concorrente_nao_grava_historico_duplicado(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'valor' => 10])->json('id');
        $this->deleteJson('/api/folha/'.$id)->assertOk();
        $this->antesDe('/^update .folha_lancamentos. set .deleted_at. = \?, .deleted_by. = \?/i', fn () => DB::table('folha_lancamentos')
            ->where('id', $id)->update(['deleted_at' => null, 'deleted_by' => null]));

        $this->postJson('/api/folha/'.$id.'/restaurar')->assertOk()->assertJsonPath('id', $id);
        $this->assertSame(0, DB::table('folha_historico')->where('folha_id', $id)->where('acao', 'restauracao')->count());
    }

    /** M2: a linha foi apagada entre a leitura e a gravação da edição — 409, sem gravar nem registrar edição. */
    public function test_edicao_de_linha_apagada_no_meio_responde_409(): void
    {
        $this->actingAs($this->usuario('gestor'), 'sanctum');
        $id = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'valor' => 10])->json('id');
        $this->antesDe('/^update .folha_lancamentos. set .updated_at./i', fn () => DB::table('folha_lancamentos')->where('id', $id)
            ->update(['deleted_at' => now()]));

        $this->putJson('/api/folha/'.$id, ['valor' => 99])->assertStatus(409);
        $this->assertSame(10.0, (float) DB::table('folha_lancamentos')->where('id', $id)->value('valor'));
        $this->assertSame(0, DB::table('folha_historico')->where('folha_id', $id)->where('acao', 'edicao')->count());
    }
}
