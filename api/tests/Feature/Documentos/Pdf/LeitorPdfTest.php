<?php

namespace Tests\Feature\Documentos\Pdf;

use App\Documentos\Pdf\LeitorPdf;
use App\Documentos\Pdf\PdfNaoSuportado;
use Dompdf\Dompdf;
use PHPUnit\Framework\TestCase;
use setasign\Fpdi\Fpdi;
use setasign\Fpdi\PdfParser\StreamReader;
use Tests\Support\PdfAssinadoFalso;

/** Assinatura no local definido, Task 1: leitor de PDF em PHP puro. */
class LeitorPdfTest extends TestCase
{
    public function test_le_tabela_classica(): void
    {
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::classico(2));

        $this->assertFalse($leitor->usaTabelaComprimida());
        $this->assertSame(2, $leitor->paginas());
        $this->assertSame([0.0, 0.0, 595.0, 842.0], $leitor->pagina(2)['mediaBox']);
        $this->assertSame([0.0, 0.0, 595.0, 842.0], $leitor->pagina(2)['cropBox']);
        $this->assertSame(0, $leitor->pagina(2)['rotacao']);
        $this->assertSame(4, $leitor->pagina(2)['num']);
        $this->assertSame(0, $leitor->pagina(2)['gen']);
        $this->assertSame('/Page', $leitor->pagina(2)['dict']['Type']);
        $this->assertSame(7, $leitor->tamanhoTabela());
        $this->assertSame(['__ref' => [1, 0]], $leitor->trailer()['Root']);
    }

    public function test_gerador_classico_e_aceito_pelo_fpdi(): void
    {
        // Conferência independente do gerador: offsets corretos para outro parser.
        $pdf = new Fpdi;
        $this->assertSame(2, $pdf->setSourceFile(StreamReader::createByString(GeradorPdfTeste::classico(2))));
    }

    public function test_le_tabela_comprimida_com_object_stream(): void
    {
        $bytes = GeradorPdfTeste::comprimido(3);
        $leitor = LeitorPdf::abrir($bytes);

        $this->assertTrue($leitor->usaTabelaComprimida());
        $this->assertSame(3, $leitor->paginas());
        $this->assertSame(5, $leitor->pagina(3)['num']);
        $this->assertSame([0.0, 0.0, 595.0, 842.0], $leitor->pagina(3)['mediaBox']);
        $this->assertSame(11, $leitor->tamanhoTabela());   // 1..8 + ObjStm 9 + XRef 10
        preg_match_all('/startxref\s+(\d+)/', $bytes, $m);
        $this->assertSame((int) end($m[1]), $leitor->ultimaTabela());
        $this->assertArrayNotHasKey('W', $leitor->trailer());
        $conteudo = $leitor->objeto(6);
        $this->assertSame('BT /F1 12 Tf 72 720 Td (Pagina 1) Tj ET', $conteudo['dados']);
    }

    public function test_tabela_classica_com_eol_de_um_espaco_e_comentarios(): void
    {
        foreach ([" \n", "\n", " \r"] as $eol) {
            $bytes = GeradorPdfTeste::classico(2, ['eolXref' => $eol, 'extraPai' => "% comentário\r\n"]);
            $this->assertSame(2, LeitorPdf::abrir($bytes)->paginas(), 'EOL '.json_encode($eol));
        }
    }

    public function test_heranca_de_mediabox_e_rotacao(): void
    {
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::classico(2, [
            'extraPai' => '/Rotate 90 /CropBox [-10 -10 700 400]',
            'extraPaginas' => [2 => '/Rotate -90 /MediaBox [0 0 300 500]'],
        ]));

        $p1 = $leitor->pagina(1);
        $this->assertSame(90, $p1['rotacao']);
        $this->assertSame([0.0, 0.0, 595.0, 842.0], $p1['mediaBox']);
        $this->assertSame([0.0, 0.0, 595.0, 400.0], $p1['cropBox']);   // limitado ao mediaBox

        $p2 = $leitor->pagina(2);
        $this->assertSame(270, $p2['rotacao']);
        $this->assertSame([0.0, 0.0, 300.0, 500.0], $p2['mediaBox']);
        $this->assertSame([0.0, 0.0, 300.0, 400.0], $p2['cropBox']);
    }

    public function test_rotacao_invalida_vira_zero_e_pagina_inexistente_recusa(): void
    {
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::classico(1, ['extraPaginas' => [1 => '/Rotate 45']]));
        $this->assertSame(0, $leitor->pagina(1)['rotacao']);

        $this->expectException(PdfNaoSuportado::class);
        $leitor->pagina(2);
    }

    public function test_segue_revisoes_incrementais(): void
    {
        foreach (['classico', 'comprimido'] as $formato) {
            $base = GeradorPdfTeste::$formato(2);
            $novo = GeradorPdfTeste::incremento($base, [
                4 => GeradorPdfTeste::corpoPagina(2, 2, '/MediaBox [0 0 300 300]'),
                20 => '<< /Teste (nova) >>',
            ]);
            $this->assertStringStartsWith($base, $novo);

            $leitor = LeitorPdf::abrir($novo);
            $this->assertSame($formato === 'comprimido', $leitor->usaTabelaComprimida());
            $this->assertSame([0.0, 0.0, 300.0, 300.0], $leitor->pagina(2)['mediaBox'], $formato);
            $this->assertSame([0.0, 0.0, 595.0, 842.0], $leitor->pagina(1)['mediaBox'], $formato);
            $this->assertSame(['Teste' => ['__str' => 'nova']], $leitor->objeto(20));
            $this->assertGreaterThanOrEqual(21, $leitor->tamanhoTabela());
            $this->assertGreaterThan(strlen($base) - 1, $leitor->ultimaTabela());
        }
    }

    public function test_detecta_docmdp_p1(): void
    {
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), true))->proibeAlteracoes());
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::comprimido(3), true, 3))->proibeAlteracoes());
    }

    public function test_assinatura_comum_nao_proibe(): void
    {
        $bytes = GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2));
        $leitor = LeitorPdf::abrir($bytes);
        $this->assertFalse($leitor->proibeAlteracoes());
        $this->assertFalse(LeitorPdf::abrir(GeradorPdfTeste::classico(2))->proibeAlteracoes());

        // A assinatura gerada é coerente: ByteRange cobre o arquivo todo menos o /Contents.
        $sig = $leitor->objeto(7);
        $this->assertSame('/Sig', $sig['Type']);
        [$zero, $tam1, $ini2, $tam2] = $sig['ByteRange'];
        $this->assertSame(0, $zero);
        $this->assertSame('<', $bytes[$tam1]);
        $this->assertSame('>', $bytes[$ini2 - 1]);
        $this->assertSame(strlen($bytes), $ini2 + $tam2);
        $this->assertSame(str_repeat("\0", 256), $sig['Contents']['__str']);
        $this->assertTrue($sig['Contents']['__hex']);
    }

    public function test_criptografado_e_hibrido_invalido_nao_suportados(): void
    {
        foreach ([
            'criptografado' => GeradorPdfTeste::criptografado(),
            'híbrido com /XRefStm inválido' => GeradorPdfTeste::hibrido(),
            'lixo' => 'isto não é um PDF',
            'cortado' => substr(GeradorPdfTeste::classico(2), 0, 200),
            'vazio' => '',
        ] as $caso => $bytes) {
            try {
                LeitorPdf::abrir($bytes);
                $this->fail("$caso deveria ser recusado");
            } catch (PdfNaoSuportado) {
                $this->addToAssertionCount(1);
            }
        }
    }

    public function test_le_pdf_do_dompdf_e_recusa_revisao_sem_tabela(): void
    {
        $d = new Dompdf;
        $d->loadHtml('<html><body><p>Página 1</p><div style="page-break-after: always"></div><p>Página 2</p></body></html>');
        $d->setPaper('A4', 'landscape');
        $d->render();
        $original = $d->output();

        $leitor = LeitorPdf::abrir($original);
        $this->assertSame(2, $leitor->paginas());
        $box = $leitor->pagina(1)['mediaBox'];
        $this->assertEqualsWithDelta(841.89, $box[2], 0.01);

        $ca = PdfAssinadoFalso::criarCadeia();
        $assinado = PdfAssinadoFalso::assinar($original, PdfAssinadoFalso::certificado($ca, 'FULANO DE TAL', '12345678909'));
        // O PdfAssinadoFalso grava a revisão sem tabela xref (startxref aponta para o objeto /Sig):
        // estrutura inválida, então o leitor recusa e o carimbo cai na reserva.
        $this->expectException(PdfNaoSuportado::class);
        LeitorPdf::abrir($assinado);
    }

    public function test_arquivo_cortado_ou_corrompido_so_lanca_pdf_nao_suportado(): void
    {
        $bytes = GeradorPdfTeste::assinado(GeradorPdfTeste::comprimido(3), true, 3);
        $tam = strlen($bytes);
        // Como no Laravel: aviso do PHP vira exceção (e o leitor tem de convertê-la em PdfNaoSuportado).
        set_error_handler(fn ($n, $msg) => throw new \ErrorException($msg, 0, $n));
        try {
            $this->percorrerVariantes($bytes, $tam);
        } finally {
            restore_error_handler();
        }
        $this->addToAssertionCount(1);
    }

    private function percorrerVariantes(string $bytes, int $tam): void
    {
        for ($corte = 0; $corte < $tam; $corte += 37) {
            foreach ([substr($bytes, 0, $corte), substr_replace($bytes, 'x', $corte, 1)] as $variante) {
                try {
                    $l = LeitorPdf::abrir($variante);
                    for ($p = 1; $p <= $l->paginas(); $p++) {
                        $l->pagina($p);
                    }
                    $l->proibeAlteracoes();
                    for ($n = 0; $n < $l->tamanhoTabela(); $n++) {
                        $l->objeto($n);
                    }
                } catch (PdfNaoSuportado) {
                    // esperado
                }
            }
        }
    }

    public function test_length_indireto_e_serializar_ida_e_volta(): void
    {
        $objetos = GeradorPdfTeste::paginasPadrao(1);
        $objetos[5] = "<< /Length 6 0 R >>\nstream\nABC\nDEF\nendstream";
        $objetos[6] = '7';
        $objetos[7] = '<< /Nome /A#20B /Lista [1 -2.5 0 true false null 3 0 R /R] /Texto (a\\(b\\)\\\\c'."\r\n".'d) '
            .'/Hex <00FF4> /Vazio << >> /VazioA [] /Sub << /X /Y >> /Real .5 >>';
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R']));

        $this->assertSame("ABC\nDEF", $leitor->objeto(5)['dados']);

        $v = $leitor->objeto(7);
        $this->assertSame('/A B', $v['Nome']);
        $this->assertSame([1, -2.5, 0, true, false, null, ['__ref' => [3, 0]], '/R'], $v['Lista']);
        $this->assertSame("a(b)\\c\nd", $v['Texto']['__str']);
        $this->assertSame("\x00\xFF\x40", $v['Hex']['__str']);
        $this->assertSame(0.5, $v['Real']);

        $serial = LeitorPdf::serializar($v);
        $objetos[8] = $serial;
        $outro = LeitorPdf::abrir(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R']));
        $this->assertEquals($v, $outro->objeto(8));
        $this->assertSame('<< >>', LeitorPdf::serializar($v['Vazio']));
        $this->assertSame('[]', LeitorPdf::serializar($v['VazioA']));
    }

    // ------------------------------------------------------------------ fix round 1

    /** PDF mínimo cuja única tabela é um xref stream (objeto 1) com o dicionário e os dados dados. */
    private static function xrefStreamCru(string $extra, string $dados): string
    {
        $cab = "%PDF-1.7\n";
        $obj = "1 0 obj\n<< /Type /XRef /Size 2 /Root 1 0 R $extra /Length ".strlen($dados)." >>\nstream\n$dados\nendstream\nendobj\n";

        return $cab.$obj."startxref\n".strlen($cab)."\n%%EOF\n";
    }

    /** ~1 GB de zeros comprimidos (≈1 MB), gerado em pedaços para não estourar a memória do teste. */
    private static function bombaDeflate(): string
    {
        static $bomba = null;
        if ($bomba === null) {
            $ctx = deflate_init(ZLIB_ENCODING_DEFLATE, ['level' => 9]);
            $pedaco = str_repeat("\0", 1 << 20);
            $bomba = '';
            for ($i = 0; $i < 1024; $i++) {
                $bomba .= deflate_add($ctx, $pedaco, ZLIB_NO_FLUSH);
            }
            $bomba .= deflate_add($ctx, '', ZLIB_FINISH);
        }

        return $bomba;
    }

    private function assertRecusa(string $bytes, string $caso): void
    {
        try {
            LeitorPdf::abrir($bytes);
            $this->fail("$caso deveria ser recusado");
        } catch (PdfNaoSuportado) {
            $this->addToAssertionCount(1);
        }
    }

    public function test_xref_stream_hostil_nao_esgota_memoria(): void
    {
        $antes = memory_get_peak_usage();
        $this->assertRecusa(self::xrefStreamCru('/W [0 0 0] /Index [0 100000000]', ''), 'W zerado');
        $this->assertRecusa(self::xrefStreamCru('/W [1 4 2] /Index [0 100000000]', str_repeat("\1", 7)), 'Index gigante');
        $this->assertRecusa(self::xrefStreamCru('/W [1 4 2] /Index [0 5]', str_repeat("\1", 35)), 'Index maior que /Size');
        $this->assertRecusa(self::xrefStreamCru(
            '/W [1 4 2] /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 200000000 >>',
            gzcompress(str_repeat("\0", 1000)),
        ), 'Columns gigante');
        $this->assertLessThan(32 * 1024 * 1024, memory_get_peak_usage() - $antes);
    }

    public function test_bomba_deflate_vira_pdf_nao_suportado(): void
    {
        $bomba = self::bombaDeflate();
        $this->assertLessThan(2 * 1024 * 1024, strlen($bomba));
        $antes = memory_get_peak_usage();

        $this->assertRecusa(self::xrefStreamCru('/W [1 4 2] /Filter /FlateDecode', $bomba), 'bomba no xref stream');

        // Num stream comum, a bomba fica crua (não decodificada) em vez de estourar a memória.
        $objetos = GeradorPdfTeste::paginasPadrao(1);
        $objetos[5] = GeradorPdfTeste::stream('<< /Filter /FlateDecode >>', $bomba);
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R']));
        $stream = $leitor->objeto(5);
        $this->assertFalse($stream['decodificado']);
        $this->assertSame($bomba, $stream['dados']);

        $this->assertLessThan(100 * 1024 * 1024, memory_get_peak_usage() - $antes);
    }

    public function test_chaves_numericas_e_com_sublinhado_ida_e_volta(): void
    {
        $objetos = GeradorPdfTeste::paginasPadrao(1);
        $objetos[5] = '<< /0 /A /1 /B >>';
        $objetos[6] = '<< /__ref /A /__dict 1 /__k0 /C /-3 /D /Tipo /Y >>';
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R']));

        $numericas = $leitor->objeto(5);
        $this->assertSame(['__k0' => '/A', '__k1' => '/B'], $numericas);
        $sublinhado = $leitor->objeto(6);
        $this->assertSame('/Y', $sublinhado['Tipo']);
        $this->assertArrayNotHasKey('__ref', $sublinhado);
        $this->assertArrayNotHasKey('__dict', $sublinhado);

        $this->assertSame('<< /0 /A /1 /B >>', LeitorPdf::serializar($numericas));
        $objetos[7] = LeitorPdf::serializar($sublinhado);
        $this->assertStringContainsString('/__ref /A', $objetos[7]);
        $outro = LeitorPdf::abrir(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R']));
        $this->assertSame($sublinhado, $outro->objeto(7));
    }

    public function test_geracao_maior_que_zero(): void
    {
        $objetos = GeradorPdfTeste::paginasPadrao(2);
        $objetos[2] = str_replace('4 0 R', '4 3 R', $objetos[2]);
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R'], 'classico', ['geracoes' => [4 => 3]]));

        $this->assertSame(3, $leitor->geracao(4));
        $this->assertSame(0, $leitor->geracao(3));
        $this->assertSame(3, $leitor->pagina(2)['gen']);
        $this->assertSame([0.0, 0.0, 595.0, 842.0], $leitor->pagina(2)['mediaBox']);

        // Referência com geração errada = objeto inexistente: a árvore de páginas fica quebrada.
        $quebrado = GeradorPdfTeste::paginasPadrao(2);
        $this->assertRecusa(GeradorPdfTeste::documento($quebrado, ['Root' => '1 0 R'], 'classico', ['geracoes' => [4 => 3]]), 'geração errada nos /Kids');

        // Compactado em ObjStm: geração 0.
        $this->assertSame(0, LeitorPdf::abrir(GeradorPdfTeste::comprimido(3))->geracao(3));
    }

    public function test_fieldmdp_e_lock_com_p1_proibem(): void
    {
        $fieldMdp = fn (string $p) => ['referencia' => ' /Reference [<< /Type /SigRef /TransformMethod /FieldMDP'
            .' /TransformParams << /Type /TransformParams /Action /All '.$p.' /V /1.2 >> >>]'];
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), false, null, $fieldMdp('/P 1')))->proibeAlteracoes());
        $this->assertFalse(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), false, null, $fieldMdp('')))->proibeAlteracoes());

        // FieldMDP: só P 1 proíbe (13/11/2026).
        $this->assertFalse(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), false, null, $fieldMdp('/P 2')))->proibeAlteracoes());

        // /Lock: P 1 ou 2 explícito proíbe; sem /P só trava campos (o Acrobat grava assim) e não proíbe; P 3 permite anotação.
        $lock = fn (string $p) => ['extraCampo' => '/Lock << /Type /SigFieldLock /Action /All '.$p.' >>'];
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), false, null, $lock('/P 1')))->proibeAlteracoes());
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), false, null, $lock('/P 2')))->proibeAlteracoes());
        $this->assertFalse(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), false, null, $lock('')))->proibeAlteracoes());
        $this->assertFalse(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), false, null, $lock('/P 3')))->proibeAlteracoes());
    }

    // ------------------------------------------------------------------ revisão final (13/11/2026)

    public function test_docmdp_p2_e_sem_p_proibem(): void
    {
        $docMdp = fn (string $p) => ['referencia' => ' /Reference [<< /Type /SigRef /TransformMethod /DocMDP'
            .' /TransformParams << /Type /TransformParams '.$p.' /V /1.2 >> >>]'];
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), true, null, $docMdp('/P 2')))->proibeAlteracoes());
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), true, null, $docMdp('')))->proibeAlteracoes());
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::comprimido(3), true, 3, $docMdp('/P 2')))->proibeAlteracoes());
        $this->assertFalse(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), true, null, $docMdp('/P 3')))->proibeAlteracoes());
        // DocMDP sem /TransformParams: a norma manda valer P 2, que proíbe.
        $semParams = ['referencia' => ' /Reference [<< /Type /SigRef /TransformMethod /DocMDP >>]'];
        $this->assertTrue(LeitorPdf::abrir(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), true, null, $semParams))->proibeAlteracoes());
    }

    public function test_le_pdf_hibrido(): void
    {
        // Com e sem os objetos do /ObjStm listados como livres na seção clássica (o Word lista).
        foreach ([true, false] as $livres) {
            $leitor = LeitorPdf::abrir(GeradorPdfTeste::hibridoValido(2, $livres));
            $this->assertFalse($leitor->usaTabelaComprimida());
            $this->assertSame(2, $leitor->paginas());
            $this->assertSame(4, $leitor->pagina(2)['num']);
            $this->assertSame('/Page', $leitor->pagina(2)['dict']['Type']);
            $this->assertSame([0.0, 0.0, 595.0, 842.0], $leitor->pagina(2)['mediaBox']);
            $this->assertSame('BT /F1 12 Tf 72 720 Td (Pagina 2) Tj ET', $leitor->objeto(6)['dados']);
            // O /XRefStm também lista o /ObjStm (7) com offset falso: a entrada em uso da seção clássica vence.
            $this->assertSame('/ObjStm', $leitor->objeto(7)['__stream']['Type']);
            $this->assertSame(['__ref' => [1, 0]], $leitor->trailer()['Root']);
        }

        // Revisão incremental clássica sobre o híbrido: a mais nova vence, as antigas seguem pelo /XRefStm.
        $base = GeradorPdfTeste::hibridoValido(2);
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::incremento($base, [4 => GeradorPdfTeste::corpoPagina(2, 2, '/MediaBox [0 0 300 300]')]));
        $this->assertSame([0.0, 0.0, 300.0, 300.0], $leitor->pagina(2)['mediaBox']);
        $this->assertSame([0.0, 0.0, 595.0, 842.0], $leitor->pagina(1)['mediaBox']);
    }

    public function test_muitos_object_streams_nao_esgotam_a_memoria(): void
    {
        // Como o gen.php da revisão: cada página no seu /ObjStm de ~1 MB descomprimido (arquivo de ~100 KB).
        $n = 80;
        $pad = str_repeat(' ', 1024 * 1024 - 128);   // abaixo do piso de 1 MB por stream
        $b = "%PDF-1.7\n";
        $off = [];
        $kids = implode(' ', array_map(fn ($i) => (3 + 2 * $i).' 0 R', range(0, $n - 1)));
        $off[1] = strlen($b);
        $b .= "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
        $off[2] = strlen($b);
        $b .= "2 0 obj\n<< /Type /Pages /Count $n /Kids [$kids] >>\nendobj\n";
        for ($i = 0; $i < $n; $i++) {
            [$p, $s] = [3 + 2 * $i, 4 + 2 * $i];
            $cab = "$p 0 ";
            $dados = gzcompress($cab.'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>'.$pad, 1);
            $off[$s] = strlen($b);
            $b .= "$s 0 obj\n<< /Type /ObjStm /N 1 /First ".strlen($cab).' /Filter /FlateDecode /Length '.strlen($dados)." >>\nstream\n$dados\nendstream\nendobj\n";
        }
        $size = 4 + 2 * $n;
        $linhas = '';
        for ($k = 0; $k < $size; $k++) {
            $linhas .= match (true) {
                $k === 0 => pack('CNn', 0, 0, 65535),
                isset($off[$k]) => pack('CNn', 1, $off[$k], 0),
                $k === $size - 1 => pack('CNn', 1, strlen($b), 0),
                default => pack('CNn', 2, $k + 1, 0),
            };
        }
        $x = gzcompress($linhas);
        $xo = strlen($b);
        $b .= ($size - 1)." 0 obj\n<< /Type /XRef /Size $size /W [1 4 2] /Root 1 0 R /Filter /FlateDecode /Length ".strlen($x)
            ." >>\nstream\n$x\nendstream\nendobj\nstartxref\n$xo\n%%EOF\n";
        $this->assertLessThan(1024 * 1024, strlen($b));

        $this->assertRecusa($b, 'muitos /ObjStm de 1 MB');
    }

    public function test_tetos_de_paginas_e_de_entradas(): void
    {
        // 5001 páginas → recusa.
        $n = 5001;
        $b = "%PDF-1.4\n";
        $o = [1 => strlen($b)];
        $b .= "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
        $o[2] = strlen($b);
        $b .= "2 0 obj\n<< /Type /Pages /Count $n /MediaBox [0 0 612 792] /Kids [".implode(' ', array_map(fn ($i) => ($i + 3).' 0 R', range(0, $n - 1)))."] >>\nendobj\n";
        for ($i = 0; $i < $n; $i++) {
            $o[3 + $i] = strlen($b);
            $b .= (3 + $i)." 0 obj\n<< /Type /Page /Parent 2 0 R >>\nendobj\n";
        }
        $size = 3 + $n;
        $x = strlen($b);
        $b .= "xref\n0 $size\n0000000000 65535 f\r\n";
        for ($k = 1; $k < $size; $k++) {
            $b .= sprintf("%010d 00000 n\r\n", $o[$k]);
        }
        $this->assertRecusa($b."trailer\n<< /Size $size /Root 1 0 R >>\nstartxref\n$x\n%%EOF\n", '5001 páginas');

        // PDF válido de 1 página cujo xref stream lista 1 000 001 entradas (as 5 reais + lixo pseudoaleatório,
        // que não comprime e assim passa da razão máxima do Flate; /W [1 2 0] = 3 MB) → recusa. Com 1 000 000
        // abre (conferido à mão: ~18 MB de pico com as entradas codificadas em inteiro).
        $total = 1_000_001;
        $b = "%PDF-1.7\n";
        $o = [1 => strlen($b)];
        $b .= "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n";
        $o[2] = strlen($b);
        $b .= "2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n";
        $o[3] = strlen($b);
        $b .= "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n";
        $o[4] = strlen($b);
        $linhas = "\0\0\0";
        for ($k = 1; $k <= 4; $k++) {
            $linhas .= "\x01".pack('n', $o[$k]);
        }
        for ($i = 0; strlen($linhas) < 3 * $total; $i++) {
            $linhas .= hash('sha512', (string) $i, true);
        }
        $x = gzcompress(substr($linhas, 0, 3 * $total));
        unset($linhas);
        $b .= "4 0 obj\n<< /Type /XRef /Size $total /W [1 2 0] /Root 1 0 R /Filter /FlateDecode /Length ".strlen($x)
            ." >>\nstream\n$x\nendstream\nendobj\nstartxref\n{$o[4]}\n%%EOF\n";
        $this->assertRecusa($b, '1 000 001 entradas');
    }

    public function test_xref_stream_sem_campo_de_tipo(): void
    {
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::documento(GeradorPdfTeste::paginasPadrao(2), ['Root' => '1 0 R'], 'comprimido', ['larguras' => [0, 4, 2]]));

        $this->assertTrue($leitor->usaTabelaComprimida());
        $this->assertSame(2, $leitor->paginas());
        $this->assertSame([0.0, 0.0, 595.0, 842.0], $leitor->pagina(2)['mediaBox']);
    }

    public function test_length_indireto_dentro_de_object_stream(): void
    {
        $objetos = GeradorPdfTeste::paginasPadrao(1);
        $objetos[5] = "<< /Length 6 0 R >>\nstream\nABC\nDEF\nendstream";
        $objetos[6] = '7';
        $leitor = LeitorPdf::abrir(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R'], 'comprimido', ['emObjStm' => [1, 2, 3, 6]]));

        $this->assertTrue($leitor->usaTabelaComprimida());
        $this->assertSame("ABC\nDEF", $leitor->objeto(5)['dados']);
        $this->assertTrue($leitor->objeto(5)['decodificado']);
    }
}
