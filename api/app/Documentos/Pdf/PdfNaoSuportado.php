<?php

namespace App\Documentos\Pdf;

/** PDF que o leitor não lê com segurança (criptografado, híbrido /XRefStm, ilegível): use a reserva. */
class PdfNaoSuportado extends \RuntimeException {}
