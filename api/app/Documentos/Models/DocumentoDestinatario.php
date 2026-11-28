<?php

namespace App\Documentos\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Módulo Documentos e Avisos (10/11/2026). Id UUID gerado por quem cria (Str::uuid()). */
class DocumentoDestinatario extends Model
{
    protected $table = 'documento_destinatarios';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'visualizado_em' => 'datetime', 'concluido_em' => 'datetime', 'govbr_assinado_em' => 'datetime',
            'ultimo_lembrete_em' => 'datetime', 'carimbado' => 'boolean', 'lembretes' => 'integer',
        ];
    }

    public function documento(): BelongsTo
    {
        return $this->belongsTo(Documento::class, 'documento_id');
    }

    public function colaborador(): BelongsTo
    {
        return $this->belongsTo(\App\Models\Colaborador::class, 'colaborador_id');
    }

    public function eventos(): HasMany
    {
        return $this->hasMany(DocumentoEvento::class, 'destinatario_id');
    }
}
