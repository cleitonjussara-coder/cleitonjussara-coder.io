<?php

namespace App\Documentos;

use App\Documentos\Models\Documento;
use App\Documentos\Models\DocumentoDestinatario;
use App\Models\Colaborador;

/** Quem pode o quê no módulo Documentos e Avisos. */
class Permissoes
{
    /** Piloto só da gestão? (DOCUMENTOS_LIBERADO_PARA diferente de 'todos') */
    public static function liberadoParaTodos(): bool
    {
        return config('documentos.liberado_para') === 'todos';
    }

    /** No piloto só gestor e admin enxergam o módulo; liberado para todos, qualquer um. */
    public static function podeVerModulo(Colaborador $u): bool
    {
        return self::liberadoParaTodos() || in_array($u->role, ['gestor', 'admin'], true);
    }

    /** Envia e acompanha: contabilidade, gestor e admin (no piloto, só gestor e admin). */
    public static function podeEnviar(Colaborador $u): bool
    {
        $papeis = self::liberadoParaTodos() ? ['contabilidade', 'gestor', 'admin'] : ['gestor', 'admin'];

        return in_array($u->role, $papeis, true);
    }

    /** Apaga e restaura documento da folha de pagamento: só gestor e admin (o contador envia, não apaga). */
    public static function podeApagarDaFolha(Colaborador $u): bool
    {
        return in_array($u->role, ['gestor', 'admin'], true);
    }

    /** Documento da folha apagado: para quem não pode apagar, é como se não existisse. */
    public static function escondido(Colaborador $u, Documento $d): bool
    {
        return $d->categoria && $d->cancelado_em && ! self::podeApagarDaFolha($u);
    }

    /** A linha deste colaborador no documento, ou null (documento de outra pessoa). */
    public static function destinatario(Colaborador $u, Documento $d): ?DocumentoDestinatario
    {
        return DocumentoDestinatario::where('documento_id', $d->id)->where('colaborador_id', $u->id)->first();
    }

    /** Quem pode receber documento: ativo, já confirmado na entrada e que não seja da contabilidade (no piloto, só gestor/admin). */
    public static function podeReceber(Colaborador $c): bool
    {
        return (bool) $c->ativo && $c->confirmado() && $c->role !== 'contabilidade' && self::podeVerModulo($c);
    }
}
