<?php

namespace App\Documentos;

use Carbon\CarbonImmutable;

/**
 * Resultado da conferência de um PDF assinado no gov.br.
 * Quando ok é false, motivo traz a mensagem para mostrar ao colaborador.
 */
final class ResultadoGovbr
{
    public function __construct(
        public readonly bool $ok,
        public readonly ?string $motivo = null,
        public readonly ?string $cpf = null,
        public readonly ?string $nome = null,
        public readonly ?CarbonImmutable $assinadoEm = null,
    ) {}

    public static function aprovado(string $cpf, ?string $nome, ?CarbonImmutable $assinadoEm): self
    {
        return new self(true, null, $cpf, $nome, $assinadoEm);
    }

    public static function recusado(string $motivo, ?string $cpf = null, ?string $nome = null): self
    {
        return new self(false, $motivo, $cpf, $nome);
    }
}
