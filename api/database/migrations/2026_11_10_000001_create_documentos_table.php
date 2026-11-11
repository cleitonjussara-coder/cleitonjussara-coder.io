<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Módulo Documentos e Avisos (10/11/2026), desligado por DOCUMENTOS_ATIVO. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('documentos', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->string('tipo', 20); // contrato | ciencia
            $table->string('titulo', 200);
            $table->text('descricao')->nullable();
            $table->string('competencia', 7)->nullable(); // AAAA-MM
            $table->string('arquivo_original_path', 300);
            $table->char('hash_original', 64);
            $table->char('enviado_por', 36);
            $table->dateTime('enviado_em');
            $table->dateTime('cancelado_em')->nullable();
            $table->char('cancelado_por', 36)->nullable();
            $table->string('cancelado_motivo', 500)->nullable();
            $table->timestamps();
            $table->index('tipo');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('documentos');
    }
};
