<?php

namespace App\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Vencimento do domínio do app (01/12/2026).
 *
 * O domínio venceu em 17/11/2026 sem ninguém ver e, 14 dias depois, saiu do ar: ninguém conseguia entrar no app.
 * A consulta é a pública do Registro.br (RDAP). O resultado fica em storage/app/dominio.json — se a consulta falhar,
 * vale a última data conhecida, para o aviso não parar justo quando o registro está com problema.
 *
 *   • `php84 artisan dominio:verificar` — também roda dentro do armazenamento:verificar (cron diário);
 *   • GET /admin/dominio — quadro "Domínio do app" no Perfil e aviso no sino do gestor/admin.
 *
 * Avisos: e-mail a 60, 30, 15, 7, 3, 1 dia e no dia; a partir de 15 dias vai também para o celular. Vencido (ou fora
 * do ar), todo dia. Cada faixa sai uma vez por vencimento; renovou, recomeça.
 */
class Dominio
{
    public const ARQUIVO = 'dominio.json';

    /** Faixas de aviso, em dias que faltam. */
    private const FAIXAS = [0, 1, 3, 7, 15, 30, 60];

    private const CELULAR_ATE = 15;

    private const ERRO = 'Não consegui consultar o Registro.br';

    public function __construct(private AlertaErro $alerta, private PushService $push) {}

    /** Situação para a tela. Consulta o Registro.br se a última tentativa tem mais de 6 horas. */
    public function situacao(): array
    {
        $e = $this->ler();
        $ultima = isset($e['tentado_em']) ? Carbon::parse($e['tentado_em']) : null;
        if (! $ultima || $ultima->lt(now()->subHours(6))) {
            $e = $this->consultar();
        }

        return $this->resumo($e);
    }

    /** Consulta e guarda. Falhou: mantém o que já sabia e anota o erro. */
    public function consultar(): array
    {
        $nome = (string) config('petermann.dominio.nome');
        $e = $this->ler();
        if (($e['dominio'] ?? $nome) !== $nome) {
            $e = [];
        }
        $e['dominio'] = $nome;
        $e['tentado_em'] = now()->toIso8601String();

        try {
            $r = Http::timeout(15)->acceptJson()->get('https://rdap.registro.br/domain/'.$nome);
            $evento = $r->successful()
                ? collect($r->json('events'))->firstWhere('eventAction', 'expiration')
                : null;
            if (! $evento) {
                throw new \RuntimeException('resposta sem data de vencimento (HTTP '.$r->status().')');
            }
            $e['vence_em'] = Carbon::parse($evento['eventDate'])->setTimezone(AlertaErro::TZ)->format('Y-m-d');
            $e['situacao'] = (string) ($r->json('status.0') ?? '');
            $e['conferido_em'] = $e['tentado_em'];
            $e['erro'] = null;
        } catch (Throwable $ex) {
            Log::warning('dominio: '.$ex->getMessage());
            $e['erro'] = self::ERRO;
        }

        $this->gravar($e);

        return $e;
    }

    /** Rotina diária: consulta e manda o aviso da faixa atual, se ainda não saiu. */
    public function verificar(): array
    {
        $e = $this->consultar();
        $s = $this->resumo($e);
        if ($s['dias'] === null) {
            return $s;
        }

        $dias = $s['dias'];
        $parado = $s['situacao'] !== null && $s['situacao'] !== '' && $s['situacao'] !== 'active';
        if ($dias < 0 || $parado) {
            $faixa = 'parado-'.now(AlertaErro::TZ)->format('Y-m-d');
        } else {
            $faixa = collect(self::FAIXAS)->first(fn (int $f) => $dias <= $f);
            if ($faixa === null) {
                return $s;
            }
            $faixa = (string) $faixa;
        }

        $enviadas = ($e['avisos']['vence_em'] ?? null) === $s['vence_em'] ? ($e['avisos']['faixas'] ?? []) : [];
        if (in_array($faixa, $enviadas, true)) {
            return $s;
        }

        $data = Carbon::parse($s['vence_em'])->format('d/m/Y');
        [$titulo, $frase] = match (true) {
            $dias < 0 => ['O domínio do app VENCEU', "O domínio do app venceu em {$data}. Renove já, ou o app para de conectar."],
            $parado => ['O domínio do app está fora do ar', "O Registro.br marca o domínio do app como parado (vencimento {$data})."],
            $dias === 0 => ['O domínio do app vence hoje', "O domínio do app vence hoje ({$data})."],
            $dias === 1 => ['O domínio do app vence amanhã', "O domínio do app vence amanhã ({$data})."],
            default => ["O domínio do app vence em {$dias} dias", "O domínio do app vence em {$dias} dias ({$data})."],
        };

        $email = $this->alerta->avisar($titulo,
            $frase."\n\nDomínio: {$s['dominio']}\nPeça ao TI para renovar em https://registro.br/login/ (cartão ou Pix confirmam mais rápido que boleto). "
            .'Pague só por dentro da conta. Sem a renovação, cerca de 14 dias depois do vencimento ninguém consegue entrar no app.',
            'dominio-'.$s['vence_em'].'-'.$faixa);
        $celular = ($dias <= self::CELULAR_ATE || $parado)
            ? $this->push->avisarGestores('🌐 '.$titulo, $frase.' Peça ao TI para renovar no Registro.br.', './?abrir=sino', 'dominio')
            : 0;

        if ($email || $celular > 0) {
            $e['avisos'] = ['vence_em' => $s['vence_em'], 'faixas' => array_slice([...$enviadas, $faixa], -20)];
            $this->gravar($e);
        }

        return $s;
    }

    private function resumo(array $e): array
    {
        $vence = $e['vence_em'] ?? null;
        $dias = $vence
            ? (int) round(Carbon::parse(now(AlertaErro::TZ)->format('Y-m-d'))->diffInDays(Carbon::parse($vence), false))
            : null;

        return [
            'dominio' => $e['dominio'] ?? (string) config('petermann.dominio.nome'),
            'vence_em' => $vence,
            'dias' => $dias,
            'situacao' => $e['situacao'] ?? null,
            'conferido_em' => $e['conferido_em'] ?? null,
            'erro' => $e['erro'] ?? null,
        ];
    }

    private function ler(): array
    {
        $f = storage_path('app/'.self::ARQUIVO);
        $j = is_file($f) ? json_decode((string) file_get_contents($f), true) : null;

        return is_array($j) ? $j : [];
    }

    private function gravar(array $e): void
    {
        $f = storage_path('app/'.self::ARQUIVO);
        if (! is_dir(dirname($f))) {
            @mkdir(dirname($f), 0775, true);
        }
        file_put_contents($f, json_encode($e, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), LOCK_EX);
    }
}
