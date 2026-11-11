<?php

namespace App\Documentos;

use App\Documentos\Models\AvisoGeral;
use App\Documentos\Models\DocumentoDestinatario;
use App\Models\Colaborador;
use App\Services\PushService;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Avisos do módulo: notificação no celular (Web Push) e e-mail (Resend, o mesmo do repasse).
 * Falha no envio NUNCA impede o registro: o documento já está gravado, então só vai para o log.
 */
class Notificador
{
    /** Já saiu um e-mail nesta requisição? (a pausa vale entre um e o próximo) */
    private bool $jaEnviou = false;

    public function __construct(private PushService $push) {}

    public function documentoNovo(DocumentoDestinatario $d): void
    {
        $this->avisar($d, 'Documento novo para você',
            'Você recebeu um documento para %s: %s.', 'documento-'.$d->id,
            "Você recebeu um documento no app Petermann & Morais.\n\nDocumento: %s\nO que fazer: %s.\n\nAbra o app (%s), vá em Documentos e conclua por lá.");
    }

    public function lembrete(DocumentoDestinatario $d): void
    {
        $this->avisar($d, 'Lembrete: documento pendente',
            'Ainda falta %s: %s.', 'documento-'.$d->id,
            "Este é um lembrete: ainda falta concluir um documento no app Petermann & Morais.\n\nDocumento: %s\nO que fazer: %s.\n\nAbra o app (%s), vá em Documentos e conclua por lá.");
    }

    /** Aviso geral novo: push e e-mail para um destinatário. Nunca lança. */
    public function avisoNovo(AvisoGeral $a, Colaborador $c): void
    {
        if (! $c->ativo) {
            return; // desativado não recebe nada
        }
        try {
            try {
                $this->push->enviar($c, 'Aviso novo', $this->curto('Aviso: '.$a->titulo, 140), './?abrir=documentos', 'aviso-'.$a->id);
            } catch (Throwable $e) {
                Log::warning('push de aviso falhou: '.$e->getMessage());
            }
            $this->email($c, 'Aviso novo — Petermann & Morais',
                "Olá, {$c->nome}.\n\nVocê recebeu um aviso no app Petermann & Morais.\n\nAviso: {$a->titulo}\n\nAbra o app (".config('petermann.front_url')."), vá em Documentos e leia por lá.");
        } catch (Throwable $e) {
            Log::warning('aviso geral falhou: '.$e->getMessage());
        }
    }

    /** Lembrete de aviso geral para quem ainda não deu ciência: push e e-mail. Nunca lança. */
    public function avisoLembrete(AvisoGeral $a, Colaborador $c): void
    {
        if (! $c->ativo) {
            return; // desativado não recebe nada
        }
        try {
            try {
                $this->push->enviar($c, 'Lembrete de aviso', $this->curto('Ainda falta ler: '.$a->titulo, 140), './?abrir=documentos', 'aviso-'.$a->id);
            } catch (Throwable $e) {
                Log::warning('push de lembrete de aviso falhou: '.$e->getMessage());
            }
            $this->email($c, 'Lembrete de aviso — Petermann & Morais',
                "Olá, {$c->nome}.

Este é um lembrete: você ainda não deu ciência de um aviso no app Petermann & Morais.

Aviso: {$a->titulo}

Abra o app (".config('petermann.front_url')."), vá em Documentos e leia por lá.");
        } catch (Throwable $e) {
            Log::warning('lembrete de aviso geral falhou: '.$e->getMessage());
        }
    }

    private function avisar(DocumentoDestinatario $d, string $titulo, string $modeloPush, string $tag, string $modeloEmail): void
    {
        try {
            $d->loadMissing(['documento', 'colaborador']);
            $alvo = $d->colaborador;
            $doc = $d->documento;
            if (! $alvo || ! $doc || ! $alvo->ativo) {
                return; // sem dono, sem documento ou colaborador desativado
            }
            $acao = $doc->tipo === 'ciencia' ? 'dar ciência' : 'assinar';
            $tituloDoc = (string) $doc->titulo;

            try {
                $this->push->enviar($alvo, $titulo, $this->curto(sprintf($modeloPush, $acao, $tituloDoc), 140), './?abrir=documentos', $tag);
            } catch (Throwable $e) {
                Log::warning('push de documento falhou: '.$e->getMessage());
            }

            $this->email($alvo, $titulo.' — Petermann & Morais',
                "Olá, {$alvo->nome}.\n\n".sprintf($modeloEmail, $tituloDoc, $acao, config('petermann.front_url')));
        } catch (Throwable $e) {
            Log::warning('aviso de documento falhou: '.$e->getMessage());
        }
    }

    /**
     * E-mail pela API HTTP do Resend (mesma chave do repasse). O envio em massa é síncrono (a Locaweb não
     * tem worker de fila): entre um e-mail e o próximo há uma pausa curta, e um 429 do Resend ganha UMA
     * nova tentativa depois de esperar. No log vai só o id do colaborador, nunca o endereço.
     */
    private function email(Colaborador $c, string $assunto, string $texto): void
    {
        $para = $c->email;
        if (! $para) {
            return;
        }
        try {
            if (! config('resend.api_key')) {
                throw new \RuntimeException('RESEND_API_KEY não configurada');
            }
            if ($this->jaEnviou) {
                $this->esperar((int) config('documentos.email.pausa_ms', 250));
            }
            $this->jaEnviou = true;

            $dados = ['from' => config('petermann.repasse.from'), 'to' => [$para], 'subject' => $assunto, 'text' => $texto];
            $resp = $this->postarResend($dados);
            if ($resp->status() === 429) {
                $ms = (int) config('documentos.email.espera_429_ms', 1000);
                $retry = (int) $resp->header('Retry-After');
                if ($ms > 0 && $retry > 0) {
                    $ms = min(max($ms, $retry * 1000), 5000); // respeita o Retry-After, até 5 s
                }
                $this->esperar($ms);
                $resp = $this->postarResend($dados);
            }
            if (! $resp->successful()) {
                throw new \RuntimeException('Resend respondeu HTTP '.$resp->status());
            }
        } catch (Throwable $e) {
            $erro = (string) preg_replace('/\S+@\S+/', '[e-mail]', $e->getMessage());
            Log::warning('e-mail de documento falhou', ['colaborador' => $c->id, 'erro' => $erro]);
        }
    }

    private function postarResend(array $dados): Response
    {
        return Http::withToken((string) config('resend.api_key'))->acceptJson()
            ->connectTimeout(5)->timeout(15)
            ->post('https://api.resend.com/emails', $dados);
    }

    private function esperar(int $ms): void
    {
        if ($ms > 0) {
            usleep($ms * 1000);
        }
    }

    private function curto(string $t, int $max): string
    {
        $t = trim(preg_replace('/\s+/', ' ', $t) ?? $t);

        return mb_strlen($t) > $max ? mb_substr($t, 0, $max - 1).'…' : $t;
    }
}
