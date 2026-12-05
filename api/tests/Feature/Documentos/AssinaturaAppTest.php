<?php

namespace Tests\Feature\Documentos;

use App\Documentos\AssinaturaApp;
use App\Documentos\Models\AssinaturaCodigo;
use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Models\DocumentoEvento;
use App\Documentos\VerificadorGovbr;
use App\Models\Colaborador;
use Dompdf\Dompdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Resend\Laravel\Facades\Resend;
use setasign\Fpdi\Fpdi;
use setasign\Fpdi\PdfParser\CrossReference\CrossReferenceException;
use setasign\Fpdi\PdfParser\StreamReader;
use Tests\Support\PdfAssinadoFalso;
use Tests\TestCase;

/** Módulo Documentos e Avisos, Tarefa 6: assinatura pelo app (código, desenho, selfie), carimbo e comprovante. */
class AssinaturaAppTest extends TestCase
{
    use LigaModulo;
    use RefreshDatabase;

    private const CPF = '12345678909';

    private object $resendFalso;

    protected function setUp(): void
    {
        parent::setUp();
        $this->ligarModulo();

        config(['resend.api_key' => 're_teste']);
        $falso = new class
        {
            public array $enviados = [];

            public function emails(): object
            {
                return new class($this)
                {
                    public function __construct(private object $dono) {}

                    public function send(array $p): array
                    {
                        $this->dono->enviados[] = $p;

                        return ['id' => 'abc'];
                    }
                };
            }
        };
        Resend::swap($falso);
        $this->resendFalso = $falso;
    }

    protected function tearDown(): void
    {
        $this->desligarModulo();
        parent::tearDown();
    }

    /* ---------- apoio ---------- */

    private function colaborador(): Colaborador
    {
        return $this->pessoa('colaborador', ['nome' => 'José da Silva Araújo', 'cpf' => self::CPF, 'email' => 'jose@teste.local']);
    }

    /** @return array{0: Documento, 1: DocumentoDestinatario, 2: string} */
    private function documento(Colaborador $para, ?string $original = null, string $tipo = 'contrato'): array
    {
        $original ??= self::pdfDuasPaginas();
        $de = $this->pessoa('contabilidade');
        $path = 'originais/'.Str::uuid().'/original.pdf';
        Storage::disk('documentos')->put($path, $original);
        $doc = Documento::create([
            'id' => (string) Str::uuid(), 'tipo' => $tipo, 'titulo' => 'Contrato de experiência',
            'arquivo_original_path' => $path, 'hash_original' => hash('sha256', $original),
            'enviado_por' => $de->id, 'enviado_em' => now(),
        ]);
        $linha = DocumentoDestinatario::create([
            'id' => (string) Str::uuid(), 'documento_id' => $doc->id, 'colaborador_id' => $para->id,
            'situacao' => 'visualizado', 'visualizado_em' => now(),
        ]);

        return [$doc, $linha, $original];
    }

    private static function pdfDuasPaginas(): string
    {
        $d = new Dompdf;
        $d->loadHtml('<html><body><p>Página 1 do contrato</p><div style="page-break-after: always"></div><p>Página 2 do contrato</p></body></html>');
        $d->setPaper('A4');
        $d->render();

        return $d->output();
    }

    /** PDF 1.5 mínimo com a tabela de referências num stream /Type /XRef (o FPDI gratuito não lê). */
    private static function pdfXrefStream(): string
    {
        $objs = [
            1 => '<< /Type /Catalog /Pages 2 0 R >>',
            2 => '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            3 => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>',
        ];
        $pdf = "%PDF-1.5\n%\xE2\xE3\xCF\xD3\n";
        $offs = [];
        foreach ($objs as $n => $o) {
            $offs[$n] = strlen($pdf);
            $pdf .= "{$n} 0 obj\n{$o}\nendobj\n";
        }
        $offs[4] = strlen($pdf);
        /* /W [1 4 2]: tipo, deslocamento, geração */
        $linhas = pack('CNn', 0, 0, 65535);
        foreach ([1, 2, 3, 4] as $n) {
            $linhas .= pack('CNn', 1, $offs[$n], 0);
        }
        $pdf .= "4 0 obj\n<< /Type /XRef /Size 5 /W [1 4 2] /Root 1 0 R /Length ".strlen($linhas)." >>\nstream\n"
            .$linhas."\nendstream\nendobj\nstartxref\n{$offs[4]}\n%%EOF\n";

        return $pdf;
    }

    private static function desenho(bool $comTraco = true): string
    {
        $img = imagecreatetruecolor(400, 150);
        imagefill($img, 0, 0, imagecolorallocate($img, 255, 255, 255));
        if ($comTraco) {
            imagesetthickness($img, 4);
            $preto = imagecolorallocate($img, 0, 0, 0);
            imageline($img, 20, 120, 380, 30, $preto);
            imageline($img, 20, 30, 200, 120, $preto);
        }
        ob_start();
        imagepng($img);

        return (string) ob_get_clean();
    }

    private static function selfie(int $w = 120, int $h = 160): string
    {
        $img = imagecreatetruecolor($w, $h);
        imagefill($img, 0, 0, imagecolorallocate($img, 200, 160, 120));
        ob_start();
        imagejpeg($img, null, 85);

        return (string) ob_get_clean();
    }

    /** JPEG pequeno com o cabeçalho (SOF0) dizendo outra dimensão: o servidor recusa sem decodificar. */
    private static function selfieComCabecalho(int $w, int $h): string
    {
        $jpg = self::selfie(16, 16);
        $sof = strpos($jpg, "\xFF\xC0");
        $jpg = substr_replace($jpg, pack('n', $h), $sof + 5, 2);

        return substr_replace($jpg, pack('n', $w), $sof + 7, 2);
    }

    /** APP1 Exif com uma IFD de 1 entrada: tag 0x0112 (Orientation), tipo SHORT, valor $o (big-endian). */
    private static function comOrientation(string $jpg, int $o): string
    {
        $tiff = "MM\x00\x2A".pack('N', 8)
            .pack('n', 1).pack('nnN', 0x0112, 3, 1).pack('nn', $o, 0)
            .pack('N', 0);
        $app1 = "Exif\x00\x00".$tiff;

        return "\xFF\xD8\xFF\xE1".pack('n', strlen($app1) + 2).$app1.substr($jpg, 2);
    }

    /** Insere um segmento APP1 Exif (com marca de GPS) logo depois do SOI. */
    private static function comExif(string $jpg): string
    {
        $tiff = "MM\x00\x2A\x00\x00\x00\x08\x00\x00".'GPS-SEGREDO-DE-TESTE';
        $app1 = "Exif\x00\x00".$tiff;

        return "\xFF\xD8\xFF\xE1".pack('n', strlen($app1) + 2).$app1.substr($jpg, 2);
    }

    private function envio(string $codigo, array $troca = []): array
    {
        return array_merge([
            'codigo' => $codigo,
            'nome' => '  jose   DA silva araujo ',
            'cpf' => '123.456.789-09',
            'aceite_versao' => config('documentos.aceite_app.versao'),
            'desenho' => UploadedFile::fake()->createWithContent('desenho.png', self::desenho()),
            'selfie' => UploadedFile::fake()->createWithContent('selfie.jpg', self::selfie()),
        ], $troca);
    }

    private function pedirCodigo(Documento $doc): string
    {
        $antes = count($this->resendFalso->enviados);
        $this->postJson("/api/documentos/{$doc->id}/codigo")->assertNoContent();
        $this->assertCount($antes + 1, $this->resendFalso->enviados);
        $this->assertMatchesRegularExpression('/\b(\d{6})\b/', end($this->resendFalso->enviados)['text']);
        preg_match('/\b(\d{6})\b/', end($this->resendFalso->enviados)['text'], $m);

        return $m[1];
    }

    private function assinar(Documento $doc, array $dados)
    {
        return $this->post("/api/documentos/{$doc->id}/assinar-app", $dados, ['Accept' => 'application/json']);
    }

    private function eventos(DocumentoDestinatario $linha, string $evento)
    {
        return DocumentoEvento::where('destinatario_id', $linha->id)->where('evento', $evento)->get();
    }

    private static function paginas(string $pdf): int
    {
        return (new Fpdi)->setSourceFile(StreamReader::createByString($pdf));
    }

    /* ---------- código ---------- */

    public function test_codigo_vai_por_email_e_fica_so_o_hash(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);

        $codigo = $this->pedirCodigo($doc);
        $email = end($this->resendFalso->enviados);
        $this->assertSame(['jose@teste.local'], $email['to']);

        $c = AssinaturaCodigo::where('destinatario_id', $linha->id)->sole();
        $this->assertNotSame($codigo, $c->codigo_hash);
        $this->assertTrue(Hash::check($codigo, $c->codigo_hash));
        $this->assertSame(0, $c->tentativas);
        $this->assertNull($c->usado_em);
        $this->assertStringNotContainsString($codigo, json_encode(AssinaturaCodigo::all()->toArray()));
        $this->assertCount(1, $this->eventos($linha, 'codigo_enviado'));
        $this->assertStringNotContainsString($codigo, json_encode(DocumentoEvento::all()->toArray()));

        /* pedir de novo invalida o anterior */
        $novo = $this->pedirCodigo($doc);
        $this->assertCount(2, AssinaturaCodigo::where('destinatario_id', $linha->id)->get());
        if ($novo !== $codigo) {
            $this->assertFalse(app(AssinaturaApp::class)->conferirCodigo($linha, $codigo));
        }
        $this->assertTrue(app(AssinaturaApp::class)->conferirCodigo($linha, $novo));
    }

    public function test_em_local_sem_chave_do_resend_o_codigo_vai_para_o_log(): void
    {
        config(['resend.api_key' => null]);
        $this->app['env'] = 'local';
        Log::shouldReceive('info')->once()->with(\Mockery::pattern('/: \d{6}$/')); // o código no fim, não um pedaço do UUID
        Log::shouldReceive('warning', 'error')->zeroOrMoreTimes();
        $col = $this->colaborador();
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/codigo")->assertNoContent();
    }

    public function test_em_producao_o_codigo_nunca_vai_para_o_log(): void
    {
        config(['resend.api_key' => null]);
        $this->app['env'] = 'production';
        Log::shouldReceive('info')->never();
        /* \b: seis dígitos soltos (o código); sem ele, 6 dígitos seguidos dentro do UUID do destinatário reprovavam ~27% das vezes */
        Log::shouldReceive('warning')->once()->withArgs(fn ($m, $ctx = []) => ! preg_match('/\b\d{6}\b/', $m.json_encode($ctx)));
        $col = $this->colaborador();
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);

        /* 04/12/2026 (defeito 9): sem e-mail não há código — erro claro, não "enviado" */
        $this->postJson("/api/documentos/{$doc->id}/codigo")->assertStatus(503)
            ->assertJsonPath('message', 'Não conseguimos enviar o código por e-mail agora. Tente de novo em alguns minutos.');
    }

    /** 04/12/2026 — verificação de 30/11, defeito 9: o Resend falhou → 503 e o código criado não fica valendo. */
    public function test_email_do_codigo_que_falha_avisa_e_o_codigo_nao_vale(): void
    {
        Resend::swap(new class
        {
            public function emails(): object
            {
                return new class
                {
                    public function send(array $p): array
                    {
                        throw new \RuntimeException('Resend fora do ar');
                    }
                };
            }
        });
        $col = $this->colaborador();
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/codigo")->assertStatus(503)->assertJsonValidationErrors('email');
        $this->assertSame(0, \App\Documentos\Models\AssinaturaCodigo::where('expira_em', '>', now('America/Sao_Paulo')->format('Y-m-d H:i:s'))->count(),
            'nenhum código válido sobrou: ninguém o recebeu');
    }

    public function test_quarto_pedido_de_codigo_em_10min_429(): void
    {
        $col = $this->colaborador();
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);

        for ($i = 0; $i < 3; $i++) {
            $this->postJson("/api/documentos/{$doc->id}/codigo")->assertNoContent();
        }
        $this->postJson("/api/documentos/{$doc->id}/codigo")->assertStatus(429);
        $this->assertCount(3, $this->resendFalso->enviados);
    }

    public function test_codigo_vencido_422(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);

        $this->travel(11)->minutes();
        $this->assinar($doc, $this->envio($codigo))->assertStatus(422)->assertJsonValidationErrors('codigo');
        $this->assertSame('visualizado', $linha->refresh()->situacao);
    }

    public function test_codigo_errado_5_vezes_bloqueia(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);
        $errado = str_pad((string) (((int) $codigo + 1) % 1000000), 6, '0', STR_PAD_LEFT);

        for ($i = 0; $i < 5; $i++) {
            $this->assinar($doc, $this->envio($errado))->assertStatus(422)->assertJsonValidationErrors('codigo');
        }
        $this->assinar($doc, $this->envio($codigo))->assertStatus(422)->assertJsonValidationErrors('codigo');
        $this->assertSame('visualizado', $linha->refresh()->situacao);
        $this->assertGreaterThanOrEqual(6, AssinaturaCodigo::where('destinatario_id', $linha->id)->sole()->tentativas);
    }

    public function test_codigo_usado_nao_vale_de_novo(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);

        $this->assertTrue(app(AssinaturaApp::class)->conferirCodigo($linha, $codigo));
        $this->assertNotNull(AssinaturaCodigo::where('destinatario_id', $linha->id)->sole()->usado_em);
        $this->assinar($doc, $this->envio($codigo))->assertStatus(422)->assertJsonValidationErrors('codigo');
        $this->assertSame('visualizado', $linha->refresh()->situacao);
    }

    /* ---------- conferências do envio ---------- */

    public function test_nome_ou_cpf_diferente_do_cadastro_422(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);

        $this->assinar($doc, $this->envio($codigo, ['nome' => 'José da Silva']))->assertStatus(422)->assertJsonValidationErrors('nome');
        $this->assinar($doc, $this->envio($codigo, ['cpf' => '123.456.789-00']))->assertStatus(422)->assertJsonValidationErrors('cpf');
        $this->assertSame('visualizado', $linha->refresh()->situacao);
        /* recusa antes de gastar o código */
        $this->assertSame(0, AssinaturaCodigo::where('destinatario_id', $linha->id)->sole()->tentativas);
    }

    public function test_cpf_em_branco_ou_so_digitos(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);

        /* a pessoa digita o CPF: em branco não vale */
        $this->assinar($doc, $this->envio($codigo, ['cpf' => '']))->assertStatus(422)->assertJsonValidationErrors('cpf');
        /* sem máscara, só os dígitos, confere do mesmo jeito */
        $this->assinar($doc, $this->envio($codigo, ['cpf' => '12345678909']))->assertOk();
        $this->assertSame('assinado', $linha->refresh()->situacao);
    }

    /* ---------- texto de aceite ---------- */

    public function test_show_traz_texto_e_versao_do_aceite(): void
    {
        $col = $this->colaborador();
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);

        $r = $this->getJson("/api/documentos/{$doc->id}")->assertOk();
        $this->assertSame('2026-11-v1', $r->json('documento.aceite_app.versao'));
        $this->assertStringContainsString('assinatura desenhada', $r->json('documento.aceite_app.texto'));
        $this->assertSame(config('documentos.aceite_app.versao'), $r->json('documento.aceite_app.versao'));
    }

    public function test_sem_aceite_ou_versao_antiga_422_sem_gastar_o_codigo(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);

        $sem = $this->envio($codigo);
        unset($sem['aceite_versao']);
        $this->assinar($doc, $sem)->assertStatus(422)->assertJsonValidationErrors('aceite_versao')
            ->assertJsonPath('errors.aceite_versao.0', 'Marque "Li e concordo" para assinar.');
        $this->assinar($doc, $this->envio($codigo, ['aceite_versao' => '2020-01-v0']))->assertStatus(422)->assertJsonValidationErrors('aceite_versao');

        $this->assertSame('visualizado', $linha->refresh()->situacao);
        $this->assertSame(0, AssinaturaCodigo::where('destinatario_id', $linha->id)->sole()->tentativas);
    }

    public function test_aceite_vai_no_evento_e_no_comprovante(): void
    {
        $vistos = [];
        \Illuminate\Support\Facades\View::composer('documentos.comprovante', function ($v) use (&$vistos) {
            $vistos[] = $v->getData();
        });
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);

        $this->assinar($doc, $this->envio($codigo))->assertOk();

        $texto = config('documentos.aceite_app.texto');
        $det = $this->eventos($linha, 'assinado_app')->sole()->detalhes;
        $this->assertSame('2026-11-v1', $det['aceite_versao']);
        $this->assertSame(hash('sha256', $texto), $det['aceite_sha256']);

        /* o comprovante (agora só o separado: o carimbo incremental não junta cópia) traz versão, hash e texto */
        $this->assertCount(1, $vistos);
        foreach ($vistos as $dados) {
            $this->assertSame('2026-11-v1', $dados['aceite']['versao']);
            $this->assertSame(hash('sha256', $texto), $dados['aceite']['sha256']);
            $this->assertSame($texto, $dados['aceite']['texto']);
        }
    }

    public function test_original_alterado_no_disco_409_e_log(): void
    {
        $col = $this->colaborador();
        [$doc, $linha, $original] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);
        Storage::disk('documentos')->put($doc->arquivo_original_path, $original.'% trocado');
        Log::spy();

        $this->assinar($doc, $this->envio($codigo))
            ->assertStatus(409)->assertJsonPath('message', 'O arquivo original foi alterado; avise a contabilidade.');

        $this->assertSame('visualizado', $linha->refresh()->situacao);
        Log::shouldHaveReceived('error')->withArgs(fn ($m, $ctx = []) => str_contains($m, 'original') && ($ctx['documento'] ?? null) === $doc->id)->once();
        /* o código não é gasto: a pessoa assina depois que a contabilidade corrigir */
        $this->assertSame(0, AssinaturaCodigo::where('destinatario_id', $linha->id)->sole()->tentativas);
    }

    public function test_sem_desenho_422(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $dados = $this->envio($this->pedirCodigo($doc));
        unset($dados['desenho']);

        $this->assinar($doc, $dados)->assertStatus(422)->assertJsonValidationErrors('desenho');
        $this->assertSame('visualizado', $linha->refresh()->situacao);
    }

    public function test_desenho_em_branco_422(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);

        $this->assinar($doc, $this->envio($codigo, ['desenho' => UploadedFile::fake()->createWithContent('d.png', self::desenho(false))]))
            ->assertStatus(422)->assertJsonValidationErrors('desenho');
        $this->assinar($doc, $this->envio($codigo, ['desenho' => UploadedFile::fake()->createWithContent('d.png', "\x89PNG\r\n\x1a\nlixo")]))
            ->assertStatus(422)->assertJsonValidationErrors('desenho');
        $this->assertSame('visualizado', $linha->refresh()->situacao);

        $app = app(AssinaturaApp::class);
        $this->assertFalse($app->desenhoValido(self::desenho(false)));
        $this->assertFalse($app->desenhoValido('não é png'));
        $this->assertTrue($app->desenhoValido(self::desenho()));
    }

    public function test_sem_selfie_422(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $dados = $this->envio($this->pedirCodigo($doc));
        unset($dados['selfie']);

        $this->assinar($doc, $dados)->assertStatus(422)->assertJsonValidationErrors('selfie');
        $this->assinar($doc, array_merge($dados, ['selfie' => UploadedFile::fake()->createWithContent('s.jpg', 'não é foto')]))
            ->assertStatus(422)->assertJsonValidationErrors('selfie');
        $this->assertSame('visualizado', $linha->refresh()->situacao);
    }

    public function test_selfie_gigante_422_sem_gastar_o_codigo(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);
        $gigante = self::selfieComCabecalho(5000, 5000);
        $this->assertSame([5000, 5000], array_slice(getimagesizefromstring($gigante), 0, 2));

        $this->assinar($doc, $this->envio($codigo, ['selfie' => UploadedFile::fake()->createWithContent('s.jpg', $gigante)]))
            ->assertStatus(422)->assertJsonValidationErrors('selfie');
        /* 4096 de lado cabe, mas 4096 × 4000 passa de 12 Mpx; 4000 × 3200 (12,8 Mpx) também passa */
        foreach ([[4096, 4000], [4000, 3200]] as [$w, $h]) {
            $falsa = self::selfieComCabecalho($w, $h);
            $this->assertSame([$w, $h], array_slice(getimagesizefromstring($falsa), 0, 2));
            $this->assinar($doc, $this->envio($codigo, ['selfie' => UploadedFile::fake()->createWithContent('s.jpg', $falsa)]))
                ->assertStatus(422)->assertJsonValidationErrors('selfie');
        }
        $this->assertTrue(AssinaturaApp::selfieCabe(4000, 3000));   // 12 Mpx exatos cabem
        $this->assertFalse(AssinaturaApp::selfieCabe(4000, 3001));
        $this->assertFalse(AssinaturaApp::selfieCabe(4097, 100));

        $this->assertSame(0, AssinaturaCodigo::where('destinatario_id', $linha->id)->sole()->tentativas);
        $this->assertSame('visualizado', $linha->refresh()->situacao);
        $this->assertSame([], Storage::disk('documentos')->allFiles('assinados'));
    }

    public function test_selfie_grande_e_reduzida_e_sem_exif(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        /* a foto de 3000×2000 ocupa ~24 MB no GD e o processo do PHPUnit já carrega os testes anteriores */
        $limiteAntes = ini_get('memory_limit');
        ini_set('memory_limit', '512M');
        try {
            $foto = self::comExif(self::selfie(3000, 2000));
            $this->assertStringContainsString('Exif', $foto);
            $this->assertSame([3000, 2000], array_slice(getimagesizefromstring($foto), 0, 2));

            $this->assinar($doc, $this->envio($this->pedirCodigo($doc), ['selfie' => UploadedFile::fake()->createWithContent('s.jpg', $foto)]))
                ->assertOk();

            $gravada = Storage::disk('documentos')->get($linha->refresh()->selfie_path);
            $info = getimagesizefromstring($gravada);
            $this->assertSame(IMAGETYPE_JPEG, $info[2]);
            $this->assertLessThanOrEqual(1280, max($info[0], $info[1]));
            $this->assertSame([1280, 853], [$info[0], $info[1]]);
            $this->assertStringNotContainsString('Exif', $gravada);
            $this->assertStringNotContainsString('GPS-SEGREDO-DE-TESTE', $gravada);
            $this->assertStringEndsWith('.jpg', $linha->selfie_path);
        } finally {
            ini_set('memory_limit', $limiteAntes);
        }
    }

    public function test_selfie_em_pe_com_orientation_6_fica_em_pe(): void
    {
        if (! function_exists('exif_read_data')) {
            $this->markTestSkipped('Extensão exif ausente neste PHP: sem exif_read_data o app não lê a Orientation, então não há o que conferir aqui (rode com -d extension=exif).');
        }
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);

        /* gravada deitada (40 × 20): metade esquerda vermelha, direita azul; Orientation 6 = girar 90° no sentido horário */
        $img = imagecreatetruecolor(40, 20);
        imagefilledrectangle($img, 0, 0, 19, 19, imagecolorallocate($img, 255, 0, 0));
        imagefilledrectangle($img, 20, 0, 39, 19, imagecolorallocate($img, 0, 0, 255));
        ob_start();
        imagejpeg($img, null, 95);
        $foto = self::comOrientation((string) ob_get_clean(), 6);
        $this->assertSame(6, exif_read_data('data://image/jpeg;base64,'.base64_encode($foto))['Orientation'] ?? null);

        $this->assinar($doc, $this->envio($this->pedirCodigo($doc), ['selfie' => UploadedFile::fake()->createWithContent('s.jpg', $foto)]))
            ->assertOk();

        $gravada = Storage::disk('documentos')->get($linha->refresh()->selfie_path);
        $this->assertSame([20, 40], array_slice(getimagesizefromstring($gravada), 0, 2)); // largura e altura trocadas
        $g = imagecreatefromstring($gravada);
        $cima = imagecolorsforindex($g, imagecolorat($g, 10, 5));
        $baixo = imagecolorsforindex($g, imagecolorat($g, 10, 34));
        $this->assertGreaterThan($cima['blue'], $cima['red']);     // a esquerda (vermelha) subiu para o topo
        $this->assertGreaterThan($baixo['red'], $baixo['blue']);
        $this->assertStringNotContainsString('Exif', $gravada);
    }

    public function test_cadastro_sem_cpf_recebe_mensagem_propria(): void
    {
        $col = $this->pessoa('colaborador', ['nome' => 'Sem Cpf', 'cpf' => '', 'email' => 'semcpf@teste.local']);
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);

        $this->postJson("/api/documentos/{$doc->id}/codigo")
            ->assertStatus(422)->assertJsonPath('message', VerificadorGovbr::SEM_CPF)->assertJsonValidationErrors('cpf');
        $this->assertCount(0, $this->resendFalso->enviados);
        $this->assinar($doc, $this->envio('123456', ['nome' => 'Sem Cpf']))
            ->assertStatus(422)->assertJsonPath('message', VerificadorGovbr::SEM_CPF);
        $this->assertSame('visualizado', $linha->refresh()->situacao);
    }

    public function test_assinar_app_limite_de_10_por_minuto(): void
    {
        $col = $this->colaborador();
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);

        for ($i = 0; $i < 10; $i++) {
            $this->assinar($doc, [])->assertStatus(422);
        }
        $this->assinar($doc, [])->assertStatus(429);
    }

    public function test_falha_no_email_nao_loga_o_endereco_nem_o_codigo(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        Resend::swap(new class
        {
            public function emails(): object
            {
                return new class
                {
                    public function send(array $p): array
                    {
                        throw new \RuntimeException('Resend fora do ar para jose@teste.local: '.$p['text']);
                    }
                };
            }
        });
        Log::spy();

        /* 04/12/2026 (defeito 9): a falha agora é dita ao app (503), e o log continua sem endereço nem código */
        $this->postJson("/api/documentos/{$doc->id}/codigo")->assertStatus(503);

        Log::shouldHaveReceived('warning')->withArgs(function ($msg, $ctx = []) use ($linha) {
            $tudo = json_encode([$msg, $ctx]);

            return ($ctx['destinatario'] ?? null) === $linha->id
                && ! str_contains($tudo, 'jose@teste.local') && ! preg_match('/\b\d{6}\b/', $tudo);
        })->once();
    }

    /* ---------- assinatura, carimbo e comprovante ---------- */

    public function test_assina_e_carimba_ultima_pagina(): void
    {
        $col = $this->colaborador();
        [$doc, $linha, $original] = $this->documento($col);
        Sanctum::actingAs($col);
        $this->getJson("/api/documentos/{$doc->id}/comprovante")->assertNotFound(); // ainda não há
        $codigo = $this->pedirCodigo($doc);

        $this->post("/api/documentos/{$doc->id}/assinar-app", $this->envio($codigo, ['lat' => '-23.55052', 'lng' => '-46.63331']),
            ['Accept' => 'application/json', 'User-Agent' => 'Celular de teste (Android 14)'])
            ->assertOk()
            ->assertExactJson(['situacao' => 'assinado', 'metodo' => 'app', 'carimbado' => true]);

        $linha->refresh();
        $this->assertSame('assinado', $linha->situacao);
        $this->assertSame('app', $linha->metodo);
        $this->assertTrue($linha->carimbado);
        $pasta = 'assinados/'.$doc->id.'/'.$linha->id.'/';
        $this->assertMatchesRegularExpression('#^'.preg_quote($pasta, '#').'assinado-app-[0-9a-f-]{36}\.pdf$#', $linha->arquivo_assinado_path);
        $this->assertMatchesRegularExpression('#^'.preg_quote($pasta, '#').'desenho-[0-9a-f-]{36}\.png$#', $linha->assinatura_desenho_path);
        $this->assertMatchesRegularExpression('#^'.preg_quote($pasta, '#').'selfie-[0-9a-f-]{36}\.jpg$#', $linha->selfie_path);
        $this->assertSame(self::desenho(), Storage::disk('documentos')->get($linha->assinatura_desenho_path));

        $final = Storage::disk('documentos')->get($linha->arquivo_assinado_path);
        $this->assertSame(hash('sha256', $final), $linha->hash_assinado);
        /* 13/11/2026: carimbo incremental = original intacto + acréscimo; o comprovante vai em arquivo separado (não é mais juntado) */
        $this->assertStringStartsWith($original, $final);
        $this->assertSame(self::paginas($original), self::paginas($final));
        $this->assertSame(2, self::paginas($original));

        $this->assertNotNull($linha->comprovante_path);
        $comprovante = Storage::disk('documentos')->get($linha->comprovante_path);
        $this->assertStringStartsWith('%PDF-', $comprovante);
        $this->assertSame(1, self::paginas($comprovante));

        $this->assertCount(1, $this->eventos($linha, 'assinado'));
        $ev = $this->eventos($linha, 'assinado_app');
        $this->assertCount(1, $ev);
        $this->assertTrue($ev->first()->detalhes['carimbado']);
        $this->assertSame($linha->hash_assinado, $ev->first()->detalhes['hash']);
        /* rastro de auditoria do evento: ip, aparelho e local enviados pelo app */
        $this->assertSame('127.0.0.1', $ev->first()->ip);
        $this->assertSame('Celular de teste (Android 14)', $ev->first()->user_agent);
        $this->assertEqualsWithDelta(-23.55052, (float) $ev->first()->latitude, 0.000001);
        $this->assertEqualsWithDelta(-46.63331, (float) $ev->first()->longitude, 0.000001);

        $this->getJson("/api/documentos/{$doc->id}/comprovante")->assertOk()->assertJsonStructure(['url']);
        $this->getJson("/api/documentos/{$doc->id}/arquivo?qual=assinado")->assertOk()->assertJsonStructure(['url']);

        /* depois de concluído, outra assinatura dá conflito */
        $this->assinar($doc, $this->envio($codigo))->assertStatus(409);
    }

    public function test_original_fica_com_mesmo_hash(): void
    {
        $col = $this->colaborador();
        [$doc, , $original] = $this->documento($col);
        Sanctum::actingAs($col);

        $this->assinar($doc, $this->envio($this->pedirCodigo($doc)))->assertOk();

        $doc->refresh();
        $this->assertSame(hash('sha256', $original), $doc->hash_original);
        $this->assertSame($original, Storage::disk('documentos')->get($doc->arquivo_original_path));
    }

    public function test_pdf_que_fpdi_nao_le_vira_folha_anexa(): void
    {
        $xref = self::pdfXrefStream();
        try {
            self::paginas($xref);
            $this->fail('O FPDI gratuito deveria recusar a tabela de referências comprimida.');
        } catch (CrossReferenceException $e) {
            $this->assertTrue(true);
        }

        $col = $this->colaborador();
        /* 13/11/2026: o carimbador incremental já lê este PDF; sem ele (falso que devolve null) o FPDI recusa e cai na folha anexa */
        $this->app->instance(\App\Documentos\Pdf\CarimboIncremental::class, new class
        {
            public function carimbar(string $o, string $d, array $dados, ?array $l): ?string
            {
                return null;
            }
        });
        [$doc, $linha] = $this->documento($col, $xref);
        Sanctum::actingAs($col);

        $this->assinar($doc, $this->envio($this->pedirCodigo($doc)))
            ->assertOk()
            ->assertExactJson(['situacao' => 'assinado', 'metodo' => 'app', 'carimbado' => false]);

        $linha->refresh();
        $this->assertSame('assinado', $linha->situacao);
        $this->assertFalse($linha->carimbado);
        $this->assertNull($linha->arquivo_assinado_path);
        $this->assertNull($linha->hash_assinado);
        $this->assertNotNull($linha->assinatura_desenho_path);
        $this->assertNotNull($linha->comprovante_path);
        $this->assertStringStartsWith('%PDF-', Storage::disk('documentos')->get($linha->comprovante_path));
        $this->assertFalse($this->eventos($linha, 'assinado_app')->first()->detalhes['carimbado']);

        /* a tela sabe que não há PDF assinado: a assinatura está na folha anexa (comprovante) */
        $this->getJson("/api/documentos/{$doc->id}")->assertOk()
            ->assertJsonPath('documento.destinatarios.0.carimbado', false)
            ->assertJsonPath('documento.destinatarios.0.tem_assinado', false);
        Sanctum::actingAs($this->pessoa('gestor'));
        $this->getJson("/api/documentos/{$doc->id}")->assertOk()
            ->assertJsonPath('documento.destinatarios.0.carimbado', false)
            ->assertJsonPath('documento.destinatarios.0.tem_assinado', false);
    }

    public function test_carimbado_e_tem_assinado_no_detalhe(): void
    {
        $col = $this->colaborador();
        [$doc] = $this->documento($col);
        Sanctum::actingAs($col);
        $this->getJson("/api/documentos/{$doc->id}")->assertOk()
            ->assertJsonPath('documento.destinatarios.0.carimbado', null)
            ->assertJsonPath('documento.destinatarios.0.tem_assinado', false);

        $this->assinar($doc, $this->envio($this->pedirCodigo($doc)))->assertOk();

        $this->getJson("/api/documentos/{$doc->id}")->assertOk()
            ->assertJsonPath('documento.destinatarios.0.carimbado', true)
            ->assertJsonPath('documento.destinatarios.0.tem_assinado', true);
    }

    public function test_tentativa_que_perde_apaga_os_seus_arquivos(): void
    {
        $col = $this->colaborador();
        [$doc, $linha] = $this->documento($col);
        Sanctum::actingAs($col);
        $codigo = $this->pedirCodigo($doc);

        /* corrida: outra conclusão entra depois da conferência do código e antes do concluir */
        app()->instance(AssinaturaApp::class, new class($linha->id) extends AssinaturaApp
        {
            public function __construct(private string $linhaId) {}

            public function conferirCodigo(DocumentoDestinatario $d, string $codigo): bool
            {
                DocumentoDestinatario::where('id', $this->linhaId)->update(['situacao' => 'assinado', 'metodo' => 'govbr']);

                return true;
            }
        });

        $this->assinar($doc, $this->envio($codigo))->assertStatus(409);
        $this->assertSame([], Storage::disk('documentos')->allFiles('assinados'));
        $this->assertCount(0, $this->eventos($linha, 'assinado_app'));
        $this->assertSame('govbr', $linha->refresh()->metodo);
    }

    public function test_comprovante_govbr_e_separado_e_nao_mexe_no_assinado(): void
    {
        $ca = PdfAssinadoFalso::criarCadeia();
        $cert = PdfAssinadoFalso::certificado($ca, 'JOSE DA SILVA ARAUJO', self::CPF);
        $pastaCa = sys_get_temp_dir().DIRECTORY_SEPARATOR.'cadeia-app-'.bin2hex(random_bytes(4));
        mkdir($pastaCa);
        file_put_contents($pastaCa.DIRECTORY_SEPARATOR.'ac-teste.pem', $ca['caPem']);
        try {
            app()->instance(VerificadorGovbr::class, new VerificadorGovbr($pastaCa));
            $col = $this->colaborador();
            [$doc, $linha, $original] = $this->documento($col, PdfAssinadoFalso::pdfMinimo('Contrato'));
            Sanctum::actingAs($col);
            $assinado = PdfAssinadoFalso::assinar($original, $cert);

            $this->post("/api/documentos/{$doc->id}/govbr", ['arquivo' => UploadedFile::fake()->createWithContent('a.pdf', $assinado)], ['Accept' => 'application/json'])
                ->assertOk();

            $linha->refresh();
            $this->assertNotNull($linha->comprovante_path);
            $this->assertNotSame($linha->arquivo_assinado_path, $linha->comprovante_path);
            $comprovante = Storage::disk('documentos')->get($linha->comprovante_path);
            $this->assertStringStartsWith('%PDF-', $comprovante);
            $this->assertSame(1, self::paginas($comprovante));

            /* o assinado do gov.br continua byte a byte igual */
            $guardado = Storage::disk('documentos')->get($linha->arquivo_assinado_path);
            $this->assertSame(hash('sha256', $assinado), hash('sha256', $guardado));
            $this->assertSame(hash('sha256', $assinado), $linha->hash_assinado);
            $this->getJson("/api/documentos/{$doc->id}/comprovante")->assertOk()->assertJsonStructure(['url']);
        } finally {
            foreach (glob($pastaCa.DIRECTORY_SEPARATOR.'*') ?: [] as $f) {
                @unlink($f);
            }
            @rmdir($pastaCa);
        }
    }

    public function test_comprovante_de_outra_pessoa_404(): void
    {
        $dono = $this->colaborador();
        $outra = $this->pessoa('colaborador');
        [$doc] = $this->documento($dono);
        Sanctum::actingAs($dono);
        $this->assinar($doc, $this->envio($this->pedirCodigo($doc)))->assertOk();

        Sanctum::actingAs($outra);
        $this->getJson("/api/documentos/{$doc->id}/comprovante")->assertNotFound();
        $this->postJson("/api/documentos/{$doc->id}/codigo")->assertNotFound();
    }
}
