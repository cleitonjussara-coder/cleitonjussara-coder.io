<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Arquivos;
use App\Documentos\Models\AvisoGeralLeitura;
use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Notificador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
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
