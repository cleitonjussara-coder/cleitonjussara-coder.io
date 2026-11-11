<?php

namespace App\Documentos;

use App\Documentos\Models\DocumentoDestinatario;
use App\Services\PushService;
use Illuminate\Support\Facades\Log;
use Resend\Laravel\Facades\Resend;
use Throwable;

/**
 * Avisos do módulo: notificação no celular (Web Push) e e-mail (Resend, o mesmo do repasse).
 * Falha no envio NUNCA impede o registro: o documento já está gravado, então só vai para o log.
 */
class Notificador
{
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

    private function avisar(DocumentoDestinatario $d, string $titulo, string $modeloPush, string $tag, string $modeloEmail): void
    {
        try {
            $d->loadMissing(['documento', 'colaborador']);
            $alvo = $d->colaborador;
            $doc = $d->documento;
            if (! $alvo || ! $doc) {
                return;
            }
            $acao = $doc->tipo === 'ciencia' ? 'dar ciência' : 'assinar';
            $tituloDoc = (string) $doc->titulo;

            try {
                $this->push->enviar($alvo, $titulo, $this->curto(sprintf($modeloPush, $acao, $tituloDoc), 140), './?abrir=documentos', $tag);
            } catch (Throwable $e) {
                Log::warning('push de documento falhou: '.$e->getMessage());
            }

            $this->email($alvo->email, $titulo.' — Petermann & Morais',
                "Olá, {$alvo->nome}.\n\n".sprintf($modeloEmail, $tituloDoc, $acao, config('petermann.front_url')));
        } catch (Throwable $e) {
            Log::warning('aviso de documento falhou: '.$e->getMessage());
        }
    }

    private function email(?string $para, string $assunto, string $texto): void
    {
        if (! $para) {
            return;
        }
        try {
            if (! config('resend.api_key')) {
                throw new \RuntimeException('RESEND_API_KEY não configurada');
            }
            Resend::emails()->send([
                'from' => config('petermann.repasse.from'),
                'to' => [$para],
                'subject' => $assunto,
                'text' => $texto,
            ]);
        } catch (Throwable $e) {
            Log::warning("e-mail de documento para {$para} falhou: ".$e->getMessage());
        }
    }

    private function curto(string $t, int $max): string
    {
        $t = trim(preg_replace('/\s+/', ' ', $t) ?? $t);

        return mb_strlen($t) > $max ? mb_substr($t, 0, $max - 1).'…' : $t;
    }
}
