<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Módulo Documentos e Avisos (10/11/2026), desligado por DOCUMENTOS_ATIVO. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('documento_destinatarios', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('documento_id', 36);
            $table->char('colaborador_id', 36);
            $table->string('situacao', 20)->default('enviado'); // enviado|visualizado|assinado|ciente|recusado
            $table->dateTime('visualizado_em')->nullable();
            $table->dateTime('concluido_em')->nullable();
            $table->string('metodo', 20)->nullable(); // govbr|app|ciencia
            $table->string('recusa_motivo', 500)->nullable();
            $table->string('arquivo_assinado_path', 300)->nullable();
            $table->char('hash_assinado', 64)->nullable();
            $table->string('assinatura_desenho_path', 300)->nullable();
            $table->string('selfie_path', 300)->nullable();
            $table->string('comprovante_path', 300)->nullable();
            $table->boolean('carimbado')->nullable();
            $table->string('govbr_cpf', 14)->nullable();
            $table->string('govbr_nome', 200)->nullable();
            $table->dateTime('govbr_assinado_em')->nullable();
            $table->unsignedInteger('lembretes')->default(0);
            $table->dateTime('ultimo_lembrete_em')->nullable();
            $table->timestamps();
            $table->unique(['documento_id', 'colaborador_id']);
            $table->index('colaborador_id');
            $table->index('situacao');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('documento_destinatarios');
    }
};
