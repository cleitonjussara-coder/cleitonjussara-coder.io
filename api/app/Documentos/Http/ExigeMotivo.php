<?php

namespace App\Documentos\Http;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/** Motivo obrigatório (recusa, cancelamento): texto de até 500 caracteres, que não pode ser só espaços. */
trait ExigeMotivo
{
    /** Devolve o motivo já aparado ou lança 422 com a mensagem dada. */
    protected function motivoObrigatorio(Request $r, string $mensagem): string
    {
        $d = Validator::make($r->all(), ['motivo' => ['required', 'string', 'max:500']], [
            'motivo.required' => $mensagem, 'motivo.max' => 'O motivo passa de 500 caracteres.',
        ])->validate();
        $motivo = trim($d['motivo']);
        if ($motivo === '') {
            throw ValidationException::withMessages(['motivo' => [$mensagem]]);
        }

        return $motivo;
    }
}
