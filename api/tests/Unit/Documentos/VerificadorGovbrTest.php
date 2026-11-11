<?php

namespace Tests\Unit\Documentos;

use App\Documentos\VerificadorGovbr;
use Tests\Support\PdfAssinadoFalso;
use Tests\TestCase;

class VerificadorGovbrTest extends TestCase
{
    private const CPF = '123.456.789-01';

    private static ?array $ca = null;

    private static ?array $cert = null;

    private static ?string $original = null;

    private static ?string $pasta = null;

    private VerificadorGovbr $verificador;

    protected function setUp(): void
    {
        parent::setUp();

        if (self::$ca === null) {
            self::$ca = PdfAssinadoFalso::criarCadeia();
            self::$cert = PdfAssinadoFalso::certificado(self::$ca, 'FULANO DE TAL', '12345678901');
            self::$original = PdfAssinadoFalso::pdfMinimo('Termo de ciência de teste');
            self::$pasta = sys_get_temp_dir().DIRECTORY_SEPARATOR.'cadeia-teste-'.bin2hex(random_bytes(4));
            mkdir(self::$pasta);
            file_put_contents(self::$pasta.DIRECTORY_SEPARATOR.'ac-teste.pem', self::$ca['caPem']);
        }

        $this->verificador = new VerificadorGovbr(self::$pasta);
    }

    public static function tearDownAfterClass(): void
    {
        if (self::$pasta !== null) {
            foreach (glob(self::$pasta.DIRECTORY_SEPARATOR.'*') ?: [] as $f) {
                @unlink($f);
            }
            @rmdir(self::$pasta);
        }
        self::$ca = self::$cert = self::$original = self::$pasta = null;
        parent::tearDownAfterClass();
    }

    private function assinado(): string
    {
        return PdfAssinadoFalso::assinar(self::$original, self::$cert);
    }

    public function test_pdf_valido_passa(): void
    {
        $r = $this->verificador->verificar($this->assinado(), self::$original, self::CPF);

        $this->assertTrue($r->ok, (string) $r->motivo);
        $this->assertNull($r->motivo);
        $this->assertSame('12345678901', $r->cpf);
        $this->assertSame('FULANO DE TAL', $r->nome);
        $this->assertNotNull($r->assinadoEm);
        $this->assertSame('2026-11-10 14:30:00', $r->assinadoEm->setTimezone('America/Sao_Paulo')->format('Y-m-d H:i:s'));
    }

    public function test_cpf_diferente_recusado(): void
    {
        $r = $this->verificador->verificar($this->assinado(), self::$original, '987.654.321-00');

        $this->assertFalse($r->ok);
        $this->assertSame('A assinatura é de outro CPF.', $r->motivo);
    }

    public function test_original_alterado_recusado(): void
    {
        $assinado = $this->assinado();
        $assinado[10] = $assinado[10] === 'X' ? 'Y' : 'X';

        $r = $this->verificador->verificar($assinado, self::$original, self::CPF);

        $this->assertFalse($r->ok);
        $this->assertSame('Este não é o documento enviado.', $r->motivo);
    }

    public function test_pdf_de_outro_documento_recusado(): void
    {
        $outro = PdfAssinadoFalso::assinar(PdfAssinadoFalso::pdfMinimo('Outro documento qualquer'), self::$cert);

        $r = $this->verificador->verificar($outro, self::$original, self::CPF);

        $this->assertFalse($r->ok);
        $this->assertSame('Este não é o documento enviado.', $r->motivo);
    }

    public function test_conteudo_adicionado_depois_da_assinatura_recusado(): void
    {
        $r = $this->verificador->verificar($this->assinado()."%%EOF\n", self::$original, self::CPF);

        $this->assertFalse($r->ok);
        $this->assertSame('O arquivo foi alterado depois da assinatura.', $r->motivo);
    }

    public function test_sem_assinatura_recusado(): void
    {
        $semAssinatura = self::$original."\n% comentario qualquer\n%%EOF\n";

        $r = $this->verificador->verificar($semAssinatura, self::$original, self::CPF);

        $this->assertFalse($r->ok);
        $this->assertSame('Não encontramos assinatura no PDF. Assine no gov.br e envie o arquivo baixado de lá.', $r->motivo);
    }

    public function test_cadeia_desconhecida_recusada(): void
    {
        $outraCa = PdfAssinadoFalso::criarCadeia('AC Desconhecida');
        $cert = PdfAssinadoFalso::certificado($outraCa, 'FULANO DE TAL', '12345678901');

        $r = $this->verificador->verificar(PdfAssinadoFalso::assinar(self::$original, $cert), self::$original, self::CPF);

        $this->assertFalse($r->ok);
        $this->assertSame('A assinatura não é do gov.br.', $r->motivo);
    }

    public function test_cpf_pelo_cn_quando_nao_ha_san(): void
    {
        $cert = PdfAssinadoFalso::certificado(self::$ca, 'BELTRANO SILVA', '11122233344', false);

        $r = $this->verificador->verificar(PdfAssinadoFalso::assinar(self::$original, $cert), self::$original, '111.222.333-44');

        $this->assertTrue($r->ok, (string) $r->motivo);
        $this->assertSame('11122233344', $r->cpf);
        $this->assertSame('BELTRANO SILVA', $r->nome);
    }

    public function test_sem_cpf_no_cadastro(): void
    {
        $r = $this->verificador->verificar($this->assinado(), self::$original, '');

        $this->assertFalse($r->ok);
        $this->assertSame('Cadastre seu CPF no Perfil antes de assinar.', $r->motivo);
    }

    public function test_assinatura_adulterada_nao_confere(): void
    {
        $assinado = $this->assinado();
        // troca um byte do conteúdo assinado que fica depois do original (o /Name)
        $pos = strrpos($assinado, '/Name (Teste)') + 7;
        $assinado[$pos] = 'X';

        $r = $this->verificador->verificar($assinado, self::$original, self::CPF);

        $this->assertFalse($r->ok);
        $this->assertSame('A assinatura não confere com o arquivo.', $r->motivo);
    }

    public function test_byterange_negativo_ou_estourado_nao_quebra(): void
    {
        $assinado = $this->assinado();
        $ini = strrpos($assinado, '/ByteRange [');
        $fim = strpos($assinado, ']', $ini);
        $tam = $fim - $ini + 1;

        foreach (['/ByteRange [0 -5 10 20]', '/ByteRange [0 99999999999 1 2]', '/ByteRange [0 10 5 999999999999]', '/ByteRange [7 10 20 30]', '/ByteRange [0 10 -20 30]'] as $falso) {
            $adulterado = substr_replace($assinado, str_pad($falso, $tam), $ini, $tam);
            $r = $this->verificador->verificar($adulterado, self::$original, self::CPF);
            $this->assertFalse($r->ok, $falso);
            $this->assertSame('O arquivo foi alterado depois da assinatura.', $r->motivo, $falso);
        }
    }

    public function test_byterange_coerente_mas_com_lacuna_recusado(): void
    {
        $assinado = $this->assinado();
        $ini = strrpos($assinado, '/ByteRange [');
        $fim = strpos($assinado, ']', $ini);
        $tam = $fim - $ini + 1;
        preg_match('/\[0 (\d+)\s+(\d+)\s+(\d+)\s*\]/', substr($assinado, $ini, $tam), $m);
        [$b, $c, $d] = [(int) $m[1], (int) $m[2], (int) $m[3]];
        $this->assertSame(strlen($assinado), $c + $d);

        // a=0 e c+d=tamanho continuam certos, mas a lacuna começa 5 bytes antes do '<'.
        $falso = sprintf('/ByteRange [0 %-10d %-10d %-10d]', $b - 5, $c, $d);
        $this->assertSame($tam, strlen($falso));
        $adulterado = substr_replace($assinado, $falso, $ini, $tam);

        $r = $this->verificador->verificar($adulterado, self::$original, self::CPF);

        $this->assertFalse($r->ok);
        $this->assertSame('O arquivo foi alterado depois da assinatura.', $r->motivo);
    }

    public function test_cpf_do_san_tem_prioridade_sobre_o_cn(): void
    {
        $cert = PdfAssinadoFalso::certificado(self::$ca, 'CICLANO', '55566677788', true, '99988877766');

        $r = $this->verificador->verificar(PdfAssinadoFalso::assinar(self::$original, $cert), self::$original, '555.666.777-88');

        $this->assertTrue($r->ok, (string) $r->motivo);
        $this->assertSame('55566677788', $r->cpf);
    }

    public function test_cpf_do_cn_nao_vale_quando_san_tem_outro(): void
    {
        $cert = PdfAssinadoFalso::certificado(self::$ca, 'CICLANO', '55566677788', true, '99988877766');

        $r = $this->verificador->verificar(PdfAssinadoFalso::assinar(self::$original, $cert), self::$original, '999.888.777-66');

        $this->assertFalse($r->ok);
        $this->assertSame('A assinatura é de outro CPF.', $r->motivo);
        $this->assertSame('55566677788', $r->cpf);
    }

    public function test_segunda_assinatura_de_outro_cpf_recusada(): void
    {
        $outro = PdfAssinadoFalso::certificado(self::$ca, 'OUTRA PESSOA', '22233344455');
        $duasVezes = PdfAssinadoFalso::assinar($this->assinado(), $outro);

        $r = $this->verificador->verificar($duasVezes, self::$original, self::CPF);

        // O último ByteRange (o que cobre o arquivo todo) é o da segunda pessoa.
        $this->assertFalse($r->ok);
        $this->assertSame('A assinatura é de outro CPF.', $r->motivo);
        $this->assertSame('22233344455', $r->cpf);
    }

    /** Original + uma revisão incremental do próprio colaborador (outro texto por cima) + assinatura dele: recusa. */
    public function test_revisao_intermediaria_antes_da_assinatura_recusada(): void
    {
        $o = self::$original;
        $revisao = "\n900 0 obj\n<< /Type /Annot /Subtype /FreeText /Rect [50 50 300 80] /Contents (Salario: R\$ 99.999,00) >>\nendobj\n"
            ."xref\n900 1\n".sprintf('%010d', strlen($o) + 1)." 00000 n \n"
            ."trailer\n<< /Size 901 /Prev 0 >>\nstartxref\n".(strlen($o) + 1)."\n%%EOF\n";
        $editadoEAssinado = PdfAssinadoFalso::assinar($o.$revisao, self::$cert);

        $r = $this->verificador->verificar($editadoEAssinado, $o, self::CPF);

        $this->assertFalse($r->ok);
        $this->assertSame('O PDF foi alterado antes da assinatura. Assine no gov.br o arquivo baixado do app, sem editar.', $r->motivo);
        $this->assertSame(VerificadorGovbr::ALTERADO_ANTES, $r->motivo);
    }

    public function test_assinatura_unica_tem_um_startxref_e_um_eof_depois_do_original(): void
    {
        $resto = substr($this->assinado(), strlen(self::$original));

        $this->assertSame(1, substr_count($resto, 'startxref'));
        $this->assertSame(1, substr_count($resto, '%%EOF'));
    }

    public function test_ca_do_sistema_nao_vale(): void
    {
        // Uma CA fora da pasta, instalada como se fosse CA do sistema: <hash>.0
        // num diretório apontado por SSL_CERT_DIR. O openssl lê essa variável
        // no início do processo (putenv não tem efeito no Windows), então a
        // verificação roda num PHP filho com o ambiente já preparado.
        $caSistema = PdfAssinadoFalso::criarCadeia('AC do Sistema');
        $cert = PdfAssinadoFalso::certificado($caSistema, 'FULANO DE TAL', '12345678901');

        $tmp = sys_get_temp_dir().DIRECTORY_SEPARATOR.'ca-sistema-'.bin2hex(random_bytes(4));
        $certs = $tmp.DIRECTORY_SEPARATOR.'certs';
        $vazia = $tmp.DIRECTORY_SEPARATOR.'vazia';
        mkdir($certs, 0777, true);
        mkdir($vazia);
        $arquivos = [
            $certs.DIRECTORY_SEPARATOR.openssl_x509_parse($caSistema['caPem'])['hash'].'.0' => $caSistema['caPem'],
            $tmp.DIRECTORY_SEPARATOR.'sistema.pdf' => PdfAssinadoFalso::assinar(self::$original, $cert),
            $tmp.DIRECTORY_SEPARATOR.'pasta.pdf' => $this->assinado(),
            $tmp.DIRECTORY_SEPARATOR.'original.pdf' => self::$original,
            $tmp.DIRECTORY_SEPARATOR.'filho.php' => <<<'PHP'
                <?php
                require $argv[1];
                [$tmp, $pasta, $vazia, $cpf] = array_slice($argv, 2);
                $original = file_get_contents("$tmp/original.pdf");
                $saida = [];
                foreach (['sistema' => $pasta, 'sistemaSemCadeia' => $vazia] as $nome => $p) {
                    $r = (new App\Documentos\VerificadorGovbr($p))->verificar(file_get_contents("$tmp/sistema.pdf"), $original, $cpf);
                    $saida[$nome] = [$r->ok, $r->motivo];
                }
                $r = (new App\Documentos\VerificadorGovbr($pasta))->verificar(file_get_contents("$tmp/pasta.pdf"), $original, $cpf);
                $saida['pasta'] = [$r->ok, $r->motivo];
                echo json_encode($saida);
                PHP,
        ];
        try {
            foreach ($arquivos as $arq => $conteudo) {
                file_put_contents($arq, $conteudo);
            }
            $proc = proc_open(
                [PHP_BINARY, $tmp.DIRECTORY_SEPARATOR.'filho.php', base_path('vendor/autoload.php'), $tmp, self::$pasta, $vazia, self::CPF],
                [1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
                $pipes,
                null,
                array_merge(getenv(), ['SSL_CERT_DIR' => $certs]),
            );
            $saida = stream_get_contents($pipes[1]);
            $erro = stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            proc_close($proc);
        } finally {
            foreach (array_keys($arquivos) as $arq) {
                @unlink($arq);
            }
            @rmdir($certs);
            @rmdir($vazia);
            @rmdir($tmp);
        }

        $r = json_decode((string) $saida, true);
        $this->assertIsArray($r, $saida.$erro);
        $this->assertSame([false, 'A assinatura não é do gov.br.'], $r['sistema']);
        $this->assertSame([false, 'A assinatura não é do gov.br.'], $r['sistemaSemCadeia']);
        // A CA da pasta continua valendo no mesmo processo.
        $this->assertSame([true, null], $r['pasta']);
    }


    public function test_pasta_de_cadeia_vazia_nao_aceita_nada(): void
    {
        $vazia = sys_get_temp_dir().DIRECTORY_SEPARATOR.'cadeia-vazia-'.bin2hex(random_bytes(4));
        mkdir($vazia);
        try {
            $r = (new VerificadorGovbr($vazia))->verificar($this->assinado(), self::$original, self::CPF);
        } finally {
            @rmdir($vazia);
        }

        $this->assertFalse($r->ok);
        $this->assertSame('A assinatura não é do gov.br.', $r->motivo);
    }

    public function test_pdf_real_do_govbr_passa(): void
    {
        $pasta = base_path('tests/fixtures/documentos');
        $assinado = $pasta.'/govbr-assinado.pdf';
        if (! is_file($assinado)) {
            $this->markTestSkipped('aguardando PDF real do gov.br');
        }

        $original = file_get_contents($pasta.'/govbr-original.pdf');
        $cpf = trim((string) @file_get_contents($pasta.'/govbr-cpf.txt'));
        $r = (new VerificadorGovbr)->verificar(file_get_contents($assinado), $original, $cpf);

        $this->assertTrue($r->ok, (string) $r->motivo);
        $this->assertNotNull($r->assinadoEm);
    }
}
