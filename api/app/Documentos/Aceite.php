<?php

namespace App\Documentos;

/**
 * Texto de aceite da assinatura pelo app (config documentos.aceite_app), versionado.
 * O texto é PROVISÓRIO e precisa de revisão jurídica antes de ligar o módulo.
 */
class Aceite
{
    public static function versao(): string
    {
        return (string) config('documentos.aceite_app.versao');
    }

    public static function texto(): string
    {
        return (string) config('documentos.aceite_app.texto');
    }

    public static function sha256(): string
    {
        return hash('sha256', self::texto());
    }

    /** Para o app mostrar: versão e texto. */
    public static function paraTela(): array
    {
        return ['versao' => self::versao(), 'texto' => self::texto()];
    }

    /** O que fica gravado no evento assinado_app e no comprovante. */
    public static function registro(): array
    {
        return ['aceite_versao' => self::versao(), 'aceite_sha256' => self::sha256()];
    }
}
