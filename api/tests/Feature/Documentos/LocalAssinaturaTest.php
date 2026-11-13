<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Pdf\CarimboIncremental;
use App\Models\Colaborador;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Resend\Laravel\Facades\Resend;
use setasign\Fpdi\Fpdi;
use setasign\Fpdi\PdfParser\StreamReader;
use Tests\Feature\Documentos\Pdf\GeradorPdfTeste;
use Tests\TestCase;

/** Documentos, assinatura no local (13/11/2026), Tarefa 3: local escolhido no envio e carimbo incremental na assinatura pelo app. */
class LocalAssinaturaTest extends TestCase
{
    use LigaModulo;
    use RefreshDatabase;

    private array $codigos = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->ligarModulo();
        config(['resend.api_key' => 're_teste']);
        $teste = $this;
        Resend::swap(new class($teste)
        {
            public function __construct(private object $teste) {}

            public function emails(): object
            {
                $teste = $this->teste;

                return new class($teste)
                {
                    public function __construct(private object $teste) {}

                    public function send(array $p): array
                    {
                        preg_match('/\b(\d{6})\b/', $p['text'], $m);
                        $this->teste->guardarCodigo($m[1] ?? '');

                        return ['id' => 'abc'];
                    }
                };
            }
        });
    }

    protected function tearDown(): void
    {
        $this->desligarModulo();
        parent::tearDown();
    }

    public function guardarCodigo(string $c): void
    {
        $this->codigos[] = $c;
    }

    /* ---------- apoio: envio ---------- */

    private function pdfUpload(?string $bytes = null): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('contrato.pdf', $bytes ?? GeradorPdfTeste::classico(3));
    }

    private function enviar(array $campos, ?string $bytes = null)
    {
        Sanctum::actingAs($this->pessoa('contabilidade'));
        $alvo = $this->pessoa('colaborador');

        return $this->post('/api/documentos', $campos + [
            'arquivo' => $this->pdfUpload($bytes), 'tipo' => 'contrato', 'titulo' => 'Contrato',
            'destinatarios' => [$alvo->id],
        ], ['Accept' => 'application/json']);
    }

    private const LOCAL = ['assinatura_pagina' => 2, 'assinatura_x' => 0.1, 'assinatura_y' => 0.7, 'assinatura_largura' => 0.4, 'assinatura_altura' => 0.1];

    public function test_contrato_grava_local(): void
    {
        $r = $this->enviar(self::LOCAL)->assertCreated();

        $r->assertJsonPath('documento.local_assinatura.pagina', 2);
        $r->assertJsonMissingPath('aviso_local');
        $this->assertEqualsWithDelta(0.7, $r->json('documento.local_assinatura.y'), 1e-9);
        $doc = Documento::sole();
        $this->assertSame(['pagina' => 2, 'x' => 0.1, 'y' => 0.7, 'largura' => 0.4, 'altura' => 0.1], $doc->localAssinatura());
        /* o detalhe e a lista também expõem */
        $this->getJson("/api/documentos/{$doc->id}")->assertOk()->assertJsonPath('documento.local_assinatura.pagina', 2);
    }

    public function test_sem_local_devolve_null(): void
    {
        $this->enviar([])->assertCreated()->assertJsonPath('documento.local_assinatura', null);
        $this->assertNull(Documento::sole()->localAssinatura());
    }

    public function test_conjunto_parcial_422(): void
    {
        $this->enviar(['assinatura_pagina' => 1, 'assinatura_x' => 0.1])->assertStatus(422)->assertJsonValidationErrors('assinatura_pagina');
        $this->assertSame(0, Documento::count());
    }

    public function test_fracoes_fora_de_0_a_1_ou_retangulo_fora_422(): void
    {
        $this->enviar(['assinatura_x' => 1.2] + self::LOCAL)->assertStatus(422)->assertJsonValidationErrors('assinatura_x');
        $this->enviar(['assinatura_y' => -0.1] + self::LOCAL)->assertStatus(422)->assertJsonValidationErrors('assinatura_y');
        $this->enviar(['assinatura_x' => 0.8, 'assinatura_largura' => 0.4] + self::LOCAL)->assertStatus(422)->assertJsonValidationErrors('assinatura_pagina');
        $this->enviar(['assinatura_y' => 0.95, 'assinatura_altura' => 0.1] + self::LOCAL)->assertStatus(422)->assertJsonValidationErrors('assinatura_pagina');
        $this->enviar(['assinatura_largura' => 0] + self::LOCAL)->assertStatus(422)->assertJsonValidationErrors('assinatura_pagina');
        $this->enviar(['assinatura_pagina' => 0] + self::LOCAL)->assertStatus(422)->assertJsonValidationErrors('assinatura_pagina');
        $this->assertSame(0, Documento::count());
        /* encostar na borda é permitido */
        $this->enviar(['assinatura_x' => 0.6, 'assinatura_largura' => 0.4] + self::LOCAL)->assertCreated();
    }

    public function test_pagina_maior_que_o_pdf_422(): void
    {
        $this->enviar(['assinatura_pagina' => 4] + self::LOCAL)->assertStatus(422)->assertJsonValidationErrors('assinatura_pagina');
        $this->enviar(['assinatura_pagina' => 3] + self::LOCAL)->assertCreated();
    }

    public function test_pdf_que_o_leitor_nao_le_envia_sem_local_e_avisa(): void
    {
        /* 13/11/2026: o local não dá para usar (nem conferir); envia assim mesmo, sem local, e avisa */
        $this->enviar(['assinatura_pagina' => 9] + self::LOCAL, GeradorPdfTeste::criptografado())
            ->assertCreated()
            ->assertJsonPath('aviso_local', 'Não foi possível usar o local marcado neste PDF. A assinatura vai no fim da última página.')
            ->assertJsonPath('documento.local_assinatura', null);
        $doc = Documento::sole();
        $this->assertNull($doc->localAssinatura());
        $this->assertNull($doc->assinatura_pagina);

        /* sem local marcado, PDF ilegível não gera aviso */
        $this->enviar([], GeradorPdfTeste::criptografado())->assertCreated()->assertJsonMissingPath('aviso_local');
    }

    public function test_ciencia_ignora_local(): void
    {
        $this->enviar(['tipo' => 'ciencia', 'assinatura_pagina' => 9, 'assinatura_x' => 5] + self::LOCAL)
            ->assertCreated()->assertJsonPath('documento.local_assinatura', null);
        $this->assertNull(Documento::sole()->localAssinatura());
    }

    /* ---------- apoio: assinatura pelo app ---------- */

    private static function desenho(): string
    {
        $img = imagecreatetruecolor(400, 150);
        imagefill($img, 0, 0, imagecolorallocate($img, 255, 255, 255));
        imagesetthickness($img, 4);
        $preto = imagecolorallocate($img, 0, 0, 0);
        imageline($img, 20, 120, 380, 30, $preto);
        imageline($img, 20, 30, 200, 120, $preto);
        ob_start();
        imagepng($img);

        return (string) ob_get_clean();
    }

    private static function selfie(): string
    {
        $img = imagecreatetruecolor(120, 160);
        imagefill($img, 0, 0, imagecolorallocate($img, 200, 160, 120));
        ob_start();
        imagejpeg($img, null, 85);

        return (string) ob_get_clean();
    }

    /** @return array{0: Documento, 1: DocumentoDestinatario, 2: string} */
    private function documento(Colaborador $para, string $original, ?array $local = null): array
    {
        $de = $this->pessoa('contabilidade');
        $path = 'originais/'.Str::uuid().'/original.pdf';
        Storage::disk('documentos')->put($path, $original);
        $doc = Documento::create([
            'id' => (string) Str::uuid(), 'tipo' => 'contrato', 'titulo' => 'Contrato',
            'arquivo_original_path' => $path, 'hash_original' => hash('sha256', $original),
            'enviado_por' => $de->id, 'enviado_em' => now(),
        ] + ($local ? [
            'assinatura_pagina' => $local['pagina'], 'assinatura_x' => $local['x'], 'assinatura_y' => $local['y'],
            'assinatura_largura' => $local['largura'], 'assinatura_altura' => $local['altura'],
        ] : []));
        $linha = DocumentoDestinatario::create([
            'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $para->id,
            'situacao' => 'visualizado', 'visualizado_em' => now(),
        ]);

        return [$doc, $linha, $original];
    }

    private function assinarComoApp(Colaborador $col, Documento $doc)
    {
        Sanctum::actingAs($col);
        $this->postJson("/api/documentos/{$doc->id}/codigo")->assertNoContent();

        return $this->post("/api/documentos/{$doc->id}/assinar-app", [
            'codigo' => end($this->codigos), 'nome' => $col->nome, 'cpf' => $col->cpf,
            'aceite_versao' => config('documentos.aceite_app.versao'),
            'desenho' => UploadedFile::fake()->createWithContent('desenho.png', self::desenho()),
            'selfie' => UploadedFile::fake()->createWithContent('selfie.jpg', self::selfie()),
        ], ['Accept' => 'application/json']);
    }

    private function colaborador(string $cpf = '12345678909'): Colaborador
    {
        return $this->pessoa('colaborador', ['nome' => 'José da Silva Araújo', 'cpf' => $cpf]);
    }

    private static function paginas(string $pdf): int
    {
        return (new Fpdi)->setSourceFile(StreamReader::createByString($pdf));
    }

    /* ---------- assinatura pelo app ---------- */

    public function test_assinatura_app_carimba_incremental(): void
    {
        $col = $this->colaborador();
        $local = ['pagina' => 2, 'x' => 0.1, 'y' => 0.7, 'largura' => 0.4, 'altura' => 0.1];
        [$doc, $linha, $original] = $this->documento($col, GeradorPdfTeste::classico(3), $local);

        $this->assinarComoApp($col, $doc)->assertOk()->assertExactJson(['situacao' => 'assinado', 'metodo' => 'app', 'carimbado' => true]);

        $linha->refresh();
        $this->assertTrue($linha->carimbado);
        $assinado = Storage::disk('documentos')->get($linha->arquivo_assinado_path);
        $this->assertStringStartsWith($original, $assinado);
        $this->assertGreaterThan(strlen($original), strlen($assinado));
        $this->assertSame(hash('sha256', $assinado), $linha->hash_assinado);
        /* sem folha de comprovante juntada: continua com as páginas do original (o comprovante é arquivo à parte) */
        $this->assertSame(3, \App\Documentos\Pdf\LeitorPdf::abrir($assinado)->paginas());
        $this->assertNotNull($linha->comprovante_path);
        $this->assertSame(1, self::paginas(Storage::disk('documentos')->get($linha->comprovante_path)));
    }

    public function test_sem_local_o_incremental_usa_o_rodape(): void
    {
        $col = $this->colaborador();
        [$doc, $linha, $original] = $this->documento($col, GeradorPdfTeste::classico(2));

        $this->assinarComoApp($col, $doc)->assertOk()->assertJsonPath('carimbado', true);

        $assinado = Storage::disk('documentos')->get($linha->refresh()->arquivo_assinado_path);
        $this->assertStringStartsWith($original, $assinado);
    }

    public function test_dois_destinatarios_partem_do_original(): void
    {
        $a = $this->colaborador('12345678909');
        $b = $this->colaborador('52998224725');
        [$doc, $linhaA, $original] = $this->documento($a, GeradorPdfTeste::classico(2));
        $linhaB = DocumentoDestinatario::create([
            'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $b->id,
            'situacao' => 'visualizado', 'visualizado_em' => now(),
        ]);

        $this->assinarComoApp($a, $doc)->assertOk();
        $this->assinarComoApp($b, $doc)->assertOk();

        foreach ([$linhaA, $linhaB] as $l) {
            $assinado = Storage::disk('documentos')->get($l->refresh()->arquivo_assinado_path);
            $this->assertStringStartsWith($original, $assinado);
            /* um só acréscimo sobre o original: um %%EOF a mais */
            $this->assertSame(substr_count($original, '%%EOF') + 1, substr_count($assinado, '%%EOF'));
        }
        $this->assertNotSame($linhaA->arquivo_assinado_path, $linhaB->arquivo_assinado_path);
    }

    public function test_docmdp_p1_vai_para_folha_anexa(): void
    {
        $col = $this->colaborador();
        $pdf = GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), true);
        [$doc, $linha] = $this->documento($col, $pdf);

        $this->assinarComoApp($col, $doc)->assertOk()->assertExactJson(['situacao' => 'assinado', 'metodo' => 'app', 'carimbado' => false]);

        $linha->refresh();
        $this->assertSame('assinado', $linha->situacao);
        $this->assertFalse($linha->carimbado);
        $this->assertNull($linha->arquivo_assinado_path);
        $this->assertNull($linha->hash_assinado);
        $this->assertNotNull($linha->comprovante_path);
    }

    public function test_pdf_com_assinatura_digital_nao_e_regravado_pelo_fpdi(): void
    {
        /* 13/11/2026: o incremental falhou e o original tem /ByteRange: o FPDI destruiria a assinatura
           digital anterior, então fica só a folha anexa (carimbado=false) */
        $fake = new class
        {
            public function carimbar(string $original, string $desenho, array $dados, ?array $local): ?string
            {
                return null;
            }
        };
        $this->app->instance(CarimboIncremental::class, $fake);
        $col = $this->colaborador();
        $pdf = GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2));   // assinatura comum (sem DocMDP)
        $this->assertStringContainsString('/ByteRange', $pdf);
        [$doc, $linha] = $this->documento($col, $pdf);

        $this->assinarComoApp($col, $doc)->assertOk()->assertExactJson(['situacao' => 'assinado', 'metodo' => 'app', 'carimbado' => false]);

        $linha->refresh();
        $this->assertSame('assinado', $linha->situacao);
        $this->assertFalse($linha->carimbado);
        $this->assertNull($linha->arquivo_assinado_path);
        $this->assertNotNull($linha->comprovante_path);
    }

    public function test_pdf_que_incremental_nao_le_cai_no_fpdi(): void
    {
        $fake = new class
        {
            public function carimbar(string $original, string $desenho, array $dados, ?array $local): ?string
            {
                return null;
            }
        };
        $this->app->instance(CarimboIncremental::class, $fake);
        $col = $this->colaborador();
        [$doc, $linha, $original] = $this->documento($col, GeradorPdfTeste::classico(2));

        $this->assinarComoApp($col, $doc)->assertOk()->assertJsonPath('carimbado', true);

        $linha->refresh();
        $this->assertTrue($linha->carimbado);
        $final = Storage::disk('documentos')->get($linha->arquivo_assinado_path);
        $this->assertSame(hash('sha256', $final), $linha->hash_assinado);
        $this->assertSame(self::paginas($original) + 1, self::paginas($final)); // páginas do original + comprovante juntado
    }
}
