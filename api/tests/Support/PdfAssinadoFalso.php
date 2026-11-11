<?php

namespace Tests\Support;

use Dompdf\Dompdf;
use RuntimeException;

/**
 * Gera PDFs "assinados" como o gov.br faz, mas com uma CA de teste.
 * Só para testes: nada aqui vale como assinatura de verdade.
 *
 * A assinatura é uma atualização incremental no fim do PDF com um
 * dicionário /Type /Sig, /ByteRange e /Contents (CMS destacado em DER),
 * que é o formato que o VerificadorGovbr confere.
 */
class PdfAssinadoFalso
{
    /** Tamanho do espaço reservado para a assinatura, em caracteres hex. */
    public const TAMANHO_CONTENTS = 8192;

    /** Data de nascimento fixa usada no otherName do SAN (DDMMAAAA). */
    private const NASCIMENTO = '01011990';

    private static int $serial = 1000;

    /**
     * Cria uma CA de teste autoassinada.
     *
     * @return array{caPem:string, caKey:mixed}
     */
    public static function criarCadeia(string $nome = 'AC Teste do NOTAS PM'): array
    {
        return self::comConfig('', function (string $cnf) use ($nome) {
            $opcoes = ['config' => $cnf, 'x509_extensions' => 'v3_ca', 'digest_alg' => 'sha256'];
            $chave = self::novaChave($cnf);
            $csr = openssl_csr_new(['commonName' => $nome], $chave, $opcoes);
            if ($csr === false) {
                throw new RuntimeException('openssl_csr_new falhou na CA: '.self::errosOpenssl());
            }
            $cert = openssl_csr_sign($csr, null, $chave, 30, $opcoes, self::$serial++);
            if ($cert === false || ! openssl_x509_export($cert, $pem)) {
                throw new RuntimeException('openssl_csr_sign falhou na CA: '.self::errosOpenssl());
            }

            return ['caPem' => $pem, 'caKey' => $chave];
        });
    }

    /**
     * Emite um certificado de pessoa física no formato do gov.br:
     * CN "NOME:CPF" e, se $comSan, SAN otherName 2.16.76.1.3.1
     * com nascimento (8) + CPF (11) + NIS (11) + RG (15) + órgão (6).
     * $cpfCn permite pôr no CN um CPF diferente do SAN (padrão: o mesmo).
     *
     * @param  array{caPem:string, caKey:mixed}  $ca
     * @return array{cert:string, key:mixed}
     */
    public static function certificado(array $ca, string $nome, string $cpf, bool $comSan = true, ?string $cpfCn = null): array
    {
        $cpf = preg_replace('/\D/', '', $cpf);
        $cpfCn = $cpfCn === null ? $cpf : preg_replace('/\D/', '', $cpfCn);
        $san = $comSan
            ? 'subjectAltName = otherName:2.16.76.1.3.1;UTF8:'.self::NASCIMENTO.$cpf.str_repeat('0', 11).str_repeat('0', 15).'SSPSP '."\n"
            : '';

        return self::comConfig($san, function (string $cnf) use ($ca, $nome, $cpfCn) {
            $opcoes = ['config' => $cnf, 'x509_extensions' => 'v3_usr', 'digest_alg' => 'sha256'];
            $chave = self::novaChave($cnf);
            $csr = openssl_csr_new(['commonName' => $nome.':'.$cpfCn], $chave, $opcoes);
            if ($csr === false) {
                throw new RuntimeException('openssl_csr_new falhou: '.self::errosOpenssl());
            }
            $cert = openssl_csr_sign($csr, $ca['caPem'], $ca['caKey'], 30, $opcoes, self::$serial++);
            if ($cert === false || ! openssl_x509_export($cert, $pem)) {
                throw new RuntimeException('openssl_csr_sign falhou: '.self::errosOpenssl());
            }

            return ['cert' => $pem, 'key' => $chave];
        });
    }

    /**
     * Acrescenta ao PDF uma atualização incremental com o dicionário de
     * assinatura e assina (CMS destacado, DER) os bytes cobertos pelo ByteRange.
     *
     * @param  array{cert:string, key:mixed}  $cert
     */
    public static function assinar(string $pdf, array $cert, string $m = "D:20261110143000-03'00'"): string
    {
        $marcador = '[0 ********** ********** **********]';
        $zeros = str_repeat('0', self::TAMANHO_CONTENTS);
        $atualizacao = "\n999 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached"
            ." /Name (Teste) /M ({$m}) /ByteRange {$marcador} /Contents <{$zeros}> >>\nendobj\n"
            ."trailer\n<< /Size 1000 >>\nstartxref\n".(strlen($pdf) + 1)."\n%%EOF\n"; // uma revisão incremental: um startxref e um %%EOF
        $doc = $pdf.$atualizacao;

        $b = strrpos($doc, '<'.$zeros.'>');
        $c = $b + strlen($zeros) + 2;
        $d = strlen($doc) - $c;
        $faixa = sprintf('[0 %-10d %-10d %-10d]', $b, $c, $d);
        if (strlen($faixa) !== strlen($marcador)) {
            throw new RuntimeException('ByteRange não coube no espaço reservado.');
        }
        $doc = substr_replace($doc, $faixa, strrpos($doc, $marcador), strlen($marcador));

        $conteudo = substr($doc, 0, $b).substr($doc, $c, $d);
        $tmp = sys_get_temp_dir();
        $entrada = tempnam($tmp, 'pdfin');
        $saida = tempnam($tmp, 'pdfsig');
        try {
            file_put_contents($entrada, $conteudo);
            $ok = openssl_cms_sign($entrada, $saida, $cert['cert'], $cert['key'], [],
                OPENSSL_CMS_DETACHED | OPENSSL_CMS_BINARY, OPENSSL_ENCODING_DER);
            if (! $ok) {
                throw new RuntimeException('openssl_cms_sign falhou: '.self::errosOpenssl());
            }
            $hex = bin2hex(file_get_contents($saida));
        } finally {
            @unlink($entrada);
            @unlink($saida);
        }
        if (strlen($hex) > self::TAMANHO_CONTENTS) {
            throw new RuntimeException('Assinatura maior que o espaço reservado.');
        }

        return substr_replace($doc, str_pad($hex, self::TAMANHO_CONTENTS, '0'), $b + 1, self::TAMANHO_CONTENTS);
    }

    /** PDF de uma página com o texto dado, gerado pelo dompdf. */
    public static function pdfMinimo(string $texto): string
    {
        $dompdf = new Dompdf;
        $dompdf->loadHtml('<html><body><p>'.htmlspecialchars($texto, ENT_QUOTES, 'UTF-8').'</p></body></html>');
        $dompdf->setPaper('A4');
        $dompdf->render();

        return $dompdf->output();
    }

    private static function novaChave(string $cnf): mixed
    {
        $chave = openssl_pkey_new(['config' => $cnf, 'private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        if ($chave === false) {
            throw new RuntimeException('openssl_pkey_new falhou: '.self::errosOpenssl());
        }

        return $chave;
    }

    /**
     * Roda $fn com um openssl.cnf temporário (o Windows não tem um padrão
     * e o otherName do SAN só sai por arquivo de configuração).
     */
    private static function comConfig(string $san, callable $fn): mixed
    {
        $cnf = tempnam(sys_get_temp_dir(), 'cnf');
        try {
            file_put_contents($cnf, "[ req ]\ndistinguished_name = dn\n[ dn ]\n"
                ."[ v3_ca ]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n"
                ."[ v3_usr ]\nbasicConstraints = CA:FALSE\nkeyUsage = critical,digitalSignature,nonRepudiation\n"
                ."subjectKeyIdentifier = hash\nauthorityKeyIdentifier = keyid\n".$san);

            return $fn($cnf);
        } finally {
            @unlink($cnf);
            self::errosOpenssl();
        }
    }

    private static function errosOpenssl(): string
    {
        $erros = [];
        while (($e = openssl_error_string()) !== false) {
            $erros[] = $e;
        }

        return implode(' | ', $erros);
    }
}
