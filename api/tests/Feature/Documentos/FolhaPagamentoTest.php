<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Models\Colaborador;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Folha de pagamento por colaborador (28/11/2026). */
class FolhaPagamentoTest extends TestCase
{
    use LigaModulo;

    protected function setUp(): void
    {
        parent::setUp();
        $this->ligarModulo();
        Http::fake();
    }

    protected function tearDown(): void
    {
        $this->desligarModulo();
        parent::tearDown();
    }

    /** $marca muda o conteúdo: desde 04/12/2026 o MESMO arquivo para a mesma pessoa/categoria/mês vira um envio só */
    private function pdf(string $marca = ''): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('holerite.pdf', "%PDF-1.4\n1 0 obj<<>>endobj\n%{$marca}\n%%EOF\n");
    }

    private function enviar(Colaborador $quem, Colaborador $dono, array $extra = [])
    {
        Sanctum::actingAs($quem);

        return $this->post('/api/documentos/folha', array_merge([
            'colaborador_id' => $dono->id, 'categoria' => 'holerite', 'competencia' => '2026-11',
            'arquivo' => $this->pdf(),
        ], $extra), ['Accept' => 'application/json']);
    }

    private function listar(Colaborador $quem, Colaborador $dono, int $ano = 2026)
    {
        Sanctum::actingAs($quem);

        return $this->getJson("/api/documentos/folha?colaborador_id={$dono->id}&ano={$ano}");
    }

    public function test_gestor_admin_e_contador_enviam_sem_assinatura_e_so_eles_veem(): void
    {
        $dono = $this->pessoa();
        foreach (['gestor', 'admin', 'contabilidade'] as $papel) {
            $this->enviar($this->pessoa($papel), $dono, ['arquivo' => $this->pdf($papel)])->assertCreated()
                ->assertJsonPath('item.situacao', 'guardado')->assertJsonPath('item.assinatura', false);
        }
        $this->assertSame(0, DocumentoDestinatario::count());
        $this->listar($this->pessoa('contabilidade'), $dono)->assertOk()->assertJsonCount(3, 'itens')
            ->assertJsonPath('itens.0.titulo', 'Holerite — novembro/2026')->assertJsonPath('tem_cpf', true);
        $this->listar($dono, $dono)->assertForbidden();
        $id = Documento::first()->id;
        Sanctum::actingAs($dono);
        $this->getJson('/api/documentos')->assertOk()->assertJsonCount(0, 'documentos');
        $this->getJson("/api/documentos/{$id}")->assertNotFound();
        $this->getJson("/api/documentos/{$id}/arquivo")->assertNotFound();
        $this->enviar($dono, $dono)->assertForbidden();
    }

    public function test_arquivo_sem_assinatura_nao_aparece_na_lista_geral_de_documentos(): void
    {
        $g = $this->pessoa('gestor');
        $this->enviar($g, $this->pessoa())->assertCreated();
        $this->getJson('/api/documentos')->assertOk()->assertJsonCount(0, 'documentos');
    }

    public function test_com_assinatura_o_dono_recebe_ve_so_o_dele_e_a_pasta_mostra_a_situacao(): void
    {
        $g = $this->pessoa('gestor');
        $dono = $this->pessoa();
        $outro = $this->pessoa();
        $id = $this->enviar($g, $dono, ['assinatura' => '1'])->assertCreated()
            ->assertJsonPath('item.situacao', 'enviado')->json('item.id');
        $this->assertSame('contrato', Documento::find($id)->tipo);

        Sanctum::actingAs($dono);
        $this->getJson('/api/documentos')->assertJsonCount(1, 'documentos');
        $this->getJson("/api/documentos/{$id}/arquivo")->assertOk();
        Sanctum::actingAs($outro);
        $this->getJson("/api/documentos/{$id}")->assertNotFound();
        $this->listar($g, $dono)->assertJsonPath('itens.0.situacao', 'visualizado');
    }

    public function test_assinatura_exige_pdf_mas_o_arquivo_simples_aceita_foto(): void
    {
        $g = $this->pessoa('gestor');
        $dono = $this->pessoa();
        $foto = UploadedFile::fake()->image('recibo.jpg');
        $this->enviar($g, $dono, ['arquivo' => $foto, 'assinatura' => '1'])->assertStatus(422)->assertJsonValidationErrors('arquivo');
        $this->enviar($g, $dono, ['arquivo' => UploadedFile::fake()->image('recibo.jpg'), 'categoria' => 'comprovante'])->assertCreated();
        $this->enviar($g, $dono, ['arquivo' => UploadedFile::fake()->createWithContent('x.pdf', '<html>')])->assertStatus(422);
        $this->enviar($g, $dono, ['categoria' => 'qualquer'])->assertStatus(422);
        $this->enviar($g, $dono, ['competencia' => ''])->assertStatus(422);
    }

    public function test_desativado_recebe_arquivo_mas_nao_pedido_de_assinatura(): void
    {
        $g = $this->pessoa('gestor');
        $saiu = $this->pessoa('colaborador', ['ativo' => false]);
        $this->enviar($g, $saiu, ['categoria' => 'rescisao'])->assertCreated();
        $this->enviar($g, $saiu, ['assinatura' => '1'])->assertStatus(422)->assertJsonValidationErrors('assinatura');
        $this->enviar($g, $this->pessoa('contabilidade'), ['assinatura' => '1'])->assertStatus(422);
    }

    public function test_so_gestao_apaga_e_restaura_e_o_arquivo_continua_no_disco(): void
    {
        $g = $this->pessoa('gestor');
        $c = $this->pessoa('contabilidade');
        $dono = $this->pessoa();
        $id = $this->enviar($c, $dono, ['assinatura' => '1'])->json('item.id');

        Sanctum::actingAs($c);
        $this->postJson("/api/documentos/{$id}/cancelar", ['motivo' => 'errado'])->assertForbidden();
        $this->postJson("/api/documentos/folha/{$id}/restaurar")->assertForbidden();

        Sanctum::actingAs($g);
        $this->postJson("/api/documentos/{$id}/cancelar", ['motivo' => 'errado'])->assertOk();
        $this->listar($g, $dono)->assertJsonCount(0, 'itens')->assertJsonCount(1, 'apagados');
        $this->listar($c, $dono)->assertJsonCount(0, 'itens')->assertJsonCount(0, 'apagados');
        Sanctum::actingAs($c);
        $this->getJson("/api/documentos/{$id}/arquivo")->assertNotFound();
        $this->assertTrue(Storage::disk('documentos')->exists(Documento::find($id)->arquivo_original_path));

        Sanctum::actingAs($g);
        $this->postJson("/api/documentos/folha/{$id}/restaurar")->assertOk();
        $this->listar($g, $dono)->assertJsonCount(1, 'itens')->assertJsonCount(0, 'apagados');
    }

    /** 04/12/2026 — verificação de 30/11, defeito 8: o mesmo arquivo duas vezes (toque duplo, reenvio) vira um envio só. */
    public function test_mesmo_arquivo_de_novo_devolve_o_envio_que_ja_existe(): void
    {
        $g = $this->pessoa('gestor');
        $dono = $this->pessoa();
        $id = $this->enviar($g, $dono, ['assinatura' => '1'])->assertCreated()->json('item.id');
        $this->enviar($g, $dono, ['assinatura' => '1'])->assertOk()
            ->assertJsonPath('ja_existia', true)->assertJsonPath('item.id', $id);
        $this->assertSame(1, Documento::count());
        $this->assertSame(1, DocumentoDestinatario::count(), 'um pedido de assinatura só');

        /* outro mês, outra categoria ou arquivo diferente continuam sendo envios novos */
        $this->enviar($g, $dono, ['competencia' => '2026-10'])->assertCreated();
        $this->enviar($g, $dono, ['arquivo' => $this->pdf('outro')])->assertCreated();
        $this->assertSame(3, Documento::count());
    }

    public function test_mesmo_arquivo_depois_de_cancelado_e_envio_novo(): void
    {
        $g = $this->pessoa('gestor');
        $dono = $this->pessoa();
        $id = $this->enviar($g, $dono)->json('item.id');
        Sanctum::actingAs($g);
        $this->postJson("/api/documentos/{$id}/cancelar", ['motivo' => 'errado'])->assertOk();
        $this->enviar($g, $dono)->assertCreated();
        $this->assertSame(2, Documento::count());
    }

    public function test_ano_filtra_pela_competencia_e_o_zip_traz_os_arquivos(): void
    {
        $g = $this->pessoa('gestor');
        $dono = $this->pessoa();
        $this->enviar($g, $dono, ['competencia' => '2025-12'])->assertCreated();
        $this->enviar($g, $dono, ['arquivo' => $this->pdf('a')])->assertCreated();
        $this->enviar($g, $dono, ['arquivo' => $this->pdf('b')])->assertCreated(); // mesmo título: nomes não colidem no ZIP
        $this->listar($g, $dono)->assertJsonCount(2, 'itens');

        $r = $this->get("/api/documentos/folha/zip?colaborador_id={$dono->id}&ano=2026")->assertOk();
        $zip = new \ZipArchive;
        $this->assertTrue($zip->open($r->baseResponse->getFile()->getPathname()));
        $this->assertSame(2, $zip->numFiles);
        $this->assertStringStartsWith('11 novembro/', $zip->getNameIndex(0));
        $zip->close();

        Sanctum::actingAs($dono);
        $this->getJson("/api/documentos/folha/zip?colaborador_id={$dono->id}&ano=2026")->assertForbidden();
        $this->listar($g, $dono, 2024);
        Sanctum::actingAs($g);
        $this->getJson("/api/documentos/folha/zip?colaborador_id={$dono->id}&ano=2024")->assertNotFound();
    }

    public function test_no_piloto_o_contador_nao_entra_e_nao_se_pede_assinatura_a_colaborador(): void
    {
        $this->ligarModulo('gestao');
        Http::fake();
        $g = $this->pessoa('gestor');
        $dono = $this->pessoa();
        $this->listar($this->pessoa('contabilidade'), $dono)->assertNotFound();
        $this->enviar($g, $dono)->assertCreated();
        $this->enviar($g, $dono, ['assinatura' => '1'])->assertStatus(422)->assertJsonValidationErrors('assinatura');
    }
}
