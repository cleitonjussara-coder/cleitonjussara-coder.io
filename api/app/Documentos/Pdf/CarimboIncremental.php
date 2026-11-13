<?php

namespace App\Documentos\Pdf;

use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Carimbo da assinatura do app como ATUALIZAÇÃO INCREMENTAL do PDF (13/11/2026): os bytes do
 * original ficam intactos e só se acrescenta uma revisão no fim, então assinaturas digitais
 * anteriores (ex.: ICP-Brasil) continuam conferindo.
 *
 * A revisão acrescenta: imagem do desenho (RGB + /SMask do canal alfa), fonte Helvetica WinAnsi,
 * form XObject da aparência, anotação /Stamp (/F 132 = imprimir + travada, 13/11/2026) e uma nova versão da página com
 * /Annots direto (entradas atuais + carimbo; um /Annots indireto, talvez compartilhado com outras
 * páginas, não é reescrito). Números novos ficam acima do maior número de qualquer seção (o /Size
 * pode vir subestimado). A seção de referências
 * sai no mesmo formato da última do original (tabela clássica ou xref stream), com /Prev. Original
 * híbrido (/XRefStm, 13/11/2026): a última seção é clássica, então o incremento sai com tabela clássica e
 * /Prev para ela (não repete o /XRefStm: quem lê segue o /Prev e acha o /XRefStm lá).
 *
 * Local: frações 0..1 da página COMO APARECE NA TELA (CropBox girado por /Rotate), origem no canto
 * superior esquerdo, x/y = canto superior esquerdo do retângulo. Local nulo ou inválido (página
 * inexistente, fora da página) → rodapé direito da última página, 60 × 30 mm, margem 10 mm.
 *
 * Rotação: o leitor de PDF gira a página inteira (anotações inclusive) pelo /Rotate no sentido
 * horário. A aparência é desenhada "em pé" numa /BBox do tamanho que o retângulo tem na tela e a
 * /Matrix gira essa caixa /Rotate graus no sentido ANTI-horário (com translação para cair no
 * quadrante positivo); o leitor então encaixa a caixa transformada no /Rect, e o giro da página
 * a deixa em pé de novo. É o mesmo arranjo que o Acrobat usa em campos de páginas giradas.
 *
 * Devolve null (e loga) quando não dá: PDF que o LeitorPdf recusa (criptografado, ilegível, grande
 * demais), assinatura que proíbe alterações (DocMDP ou /Lock com P 1 ou 2, FieldMDP com P 1), desenho
 * ilegível ou qualquer erro. Nunca lança.
 */
final class CarimboIncremental
{
    private const PT_POR_MM = 72 / 25.4;

    /** Rodapé padrão (sem local): 60 × 30 mm, margem 10 mm; texto em ~35% da altura (fonte ≥ ~7 pt). */
    private const LARGURA_MM = 60;

    private const ALTURA_MM = 30;

    private const MARGEM_MM = 10;

    /** Lado máximo do desenho em pixels (maior que isso é reduzido). */
    private const MAX_LADO = 1200;

    /** Fração da altura do carimbo reservada ao texto (embaixo): local marcado / rodapé padrão. */
    private const FAIXA_TEXTO = 0.3;

    private const FAIXA_TEXTO_RODAPE = 0.35;

    /** Desenho com mais pixels que isso é recusado antes de decodificar (memória). */
    private const MAX_PIXELS = 4_000_000;

    private const FONTE_MAX = 9.0;

    private const ENTRELINHA = 1.15;

    /** Larguras da Helvetica (1/1000 em) para os códigos WinAnsi 32..255. */
    private const LARGURAS = [
        278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
        556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
        1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
        667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
        333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
        556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 350,
        556, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350,
        350, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667,
        278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333,
        400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611,
        667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
        722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
        556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278,
        556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
    ];

    /** @var array<int, array{0:int,1:int}> num => [offset, geração] dos objetos gravados */
    private array $gravados = [];

    private string $saida;

    private function __construct(private readonly string $original, private readonly LeitorPdf $leitor)
    {
        $this->saida = $original;
        $fim = substr($original, -1);
        if ($fim !== "\n" && $fim !== "\r") {
            $this->saida .= "\n";   // só acrescenta depois do original
        }
    }

    /**
     * @param  array{nome?:string, cpf?:string, data?:string}  $dados
     * @param  array{pagina:int, x:float, y:float, largura:float, altura:float}|null  $local
     */
    public static function carimbar(string $original, string $desenhoPng, array $dados, ?array $local): ?string
    {
        try {
            $leitor = LeitorPdf::abrir($original);
            if ($leitor->proibeAlteracoes()) {
                Log::info('Documentos: carimbo incremental não aplicado', ['erro' => 'assinatura anterior proíbe alterações']);

                return null;
            }

            return (new self($original, $leitor))->montar($desenhoPng, $dados, $local);
        } catch (\Throwable $e) {
            Log::info('Documentos: carimbo incremental não aplicado', ['erro' => $e->getMessage()]);

            return null;
        }
    }

    private function montar(string $png, array $dados, ?array $local): string
    {
        [$n, $u, $v, $lu, $lv, $faixa] = $this->local($local);
        $pg = $this->leitor->pagina($n);
        [$rect, $largura, $altura, $matriz] = self::geometria($pg['cropBox'], $pg['rotacao'], $u, $v, $lu, $lv);
        [$iw, $ih, $rgb, $alfa] = self::imagem($png);

        // Novos números acima do maior que existe em QUALQUER seção: o /Size pode vir subestimado e
        // reaproveitar um número existente apagaria aquele objeto.
        $num = max($this->leitor->tamanhoTabela(), $this->leitor->maiorNumero() + 1);
        $nImg = $num++;
        $nMascara = $num++;
        $nFonte = $num++;
        $nForm = $num++;
        $nAnot = $num++;
        $refPagina = ['__ref' => [$pg['num'], $this->leitor->geracao($pg['num'])]];

        $this->stream($nMascara, ['Type' => '/XObject', 'Subtype' => '/Image', 'Width' => $iw, 'Height' => $ih,
            'ColorSpace' => '/DeviceGray', 'BitsPerComponent' => 8], $alfa);
        $this->stream($nImg, ['Type' => '/XObject', 'Subtype' => '/Image', 'Width' => $iw, 'Height' => $ih,
            'ColorSpace' => '/DeviceRGB', 'BitsPerComponent' => 8, 'SMask' => ['__ref' => [$nMascara, 0]]], $rgb);
        $this->objeto($nFonte, 0, ['Type' => '/Font', 'Subtype' => '/Type1', 'BaseFont' => '/Helvetica', 'Encoding' => '/WinAnsiEncoding']);
        $this->stream($nForm, [
            'Type' => '/XObject', 'Subtype' => '/Form', 'FormType' => 1,
            'BBox' => [0, 0, $largura, $altura],
            'Matrix' => $matriz,
            'Resources' => [
                'XObject' => ['Im0' => ['__ref' => [$nImg, 0]]],
                'Font' => ['F1' => ['__ref' => [$nFonte, 0]]],
                'ProcSet' => ['/PDF', '/Text', '/ImageC'],
            ],
        ], self::aparencia($largura, $altura, $iw, $ih, $dados, $faixa));

        $nome = (string) ($dados['nome'] ?? '');
        $this->objeto($nAnot, 0, [
            'Type' => '/Annot', 'Subtype' => '/Stamp',
            'Rect' => $rect,
            'F' => 132,   // Print (4) + Locked (128): o carimbo não se move nem se apaga no leitor (13/11/2026)
            'P' => $refPagina,
            'AP' => ['N' => ['__ref' => [$nForm, 0]]],
            'NM' => ['__str' => 'assinatura-app-'.Str::uuid()],
            'Contents' => self::textoUnicode('Assinatura de '.$nome),
            'M' => ['__str' => 'D:'.gmdate('YmdHis').'Z'],
        ]);

        // Nova versão da página com /Annots DIRETO = entradas atuais + carimbo. Se /Annots era uma
        // referência, o array referenciado não é reescrito (pode ser compartilhado com outras páginas):
        // a página passa a ter um array próprio com as mesmas entradas.
        $refAnot = ['__ref' => [$nAnot, 0]];
        $dict = $pg['dict'];
        $annots = $this->leitor->resolverValor($dict['Annots'] ?? null);   // geração conferida
        $dict['Annots'] = is_array($annots) && array_is_list($annots) ? [...$annots, $refAnot] : [$refAnot];
        $this->objeto($pg['num'], $this->leitor->geracao($pg['num']), $dict);

        $resultado = $this->leitor->usaTabelaComprimida() ? $this->tabelaComprimida($num) : $this->tabelaClassica($num);
        $this->conferir($resultado, $n, $nAnot);

        return $resultado;
    }

    // ------------------------------------------------------------------ local e geometria

    /** [página, u, v, largura, altura, fração do texto] em frações da página na tela. */
    private function local(?array $local): array
    {
        $total = $this->leitor->paginas();
        if ($local !== null) {
            $p = $local['pagina'] ?? null;
            $p = is_string($p) && ctype_digit($p) ? (int) $p : $p;   // vindo do banco/requisição como texto
            $valores = [];
            foreach (['x', 'y', 'largura', 'altura'] as $k) {
                $v = $local[$k] ?? null;
                $valores[] = (is_int($v) || is_float($v) || (is_string($v) && is_numeric($v))) && is_finite((float) $v) ? (float) $v : null;
            }
            [$x, $y, $l, $a] = $valores;
            $eps = 1e-6;
            if (is_int($p) && $p >= 1 && $p <= $total && ! in_array(null, $valores, true)
                && $x >= 0 && $y >= 0 && $l > 0 && $a > 0 && $x + $l <= 1 + $eps && $y + $a <= 1 + $eps) {
                return [$p, $x, $y, min($l, 1 - $x), min($a, 1 - $y), self::FAIXA_TEXTO];
            }
        }

        // Rodapé direito da última página, como aparece na tela.
        $pg = $this->leitor->pagina($total);
        [$w, $h] = self::tamanhoNaTela($pg['cropBox'], $pg['rotacao']);
        $lw = min(self::LARGURA_MM * self::PT_POR_MM, $w);
        $lh = min(self::ALTURA_MM * self::PT_POR_MM, $h);
        $mx = min(self::MARGEM_MM * self::PT_POR_MM, ($w - $lw) / 2);
        $my = min(self::MARGEM_MM * self::PT_POR_MM, ($h - $lh) / 2);

        return [$total, ($w - $mx - $lw) / $w, ($h - $my - $lh) / $h, $lw / $w, $lh / $h, self::FAIXA_TEXTO_RODAPE];
    }

    /** [largura, altura] do CropBox como aparece na tela. */
    private static function tamanhoNaTela(array $crop, int $rot): array
    {
        $w = $crop[2] - $crop[0];
        $h = $crop[3] - $crop[1];

        return $rot === 90 || $rot === 270 ? [$h, $w] : [$w, $h];
    }

    /** Ponto da tela (frações, origem em cima à esquerda) → espaço do usuário. */
    private static function paraUsuario(array $crop, int $rot, float $u, float $v): array
    {
        [$x0, $y0, $x1, $y1] = $crop;
        $w = $x1 - $x0;
        $h = $y1 - $y0;

        return match ($rot) {
            90 => [$x0 + $v * $w, $y0 + $u * $h],
            180 => [$x1 - $u * $w, $y0 + $v * $h],
            270 => [$x1 - $v * $w, $y1 - $u * $h],
            default => [$x0 + $u * $w, $y1 - $v * $h],
        };
    }

    /** [Rect, largura na tela, altura na tela, Matrix da aparência]. */
    private static function geometria(array $crop, int $rot, float $u, float $v, float $lu, float $lv): array
    {
        [$ax, $ay] = self::paraUsuario($crop, $rot, $u, $v);
        [$bx, $by] = self::paraUsuario($crop, $rot, $u + $lu, $v + $lv);
        $rect = [min($ax, $bx), min($ay, $by), max($ax, $bx), max($ay, $by)];
        [$tw, $th] = self::tamanhoNaTela($crop, $rot);
        $largura = $lu * $tw;
        $altura = $lv * $th;
        $matriz = match ($rot) {
            90 => [0, 1, -1, 0, $altura, 0],
            180 => [-1, 0, 0, -1, $largura, $altura],
            270 => [0, -1, 1, 0, 0, $largura],
            default => [1, 0, 0, 1, 0, 0],
        };

        return [$rect, $largura, $altura, $matriz];
    }

    // ------------------------------------------------------------------ aparência

    /**
     * [largura, altura, RGB 8 bits, alfa 8 bits] do desenho (GD). Sem alfa: opacidade = 255 − min(r,g,b) e,
     * onde há traço, o RGB vira a cor mais escura do desenho (13/11/2026).
     */
    private static function imagem(string $png): array
    {
        $info = @getimagesizefromstring($png);
        if ($info === false || $info[0] < 1 || $info[1] < 1) {
            throw new \RuntimeException('Desenho da assinatura ilegível.');
        }
        if ($info[0] * $info[1] > self::MAX_PIXELS) {
            throw new \RuntimeException('Desenho da assinatura grande demais ('.$info[0].'x'.$info[1].').');
        }
        $im = @imagecreatefromstring($png);
        if ($im === false) {
            throw new \RuntimeException('Desenho da assinatura ilegível.');
        }
        if (! imageistruecolor($im)) {
            imagepalettetotruecolor($im);
        }
        $w = imagesx($im);
        $h = imagesy($im);
        if ($w > self::MAX_LADO || $h > self::MAX_LADO) {
            $f = self::MAX_LADO / max($w, $h);
            $nw = max(1, (int) round($w * $f));
            $nh = max(1, (int) round($h * $f));
            $menor = imagecreatetruecolor($nw, $nh);
            imagealphablending($menor, false);
            imagesavealpha($menor, true);
            imagecopyresampled($menor, $im, 0, 0, 0, 0, $nw, $nh, $w, $h);
            $im = $menor;
            [$w, $h] = [$nw, $nh];
        }

        $rgb = '';
        $alfa = '';
        $temAlfa = false;
        for ($y = 0; $y < $h; $y++) {
            for ($x = 0; $x < $w; $x++) {
                $c = imagecolorat($im, $x, $y);
                $a = ($c >> 24) & 0x7F;   // GD: 0 opaco … 127 transparente
                $rgb .= chr(($c >> 16) & 0xFF).chr(($c >> 8) & 0xFF).chr($c & 0xFF);
                $alfa .= chr((int) round((127 - $a) * 255 / 127));
                $temAlfa = $temAlfa || $a > 0;
            }
        }
        if (! $temAlfa) {
            // Canvas sem alfa (traço escuro em fundo branco): opacidade = 255 − min(r,g,b), assim o branco
            // some e a borda suavizada do traço se mistura com o fundo da página. 13/11/2026: o pixel com
            // alfa > 0 é pintado com a cor mais escura do desenho (o traço; preto no app), senão o cinza da
            // borda, já transparente pela máscara, clarearia o traço duas vezes.
            $t = strlen($rgb);
            $escura = "\0\0\0";
            $menor = PHP_INT_MAX;
            for ($i = 0; $i < $t; $i += 3) {
                $soma = ord($rgb[$i]) + ord($rgb[$i + 1]) + ord($rgb[$i + 2]);
                if ($soma < $menor) {
                    [$menor, $escura] = [$soma, substr($rgb, $i, 3)];
                }
            }
            $alfa = '';
            $pintado = '';
            for ($i = 0; $i < $t; $i += 3) {
                $a = 255 - min(ord($rgb[$i]), ord($rgb[$i + 1]), ord($rgb[$i + 2]));
                $alfa .= chr($a);
                $pintado .= $a > 0 ? $escura : substr($rgb, $i, 3);
            }
            $rgb = $pintado;
        }

        return [$w, $h, $rgb, $alfa];
    }

    /** Conteúdo do form XObject: desenho em cima, 3 linhas de texto na faixa de baixo ($fracaoTexto da altura). */
    private static function aparencia(float $largura, float $altura, int $iw, int $ih, array $dados, float $fracaoTexto): string
    {
        $faixa = $altura * $fracaoTexto;
        $folga = min(2.0, $largura * 0.03);
        $c = 'q 0 0 '.self::n($largura).' '.self::n($altura)." re W n\n";

        // Desenho: proporção mantida, centralizado na área de cima.
        $areaH = $altura - $faixa;
        $esc = min($largura / $iw, $areaH / $ih);
        $dw = $iw * $esc;
        $dh = $ih * $esc;
        $c .= 'q '.self::n($dw).' 0 0 '.self::n($dh).' '.self::n(($largura - $dw) / 2).' '.self::n($faixa + ($areaH - $dh) / 2)." cm /Im0 Do Q\n";

        // Texto: fonte reduzida até a linha mais larga e as 3 linhas caberem.
        $linhas = array_map(self::winAnsi(...), [
            (string) ($dados['nome'] ?? ''),
            'CPF '.(string) ($dados['cpf'] ?? ''),
            'Assinado pelo app em '.(string) ($dados['data'] ?? ''),
        ]);
        $ems = array_map(self::larguraEm(...), $linhas);
        $tam = min(self::FONTE_MAX, $faixa / (3 * self::ENTRELINHA));
        $util = max(0.01, $largura - 2 * $folga);
        if (max($ems) * $tam > $util) {
            $tam = $util / max($ems);
        }
        $tam = max($tam, 0.01);
        $passo = $tam * self::ENTRELINHA;
        $topo = $faixa - ($faixa - 3 * $passo) / 2;
        $c .= "0 0 0 rg\n";
        foreach ($linhas as $i => $linha) {
            $x = max(0.0, ($largura - $ems[$i] * $tam) / 2);
            $y = max(0.0, $topo - $i * $passo - 0.8 * $tam);
            $c .= 'BT /F1 '.self::n($tam).' Tf '.self::n($x).' '.self::n($y).' Td ('.strtr($linha, ['\\' => '\\\\', '(' => '\\(', ')' => '\\)']).") Tj ET\n";
        }

        return $c.'Q';
    }

    /** UTF-8 → Windows-1252 (WinAnsi); caractere fora vira o equivalente sem acento (ou "?"). */
    private static function winAnsi(string $s): string
    {
        $saida = '';
        foreach (mb_str_split(mb_scrub($s, 'UTF-8'), 1, 'UTF-8') as $ch) {
            if (preg_match('/^[\x00-\x1F\x7F]$/', $ch)) {
                $saida .= ' ';

                continue;
            }
            $cp = @iconv('UTF-8', 'CP1252', $ch);
            if ($cp === false || $cp === '') {
                $cp = preg_replace('/[^\x20-\x7E]/', '', Str::ascii($ch));
                $cp = $cp === '' ? '?' : $cp;
            }
            $saida .= $cp;
        }

        return $saida;
    }

    /** Largura da linha em em (Helvetica, WinAnsi). */
    private static function larguraEm(string $linha): float
    {
        $soma = 0;
        for ($i = 0, $t = strlen($linha); $i < $t; $i++) {
            $soma += self::LARGURAS[max(32, ord($linha[$i])) - 32];
        }

        return $soma / 1000;
    }

    /** Texto Unicode para string de texto PDF (UTF-16BE com BOM). */
    private static function textoUnicode(string $s): array
    {
        return ['__str' => "\xFE\xFF".mb_convert_encoding(mb_scrub($s, 'UTF-8'), 'UTF-16BE', 'UTF-8'), '__hex' => true];
    }

    private static function n(float $v): string
    {
        return LeitorPdf::serializar(round($v, 4));
    }

    // ------------------------------------------------------------------ gravação

    private function objeto(int $num, int $gen, mixed $valor): void
    {
        $this->reservar($num);
        $this->gravados[$num] = [strlen($this->saida), $gen];
        $this->saida .= "$num $gen obj\n".LeitorPdf::serializar($valor)."\nendobj\n";
    }

    private function stream(int $num, array $dict, string $dados): void
    {
        $comprimido = gzcompress($dados, 9);
        $dict['Filter'] = '/FlateDecode';
        $dict['Length'] = strlen($comprimido);
        $this->reservar($num);
        $this->gravados[$num] = [strlen($this->saida), 0];
        $this->saida .= "$num 0 obj\n".LeitorPdf::serializar($dict)."\nstream\n".$comprimido."\nendstream\nendobj\n";
    }

    /** Um número só pode ser gravado uma vez por incremento (senão a tabela apontaria para um só). */
    private function reservar(int $num): void
    {
        if (isset($this->gravados[$num])) {
            throw new \LogicException("Objeto $num gravado duas vezes no incremento.");
        }
    }

    /** Chaves do trailer anterior que seguem na nova seção. */
    private function trailerCopiado(): array
    {
        $t = $this->leitor->trailer();
        $copia = ['Root' => $t['Root']];
        foreach (['Info', 'ID'] as $k) {
            if (isset($t[$k])) {
                $copia[$k] = $t[$k];
            }
        }

        return $copia;
    }

    private function tabelaClassica(int $proximo): string
    {
        ksort($this->gravados);
        $inicio = strlen($this->saida);
        $s = "xref\n";
        foreach (self::faixas(array_keys($this->gravados)) as [$ini, $qtd]) {
            $s .= "$ini $qtd\n";
            for ($n = $ini; $n < $ini + $qtd; $n++) {
                $s .= sprintf("%010d %05d n\r\n", ...$this->gravados[$n]);
            }
        }
        $tamanho = max($this->leitor->tamanhoTabela(), $proximo, max(array_keys($this->gravados)) + 1);
        $trailer = ['Size' => $tamanho] + $this->trailerCopiado() + ['Prev' => $this->leitor->ultimaTabela()];

        return $this->saida.$s."trailer\n".LeitorPdf::serializar($trailer)."\nstartxref\n$inicio\n%%EOF\n";
    }

    private function tabelaComprimida(int $proximo): string
    {
        $nXref = max($proximo, max(array_keys($this->gravados)) + 1);
        $inicio = strlen($this->saida);
        $this->reservar($nXref);
        $this->gravados[$nXref] = [$inicio, 0];
        ksort($this->gravados);
        $linhas = '';
        foreach ($this->gravados as [$off, $gen]) {
            if ($off > 0xFFFFFFFF) {
                throw new \RuntimeException('PDF grande demais para /W [1 4 2].');
            }
            $linhas .= "\x01".pack('N', $off).pack('n', $gen);
        }
        $index = [];
        foreach (self::faixas(array_keys($this->gravados)) as [$ini, $qtd]) {
            array_push($index, $ini, $qtd);
        }
        $dados = gzcompress($linhas, 9);
        $dict = ['Type' => '/XRef', 'Size' => max($this->leitor->tamanhoTabela(), $nXref + 1), 'W' => [1, 4, 2], 'Index' => $index]
            + $this->trailerCopiado()
            + ['Prev' => $this->leitor->ultimaTabela(), 'Filter' => '/FlateDecode', 'Length' => strlen($dados)];

        return $this->saida."$nXref 0 obj\n".LeitorPdf::serializar($dict)."\nstream\n".$dados."\nendstream\nendobj\n"
            ."startxref\n$inicio\n%%EOF\n";
    }

    /** Agrupa números em faixas contíguas [[início, quantidade], ...]. */
    private static function faixas(array $nums): array
    {
        sort($nums);
        $faixas = [];
        foreach ($nums as $n) {
            $u = count($faixas) - 1;
            if ($u >= 0 && $faixas[$u][0] + $faixas[$u][1] === $n) {
                $faixas[$u][1]++;
            } else {
                $faixas[] = [$n, 1];
            }
        }

        return $faixas;
    }

    /** O resultado reabre no leitor, com as mesmas páginas e a anotação na página certa. */
    private function conferir(string $resultado, int $n, int $nAnot): void
    {
        if (strncmp($resultado, $this->original, strlen($this->original)) !== 0) {
            throw new \LogicException('Original alterado.');
        }
        $novo = LeitorPdf::abrir($resultado);
        if ($novo->paginas() !== $this->leitor->paginas()) {
            throw new \RuntimeException('Contagem de páginas mudou.');
        }
        $annots = $novo->pagina($n)['dict']['Annots'] ?? [];
        if (isset($annots['__ref'])) {
            $annots = $novo->objeto((int) $annots['__ref'][0]);
        }
        if (! is_array($annots) || ! in_array(['__ref' => [$nAnot, 0]], $annots, true)) {
            throw new \RuntimeException('Anotação não ficou na página.');
        }
    }
}
