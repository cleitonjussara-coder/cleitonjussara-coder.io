<?php

namespace App\Documentos;

use Carbon\CarbonImmutable;
use Throwable;

/**
 * Confere o PDF que o colaborador assinou no gov.br e devolveu.
 *
 * Os bytes vêm de upload, então nada aqui confia no arquivo: toda busca é
 * limitada, todo número do ByteRange é conferido contra o tamanho real e
 * nenhum caminho de erro lança exceção para fora (vira um motivo).
 *
 * Ordem (para no primeiro erro):
 *  1. o assinado começa exatamente com o original (atualização incremental);
 *  2. último /ByteRange e o /Contents do mesmo dicionário;
 *  3. ByteRange cobre o arquivo todo, menos o próprio /Contents;
 *  4. CMS destacado confere com os bytes (sem cadeia) e depois com a cadeia gov.br;
 *  5. CPF do certificado do signatário (SAN otherName 2.16.76.1.3.1, senão o CN);
 *  6. depois do original há UMA revisão incremental só (a da assinatura): um startxref e um %%EOF;
 *  7. data da assinatura pelo /M do dicionário.
 */
class VerificadorGovbr
{
    public const NAO_E_O_DOCUMENTO = 'Este não é o documento enviado.';

    public const SEM_ASSINATURA = 'Não encontramos assinatura no PDF. Assine no gov.br e envie o arquivo baixado de lá.';

    public const NAO_CONFERE = 'A assinatura não confere com o arquivo.';

    public const ALTERADO_DEPOIS = 'O arquivo foi alterado depois da assinatura.';

    public const NAO_GOVBR = 'A assinatura não é do gov.br.';

    public const OUTRO_CPF = 'A assinatura é de outro CPF.';

    public const ALTERADO_ANTES = 'O PDF foi alterado antes da assinatura. Assine no gov.br o arquivo baixado do app, sem editar.';

    public const SEM_CPF = 'Cadastre seu CPF no Perfil antes de assinar.';

    /** Maior /Contents aceito, em caracteres hex (1 MB de assinatura). */
    private const MAX_HEX = 2 * 1024 * 1024;

    /** Quanto voltar a partir do /ByteRange procurando o começo do objeto. */
    private const JANELA_ANTES = 65536;

    /** OID 2.5.29.17 (subjectAltName) em DER. */
    private const OID_SAN = "\x06\x03\x55\x1d\x11";

    /** OID 2.16.76.1.3.1 (ICP-Brasil: dados da pessoa física) em DER. */
    private const OID_CPF = "\x06\x05\x60\x4c\x01\x03\x01";

    private string $pastaCadeia;

    public function __construct(?string $pastaCadeia = null)
    {
        $this->pastaCadeia = $pastaCadeia ?? resource_path('documentos/cadeia-govbr');
    }

    public function verificar(string $assinado, string $original, string $cpfEsperado): ResultadoGovbr
    {
        try {
            return $this->conferir($assinado, $original, $cpfEsperado);
        } catch (Throwable $e) {
            // Arquivo malformado não pode virar erro 500 nem passar: recusa.
            report($e);

            return ResultadoGovbr::recusado(self::NAO_CONFERE);
        }
    }

    private function conferir(string $assinado, string $original, string $cpfEsperado): ResultadoGovbr
    {
        // 1. O assinado tem de ser o original com algo acrescentado no fim.
        $tamOriginal = strlen($original);
        $tam = strlen($assinado);
        if ($tamOriginal === 0 || $tam <= $tamOriginal
            || ! hash_equals(hash('sha256', $original), hash('sha256', substr($assinado, 0, $tamOriginal)))) {
            return ResultadoGovbr::recusado(self::NAO_E_O_DOCUMENTO);
        }

        // 2. Dicionário da assinatura (só na parte acrescentada).
        $sig = $this->localizarAssinatura($assinado, $tamOriginal);
        if ($sig === null) {
            return ResultadoGovbr::recusado(self::SEM_ASSINATURA);
        }
        [$a, $b, $c, $d] = $sig['faixa'];

        // 3. A faixa assinada é o arquivo inteiro menos o <hex> do /Contents.
        if ($a !== 0 || $b !== $sig['hexIni'] - 1 || $c !== $sig['hexFim'] + 1
            || $d < 0 || $c + $d !== $tam) {
            return ResultadoGovbr::recusado(self::ALTERADO_DEPOIS);
        }

        // 4. Criptografia.
        $cms = $this->derDoContents(substr($assinado, $sig['hexIni'], $sig['hexFim'] - $sig['hexIni']));
        if ($cms === null) {
            return ResultadoGovbr::recusado(self::NAO_CONFERE);
        }
        $conteudo = substr($assinado, 0, $b).substr($assinado, $c, $d);
        $certPem = $this->verificarCms($cms, $conteudo, $falha);
        if ($certPem === null) {
            return ResultadoGovbr::recusado($falha);
        }

        // 5. CPF do signatário.
        $esperado = preg_replace('/\D/', '', $cpfEsperado) ?? '';
        if ($esperado === '') {
            return ResultadoGovbr::recusado(self::SEM_CPF);
        }
        [$cpf, $nome] = $this->dadosDoCertificado($certPem);
        if ($cpf === null) {
            // Certificado do gov.br sempre traz o CPF; sem ele não é do gov.br.
            return ResultadoGovbr::recusado(self::NAO_GOVBR, null, $nome);
        }
        if (! hash_equals($esperado, $cpf)) {
            return ResultadoGovbr::recusado(self::OUTRO_CPF, $cpf, $nome);
        }

        // 6. Uma revisão só depois do original. Sem isto, o colaborador poderia acrescentar uma revisão
        //    própria (outro texto, anotação por cima) e depois assinar: a assinatura cobriria a edição.
        //    Vem depois do CPF para que a assinatura de outra pessoa continue dizendo "outro CPF".
        //    PRECISA ser conferido com o PDF real do gov.br (docs/documentos/COMO-LIGAR.md).
        $acrescentado = substr($assinado, $tamOriginal);
        if (substr_count($acrescentado, 'startxref') !== 1 || substr_count($acrescentado, '%%EOF') !== 1) {
            return ResultadoGovbr::recusado(self::ALTERADO_ANTES, $cpf, $nome);
        }

        // 7. Data da assinatura.
        return ResultadoGovbr::aprovado($cpf, $nome, $this->dataPdf($sig['dicionario']));
    }

    /**
     * Acha o último /ByteRange depois do original e o /Contents <hex> do mesmo objeto.
     *
     * @return array{faixa: array{int,int,int,int}, hexIni:int, hexFim:int, dicionario:string}|null
     */
    private function localizarAssinatura(string $pdf, int $aPartirDe): ?array
    {
        $pos = strrpos($pdf, '/ByteRange');
        if ($pos === false || $pos < $aPartirDe) {
            return null;
        }
        $num = '\s{0,32}(-?\d{1,15})';
        if (preg_match('/\G\/ByteRange\s{0,32}\['.$num.$num.$num.$num.'\s{0,32}\]/', $pdf, $m, 0, $pos) !== 1) {
            return null;
        }
        $faixa = [(int) $m[1], (int) $m[2], (int) $m[3], (int) $m[4]];

        // Limites do objeto: depois do último "obj" antes do /ByteRange, até o "endobj" seguinte.
        $iniJanela = max($aPartirDe, $pos - self::JANELA_ANTES);
        $antes = substr($pdf, $iniJanela, $pos - $iniJanela);
        $ultimoObj = strrpos($antes, 'obj');
        $ini = $ultimoObj === false ? $iniJanela : $iniJanela + $ultimoObj + 3;
        $fim = strpos($pdf, 'endobj', $pos);
        if ($fim === false) {
            $fim = strlen($pdf);
        }

        // /Contents com string hexadecimal dentro do objeto.
        $busca = $ini;
        while (($k = strpos($pdf, '/Contents', $busca)) !== false && $k < $fim) {
            $j = $k + 9;
            $j += strspn($pdf, " \t\r\n\f\0", $j, 64);
            if (($pdf[$j] ?? '') === '<' && ($pdf[$j + 1] ?? '') !== '<') {
                $hexIni = $j + 1;
                $hexLen = strspn($pdf, '0123456789abcdefABCDEF', $hexIni, self::MAX_HEX + 1);
                $hexFim = $hexIni + $hexLen;
                if ($hexLen === 0 || $hexLen > self::MAX_HEX || ($pdf[$hexFim] ?? '') !== '>' || $hexFim >= $fim) {
                    return null;
                }
                $dicionario = substr($pdf, $ini, $hexIni - $ini).substr($pdf, $hexFim, $fim - $hexFim);

                return ['faixa' => $faixa, 'hexIni' => $hexIni, 'hexFim' => $hexFim, 'dicionario' => $dicionario];
            }
            $busca = $k + 9;
        }

        return null;
    }

    /**
     * Converte o hex do /Contents em DER e corta o preenchimento de zeros
     * pelo tamanho declarado na própria SEQUENCE (cortar "00" do fim
     * estragaria uma assinatura que termine num byte zero).
     */
    private function derDoContents(string $hex): ?string
    {
        if (strlen($hex) % 2 !== 0) {
            return null;
        }
        $bin = hex2bin($hex);
        if ($bin === false) {
            return null;
        }
        $tlv = $this->lerTlv($bin, 0);
        if ($tlv === null || $tlv['tag'] !== 0x30) {
            return null;
        }

        return substr($bin, 0, $tlv['fim']);
    }

    /**
     * Confere o CMS destacado. Primeiro só a assinatura (NOVERIFY), para saber
     * se os bytes batem; depois com a cadeia gov.br, para saber de quem é.
     * Devolve o PEM do certificado do signatário ou null (com $falha preenchido).
     */
    private function verificarCms(string $cms, string $conteudo, ?string &$falha): ?string
    {
        $falha = self::NAO_CONFERE;
        $cadeia = $this->cadeiaPem();
        $tmp = sys_get_temp_dir();
        $arqSig = tempnam($tmp, 'gsig');
        $arqConteudo = tempnam($tmp, 'gcon');
        $arqCert = tempnam($tmp, 'gcer');
        $arqCadeia = $cadeia === '' ? false : tempnam($tmp, 'gcad');
        // Diretório vazio no ca_info: o PHP só deixa de carregar o diretório
        // padrão de CAs do sistema (/etc/ssl/certs, SSL_CERT_DIR) quando
        // recebe algum diretório. Sem isso, qualquer CA do servidor valeria.
        $dirVazio = $tmp.DIRECTORY_SEPARATOR.'gdir'.bin2hex(random_bytes(8));
        $dirCriado = @mkdir($dirVazio, 0700);
        try {
            if (! $dirCriado) {
                return null;
            }
            file_put_contents($arqSig, $cms);
            file_put_contents($arqConteudo, $conteudo);
            if ($arqCadeia !== false) {
                file_put_contents($arqCadeia, $cadeia);
            }
            $cas = $arqCadeia === false ? [$dirVazio] : [$arqCadeia, $dirVazio];
            // BINARY é obrigatório: sem ele o Windows abre os arquivos em modo texto.
            $flags = OPENSSL_CMS_DETACHED | OPENSSL_CMS_BINARY;

            $this->limparErros();
            $soAssinatura = @openssl_cms_verify($arqConteudo, $flags | OPENSSL_CMS_NOVERIFY, $arqCert,
                $cas, null, null, null, $arqSig, OPENSSL_ENCODING_DER);
            $this->limparErros();
            if ($soAssinatura !== true) {
                return null;
            }

            // Sem cadeia instalada nada passa.
            $falha = self::NAO_GOVBR;
            if ($arqCadeia === false) {
                return null;
            }
            $comCadeia = @openssl_cms_verify($arqConteudo, $flags, $arqCert,
                $cas, null, null, null, $arqSig, OPENSSL_ENCODING_DER);
            $this->limparErros();
            if ($comCadeia !== true) {
                return null;
            }

            $pem = (string) @file_get_contents($arqCert);
            if (preg_match('/-----BEGIN CERTIFICATE-----[A-Za-z0-9+\/=\s]{1,65000}?-----END CERTIFICATE-----/', $pem, $m) !== 1) {
                $falha = self::NAO_CONFERE;

                return null;
            }
            $falha = null;

            return $m[0];
        } finally {
            foreach ([$arqSig, $arqConteudo, $arqCert, $arqCadeia] as $arq) {
                if (is_string($arq)) {
                    @unlink($arq);
                }
            }
            if ($dirCriado) {
                @rmdir($dirVazio);
            }
        }
    }

    /** Junta os certificados .pem da pasta da cadeia num texto só. */
    private function cadeiaPem(): string
    {
        $pem = '';
        foreach (glob(rtrim($this->pastaCadeia, '/\\').DIRECTORY_SEPARATOR.'*.pem') ?: [] as $arq) {
            $texto = (string) @file_get_contents($arq);
            if (str_contains($texto, '-----BEGIN CERTIFICATE-----')) {
                $pem .= rtrim($texto)."\n";
            }
        }

        return $pem;
    }

    /**
     * CPF (só dígitos) e nome do certificado do signatário.
     *
     * O PHP mostra o otherName do SAN como "othername:<unsupported>", então o
     * CPF é lido direto do DER: OID 2.16.76.1.3.1, valor com nascimento (8)
     * e CPF (11) nas posições 9 a 19. Sem SAN, usa o CN "NOME:CPF".
     *
     * @return array{0: ?string, 1: ?string}
     */
    private function dadosDoCertificado(string $pem): array
    {
        $info = openssl_x509_parse($pem);
        $cn = is_array($info) ? ($info['subject']['CN'] ?? null) : null;
        if (is_array($cn)) {
            $cn = end($cn);
        }
        $cn = is_string($cn) ? trim($cn) : null;

        $nome = $cn;
        $cpfCn = null;
        if ($cn !== null && ($p = strrpos($cn, ':')) !== false) {
            $nome = trim(substr($cn, 0, $p));
            $resto = trim(substr($cn, $p + 1));
            $cpfCn = preg_match('/^\d{11}$/', $resto) === 1 ? $resto : null;
        }

        $corpo = preg_replace('/-----[A-Z ]{1,40}-----|\s+/', '', $pem) ?? '';
        $der = base64_decode($corpo, true);
        $cpfSan = is_string($der) ? $this->cpfDoSan($der) : null;

        return [$cpfSan ?? $cpfCn, $nome === '' ? null : $nome];
    }

    private function cpfDoSan(string $der): ?string
    {
        $san = strpos($der, self::OID_SAN);
        if ($san === false) {
            return null;
        }
        // Depois do OID: BOOLEAN opcional (crítico) e o OCTET STRING com os nomes.
        $i = $san + strlen(self::OID_SAN);
        $tlv = $this->lerTlv($der, $i);
        if ($tlv !== null && $tlv['tag'] === 0x01) {
            $tlv = $this->lerTlv($der, $tlv['fim']);
        }
        if ($tlv === null || $tlv['tag'] !== 0x04) {
            return null;
        }
        $nomes = substr($der, $tlv['ini'], $tlv['fim'] - $tlv['ini']);

        $busca = 0;
        while (($o = strpos($nomes, self::OID_CPF, $busca)) !== false) {
            $busca = $o + 1;
            $explicito = $this->lerTlv($nomes, $o + strlen(self::OID_CPF));
            if ($explicito === null || $explicito['tag'] !== 0xA0) {
                continue;
            }
            $valor = $this->lerTlv($nomes, $explicito['ini']);
            // UTF8String, OCTET STRING, PrintableString ou IA5String.
            if ($valor === null || ! in_array($valor['tag'], [0x0C, 0x04, 0x13, 0x16], true)) {
                continue;
            }
            $texto = substr($nomes, $valor['ini'], $valor['fim'] - $valor['ini']);
            $cpf = substr($texto, 8, 11);
            if (preg_match('/^\d{11}$/', $cpf) === 1) {
                return $cpf;
            }
        }

        return null;
    }

    /**
     * Lê um TLV DER em $pos com todos os limites conferidos.
     *
     * @return array{tag:int, ini:int, fim:int}|null ini/fim delimitam o valor
     */
    private function lerTlv(string $der, int $pos): ?array
    {
        $tam = strlen($der);
        if ($pos < 0 || $pos + 2 > $tam) {
            return null;
        }
        $tag = ord($der[$pos]);
        $l = ord($der[$pos + 1]);
        $ini = $pos + 2;
        if ($l & 0x80) {
            $n = $l & 0x7F;
            if ($n === 0 || $n > 4 || $ini + $n > $tam) {
                return null;
            }
            $l = 0;
            for ($k = 0; $k < $n; $k++) {
                $l = ($l << 8) | ord($der[$ini + $k]);
            }
            $ini += $n;
        }
        $fim = $ini + $l;
        if ($fim > $tam) {
            return null;
        }

        return ['tag' => $tag, 'ini' => $ini, 'fim' => $fim];
    }

    /** /M (D:AAAAMMDDHHmmSS+HH'mm') do dicionário; sem fuso, assume Brasília. */
    private function dataPdf(string $dicionario): ?CarbonImmutable
    {
        $re = "/\\/M\\s{0,8}\\(D:(\\d{4})(\\d{2})(\\d{2})(\\d{2})?(\\d{2})?(\\d{2})?(?:(Z)|([+\\-])(\\d{2})'?(\\d{2})?'?)?/";
        if (preg_match($re, $dicionario, $m) !== 1) {
            return null;
        }
        $fuso = 'America/Sao_Paulo';
        if (($m[7] ?? '') === 'Z') {
            $fuso = 'UTC';
        } elseif (($m[8] ?? '') !== '') {
            $fuso = $m[8].$m[9].':'.(($m[10] ?? '') !== '' ? $m[10] : '00');
        }
        $texto = sprintf('%s-%s-%s %s:%s:%s', $m[1], $m[2], $m[3],
            ($m[4] ?? '') !== '' ? $m[4] : '00', ($m[5] ?? '') !== '' ? $m[5] : '00', ($m[6] ?? '') !== '' ? $m[6] : '00');
        try {
            $data = CarbonImmutable::createFromFormat('Y-m-d H:i:s', $texto, $fuso);
        } catch (Throwable) {
            return null;
        }

        return $data === false || $data === null ? null : $data->setTimezone('America/Sao_Paulo');
    }

    private function limparErros(): void
    {
        $limite = 64;
        while ($limite-- > 0 && openssl_error_string() !== false) {
            // esvazia a fila de erros do openssl para não confundir a próxima chamada
        }
    }
}
