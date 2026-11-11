<?php

namespace App\Documentos;

use App\Documentos\Models\DocumentoDestinatario;

/**
 * Comprovante de assinatura (PDF com os dados da conclusão).
 * Ponto de chamada já ligado ao fluxo do gov.br; a geração do comprovante vem na Tarefa 6.
 */
class PdfAssinado
{
    /** Gera o comprovante e devolve o caminho no disco, ou null enquanto não há geração. */
    public function comprovante(DocumentoDestinatario $d): ?string
    {
        return null;
    }
}
