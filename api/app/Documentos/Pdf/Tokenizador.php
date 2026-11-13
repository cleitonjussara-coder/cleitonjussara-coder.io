<?php

namespace App\Documentos\Pdf;

/**
 * Lê valores PDF (ISO 32000-1, 7.3) de um buffer a partir de $pos. Uso interno do LeitorPdf.
 * Modelo de valores: ver docblock do LeitorPdf.
 */
final class Tokenizador
{
    private const ESPACOS = "\0\t\n\f\r ";

    private const DELIMITADORES = '()<>[]{}/%';

    private const PROFUNDIDADE_MAX = 200;

    public int $pos;

    private int $tam;

    public function __construct(private readonly string $b, int $pos = 0)
    {
        $this->pos = $pos;
        $this->tam = strlen($b);
    }

    public function fim(): bool
    {
        return $this->pos >= $this->tam;
    }

    /** Pula espaços e comentários. */
    public function pularEspacos(): void
    {
        while ($this->pos < $this->tam) {
            $c = $this->b[$this->pos];
            if (str_contains(self::ESPACOS, $c)) {
                $this->pos++;
            } elseif ($c === '%') {
                while ($this->pos < $this->tam && $this->b[$this->pos] !== "\n" && $this->b[$this->pos] !== "\r") {
                    $this->pos++;
                }
            } else {
                return;
            }
        }
    }

    /** Lê a palavra (caracteres regulares) na posição atual, depois de pular espaços. */
    public function palavra(): string
    {
        $this->pularEspacos();
        $ini = $this->pos;
        while ($this->pos < $this->tam && ! self::especial($this->b[$this->pos])) {
            $this->pos++;
        }

        return substr($this->b, $ini, $this->pos - $ini);
    }

    /** Lê um inteiro não negativo; null (sem mover) se não houver. */
    public function inteiro(): ?int
    {
        $antes = $this->pos;
        $p = $this->palavra();
        if ($p === '' || ! ctype_digit($p) || strlen($p) > 18) {
            $this->pos = $antes;

            return null;
        }

        return (int) $p;
    }

    /** Confere e consome uma palavra-chave; false (sem mover) se for outra coisa. */
    public function chave(string $esperada): bool
    {
        $antes = $this->pos;
        if ($this->palavra() === $esperada) {
            return true;
        }
        $this->pos = $antes;

        return false;
    }

    public function valor(int $prof = 0): mixed
    {
        if ($prof > self::PROFUNDIDADE_MAX) {
            throw new PdfNaoSuportado('Aninhamento excessivo.');
        }
        $this->pularEspacos();
        if ($this->pos >= $this->tam) {
            throw new PdfNaoSuportado('Fim inesperado do PDF.');
        }
        $c = $this->b[$this->pos];

        if ($c === '/') {
            return $this->nome();
        }
        if ($c === '(') {
            return ['__str' => $this->literal()];
        }
        if ($c === '<') {
            if (($this->b[$this->pos + 1] ?? '') === '<') {
                return $this->dicionario($prof);
            }

            return ['__str' => $this->hex(), '__hex' => true];
        }
        if ($c === '[') {
            $this->pos++;
            $lista = [];
            while (true) {
                $this->pularEspacos();
                if ($this->pos >= $this->tam) {
                    throw new PdfNaoSuportado('Array sem fim.');
                }
                if ($this->b[$this->pos] === ']') {
                    $this->pos++;

                    return $lista;
                }
                $lista[] = $this->valor($prof + 1);
            }
        }
        if (ctype_digit($c) || $c === '-' || $c === '+' || $c === '.') {
            return $this->numeroOuRef();
        }

        $p = $this->palavra();

        return match ($p) {
            'true' => true,
            'false' => false,
            'null' => null,
            default => throw new PdfNaoSuportado('Símbolo inesperado: '.substr($p !== '' ? $p : $c, 0, 20)),
        };
    }

    private function dicionario(int $prof): array
    {
        $this->pos += 2;
        $dict = [];
        while (true) {
            $this->pularEspacos();
            if ($this->pos >= $this->tam) {
                throw new PdfNaoSuportado('Dicionário sem fim.');
            }
            if ($this->b[$this->pos] === '>') {
                if (($this->b[$this->pos + 1] ?? '') !== '>') {
                    throw new PdfNaoSuportado('Fim de dicionário malformado.');
                }
                $this->pos += 2;

                return $dict === [] ? ['__dict' => true] : $dict;
            }
            if ($this->b[$this->pos] !== '/') {
                throw new PdfNaoSuportado('Chave de dicionário não é nome.');
            }
            $chave = substr($this->nome(), 1);
            if (str_starts_with($chave, '__') || preg_match('/^-?\d+$/', $chave)) {
                $chave = '__k'.$chave;   // o PHP viraria em chave int (vira lista) ou colidiria com marcador
            }
            $dict[$chave] = $this->valor($prof + 1);
        }
    }

    private function nome(): string
    {
        $this->pos++;
        $ini = $this->pos;
        while ($this->pos < $this->tam && ! self::especial($this->b[$this->pos])) {
            $this->pos++;
        }
        $bruto = substr($this->b, $ini, $this->pos - $ini);

        return '/'.preg_replace_callback('/#([0-9A-Fa-f]{2})/', fn ($m) => chr(hexdec($m[1])), $bruto);
    }

    private function literal(): string
    {
        $this->pos++;
        $prof = 1;
        $out = '';
        $b = $this->b;
        while ($this->pos < $this->tam) {
            $c = $b[$this->pos++];
            if ($c === '\\') {
                $e = $b[$this->pos++] ?? '';
                switch ($e) {
                    case 'n': $out .= "\n";
                        break;
                    case 'r': $out .= "\r";
                        break;
                    case 't': $out .= "\t";
                        break;
                    case 'b': $out .= "\x08";
                        break;
                    case 'f': $out .= "\f";
                        break;
                    case "\r":
                        if (($b[$this->pos] ?? '') === "\n") {
                            $this->pos++;
                        }
                        break;
                    case "\n":
                        break;
                    default:
                        if ($e !== '' && $e >= '0' && $e <= '7') {
                            $oct = $e;
                            while (strlen($oct) < 3 && ($b[$this->pos] ?? '') >= '0' && ($b[$this->pos] ?? '') <= '7' && $this->pos < $this->tam) {
                                $oct .= $b[$this->pos++];
                            }
                            $out .= chr(octdec($oct) & 0xFF);
                        } else {
                            $out .= $e;   // \( \) \\ e escapes desconhecidos
                        }
                }
            } elseif ($c === '(') {
                $prof++;
                $out .= $c;
            } elseif ($c === ')') {
                if (--$prof === 0) {
                    return $out;
                }
                $out .= $c;
            } elseif ($c === "\r") {
                $out .= "\n";
                if (($b[$this->pos] ?? '') === "\n") {
                    $this->pos++;
                }
            } else {
                $out .= $c;
            }
        }
        throw new PdfNaoSuportado('String literal sem fim.');
    }

    private function hex(): string
    {
        $fim = strpos($this->b, '>', $this->pos);
        if ($fim === false) {
            throw new PdfNaoSuportado('String hexadecimal sem fim.');
        }
        $digitos = preg_replace('/[\0\t\n\f\r ]+/', '', substr($this->b, $this->pos + 1, $fim - $this->pos - 1));
        if (! ctype_xdigit($digitos) && $digitos !== '') {
            throw new PdfNaoSuportado('String hexadecimal inválida.');
        }
        $this->pos = $fim + 1;
        if (strlen($digitos) % 2) {
            $digitos .= '0';
        }

        return (string) hex2bin($digitos);
    }

    private function numeroOuRef(): int|float|array
    {
        $p = $this->palavra();
        if (! preg_match('/^[+-]?(\d+\.?\d*|\.\d+)$/', $p)) {
            throw new PdfNaoSuportado('Número inválido: '.substr($p, 0, 20));
        }
        if (! ctype_digit($p)) {
            return str_contains($p, '.') ? (float) $p : (int) $p;
        }
        $num = (int) $p;
        $antes = $this->pos;
        $gen = $this->inteiro();
        if ($gen !== null) {
            $this->pularEspacos();
            if (($this->b[$this->pos] ?? '') === 'R' && ($this->pos + 1 >= $this->tam || self::especial($this->b[$this->pos + 1]))) {
                $this->pos++;

                return ['__ref' => [$num, $gen]];
            }
        }
        $this->pos = $antes;

        return $num;
    }

    private static function especial(string $c): bool
    {
        return str_contains(self::ESPACOS.self::DELIMITADORES, $c);
    }
}
