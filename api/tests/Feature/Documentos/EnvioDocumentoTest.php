<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Notificador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Mockery\MockInterface;
use Tests\TestCase;

/** Módulo Documentos e Avisos, Tarefa 2: envio, lista e permissões. */
class EnvioDocumentoTest extends TestCase
{
    use LigaModulo;
    use RefreshDatabase;

    private const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF";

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

    private function pdf(string $nome = 'contrato.pdf', ?string $bytes = null): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($nome, $bytes ?? self::PDF);
    }

    private function enviar(array $campos)
    {
        return $this->post('/api/documentos', $campos, ['Accept' => 'application/json']);
    }

    public function test_resposta_volta_antes_dos_emails(): void
    {
        config(['resend.api_key' => 'chave-falsa']);
        Http::preventStrayRequests();
        Http::fake(['api.resend.com/*' => Http::response(['message' => 'fora do ar'], 500)]);
        /* o cliente de teste roda o terminate() do kernel (e portanto o defer) antes de devolver a resposta;
           aqui a coleção segura os callbacks, para provar que o envio só acontece depois */
        $fila = new class extends \Illuminate\Support\Defer\DeferredCallbackCollection
        {
            public bool $segurar = true;

            public function invokeWhen(?\Closure $when = null): void
            {
                if (! $this->segurar) {
                    parent::invokeWhen($when);
                }
            }
        };
        $this->swap(\Illuminate\Support\Defer\DeferredCallbackCollection::class, $fila);
        $contab = $this->pessoa('contabilidade');
        $a = $this->pessoa();
        $b = $this->pessoa();
        Sanctum::actingAs($contab);

        $r = $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'T', 'destinatarios' => [$a->id, $b->id]]);

        $r->assertCreated();
        $this->assertSame(2, DocumentoDestinatario::where('documento_id', $r->json('documento.id'))->count());
        Http::assertNothingSent(); // a resposta já saiu e nenhum e-mail foi tentado
        $this->assertCount(1, $fila); // um único callback para o laço inteiro

        $fila->segurar = false;
        $fila->invoke(); // depois da resposta: os dois e-mails são tentados
        Http::assertSentCount(2);
    }

    public function test_lembrete_volta_antes_dos_emails(): void
    {
        config(['resend.api_key' => 'chave-falsa']);
        Http::preventStrayRequests();
        Http::fake(['api.resend.com/*' => Http::response(['message' => 'fora do ar'], 500)]);
        $fila = new class extends \Illuminate\Support\Defer\DeferredCallbackCollection
        {
            public bool $segurar = true;

            public function invokeWhen(?\Closure $when = null): void
            {
                if (! $this->segurar) {
                    parent::invokeWhen($when);
                }
            }
        };
        $this->swap(\Illuminate\Support\Defer\DeferredCallbackCollection::class, $fila);
        $contab = $this->pessoa('contabilidade');
        $a = $this->pessoa();
        Sanctum::actingAs($contab);
        $criado = $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'ciencia', 'titulo' => 'T', 'destinatarios' => [$a->id]])->assertCreated();
        $fila->segurar = false;
        $fila->invoke();   // descarrega o e-mail do envio: o que interessa aqui é o do lembrete
        $fila->segurar = true;
        Http::assertSentCount(1);

        $r = $this->postJson('/api/documentos/'.$criado->json('documento.id').'/lembrar');

        $r->assertOk()->assertJson(['enviados' => 1]);
        Http::assertSentCount(1);   // o lembrete ainda não saiu: a resposta veio antes
        $this->assertCount(1, $fila);

        $fila->segurar = false;
        $fila->invoke();
        Http::assertSentCount(2);
    }

    public function test_contabilidade_envia_e_cria_um_destinatario_por_pessoa(): void
    {
        $this->mock(Notificador::class, function (MockInterface $m) {
            $m->shouldReceive('documentoNovo')->times(2);
        });
        $contab = $this->pessoa('contabilidade');
        $a = $this->pessoa();
        $b = $this->pessoa();
        Sanctum::actingAs($contab);

        $r = $this->enviar([
            'arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'Contrato de trabalho',
            'competencia' => '2026-11', 'destinatarios' => [$a->id, $b->id],
        ])->assertStatus(201);

        $r->assertJsonPath('documento.titulo', 'Contrato de trabalho')->assertJsonCount(2, 'documento.destinatarios');
        $doc = Documento::findOrFail($r->json('documento.id'));
        $this->assertSame(hash('sha256', self::PDF), $doc->hash_original);
        $this->assertSame($contab->id, $doc->enviado_por);
        $this->assertSame(2, DocumentoDestinatario::where('documento_id', $doc->id)->where('situacao', 'enviado')->count());
        Storage::disk('documentos')->assertExists($doc->arquivo_original_path);
    }

    public function test_todos_ignora_contabilidade_e_inativos(): void
    {
        $this->mock(Notificador::class, fn (MockInterface $m) => $m->shouldReceive('documentoNovo')->times(2));
        $contab = $this->pessoa('contabilidade');
        $this->pessoa('contabilidade');
        $this->pessoa();
        $this->pessoa('gestor');
        $this->pessoa('colaborador', ['ativo' => false]);
        Sanctum::actingAs($contab);

        $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'ciencia', 'titulo' => 'Aviso', 'todos' => 1])
            ->assertStatus(201)->assertJsonCount(2, 'documento.destinatarios');
    }

    public function test_colaborador_nao_envia_403(): void
    {
        $this->mock(Notificador::class, fn (MockInterface $m) => $m->shouldReceive('documentoNovo')->never());
        $c = $this->pessoa();
        Sanctum::actingAs($c);

        $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'X', 'destinatarios' => [$c->id]])
            ->assertStatus(403);
        $this->assertSame(0, Documento::count());
    }

    public function test_rejeita_arquivo_que_nao_e_pdf_422(): void
    {
        Sanctum::actingAs($this->pessoa('gestor'));
        $alvo = $this->pessoa();
        $png = "\x89PNG\r\n\x1a\n".str_repeat('x', 100);

        $this->enviar(['arquivo' => $this->pdf('falso.pdf', $png), 'tipo' => 'contrato', 'titulo' => 'X', 'destinatarios' => [$alvo->id]])
            ->assertStatus(422)->assertJsonValidationErrors('arquivo');
        $this->assertSame(0, Documento::count());
    }

    public function test_rejeita_pdf_maior_que_10mb_422(): void
    {
        Sanctum::actingAs($this->pessoa('admin'));
        $alvo = $this->pessoa();
        $grande = '%PDF-'.str_repeat('a', 10 * 1024 * 1024 + 10);

        $this->enviar(['arquivo' => $this->pdf('grande.pdf', $grande), 'tipo' => 'contrato', 'titulo' => 'X', 'destinatarios' => [$alvo->id]])
            ->assertStatus(422)->assertJsonValidationErrors('arquivo');
    }

    public function test_colaborador_lista_so_os_seus(): void
    {
        $this->mock(Notificador::class, fn (MockInterface $m) => $m->shouldReceive('documentoNovo'));
        $contab = $this->pessoa('contabilidade');
        $a = $this->pessoa();
        $b = $this->pessoa();
        Sanctum::actingAs($contab);
        $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'Do A', 'destinatarios' => [$a->id]])->assertStatus(201);
        $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'ciencia', 'titulo' => 'Do B', 'destinatarios' => [$b->id]])->assertStatus(201);

        Sanctum::actingAs($a);
        $r = $this->getJson('/api/documentos')->assertOk();
        $this->assertSame(['Do A'], collect($r->json('documentos'))->pluck('titulo')->all());
        $this->assertSame('enviado', $r->json('documentos.0.minha_situacao')); // a lista já traz a situação de quem recebeu

        Sanctum::actingAs($contab);
        $lista = $this->getJson('/api/documentos')->assertOk();
        $this->assertCount(2, $lista->json('documentos'));
        $this->assertSame(1, $lista->json('documentos.0.enviados'));
        $this->assertArrayNotHasKey('minha_situacao', $lista->json('documentos.0')); // quem só envia não é destinatário
        foreach (['enviados', 'visualizados', 'concluidos', 'recusados'] as $k) {
            $this->assertArrayHasKey($k, $lista->json('documentos.0'));
        }
        $this->assertCount(1, $this->getJson('/api/documentos?tipo=ciencia')->json('documentos'));
        $this->assertCount(1, $this->getJson('/api/documentos?colaborador_id='.$a->id)->json('documentos'));
        $this->assertCount(2, $this->getJson('/api/documentos?situacao=enviado')->json('documentos'));
        $this->assertCount(0, $this->getJson('/api/documentos?situacao=assinado')->json('documentos'));
    }

    public function test_colaborador_ve_documento_de_outro_404(): void
    {
        $this->mock(Notificador::class, fn (MockInterface $m) => $m->shouldReceive('documentoNovo'));
        $contab = $this->pessoa('contabilidade');
        $a = $this->pessoa();
        $b = $this->pessoa();
        Sanctum::actingAs($contab);
        $id = $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'Do A', 'destinatarios' => [$a->id]])->json('documento.id');

        Sanctum::actingAs($b);
        $this->getJson("/api/documentos/{$id}")->assertStatus(404);
        $this->getJson('/api/documentos/'.Str::uuid())->assertStatus(404);

        Sanctum::actingAs($a);
        $this->getJson("/api/documentos/{$id}")->assertOk()->assertJsonPath('documento.titulo', 'Do A')
            ->assertJsonCount(1, 'documento.destinatarios');
    }

    public function test_contabilidade_continua_sem_lancar_nota(): void
    {
        Sanctum::actingAs($this->pessoa('contabilidade'));

        /* o POST /notas nem existe (o app grava com PUT /notas/{id}); a escrita segue fechada para ele */
        $this->deleteJson('/api/notas/'.Str::uuid())->assertStatus(403);
        $this->postJson('/api/notas/reparar-fotos')->assertStatus(403);
    }

    public function test_desativado_sai_do_pendente(): void
    {
        $this->mock(Notificador::class, fn (MockInterface $m) => $m->shouldReceive('documentoNovo'));
        $gestor = $this->pessoa('gestor');
        $a = $this->pessoa('colaborador', ['email' => 'a@teste.local']);
        Sanctum::actingAs($gestor);
        $id = $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'T', 'destinatarios' => [$a->id]])->json('documento.id');

        $this->getJson("/api/documentos/{$id}")->assertJsonPath('documento.destinatarios.0.ativo', true)
            ->assertJsonPath('documento.destinatarios.0.cpf', '***.456.789-**');

        $a->forceFill(['ativo' => false, 'desativado_em' => now()])->save();
        $this->getJson("/api/documentos/{$id}")->assertJsonPath('documento.destinatarios.0.ativo', false);
        $this->postJson('/api/auth/login', ['email' => 'a@teste.local', 'password' => 'segredo123'])
            ->assertStatus(422); // "Conta desativada" (validação, como já acontece)
    }

    public function test_link_assinado_baixa_o_pdf_e_sem_assinatura_nao(): void
    {
        $this->mock(Notificador::class, fn (MockInterface $m) => $m->shouldReceive('documentoNovo'));
        $a = $this->pessoa();
        Sanctum::actingAs($this->pessoa('gestor'));
        $r = $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'T', 'destinatarios' => [$a->id]]);
        $url = $this->getJson('/api/documentos/'.$r->json('documento.id'))->json('documento.arquivo_url');

        $this->app['auth']->forgetGuards(); // o link vale sem login
        $this->get($url)->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->get(preg_replace('/signature=[^&]+/', 'signature=falsa', $url))->assertStatus(403);
    }

    /** Documento + linha de uma pessoa, direto no banco (para os testes do Notificador). @return array{0: \App\Models\Colaborador, 1: DocumentoDestinatario} */
    private function linhaPara(array $extra = []): array
    {
        $a = $this->pessoa('colaborador', $extra);
        $doc = Documento::create([
            'id' => (string) Str::uuid(), 'tipo' => 'ciencia', 'titulo' => 'T', 'arquivo_original_path' => 'x.pdf',
            'hash_original' => str_repeat('a', 64), 'enviado_por' => $a->id, 'enviado_em' => now(),
        ]);

        return [$a, DocumentoDestinatario::create(['id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $a->id])];
    }

    public function test_notificador_nunca_lanca(): void
    {
        [$a, $linha] = $this->linhaPara();
        config(['resend.api_key' => 'chave-falsa']);
        Http::preventStrayRequests();
        Http::fake(['api.resend.com/*' => Http::response(['message' => 'fora do ar para '.$a->email], 500)]);
        Log::spy();
        $push = $this->mock(\App\Services\PushService::class, fn (MockInterface $m) => $m->shouldReceive('enviar')->twice()->andThrow(new \RuntimeException('push fora do ar')));
        $n = new Notificador($push);

        $n->documentoNovo($linha);
        $n->lembrete($linha);

        /* as duas falhas (push e e-mail) de cada aviso vão para o log, pelo id, nunca pelo e-mail */
        Log::shouldHaveReceived('warning')->with(\Mockery::pattern('/^push de documento falhou/'))->twice();
        Log::shouldHaveReceived('warning')->withArgs(fn ($m, $ctx = []) => $m === 'e-mail de documento falhou'
            && ($ctx['colaborador'] ?? null) === $a->id && ! str_contains($m.json_encode($ctx), $a->email))->twice();
        Http::assertSentCount(2);
    }

    public function test_email_429_tenta_de_novo_uma_vez_e_envia(): void
    {
        [$a, $linha] = $this->linhaPara();
        config(['resend.api_key' => 'chave-falsa']);
        Http::preventStrayRequests();
        Http::fake(['api.resend.com/*' => Http::sequence()
            ->push(['name' => 'rate_limit_exceeded', 'message' => 'Too many requests'], 429)
            ->push(['id' => 'email-1'], 200)]);
        Log::spy();
        $push = $this->mock(\App\Services\PushService::class, fn (MockInterface $m) => $m->shouldReceive('enviar')->once());

        (new Notificador($push))->documentoNovo($linha);

        Http::assertSentCount(2); // a primeira (429) e UMA nova tentativa
        Http::assertSent(fn ($req) => $req->url() === 'https://api.resend.com/emails' && $req['to'] === [$a->email]
            && $req->hasHeader('Authorization', 'Bearer chave-falsa'));
        Log::shouldNotHaveReceived('warning');
    }

    public function test_email_429_duas_vezes_desiste_e_loga(): void
    {
        [$a, $linha] = $this->linhaPara();
        config(['resend.api_key' => 'chave-falsa']);
        Http::preventStrayRequests();
        Http::fake(['api.resend.com/*' => Http::sequence()
            ->push(['message' => 'Too many requests'], 429)
            ->push(['message' => 'Too many requests'], 429)
            ->push(['id' => 'nunca'], 200)]);
        Log::spy();
        $push = $this->mock(\App\Services\PushService::class, fn (MockInterface $m) => $m->shouldReceive('enviar')->once());

        (new Notificador($push))->documentoNovo($linha);

        Http::assertSentCount(2); // só uma nova tentativa
        Log::shouldHaveReceived('warning')->withArgs(fn ($m, $ctx = []) => $m === 'e-mail de documento falhou'
            && ($ctx['colaborador'] ?? null) === $a->id && str_contains((string) ($ctx['erro'] ?? ''), '429'))->once();
    }

    public function test_pausa_entre_um_email_e_o_proximo(): void
    {
        [, $linha] = $this->linhaPara();
        config(['resend.api_key' => 'chave-falsa', 'documentos.email.pausa_ms' => 60]);
        Http::preventStrayRequests();
        Http::fake(['api.resend.com/*' => Http::response(['id' => 'ok'], 200)]);
        $push = $this->mock(\App\Services\PushService::class, fn (MockInterface $m) => $m->shouldReceive('enviar')->times(3));
        $n = new Notificador($push);

        $ini = microtime(true);
        $n->documentoNovo($linha); // o primeiro sai sem esperar
        $n->lembrete($linha);
        $n->lembrete($linha);
        $ms = (microtime(true) - $ini) * 1000;

        Http::assertSentCount(3);
        $this->assertGreaterThanOrEqual(115, $ms, 'duas pausas de 60 ms entre três e-mails');
    }

    public function test_lembretes_nao_notificam_colaborador_inativo(): void
    {
        $a = $this->pessoa('colaborador', ['ativo' => false]);
        $doc = Documento::create([
            'id' => (string) Str::uuid(), 'tipo' => 'ciencia', 'titulo' => 'T', 'arquivo_original_path' => 'x.pdf',
            'hash_original' => str_repeat('a', 64), 'enviado_por' => $a->id, 'enviado_em' => now(),
        ]);
        $linha = DocumentoDestinatario::create(['id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $a->id]);
        $aviso = \App\Documentos\Models\AvisoGeral::create([
            'id' => (string) Str::uuid(), 'titulo' => 'A', 'texto' => 'B', 'enviado_por' => $a->id, 'enviado_em' => now(),
        ]);
        config(['resend.api_key' => 'chave-falsa']);
        Http::fake();
        $push = $this->mock(\App\Services\PushService::class, fn (MockInterface $m) => $m->shouldReceive('enviar')->never());

        $n = new Notificador($push);
        $n->lembrete($linha);
        $n->avisoLembrete($aviso, $a);
        $n->documentoNovo($linha);
        $n->avisoNovo($aviso, $a);
        Http::assertNothingSent();
    }

    public function test_filtro_colaborador_e_situacao_combinam_na_mesma_pessoa(): void
    {
        $this->mock(Notificador::class, fn (MockInterface $m) => $m->shouldReceive('documentoNovo'));
        $contab = $this->pessoa('contabilidade');
        $a = $this->pessoa();
        $b = $this->pessoa();
        Sanctum::actingAs($contab);
        $id = $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'T', 'destinatarios' => [$a->id, $b->id]])->json('documento.id');
        DocumentoDestinatario::where('documento_id', $id)->where('colaborador_id', $b->id)->update(['situacao' => 'assinado']);

        $this->assertCount(0, $this->getJson("/api/documentos?colaborador_id={$a->id}&situacao=assinado")->json('documentos'));
        $this->assertCount(1, $this->getJson("/api/documentos?colaborador_id={$b->id}&situacao=assinado")->json('documentos'));
        $this->assertCount(1, $this->getJson("/api/documentos?colaborador_id={$a->id}&situacao=enviado")->json('documentos'));
        $this->assertCount(1, $this->getJson('/api/documentos?situacao=concluido')->json('documentos'));
    }

    public function test_pendente_de_confirmacao_nao_recebe(): void
    {
        if (! \App\Models\Colaborador::temConfirmacao()) {
            $this->markTestSkipped('sem coluna confirmado_em');
        }
        $this->mock(Notificador::class, fn (MockInterface $m) => $m->shouldReceive('documentoNovo')->times(2));
        $ok = $this->pessoa();
        $pendente = $this->pessoa('colaborador', ['confirmado_em' => null]);
        $pendente->forceFill(['confirmado_em' => null])->save();
        Sanctum::actingAs($this->pessoa('gestor'));

        $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'contrato', 'titulo' => 'T', 'destinatarios' => [$ok->id, $pendente->id]])
            ->assertStatus(422)->assertJsonValidationErrors('destinatarios');
        $this->assertSame(0, Documento::count());

        $this->enviar(['arquivo' => $this->pdf(), 'tipo' => 'ciencia', 'titulo' => 'T', 'todos' => 1])
            ->assertStatus(201)->assertJsonCount(2, 'documento.destinatarios'); // o colaborador confirmado e o gestor; o pendente fica de fora
    }
}
