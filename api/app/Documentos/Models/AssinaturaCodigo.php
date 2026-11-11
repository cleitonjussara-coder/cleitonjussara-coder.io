<?php

namespace App\Documentos\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Módulo Documentos e Avisos (10/11/2026). Id UUID gerado por quem cria (Str::uuid()). */
class AssinaturaCodigo extends Model
{
    protected $table = 'assinatura_codigos';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['expira_em' => 'datetime', 'usado_em' => 'datetime', 'tentativas' => 'integer'];
    }
}
