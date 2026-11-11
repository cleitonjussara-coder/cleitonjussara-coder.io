<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Módulo Documentos e Avisos (10/11/2026), desligado por DOCUMENTOS_ATIVO. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('documento_eventos', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('destinatario_id', 36);
            $table->string('evento', 30);
            $table->dateTime('ocorrido_em');
            $table->string('ip', 64)->nullable();
            $table->string('user_agent', 300)->nullable();
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->text('detalhes')->nullable(); // JSON
            $table->timestamps();
            $table->index(['destinatario_id', 'ocorrido_em']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('documento_eventos');
    }
};
