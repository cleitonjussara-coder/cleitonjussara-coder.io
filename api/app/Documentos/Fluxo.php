<?php

namespace App\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Documentos\Models\DocumentoEvento;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Andamento do documento para cada destinatário (10/11/2026).
 * Toda mudança grava um evento em documento_eventos (só inserção): é o rastro de auditoria.
 */
class Fluxo
{
    /** Grava o evento com ip, user-agent e, se o app mandou, a localização (lat/lng). */
    public static function registrar(DocumentoDestinatario $d, string $evento, Request $r, array $detalhes = []): DocumentoEvento
    {
        $lat = $r->input('lat');
        $lng = $r->input('lng');
        $okLat = is_numeric($lat) && abs((float) $lat) <= 90;
        $okLng = is_numeric($lng) && abs((float) $lng) <= 180;

        return DocumentoEvento::create([
            'id' => (string) Str::uuid(),
            'destinatario_id' => $d->id,
            'evento' => $evento,
            'ocorrido_em' => now('America/Sao_Paulo'),
            'ip' => $r->ip(),
            'user_agent' => mb_substr((string) $r->userAgent(), 0, 300) ?: null,
            'latitude' => $okLat && $okLng ? (float) $lat : null,
            'longitude' => $okLat && $okLng ? (float) $lng : null,
            'detalhes' => $detalhes ?: null,
        ]);
    }

    /** Abertura do PDF pelo dono: sempre gera evento; só a primeira vez (situação enviado) vira visualizado. */
    public static function visualizar(DocumentoDestinatario $d, Request $r): void
    {
        DB::transaction(function () use ($d, $r) {
            $atual = DocumentoDestinatario::lockForUpdate()->find($d->id);
            if ($atual && $atual->situacao === 'enviado') {
                $atual->forceFill(['situacao' => 'visualizado', 'visualizado_em' => now('America/Sao_Paulo')])->save();
                $d->setRawAttributes($atual->getAttributes(), true);
            }
            self::registrar($d, 'visualizado', $r);
        });
    }

    /**
     * Conclui (assinado, ciente ou recusado). Dentro de transação, com a linha travada:
     * dois cliques ao mesmo tempo não concluem duas vezes.
     *
     * @throws ConflitoException
     */
    public static function concluir(DocumentoDestinatario $d, string $situacao, ?string $metodo, Request $r, array $campos = [], ?string $eventoExtra = null, array $detalhesExtra = []): void
    {
        DB::transaction(function () use ($d, $situacao, $metodo, $r, $campos, $eventoExtra, $detalhesExtra) {
            /*
             * Ordem das travas: DOCUMENTO primeiro, depois a linha do destinatário — a mesma do cancelar
             * (que trava o documento e só então grava os eventos das linhas). Na ordem inversa, um cancelar
             * e um concluir simultâneos podiam cruzar: o concluir lia o documento ainda aberto e gravava a
             * conclusão de um documento que acabava de ser cancelado (ou os dois se esperariam em deadlock).
             */
            $doc = Documento::lockForUpdate()->find($d->documento_id);
            if (! $doc || $doc->cancelado_em) {
                throw new ConflitoException('Este documento foi cancelado.');
            }
            $atual = DocumentoDestinatario::lockForUpdate()->findOrFail($d->id);

            self::exigirAberto($atual, $doc);

            $atual->forceFill(array_merge($campos, [
                'situacao' => $situacao, 'metodo' => $metodo, 'concluido_em' => now('America/Sao_Paulo'),
            ]))->save();
            $d->setRawAttributes($atual->getAttributes(), true);

            self::registrar($d, $situacao, $r, $metodo ? ['metodo' => $metodo] : []);
            if ($eventoExtra) {
                self::registrar($d, $eventoExtra, $r, $detalhesExtra); // mesma transação
            }
        });
    }

    /**
     * Confere se o documento ainda aceita conclusão para este destinatário.
     *
     * @throws ConflitoException
     */
    public static function exigirAberto(DocumentoDestinatario $d, ?Documento $doc = null): void
    {
        $doc ??= $d->documento()->first();
        if ($doc?->cancelado_em) {
            throw new ConflitoException('Este documento foi cancelado.');
        }
        if (in_array($d->situacao, ['assinado', 'ciente'], true)) {
            throw new ConflitoException('Este documento já foi concluído.');
        }
        if ($d->situacao === 'recusado') {
            throw new ConflitoException('Este documento já foi recusado.');
        }
        if ($d->situacao !== 'visualizado') {
            throw new ConflitoException('Abra o documento antes de concluir.');
        }
    }
}
