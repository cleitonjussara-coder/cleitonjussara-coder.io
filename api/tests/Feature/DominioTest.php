<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Services\AlertaErro;
use App\Services\PushService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

/**
 * 01/12/2026 — o domínio venceu sem ninguém ver e o app parou de conectar. Pedido do Cleiton: monitorar o vencimento
 * no Perfil e avisar com antecedência (sino, celular e e-mail).
 */
class DominioTest extends TestCase
{
    use RefreshDatabase;

    /** @var list<array{0:string,1:string,2:?string}> */
    private array $emails = [];

    /** @var list<array{0:string,1:string}> */
    private array $pushes = [];

    private bool $emailSai = true;

    protected function setUp(): void
    {
        parent::setUp();
        @unlink(storage_path('app/dominio.json'));
        config(['petermann.dominio.nome' => 'exemplo.com.br']);

        $alerta = Mockery::mock(AlertaErro::class);
        $alerta->shouldReceive('avisar')->andReturnUsing(function (string $t, string $d, ?string $c = null) {
            $this->emails[] = [$t, $d, $c];

            return $this->emailSai;
        });
        $this->app->instance(AlertaErro::class, $alerta);

        $push = Mockery::mock(PushService::class);
        $push->shouldReceive('avisarGestores')->andReturnUsing(function (string $t, string $c) {
            $this->pushes[] = [$t, $c];

            return 1;
        });
        $this->app->instance(PushService::class, $push);
    }

    protected function tearDown(): void
    {
        @unlink(storage_path('app/dominio.json'));
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function registro(string $vence, string $status = 'active'): void
    {
        Http::swap(new \Illuminate\Http\Client\Factory);
        Http::fake(['rdap.registro.br/*' => Http::response([
            'status' => [$status],
            'events' => [
                ['eventAction' => 'registration', 'eventDate' => '2017-11-17T11:45:55Z'],
                ['eventAction' => 'expiration', 'eventDate' => $vence.'T11:45:55Z'],
            ],
        ])]);
    }

    private function dia(string $data): void
    {
        Carbon::setTestNow(Carbon::parse($data.' 04:10', 'America/Sao_Paulo'));
    }

    private function verificar(): void
    {
        $this->artisan('dominio:verificar')->assertSuccessful();
    }

    private function entrar(string $role): void
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'nome' => $role, 'email' => $role.'@teste.local',
            'password' => 'segredo123', 'role' => $role]);
        $c->forceFill(['ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();
        Sanctum::actingAs($c->fresh());
    }

    public function test_rota_entrega_vencimento_e_dias_para_gestor(): void
    {
        $this->dia('2028-10-18');
        $this->registro('2028-11-17');
        $this->entrar('gestor');

        $this->getJson('/api/admin/dominio')->assertOk()
            ->assertJson(['dominio' => 'exemplo.com.br', 'vence_em' => '2028-11-17', 'dias' => 30, 'situacao' => 'active', 'erro' => null])
            ->assertJsonStructure(['conferido_em']);
    }

    public function test_rota_e_so_de_quem_faz_manutencao(): void
    {
        $this->registro('2028-11-17');
        $this->getJson('/api/admin/dominio')->assertUnauthorized();
        $this->entrar('colaborador');
        $this->getJson('/api/admin/dominio')->assertForbidden();
    }

    public function test_longe_do_vencimento_nao_avisa(): void
    {
        $this->dia('2028-09-01');
        $this->registro('2028-11-17');
        $this->verificar();

        $this->assertSame([], $this->emails);
        $this->assertSame([], $this->pushes);
    }

    public function test_aos_60_dias_manda_so_email_e_uma_vez(): void
    {
        $this->dia('2028-09-18');
        $this->registro('2028-11-17');
        $this->verificar();
        $this->dia('2028-09-19');
        $this->verificar();

        $this->assertCount(1, $this->emails);
        $this->assertStringContainsString('vence em 60 dias', $this->emails[0][0]);
        $this->assertStringContainsString('17/11/2028', $this->emails[0][1]);
        $this->assertStringContainsString('registro.br', $this->emails[0][1]);
        $this->assertSame([], $this->pushes);
    }

    public function test_a_partir_de_15_dias_manda_email_e_celular(): void
    {
        $this->registro('2028-11-17');
        foreach (['2028-11-02', '2028-11-03', '2028-11-10', '2028-11-14', '2028-11-16'] as $d) {
            $this->dia($d);
            $this->verificar();
        }

        $this->assertCount(4, $this->emails);   // 15, 7, 3 e 1
        $this->assertCount(4, $this->pushes);
        $this->assertStringContainsString('vence em 15 dias', $this->pushes[0][1]);
        $this->assertStringContainsString('vence amanhã', $this->pushes[3][1]);
    }

    public function test_primeira_conferencia_atrasada_manda_um_so_aviso(): void
    {
        $this->dia('2028-11-07');   // faltam 10: só a faixa de 15, sem despejar 60 e 30
        $this->registro('2028-11-17');
        $this->verificar();

        $this->assertCount(1, $this->emails);
        $this->assertStringContainsString('vence em 10 dias', $this->emails[0][0]);
    }

    public function test_vencido_avisa_todo_dia(): void
    {
        $this->registro('2028-11-17', 'on-hold');
        foreach (['2028-11-18', '2028-11-18', '2028-11-19'] as $d) {
            $this->dia($d);
            $this->verificar();
        }

        $this->assertCount(2, $this->emails);
        $this->assertStringContainsString('VENCEU', $this->emails[0][0]);
        $this->assertCount(2, $this->pushes);
    }

    public function test_renovacao_zera_os_avisos(): void
    {
        $this->dia('2028-11-02');
        $this->registro('2028-11-17');
        $this->verificar();
        $this->registro('2029-11-17');
        $this->dia('2029-11-02');
        $this->verificar();

        $this->assertCount(2, $this->emails);
    }

    public function test_registro_fora_do_ar_usa_a_ultima_data_conhecida(): void
    {
        $this->dia('2028-09-01');
        $this->registro('2028-11-17');
        $this->verificar();

        Http::swap(new \Illuminate\Http\Client\Factory);
        Http::fake(['rdap.registro.br/*' => Http::response('', 500)]);
        $this->dia('2028-11-02');
        $this->verificar();

        $this->assertCount(1, $this->emails);
        $this->entrar('admin');
        $this->getJson('/api/admin/dominio')->assertOk()
            ->assertJson(['vence_em' => '2028-11-17', 'dias' => 15])
            ->assertJsonPath('erro', 'Não consegui consultar o Registro.br');
    }

    public function test_se_nada_saiu_tenta_de_novo_no_dia_seguinte(): void
    {
        $this->emailSai = false;
        $this->registro('2028-11-17');
        $this->dia('2028-09-18');
        $this->verificar();
        $this->dia('2028-09-19');
        $this->verificar();

        $this->assertCount(2, $this->emails);
    }

    public function test_a_rotina_diaria_do_armazenamento_tambem_confere_o_dominio(): void
    {
        Storage::fake('fotos');
        $this->dia('2028-09-18');
        $this->registro('2028-11-17');
        $this->artisan('armazenamento:verificar')->assertSuccessful();

        $this->assertNotEmpty(array_filter($this->emails, fn ($e) => str_contains($e[0], 'domínio')));
    }
}
