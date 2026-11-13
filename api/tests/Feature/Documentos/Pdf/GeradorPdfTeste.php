<?php

namespace Tests\Feature\Documentos\Pdf;

/**
 * Gerador de PDFs sintéticos (e válidos: offsets da tabela conferem byte a byte) para os testes
 * do leitor (Task 1) e do carimbador incremental (Task 2). Não depende do LeitorPdf.
 *
 * Os objetos são passados como texto PDF cru: [num => 'corpo'] (o corpo vai entre "num 0 obj" e
 * "endobj"; geração sempre 0). Para streams, use GeradorPdfTeste::stream($dict, $dados).
 *
 * Layout padrão (paginasPadrao / classico / comprimido), com n páginas:
 *   1 = Catalog, 2 = Pages (/MediaBox [0 0 595 842] herdado), 3..2+n = páginas,
 *   3+n..2+2n = conteúdo de cada página (página i usa o objeto 2+n+i).
 *
 * API:
 *   classico(n, opcoes)          tabela xref clássica.
 *   comprimido(n, opcoes)        xref stream (/W [1 4 2], Flate + preditor PNG 12) e todos os
 *                                objetos não-stream dentro de um /ObjStm.
 *   documento(objetos, trailer, formato, opcoes)   montador genérico ('classico'|'comprimido').
 *   incremento(pdf, objetos, trailerExtra)         revisão incremental no mesmo formato da última.
 *   assinado(base, docMdp, paginas)  revisão incremental com campo de assinatura (/Sig com /ByteRange
 *                                correto e /Contents de zeros) e /Annots na página 1; docMdp=true põe
 *                                /Reference DocMDP P 1 e /Perms /DocMDP no catálogo. Base comprimida:
 *                                passe paginas (o /Count está dentro do ObjStm).
 *   criptografado(), hibrido()   casos que o leitor recusa (hibrido: /XRefStm inválido).
 *   hibridoValido(n, livres)     híbrido como o do Word (tabela clássica + /XRefStm com /ObjStm).
 *
 * opcoes de paginasPadrao/classico/comprimido:
 *   'extraPai'      => texto extra no dicionário /Pages (ex.: '/Rotate 90 /CropBox [...]')
 *   'mediaBoxPai'   => texto da /MediaBox do /Pages (padrão '[0 0 595 842]'; '' tira)
 *   'extraPaginas'  => [i => texto extra no dicionário da página i (1-based)]
 *   'eolXref'       => fim de linha das entradas da tabela clássica ("\r\n" padrão; " \n", "\n"...)
 * opcoes só de documento():
 *   'emObjStm'      => [nums] que vão para o /ObjStm (formato comprimido)
 *   'geracoes'      => [num => geração] (objetos fora do ObjStm; padrão 0)
 *   'larguras'      => [0, 4, 2] grava /W sem o campo de tipo (sem ObjStm)
 * opcoes de assinado():
 *   'referencia'    => texto que substitui o /Reference do /Sig (ex.: FieldMDP)
 *   'extraCampo'    => texto extra no dicionário do campo de assinatura (ex.: '/Lock << ... >>')
 */
final class GeradorPdfTeste
{
    public const CABECALHO = "%PDF-1.7\n%\xE2\xE3\xCF\xD3\n";

    public static function classico(int $paginas = 2, array $opcoes = []): string
    {
        return self::documento(self::paginasPadrao($paginas, $opcoes), ['Root' => '1 0 R'], 'classico', $opcoes);
    }

    public static function comprimido(int $paginas = 3, array $opcoes = []): string
    {
        $objetos = self::paginasPadrao($paginas, $opcoes);
        $opcoes['emObjStm'] = range(1, 2 + $paginas);

        return self::documento($objetos, ['Root' => '1 0 R'], 'comprimido', $opcoes);
    }

    /** Objetos do layout padrão (ver docblock da classe). */
    public static function paginasPadrao(int $paginas, array $opcoes = []): array
    {
        $kids = [];
        for ($i = 1; $i <= $paginas; $i++) {
            $kids[] = (2 + $i).' 0 R';
        }
        $media = $opcoes['mediaBoxPai'] ?? '[0 0 595 842]';
        $objetos = [
            1 => '<< /Type /Catalog /Pages 2 0 R >>',
            2 => '<< /Type /Pages /Kids ['.implode(' ', $kids).'] /Count '.$paginas
                .($media !== '' ? ' /MediaBox '.$media : '').' '.($opcoes['extraPai'] ?? '').' >>',
        ];
        for ($i = 1; $i <= $paginas; $i++) {
            $objetos[2 + $i] = self::corpoPagina($paginas, $i, $opcoes['extraPaginas'][$i] ?? '');
        }
        for ($i = 1; $i <= $paginas; $i++) {
            $objetos[2 + $paginas + $i] = self::stream('<< >>', "BT /F1 12 Tf 72 720 Td (Pagina $i) Tj ET");
        }

        return $objetos;
    }

    /** Dicionário da página i no layout padrão (útil para redefinir a página numa revisão). */
    public static function corpoPagina(int $paginas, int $i, string $extra = ''): string
    {
        return '<< /Type /Page /Parent 2 0 R /Resources << >> /Contents '.(2 + $paginas + $i).' 0 R '.$extra.' >>';
    }

    /** Corpo de objeto stream com /Length correto. $dict é texto "<< ... >>". */
    public static function stream(string $dict, string $dados): string
    {
        $dict = rtrim(substr(rtrim($dict), 0, -2));

        return $dict.' /Length '.strlen($dados).' >>'."\nstream\n".$dados."\nendstream";
    }

    /**
     * Monta um PDF completo. $trailer: ['Chave' => 'valor em texto PDF'] (/Size é calculado).
     * opcoes: 'emObjStm' => [nums] (só formato comprimido), 'eolXref' => EOL das entradas clássicas.
     */
    public static function documento(array $objetos, array $trailer, string $formato = 'classico', array $opcoes = []): string
    {
        ksort($objetos);

        return self::secao(self::CABECALHO, $objetos, $trailer, $formato, $opcoes, null, 0);
    }

    /** Acrescenta uma revisão incremental (mesmo formato da última tabela); bytes anteriores intactos. */
    public static function incremento(string $pdf, array $objetos, array $trailerExtra = []): string
    {
        [$prev, $formato, $size, $root] = self::infoUltima($pdf);
        ksort($objetos);
        $trailer = ['Root' => $root] + $trailerExtra;
        $base = str_ends_with($pdf, "\n") ? $pdf : $pdf."\n";

        return self::secao($base, $objetos, $trailer, $formato, [], $prev, $size);
    }

    /** Revisão incremental "assinada" sobre um documento do layout padrão. */
    public static function assinado(string $base, bool $docMdp = false, ?int $paginas = null, array $opcoes = []): string
    {
        [, , $size] = self::infoUltima($base);
        if ($paginas === null) {
            // No comprimido o /Pages está dentro do ObjStm: informe $paginas.
            if (! preg_match('/\/Count (\d+)/', $base, $m)) {
                throw new \InvalidArgumentException('Informe $paginas para base comprimida.');
            }
            $paginas = (int) $m[1];
        }
        $sig = $size;
        $campo = $size + 1;
        $reference = $docMdp
            ? ' /Reference [<< /Type /SigRef /TransformMethod /DocMDP /TransformParams << /Type /TransformParams /P 1 /V /1.2 >> >>]'
            : '';
        $reference = $opcoes['referencia'] ?? $reference;
        $placeholder = '[0 0000000000 0000000000 0000000000]';
        $objetos = [
            1 => '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields ['.$campo.' 0 R] /SigFlags 3 >>'
                .($docMdp ? ' /Perms << /DocMDP '.$sig.' 0 R >>' : '').' >>',
            3 => self::corpoPagina($paginas, 1, '/Annots ['.$campo.' 0 R]'),
            $sig => '<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange '.$placeholder
                .' /Contents <'.str_repeat('0', 512).'> /M (D:20261113120000-03\'00\') /Name (Teste)'.$reference.' >>',
            $campo => '<< /Type /Annot /Subtype /Widget /FT /Sig /T (Assinatura1) /V '.$sig.' 0 R /F 132 /Rect [0 0 0 0] /P 3 0 R '.($opcoes['extraCampo'] ?? '').' >>',
        ];
        $pdf = self::incremento($base, $objetos);

        // ByteRange real: tudo menos o <...> de /Contents (mesmo tamanho do placeholder).
        $inicio = strlen(self::semFinal($base));
        $a = strpos($pdf, '/Contents <', $inicio) + strlen('/Contents ');
        $b = strpos($pdf, '>', $a) + 1;
        $real = sprintf('[0 %010d %010d %010d]', $a, $b, strlen($pdf) - $b);
        $pos = strpos($pdf, $placeholder, $inicio);

        return substr_replace($pdf, $real, $pos, strlen($placeholder));
    }

    public static function criptografado(): string
    {
        $objetos = self::paginasPadrao(1);
        $objetos[10] = '<< /Filter /Standard /V 1 /R 2 /O (x) /U (y) /P -4 >>';

        return self::documento($objetos, ['Root' => '1 0 R', 'Encrypt' => '10 0 R']);
    }

    /** Híbrido com /XRefStm que não aponta para xref stream (offset 15 = objeto 1): o leitor recusa. */
    public static function hibrido(): string
    {
        return self::documento(self::paginasPadrao(1), ['Root' => '1 0 R', 'XRefStm' => '15']);
    }

    /**
     * Híbrido válido como o do Word "Salvar como PDF" (13/11/2026): catálogo, /Pages e páginas num /ObjStm
     * achado só pelo /XRefStm; conteúdos, /ObjStm e xref stream na tabela clássica. $livres: a seção
     * clássica lista os objetos do /ObjStm como livres (Word) ou nem os lista. O /XRefStm também traz o
     * /ObjStm com offset falso (5), para conferir que a entrada em uso da seção clássica vence.
     */
    public static function hibridoValido(int $paginas = 2, bool $livres = true): string
    {
        $objetos = self::paginasPadrao($paginas);
        $emStm = range(1, 2 + $paginas);
        $out = self::CABECALHO;
        $offsets = [];
        foreach ($objetos as $num => $corpo) {
            if (! in_array($num, $emStm, true)) {
                $offsets[$num] = strlen($out);
                $out .= "$num 0 obj\n$corpo\nendobj\n";
            }
        }
        $stm = 3 + 2 * $paginas;
        $xs = $stm + 1;
        $size = $xs + 1;
        $cab = '';
        $corpo = '';
        foreach ($emStm as $num) {
            $cab .= $num.' '.strlen($corpo).' ';
            $corpo .= $objetos[$num]."\n";
        }
        $offsets[$stm] = strlen($out);
        $out .= "$stm 0 obj\n".self::stream('<< /Type /ObjStm /N '.count($emStm).' /First '.strlen($cab).' /Filter /FlateDecode >>', gzcompress($cab.$corpo))."\nendobj\n";
        $linhas = '';
        foreach ($emStm as $i => $num) {
            $linhas .= "\x02".pack('N', $stm).pack('n', $i);
        }
        $linhas .= "\x01".pack('N', 5).pack('n', 0);   // o /ObjStm, com offset falso
        $offsets[$xs] = strlen($out);
        $out .= "$xs 0 obj\n".self::stream('<< /Type /XRef /Size '.$size.' /W [1 4 2] /Index [1 '.count($emStm).' '.$stm.' 1] /Filter /FlateDecode >>', gzcompress($linhas))."\nendobj\n";

        $xref = strlen($out);
        $out .= "xref\n";
        if ($livres) {
            $out .= "0 $size\n";
            for ($n = 0; $n < $size; $n++) {
                $out .= isset($offsets[$n]) ? sprintf("%010d 00000 n\r\n", $offsets[$n]) : sprintf("%010d %05d f\r\n", 0, $n === 0 ? 65535 : 0);
            }
        } else {
            $out .= "0 1\n0000000000 65535 f\r\n";
            foreach (self::faixas(array_keys($offsets)) as [$ini, $qtd]) {
                $out .= "$ini $qtd\n";
                for ($n = $ini; $n < $ini + $qtd; $n++) {
                    $out .= sprintf("%010d 00000 n\r\n", $offsets[$n]);
                }
            }
        }

        return $out."trailer\n<< /Size $size /Root 1 0 R /XRefStm {$offsets[$xs]} >>\nstartxref\n$xref\n%%EOF\n";
    }

    // ------------------------------------------------------------------

    private static function semFinal(string $pdf): string
    {
        return str_ends_with($pdf, "\n") ? $pdf : $pdf."\n";
    }

    /** [offset do último startxref, formato, /Size, /Root] lidos por regex (só para o gerador). */
    private static function infoUltima(string $pdf): array
    {
        preg_match_all('/startxref\s+(\d+)/', $pdf, $m);
        $prev = (int) end($m[1]);
        $formato = substr($pdf, $prev, 4) === 'xref' ? 'classico' : 'comprimido';
        preg_match_all('/\/Size (\d+)/', $pdf, $s);
        preg_match_all('/\/Root (\d+ \d+ R)/', $pdf, $r);

        return [$prev, $formato, (int) end($s[1]), end($r[1])];
    }

    private static function secao(string $base, array $objetos, array $trailer, string $formato, array $opcoes, ?int $prev, int $sizeAnterior): string
    {
        $out = $base;
        $offsets = [];   // num => [tipo, campo2, campo3]
        $emStm = $formato === 'comprimido' ? array_values(array_intersect(array_keys($objetos), $opcoes['emObjStm'] ?? [])) : [];
        foreach ($objetos as $num => $corpo) {
            if (in_array($num, $emStm, true)) {
                continue;
            }
            $gen = $opcoes['geracoes'][$num] ?? 0;
            $offsets[$num] = [1, strlen($out), $gen];
            $out .= "$num $gen obj\n$corpo\nendobj\n";
        }
        $size = max($sizeAnterior, ($objetos ? max(array_keys($objetos)) : 0) + 1);

        if ($formato === 'classico') {
            $eol = $opcoes['eolXref'] ?? "\r\n";
            $xref = strlen($out);
            $out .= "xref\n";
            if ($prev === null) {
                $out .= "0 $size\n";
                for ($n = 0; $n < $size; $n++) {
                    $out .= isset($offsets[$n])
                        ? sprintf('%010d %05d n', $offsets[$n][1], $offsets[$n][2]).$eol
                        : sprintf('%010d %05d f', 0, $n === 0 ? 65535 : 0).$eol;
                }
            } else {
                foreach (self::faixas(array_keys($offsets)) as [$ini, $qtd]) {
                    $out .= "$ini $qtd\n";
                    for ($n = $ini; $n < $ini + $qtd; $n++) {
                        $out .= sprintf('%010d %05d n', $offsets[$n][1], $offsets[$n][2]).$eol;
                    }
                }
            }
            $dict = '<< /Size '.$size;
            foreach ($trailer as $k => $v) {
                $dict .= " /$k $v";
            }
            if ($prev !== null) {
                $dict .= " /Prev $prev";
            }

            return $out."trailer\n$dict >>\nstartxref\n$xref\n%%EOF\n";
        }

        // Comprimido: ObjStm (se houver) + xref stream.
        $proximo = $size;
        if ($emStm) {
            $stmNum = $proximo++;
            $cab = '';
            $corpo = '';
            foreach ($emStm as $i => $num) {
                $cab .= $num.' '.strlen($corpo).' ';
                $corpo .= $objetos[$num]."\n";
                $offsets[$num] = [2, $stmNum, $i];
            }
            $dados = gzcompress($cab.$corpo);
            $offsets[$stmNum] = [1, strlen($out), 0];
            $out .= "$stmNum 0 obj\n".self::stream('<< /Type /ObjStm /N '.count($emStm).' /First '.strlen($cab).' /Filter /FlateDecode >>', $dados)."\nendobj\n";
        }
        $xrefNum = $proximo++;
        $size = $proximo;
        $offsets[$xrefNum] = [1, strlen($out), 0];
        ksort($offsets);

        $nums = $prev === null ? range(0, $size - 1) : array_keys($offsets);
        $faixas = $prev === null ? [[0, $size]] : self::faixas($nums);
        $w0 = $opcoes['larguras'][0] ?? 1;   // 0: sem campo de tipo (todas as entradas são tipo 1)
        $largura = $w0 + 6;
        $linhas = '';
        $anterior = str_repeat("\0", $largura);
        foreach ($faixas as [$ini, $qtd]) {
            for ($n = $ini; $n < $ini + $qtd; $n++) {
                [$t, $c2, $c3] = $offsets[$n] ?? [0, 0, $n === 0 ? 65535 : 0];
                if ($w0 === 0 && $t === 2) {
                    throw new \InvalidArgumentException('Com /W [0 ...] não há objetos comprimidos.');
                }
                $linha = ($w0 ? chr($t) : '').pack('N', $c2).pack('n', $c3);
                $filtrada = chr(2);   // PNG "Up"
                for ($i = 0; $i < $largura; $i++) {
                    $filtrada .= chr((ord($linha[$i]) - ord($anterior[$i])) & 0xFF);
                }
                $linhas .= $filtrada;
                $anterior = $linha;
            }
        }
        $index = implode(' ', array_map(fn ($f) => $f[0].' '.$f[1], $faixas));
        $dict = '<< /Type /XRef /Size '.$size.' /W ['.$w0.' 4 2] /Index ['.$index.'] /Filter /FlateDecode'
            .' /DecodeParms << /Predictor 12 /Columns '.$largura.' >>';
        foreach ($trailer as $k => $v) {
            $dict .= " /$k $v";
        }
        if ($prev !== null) {
            $dict .= " /Prev $prev";
        }
        $xref = $offsets[$xrefNum][1];
        $out .= "$xrefNum 0 obj\n".self::stream($dict.' >>', gzcompress($linhas))."\nendobj\n";

        return $out."startxref\n$xref\n%%EOF\n";
    }

    /** Agrupa números em faixas contíguas [[início, quantidade], ...]. */
    private static function faixas(array $nums): array
    {
        sort($nums);
        $faixas = [];
        foreach ($nums as $n) {
            $ultimo = count($faixas) - 1;
            if ($ultimo >= 0 && $faixas[$ultimo][0] + $faixas[$ultimo][1] === $n) {
                $faixas[$ultimo][1]++;
            } else {
                $faixas[] = [$n, 1];
            }
        }

        return $faixas;
    }
}
