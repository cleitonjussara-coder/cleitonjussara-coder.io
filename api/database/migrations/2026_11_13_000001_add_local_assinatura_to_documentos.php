<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Módulo Documentos e Avisos (13/11/2026): onde, no PDF, quem envia quer a assinatura do colaborador.
   Página (1..n) e retângulo em frações 0..1 da página como aparece na tela (origem no canto superior esquerdo).
   Tudo nulo = sem local escolhido: o carimbo cai no rodapé da última página, como antes. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('documentos', function (Blueprint $table) {
            $table->unsignedSmallInteger('assinatura_pagina')->nullable();
            $table->decimal('assinatura_x', 6, 5)->nullable();
            $table->decimal('assinatura_y', 6, 5)->nullable();
            $table->decimal('assinatura_largura', 6, 5)->nullable();
            $table->decimal('assinatura_altura', 6, 5)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('documentos', function (Blueprint $table) {
            $table->dropColumn(['assinatura_pagina', 'assinatura_x', 'assinatura_y', 'assinatura_largura', 'assinatura_altura']);
        });
    }
};
