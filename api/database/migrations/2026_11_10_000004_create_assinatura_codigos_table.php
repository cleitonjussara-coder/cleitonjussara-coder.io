<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Módulo Documentos e Avisos (10/11/2026), desligado por DOCUMENTOS_ATIVO. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('assinatura_codigos', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('destinatario_id', 36);
            $table->string('codigo_hash', 255);
            $table->dateTime('expira_em');
            $table->unsignedTinyInteger('tentativas')->default(0);
            $table->dateTime('usado_em')->nullable();
            $table->timestamps();
            $table->index('destinatario_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assinatura_codigos');
    }
};
