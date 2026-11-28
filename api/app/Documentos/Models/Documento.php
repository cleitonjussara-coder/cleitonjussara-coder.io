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

    /**
     * Local da assinatura escolhido no envio (13/11/2026): frações 0..1 da página como aparece na tela,
     * ou null quando não foi escolhido (o carimbador usa o rodapé da última página).
     *
     * @return array{pagina:int, x:float, y:float, largura:float, altura:float}|null
     */
    public function localAssinatura(): ?array
    {
        $a = $this->getAttributes();
        foreach (['assinatura_pagina', 'assinatura_x', 'assinatura_y', 'assinatura_largura', 'assinatura_altura'] as $c) {
            if (! isset($a[$c])) {
                return null;
            }
        }

        return [
            'pagina' => (int) $a['assinatura_pagina'], 'x' => (float) $a['assinatura_x'], 'y' => (float) $a['assinatura_y'],
            'largura' => (float) $a['assinatura_largura'], 'altura' => (float) $a['assinatura_altura'],
        ];
    }

    public function destinatarios(): HasMany
    {
        return $this->hasMany(DocumentoDestinatario::class, 'documento_id');
    }
}
