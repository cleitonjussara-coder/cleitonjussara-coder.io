<?php

namespace App\Documentos\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Módulo Documentos e Avisos (10/11/2026). Id UUID gerado por quem cria (Str::uuid()). */
class AvisoGeralLeitura extends Model
{
    protected $table = 'aviso_geral_leituras';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['visualizado_em' => 'datetime', 'ciente_em' => 'datetime'];
    }
}
