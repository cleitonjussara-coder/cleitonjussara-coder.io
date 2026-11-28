<?php

namespace Tests\Feature\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Models\DocumentoEvento;
use App\Documentos\PdfAssinado;
use App\Documentos\ResultadoGovbr;
use App\Documentos\VerificadorGovbr;
use App\Models\Colaborador;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\Support\PdfAssinadoFalso;
use Tests\TestCase;

/** Módulo Documentos e Avisos, Tarefa 5: envio do PDF assinado no gov.br, conferido no servidor. */
class AssinaturaGovbrTest extends TestCase
{
    use LigaModulo;
    use RefreshDatabase;

    private const CPF = '12345678901';

    private static ?array $ca = null;

    private static ?array $cert = null;

    private static ?string $pasta = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->ligarModulo();

        if (self::$ca === null) {
            self::$ca = PdfAssinadoFalso::criarCadeia();
            self::$cert = PdfAssinadoFalso::certificado(self::$ca, 'FULANO DE TAL', self::CPF);
            self::$pasta = sys_get_temp_dir().DIRECTORY_SEPARATOR.'cadeia-feature-'.bin2hex(random_bytes(4));
            mkdir(self::$pasta);
            file_put_contents(self::$pasta.DIRECTORY_SEPARATOR.'ac-teste.pem', self::$ca['caPem']);
        }
        app()->instance(VerificadorGovbr::class, new VerificadorGovbr(self::$pasta));
    }

    protected function tearDown(): void
    {
        $this->desligarModulo();
        parent::tearDown();
    }

    public static function tearDownAfterClass(): void
    {
        if (self::$pasta !== null) {
            foreach (glob(self::$pasta.DIRECTORY_SEPARATOR.'*') ?: [] as $f) {
                @unlink($f);
            }
            @rmdir(self::$pasta);
        }
        self::$ca = self::$cert = self::$pasta = null;
        parent::tearDownAfterClass();
    }

    /** Documento com PDF real e a linha do destinatário. @return array{0: Documento, 1: DocumentoDestinatario, 2: string} */
    private function documento(Colaborador $para, string $tipo = 'contrato', string $situacao = 'visualizado'): array
    {
        $original = PdfAssinadoFalso::pdfMinimo('Contrato de teste');
        $de = $this->pessoa('contabilidade');
        $path = 'originais/'.Str::uuid().'/original.pdf';
        Storage::disk('documentos')->put($path, $original);
        $doc = Documento::create([
            'id' => (string) Str::uuid(), 'tipo' => $tipo, 'titulo' => 'Contrato',
            'arquivo_original_path' => $path, 'hash_original' => hash('sha256', $original),
            'enviado_por' => $de->id, 'enviado_em' => now(),
        ]);
        $linha = DocumentoDestinatario::create([
            'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $para->id, 'situacao' => $situacao,
            'visualizado_em' => $situacao === 'enviado' ? null : now(),
        ]);

        return [$doc, $linha, $original];
    }

    private function envio(string $conteudo, string $nome = 'assinado.pdf'): array
    {
        return ['arquivo' => UploadedFile::fake()->createWithContent($nome, $conteudo)];
    }

    private function eventos(DocumentoDestinatario $linha, string $evento)
    {
        return DocumentoEvento::where('destinatario_id', $linha->id)->where('evento', $evento)->get();
    }

    public function test_original_alterado_no_disco_409_e_log(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => '123.456.789-01']);
        [$doc, $linha, $original] = $this->documento($col);
        Sanctum::actingAs($col);
        $assinado = PdfAssinadoFalso::assinar($original, self::$cert);
        Storage::disk('documentos')->put($doc->arquivo_original_path, $original.'% trocado');
        Log::spy();

        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio($assinado), ['Accept' => 'application/json'])
            ->assertStatus(409)->assertJsonPath('message', 'O arquivo original foi alterado; avise a contabilidade.');

        $this->assertSame('visualizado', $linha->fresh()->situacao);
        Log::shouldHaveReceived('error')->withArgs(fn ($m, $ctx = []) => str_contains($m, 'original') && ($ctx['documento'] ?? null) === $doc->id)->once();
    }

    public function test_govbr_valido_assina(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => '123.456.789-01']);
        [$doc, $linha, $original] = $this->documento($col);
        Sanctum::actingAs($col);
        $assinado = PdfAssinadoFalso::assinar($original, self::$cert);

        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio($assinado), ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('situacao', 'assinado')
            ->assertJsonPath('metodo', 'govbr');

        $linha->refresh();
        $this->assertSame('assinado', $linha->situacao);
        $this->assertSame('govbr', $linha->metodo);
        $this->assertSame(hash('sha256', $assinado), $linha->hash_assinado);
        $this->assertSame(self::CPF, preg_replace('/\D/', '', (string) $linha->govbr_cpf));
        $this->assertSame('FULANO DE TAL', $linha->govbr_nome);
        $this->assertNotNull($linha->govbr_assinado_em);
        $this->assertMatchesRegularExpression('#/assinado-govbr-[0-9a-f-]{36}\.pdf$#', $linha->arquivo_assinado_path);
        $this->assertStringContainsString($doc->id, $linha->arquivo_assinado_path);
        $this->assertStringContainsString($linha->id, $linha->arquivo_assinado_path);
        $this->assertSame($assinado, Storage::disk('documentos')->get($linha->arquivo_assinado_path));
        $this->assertCount(1, $this->eventos($linha, 'assinado_govbr'));
        $this->assertCount(1, $this->eventos($linha, 'assinado'));
    }

    public function test_govbr_mesmo_hash_original_continua(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        [$doc, , $original] = $this->documento($col);
        Sanctum::actingAs($col);

        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio(PdfAssinadoFalso::assinar($original, self::$cert)), ['Accept' => 'application/json'])
            ->assertOk();

        $doc->refresh();
        $this->assertSame(hash('sha256', $original), $doc->hash_original);
        $this->assertSame($original, Storage::disk('documentos')->get($doc->arquivo_original_path));
    }

    public function test_govbr_cpf_errado_422_e_evento_rejeitado(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => '98765432100']);
        [$doc, $linha, $original] = $this->documento($col);
        Sanctum::actingAs($col);

        $r = $this->post("/api/documentos/{$doc->id}/govbr", $this->envio(PdfAssinadoFalso::assinar($original, self::$cert)), ['Accept' => 'application/json'])
            ->assertStatus(422);
        $this->assertNotEmpty($r->json('message'));

        $linha->refresh();
        $this->assertSame('visualizado', $linha->situacao);
        $this->assertNull($linha->arquivo_assinado_path);
        $ev = $this->eventos($linha, 'govbr_rejeitado');
        $this->assertCount(1, $ev);
        $this->assertSame($r->json('message'), $ev->first()->detalhes['motivo']);
        $this->assertCount(0, $this->eventos($linha, 'assinado_govbr'));
    }

    public function test_govbr_arquivo_que_nao_e_pdf_422(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);

        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio('isto não é um pdf'), ['Accept' => 'application/json'])
            ->assertStatus(422);
    }

    public function test_govbr_em_documento_ciencia_422(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        [$doc, $linha, $original] = $this->documento($col, 'ciencia');
        Sanctum::actingAs($col);

        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio(PdfAssinadoFalso::assinar($original, self::$cert)), ['Accept' => 'application/json'])
            ->assertStatus(422);
        $this->assertSame('visualizado', $linha->refresh()->situacao);
    }

    public function test_govbr_antes_de_visualizar_409(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        [$doc, $linha, $original] = $this->documento($col, 'contrato', 'enviado');
        Sanctum::actingAs($col);

        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio(PdfAssinadoFalso::assinar($original, self::$cert)), ['Accept' => 'application/json'])
            ->assertStatus(409);
        $this->assertSame('enviado', $linha->refresh()->situacao);
    }

    public function test_govbr_de_outra_pessoa_404(): void
    {
        $dono = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        $outra = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        [$doc, , $original] = $this->documento($dono);
        Sanctum::actingAs($outra);

        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio(PdfAssinadoFalso::assinar($original, self::$cert)), ['Accept' => 'application/json'])
            ->assertStatus(404);
    }

    public function test_govbr_limite_de_10_por_hora(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);

        for ($i = 0; $i < 10; $i++) {
            $this->post("/api/documentos/{$doc->id}/govbr", $this->envio('não é pdf'), ['Accept' => 'application/json'])->assertStatus(422);
        }
        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio('não é pdf'), ['Accept' => 'application/json'])->assertStatus(429);
    }

    public function test_tentativa_que_perde_nao_sobrescreve_o_assinado(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        [$doc, $linha, $original] = $this->documento($col);
        Sanctum::actingAs($col);

        /* a "vencedora" já gravou o seu arquivo e concluiu */
        $vencedora = PdfAssinadoFalso::assinar($original, self::$cert);
        $pasta = 'assinados/'.$doc->id.'/'.$linha->id;
        $pathVencedora = $pasta.'/assinado-govbr-vencedora.pdf';
        Storage::disk('documentos')->put($pathVencedora, $vencedora);
        $hashVencedora = hash('sha256', $vencedora);

        /* corrida: a vencedora conclui DEPOIS da pré-checagem e ANTES do concluir desta tentativa */
        $verificador = new class($linha->id, $pathVencedora, $hashVencedora) extends VerificadorGovbr
        {
            public function __construct(private string $linhaId, private string $path, private string $hash)
            {
                parent::__construct(null);
            }

            public function verificar(string $assinado, string $original, string $cpfEsperado): ResultadoGovbr
            {
                DocumentoDestinatario::where('id', $this->linhaId)->update([
                    'situacao' => 'assinado', 'metodo' => 'govbr',
                    'arquivo_assinado_path' => $this->path, 'hash_assinado' => $this->hash,
                ]);

                return ResultadoGovbr::aprovado('12345678901', 'FULANO DE TAL', CarbonImmutable::now());
            }
        };
        app()->instance(VerificadorGovbr::class, $verificador);

        $perdedora = PdfAssinadoFalso::assinar($original, self::$cert, "D:20261110150000-03'00'");
        $this->assertNotSame($vencedora, $perdedora);
        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio($perdedora), ['Accept' => 'application/json'])
            ->assertStatus(409);

        $linha->refresh();
        $this->assertSame($pathVencedora, $linha->arquivo_assinado_path);
        $this->assertSame($hashVencedora, $linha->hash_assinado);
        $this->assertSame($vencedora, Storage::disk('documentos')->get($pathVencedora));
        $this->assertSame([$pathVencedora], Storage::disk('documentos')->files($pasta)); // o da perdedora foi apagado
        $this->assertCount(0, $this->eventos($linha, 'assinado_govbr'));
    }

    public function test_falha_no_comprovante_nao_derruba_a_assinatura(): void
    {
        $col = $this->pessoa('colaborador', ['cpf' => self::CPF]);
        [$doc, $linha, $original] = $this->documento($col);
        Sanctum::actingAs($col);
        $this->mock(PdfAssinado::class, fn ($m) => $m->shouldReceive('comprovante')->once()->andThrow(new \RuntimeException('falhou')));

        $this->post("/api/documentos/{$doc->id}/govbr", $this->envio(PdfAssinadoFalso::assinar($original, self::$cert)), ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('situacao', 'assinado');
        $this->assertSame('assinado', $linha->refresh()->situacao);
    }
}
