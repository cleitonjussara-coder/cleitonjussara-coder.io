<?php

namespace App\Support;

use DateTime;
use DateTimeZone;
use Illuminate\Database\Eloquent\Builder;

/**
 * Lista de registros em JSON sem montar um objeto Eloquent por linha (04/12/2026, primeiro login da gestão).
 *
 * Medido: o ano da safra (24.000 notas) levava 3,8 s só no toJson dos modelos (cada data virava Carbon) e 0,1 s cru.
 * Aqui saem os MESMOS valores, nos mesmos tipos e na mesma ordem de chaves que o Eloquent entregaria — os casts vêm do
 * próprio modelo (getCasts/getDates): inteiro, decimal, booleano, texto, 'date:Y-m-d' e 'datetime' (ISO em UTC, como o
 * serializeDate do Laravel). Qualquer coisa que não saiba fazer igual (campo oculto, acessor, append, cast de outro
 * tipo, data em formato inesperado) devolve null, e quem chama usa o Eloquent de sempre. Testado contra o Eloquent
 * byte a byte (ListaRapidaTest e scripts/simulacao).
 */
final class ListaRapida
{
    private const FORMATO_BANCO = '/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/';

    /** Só para testes e simulações: responde pelo Eloquent, para comparar as duas respostas. */
    public static bool $desligada = false;

    /** @return list<array<string, mixed>>|null */
    public static function linhas(Builder $q): ?array
    {
        if (self::$desligada) {
            return null;
        }
        $modelo = $q->getModel();
        if ($modelo->getHidden() || $modelo->getVisible() || $modelo->getAppends()) {
            return null;
        }
        $regras = [];
        foreach ($modelo->getCasts() as $campo => $tipo) {
            $regras[$campo] = self::regra($tipo);
            if ($regras[$campo] === null) {
                return null;
            }
        }
        foreach ($modelo->getDates() as $campo) {
            $regras[$campo] ??= 'datetime';
        }

        $brutas = $q->toBase()->get();
        if ($brutas->isEmpty()) {
            return [];
        }
        foreach (array_keys((array) $brutas->first()) as $campo) {
            if ($modelo->hasGetMutator($campo) || $modelo->hasAttributeGetMutator($campo)) {
                return null;
            }
        }

        $fuso = new DateTimeZone(config('app.timezone'));
        $utc = new DateTimeZone('UTC');
        $saida = [];
        foreach ($brutas as $bruta) {
            $linha = (array) $bruta;
            foreach ($regras as $campo => $regra) {
                if (! array_key_exists($campo, $linha) || $linha[$campo] === null) {
                    continue;
                }
                $v = $linha[$campo];
                switch ($regra) {
                    case 'int':
                        $linha[$campo] = (int) $v;
                        break;
                    case 'float':
                        $linha[$campo] = (float) $v;
                        break;
                    case 'bool':
                        $linha[$campo] = (bool) $v;
                        break;
                    case 'string':
                        $linha[$campo] = (string) $v;
                        break;
                    case 'Y-m-d':
                        if (! is_string($v) || ! preg_match(self::FORMATO_BANCO, $v)) {
                            return null;
                        }
                        $linha[$campo] = substr($v, 0, 10);
                        break;
                    case 'datetime':
                        if (! is_string($v) || ! preg_match(self::FORMATO_BANCO, $v)) {
                            return null;
                        }
                        $d = strlen($v) === 10
                            ? DateTime::createFromFormat('!Y-m-d', $v, $fuso)
                            : DateTime::createFromFormat('Y-m-d H:i:s', $v, $fuso);
                        if ($d === false) {
                            return null;
                        }
                        $linha[$campo] = $d->setTimezone($utc)->format('Y-m-d\TH:i:s.u\Z');
                        break;
                }
            }
            $saida[] = $linha;
        }

        return $saida;
    }

    /** O que fazer com o valor de cada cast; null = não sei fazer igual ao Eloquent. */
    private static function regra(string $tipo): ?string
    {
        return match (strtolower($tipo)) {
            'int', 'integer' => 'int',
            'float', 'double', 'real' => 'float',
            'bool', 'boolean' => 'bool',
            'string' => 'string',
            'date:y-m-d' => 'Y-m-d',
            'datetime' => 'datetime',
            default => null,
        };
    }
}
