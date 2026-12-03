<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Models\MesFechado;
use App\Models\NotaHistorico;
use App\Services\PushService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Schema;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * 03/12/2026 (build 687): a "nota extra" é uma nota normal de Faturamento que só gestor/admin marcam. O servidor nunca
 * recusa por causa da marca (travaria a fila do app): quem não é da gestão tem o campo ignorado, e o reenvio sem o campo
 * (app antigo) não apaga a marca.
 */
class NotaExtraMarcaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('fotos');
        NotaHistorico::esquecerTabela();
        MesFechado::esquecerTabela();
        Nota::esquecerNotaExtra();
        Nota::esquecerForaFechamento();
    }

    protected function tearDown(): void
    {
        Nota::esquecerNotaExtra();
        MesFechado::esquecerTabela();
        Nota::esquecerForaFechamento();
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function pessoa(string $role): Colaborador
    {
        $c = new Colaborador([
            'id' => (string) Str::uuid(),
            'nome' => ucfirst($role), 'email' => $role.'@teste.local',
            'password' => 'segredo123', 'role' => $role,
        ]);
        $c->forceFill(['ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function corpo(Colaborador $dono, array $campos = []): array
    {
        return array_replace([
            'user_id' => $dono->id, 'tipo' => 'RDM', 'subtipo' => 'Outros', 'valor' => 100,
            'data' => '2026-10-20', 'mes' => 10, 'ano' => 2026, 'pagamento' => 'empresa',
            'cnpj' => '12345678000195', 'razao_social' => 'POSTO BOM',
        ], $campos);
    }

    /** Sobe o anexo e grava a nota pelo caminho de verdade do app; devolve o id e a resposta do PUT. */
    private function lancar(Colaborador $quem, Colaborador $dono, array $campos = []): array
    {
        $id = (string) Str::uuid();
        Sanctum::actingAs($quem);
        $this->post("/api/notas/{$id}/foto", ['file' => UploadedFile::fake()->create('n.jpg', 10, 'image/jpeg'), 'ext' => 'jpg', 'user_id' => $dono->id])->assertOk();
        $r = $this->putJson("/api/notas/{$id}", $this->corpo($dono, $campos))->assertOk();

        return [$id, $r];
    }

    public function test_gestor_cria_nota_extra_e_a_marca_volta_na_resposta_e_na_listagem(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id, $r] = $this->lancar($gestor, $gestor, ['nota_extra' => true]);

        $r->assertJsonPath('nota_extra', true);
        $this->assertTrue((bool) Nota::find($id)->nota_extra);
        $this->getJson('/api/notas')->assertOk()->assertJsonFragment(['id' => $id, 'nota_extra' => true]);
    }

    public function test_nota_normal_do_gestor_nasce_sem_marca(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id, $r] = $this->lancar($gestor, $gestor);

        $r->assertJsonPath('nota_extra', false);
        $this->assertFalse((bool) Nota::find($id)->nota_extra);
    }

    public function test_colaborador_nao_marca_nota_extra_e_a_nota_entra_normalmente(): void
    {
        $colab = $this->pessoa('colaborador');
        [$id, $r] = $this->lancar($colab, $colab, ['nota_extra' => true, 'pagamento' => 'cv']);

        $r->assertJsonPath('nota_extra', false);
        $this->assertFalse((bool) Nota::find($id)->nota_extra);
    }

    public function test_so_vale_em_nota_de_faturamento(): void
    {
        $gestor = $this->pessoa('gestor');
        $colab = $this->pessoa('colaborador');
        [$id, $r] = $this->lancar($gestor, $colab, ['nota_extra' => true, 'pagamento' => 'cv']);

        $r->assertJsonPath('nota_extra', false);
        $this->assertFalse((bool) Nota::find($id)->nota_extra);

        /* e se a nota extra deixa de ser Faturamento, a marca cai junto */
        [$id2] = $this->lancar($gestor, $gestor, ['nota_extra' => true]);
        $this->putJson("/api/notas/{$id2}", $this->corpo($colab, ['nota_extra' => true, 'pagamento' => 'cv']))
            ->assertOk()->assertJsonPath('nota_extra', false);
    }

    public function test_colaborador_edita_nota_do_gestor_sem_perder_nem_forjar_a_marca(): void
    {
        /* nota de colaborador (cv) que o gestor virou Faturamento extra: o colaborador não edita Faturamento (403 que já existia), mas a marca fica */
        $gestor = $this->pessoa('gestor');
        $colab = $this->pessoa('colaborador');
        [$id] = $this->lancar($gestor, $colab, ['nota_extra' => true]);

        Sanctum::actingAs($colab);
        $this->putJson("/api/notas/{$id}", $this->corpo($colab, ['nota_extra' => false, 'valor' => 5]))->assertStatus(403);
        $this->assertTrue((bool) Nota::find($id)->nota_extra);
    }

    public function test_colaborador_edita_a_propria_nota_comum_e_nao_forja_a_marca(): void
    {
        $colab = $this->pessoa('colaborador');
        [$id] = $this->lancar($colab, $colab, ['pagamento' => 'cv']);

        $this->putJson("/api/notas/{$id}", $this->corpo($colab, ['pagamento' => 'cv', 'nota_extra' => true, 'valor' => 7]))
            ->assertOk()->assertJsonPath('nota_extra', false);
        $this->assertFalse((bool) Nota::find($id)->nota_extra);
    }

    public function test_contador_nao_altera_a_marca(): void
    {
        $gestor = $this->pessoa('gestor');
        $contador = $this->pessoa('contabilidade');
        $colab = $this->pessoa('colaborador');

        /* nota de Faturamento extra: contador toma 403 e a marca continua */
        [$extra] = $this->lancar($gestor, $colab, ['nota_extra' => true]);
        Sanctum::actingAs($contador);
        $this->putJson("/api/notas/{$extra}", $this->corpo($colab, ['nota_extra' => false]))->assertStatus(403);
        $this->assertTrue((bool) Nota::find($extra)->nota_extra);

        /* nota comum: contador corrige, mas não consegue marcar */
        [$comum] = $this->lancar($colab, $colab, ['pagamento' => 'cv']);
        Sanctum::actingAs($contador);
        $this->putJson("/api/notas/{$comum}", $this->corpo($colab, ['pagamento' => 'cv', 'nota_extra' => true, 'valor' => 9]))
            ->assertOk()->assertJsonPath('nota_extra', false);
        $this->assertFalse((bool) Nota::find($comum)->nota_extra);
    }

    public function test_gestor_desliga_a_marca_editando(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id] = $this->lancar($gestor, $gestor, ['nota_extra' => true]);

        $this->putJson("/api/notas/{$id}", $this->corpo($gestor, ['nota_extra' => false]))
            ->assertOk()->assertJsonPath('nota_extra', false);
        $this->assertFalse((bool) Nota::find($id)->nota_extra);
    }

    public function test_reenvio_sem_o_campo_do_app_antigo_nao_zera_a_marca(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id] = $this->lancar($gestor, $gestor, ['nota_extra' => true]);

        $this->putJson("/api/notas/{$id}", $this->corpo($gestor, ['valor' => 150]))
            ->assertOk()->assertJsonPath('nota_extra', true);
        $this->assertTrue((bool) Nota::find($id)->nota_extra);

        /* null (campo vazio) também é "não disse nada" */
        $this->putJson("/api/notas/{$id}", $this->corpo($gestor, ['valor' => 160, 'nota_extra' => null]))
            ->assertOk()->assertJsonPath('nota_extra', true);
    }

    public function test_historico_registra_a_marca_como_nota_extra(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id] = $this->lancar($gestor, $gestor);

        $this->putJson("/api/notas/{$id}", $this->corpo($gestor, ['nota_extra' => true]))->assertOk();

        $linha = NotaHistorico::where('nota_id', $id)->orderByDesc('id')->firstOrFail();
        $this->assertSame('edicao', $linha->acao);
        $this->assertSame(['antes' => false, 'depois' => true], $linha->campos['nota_extra']);

        $lista = $this->getJson("/api/notas/{$id}/historico")->assertOk()->json();
        $campos = $lista['registros'][0]['campos'];
        $campo = collect($campos)->firstWhere('campo', 'nota_extra');
        $this->assertSame('Nota extra', $campo['rotulo']);
        $this->assertSame('Não', $campo['antes']);
        $this->assertSame('Sim', $campo['depois']);
    }

    public function test_admin_tambem_marca(): void
    {
        $admin = $this->pessoa('admin');
        [$id, $r] = $this->lancar($admin, $admin, ['nota_extra' => true]);

        $r->assertJsonPath('nota_extra', true);
        $this->assertTrue((bool) Nota::find($id)->nota_extra);
    }

    public function test_gestor_marca_nota_de_faturamento_de_outro_colaborador(): void
    {
        $gestor = $this->pessoa('gestor');
        $colab = $this->pessoa('colaborador');
        [$id, $r] = $this->lancar($gestor, $colab, ['nota_extra' => true]);

        $r->assertJsonPath('nota_extra', true)->assertJsonPath('user_id', $colab->id);

        $this->putJson("/api/notas/{$id}", $this->corpo($colab, ['nota_extra' => false]))
            ->assertOk()->assertJsonPath('nota_extra', false);
    }

    public function test_gestor_tira_a_nota_de_faturamento_sem_mandar_a_marca_e_ela_zera(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id] = $this->lancar($gestor, $gestor, ['nota_extra' => true]);

        /* o corpo não traz nota_extra (app antigo): deixou de ser Faturamento, a marca cai junto */
        $this->putJson("/api/notas/{$id}", $this->corpo($gestor, ['pagamento' => 'cv']))
            ->assertOk()->assertJsonPath('nota_extra', false);
        $this->assertFalse((bool) Nota::find($id)->nota_extra);
    }

    public function test_nao_gestor_mandando_a_marca_em_nota_comum_nao_a_grava(): void
    {
        /* o 403 de Faturamento impede de testar o unset em nota de empresa; em nota comum a marca (true, false ou null) nunca é gravada */
        $colab = $this->pessoa('colaborador');
        [$id] = $this->lancar($colab, $colab, ['pagamento' => 'cv']);

        foreach ([true, false, null] as $valor) {
            $this->putJson("/api/notas/{$id}", $this->corpo($colab, ['pagamento' => 'cv', 'nota_extra' => $valor, 'valor' => 11]))
                ->assertOk()->assertJsonPath('nota_extra', false);
        }
        $this->assertFalse((bool) Nota::find($id)->nota_extra);
    }

    public function test_coluna_ainda_nao_migrada_ignora_o_campo_sem_erro(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id] = $this->lancar($gestor, $gestor);

        Schema::table('notas', fn ($t) => $t->dropColumn('nota_extra'));
        Nota::esquecerNotaExtra();
        $this->assertFalse(Nota::temNotaExtra());

        $this->putJson("/api/notas/{$id}", $this->corpo($gestor, ['nota_extra' => true, 'valor' => 55]))->assertOk();
        $this->assertEquals(55, Nota::find($id)->valor);
    }

    public function test_listagem_com_fields_nota_extra_antes_da_migracao_nao_quebra(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id] = $this->lancar($gestor, $gestor);

        Schema::table('notas', fn ($t) => $t->dropColumn('nota_extra'));
        Nota::esquecerNotaExtra();

        /* o app novo pede nota_extra nos fields (Equipe, Faturamento): sem a coluna, a coluna sai da consulta, sem 500 */
        $r = $this->getJson('/api/notas?ano=2026&fields=user_id,valor,pagamento,nota_extra')->assertOk();
        $this->assertSame($id, $r->json('0.id'));
        /* o SQLite de teste aceita "nota_extra" como texto (devolve a chave "\"nota_extra\"" = 'nota_extra', que viraria marca
           verdadeira no app); o de produção dá 500 "no such column". Nenhum dos dois pode acontecer. */
        $chaves = implode(',', array_keys($r->json('0')));
        $this->assertStringNotContainsString('nota_extra', $chaves);
        $this->getJson('/api/notas?fields=nota_extra')->assertOk()->assertJsonPath('0.id', $id);
    }

    /** Fecha outubro/2026 (hoje fictício: 06/11/2026), como o FechamentoMesTest. */
    private function fecharOutubro(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-06 15:00:00', 'UTC'));
        $this->mock(PushService::class, function ($m) {
            $m->shouldReceive('enviar')->andReturn(1);
            $m->shouldReceive('avisarGestores')->andReturn(0);
        });
        Sanctum::actingAs($this->pessoa('admin'));
        $this->postJson('/api/fechamento/fechar', ['ano' => 2026, 'mes' => 10])->assertOk();
    }

    public function test_mes_fechado_so_a_marca_mudou_e_423_e_nada_grava(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id] = $this->lancar($gestor, $gestor);
        $this->fecharOutubro();

        Sanctum::actingAs($gestor);
        $this->putJson("/api/notas/{$id}", $this->corpo($gestor, ['nota_extra' => true]))
            ->assertStatus(423)->assertJsonPath('mes_fechado', true);
        $this->assertFalse((bool) Nota::find($id)->nota_extra);
    }

    public function test_mes_fechado_reenvio_identico_continua_200(): void
    {
        $gestor = $this->pessoa('gestor');
        [$id] = $this->lancar($gestor, $gestor, ['nota_extra' => true]);
        $this->fecharOutubro();

        Sanctum::actingAs($gestor);
        $this->putJson("/api/notas/{$id}", $this->corpo($gestor, ['nota_extra' => true]))->assertOk();
        $this->putJson("/api/notas/{$id}", $this->corpo($gestor))->assertOk();   // sem o campo (app antigo)
        $this->assertTrue((bool) Nota::find($id)->nota_extra);
    }
}
