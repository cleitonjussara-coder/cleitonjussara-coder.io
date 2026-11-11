<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Módulo Documentos e Avisos (10/11/2026), desligado por DOCUMENTOS_ATIVO. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('aviso_geral_leituras', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('aviso_id', 36);
            $table->char('colaborador_id', 36);
            $table->dateTime('visualizado_em')->nullable();
            $table->dateTime('ciente_em')->nullable();
            $table->timestamps();
            $table->unique(['aviso_id', 'colaborador_id']);
            $table->index('colaborador_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('aviso_geral_leituras');
    }
};
