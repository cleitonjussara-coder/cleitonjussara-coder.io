<?php

namespace Tests\Feature\Documentos\Pdf;

use App\Documentos\Pdf\CarimboIncremental;
use App\Documentos\Pdf\LeitorPdf;
use setasign\Fpdi\Fpdi;
use setasign\Fpdi\PdfParser\StreamReader;
use Tests\TestCase;

/** Assinatura no local definido, Task 2: carimbo como atualização incremental do PDF. */
class CarimboIncrementalTest extends TestCase
{
    private const DADOS = ['nome' => 'José Conceição', 'cpf' => '123.***.***-45', 'data' => '13/11/2026 14:30'];

    /** 60 mm, 30 mm e 10 mm em pontos (rodapé padrão). */
    private const L = 60 * 72 / 25.4;

    private const A = 30 * 72 / 25.4;

    private const M = 10 * 72 / 25.4;

    public static function desenho(bool $alfa = true): string
    {
        $im = imagecreatetruecolor(300, 100);
        if ($alfa) {
            imagealphablending($im, false);
            imagesavealpha($im, true);
            imagefill($im, 0, 0, imagecolorallocatealpha($im, 255, 255, 255, 127));
        } else {
            imagefill($im, 0, 0, imagecolorallocate($im, 255, 255, 255));
        }
        imagesetthickness($im, 4);
        imageline($im, 10, 80, 290, 20, imagecolorallocate($im, 0, 0, 120));
        ob_start();
        imagepng($im);

        return (string) ob_get_clean();
    }

    private function carimbar(string $pdf, ?array $local, bool $alfa = true): ?string
    {
        return CarimboIncremental::carimbar($pdf, self::desenho($alfa), self::DADOS, $local);
    }

    /** Anotações /Stamp da página n do resultado. */
    private function carimbos(LeitorPdf $leitor, int $n): array
    {
        $annots = $leitor->pagina($n)['dict']['Annots'] ?? [];
        if (isset($annots['__ref'])) {
            $annots = $leitor->objeto($annots['__ref'][0]);
        }
        $saida = [];
        foreach ($annots as $ref) {
            $a = isset($ref['__ref']) ? $leitor->objeto($ref['__ref'][0]) : $ref;
            if (($a['Subtype'] ?? null) === '/Stamp') {
                $saida[] = $a;
            }
        }

        return $saida;
    }

    private function assertRect(array $esperado, array $rect): void
    {
        foreach ($esperado as $i => $v) {
            $this->assertEqualsWithDelta($v, $rect[$i], 0.5, 'Rect['.$i.'] = '.json_encode($rect));
        }
    }

    public function test_bytes_do_original_ficam_intactos(): void
    {
        foreach ([GeradorPdfTeste::classico(2), GeradorPdfTeste::comprimido(3)] as $orig) {
            $res = $this->carimbar($orig, ['pagina' => 1, 'x' => .1, 'y' => .1, 'largura' => .3, 'altura' => .1]);
            $this->assertNotNull($res);
            $this->assertGreaterThan(strlen($orig), strlen($res));
            $this->assertSame($orig, substr($res, 0, strlen($orig)));
            $this->assertStringEndsWith("%%EOF\n", $res);
        }
    }

    public function test_resultado_reabre_e_tem_o_carimbo(): void
    {
        foreach (['classico' => GeradorPdfTeste::classico(2), 'comprimido' => GeradorPdfTeste::comprimido(3)] as $tipo => $orig) {
            $antes = LeitorPdf::abrir($orig);
            $res = $this->carimbar($orig, ['pagina' => 2, 'x' => .5, 'y' => .5, 'largura' => .4, 'altura' => .1]);
            $leitor = LeitorPdf::abrir($res);

            $this->assertSame($tipo === 'comprimido', $leitor->usaTabelaComprimida(), $tipo);
            $this->assertSame($antes->paginas(), $leitor->paginas());
            $this->assertGreaterThan($antes->tamanhoTabela(), $leitor->tamanhoTabela());
            $this->assertSame(strlen($orig) <= $leitor->ultimaTabela(), true);
            $this->assertSame($antes->pagina(2)['num'], $leitor->pagina(2)['num']);
            $this->assertSame($this->carimbos($antes, 1), $this->carimbos($leitor, 1), 'página 1 intacta');

            $stamps = $this->carimbos($leitor, 2);
            $this->assertCount(1, $stamps, $tipo);
            $s = $stamps[0];
            $crop = $leitor->pagina(2)['cropBox'];
            $this->assertGreaterThanOrEqual($crop[0], $s['Rect'][0]);
            $this->assertGreaterThanOrEqual($crop[1], $s['Rect'][1]);
            $this->assertLessThanOrEqual($crop[2], $s['Rect'][2]);
            $this->assertLessThanOrEqual($crop[3], $s['Rect'][3]);
            $this->assertSame(132, $s['F']);   // Print + Locked (13/11/2026)
            $this->assertSame(['__ref' => [$leitor->pagina(2)['num'], 0]], $s['P']);
            $this->assertStringStartsWith('assinatura-app-', $s['NM']['__str']);

            // Aparência: form XObject com imagem (+ SMask) e as 3 linhas em Helvetica WinAnsi.
            $form = $leitor->objeto($s['AP']['N']['__ref'][0]);
            $this->assertSame('/Form', $form['__stream']['Subtype']);
            $this->assertTrue($form['decodificado']);
            $res2 = $form['__stream']['Resources'];
            $fonte = $leitor->objeto($res2['Font']['F1']['__ref'][0]);
            $this->assertSame('/Helvetica', $fonte['BaseFont']);
            $this->assertSame('/WinAnsiEncoding', $fonte['Encoding']);
            $img = $leitor->objeto($res2['XObject']['Im0']['__ref'][0]);
            $this->assertSame('/Image', $img['__stream']['Subtype']);
            $this->assertSame('/DeviceRGB', $img['__stream']['ColorSpace']);
            $this->assertSame(300 * 100 * 3, strlen($img['dados']));
            $smask = $leitor->objeto($img['__stream']['SMask']['__ref'][0]);
            $this->assertSame('/DeviceGray', $smask['__stream']['ColorSpace']);
            $this->assertSame(300 * 100, strlen($smask['dados']));
            $this->assertSame("\x00", $smask['dados'][0], 'fundo transparente');

            $conteudo = $form['dados'];
            $this->assertStringContainsString('/Im0 Do', $conteudo);
            $this->assertStringContainsString("(Jos\xE9 Concei\xE7\xE3o) Tj", $conteudo);
            $this->assertStringContainsString('(CPF 123.***.***-45) Tj', $conteudo);
            $this->assertStringContainsString('(Assinado pelo app em 13/11/2026 14:30) Tj', $conteudo);
        }
    }

    public function test_local_marcado_vira_rect_certo(): void
    {
        $leitor = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::classico(2), ['pagina' => 1, 'x' => .1, 'y' => .8, 'largura' => .4, 'altura' => .1]));
        $s = $this->carimbos($leitor, 1)[0];

        $this->assertRect([59.5, 84.2, 297.5, 168.4], $s['Rect']);
        $form = $leitor->objeto($s['AP']['N']['__ref'][0])['__stream'];
        $this->assertRect([0, 0, 238, 84.2], $form['BBox']);
        $this->assertSame([1, 0, 0, 1, 0, 0], $form['Matrix']);

        // Valores como texto (vindos do banco) valem igual.
        $leitor = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::classico(2), ['pagina' => '1', 'x' => '0.1', 'y' => '0.8', 'largura' => '0.4', 'altura' => '0.1']));
        $this->assertRect([59.5, 84.2, 297.5, 168.4], $this->carimbos($leitor, 1)[0]['Rect']);
    }

    public function test_rotacao_90_fica_em_pe(): void
    {
        // Página 595x842 com /Rotate 90: na tela ela fica 842 de largura por 595 de altura.
        $orig = GeradorPdfTeste::classico(1, ['extraPaginas' => [1 => '/Rotate 90']]);
        $leitor = LeitorPdf::abrir($this->carimbar($orig, ['pagina' => 1, 'x' => .1, 'y' => .2, 'largura' => .3, 'altura' => .2]));
        $s = $this->carimbos($leitor, 1)[0];

        // Tela → espaço do usuário (rotação inversa): x da tela = +Y, y da tela (para baixo) = +X.
        $this->assertRect([119, 84.2, 238, 336.8], $s['Rect']);
        $form = $leitor->objeto($s['AP']['N']['__ref'][0])['__stream'];
        // BBox em pé, do tamanho que aparece na tela (0,3 × 842 por 0,2 × 595).
        $this->assertRect([0, 0, 252.6, 119], $form['BBox']);
        // Girada 90° no sentido anti-horário, compensando o giro horário que o leitor aplica à página.
        $this->assertSame([0, 1, -1, 0], array_slice($form['Matrix'], 0, 4));
        $this->assertEqualsWithDelta(119, $form['Matrix'][4], 0.5);
        $this->assertEqualsWithDelta(0, $form['Matrix'][5], 0.5);

        // 180 e 270: mesmo canto da tela vai para o canto oposto/girado do espaço do usuário.
        $l180 = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::classico(1, ['extraPaginas' => [1 => '/Rotate 180']]), ['pagina' => 1, 'x' => .1, 'y' => .8, 'largura' => .4, 'altura' => .1]));
        $s180 = $this->carimbos($l180, 1)[0];
        $this->assertRect([297.5, 673.6, 535.5, 757.8], $s180['Rect']);
        $this->assertSame([-1, 0, 0, -1], array_slice($l180->objeto($s180['AP']['N']['__ref'][0])['__stream']['Matrix'], 0, 4));

        $l270 = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::classico(1, ['extraPaginas' => [1 => '/Rotate 270']]), ['pagina' => 1, 'x' => .1, 'y' => .2, 'largura' => .3, 'altura' => .2]));
        $s270 = $this->carimbos($l270, 1)[0];
        $this->assertRect([357, 505.2, 476, 757.8], $s270['Rect']);
        $this->assertSame([0, -1, 1, 0], array_slice($l270->objeto($s270['AP']['N']['__ref'][0])['__stream']['Matrix'], 0, 4));
    }

    public function test_annots_existentes_preservadas(): void
    {
        $nota = '<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /Contents (nota) >>';

        // Array direto na página.
        $objetos = GeradorPdfTeste::paginasPadrao(1, ['extraPaginas' => [1 => '/Annots [5 0 R] /Rotate 0']]);
        $objetos[5] = $nota;
        $leitor = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R']), null));
        $dict = $leitor->pagina(1)['dict'];
        $this->assertSame(['__ref' => [5, 0]], $dict['Annots'][0]);
        $this->assertCount(2, $dict['Annots']);
        $this->assertSame(0, $dict['Rotate'], 'demais chaves da página preservadas');
        $this->assertSame(['__ref' => [4, 0]], $dict['Contents']);
        $this->assertCount(1, $this->carimbos($leitor, 1));

        // Referência indireta compartilhada por duas páginas: só a página carimbada ganha um array
        // direto próprio (entradas antigas + carimbo); o array compartilhado e a outra página não mudam.
        $objetos = GeradorPdfTeste::paginasPadrao(2, ['extraPaginas' => [1 => '/Annots 8 0 R', 2 => '/Annots 8 0 R']]);
        $objetos[7] = $nota;
        $objetos[8] = '[7 0 R]';
        $orig = GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R']);
        $res = $this->carimbar($orig, ['pagina' => 1, 'x' => .1, 'y' => .1, 'largura' => .3, 'altura' => .1]);
        $leitor = LeitorPdf::abrir($res);
        $dict1 = $leitor->pagina(1)['dict'];
        $this->assertCount(2, $dict1['Annots']);
        $this->assertSame(['__ref' => [7, 0]], $dict1['Annots'][0]);
        $this->assertCount(1, $this->carimbos($leitor, 1));
        $this->assertSame(['__ref' => [8, 0]], $leitor->pagina(2)['dict']['Annots']);
        $this->assertSame([['__ref' => [7, 0]]], $leitor->objeto(8));
        $this->assertCount(0, $this->carimbos($leitor, 2));
        $incremento = substr($res, strlen($orig));
        $this->assertStringNotContainsString("\n8 0 obj", $incremento, 'array compartilhado não reescrito');
        $this->assertStringNotContainsString("\n4 0 obj", $incremento, 'outra página não reescrita');

        // Referência com geração errada não resolve: só o carimbo no array novo.
        $objetos = GeradorPdfTeste::paginasPadrao(1, ['extraPaginas' => [1 => '/Annots 6 3 R']]);
        $objetos[5] = $nota;
        $objetos[6] = '[5 0 R]';
        $leitor = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R']), null));
        $this->assertCount(1, $leitor->pagina(1)['dict']['Annots']);
        $this->assertCount(1, $this->carimbos($leitor, 1));
    }

    public function test_geracao_atual_do_objeto_redefinido(): void
    {
        $objetos = GeradorPdfTeste::paginasPadrao(1);
        $objetos[2] = str_replace('3 0 R', '3 2 R', $objetos[2]);
        $orig = GeradorPdfTeste::documento($objetos, ['Root' => '1 0 R'], 'classico', ['geracoes' => [3 => 2]]);
        $res = $this->carimbar($orig, null);
        $this->assertStringContainsString("\n3 2 obj\n", substr($res, strlen($orig)));
        $leitor = LeitorPdf::abrir($res);
        $this->assertSame(2, $leitor->pagina(1)['gen']);
        $this->assertCount(1, $this->carimbos($leitor, 1));
        $this->assertSame(['__ref' => [3, 2]], $this->carimbos($leitor, 1)[0]['P']);
    }

    public function test_docmdp_p1_devolve_null(): void
    {
        $this->assertNull($this->carimbar(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), true), null));
        $this->assertNull($this->carimbar(GeradorPdfTeste::assinado(GeradorPdfTeste::comprimido(3), true, 3), null));
        $this->assertNull($this->carimbar(GeradorPdfTeste::criptografado(), null));
        $this->assertNull($this->carimbar(GeradorPdfTeste::hibrido(), null));   // /XRefStm inválido
        $this->assertNull($this->carimbar('isto não é PDF', null));
        $this->assertNull(CarimboIncremental::carimbar(GeradorPdfTeste::classico(1), 'nao e png', self::DADOS, null));
    }

    public function test_assinatura_anterior_mantem_byterange(): void
    {
        foreach ([GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2)), GeradorPdfTeste::assinado(GeradorPdfTeste::comprimido(3), false, 3)] as $assinado) {
            preg_match('/\/ByteRange \[(\d+) (\d+) (\d+) (\d+)\]/', $assinado, $m);
            [, $a, $b, $c, $d] = array_map('intval', $m);
            $this->assertSame(strlen($assinado), $c + $d, 'assinatura cobre o arquivo todo');

            // Carimbo na página 1, que já tem o widget da assinatura em /Annots.
            $res = $this->carimbar($assinado, ['pagina' => 1, 'x' => .55, 'y' => .85, 'largura' => .4, 'altura' => .1]);
            $this->assertNotNull($res);
            $this->assertSame(substr($assinado, $a, $b), substr($res, $a, $b));
            $this->assertSame(substr($assinado, $c, $d), substr($res, $c, $d));

            $leitor = LeitorPdf::abrir($res);
            $annots = $leitor->pagina(1)['dict']['Annots'];
            $this->assertCount(2, $annots);
            $widget = $leitor->objeto($annots[0]['__ref'][0]);
            $this->assertSame('/Sig', $widget['FT']);
            $this->assertCount(1, $this->carimbos($leitor, 1));
            $this->assertFalse($leitor->proibeAlteracoes());
        }
    }

    public function test_reabre_no_fpdi_quando_classico(): void
    {
        $res = $this->carimbar(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2)), ['pagina' => 2, 'x' => .1, 'y' => .1, 'largura' => .5, 'altura' => .2], false);
        $pdf = new Fpdi;
        $this->assertSame(2, $pdf->setSourceFile(StreamReader::createByString($res)));
        $pdf->AddPage();
        $pdf->useTemplate($pdf->importPage(2));
        $this->assertStringStartsWith('%PDF', $pdf->Output('S'));
    }

    public function test_desenho_sem_alfa_usa_branco_como_transparente(): void
    {
        $leitor = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::classico(1), null, false));
        $s = $this->carimbos($leitor, 1)[0];
        $form = $leitor->objeto($s['AP']['N']['__ref'][0]);
        $img = $leitor->objeto($form['__stream']['Resources']['XObject']['Im0']['__ref'][0]);
        $smask = $leitor->objeto($img['__stream']['SMask']['__ref'][0])['dados'];
        $this->assertSame("\x00", $smask[0], 'branco vira transparente');
        $this->assertStringContainsString("\xFF", $smask, 'traço fica opaco');
    }

    public function test_local_invalido_cai_no_rodape(): void
    {
        $esperado = [595 - self::M - self::L, self::M, 595 - self::M, self::M + self::A];
        foreach ([
            null,
            ['pagina' => 9, 'x' => .1, 'y' => .1, 'largura' => .2, 'altura' => .1],
            ['pagina' => 1, 'x' => .9, 'y' => .1, 'largura' => .4, 'altura' => .1],
            ['pagina' => 1, 'x' => -.1, 'y' => .1, 'largura' => .4, 'altura' => .1],
            ['pagina' => 1, 'x' => .1, 'y' => .1, 'largura' => 0, 'altura' => .1],
            ['pagina' => 1, 'x' => 'a', 'y' => .1, 'largura' => .2, 'altura' => .1],
            ['pagina' => 1],
        ] as $local) {
            $leitor = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::classico(2), $local));
            $this->assertCount(0, $this->carimbos($leitor, 1), json_encode($local));
            $s = $this->carimbos($leitor, 2);
            $this->assertCount(1, $s, json_encode($local));
            $this->assertRect($esperado, $s[0]['Rect']);
        }

        // Página deitada (/Rotate 90): rodapé direito como aparece na tela.
        $leitor = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::classico(1, ['extraPaginas' => [1 => '/Rotate 90']]), null));
        $s = $this->carimbos($leitor, 1)[0];
        // Na tela: 842 x 595; canto inferior direito → user X perto de 595 (baixo da tela), Y perto de 842 (direita).
        $this->assertRect([595 - self::M - self::A, 842 - self::M - self::L, 595 - self::M, 842 - self::M], $s['Rect']);
    }

    public function test_texto_longo_diminui_a_fonte_e_fica_no_retangulo(): void
    {
        $dados = ['nome' => str_repeat('Maria Aparecida dos Santos ', 6), 'cpf' => '987.***.***-10', 'data' => '13/11/2026 09:05'];
        $res = CarimboIncremental::carimbar(GeradorPdfTeste::classico(1), self::desenho(), $dados, ['pagina' => 1, 'x' => .1, 'y' => .1, 'largura' => .2, 'altura' => .05]);
        $leitor = LeitorPdf::abrir($res);
        $s = $this->carimbos($leitor, 1)[0];
        $form = $leitor->objeto($s['AP']['N']['__ref'][0]);
        $largura = $form['__stream']['BBox'][2];
        preg_match_all('/\/F1 ([\d.]+) Tf/', $form['dados'], $tf);
        preg_match_all('/([\d.]+) ([\d.]+) Td/', $form['dados'], $td);
        $this->assertNotEmpty($tf[1]);
        $tamanho = (float) $tf[1][0];
        // 27 × 6 caracteres de nome com largura média > 0,4 em: a fonte tem de ter caído bem.
        $this->assertLessThan(3, $tamanho);
        foreach ($td[1] as $x) {
            $this->assertGreaterThanOrEqual(0, (float) $x);
        }
        $this->assertLessThanOrEqual($largura, (float) max($td[1]) + 0.0001);
    }

    public function test_segundo_carimbo_sobre_o_primeiro(): void
    {
        foreach ([GeradorPdfTeste::classico(2), GeradorPdfTeste::comprimido(3)] as $orig) {
            $um = $this->carimbar($orig, ['pagina' => 1, 'x' => .1, 'y' => .1, 'largura' => .3, 'altura' => .1]);
            $dois = $this->carimbar($um, ['pagina' => 1, 'x' => .5, 'y' => .5, 'largura' => .3, 'altura' => .1]);
            $this->assertNotNull($dois);
            $this->assertSame($um, substr($dois, 0, strlen($um)));
            $this->assertCount(2, $this->carimbos(LeitorPdf::abrir($dois), 1));
        }
    }

    public function test_size_subestimado_nao_sobrescreve_objetos(): void
    {
        $orig0 = GeradorPdfTeste::classico(3);   // objetos 1..8, /Size 9
        foreach (['/Size 6', '/Size 5'] as $size) {
            $orig = str_replace('/Size 9', $size, $orig0);
            $this->assertStringContainsString($size.' ', $orig);
            $antes = LeitorPdf::abrir($orig);
            $this->assertSame(8, $antes->maiorNumero());
            $res = $this->carimbar($orig, ['pagina' => 2, 'x' => .1, 'y' => .1, 'largura' => .3, 'altura' => .1]);
            // Recusar seria aceitável; sobrescrever nunca. Hoje carimba com números a partir de 9.
            $this->assertNotNull($res, $size);
            $depois = LeitorPdf::abrir($res);
            for ($n = 1; $n <= 8; $n++) {
                $a = $antes->objeto($n);
                $b = $depois->objeto($n);
                if ($n === 4) {   // página carimbada: tudo igual menos /Annots
                    unset($b['Annots']);
                }
                $this->assertEquals($a, $b, "objeto $n com $size");
            }
            $this->assertCount(1, $this->carimbos($depois, 2));
            preg_match_all('/\n(\d+) 0 obj/', substr($res, strlen($orig)), $m);
            $novos = array_map('intval', $m[1]);
            $this->assertSame($novos, array_unique($novos));
            foreach ($novos as $num) {
                $this->assertTrue($num === 4 || $num >= 9, "número $num reaproveitado com $size");
            }
        }
    }

    public function test_cropbox_diferente_da_mediabox_com_rotacao_90(): void
    {
        // CropBox [50 100 545 742] (495 x 642) girada 90: na tela 642 de largura por 495 de altura.
        $orig = GeradorPdfTeste::classico(1, ['extraPaginas' => [1 => '/CropBox [50 100 545 742] /Rotate 90']]);
        $leitor = LeitorPdf::abrir($this->carimbar($orig, ['pagina' => 1, 'x' => .1, 'y' => .2, 'largura' => .3, 'altura' => .2]));
        $s = $this->carimbos($leitor, 1)[0];
        $this->assertRect([149, 164.2, 248, 356.8], $s['Rect']);
        $form = $leitor->objeto($s['AP']['N']['__ref'][0])['__stream'];
        $this->assertRect([0, 0, 192.6, 99], $form['BBox']);
        $this->assertSame([0, 1, -1, 0], array_slice($form['Matrix'], 0, 4));
        $this->assertEqualsWithDelta(99, $form['Matrix'][4], 0.5);
    }

    public function test_rodape_padrao_tem_fonte_legivel(): void
    {
        $leitor = LeitorPdf::abrir($this->carimbar(GeradorPdfTeste::classico(1), null));
        $form = $leitor->objeto($this->carimbos($leitor, 1)[0]['AP']['N']['__ref'][0]);
        preg_match('/\/F1 ([\d.]+) Tf/', $form['dados'], $tf);
        $this->assertGreaterThanOrEqual(7, (float) $tf[1]);
    }

    public function test_desenho_gigante_e_recusado(): void
    {
        // Só o cabeçalho de um PNG 2100 x 2000 (4,2 milhões de pixels): a guarda lê o tamanho antes de
        // decodificar, então o teste não precisa alocar a imagem (a suíte roda perto do memory_limit).
        $chunk = fn (string $tipo, string $dados) => pack('N', strlen($dados)).$tipo.$dados.pack('N', crc32($tipo.$dados));
        $png = "\x89PNG\r\n\x1a\n".$chunk('IHDR', pack('NN', 2100, 2000)."\x08\x06\x00\x00\x00")
            .$chunk('IDAT', gzcompress("\x00\x00\x00\x00\x00")).$chunk('IEND', '');
        $this->assertSame([2100, 2000], array_slice(getimagesizefromstring($png), 0, 2));
        $this->assertNull(CarimboIncremental::carimbar(GeradorPdfTeste::classico(1), $png, self::DADOS, null));
    }

    public function test_canvas_sem_alfa_borda_suavizada(): void
    {
        $im = imagecreatetruecolor(4, 1);
        foreach ([[255, 255, 255], [128, 128, 128], [0, 0, 0], [200, 220, 100]] as $x => [$r, $g, $b]) {
            imagesetpixel($im, $x, 0, imagecolorallocate($im, $r, $g, $b));
        }
        ob_start();
        imagepng($im);
        $leitor = LeitorPdf::abrir(CarimboIncremental::carimbar(GeradorPdfTeste::classico(1), (string) ob_get_clean(), self::DADOS, null));
        $form = $leitor->objeto($this->carimbos($leitor, 1)[0]['AP']['N']['__ref'][0]);
        $img = $leitor->objeto($form['__stream']['Resources']['XObject']['Im0']['__ref'][0]);
        // Onde há traço (alfa > 0) o RGB vira a cor mais escura do desenho (aqui o preto): a borda não clareia (13/11/2026).
        $this->assertSame("\xFF\xFF\xFF\x00\x00\x00\x00\x00\x00\x00\x00\x00", $img['dados']);
        $smask = $leitor->objeto($img['__stream']['SMask']['__ref'][0])['dados'];
        $this->assertSame("\x00\x7F\xFF\x9B", $smask);   // 255 - min(r,g,b)
    }

    // ------------------------------------------------------------------ revisão final (13/11/2026)

    public function test_docmdp_p2_ou_sem_p_devolve_null(): void
    {
        foreach (['/P 2', ''] as $p) {
            $opcoes = ['referencia' => ' /Reference [<< /Type /SigRef /TransformMethod /DocMDP /TransformParams << /Type /TransformParams '.$p.' /V /1.2 >> >>]'];
            $this->assertNull($this->carimbar(GeradorPdfTeste::assinado(GeradorPdfTeste::classico(2), true, null, $opcoes), null), $p);
        }
    }

    public function test_hibrido_recebe_incremento_com_tabela_classica(): void
    {
        foreach ([true, false] as $livres) {
            $orig = GeradorPdfTeste::hibridoValido(2, $livres);
            $res = $this->carimbar($orig, ['pagina' => 2, 'x' => .1, 'y' => .1, 'largura' => .3, 'altura' => .1]);
            $this->assertNotNull($res);
            $this->assertSame($orig, substr($res, 0, strlen($orig)));

            preg_match_all('/startxref\s+(\d+)/', $res, $m);
            $ultima = (int) end($m[1]);
            $this->assertSame('xref', substr($res, $ultima, 4), 'incremento com tabela clássica');
            $this->assertStringNotContainsString('/XRefStm', substr($res, strlen($orig)));
            preg_match('/startxref\s+(\d+)\s+%%EOF\s*$/', $orig, $o);
            $this->assertStringContainsString('/Prev '.$o[1].' ', substr($res, strlen($orig)));

            $leitor = LeitorPdf::abrir($res);
            $this->assertSame(2, $leitor->paginas());
            $this->assertCount(1, $this->carimbos($leitor, 2));
            $this->assertCount(0, $this->carimbos($leitor, 1));
        }
    }
}
