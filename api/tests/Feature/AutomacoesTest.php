<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Repasse;
use App\Services\AlertaErro;
use App\Services\BackupCompleto;
use App\Services\PushService;
use App\Support\Agendamentos;
use Illuminate\Foundation\Testing\Concerns\InteractsWithTime;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Resend\Laravel\Facades\Resend;
use Tests\TestCase;

/**
 * 05/12/2026 — automações A5 da verificação de 04/12: registro das tarefas agendadas, monitor externo,
 * lembretes diários da gestão, teste semanal do backup, resumo semanal e o assunto do e-mail de alerta.
 *
 * Banco em arquivo numa pasta temporária (o backup:testar precisa de um banco de verdade para o backup),
 * como no BackupBancoDiarioTest; nunca o database.sqlite local.
 */
class AutomacoesTest extends TestCase
{
    use InteractsWithTime;

    private string $tmp;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tmp = sys_get_temp_dir().'/automacoes-teste-'.Str::random(8);
        mkdir($this->tmp.'/app/backups', 0777, true);
        $this->app->useStoragePath($this->tmp);
        touch($this->tmp.'/banco.sqlite');
        config(['database.connections.sqlite.database' => $this->tmp.'/banco.sqlite']);
        DB::purge('sqlite');
        Artisan::call('migrate', ['--force' => true]);
        Storage::fake('fotos');
        Cache::flush();
    }

    protected function tearDown(): void
    {
        DB::purge('sqlite');
        \Illuminate\Support\Facades\File::deleteDirectory($this->tmp);
        parent::tearDown();
    }

    private function pessoa(string $role, bool $ativo = true): Colaborador
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'nome' => ucfirst($role).' '.Str::random(3), 'email' => $role.Str::random(4).'@teste.local', 'password' => 'segredo123', 'role' => $role]);
        $c->forceFill(['ativo' => $ativo]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function pedido(Colaborador $dono, int $diasAtras): Repasse
    {
        Sanctum::actingAs($dono);
        $id = (string) Str::uuid();
        $this->putJson("/api/repasses/$id", ['user_id' => $dono->id, 'tipo' => 'RDM', 'valor' => 300.25, 'data' => now()->toDateString(),
            'mes' => (int) now()->month, 'ano' => (int) now()->year, 'kind' => 'requested', 'deleted' => false])->assertSuccessful();
        DB::table('repasses')->where('id', $id)->update(['created_at' => now()->subDays($diasAtras)]);

        return Repasse::findOrFail($id);
    }

    /* ── registro das tarefas ─────────────────────────────────── */

    public function test_tarefa_vigiada_anota_quando_terminou_e_a_que_nao_e_vigiada_nao(): void
    {
        /* no servidor o evento vem do artisan de linha de comando (provado em processo separado, ver o relatório);
           Artisan::call de dentro do teste não o dispara, então o teste dispara o mesmo evento */
        $fim = fn (string $cmd, int $codigo) => event(new \Illuminate\Console\Events\CommandFinished(
            $cmd, new \Symfony\Component\Console\Input\ArrayInput([]), new \Symfony\Component\Console\Output\NullOutput, $codigo));
        $fim('lembretes:diarios', 0);
        $fim('inspire', 0);
        $r = Agendamentos::ler();
        $this->assertArrayHasKey('lembretes:diarios', $r);
        $this->assertSame(0, $r['lembretes:diarios']['codigo']);
        $this->assertArrayNotHasKey('inspire', $r);
    }

    public function test_parada_e_falha_aparecem_e_tarefa_que_nunca_rodou_nao_acusa(): void
    {
        $agora = time();
        Agendamentos::registrar('campo:verificar', 0, $agora - 3 * 3600);        // limite 2 h: parou
        Agendamentos::registrar('cartoes:verificar', 0, $agora - 3 * 3600);      // limite 26 h: ok
        Agendamentos::registrar('tokens:limpar', 1, $agora - 3600);              // rodou e falhou
        $p = collect(Agendamentos::problemas($agora))->keyBy('comando');
        $this->assertSame('parou', $p['campo:verificar']['motivo']);
        $this->assertSame('falhou', $p['tokens:limpar']['motivo']);
        $this->assertFalse($p->has('cartoes:verificar'));
        $this->assertFalse($p->has('backup:testar'), 'nunca rodou: não é alarme');
    }

    public function test_aviso_de_mes_fechado_acusa_depois_de_um_dia(): void
    {
        $agora = time();
        Agendamentos::registrar('fechamento:avisar', 0, $agora - 23 * 3600);
        $this->assertSame([], Agendamentos::problemas($agora), '23 h: ainda não');
        Agendamentos::registrar('fechamento:avisar', 0, $agora - 25 * 3600);
        $p = Agendamentos::problemas($agora);
        $this->assertSame(['fechamento:avisar', 'parou'], [$p[0]['comando'], $p[0]['motivo']]);
    }

    public function test_falha_depois_de_sucesso_guarda_a_ultima_vez_que_deu_certo(): void
    {
        Agendamentos::registrar('cartoes:verificar', 0, 1000);
        Agendamentos::registrar('cartoes:verificar', 1, 2000);
        $r = Agendamentos::ler()['cartoes:verificar'];
        $this->assertSame([2000, 1, 1000], [$r['ultima'], $r['codigo'], $r['ultima_ok']]);
    }

    /* ── monitor externo ──────────────────────────────────────── */

    public function test_monitor_externo_responde_sem_login_e_sem_dado_de_pessoa(): void
    {
        $this->travelTo(now());
        app(BackupCompleto::class)->gerarBanco();
        app(BackupCompleto::class)->gerar();
        $r = $this->getJson('/api/saude/externa')->assertOk()->json();
        $this->assertSame(['ok', 'problemas'], array_keys($r));
        $this->assertTrue($r['ok'], json_encode($r));

        Agendamentos::registrar('campo:verificar', 0, time() - 5 * 3600);
        $r = $this->getJson('/api/saude/externa')->assertOk()->json();
        $this->assertFalse($r['ok']);
        $this->assertContains('Tarefa parada: aviso da atividade em campo não roda há 5 h.', $r['problemas']);
    }

    public function test_monitor_externo_acusa_backup_que_nao_existe(): void
    {
        $r = $this->getJson('/api/saude/externa')->assertOk()->json();
        $this->assertFalse($r['ok']);
        $this->assertContains('Backup do banco atrasado.', $r['problemas']);
    }

    public function test_painel_de_saude_mostra_tarefa_parada(): void
    {
        Agendamentos::registrar('relatorios:processar', 0, time() - 3 * 3600);
        $olhar = app(\App\Services\SaudeSistema::class)->medir()['resumo']['olhar'];
        $this->assertTrue(collect($olhar)->contains(fn ($l) => str_starts_with($l, 'Tarefa parada: fila das planilhas da equipe')), json_encode($olhar));
    }

    /* ── lembretes diários ────────────────────────────────────── */

    public function test_lembrete_diario_avisa_a_gestao_so_do_pedido_parado_e_uma_vez_por_dia(): void
    {
        $this->pessoa('gestor');
        $this->pedido($this->pessoa('colaborador'), 3);   // parado
        $this->pedido($this->pessoa('colaborador'), 1);   // recente: não conta
        $atendido = $this->pedido($this->pessoa('colaborador'), 5);
        DB::table('repasses')->where('id', $atendido->id)->update(['atendido_em' => now()]);

        $push = $this->mock(PushService::class);
        $push->shouldReceive('avisarGestores')->once()
            ->withArgs(fn ($titulo, $corpo) => $corpo === '1 pedido de repasse sem resposta há mais de 2 dias.')
            ->andReturn(1);

        $this->assertSame(0, Artisan::call('lembretes:diarios'));
        $this->assertSame(0, Artisan::call('lembretes:diarios'));   // mesmo dia: não repete
    }

    public function test_lembrete_diario_sem_nada_parado_nao_manda(): void
    {
        $this->pessoa('gestor');
        $this->pedido($this->pessoa('colaborador'), 1);
        $this->mock(PushService::class)->shouldNotReceive('avisarGestores');
        $this->assertSame(0, Artisan::call('lembretes:diarios'));
    }

    public function test_lembrete_ignora_pedido_de_quem_foi_desativado(): void
    {
        $this->pessoa('gestor');
        $colab = $this->pessoa('colaborador');
        $this->pedido($colab, 4);
        $colab->forceFill(['ativo' => false])->save();
        $this->mock(PushService::class)->shouldNotReceive('avisarGestores');
        $this->assertSame(0, Artisan::call('lembretes:diarios'));
    }

    /* ── teste semanal do backup ──────────────────────────────── */

    public function test_backup_testar_abre_o_mais_novo_e_confere(): void
    {
        $this->pessoa('gestor');
        $this->pessoa('colaborador');
        app(BackupCompleto::class)->gerarBanco();
        $this->mock(AlertaErro::class)->shouldNotReceive('avisar');
        $this->assertSame(0, Artisan::call('backup:testar'));
        $this->assertStringContainsString('abriu e está íntegro', Artisan::output());
        $this->assertSame([], glob($this->tmp.'/app/teste-backup-*'), 'a cópia temporária é apagada');
    }

    public function test_backup_testar_falha_e_avisa_com_zip_estragado(): void
    {
        file_put_contents($this->tmp.'/app/backups/banco-2099-01-01-0230.zip', 'isto não é um zip');
        $this->mock(AlertaErro::class)->shouldReceive('avisar')->once()->andReturn(true);
        $this->assertSame(1, Artisan::call('backup:testar'));
        $this->assertStringContainsString('não abre', Artisan::output());
    }

    public function test_backup_testar_falha_com_backup_de_banco_muito_menor(): void
    {
        $this->pessoa('gestor');
        app(BackupCompleto::class)->gerarBanco();   // backup com 1 colaborador
        for ($i = 0; $i < 4; $i++) {
            $this->pessoa('colaborador');            // hoje: 5
        }
        $this->mock(AlertaErro::class)->shouldReceive('avisar')->once()->andReturn(true);
        $this->assertSame(1, Artisan::call('backup:testar'));
        $this->assertStringContainsString('colaboradores', Artisan::output());
    }

    public function test_backup_testar_sem_backup_nenhum_falha(): void
    {
        $this->mock(AlertaErro::class)->shouldReceive('avisar')->once()->andReturn(true);
        $this->assertSame(1, Artisan::call('backup:testar'));
    }

    /* ── resumo semanal ───────────────────────────────────────── */

    public function test_resumo_semanal_lista_pendencias_sem_valor_de_nota(): void
    {
        $this->pessoa('gestor');
        $colab = $this->pessoa('colaborador');
        $this->pedido($colab, 1);
        Artisan::call('resumo:semanal', ['--seco' => true]);
        $saida = Artisan::output();
        $this->assertStringContainsString('1 pedido de repasse sem resposta: '.$colab->nome.'.', $saida);
        $this->assertStringNotContainsString('300', $saida, 'nenhum valor sai no e-mail');
        $this->assertStringContainsString('Sistema: Backup do banco atrasado.', $saida);
    }

    public function test_resumo_semanal_envia_so_para_gestao_ativa_uma_vez_por_semana(): void
    {
        $g = $this->pessoa('gestor');
        $a = $this->pessoa('admin');
        $this->pessoa('gestor', false);
        $this->pessoa('colaborador');
        config(['resend.api_key' => 're_teste']);
        Resend::shouldReceive('emails->send')->once()
            ->withArgs(function ($m) use ($g, $a) {
                sort($m['to']);
                $esperado = [$g->email, $a->email];
                sort($esperado);

                return $m['to'] === $esperado && ! str_contains($m['subject'], "\n");
            });
        $this->assertSame(0, Artisan::call('resumo:semanal'));
        $this->assertSame(0, Artisan::call('resumo:semanal'));   // mesma semana: não repete
    }

    /* ── e-mail de alerta ─────────────────────────────────────── */

    public function test_alerta_tira_quebra_de_linha_do_assunto(): void
    {
        config(['resend.api_key' => 're_teste', 'petermann.alerta.to' => 'alerta@teste.local']);
        Resend::shouldReceive('emails->send')->once()
            ->withArgs(fn ($m) => $m['subject'] === '[Petermann App] ⚠️ Command "backup:rodar" is not defined. Did you mean one of these?');
        $this->assertTrue(app(AlertaErro::class)->avisar("Command \"backup:rodar\" is not defined.\n\nDid you mean one of these?", 'detalhe'));
    }

    /* ── agendador ────────────────────────────────────────────── */

    public function test_agendador_tem_as_tres_tarefas_novas_em_horario_de_brasilia(): void
    {
        $eventos = collect(app(\Illuminate\Console\Scheduling\Schedule::class)->events())
            ->mapWithKeys(fn ($e) => [trim(Str::after($e->command, 'artisan'), " '\"") => [$e->expression, $e->timezone]]);
        $this->assertSame(['40 7 * * *', 'America/Sao_Paulo'], $eventos['lembretes:diarios']);
        $this->assertSame(['10 5 * * 0', 'America/Sao_Paulo'], $eventos['backup:testar']);
        $this->assertSame(['50 7 * * 1', 'America/Sao_Paulo'], $eventos['resumo:semanal']);
    }
}
