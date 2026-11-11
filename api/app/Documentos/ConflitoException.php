<?php

namespace App\Documentos;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** Ação que não cabe no estado atual do documento (cancelado, já concluído, ainda não aberto...): HTTP 409. */
class ConflitoException extends RuntimeException
{
    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], 409);
    }
}
