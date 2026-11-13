<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Arquivos;
use App\Documentos\Models\AvisoGeral;
use App\Documentos\Models\AvisoGeralLeitura;
use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Notificador;
use App\Models\Colaborador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Piloto só da gestão: DOCUMENTOS_LIBERADO_PARA=gestao (padrão) esconde o módulo de colaborador e contabilidade. */
class PilotoGestaoTest extends TestCase
{
    use LigaModulo;
    use RefreshDatabase;

    private const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF";

    protected function setUp(): void
    {
        parent::setUp();
        $this->ligarModulo('gestao');
        $this->mock(Notificador::class)->shouldReceive('documentoNovo', 'avisoNovo')->andReturnNull();
    }

    protected function tearDown(): void
    {
        $this->desligarModulo();
        parent::tearDown();
    }

    private function enviar(array $campos)
    {
        $campos['arquivo'] = UploadedFile::fake()->createWithContent('doc.pdf', self::PDF);

        return $this->post('/api/documentos', $campos, ['Accept' => 'application/json']);
    }

    public function test_piloto_colaborador_recebe_404_em_todas_as_rotas(): void
    {
        foreach (['colaborador', 'contabilidade'] as $role) {
            Sanctum::actingAs($this->pessoa($role));
            $this->getJson('/api/documentos')->assertStatus(404);
            $this->getJson('/api/documentos/avisos')->assertStatus(404);
        }
    }

    /** Documento que já existia antes do piloto, para uma pessoa que hoje não vê o módulo. */
    private function documentoAntigoPara(Colaborador $para): Documento
    {
        $de = $this->pessoa('gestor');
        $doc = Documento::create([
            'id' => (string) Str::uuid(), 'tipo' => 'ciencia', 'titulo' => 'Antigo',
            'arquivo_original_path' => 'originais/x/original.pdf', 'hash_original' => str_repeat('a', 64),
            'enviado_por' => $de->id, 'enviado_em' => now(),
        ]);
        DocumentoDestinatario::create([
            'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $para->id, 'situacao' => 'enviado',
        ]);

        return $doc;
    }

    public function test_piloto_colaborador_recebe_404_em_rota_post_de_documento_dele(): void
    {
        $col = $this->pessoa('colaborador');
        $doc = $this->documentoAntigoPara($col);
        Sanctum::actingAs($col);

        $this->postJson('/api/documentos/'.$doc->id.'/ciente')->assertStatus(404);
        $this->assertSame('enviado', DocumentoDestinatario::where('documento_id', $doc->id)->value('situacao'));
    }

    public function test_piloto_todos_pula_gestor_inativo_e_nao_confirmado(): void
    {
        $gestor = $this->pessoa('gestor');
        $ok = $this->pessoa('admin');
        $this->pessoa('gestor', ['ativo' => false]);
        if (Colaborador::temConfirmacao()) {
            $this->pessoa('gestor')->forceFill(['confirmado_em' => null])->save();   // o helper confirma por padrão
        }
        Sanctum::actingAs($gestor);

        $r = $this->enviar(['tipo' => 'ciencia', 'titulo' => 'Aviso', 'todos' => 1])->assertStatus(201);

        $ids = DocumentoDestinatario::where('documento_id', $r->json('documento.id'))->pluck('colaborador_id')->sort()->values()->all();
        $this->assertSame(collect([$gestor->id, $ok->id])->sort()->values()->all(), $ids);
    }

    public function test_piloto_lembrete_de_documento_ignora_quem_virou_colaborador(): void
    {
        $this->mock(Notificador::class)->shouldReceive('lembrete')->never();
        $rebaixado = $this->pessoa('colaborador');   // era gestor quando o documento saiu
        $doc = $this->documentoAntigoPara($rebaixado);
        Sanctum::actingAs($this->pessoa('gestor'));

        $this->postJson('/api/documentos/'.$doc->id.'/lembrar')->assertOk()->assertJson(['enviados' => 0, 'ignorados' => 1]);
        $this->assertSame(0, (int) DocumentoDestinatario::where('documento_id', $doc->id)->value('lembretes'));
    }

    public function test_piloto_lembrete_de_aviso_ignora_quem_virou_colaborador(): void
    {
        $this->mock(Notificador::class)->shouldReceive('avisoLembrete')->never();
        $rebaixado = $this->pessoa('colaborador');
        $aviso = AvisoGeral::create([
            'id' => (string) Str::uuid(), 'titulo' => 'Antigo', 'texto' => 'x', 'enviado_por' => $this->pessoa('gestor')->id, 'enviado_em' => now(),
        ]);
        AvisoGeralLeitura::create(['id' => (string) Str::uuid(), 'aviso_id' => $aviso->id, 'colaborador_id' => $rebaixado->id]);
        Sanctum::actingAs($this->pessoa('gestor'));

        $this->postJson('/api/documentos/avisos/'.$aviso->id.'/lembrar')->assertOk()->assertJson(['enviados' => 0, 'ignorados' => 1]);
        $this->assertNull($aviso->fresh()->ultimo_lembrete_em);
    }

    public function test_updateme_e_remover_foto_devolvem_documentos(): void
    {
        Sanctum::actingAs($this->pessoa('gestor'));

        $this->patchJson('/api/me', ['nome' => 'Novo Nome'])->assertOk()
            ->assertJsonPath('nome', 'Novo Nome')
            ->assertJsonPath('documentos.ativo', true)
            ->assertJsonPath('documentos.liberado_para', 'gestao');
        $this->deleteJson('/api/me/foto')->assertOk()->assertJsonPath('documentos.ativo', true);
    }

    public function test_piloto_gestor_e_admin_usam_o_modulo(): void
    {
        foreach (['gestor', 'admin'] as $role) {
            Sanctum::actingAs($this->pessoa($role));
            $this->getJson('/api/documentos')->assertStatus(200);
        }
    }

    public function test_piloto_recusa_destinatario_colaborador(): void
    {
        Sanctum::actingAs($this->pessoa('gestor'));
        $alvo = $this->pessoa('colaborador');

        $this->enviar(['tipo' => 'contrato', 'titulo' => 'X', 'destinatarios' => [$alvo->id]])
            ->assertStatus(422)->assertJsonValidationErrors('destinatarios');
        $this->assertSame(0, Documento::count());
    }

    public function test_piloto_todos_vai_so_para_a_gestao(): void
    {
        $gestor = $this->pessoa('gestor');
        $admin = $this->pessoa('admin');
        $this->pessoa('colaborador');
        $this->pessoa('contabilidade');
        Sanctum::actingAs($gestor);

        $r = $this->enviar(['tipo' => 'ciencia', 'titulo' => 'Aviso', 'todos' => 1])->assertStatus(201);
        $ids = DocumentoDestinatario::where('documento_id', $r->json('documento.id'))->pluck('colaborador_id')->sort()->values()->all();
        $this->assertSame(collect([$gestor->id, $admin->id])->sort()->values()->all(), $ids);

        $r = $this->post('/api/documentos/avisos', ['titulo' => 'Geral', 'texto' => 'Texto', 'todos' => 1], ['Accept' => 'application/json'])
            ->assertStatus(201);
        $ids = AvisoGeralLeitura::where('aviso_id', $r->json('aviso.id'))->pluck('colaborador_id')->sort()->values()->all();
        $this->assertSame(collect([$gestor->id, $admin->id])->sort()->values()->all(), $ids);
    }

    public function test_piloto_link_assinado_continua_baixando(): void
    {
        Storage::disk('documentos')->put('originais/x/original.pdf', self::PDF);
        $url = Arquivos::link('originais/x/original.pdf');

        $this->get($url)->assertStatus(200);
    }

    public function test_liberado_para_todos_volta_ao_normal(): void
    {
        $this->desligarModulo();
        $this->ligarModulo('todos');
        $this->mock(Notificador::class)->shouldReceive('documentoNovo')->andReturnNull();
        $gestor = $this->pessoa('gestor');
        $col = $this->pessoa('colaborador');
        Sanctum::actingAs($gestor);
        $r = $this->enviar(['tipo' => 'ciencia', 'titulo' => 'Aviso', 'destinatarios' => [$col->id]])->assertStatus(201);

        Sanctum::actingAs($col);
        $this->getJson('/api/documentos')->assertStatus(200)->assertJsonFragment(['id' => $r->json('documento.id')]);
    }

    public function test_me_informa_o_modulo(): void
    {
        Sanctum::actingAs($this->pessoa('colaborador'));
        $this->getJson('/api/me')->assertStatus(200)
            ->assertJsonPath('documentos.ativo', true)
            ->assertJsonPath('documentos.liberado_para', 'gestao');

        $this->desligarModulo();
        $this->refreshApplication();
        $this->artisan('migrate');
        Sanctum::actingAs($this->pessoa('colaborador'));
        $this->getJson('/api/me')->assertStatus(200)->assertJsonPath('documentos.ativo', false);
    }
}
