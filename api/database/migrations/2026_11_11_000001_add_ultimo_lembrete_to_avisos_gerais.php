<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Módulo Documentos e Avisos (11/11/2026): "Lembrar quem não leu" no máximo 1 vez a cada 12 h por aviso. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('avisos_gerais', function (Blueprint $table) {
            $table->dateTime('ultimo_lembrete_em')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('avisos_gerais', function (Blueprint $table) {
            $table->dropColumn('ultimo_lembrete_em');
        });
    }
};
