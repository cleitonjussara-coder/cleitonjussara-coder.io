<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Models\Colaborador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Módulo Documentos e Avisos: a chave DOCUMENTOS_ATIVO liga/desliga as rotas. */
class ChaveModuloTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        /* volta para o valor do phpunit.xml (desligado), em vez de apagar: apagar deixaria o .env local mandar */
        putenv('DOCUMENTOS_ATIVO=false');
        $_ENV['DOCUMENTOS_ATIVO'] = $_SERVER['DOCUMENTOS_ATIVO'] = 'false';
        parent::tearDown();
    }

    private function entrar(): void
    {
        $c = new Colaborador([
            'id' => (string) Str::uuid(), 'nome' => 'Gestor', 'email' => 'g@teste.local',
            'password' => 'segredo123', 'role' => 'gestor',
        ]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();
        Sanctum::actingAs($c);
    }

    public function test_desligado_da_404(): void
    {
        $this->entrar();

        $this->assertFalse(config('documentos.ativo'));
        $this->getJson('/api/documentos')->assertStatus(404);
    }

    public function test_ligado_responde_lista_vazia(): void
    {
        putenv('DOCUMENTOS_ATIVO=true');
        $_ENV['DOCUMENTOS_ATIVO'] = $_SERVER['DOCUMENTOS_ATIVO'] = 'true';
        $this->refreshApplication();
        $this->artisan('migrate'); // o app novo tem outro banco em memória
        $this->entrar();

        $this->assertTrue(config('documentos.ativo'));
        $this->getJson('/api/documentos')->assertOk()->assertExactJson(['documentos' => []]);
    }

    public function test_tabelas_e_modelos_existem(): void
    {
        foreach (['documentos', 'documento_destinatarios', 'documento_eventos', 'assinatura_codigos', 'avisos_gerais', 'aviso_geral_leituras'] as $t) {
            $this->assertTrue(Schema::hasTable($t), $t);
        }
        $this->assertTrue(Schema::hasColumns('documento_destinatarios', ['carimbado', 'hash_assinado']));

        $d = Documento::create([
            'id' => (string) Str::uuid(), 'tipo' => 'contrato', 'titulo' => 'T', 'arquivo_original_path' => 'a.pdf',
            'hash_original' => str_repeat('a', 64), 'enviado_por' => (string) Str::uuid(), 'enviado_em' => now(),
        ]);
        $dest = DocumentoDestinatario::create(['id' => (string) Str::uuid(), 'documento_id' => $d->id, 'colaborador_id' => (string) Str::uuid()]);
        $this->assertSame($d->id, $dest->documento->id);
        $this->assertCount(1, $d->destinatarios);
        $this->assertCount(0, $dest->eventos);
        $this->assertSame(3, config('documentos.limites.codigo_por_10min'));
    }
}
