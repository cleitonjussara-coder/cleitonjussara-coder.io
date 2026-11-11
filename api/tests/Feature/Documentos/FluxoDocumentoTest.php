<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Models\DocumentoEvento;
use App\Documentos\Notificador;
use App\Models\Colaborador;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Mockery\MockInterface;
use Tests\TestCase;

/** Módulo Documentos e Avisos, Tarefa 3: visualizar, ciência, recusa, lembrete e cancelamento. */
class FluxoDocumentoTest extends TestCase
{
    use LigaModulo;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->ligarModulo();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        $this->desligarModulo();
        parent::tearDown();
    }

    /** Cria documento + linha de um destinatário, direto no banco. */
    private function documento(Colaborador $para, string $tipo = 'ciencia', string $situacao = 'enviado', ?Colaborador $de = null): array
    {
        $de ??= $this->pessoa('contabilidade');
        $path = 'originais/'.Str::uuid().'/original.pdf';
        Storage::disk('documentos')->put($path, "%PDF-1.4\n%%EOF");
        $doc = Documento::create([
            'id' => (string) Str::uuid(), 'tipo' => $tipo, 'titulo' => 'Documento de teste',
            'arquivo_original_path' => $path, 'hash_original' => str_repeat('a', 64),
            'enviado_por' => $de->id, 'enviado_em' => now(),
        ]);
        $linha = DocumentoDestinatario::create([
            'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $para->id, 'situacao' => $situacao,
            'visualizado_em' => $situacao === 'enviado' ? null : now(),
        ]);

        return [$doc, $linha];
    }

    private function eventos(DocumentoDestinatario $linha, ?string $evento = null)
    {
        return DocumentoEvento::where('destinatario_id', $linha->id)
            ->when($evento, fn ($q) => $q->where('evento', $evento))->get();
    }

    public function test_abrir_marca_visualizado_com_hora_e_ip(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);

        $r = $this->withHeaders(['User-Agent' => 'TesteAgente/1.0'])
            ->getJson("/api/documentos/{$doc->id}/arquivo?lat=-23.5&lng=-46.6")->assertOk();
        $this->assertStringContainsString('/api/documentos/arquivo/', $r->json('url'));

        $linha->refresh();
        $this->assertSame('visualizado', $linha->situacao);
        $this->assertNotNull($linha->visualizado_em);
        $ev = $this->eventos($linha, 'visualizado')->first();
        $this->assertNotNull($ev->ip);
        $this->assertSame('TesteAgente/1.0', $ev->user_agent);
        $this->assertEqualsWithDelta(-23.5, (float) $ev->latitude, 0.0001);
    }

    public function test_abrir_de_novo_so_gera_evento(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);

        $this->getJson("/api/documentos/{$doc->id}/arquivo")->assertOk();
        $primeira = $linha->fresh()->visualizado_em;
        Carbon::setTestNow(now()->addHour());
        $this->getJson("/api/documentos/{$doc->id}/arquivo")->assertOk();

        $linha->refresh();
        $this->assertSame('visualizado', $linha->situacao);
        $this->assertEquals($primeira, $linha->visualizado_em);
        $this->assertCount(2, $this->eventos($linha, 'visualizado'));
    }

    public function test_gestor_abrir_nao_marca_visualizado(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($this->pessoa('gestor'));

        $this->getJson("/api/documentos/{$doc->id}/arquivo?colaborador_id={$col->id}")->assertOk()->assertJsonStructure(['url']);

        $this->assertSame('enviado', $linha->fresh()->situacao);
        $this->assertCount(0, $this->eventos($linha));
    }

    public function test_colaborador_nao_ve_o_pdf_pelo_show(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);

        $this->getJson("/api/documentos/{$doc->id}")->assertOk()->assertJsonMissingPath('documento.arquivo_url');
        $this->assertSame('enviado', $linha->fresh()->situacao);
    }

    public function test_arquivo_de_outra_pessoa_da_404_e_assinado_ainda_nao_existe(): void
    {
        $col = $this->pessoa();
        [$doc] = $this->documento($col);
        Sanctum::actingAs($this->pessoa());
        $this->getJson("/api/documentos/{$doc->id}/arquivo")->assertNotFound();

        Sanctum::actingAs($col);
        $this->getJson("/api/documentos/{$doc->id}/arquivo?qual=assinado")->assertNotFound();
    }

    public function test_ciente_antes_de_visualizar_da_409(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col, 'ciencia', 'enviado');
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/ciente")->assertStatus(409)->assertJsonStructure(['message']);
        $this->assertSame('enviado', $linha->fresh()->situacao);
    }

    public function test_ciente_depois_de_visualizar_conclui(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col, 'ciencia', 'visualizado');
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/ciente")->assertOk()->assertJsonPath('documento.destinatarios.0.situacao', 'ciente');
        $linha->refresh();
        $this->assertSame('ciente', $linha->situacao);
        $this->assertSame('ciencia', $linha->metodo);
        $this->assertNotNull($linha->concluido_em);
    }

    public function test_ciente_em_contrato_da_422(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col, 'contrato', 'visualizado');
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/ciente")->assertStatus(422);
        $this->assertSame('visualizado', $linha->fresh()->situacao);
    }

    public function test_ciente_duas_vezes_da_409(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col, 'ciencia', 'visualizado');
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/ciente")->assertOk();
        $this->postJson("/api/documentos/{$doc->id}/ciente")->assertStatus(409);
        $this->assertCount(1, $this->eventos($linha, 'ciente'));
    }

    public function test_ciente_de_outra_pessoa_da_404(): void
    {
        [$doc] = $this->documento($this->pessoa(), 'ciencia', 'visualizado');
        Sanctum::actingAs($this->pessoa());

        $this->postJson("/api/documentos/{$doc->id}/ciente")->assertNotFound();
    }

    public function test_recusa_exige_motivo_422(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col, 'contrato', 'visualizado');
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/recusar", [])->assertStatus(422);
        $this->postJson("/api/documentos/{$doc->id}/recusar", ['motivo' => '   '])->assertStatus(422);
        $this->assertSame('visualizado', $linha->fresh()->situacao);
    }

    public function test_recusa_grava_motivo(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col, 'contrato', 'visualizado');
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/recusar", ['motivo' => 'Valor errado'])->assertOk();
        $linha->refresh();
        $this->assertSame('recusado', $linha->situacao);
        $this->assertSame('Valor errado', $linha->recusa_motivo);
        $this->assertNotNull($linha->concluido_em);
        $this->assertCount(1, $this->eventos($linha, 'recusado'));
        $this->postJson("/api/documentos/{$doc->id}/recusar", ['motivo' => 'de novo'])->assertStatus(409);
    }

    public function test_cancelado_some_da_lista_do_colaborador_e_fica_no_painel(): void
    {
        $col = $this->pessoa();
        $gestor = $this->pessoa('gestor');
        [$doc, $linha] = $this->documento($col, 'ciencia', 'enviado', $gestor);

        Sanctum::actingAs($gestor);
        $this->postJson("/api/documentos/{$doc->id}/cancelar", ['motivo' => 'Enviado por engano'])
            ->assertOk()->assertJsonPath('documento.cancelado_motivo', 'Enviado por engano');
        $doc->refresh();
        $this->assertNotNull($doc->cancelado_em);
        $this->assertSame($gestor->id, $doc->cancelado_por);
        $this->assertCount(1, $this->eventos($linha, 'cancelado'));
        $this->assertCount(1, $this->getJson('/api/documentos')->json('documentos'));

        Sanctum::actingAs($col);
        $this->assertCount(0, $this->getJson('/api/documentos')->json('documentos'));
        $this->getJson("/api/documentos/{$doc->id}")->assertNotFound();
        $this->getJson("/api/documentos/{$doc->id}/arquivo")->assertNotFound();
        $this->postJson("/api/documentos/{$doc->id}/ciente")->assertStatus(409);
    }

    public function test_concluir_em_documento_cancelado_da_409(): void
    {
        $col = $this->pessoa();
        [$doc, $linha] = $this->documento($col, 'ciencia', 'visualizado');
        $doc->forceFill(['cancelado_em' => now()])->save();
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/ciente")->assertStatus(409);
        $this->postJson("/api/documentos/{$doc->id}/recusar", ['motivo' => 'x'])->assertStatus(409);
        $this->assertSame('visualizado', $linha->fresh()->situacao);
    }

    public function test_cancelar_exige_motivo(): void
    {
        [$doc] = $this->documento($this->pessoa());
        Sanctum::actingAs($this->pessoa('gestor'));

        $this->postJson("/api/documentos/{$doc->id}/cancelar", [])->assertStatus(422);
        $this->postJson("/api/documentos/{$doc->id}/cancelar", ['motivo' => ' '])->assertStatus(422);
        $this->assertNull($doc->fresh()->cancelado_em);
    }

    public function test_cancelar_duas_vezes_da_409_e_colaborador_nao_cancela(): void
    {
        $col = $this->pessoa();
        [$doc] = $this->documento($col);

        Sanctum::actingAs($col);
        $this->postJson("/api/documentos/{$doc->id}/cancelar", ['motivo' => 'x'])->assertForbidden();

        Sanctum::actingAs($this->pessoa('admin'));
        $this->postJson("/api/documentos/{$doc->id}/cancelar", ['motivo' => 'x'])->assertOk();
        $this->postJson("/api/documentos/{$doc->id}/cancelar", ['motivo' => 'y'])->assertStatus(409);
    }

    public function test_lembrete_ignora_colaborador_inativo(): void
    {
        $this->mock(Notificador::class, function (MockInterface $m) {
            $m->shouldReceive('lembrete')->never();
        });
        $inativo = $this->pessoa('colaborador', ['ativo' => false]);
        [$doc, $linha] = $this->documento($inativo, 'ciencia', 'enviado');
        Sanctum::actingAs($this->pessoa('contabilidade'));

        $this->postJson("/api/documentos/{$doc->id}/lembrar")->assertOk()->assertJson(['enviados' => 0, 'ignorados' => 0]);
        $this->assertSame(0, (int) $linha->fresh()->lembretes);
        $this->assertCount(0, $this->eventos($linha, 'lembrete'));
    }

    public function test_lembrete_so_para_pendentes_e_respeita_12h(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-10 09:00:00', 'America/Sao_Paulo'));
        $this->mock(Notificador::class, function (MockInterface $m) {
            $m->shouldReceive('lembrete')->times(2); // 1 lembrete (pendente) + 1 depois das 12 h
        });
        $pendente = $this->pessoa();
        $feito = $this->pessoa();
        [$doc, $lPendente] = $this->documento($pendente, 'ciencia', 'enviado');
        $lFeito = DocumentoDestinatario::create([
            'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $feito->id, 'situacao' => 'ciente',
        ]);
        Sanctum::actingAs($this->pessoa('contabilidade'));

        $this->postJson("/api/documentos/{$doc->id}/lembrar")->assertOk()->assertJson(['enviados' => 1, 'ignorados' => 0]);
        $lPendente->refresh();
        $this->assertSame(1, $lPendente->lembretes);
        $this->assertNotNull($lPendente->ultimo_lembrete_em);
        $this->assertCount(1, $this->eventos($lPendente, 'lembrete'));
        $this->assertSame(0, (int) $lFeito->fresh()->lembretes);

        Carbon::setTestNow(Carbon::now()->addHours(11));
        $this->postJson("/api/documentos/{$doc->id}/lembrar")->assertOk()->assertJson(['enviados' => 0, 'ignorados' => 1]);
        $this->assertSame(1, $lPendente->fresh()->lembretes);

        Carbon::setTestNow(Carbon::now()->addHours(2));
        $this->postJson("/api/documentos/{$doc->id}/lembrar")->assertOk()->assertJson(['enviados' => 1]);
        $this->assertSame(2, $lPendente->fresh()->lembretes);
    }

    public function test_lembrete_so_para_quem_envia_e_nao_em_cancelado(): void
    {
        $col = $this->pessoa();
        [$doc] = $this->documento($col);

        Sanctum::actingAs($col);
        $this->postJson("/api/documentos/{$doc->id}/lembrar")->assertForbidden();

        $doc->forceFill(['cancelado_em' => now()])->save();
        Sanctum::actingAs($this->pessoa('gestor'));
        $this->postJson("/api/documentos/{$doc->id}/lembrar")->assertStatus(409);
    }
}
