<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Services\FaturamentoAjustes;
use App\Services\RelatorioFaturamentoXlsx;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Build 687 publicado ANTES de rodar as migrações do 687 (nota_extra e folha_lancamentos): nada pode dar 500, as marcas
 * "fora" do 686 continuam valendo e a folha do 686 (folha_totais) não some dos relatórios.
 */
class AntesDaMigracao687Test extends TestCase
{
    use RefreshDatabase;

    private Colaborador $gestor;

    protected function setUp(): void
    {
        parent::setUp();
        Nota::esquecerNotaExtra();
    }

    protected function tearDown(): void
    {
        Nota::esquecerNotaExtra();
        parent::tearDown();
    }

    private function pessoa(string $role): Colaborador
    {
        $c = new Colaborador([
            'id' => (string) Str::uuid(), 'nome' => ucfirst($role), 'email' => $role.Str::random(4).'@teste.local',
            'password' => 'segredo123', 'role' => $role,
        ]);
        $c->forceFill(['regime' => 'rdm_rda', 'ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function nota(array $campos): Nota
    {
        $n = new Nota(array_merge([
            'id' => (string) Str::uuid(), 'user_id' => $this->gestor->id, 'tipo' => 'RDM', 'subtipo' => 'Hospedagem', 'valor' => 100,
            'data' => '2026-03-10', 'mes' => 3, 'ano' => 2026, 'razao_social' => 'HOTEL', 'pagamento' => 'empresa', 'deleted' => false,
        ], $campos));
        $n->forceFill(['created_by' => $this->gestor->id])->save();

        return $n;
    }

    /** Banco como estava no 686: sem notas.nota_extra e sem folha_lancamentos; folha_totais e notas_fora_faturamento com dados. */
    private function bancoDo686(): void
    {
        $this->gestor = $this->pessoa('gestor');
        $this->nota(['valor' => 300]);
        $fora = $this->nota(['valor' => 50, 'razao_social' => 'FORA']);
        $this->nota(['valor' => 20, 'pagamento' => 'carteira', 'razao_social' => 'EQUIPE']);
        DB::table('notas_fora_faturamento')->insert(['nota_id' => $fora->id, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('folha_totais')->insert(['ano' => 2026, 'mes' => 3, 'valor' => 1000.25, 'created_at' => now(), 'updated_at' => now()]);

        Schema::drop('folha_lancamentos');
        Schema::table('notas', fn ($t) => $t->dropColumn('nota_extra'));
        Nota::esquecerNotaExtra();
        Sanctum::actingAs($this->gestor);
    }

    public function test_marcas_fora_e_folha_do_686_continuam_antes_da_migracao(): void
    {
        $this->bancoDo686();

        $this->assertSame([3 => 1000.25], FaturamentoAjustes::folha(2026), 'a folha vem de folha_totais');
        $linhas = FaturamentoAjustes::linhasFolha(2026, 3)[3] ?? [];
        $this->assertCount(1, $linhas);
        $this->assertSame(1000.25, $linhas[0]['valor']);

        foreach ([0, 1] as $extras) {
            $r = $this->getJson("/api/arquivos/resumo?ano=2026&extras={$extras}")->assertOk();
            $this->assertEqualsWithDelta(1300.25, $r->json('faturamento.total'), 0.001, 'nota (sem a fora) + folha');
            $this->assertSame(1, $r->json('faturamento.fora_qtd'));
            $this->assertSame(0, $r->json('faturamento.extras.qtd'));
        }

        $s = $this->getJson('/api/arquivos/soma-total?ano=2026&extras=1')->assertOk();
        $this->assertEqualsWithDelta(300, $s->json('meses.2.faturamento'), 0.001);
        $this->assertEqualsWithDelta(0, $s->json('meses.2.extras'), 0.001);
        $this->assertEqualsWithDelta(1000.25, $s->json('meses.2.folha'), 0.001);
        $this->assertEqualsWithDelta(20, $s->json('meses.2.equipe'), 0.001);

        $lista = $this->getJson('/api/arquivos/notas?faturamento=1&ano=2026&mes=3')->assertOk();
        $this->assertFalse(collect($lista->json('notas'))->contains('extra', true));

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(2026, $this->gestor, null, true);
        $res = $ss->getSheetByName('RESUMO')->toArray(null, true, false, false);
        $tg = collect($res)->first(fn ($l) => ($l[0] ?? null) === 'TOTAL GERAL');
        $ss->disconnectWorksheets();
        $this->assertEqualsWithDelta(1300.25, (float) $tg[12], 0.001, 'planilha: folha do 686 e sem a nota fora');

        $this->get('/api/relatorio/faturamento?ano=2026&mes=3&formato=xlsx&extras=1')->assertOk();
        $this->get('/api/arquivos/zip?faturamento=1&ano=2026&mes=3&extras=1')->assertOk();
    }

    public function test_folha_por_linhas_antes_da_migracao_responde_503(): void
    {
        $this->bancoDo686();
        $msg = 'Aplique a atualização do banco (Perfil → Atualizar estrutura do banco)';
        $this->getJson('/api/folha?ano=2026')->assertStatus(503)->assertJsonPath('message', $msg);
        $this->postJson('/api/folha', ['ano' => 2026, 'mes' => 3, 'valor' => 10])->assertStatus(503);
        $this->putJson('/api/folha/x', ['valor' => 10])->assertStatus(503);
        $this->deleteJson('/api/folha/x')->assertStatus(503);
    }
}
