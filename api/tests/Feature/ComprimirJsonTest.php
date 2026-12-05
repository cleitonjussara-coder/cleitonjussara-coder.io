<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Services\PushService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * 04/12/2026: respostas JSON com gzip. O conteúdo descomprimido tem de ser IGUAL ao sem compressão; só comprime JSON de
 * 1 KB para cima e quando o pedido aceita gzip; "Vary: Accept-Encoding" sem perder o "Origin" do CORS.
 */
class ComprimirJsonTest extends TestCase
{
    use RefreshDatabase;

    private Colaborador $gestor;

    protected function setUp(): void
    {
        parent::setUp();
        $this->mock(PushService::class, fn ($m) => $m->shouldIgnoreMissing());
        $this->gestor = new Colaborador(['id' => (string) Str::uuid(), 'nome' => 'Gil', 'email' => 'gil@teste.local', 'password' => 'segredo123', 'role' => 'gestor']);
        $this->gestor->forceFill(['ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $this->gestor->forceFill(['confirmado_em' => now()]);
        }
        $this->gestor->save();
        for ($i = 0; $i < 40; $i++) {
            (new Nota(['id' => (string) Str::uuid(), 'user_id' => $this->gestor->id, 'tipo' => 'RDM', 'valor' => 10 + $i / 1000,
                'data' => '2026-10-10', 'mes' => 10, 'ano' => 2026, 'razao_social' => "Posto Ação $i", 'deleted' => false]))
                ->forceFill(['foto_path' => 'u/x.jpg'])->save();
        }
        Sanctum::actingAs($this->gestor);
    }

    public function test_json_grande_vem_comprimido_e_igual(): void
    {
        $sem = $this->getJson('/api/notas')->assertOk();
        $com = $this->getJson('/api/notas', ['Accept-Encoding' => 'gzip, deflate, br'])->assertOk();

        $this->assertNull($sem->headers->get('Content-Encoding'));
        $this->assertSame('gzip', $com->headers->get('Content-Encoding'));
        $this->assertSame(gzdecode($com->getContent()), $sem->getContent(), 'descomprimido = sem compressão, byte a byte');
        $this->assertLessThan(strlen($sem->getContent()) / 3, strlen($com->getContent()));
        $this->assertSame((string) strlen($com->getContent()), $com->headers->get('Content-Length'));
        $this->assertStringContainsString('Accept-Encoding', implode(',', $com->headers->all('vary')));
    }

    public function test_quem_nao_aceita_gzip_recebe_sem_compressao(): void
    {
        foreach (['identity', 'gzip;q=0', 'br'] as $aceita) {
            $r = $this->getJson('/api/notas', ['Accept-Encoding' => $aceita])->assertOk();
            $this->assertNull($r->headers->get('Content-Encoding'), "Accept-Encoding: $aceita");
            $this->assertNotNull(json_decode($r->getContent()));
        }
    }

    public function test_json_pequeno_nao_comprime_e_cors_continua(): void
    {
        /* 05/12/2026: com UMA origem liberada o CORS não põe "Origin" no Vary (a resposta é igual para todos) — era o
           caso do CI, cujo .env vem do .env.example, e o teste falhava lá desde o build 702. A produção libera mais de
           uma; o teste fixa isso, para provar o que interessa: o gzip não apaga o Vary do CORS. */
        config(['cors.allowed_origins' => ['https://app.pmservicosagronomicos.com.br', 'http://localhost:8080']]);
        $r = $this->getJson('/api/ping', ['Accept-Encoding' => 'gzip', 'Origin' => 'https://app.pmservicosagronomicos.com.br'])->assertOk();
        $this->assertNull($r->headers->get('Content-Encoding'));
        $vary = implode(',', $r->headers->all('vary'));
        $this->assertStringContainsString('Accept-Encoding', $vary);
        $this->assertStringContainsString('Origin', $vary, 'o Vary do CORS não pode sumir');
    }
}
