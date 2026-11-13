<?php

namespace App\Documentos\Pdf;

/**
 * Leitor de PDF em PHP puro (base do carimbo incremental da assinatura no local definido).
 * Lê tabela xref clássica e comprimida (xref stream, /Index, /W, Flate + preditor PNG), segue a
 * cadeia /Prev (revisão mais nova vence) e objetos comprimidos em /ObjStm. Os objetos são achados
 * pelos offsets da tabela, nunca por regex no arquivo.
 *
 * Recusa (PdfNaoSuportado): /Encrypt, trailer híbrido (/XRefStm) e qualquer estrutura ilegível.
 *
 * Modelo de valores (objeto() e serializar()):
 *   dicionário   → array associativo, chaves SEM a barra ('Type' => '/Page');
 *                  dicionário vazio → ['__dict' => true] (para não confundir com array vazio);
 *                  chave numérica (/0, /-3) ou começando com "__" ganha o prefixo '__k'
 *                  ('/0' → '__k0', '/__ref' → '__k__ref'); serializar tira o prefixo
 *   array        → lista PHP
 *   nome         → string PHP começando com '/' (já sem #xx: '/A#20B' vira '/A B')
 *   string       → ['__str' => bytes]; hexadecimal → ['__str' => bytes, '__hex' => true]
 *   referência   → ['__ref' => [num, gen]]
 *   número       → int ou float;  true/false → bool;  null → null
 *   stream       → ['__stream' => dict, 'dados' => bytes, 'decodificado' => bool]
 *                  (FlateDecode com/sem preditor PNG é decodificado; outros filtros ficam crus
 *                  com 'decodificado' => false)
 * Strings PHP sem barra não existem no modelo (toda string PDF vem em '__str').
 */
final class LeitorPdf
{
    private const MAX_REVISOES = 1000;

    private const MAX_ENTRADAS = 10_000_000;

    /** @var array<int, array{0:int,1:int,2:int}> num => [tipo 0|1|2, offset|stm, gen|índice] */
    private array $xref = [];

    private array $trailer = [];

    private bool $comprimida = false;

    private int $ultima = 0;

    private array $cache = [];

    private array $carregando = [];

    /** @var array<int, array<int, int>> stm => [num => offset absoluto nos dados] */
    private array $indicesStm = [];

    /** @var list<array{num:int,gen:int,herdado:array}> */
    private array $folhas = [];

    private function __construct(private readonly string $b) {}

    public static function abrir(string $bytes): self
    {
        try {
            $leitor = new self($bytes);
            $leitor->carregar();

            return $leitor;
        } catch (PdfNaoSuportado $e) {
            throw $e;
        } catch (\Throwable $e) {
            throw new PdfNaoSuportado('PDF ilegível: '.$e->getMessage(), 0, $e);
        }
    }

    public function usaTabelaComprimida(): bool
    {
        return $this->comprimida;
    }

    /** Offset apontado pelo último startxref. */
    public function ultimaTabela(): int
    {
        return $this->ultima;
    }

    /** Trailer da revisão mais nova (no comprimido: o dicionário do xref stream sem as chaves do stream). */
    public function trailer(): array
    {
        return $this->trailer;
    }

    public function tamanhoTabela(): int
    {
        return (int) $this->protegido(fn () => $this->resolver($this->trailer['Size'] ?? 0));
    }

    /**
     * Maior número de objeto listado em qualquer seção de referências (livres inclusive). Não confia
     * no /Size do trailer, que pode vir subestimado: quem acrescenta objetos começa acima deste número.
     */
    public function maiorNumero(): int
    {
        return $this->xref ? max(array_keys($this->xref)) : 0;
    }

    /** Resolve uma referência (geração conferida com a tabela; diferente → null); outro valor volta igual. */
    public function resolverValor(mixed $valor): mixed
    {
        return $this->protegido(fn () => $this->resolver($valor));
    }

    /** Valor do objeto (versão mais nova); null se livre ou inexistente. */
    public function objeto(int $num): mixed
    {
        return $this->protegido(fn () => $this->carregarObjeto($num));
    }

    /** Qualquer erro interno vira PdfNaoSuportado (quem chama cai na reserva, nunca em erro fatal). */
    private function protegido(\Closure $f): mixed
    {
        try {
            return $f();
        } catch (PdfNaoSuportado $e) {
            throw $e;
        } catch (\Throwable $e) {
            throw new PdfNaoSuportado('PDF ilegível: '.$e->getMessage(), 0, $e);
        }
    }

    /** Geração do objeto pela tabela (revisão mais nova): 0 se comprimido em /ObjStm ou inexistente. */
    public function geracao(int $num): int
    {
        $e = $this->xref[$num] ?? null;

        return $e === null || $e[0] === 2 ? 0 : $e[2];
    }

    public function paginas(): int
    {
        return count($this->folhas);
    }

    /**
     * Página n (1-based) com atributos herdados resolvidos.
     *
     * @return array{num:int,gen:int,dict:array,mediaBox:float[],cropBox:float[],rotacao:int}
     */
    public function pagina(int $n): array
    {
        return $this->protegido(fn () => $this->montarPagina($n));
    }

    private function montarPagina(int $n): array
    {
        $folha = $this->folhas[$n - 1] ?? throw new PdfNaoSuportado("Página $n não existe.");
        $h = $folha['herdado'];
        $media = $this->retangulo($h['MediaBox'] ?? null) ?? [0.0, 0.0, 612.0, 792.0];
        $crop = $this->retangulo($h['CropBox'] ?? null) ?? $media;
        $crop = [max($crop[0], $media[0]), max($crop[1], $media[1]), min($crop[2], $media[2]), min($crop[3], $media[3])];
        if ($crop[0] >= $crop[2] || $crop[1] >= $crop[3]) {
            $crop = $media;
        }
        $rot = $this->resolver($h['Rotate'] ?? 0);
        $rot = is_int($rot) || is_float($rot) ? (((int) $rot % 360) + 360) % 360 : 0;

        return [
            'num' => $folha['num'],
            'gen' => $folha['gen'],
            'dict' => $this->objeto($folha['num']),
            'mediaBox' => $media,
            'cropBox' => $crop,
            'rotacao' => $rot % 90 === 0 ? $rot : 0,
        ];
    }

    /**
     * Alguma assinatura proíbe alterações? true quando uma assinatura (achada em /Perms /DocMDP do
     * catálogo ou em campo /FT /Sig do /AcroForm com /V, /Kids percorridos e /FT herdado) tem
     * /Reference com /TransformMethod /DocMDP ou /FieldMDP e /TransformParams /P 1, ou quando um campo
     * de assinatura tem /Lock com /P 1.
     * Não cobre: widgets de assinatura só nas /Annots das páginas (fora do /AcroForm) e objetos
     * /Type /Sig soltos (não se varre o arquivo para não decodificar imagens).
     */
    public function proibeAlteracoes(): bool
    {
        return $this->protegido($this->buscarDocMdpP1(...));
    }

    private function buscarDocMdpP1(): bool
    {
        $catalogo = $this->resolver($this->trailer['Root'] ?? null);
        $assinaturas = [];
        $perms = $this->resolver($catalogo['Perms'] ?? null);
        if (is_array($perms) && isset($perms['DocMDP'])) {
            $assinaturas[] = $perms['DocMDP'];
        }
        $form = $this->resolver($catalogo['AcroForm'] ?? null);
        $pilha = is_array($form) ? array_map(fn ($c) => [$c, null], $this->lista($form['Fields'] ?? [])) : [];
        $vistos = [];
        while ($pilha && count($vistos) < 10000) {
            [$ref, $ftPai] = array_pop($pilha);
            if (isset($ref['__ref'])) {
                if (isset($vistos[$ref['__ref'][0]])) {
                    continue;
                }
                $vistos[$ref['__ref'][0]] = true;
            }
            $campo = $this->resolver($ref);
            if (! is_array($campo)) {
                continue;
            }
            $ft = $campo['FT'] ?? $ftPai;
            if ($ft === '/Sig' && isset($campo['V'])) {
                $assinaturas[] = $campo['V'];
            }
            if ($ft === '/Sig' && self::ehP1($this->resolver($campo['Lock'] ?? null), $this)) {
                return true;
            }
            foreach ($this->lista($campo['Kids'] ?? []) as $filho) {
                $pilha[] = [$filho, $ft];
            }
        }

        foreach ($assinaturas as $sig) {
            $sig = $this->resolver($sig);
            foreach ($this->lista(is_array($sig) ? ($sig['Reference'] ?? []) : []) as $r) {
                $r = $this->resolver($r);
                if (! is_array($r) || ! in_array($r['TransformMethod'] ?? null, ['/DocMDP', '/FieldMDP'], true)) {
                    continue;
                }
                if (self::ehP1($this->resolver($r['TransformParams'] ?? null), $this)) {
                    return true;
                }
            }
        }

        return false;
    }

    /** Dicionário com /P 1 (sem /P vale 2, o padrão da norma)? */
    private static function ehP1(mixed $dict, self $leitor): bool
    {
        if (! is_array($dict) || ! isset($dict['P'])) {
            return false;
        }
        $p = $leitor->resolver($dict['P']);

        return $p === 1 || $p === 1.0;
    }

    /** Valor PHP (modelo acima) → texto PDF. Streams não são serializados. */
    public static function serializar(mixed $valor): string
    {
        if ($valor === null) {
            return 'null';
        }
        if (is_bool($valor)) {
            return $valor ? 'true' : 'false';
        }
        if (is_int($valor)) {
            return (string) $valor;
        }
        if (is_float($valor)) {
            if (! is_finite($valor)) {
                throw new \InvalidArgumentException('Número não finito.');
            }
            $s = rtrim(rtrim(sprintf('%.6F', $valor), '0'), '.');

            return $s === '-0' || $s === '' ? '0' : $s;
        }
        if (is_string($valor)) {
            if (! str_starts_with($valor, '/')) {
                throw new \InvalidArgumentException('String PHP solta: nomes começam com "/", strings vão em __str.');
            }

            return '/'.preg_replace_callback('/[^\x21-\x7E]|[#()<>\[\]{}\/%]/', fn ($m) => sprintf('#%02X', ord($m[0])), substr($valor, 1));
        }
        if (! is_array($valor)) {
            throw new \InvalidArgumentException('Tipo não serializável: '.get_debug_type($valor));
        }
        if (isset($valor['__stream'])) {
            throw new \InvalidArgumentException('Streams não são serializados.');
        }
        if (isset($valor['__ref'])) {
            return (int) $valor['__ref'][0].' '.(int) $valor['__ref'][1].' R';
        }
        if (array_key_exists('__str', $valor)) {
            $s = (string) $valor['__str'];
            if (! empty($valor['__hex'])) {
                return '<'.strtoupper(bin2hex($s)).'>';
            }

            return '('.strtr($s, ['\\' => '\\\\', '(' => '\\(', ')' => '\\)', "\r" => '\\r', "\n" => '\\n']).')';
        }
        if (array_is_list($valor)) {
            return '['.implode(' ', array_map(self::serializar(...), $valor)).']';
        }
        $partes = [];
        foreach ($valor as $chave => $v) {
            if ($chave === '__dict') {
                continue;
            }
            $chave = (string) $chave;
            if (str_starts_with($chave, '__k')) {
                $chave = substr($chave, 3);   // chave escapada pelo Tokenizador
            }
            $partes[] = self::serializar('/'.$chave).' '.self::serializar($v);
        }

        return $partes ? '<< '.implode(' ', $partes).' >>' : '<< >>';
    }

    // ------------------------------------------------------------------ carga

    private function carregar(): void
    {
        $inicio = strpos(substr($this->b, 0, 1024), '%PDF-');
        if ($inicio === false) {
            throw new PdfNaoSuportado('Sem cabeçalho %PDF.');
        }
        $cauda = max(0, strlen($this->b) - 4096);
        $pos = strrpos($this->b, 'startxref', $cauda);
        if ($pos === false) {
            throw new PdfNaoSuportado('Sem startxref.');
        }
        $t = new Tokenizador($this->b, $pos + 9);
        $offset = $t->inteiro();
        if ($offset === null || $offset >= strlen($this->b)) {
            throw new PdfNaoSuportado('startxref inválido.');
        }
        $this->ultima = $offset;

        $vistos = [];
        $primeira = true;
        while ($offset !== null) {
            if (isset($vistos[$offset]) || count($vistos) >= self::MAX_REVISOES) {
                throw new PdfNaoSuportado('Cadeia /Prev em laço.');
            }
            $vistos[$offset] = true;
            [$trailer, $comprimida] = $this->lerSecao($offset);
            if (isset($trailer['Encrypt'])) {
                throw new PdfNaoSuportado('PDF criptografado.');
            }
            if (isset($trailer['XRefStm'])) {
                throw new PdfNaoSuportado('PDF híbrido (/XRefStm).');
            }
            if ($primeira) {
                $this->trailer = $trailer;
                $this->comprimida = $comprimida;
                $primeira = false;
            }
            $prev = $trailer['Prev'] ?? null;
            $offset = is_int($prev) || is_float($prev) ? (int) $prev : null;
            if ($offset !== null && ($offset < 0 || $offset >= strlen($this->b))) {
                throw new PdfNaoSuportado('/Prev fora do arquivo.');
            }
        }

        if (! isset($this->trailer['Root']['__ref'])) {
            throw new PdfNaoSuportado('Trailer sem /Root.');
        }
        $catalogo = $this->resolver($this->trailer['Root']);
        if (! is_array($catalogo) || ! isset($catalogo['Pages'])) {
            throw new PdfNaoSuportado('Catálogo ilegível.');
        }
        $this->montarPaginas($catalogo['Pages']);
        if (! $this->folhas) {
            throw new PdfNaoSuportado('PDF sem páginas.');
        }
    }

    /** @return array{0: array, 1: bool} [trailer, é xref stream] */
    private function lerSecao(int $offset): array
    {
        $t = new Tokenizador($this->b, $offset);
        if ($t->chave('xref')) {
            return [$this->lerTabelaClassica($t), false];
        }
        [$num, , $valor] = $this->lerIndireto($offset);
        if (! isset($valor['__stream']) || ($valor['__stream']['Type'] ?? null) !== '/XRef') {
            throw new PdfNaoSuportado('startxref não aponta para tabela.');
        }

        return [$this->lerXrefStream($valor), true];
    }

    private function lerTabelaClassica(Tokenizador $t): array
    {
        while (true) {
            if ($t->chave('trailer')) {
                $trailer = $t->valor();
                if (! is_array($trailer) || isset($trailer['__ref']) || isset($trailer['__str']) || array_is_list($trailer)) {
                    throw new PdfNaoSuportado('Trailer ilegível.');
                }

                return $trailer;
            }
            $ini = $t->inteiro();
            $qtd = $t->inteiro();
            if ($ini === null || $qtd === null) {
                throw new PdfNaoSuportado('Tabela xref ilegível.');
            }
            for ($i = 0; $i < $qtd; $i++) {
                $off = $t->inteiro();
                $gen = $t->inteiro();
                $tipo = $t->palavra();
                if ($off === null || $gen === null || ($tipo !== 'n' && $tipo !== 'f')) {
                    throw new PdfNaoSuportado('Entrada xref ilegível.');
                }
                $num = $ini + $i;
                if (! isset($this->xref[$num])) {
                    $this->xref[$num] = $tipo === 'n' && $off > 0 ? [1, $off, $gen] : [0, 0, $gen];
                }
            }
        }
    }

    private function lerXrefStream(array $stream): array
    {
        $dict = $stream['__stream'];
        if (! $stream['decodificado']) {
            throw new PdfNaoSuportado('Xref stream com filtro não suportado.');
        }
        $w = $dict['W'] ?? null;
        if (! is_array($w) || count($w) !== 3 || array_filter($w, fn ($x) => ! is_int($x) || $x < 0 || $x > 8)) {
            throw new PdfNaoSuportado('/W inválido.');
        }
        $size = $dict['Size'] ?? null;
        if (! is_int($size)) {
            throw new PdfNaoSuportado('/Size inválido.');
        }
        $index = $dict['Index'] ?? [0, $size];
        if (! is_array($index) || count($index) % 2) {
            throw new PdfNaoSuportado('/Index inválido.');
        }
        $dados = $stream['dados'];
        $largura = array_sum($w);
        if ($largura === 0) {
            throw new PdfNaoSuportado('/W sem largura.');
        }
        // Total de entradas limitado antes do laço: arquivo pequeno não pode pedir milhões de entradas.
        $total = 0;
        for ($k = 0; $k < count($index); $k += 2) {
            $qtd = $index[$k + 1] ?? null;
            if (! is_int($index[$k]) || ! is_int($qtd) || $index[$k] < 0 || $qtd < 0) {
                throw new PdfNaoSuportado('/Index inválido.');
            }
            $total += $qtd;
        }
        if ($total > $size || $total > self::MAX_ENTRADAS || $total > intdiv(strlen($dados), $largura)) {
            throw new PdfNaoSuportado('/Index maior que o xref stream.');
        }
        $pos = 0;
        for ($k = 0; $k < count($index); $k += 2) {
            [$ini, $qtd] = [$index[$k], $index[$k + 1]];
            for ($i = 0; $i < $qtd; $i++, $pos += $largura) {
                if ($pos + $largura > strlen($dados)) {
                    throw new PdfNaoSuportado('Xref stream curto.');
                }
                $campos = [];
                $p = $pos;
                foreach ($w as $j => $largCampo) {
                    $v = $largCampo === 0 ? ($j === 0 ? 1 : 0) : 0;
                    for ($x = 0; $x < $largCampo; $x++) {
                        $v = ($v << 8) | ord($dados[$p++]);
                    }
                    $campos[] = $v;
                }
                $num = $ini + $i;
                if (isset($this->xref[$num])) {
                    continue;
                }
                $this->xref[$num] = match ($campos[0]) {
                    1 => $campos[1] > 0 ? [1, $campos[1], $campos[2]] : [0, 0, 0],
                    2 => [2, $campos[1], $campos[2]],
                    default => [0, 0, 0],
                };
            }
        }

        return array_diff_key($dict, array_flip(['Type', 'W', 'Index', 'Filter', 'DecodeParms', 'Length']));
    }

    // ------------------------------------------------------------------ objetos

    private function carregarObjeto(int $num): mixed
    {
        if (array_key_exists($num, $this->cache)) {
            return $this->cache[$num];
        }
        $entrada = $this->xref[$num] ?? null;
        if ($entrada === null || $entrada[0] === 0) {
            return null;
        }
        if (isset($this->carregando[$num])) {
            throw new PdfNaoSuportado("Referência circular no objeto $num.");
        }
        $this->carregando[$num] = true;
        try {
            if ($entrada[0] === 1) {
                [$lido, $gen, $valor] = $this->lerIndireto($entrada[1]);
                if ($lido !== $num) {
                    throw new PdfNaoSuportado("Offset do objeto $num aponta para o objeto $lido.");
                }
                if ($gen !== $entrada[2]) {
                    $valor = null;   // geração diferente da tabela = objeto inexistente
                }
            } else {
                $valor = $this->objetoComprimido($entrada[1], $entrada[2], $num);
            }
        } finally {
            unset($this->carregando[$num]);
        }

        return $this->cache[$num] = $valor;
    }

    /** "num gen obj valor [stream...] endobj" no offset; @return array{0:int,1:int,2:mixed} */
    private function lerIndireto(int $offset): array
    {
        $t = new Tokenizador($this->b, $offset);
        $num = $t->inteiro();
        $gen = $t->inteiro();
        if ($num === null || $gen === null || ! $t->chave('obj')) {
            throw new PdfNaoSuportado("Objeto ilegível no offset $offset.");
        }
        $valor = $t->valor();
        $antes = $t->pos;
        if (is_array($valor) && ! array_is_list($valor) && ! isset($valor['__ref']) && ! isset($valor['__str']) && $t->chave('stream')) {
            $valor = $this->lerStream($valor, $t->pos);
        } else {
            $t->pos = $antes;
        }

        return [$num, $gen, $valor];
    }

    private function lerStream(array $dict, int $pos): array
    {
        if (($this->b[$pos] ?? '') === "\r") {
            $pos++;
        }
        if (($this->b[$pos] ?? '') === "\n") {
            $pos++;
        }
        $len = $this->resolver($dict['Length'] ?? null);
        $dados = null;
        if (is_int($len) && $len >= 0 && $pos + $len <= strlen($this->b)) {
            $t = new Tokenizador($this->b, $pos + $len);
            if ($t->chave('endstream')) {
                $dados = substr($this->b, $pos, $len);
            }
        }
        if ($dados === null) {   // /Length errado: procura endstream
            $fim = strpos($this->b, 'endstream', $pos);
            if ($fim === false) {
                throw new PdfNaoSuportado('Stream sem endstream.');
            }
            $dados = substr($this->b, $pos, $fim - $pos);
            $dados = str_ends_with($dados, "\r\n") ? substr($dados, 0, -2) : (str_ends_with($dados, "\n") || str_ends_with($dados, "\r") ? substr($dados, 0, -1) : $dados);
        }
        [$dados, $ok] = $this->decodificar($dict, $dados);

        return ['__stream' => $dict, 'dados' => $dados, 'decodificado' => $ok];
    }

    /** @return array{0:string,1:bool} */
    private function decodificar(array $dict, string $dados): array
    {
        $filtros = $this->resolver($dict['Filter'] ?? []);
        $filtros = is_string($filtros) ? [$filtros] : (array) $filtros;
        if ($filtros === []) {
            return [$dados, true];
        }
        if (count($filtros) !== 1 || ! in_array($this->resolver($filtros[0]), ['/FlateDecode', '/Fl'], true)) {
            return [$dados, false];
        }
        $saida = Filtros::inflar($dados);
        if ($saida === null) {
            return [$dados, false];
        }
        $parms = $this->resolver($dict['DecodeParms'] ?? null);
        if (is_array($parms) && array_is_list($parms)) {
            $parms = $this->resolver($parms[0] ?? null);
        }
        $pred = is_array($parms) ? (int) $this->resolver($parms['Predictor'] ?? 1) : 1;
        if ($pred <= 1) {
            return [$saida, true];
        }
        if ($pred < 10) {
            return [$dados, false];   // preditor TIFF: não suportado
        }
        $desp = Filtros::despredizerPng(
            $saida,
            (int) $this->resolver($parms['Colors'] ?? 1),
            (int) $this->resolver($parms['BitsPerComponent'] ?? 8),
            (int) $this->resolver($parms['Columns'] ?? 1),
        );

        return $desp === null ? [$dados, false] : [$desp, true];
    }

    private function objetoComprimido(int $stm, int $indice, int $num): mixed
    {
        if (! isset($this->indicesStm[$stm])) {
            $s = $this->carregarObjeto($stm);
            if (! isset($s['__stream']) || ($s['__stream']['Type'] ?? null) !== '/ObjStm' || ! $s['decodificado']) {
                throw new PdfNaoSuportado("Objeto $stm não é /ObjStm legível.");
            }
            $n = $this->resolver($s['__stream']['N'] ?? null);
            $first = $this->resolver($s['__stream']['First'] ?? null);
            if (! is_int($n) || ! is_int($first) || $n < 0 || $first < 0) {
                throw new PdfNaoSuportado('/ObjStm sem /N ou /First.');
            }
            $t = new Tokenizador($s['dados']);
            $mapa = [];
            for ($i = 0; $i < $n; $i++) {
                $o = $t->inteiro();
                $off = $t->inteiro();
                if ($o === null || $off === null) {
                    throw new PdfNaoSuportado('Cabeçalho de /ObjStm ilegível.');
                }
                $mapa[$o] = $first + $off;
            }
            $this->indicesStm[$stm] = ['mapa' => $mapa, 'dados' => $s['dados']];
        }
        $info = $this->indicesStm[$stm];
        if (! isset($info['mapa'][$num])) {
            throw new PdfNaoSuportado("Objeto $num ausente do /ObjStm $stm.");
        }

        return (new Tokenizador($info['dados'], $info['mapa'][$num]))->valor();
    }

    /** Valor resolvido como lista: array PDF como está; um valor solto (ex.: um dicionário) vira [valor]. */
    private function lista(mixed $v): array
    {
        $v = $this->resolver($v);
        if ($v === null) {
            return [];
        }

        return is_array($v) && array_is_list($v) ? $v : [$v];
    }

    private function resolver(mixed $v): mixed
    {
        for ($i = 0; is_array($v) && isset($v['__ref']) && $i < 32; $i++) {
            [$num, $gen] = $v['__ref'];
            $v = $gen === $this->geracao($num) ? $this->carregarObjeto($num) : null;
        }

        return $v;
    }

    // ------------------------------------------------------------------ páginas

    private function montarPaginas(mixed $raiz): void
    {
        $herdaveis = ['MediaBox', 'CropBox', 'Rotate', 'Resources'];
        $pilha = [[$raiz, []]];
        $vistos = [];
        while ($pilha) {
            [$ref, $herdado] = array_pop($pilha);
            if (! isset($ref['__ref'])) {
                throw new PdfNaoSuportado('Árvore de páginas sem referências.');
            }
            [$num, $gen] = $ref['__ref'];
            if (isset($vistos[$num]) || count($vistos) > 100000) {
                throw new PdfNaoSuportado('Árvore de páginas em laço.');
            }
            $vistos[$num] = true;
            $no = $gen === $this->geracao($num) ? $this->carregarObjeto($num) : null;
            if (! is_array($no) || array_is_list($no) || isset($no['__stream'])) {
                throw new PdfNaoSuportado("Nó de página $num ilegível.");
            }
            foreach ($herdaveis as $chave) {
                if (isset($no[$chave])) {
                    $herdado[$chave] = $no[$chave];
                }
            }
            $kids = $this->resolver($no['Kids'] ?? null);
            if (($no['Type'] ?? null) === '/Page' || ! is_array($kids)) {
                $this->folhas[] = ['num' => $num, 'gen' => $this->geracao($num), 'herdado' => $herdado];

                continue;
            }
            foreach (array_reverse($kids) as $filho) {
                $pilha[] = [$filho, $herdado];
            }
        }
    }

    /** @return float[]|null [x0, y0, x1, y1] normalizado */
    private function retangulo(mixed $v): ?array
    {
        $v = $this->resolver($v);
        if (! is_array($v) || ! array_is_list($v) || count($v) !== 4) {
            return null;
        }
        $n = [];
        foreach ($v as $x) {
            $x = $this->resolver($x);
            if (! is_int($x) && ! is_float($x)) {
                return null;
            }
            $n[] = (float) $x;
        }
        if ($n[0] == $n[2] || $n[1] == $n[3]) {
            return null;
        }

        return [min($n[0], $n[2]), min($n[1], $n[3]), max($n[0], $n[2]), max($n[1], $n[3])];
    }
}
