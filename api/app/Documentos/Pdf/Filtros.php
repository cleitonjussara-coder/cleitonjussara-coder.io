<?php

namespace App\Documentos\Pdf;

/**
 * FlateDecode e preditor PNG para os streams do LeitorPdf (uso interno).
 * Limites contra upload hostil: a saída do Flate nunca passa de LIMITE_ABSOLUTO, nem de
 * RAZAO_MAXIMA × entrada (com piso de PISO, para streams pequenos e muito repetitivos), nem de
 * um quarto da memória que falta até o memory_limit (sem piso: com pouca memória livre o limite
 * encolhe junto, 13/11/2026), nem do orçamento que o LeitorPdf ainda tem (total por instância).
 * Acima disso o stream fica "não decodificado".
 */
final class Filtros
{
    public const LIMITE_ABSOLUTO = 64 * 1024 * 1024;

    public const RAZAO_MAXIMA = 100;

    public const PISO = 1024 * 1024;

    private const PEDACO = 1024;   // entrada por chamada: no máximo ~1 MB de saída por vez

    private const COLUNAS_MAX = 1 << 20;

    /**
     * zlib (ou deflate cru); stream truncado/corrompido devolve o que deu para recuperar.
     * null se nada saiu ou se a saída passaria do limite (o chamador trata como não decodificado).
     */
    public static function inflar(string $dados, int $orcamento = self::LIMITE_ABSOLUTO): ?string
    {
        $limite = min(self::LIMITE_ABSOLUTO, self::memoriaLivre(), max(self::PISO, self::RAZAO_MAXIMA * strlen($dados)), max(0, $orcamento));
        foreach ([ZLIB_ENCODING_DEFLATE, ZLIB_ENCODING_RAW] as $codificacao) {
            $r = self::inflarCom($dados, $codificacao, $limite);
            if ($r === false) {
                return null;   // passou do limite: bomba
            }
            if ($r !== null) {
                return $r;
            }
        }

        return null;
    }

    /** Um quarto do que falta até o memory_limit (a string cresce por cópia e ainda vai para o cache). */
    private static function memoriaLivre(): int
    {
        $ini = trim((string) ini_get('memory_limit'));
        if ($ini === '' || $ini === '-1') {
            return self::LIMITE_ABSOLUTO;
        }
        $n = (int) $ini;
        $n *= match (strtolower(substr($ini, -1))) {
            'g' => 1 << 30,
            'm' => 1 << 20,
            'k' => 1 << 10,
            default => 1,
        };

        return max(0, intdiv($n - memory_get_usage(true), 4));   // sem piso de 1 MB (13/11/2026)
    }

    /** @return string|false|null saída; false = passou do limite; null = nada decodificado */
    private static function inflarCom(string $dados, int $codificacao, int $limite): string|false|null
    {
        $ctx = @inflate_init($codificacao);
        if ($ctx === false) {
            return null;
        }
        $partes = [];
        $total = 0;
        $terminou = false;
        for ($p = 0, $n = strlen($dados); $p < $n; $p += self::PEDACO) {
            $r = @inflate_add($ctx, substr($dados, $p, self::PEDACO), ZLIB_SYNC_FLUSH);
            if ($r === false) {
                break;   // corrompido: fica com o que já saiu
            }
            $total += strlen($r);
            if ($total > $limite) {
                return false;   // confere antes de juntar: nunca guarda mais que o limite
            }
            if ($r !== '') {
                $partes[] = $r;
            }
            if (inflate_get_status($ctx) === ZLIB_STREAM_END) {
                $terminou = true;
                break;
            }
        }

        return $total > 0 || $terminou ? implode('', $partes) : null;
    }

    /** Desfaz o preditor PNG (10–15) linha a linha; null se parâmetros ou tipo de linha inválidos. */
    public static function despredizerPng(string $d, int $cores, int $bpc, int $colunas): ?string
    {
        if ($cores < 1 || $cores > 32 || $bpc < 1 || $bpc > 16 || $colunas < 1 || $colunas > self::COLUNAS_MAX) {
            return null;
        }
        $bpp = max(1, intdiv($cores * $bpc + 7, 8));
        $linha = intdiv($cores * $bpc * $colunas + 7, 8);
        $tam = strlen($d);
        if ($tam === 0) {
            return '';
        }
        if ($linha + 1 > $tam) {
            return null;
        }
        $anterior = str_repeat("\0", $linha);
        $partes = [];
        for ($p = 0; $p + 1 + $linha <= $tam; $p += 1 + $linha) {
            $tipo = ord($d[$p]);
            $atual = substr($d, $p + 1, $linha);
            switch ($tipo) {
                case 0:
                    break;
                case 1:
                    for ($i = $bpp; $i < $linha; $i++) {
                        $atual[$i] = chr((ord($atual[$i]) + ord($atual[$i - $bpp])) & 0xFF);
                    }
                    break;
                case 2:
                    for ($i = 0; $i < $linha; $i++) {
                        $atual[$i] = chr((ord($atual[$i]) + ord($anterior[$i])) & 0xFF);
                    }
                    break;
                case 3:
                    for ($i = 0; $i < $linha; $i++) {
                        $a = $i >= $bpp ? ord($atual[$i - $bpp]) : 0;
                        $atual[$i] = chr((ord($atual[$i]) + intdiv($a + ord($anterior[$i]), 2)) & 0xFF);
                    }
                    break;
                case 4:
                    for ($i = 0; $i < $linha; $i++) {
                        $a = $i >= $bpp ? ord($atual[$i - $bpp]) : 0;
                        $c = $i >= $bpp ? ord($anterior[$i - $bpp]) : 0;
                        $atual[$i] = chr((ord($atual[$i]) + self::paeth($a, ord($anterior[$i]), $c)) & 0xFF);
                    }
                    break;
                default:
                    return null;
            }
            $partes[] = $atual;
            $anterior = $atual;
        }

        return implode('', $partes);
    }

    private static function paeth(int $a, int $b, int $c): int
    {
        $p = $a + $b - $c;
        [$pa, $pb, $pc] = [abs($p - $a), abs($p - $b), abs($p - $c)];

        return $pa <= $pb && $pa <= $pc ? $a : ($pb <= $pc ? $b : $c);
    }
}
