<?php

namespace App\Documentos\Pdf;

/** FlateDecode e preditor PNG para os streams do LeitorPdf (uso interno). */
final class Filtros
{
    /** zlib (ou deflate cru); stream truncado devolve o que deu para recuperar; null se nada. */
    public static function inflar(string $dados): ?string
    {
        $r = @gzuncompress($dados);
        if ($r !== false) {
            return $r;
        }
        // Stream truncado ou sem adler: recupera o que der.
        $ctx = @inflate_init(ZLIB_ENCODING_DEFLATE);
        $r = $ctx ? @inflate_add($ctx, $dados, ZLIB_SYNC_FLUSH) : false;
        if ($r === false || $r === '') {
            $ctx = @inflate_init(ZLIB_ENCODING_RAW);
            $r = $ctx ? @inflate_add($ctx, $dados, ZLIB_SYNC_FLUSH) : false;
        }

        return $r === false || $r === '' ? null : $r;
    }

    /** Desfaz o preditor PNG (10–15) linha a linha; null se o tipo de filtro da linha for inválido. */
    public static function despredizerPng(string $d, int $cores, int $bpc, int $colunas): ?string
    {
        if ($cores < 1 || $bpc < 1 || $colunas < 1) {
            return null;
        }
        $bpp = max(1, intdiv($cores * $bpc + 7, 8));
        $linha = intdiv($cores * $bpc * $colunas + 7, 8);
        $anterior = array_fill(0, $linha, 0);
        $out = '';
        $tam = strlen($d);
        for ($p = 0; $p + 1 + $linha <= $tam; $p += 1 + $linha) {
            $tipo = ord($d[$p]);
            $atual = [];
            for ($i = 0; $i < $linha; $i++) {
                $x = ord($d[$p + 1 + $i]);
                $a = $i >= $bpp ? $atual[$i - $bpp] : 0;
                $b = $anterior[$i];
                $c = $i >= $bpp ? $anterior[$i - $bpp] : 0;
                $atual[$i] = match ($tipo) {
                    0 => $x,
                    1 => ($x + $a) & 0xFF,
                    2 => ($x + $b) & 0xFF,
                    3 => ($x + intdiv($a + $b, 2)) & 0xFF,
                    4 => ($x + self::paeth($a, $b, $c)) & 0xFF,
                    default => -1,
                };
                if ($atual[$i] < 0) {
                    return null;
                }
            }
            $out .= pack('C*', ...$atual);
            $anterior = $atual;
        }

        return $out;
    }

    private static function paeth(int $a, int $b, int $c): int
    {
        $p = $a + $b - $c;
        [$pa, $pb, $pc] = [abs($p - $a), abs($p - $b), abs($p - $c)];

        return $pa <= $pb && $pa <= $pc ? $a : ($pb <= $pc ? $b : $c);
    }
}
