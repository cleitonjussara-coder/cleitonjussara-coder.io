<?php

namespace App\Services;

use App\Models\Nota;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Support\Facades\Log;

/**
 * Lê os campos de uma foto de nota fiscal (cupom NFC-e, DANFE, NFS-e, recibo)
 * com um modelo de visão (10/10/2026). No app é a PRIMEIRA leitura (com
 * internet); o Tesseract do aparelho fica de reserva.
 *
 * Uma IA pode errar ou "completar" dígitos — e aqui o erro vira despesa
 * lançada. Por isso NADA do que ela devolve é aceito sem conferir:
 *   CNPJ       → dígitos verificadores
 *   chave (44) → dígito verificador + UF, AAMM, modelo e CNPJ embutido plausíveis;
 *                se confere, o CNPJ dela manda (e a razão social lida de outra
 *                empresa é descartada) e a data tem que cair no mês dela
 *   chave NFS-e (50) → estrutura (UF, tipo de inscrição, mês e ano plausíveis)
 *   data       → AAAA-MM-DD real, de 2000 até amanhã (nunca no futuro)
 *   valor      → número > 0 e abaixo de R$ 1 milhão; formato ambíguo
 *                ("1.234", "12,345") vira null em vez de chute
 *   número/série → um único grupo de dígitos
 * O que não passa vira null e o app preenche pelo Tesseract ou à mão. O
 * resultado é sempre uma SUGESTÃO que a pessoa confere antes de salvar.
 */
class LeitorNota
{
    private const CAMPOS = ['cnpj', 'razao_social', 'valor', 'data', 'numero', 'serie', 'chave', 'chave_nfse', 'placa', 'hora', 'portal_nfse', 'cortado', 'quantidade_notas', 'rotacao'];

    private const UFS = ['11', '12', '13', '14', '15', '16', '17', '21', '22', '23', '24', '25', '26', '27', '28', '29',
        '31', '32', '33', '35', '41', '42', '43', '50', '51', '52', '53'];

    private const PROMPT = 'Esta é a foto de um documento fiscal brasileiro (cupom NFC-e, DANFE, nota de serviço NFS-e ou recibo). '
        .'Extraia SOMENTE os campos abaixo e responda apenas com JSON, sem texto fora do JSON: '
        .'{"cnpj": "...", "razao_social": "...", "valor": 0.00, "data": "AAAA-MM-DD", "numero": "...", "serie": "...", "chave": "...", "chave_nfse": "...", "placa": "...", "hora": "HH:MM:SS", "dfe": "...", "portal": "...", "cortado": false, "quantidade_notas": 1, "rotacao": 0} '
        .'Regras: '
        .'cnpj = CNPJ do ESTABELECIMENTO EMITENTE (quem vendeu ou prestou o serviço), só os 14 dígitos; nunca o CPF ou CNPJ do consumidor/tomador. '
        .'razao_social = nome do emitente. '
        .'valor = o VALOR PAGO: o que realmente foi pago, ou seja, a soma das formas de pagamento (cartão, dinheiro, pix) menos o troco. '
        .'Se o cupom tiver acréscimo, desconto ou arredondamento, vale o "Valor Pago" ou "Valor a pagar", NÃO o "Valor Total" dos itens. '
        .'Em reais, como número JSON com ponto decimal (ex.: 123.45); não some os itens e não use tributos. '
        .'data = data de EMISSÃO no formato AAAA-MM-DD. '
        .'numero e serie = somente o número e a série do documento, um único número cada. '
        .'Exceção: em recibo de pedágio o numero é o código "SEQ No" (8-4-4-4-12 caracteres hexadecimais com hífens), copie-o inteiro. '
        /* 03/12/2026: duas passagens da EcoRodovias e dois comprovantes da lavanderia, mesmo dia e valor, só se separam pelo número */
        .'Recibo de pedágio sem "SEQ No" e sem "DFE" visíveis na foto (só a parte "Registro de Passagem Veicular"): numero = os dígitos depois de "COMPR:" (a autorização e o ARQC do cartão NÃO são o número); a data vem como "07.10.26-08:56" = 07/10/2026 às 08:56. '
        .'Comprovante da maquininha Stone sem nota fiscal junto: numero = os dígitos depois de "AUT". '
        .'dfe = somente em recibo de pedágio que traga "DFE N:" ou "ID RECIBO/DFE:" (ex.: "DFE N: JLEE546J82JK", "ID RECIBO/DFE:PKPM242B8334/" → "PKPM242B8334", "Recibo:NLOLUCVB828M"): copie o código inteiro, com letras e números; nesse caso deixe numero null (DOC, NSU e autorização "A:" do cartão não são o número). '
        /* 25/11/2026 (pedido do Cleiton): a empresa tem várias antenas Starlink e cada uma gera um recibo igual no valor */
        .'Recibo da Starlink: numero = o código da fatura que começa com "INV-" (ex.: "INV-DF-BRA-24033363-67467-46"), copiado inteiro com letras e hífens; '
        .'a "Conta do cliente" ("ACC-...") NÃO é o número; "ID do IVA" é o CNPJ do cliente, NÃO o do emitente; valor = a linha "Pagamento" (não o "Subtotal" nem o "Total devido"); data = "Data da fatura". '
        .'placa = placa do veículo, somente se o documento trouxer (recibo de pedágio: "Placa: ABC1D23"), 7 caracteres sem hífen. '
        .'hora = o horário impresso ao lado da data em recibo, comprovante de cartão ou recibo de pedágio (ex.: "04.11.2026 09:44:18" → "09:44:18", "14/11/2026 · 16:10" → "16:10"), formato HH:MM:SS (ou HH:MM se não houver segundos). '
        .'portal = somente em recibo de pedágio: o site impresso para gerar a NFS-e ou o documento fiscal (ex.: "https://nfsevia.ecorodovias.com.br", "WWW.WAY153.COM.BR"), copiado inteiro; se estiver partido em duas linhas, junte. '
        .'chave = chave de acesso de 44 dígitos (NF-e/NFC-e), somente se estiver impressa e totalmente legível. '
        .'chave_nfse = se a chave impressa tiver 50 dígitos (NFS-e nacional), escreva os 50 dígitos aqui e deixe chave null. '
        .'Use null em todo campo que não esteja legível com segurança. Não invente, corte nem complete dígitos. '
        .'Não escreva o CPF do consumidor em nenhum campo. '
        /* 07/11/2026 (pedido do Cleiton, DANFE fotografado com o lado de fora): só importa o que permite achar a nota de novo
           — com a chave tira-se a 2ª via. Texto de endereço, nome ou itens cortado não barra. O app barra quando vem true. */
        .'cortado = true somente se a borda da foto cortou (ficou pela metade ou fora da imagem) alguma destas informações: '
        .'a chave de acesso, o valor total/valor pago, ou o número e a série do documento. '
        .'A chave conta como legível se os dígitos impressos OU o QR Code (ou o código de barras) estiverem inteiros na foto: dígito comido pela impressora com o QR inteiro não é corte. '
        .'Qualquer outro texto cortado (nome, endereço, itens, tributos, margem), o papel encostando na borda ou texto mal impresso pela própria impressora NÃO contam: cortado = false. Na dúvida, false. '
        /* 20/11/2026 (pedido do Cleiton): no lançamento de várias notas a pessoa pode juntar vários cupons numa foto só;
           cada lançamento é de UM documento. O app avisa quando vem 2 ou mais. */
        .'quantidade_notas = quantos documentos fiscais DIFERENTES (cupons, notas, recibos de emitentes ou números diferentes) aparecem na foto, como número inteiro. '
        .'O comprovante do cartão (via do cliente) junto da própria nota, a 2ª via do mesmo documento e as várias páginas ou partes de um mesmo documento contam como 1. '
        .'Mas um recibo/nota fiscal de bloco (manuscrito ou impresso) junto de um cupom fiscal de OUTRO estabelecimento, ou dois cupons de emitentes, números ou datas diferentes, mesmo um sobre o outro ou dobrados, são 2 ou mais. Na dúvida entre a via do mesmo documento e outro documento, conte pelo emitente: emitentes diferentes = documentos diferentes. '
        /* 21/11/2026: no lançamento de várias notas o app deixou de descobrir o lado da nota pelo leitor de texto do
           aparelho (segundos por foto); a IA, que já lê a nota, diz quanto girar */
        .'rotacao = quantos graus a FOTO precisa girar no sentido horário para o texto do documento ficar em pé, de cima para baixo: 0, 90, 180 ou 270. Foto já em pé: 0. '
        .'Olhe o sentido do texto antes de responder: se o cabeçalho (nome da empresa, CNPJ) está embaixo e de cabeça para baixo, é 180; se as linhas correm na vertical, é 90 (topo do texto à esquerda da foto) ou 270 (topo à direita). Não responda 0 por padrão.';

    public function __construct(private VisaoIa $ia) {}

    public function disponivel(): bool
    {
        return $this->ia->disponivel();
    }

    /** Por que a última leitura não trouxe texto (ver VisaoIa::$ultimoMotivo); null se trouxe. */
    public function ultimoMotivo(): ?string
    {
        return $this->ia->ultimoMotivo;
    }

    /**
     * @return array<string, mixed>|null null = a IA não respondeu (sem chave, rede, saldo, recusa);
     *                                   senão as oito chaves de CAMPOS, cada uma já validada ou null
     */
    public function ler(string $bytes, string $mime = 'image/jpeg'): ?array
    {
        $inicio = microtime(true);
        $texto = $this->perguntar($bytes, $mime, self::PROMPT, 1500, 25);

        /* 2ª tentativa (14/10/2026): cupom amassado/torto às vezes faz o modelo "pensar" até estourar o limite e
           não sobrar resposta (200 OK sem texto), ou ele responde sem o JSON. Isso é passageiro — repete UMA vez,
           com bem mais espaço e pedindo só o JSON. Recusa, falta de saldo e erro de rede NÃO repetem. O app espera
           45 s; a 2ª tentativa usa só o que sobrou desse tempo. */
        if ($this->valeTentarDeNovo($texto)) {
            $restante = (int) floor(42 - (microtime(true) - $inicio));
            if ($restante >= 8) {
                Log::warning('LeitorNota: sem resposta útil, tentando de novo', ['motivo' => $this->ia->ultimoMotivo ?? 'sem_json']);
                $texto = $this->perguntar($bytes, $mime, self::PROMPT.' Responda SOMENTE com o JSON, curto, sem explicação.', 4000, min(25, $restante));
                if ($texto === null) {
                    Log::warning('LeitorNota: a 2ª tentativa também não trouxe texto', ['motivo' => $this->ia->ultimoMotivo]);
                }
            }
        }

        return $texto === null ? null : $this->validar($texto);
    }

    private function perguntar(string $bytes, string $mime, string $pedido, int $maxTokens, int $timeout): ?string
    {
        return $this->ia->perguntar(
            'nota',
            (string) config('petermann.anthropic.modelo_nota'),
            $bytes,
            $mime,
            $pedido,
            $maxTokens,
            (string) config('petermann.anthropic.effort_nota'),
            $timeout,
        );
    }

    /** Falha passageira: o modelo gastou o limite/não escreveu nada, ou respondeu sem JSON. */
    private function valeTentarDeNovo(?string $texto): bool
    {
        if ($texto === null) {
            return in_array($this->ia->ultimoMotivo, ['max_tokens', 'sem_texto'], true);
        }

        return ! preg_match('/\{.*\}/s', $texto);
    }

    /** Extrai o JSON do texto do modelo e confere cada campo. Sempre devolve as chaves de CAMPOS. */
    public function validar(string $texto): array
    {
        $out = array_fill_keys(self::CAMPOS, null);
        if (! preg_match('/\{.*\}/s', $texto, $m)) {
            return $out;
        }
        $j = json_decode($m[0], true);
        if (! is_array($j)) {
            return $out;
        }

        $chave = $this->soDigitos($j['chave'] ?? null);
        if ($chave !== null && strlen($chave) === 44 && $this->chaveValida($chave) && $this->chavePlausivel($chave)) {
            $out['chave'] = $chave;
        }
        $nfse = $this->soDigitos($j['chave_nfse'] ?? null);
        if ($nfse !== null && strlen($nfse) === 50 && $this->chaveNfsePlausivel($nfse)) {
            $out['chave_nfse'] = $nfse;
        }

        $cnpj = $this->soDigitos($j['cnpj'] ?? null);
        if ($cnpj !== null && strlen($cnpj) === 14 && $this->cnpjValido($cnpj)) {
            $out['cnpj'] = $cnpj;
        }
        $rs = $j['razao_social'] ?? null;
        if (is_string($rs)) {
            $rs = trim(preg_replace('/\s+/u', ' ', $rs));
            $out['razao_social'] = ($rs !== '' && mb_strlen($rs) <= 120) ? $rs : null;
        }
        /* a chave tem dígito verificador próprio: se ela confere, o CNPJ dela vale mais que o lido solto —
           e se o CNPJ lido era OUTRO, a razão social lida era dessa outra empresa */
        if ($out['chave'] !== null) {
            $doChave = substr($out['chave'], 6, 14);
            if ($this->cnpjValido($doChave)) {
                if ($out['cnpj'] !== null && $out['cnpj'] !== $doChave) {
                    $out['razao_social'] = null;
                }
                $out['cnpj'] = $doChave;
            }
        }

        $out['valor'] = $this->valor($j['valor'] ?? null);
        $out['data'] = $this->data($j['data'] ?? null);
        /* a data de emissão cai no mês da chave (AAMM): dia e mês trocados passam no formato mas não aqui */
        if ($out['data'] !== null && $out['chave'] !== null && substr($out['data'], 2, 2).substr($out['data'], 5, 2) !== substr($out['chave'], 2, 4)) {
            $out['data'] = null;
        }

        /* recibo de pedágio: o número é o "SEQ No" (UUID com letras), único caso em que o número não é só dígitos */
        $seq = is_string($j['numero'] ?? null) ? strtoupper(trim($j['numero'])) : '';
        $out['numero'] = preg_match('/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/', $seq)
            ? $seq
            : self::faturaStarlink($seq) ?? $this->grupoDeDigitos($j['numero'] ?? null, 9, true);
        /* Starlink: "ID do IVA" é o CNPJ do cliente (a própria empresa), nunca o do emitente */
        if ($out['cnpj'] === Nota::CNPJ_EMPRESA && (self::faturaStarlink($seq) !== null || stripos((string) $out['razao_social'], 'starlink') !== false)) {
            $out['cnpj'] = null;
        }
        /* recibo da WAY 153: o "DFE N:" vem em campo próprio, para o numero seguir recusando letras nas outras notas */
        /* Rota dos Grãos imprime "ID RECIBO/DFE:PKPM242B8334/": a barra do fim não faz parte do código */
        $dfe = is_string($j['dfe'] ?? null) ? strtoupper(trim($j['dfe'], " \t\n\r\0\x0B/")) : '';
        /* EPR Triângulo (09/11/2026): o recibo traz também "DOC:504295698" e "A:674164" do cartão — se a IA pôs um desses
           no numero, o DFE vale mais (só o SEQ No, que é o número do recibo de outra concessionária, fica na frente) */
        $ehSeq = $out['numero'] !== null && str_contains($out['numero'], '-');
        if (! $ehSeq && preg_match('/^(?=.*[A-Z])(?=.*[0-9])[0-9A-Z]{6,20}$/', $dfe)) {
            $out['numero'] = $dfe;
        } elseif ($out['numero'] === null && preg_match('/^[0-9A-Z]{6,20}$/', $dfe)) {
            $out['numero'] = $dfe;
        }
        $out['serie'] = $this->grupoDeDigitos($j['serie'] ?? null, 3, false);
        $out['placa'] = $this->placa($j['placa'] ?? null);
        $out['hora'] = self::hora($j['hora'] ?? null);
        $out['portal_nfse'] = Nota::portalNormalizado($j['portal'] ?? null);
        /* só true/false de verdade: "sim", 1 ou texto viram null (o app não barra no que não é certeza) */
        $out['cortado'] = is_bool($j['cortado'] ?? null) ? $j['cortado'] : null;
        /* 20/11/2026: só inteiro de 1 a 20 (texto, decimal ou zero viram null: o app não avisa no que não é certeza) */
        $q = $j['quantidade_notas'] ?? null;
        $out['quantidade_notas'] = (is_int($q) && $q >= 1 && $q <= 20) ? $q : null;
        /* 21/11/2026: só os quatro giros retos (outro valor vira null: o app não gira no que não é certeza) */
        $rot = $j['rotacao'] ?? null;
        $out['rotacao'] = (is_int($rot) && in_array($rot, [0, 90, 180, 270], true)) ? $rot : null;
        /* a chave conferiu pelo dígito verificador e o valor e o número foram lidos: a nota é achável (2ª via) — não barra */
        if ($out['cortado'] === true && ($out['chave'] !== null || $out['chave_nfse'] !== null) && $out['valor'] !== null && $out['numero'] !== null) {
            $out['cortado'] = false;
        }

        return $out;
    }

    /** Número da fatura da Starlink: "INV-DF-BRA-24033363-67467-46" (25/11/2026). A conta "ACC-…" se repete todo mês e não passa. */
    private static function faturaStarlink(string $v): ?string
    {
        $v = preg_replace('/\s+/', '', $v);

        return preg_match('/^INV-(?:[A-Z]{2,4}-){0,3}\d{4,12}-\d{3,8}-\d{1,4}$/', $v) && strlen($v) <= 40 ? $v : null;
    }

    /** Hora do recibo de pedágio: "09:44:18" ou "09:44"; qualquer outra coisa vira null. */
    public static function hora(mixed $v): ?string
    {
        if (! is_string($v)) {
            return null;
        }

        return preg_match('/^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$/', trim($v)) ? trim($v) : null;
    }

    /** Placa antiga (ABC1234) ou Mercosul (ABC1D23); hífen e espaço saem. Qualquer outra coisa vira null. */
    private function placa(mixed $v): ?string
    {
        if (! is_string($v)) {
            return null;
        }
        $p = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $v));
        /* EPR Triângulo (09/11/2026): "TX11F14" é TXI1F14 — nas 3 primeiras posições só cabe letra (exige uma letra de verdade) */
        if (strlen($p) === 7 && preg_match('/[A-Z]/', substr($p, 0, 3))) {
            $p = strtr(substr($p, 0, 3), '0158', 'OISB').substr($p, 3);
        }

        return preg_match('/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/', $p) ? $p : null;
    }

    private function soDigitos(mixed $v): ?string
    {
        if (! is_string($v) && ! is_int($v)) {
            return null;
        }
        $d = preg_replace('/\D/', '', (string) $v);

        return $d === '' ? null : $d;
    }

    /** Aceita UM grupo de dígitos (com "Nº" na frente ou ponto de milhar). "2026/123" ou "A1" não viram outro número. */
    private function grupoDeDigitos(mixed $v, int $max, bool $positivo): ?string
    {
        if (is_int($v)) {
            $v = (string) $v;
        }
        if (! is_string($v) || ! preg_match('/^\s*(?:n[º°o.]*\s*)?(\d{1,3}(?:\.\d{3})+|\d+)\s*$/iu', $v, $m)) {
            return null;
        }
        $d = str_replace('.', '', $m[1]);
        if (strlen($d) > $max || ($positivo && (int) $d <= 0)) {
            return null;
        }
        $d = ltrim($d, '0');

        return $d === '' ? '0' : $d;
    }

    private function valor(mixed $v): ?float
    {
        if (is_string($v)) {
            $s = trim(str_ireplace(['R$', ' '], '', $v));
            if ($s === '' || ! preg_match('/^\d[\d.,]*$/', $s)) {
                return null;
            }
            if (preg_match('/[.,]/', $s)) {
                /* o separador decimal é o ÚLTIMO "." ou "," e só vale com 1 ou 2 dígitos depois;
                   "1.234" e "12,345" são ambíguos (milhar ou decimal?) — melhor null que um valor 1000x errado */
                $p = max((int) strrpos($s, ','), (int) strrpos($s, '.'));
                $int = substr($s, 0, $p);
                $dec = substr($s, $p + 1);
                if (! preg_match('/^\d{1,2}$/', $dec)
                    || ! preg_match('/^\d+$|^\d{1,3}([.,]\d{3})+$/', $int)
                    || (str_contains($int, '.') && str_contains($int, ','))) {
                    return null;
                }
                $s = preg_replace('/\D/', '', $int).'.'.$dec;
            }
            $v = $s;
        }
        if (! is_numeric($v)) {
            return null;
        }
        $f = round((float) $v, 2);

        return ($f > 0 && $f < 1000000) ? $f : null;
    }

    private function data(mixed $v): ?string
    {
        if (! is_string($v) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $v)) {
            return null;
        }
        $tz = new DateTimeZone('America/Sao_Paulo');
        $d = DateTimeImmutable::createFromFormat('!Y-m-d', $v, $tz);
        if (! $d || $d->format('Y-m-d') !== $v) {          // 2026-02-31 etc.
            return null;
        }
        $amanha = (new DateTimeImmutable('now', $tz))->modify('+1 day')->setTime(23, 59, 59);

        return ($d >= new DateTimeImmutable('2000-01-01', $tz) && $d <= $amanha) ? $v : null;
    }

    public function cnpjValido(string $c): bool
    {
        if (strlen($c) !== 14 || preg_match('/^(\d)\1{13}$/', $c)) {
            return false;
        }
        foreach ([12 => [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], 13 => [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]] as $pos => $pesos) {
            $soma = 0;
            foreach ($pesos as $i => $p) {
                $soma += (int) $c[$i] * $p;
            }
            $r = $soma % 11;
            if ((int) $c[$pos] !== ($r < 2 ? 0 : 11 - $r)) {
                return false;
            }
        }

        return true;
    }

    public function chaveValida(string $c): bool
    {
        if (strlen($c) !== 44) {
            return false;
        }
        $soma = 0;
        $peso = 2;
        for ($i = 42; $i >= 0; $i--) {
            $soma += (int) $c[$i] * $peso;
            $peso = $peso === 9 ? 2 : $peso + 1;
        }
        $r = $soma % 11;

        return (int) $c[43] === ($r < 2 ? 0 : 11 - $r);
    }

    /** O dígito verificador sozinho deixa passar ~10% das chaves aleatórias; aqui entram UF, AAMM, modelo e CNPJ embutido. */
    public function chavePlausivel(string $c): bool
    {
        if (! in_array(substr($c, 0, 2), self::UFS, true)) {
            return false;
        }
        $ano = 2000 + (int) substr($c, 2, 2);
        $mes = (int) substr($c, 4, 2);
        $hoje = new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo'));
        if ($mes < 1 || $mes > 12 || $ano < 2006 || $ano > (int) $hoje->format('Y') + 1) {
            return false;
        }
        if (! in_array(substr($c, 20, 2), ['55', '65', '59'], true)) {
            return false;
        }
        $emitente = substr($c, 6, 14);

        return $this->cnpjValido($emitente) || str_starts_with($emitente, '000');   // 000 + CPF: NF-e de produtor rural
    }

    /** Mesma checagem estrutural do NFCE.parseChaveNfse50 do app. */
    public function chaveNfsePlausivel(string $c): bool
    {
        if (strlen($c) !== 50 || ! in_array(substr($c, 0, 2), self::UFS, true) || ! in_array($c[8], ['1', '2'], true)) {
            return false;
        }
        /* build 585 (09/11/2026): DV módulo 11 sobre os 49 primeiros dígitos, como na NF-e. A IA trocava um dígito
           da chave longa e o app gravava uma chave que não existe. */
        $soma = 0;
        $peso = 2;
        for ($i = 48; $i >= 0; $i--) {
            $soma += (int) $c[$i] * $peso;
            $peso = $peso === 9 ? 2 : $peso + 1;
        }
        $r = $soma % 11;
        if ((int) $c[49] !== ($r < 2 ? 0 : 11 - $r)) {
            return false;
        }
        $ano = 2000 + (int) substr($c, 36, 2);
        $mes = (int) substr($c, 38, 2);
        $hoje = new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo'));

        return $mes >= 1 && $mes <= 12 && $ano >= 2023 && $ano <= (int) $hoje->format('Y') + 1;
    }
}
