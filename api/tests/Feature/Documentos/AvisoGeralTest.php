<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Models\AvisoGeral;
use App\Documentos\Models\AvisoGeralLeitura;
use App\Documentos\Notificador;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Módulo Documentos e Avisos, Tarefa 7: avisos gerais com ciência e lista de leitura. */
class AvisoGeralTest extends TestCase
{
    use LigaModulo;
    use RefreshDatabase;

    private const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF";

    protected function setUp(): void
    {
        parent::setUp();
        $this->ligarModulo();
        $this->mock(Notificador::class)->shouldReceive('avisoNovo')->andReturnNull();
    }

    protected function tearDown(): void
    {
        $this->desligarModulo();
        parent::tearDown();
    }

    private function enviar(array $campos)
    {
        return $this->post('/api/documentos/avisos', $campos, ['Accept' => 'application/json']);
    }

    /** Envia um aviso como gestor para as pessoas dadas e devolve o id. */
    private function avisoPara(array $pessoas, array $extra = []): string
    {
        Sanctum::actingAs($this->pessoa('gestor'));

        return $this->enviar(['titulo' => 'Reunião', 'texto' => 'Sexta, 9h.', 'destinatarios' => array_map(fn ($p) => $p->id, $pessoas)] + $extra)
            ->assertStatus(201)->json('aviso.id');
    }

    public function test_gestor_contabilidade_e_admin_enviam_aviso(): void
    {
        $a = $this->pessoa();
        foreach (['gestor', 'contabilidade', 'admin'] as $role) {
            Sanctum::actingAs($this->pessoa($role));
            $this->enviar(['titulo' => 'Aviso '.$role, 'texto' => 'Texto', 'destinatarios' => [$a->id]])
                ->assertStatus(201)->assertJsonPath('aviso.titulo', 'Aviso '.$role);
        }
        $this->assertSame(3, AvisoGeralLeitura::where('colaborador_id', $a->id)->count());
    }

    public function test_todos_cria_leitura_so_para_quem_pode_receber(): void
    {
        $a = $this->pessoa();
        $inativo = $this->pessoa('colaborador', ['ativo' => false]);
        $contab = $this->pessoa('contabilidade');
        Sanctum::actingAs($contab);
        $id = $this->enviar(['titulo' => 'Geral', 'texto' => 'Oi', 'todos' => 1])->assertStatus(201)->json('aviso.id');

        $this->assertTrue(AvisoGeralLeitura::where('aviso_id', $id)->where('colaborador_id', $a->id)->exists());
        $this->assertFalse(AvisoGeralLeitura::where('aviso_id', $id)->where('colaborador_id', $inativo->id)->exists());
        $this->assertFalse(AvisoGeralLeitura::where('aviso_id', $id)->where('colaborador_id', $contab->id)->exists());
    }

    public function test_destinatario_invalido_da_422_e_nada_e_gravado(): void
    {
        Sanctum::actingAs($this->pessoa('gestor'));
        $pendente = $this->pessoa('colaborador', ['ativo' => false]);
        $this->enviar(['titulo' => 'X', 'texto' => 'Y', 'destinatarios' => [$pendente->id]])->assertStatus(422);
        $this->enviar(['titulo' => 'X', 'texto' => 'Y'])->assertStatus(422);
        $this->assertSame(0, AvisoGeral::count());
    }

    public function test_colaborador_nao_envia_aviso(): void
    {
        $a = $this->pessoa();
        Sanctum::actingAs($a);
        $this->enviar(['titulo' => 'X', 'texto' => 'Y', 'destinatarios' => [$a->id]])->assertStatus(403);
        $this->assertSame(0, AvisoGeral::count());
    }

    public function test_anexo_valida_bytes_e_so_expoe_link_temporario(): void
    {
        $a = $this->pessoa();
        Sanctum::actingAs($this->pessoa('gestor'));
        $falso = UploadedFile::fake()->createWithContent('x.pdf', 'isto nao e pdf');
        $this->enviar(['titulo' => 'X', 'texto' => 'Y', 'destinatarios' => [$a->id], 'anexo' => $falso])->assertStatus(422);

        $ok = UploadedFile::fake()->createWithContent('anexo.pdf', self::PDF);
        $id = $this->enviar(['titulo' => 'X', 'texto' => 'Y', 'destinatarios' => [$a->id], 'anexo' => $ok])->assertStatus(201)->json('aviso.id');
        $this->assertNotNull(AvisoGeral::find($id)->anexo_path);

        Sanctum::actingAs($a);
        $r = $this->getJson('/api/documentos/avisos/'.$id)->assertOk();
        $this->assertStringContainsString('signature=', $r->json('aviso.anexo_url'));
        $this->assertArrayNotHasKey('anexo_path', $r->json('aviso'));
    }

    public function test_abrir_marca_visualizado_uma_vez(): void
    {
        $a = $this->pessoa();
        $id = $this->avisoPara([$a]);
        Sanctum::actingAs($a);

        $this->getJson('/api/documentos/avisos/'.$id)->assertOk();
        $primeira = AvisoGeralLeitura::where('aviso_id', $id)->first()->visualizado_em;
        $this->assertNotNull($primeira);

        $this->travel(5)->minutes();
        $this->getJson('/api/documentos/avisos/'.$id)->assertOk();
        $this->assertTrue($primeira->equalTo(AvisoGeralLeitura::where('aviso_id', $id)->first()->visualizado_em));
    }

    public function test_ciente_grava_hora_e_e_idempotente(): void
    {
        $a = $this->pessoa();
        $id = $this->avisoPara([$a]);
        Sanctum::actingAs($a);

        $this->postJson('/api/documentos/avisos/'.$id.'/ciente')->assertOk();
        $l = AvisoGeralLeitura::where('aviso_id', $id)->first();
        $this->assertNotNull($l->ciente_em);
        $this->assertNotNull($l->visualizado_em);

        $this->travel(5)->minutes();
        $this->postJson('/api/documentos/avisos/'.$id.'/ciente')->assertOk();
        $this->assertTrue($l->ciente_em->equalTo(AvisoGeralLeitura::where('aviso_id', $id)->first()->ciente_em));
    }

    public function test_remetente_ve_quem_leu_e_quem_nao(): void
    {
        $a = $this->pessoa();
        $b = $this->pessoa();
        $c = $this->pessoa();
        $id = $this->avisoPara([$a, $b, $c]);
        Sanctum::actingAs($a);
        $this->getJson('/api/documentos/avisos/'.$id)->assertOk();
        $this->postJson('/api/documentos/avisos/'.$id.'/ciente')->assertOk();
        Sanctum::actingAs($b);
        $this->getJson('/api/documentos/avisos/'.$id)->assertOk();

        Sanctum::actingAs($this->pessoa('contabilidade'));
        $lista = $this->getJson('/api/documentos/avisos')->assertOk()->json('avisos.0');
        $this->assertSame(3, $lista['destinatarios_total']);
        $this->assertSame(2, $lista['visualizados']);
        $this->assertSame(1, $lista['cientes']);

        $det = $this->getJson('/api/documentos/avisos/'.$id)->assertOk()->json('aviso.destinatarios');
        $this->assertCount(3, $det);
        $porId = collect($det)->keyBy('colaborador_id');
        $this->assertNotNull($porId[$a->id]['ciente_em']);
        $this->assertNull($porId[$b->id]['ciente_em']);
        $this->assertNotNull($porId[$b->id]['visualizado_em']);
        $this->assertNull($porId[$c->id]['visualizado_em']);
    }

    public function test_colaborador_ve_na_lista_so_os_seus(): void
    {
        $a = $this->pessoa();
        $b = $this->pessoa();
        $meu = $this->avisoPara([$a]);
        $this->avisoPara([$b]);
        Sanctum::actingAs($a);
        $lista = $this->getJson('/api/documentos/avisos')->assertOk()->json('avisos');
        $this->assertCount(1, $lista);
        $this->assertSame($meu, $lista[0]['id']);
        $this->assertArrayHasKey('visualizado_em', $lista[0]);
        $this->assertArrayHasKey('ciente_em', $lista[0]);
        $this->assertArrayNotHasKey('cientes', $lista[0]);
    }

    public function test_aviso_de_outro_404(): void
    {
        $a = $this->pessoa();
        $outro = $this->pessoa();
        $id = $this->avisoPara([$a]);
        Sanctum::actingAs($outro);
        $this->getJson('/api/documentos/avisos/'.$id)->assertStatus(404);
        $this->postJson('/api/documentos/avisos/'.$id.'/ciente')->assertStatus(404);
        $this->assertNull(AvisoGeralLeitura::where('aviso_id', $id)->where('colaborador_id', $a->id)->first()->ciente_em);
    }

    public function test_cancelado_some_para_o_colaborador(): void
    {
        $a = $this->pessoa();
        $id = $this->avisoPara([$a]);

        $this->postJson('/api/documentos/avisos/'.$id.'/cancelar', [])->assertStatus(422);
        $this->postJson('/api/documentos/avisos/'.$id.'/cancelar', ['motivo' => '   '])->assertStatus(422);
        $this->postJson('/api/documentos/avisos/'.$id.'/cancelar', ['motivo' => 'Enviado por engano'])->assertOk();
        $this->postJson('/api/documentos/avisos/'.$id.'/cancelar', ['motivo' => 'de novo'])->assertStatus(409);
        $this->assertSame('Enviado por engano', AvisoGeral::find($id)->cancelado_motivo);
        $this->assertSame(1, $this->getJson('/api/documentos/avisos')->json('avisos.0.destinatarios_total'));

        Sanctum::actingAs($a);
        $this->assertCount(0, $this->getJson('/api/documentos/avisos')->json('avisos'));
        $this->getJson('/api/documentos/avisos/'.$id)->assertStatus(404);
        $this->postJson('/api/documentos/avisos/'.$id.'/ciente')->assertStatus(404);
        $this->postJson('/api/documentos/avisos/'.$id.'/cancelar', ['motivo' => 'x'])->assertStatus(403);
    }

    public function test_notifica_cada_destinatario(): void
    {
        $this->mock(Notificador::class)->shouldReceive('avisoNovo')->times(2);
        $a = $this->pessoa();
        $b = $this->pessoa();
        $this->avisoPara([$a, $b]);
    }

    /** Mock do Notificador que aceita o envio inicial e conta os lembretes (devolve os destinatários avisados). */
    private function contarLembretes(int $vezes, array &$avisados): void
    {
        $this->mock(Notificador::class, function ($m) use ($vezes, &$avisados) {
            $m->shouldReceive('avisoNovo')->andReturnNull();
            $m->shouldReceive('avisoLembrete')->times($vezes)->andReturnUsing(function ($a, $c) use (&$avisados) {
                $avisados[] = $c->id;
            });
        });
    }

    public function test_lembrar_avisa_so_quem_nao_deu_ciencia(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-10 09:00:00', 'America/Sao_Paulo'));
        $avisados = [];
        $this->contarLembretes(1, $avisados);
        $leu = $this->pessoa();
        $nao = $this->pessoa();
        $id = $this->avisoPara([$leu, $nao]);
        Sanctum::actingAs($leu);
        $this->postJson('/api/documentos/avisos/'.$id.'/ciente')->assertOk();

        Sanctum::actingAs($this->pessoa('gestor'));
        $this->postJson('/api/documentos/avisos/'.$id.'/lembrar')->assertOk()->assertJson(['enviados' => 1, 'ignorados' => 0]);
        $this->assertSame([$nao->id], $avisados);
        $this->assertNotNull(AvisoGeral::find($id)->ultimo_lembrete_em);
        Carbon::setTestNow();
    }

    public function test_lembrar_ignora_inativo_e_nao_grava_ultimo_lembrete_sem_ativo_pendente(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-10 09:00:00', 'America/Sao_Paulo'));
        $avisados = [];
        $this->contarLembretes(0, $avisados);
        $inativo = $this->pessoa();
        $id = $this->avisoPara([$inativo]);
        $inativo->forceFill(['ativo' => false])->save(); // desligado depois do envio

        Sanctum::actingAs($this->pessoa('gestor'));
        $this->postJson('/api/documentos/avisos/'.$id.'/lembrar')->assertOk()->assertJson(['enviados' => 0, 'ignorados' => 0]);
        $this->assertNull(AvisoGeral::find($id)->ultimo_lembrete_em);
        Carbon::setTestNow();
    }

    public function test_lembrar_so_para_quem_envia(): void
    {
        $a = $this->pessoa();
        $id = $this->avisoPara([$a]);
        Sanctum::actingAs($a);
        $this->postJson('/api/documentos/avisos/'.$id.'/lembrar')->assertStatus(403);
        $this->assertNull(AvisoGeral::find($id)->ultimo_lembrete_em);
    }

    public function test_lembrar_aviso_cancelado_da_409(): void
    {
        $id = $this->avisoPara([$this->pessoa()]);
        $this->postJson('/api/documentos/avisos/'.$id.'/cancelar', ['motivo' => 'Engano'])->assertOk();
        $this->postJson('/api/documentos/avisos/'.$id.'/lembrar')->assertStatus(409);
    }

    public function test_lembrar_respeita_12_horas_por_aviso(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-10 09:00:00', 'America/Sao_Paulo'));
        $avisados = [];
        $this->contarLembretes(2, $avisados);
        $id = $this->avisoPara([$this->pessoa()]);

        $this->postJson('/api/documentos/avisos/'.$id.'/lembrar')->assertOk()->assertJson(['enviados' => 1, 'ignorados' => 0]);
        Carbon::setTestNow(Carbon::now()->addHours(11));
        $this->postJson('/api/documentos/avisos/'.$id.'/lembrar')->assertOk()->assertJson(['enviados' => 0, 'ignorados' => 1]);
        Carbon::setTestNow(Carbon::now()->addHours(2));
        $this->postJson('/api/documentos/avisos/'.$id.'/lembrar')->assertOk()->assertJson(['enviados' => 1, 'ignorados' => 0]);
        Carbon::setTestNow();
    }

    public function test_contabilidade_consegue_lembrar_apesar_do_somente_leitura(): void
    {
        $avisados = [];
        $this->contarLembretes(1, $avisados);
        $id = $this->avisoPara([$this->pessoa()]);
        Sanctum::actingAs($this->pessoa('contabilidade'));
        $this->postJson('/api/documentos/avisos/'.$id.'/lembrar')->assertOk()->assertJson(['enviados' => 1]);
    }
}
