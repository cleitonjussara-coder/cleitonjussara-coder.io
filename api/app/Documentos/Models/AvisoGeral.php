<?php

namespace App\Documentos\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Módulo Documentos e Avisos (10/11/2026). Id UUID gerado por quem cria (Str::uuid()). */
class AvisoGeral extends Model
{
    protected $table = 'avisos_gerais';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return ['enviado_em' => 'datetime', 'cancelado_em' => 'datetime', 'ultimo_lembrete_em' => 'datetime'];
    }

    public function leituras(): HasMany
    {
        return $this->hasMany(AvisoGeralLeitura::class, 'aviso_id');
    }
}
