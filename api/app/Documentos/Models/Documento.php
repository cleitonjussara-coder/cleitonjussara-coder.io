<?php

namespace App\Documentos\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Módulo Documentos e Avisos (10/11/2026). Id UUID gerado por quem cria (Str::uuid()). */
class Documento extends Model
{
    protected $table = 'documentos';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['enviado_em' => 'datetime', 'cancelado_em' => 'datetime'];
    }

    public function destinatarios(): HasMany
    {
        return $this->hasMany(DocumentoDestinatario::class, 'documento_id');
    }
}
