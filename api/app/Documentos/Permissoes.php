<?php

namespace App\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Models\Colaborador;

/** Quem pode o quê no módulo Documentos e Avisos. */
class Permissoes
{
    /** Envia e acompanha: contabilidade, gestor e admin. */
    public static function podeEnviar(Colaborador $u): bool
    {
        return in_array($u->role, ['contabilidade', 'gestor', 'admin'], true);
    }

    /** A linha deste colaborador no documento, ou null (documento de outra pessoa). */
    public static function destinatario(Colaborador $u, Documento $d): ?DocumentoDestinatario
    {
        return DocumentoDestinatario::where('documento_id', $d->id)->where('colaborador_id', $u->id)->first();
    }

    /** Quem pode receber documento: ativo, já confirmado na entrada e que não seja da contabilidade. */
    public static function podeReceber(Colaborador $c): bool
    {
        return (bool) $c->ativo && $c->confirmado() && $c->role !== 'contabilidade';
    }
}
