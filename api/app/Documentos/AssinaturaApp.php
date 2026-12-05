<?php

namespace App\Documentos;

use App\Documentos\Models\AssinaturaCodigo;
use App\Documentos\Models\DocumentoDestinatario;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Resend\Laravel\Facades\Resend;
use Throwable;

/**
 * Assinatura pelo app (reserva de quem não tem gov.br prata/ouro), 10/11/2026.
 * Código de 6 dígitos por e-mail (vale 10 min, no máximo 5 tentativas, guardado só como hash),
 * desenho da assinatura feito com o dedo e selfie.
 */
class AssinaturaApp
{
    public const VALIDADE_MIN = 10;

    public const MAX_TENTATIVAS = 5;

    /** Mínimo de pixels escuros para o desenho não contar como em branco. */
    public const MIN_PIXELS_ESCUROS = 300;

    public const SELFIE_MAX_LADO = 4096;

    public const SELFIE_MAX_PIXELS = 12_000_000;

    /** Lado maior da selfie gravada. */
    public const SELFIE_LADO_GRAVADO = 1280;

    /** Teto de pixels do desenho (evita imagem gigante comprimida estourar a memória). */
    private const MAX_PIXELS = 4_000_000;

    /**
     * Invalida o código anterior, cria um novo, manda por e-mail e grava o evento codigo_enviado. Devolve false quando o
     * e-mail NÃO saiu (04/12/2026, verificação de 30/11, defeito 9): o app dizia "código enviado" e a pessoa esperava e
     * gastava tentativas. Nesse caso o código novo é invalidado na hora e quem chama avisa para tentar de novo.
     */
    public function enviarCodigo(DocumentoDestinatario $d, Request $r): bool
    {
        $agora = now('America/Sao_Paulo');
        $codigo = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        $novo = DB::transaction(function () use ($d, $r, $agora, $codigo) {
            /* o código anterior deixa de valer: só o último pedido conta */
            AssinaturaCodigo::where('destinatario_id', $d->id)->whereNull('usado_em')
                ->where('expira_em', '>', $agora->format('Y-m-d H:i:s'))
                ->update(['expira_em' => $agora->copy()->subSecond()->format('Y-m-d H:i:s')]);

            $novo = AssinaturaCodigo::create([
                'id' => (string) Str::uuid(), 'destinatario_id' => $d->id,
                'codigo_hash' => Hash::make($codigo), 'expira_em' => $agora->copy()->addMinutes(self::VALIDADE_MIN),
                'tentativas' => 0,
            ]);
            Fluxo::registrar($d, 'codigo_enviado', $r);

            return $novo;
        });

        if ($this->email($d, $codigo)) {
            return true;
        }
        /* ninguém recebeu este código: não fica valendo */
        $novo->forceFill(['expira_em' => now('America/Sao_Paulo')->subSecond()])->save();

        return false;
    }

    /**
     * Confere o código do último pedido. Toda conferência soma uma tentativa; recusa código vencido,
     * já usado ou depois de 5 tentativas. Quando confere, o código fica marcado como usado.
     */
    public function conferirCodigo(DocumentoDestinatario $d, string $codigo): bool
    {
        return DB::transaction(function () use ($d, $codigo) {
            $c = AssinaturaCodigo::where('destinatario_id', $d->id)
                ->orderByDesc('created_at')->orderByDesc('expira_em')->lockForUpdate()->first();
            if (! $c) {
                return false;
            }
            $tentativas = (int) $c->tentativas + 1;
            $c->forceFill(['tentativas' => min($tentativas, 255)])->save();

            $agora = now('America/Sao_Paulo')->format('Y-m-d H:i:s');
            if ($c->usado_em || (string) $c->getRawOriginal('expira_em') <= $agora || $tentativas > self::MAX_TENTATIVAS) {
                return false;
            }
            if (! preg_match('/^\d{6}$/', $codigo) || ! Hash::check($codigo, (string) $c->codigo_hash)) {
                return false;
            }
            $c->forceFill(['usado_em' => now('America/Sao_Paulo')])->save();

            return true;
        });
    }

    /** PNG que o GD decodifica e com pelo menos 300 pixels escuros (luminância < 128, sobre fundo branco). */
    public function desenhoValido(string $png): bool
    {
        if (! str_starts_with($png, "\x89PNG\r\n\x1a\n")) {
            return false;
        }
        $info = @getimagesizefromstring($png);
        if (! $info || ($info[2] ?? null) !== IMAGETYPE_PNG || $info[0] * $info[1] > self::MAX_PIXELS) {
            return false;
        }
        $img = @imagecreatefromstring($png);
        if (! $img) {
            return false;
        }
        if (! imageistruecolor($img)) {
            imagepalettetotruecolor($img);
        }

        $w = imagesx($img);
        $h = imagesy($img);
        $escuros = 0;
        for ($y = 0; $y < $h; $y++) {
            for ($x = 0; $x < $w; $x++) {
                $c = imagecolorat($img, $x, $y);
                $alfa = (($c >> 24) & 0x7F) / 127; // 0 opaco, 1 transparente
                $lum = 0.299 * (($c >> 16) & 0xFF) + 0.587 * (($c >> 8) & 0xFF) + 0.114 * ($c & 0xFF);
                $lum = $lum * (1 - $alfa) + 255 * $alfa; // transparente conta como o fundo branco
                if ($lum < 128 && ++$escuros >= self::MIN_PIXELS_ESCUROS) {
                    imagedestroy($img);

                    return true;
                }
            }
        }
        imagedestroy($img);

        return false;
    }

    /** Selfie aceita: até 4096 px por lado e 12 megapixels (conferido pelo cabeçalho, antes de decodificar). */
    public static function selfieCabe(int $largura, int $altura): bool
    {
        return $largura > 0 && $altura > 0
            && $largura <= self::SELFIE_MAX_LADO && $altura <= self::SELFIE_MAX_LADO
            && $largura * $altura <= self::SELFIE_MAX_PIXELS;
    }

    /**
     * Selfie reduzida para no máximo 1280 px no lado maior e reencodada em JPEG (qualidade 85) pelo GD.
     * Reencodar descarta EXIF e GPS. Devolve null se o GD não ler a imagem.
     */
    public function reduzirSelfie(string $bytes): ?string
    {
        /* 12 Mpx ocupam ~48 MB descompactados no GD e cabem nos 128 MB padrão; isto é só folga durante a redução */
        $limiteAntes = ini_get('memory_limit');
        $precisa = memory_get_usage() + 256 * 1024 * 1024;
        if ($limiteAntes !== '-1' && $limiteAntes !== false && self::bytesDoIni($limiteAntes) < $precisa) {
            @ini_set('memory_limit', (string) $precisa);
        }
        try {
            return $this->reencodarSelfie($bytes);
        } finally {
            if ($limiteAntes !== false) {
                @ini_set('memory_limit', $limiteAntes);
            }
        }
    }

    private static function bytesDoIni(string $v): int
    {
        $n = (int) $v;

        return match (strtolower(substr(trim($v), -1))) {
            'g' => $n * 1024 ** 3,
            'm' => $n * 1024 ** 2,
            'k' => $n * 1024,
            default => $n,
        };
    }

    private function reencodarSelfie(string $bytes): ?string
    {
        $img = @imagecreatefromstring($bytes);
        if (! $img) {
            return null;
        }
        $w = imagesx($img);
        $h = imagesy($img);
        $f = min(1, self::SELFIE_LADO_GRAVADO / max($w, $h));
        $nw = max(1, (int) round($w * $f));
        $nh = max(1, (int) round($h * $f));
        $out = imagecreatetruecolor($nw, $nh);
        imagefill($out, 0, 0, imagecolorallocate($out, 255, 255, 255)); // PNG transparente vira fundo branco
        imagecopyresampled($out, $img, 0, 0, 0, 0, $nw, $nh, $w, $h);
        imagedestroy($img);
        /* gira depois de reduzir: a cópia girada fica pequena (a original pesaria o dobro na memória) */
        $out = self::endireitar($out, self::orientacaoExif($bytes));
        ob_start();
        imagejpeg($out, null, 85);
        $jpg = (string) ob_get_clean();
        imagedestroy($out);

        return $jpg !== '' ? $jpg : null;
    }

    /**
     * Orientation do EXIF de um JPEG (1 a 8), ou 1 quando não há EXIF, não é JPEG ou falta a extensão exif.
     * Mesmo critério do FotoStorage::endireitar (o reencode do GD descarta o EXIF: sem isto a selfie em pé ficaria deitada).
     */
    public static function orientacaoExif(string $bytes): int
    {
        if (! function_exists('exif_read_data') || ! str_starts_with($bytes, "\xFF\xD8\xFF")) {
            return 1;
        }
        try {
            $exif = @exif_read_data('data://image/jpeg;base64,'.base64_encode($bytes));
            $o = (int) (is_array($exif) ? ($exif['Orientation'] ?? 1) : 1);
        } catch (Throwable) {
            return 1;
        }

        return $o >= 1 && $o <= 8 ? $o : 1;
    }

    /** Aplica a Orientation do EXIF: giro em 3, 6 e 8; espelho em 2 e 4; giro e espelho em 5 e 7. */
    public static function endireitar(\GdImage $img, int $orientacao): \GdImage
    {
        [$giro, $espelho] = match ($orientacao) {
            2 => [0, IMG_FLIP_HORIZONTAL],
            3 => [180, null],
            4 => [0, IMG_FLIP_VERTICAL],
            5 => [-90, IMG_FLIP_HORIZONTAL],  // transposta
            6 => [-90, null],                  // 90° no sentido horário
            7 => [-90, IMG_FLIP_VERTICAL],    // transversa
            8 => [90, null],                   // 90° no sentido anti-horário
            default => [0, null],
        };
        if ($giro !== 0) {
            $r = imagerotate($img, $giro, 0);
            if ($r) {
                imagedestroy($img);
                $img = $r;
            }
        }
        if ($espelho !== null) {
            imageflip($img, $espelho);
        }

        return $img;
    }

    /** Nome comparado sem maiúsculas, sem acentos e sem espaços sobrando. */
    public static function mesmoNome(?string $a, ?string $b): bool
    {
        $n = fn (?string $s) => trim((string) preg_replace('/\s+/', ' ', mb_strtolower(Str::ascii((string) $s))));

        return $n($a) !== '' && $n($a) === $n($b);
    }

    /** CPF comparado só pelos dígitos. */
    public static function mesmoCpf(?string $a, ?string $b): bool
    {
        $a = preg_replace('/\D/', '', (string) $a);

        return strlen($a) === 11 && $a === preg_replace('/\D/', '', (string) $b);
    }

    /** E-mail pelo Resend. O código nunca vai para o log. Devolve se o e-mail saiu. */
    private function email(DocumentoDestinatario $d, string $codigo): bool
    {
        $d->loadMissing(['documento', 'colaborador']);
        $para = $d->colaborador?->email;
        if (! $para) {
            return false;
        }
        /* só em desenvolvimento local e sem chave do Resend: o código vai para o log para dar para testar. Nunca em produção. */
        if (! config('resend.api_key') && app()->environment('local')) {
            Log::info("[dev] código de assinatura do destinatário {$d->id}: {$codigo}");

            return true;
        }
        try {
            if (! config('resend.api_key')) {
                throw new \RuntimeException('RESEND_API_KEY não configurada');
            }
            Resend::emails()->send([
                'from' => config('petermann.repasse.from'),
                'to' => [$para],
                'subject' => 'Código para assinar o documento — Petermann & Morais',
                'text' => "Olá, {$d->colaborador->nome}.\n\n"
                    ."Seu código para assinar \"{$d->documento?->titulo}\" no app é: {$codigo}\n\n"
                    .'Ele vale '.self::VALIDADE_MIN.' minutos e aceita no máximo '.self::MAX_TENTATIVAS." tentativas.\n"
                    .'Se não foi você quem pediu, ignore este e-mail.',
            ]);

            return true;
        } catch (Throwable $e) {
            /* sem o e-mail (dado pessoal) e sem o código: só o id do destinatário */
            $erro = (string) preg_replace('/\S+@\S+/', '[e-mail]', str_replace($codigo, '******', $e->getMessage()));
            Log::warning('e-mail do código de assinatura falhou', ['destinatario' => $d->id, 'erro' => $erro]);

            return false;
        }
    }
}
