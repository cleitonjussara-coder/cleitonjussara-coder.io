<?php

namespace Tests\Feature\Documentos;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Variante da varredura do ContadorSoLeituraTest com o módulo LIGADO: toda escrita de /api/documentos fora das 7 liberadas
 * (as da ESCRITA_LIVRE do SomenteLeitura) responde 403 do middleware para a contabilidade; as 7 liberadas passam do middleware.
 */
class DocumentosContadorSoLeituraTest extends TestCase
{
    use LigaModulo;
    use RefreshDatabase;

    private const LIBERADAS = [
        'POST documentos', 'POST documentos/folha', 'POST documentos/{id}/lembrar', 'POST documentos/{id}/cancelar',
        'POST documentos/avisos', 'POST documentos/avisos/{id}/lembrar', 'POST documentos/avisos/{id}/cancelar',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->ligarModulo();
    }

    protected function tearDown(): void
    {
        $this->desligarModulo();
        parent::tearDown();
    }

    public function test_escrita_do_modulo_fora_da_lista_da_403_para_a_contabilidade(): void
    {
        Sanctum::actingAs($this->pessoa('contabilidade'));

        $bloqueadas = 0;
        $liberadas = 0;
        foreach (Route::getRoutes() as $rota) {
            $uri = $rota->uri();
            if (! str_starts_with($uri, 'api/documentos') || ! in_array('auth:sanctum', $rota->gatherMiddleware(), true)) {
                continue;
            }
            $caminho = substr($uri, 4);
            foreach ($rota->methods() as $metodo) {
                if (in_array($metodo, ['GET', 'HEAD', 'OPTIONS'], true)) {
                    continue;
                }
                $url = '/'.preg_replace('/\{[^}]+\}/', '00000000-0000-4000-8000-000000000000', $uri);
                $resp = $this->json($metodo, $url);
                if (in_array($metodo.' '.$caminho, self::LIBERADAS, true)) {
                    $this->assertFalse((bool) $resp->json('somente_leitura'), "$metodo $url devia passar do SomenteLeitura");
                    $liberadas++;
                } else {
                    $this->assertSame(403, $resp->getStatusCode(), "$metodo $url deveria ser 403 para a contabilidade (veio {$resp->getStatusCode()})");
                    $this->assertTrue((bool) $resp->json('somente_leitura'), "$metodo $url: 403 deve vir do SomenteLeitura");
                    $bloqueadas++;
                }
            }
        }
        $this->assertSame(7, $liberadas, 'as 7 escritas liberadas precisam existir como rota');
        $this->assertGreaterThanOrEqual(5, $bloqueadas);
    }
}
