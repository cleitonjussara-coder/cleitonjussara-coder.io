<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\MesFechado;
use App\Models\Nota;
use App\Services\PushService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * 04/12/2026 — verificação de 30/11 (decisões do Cleiton):
 *  defeito 11: a folha de um mês fechado não muda (criar, alterar, apagar, restaurar) — 423, como notas e repasses;
 *  defeito 10: quem tem holerite ou documento na pasta não é excluído — 423, com a saída de desativar.
 */
class FolhaMesFechadoEExclusaoTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-12-04 15:00:00', 'UTC'));
        MesFechado::esquecerTabela();
        Nota::esquecerForaFechamento();
        $this->mock(PushService::class, fn ($m) => $m->shouldIgnoreMissing());
    }

    protected function tearDown(): void
    {
        MesFechado::esquecerTabela();
        Nota::esquecerForaFechamento();
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function pessoa(string $role): Colaborador
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'nome' => ucfirst($role), 'email' => $role.Str::random(4).'@teste.local', 'password' => 'segredo123', 'role' => $role]);
        $c->forceFill(['ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    public function test_folha_de_mes_fechado_nao_muda(): void
    {
        $g = $this->pessoa('gestor');
        Sanctum::actingAs($g);
        $out = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 10, 'descricao' => 'Folha', 'valor' => 4000.12])->assertCreated()->json('id');
        $nov = $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 11, 'valor' => 100])->assertCreated()->json('id');
        $this->postJson('/api/fechamento/fechar', ['ano' => 2026, 'mes' => 10])->assertOk();

        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 10, 'valor' => 1])->assertStatus(423)->assertJsonPath('mes_fechado', true);
        $this->putJson("/api/folha/{$out}", ['valor' => 1])->assertStatus(423);
        $this->putJson("/api/folha/{$nov}", ['mes' => 10])->assertStatus(423, 'levar para dentro de um mês fechado também muda ele');
        $this->deleteJson("/api/folha/{$out}")->assertStatus(423);
        $this->assertSame(4000.12, (float) DB::table('folha_lancamentos')->where('id', $out)->value('valor'), 'nada mudou');

        /* mês aberto segue normal; o reenvio da mesma linha (mesmo id) não prende a fila */
        $this->putJson("/api/folha/{$nov}", ['valor' => 150])->assertOk();
        $this->postJson('/api/folha', ['id' => $out, 'ano' => 2026, 'mes' => 10, 'valor' => 4000.12])->assertOk();

        /* reabriu: volta a mudar */
        $this->postJson('/api/fechamento/reabrir', ['ano' => 2026, 'mes' => 10, 'motivo' => 'corrigir folha'])->assertOk();
        $this->putJson("/api/folha/{$out}", ['valor' => 4100])->assertOk();
    }

    public function test_quem_tem_holerite_nao_e_excluido_e_pode_ser_desativado(): void
    {
        $g = $this->pessoa('gestor');
        $ana = $this->pessoa('colaborador');
        DB::table('documentos')->insert(['id' => (string) Str::uuid(), 'tipo' => 'arquivo', 'titulo' => 'Holerite — outubro/2026',
            'colaborador_id' => $ana->id, 'categoria' => 'holerite', 'competencia' => '2026-10', 'enviado_por' => $g->id,
            'enviado_em' => now(), 'arquivo_original_path' => 'x.pdf', 'hash_original' => str_repeat('a', 64),
            'created_at' => now(), 'updated_at' => now()]);
        Sanctum::actingAs($g);

        $this->postJson("/api/colaboradores/{$ana->id}/excluir", ['confirmacao' => 'EXCLUIR'])->assertStatus(423)
            ->assertJsonPath('tem_documentos', true)->assertJsonPath('documentos', 1);
        $this->assertNotNull(Colaborador::find($ana->id), 'não foi excluído');
        $this->patchJson("/api/colaboradores/{$ana->id}/ativo", ['ativo' => false])->assertOk();

        $bruno = $this->pessoa('colaborador');
        $this->postJson("/api/colaboradores/{$bruno->id}/excluir", ['confirmacao' => 'EXCLUIR'])->assertOk();
    }
}
