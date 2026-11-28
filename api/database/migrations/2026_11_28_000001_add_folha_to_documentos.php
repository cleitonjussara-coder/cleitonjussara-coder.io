<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Folha de pagamento por colaborador (28/11/2026): categoria null = documento comum do módulo. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('documentos', function (Blueprint $table) {
            $table->string('categoria', 20)->nullable(); // holerite|comprovante|ferias|decimo|rescisao|outro
            $table->char('colaborador_id', 36)->nullable(); // dono da pasta
            $table->index('colaborador_id');
        });
    }

    public function down(): void
    {
        Schema::table('documentos', function (Blueprint $table) {
            $table->dropIndex(['colaborador_id']);
            $table->dropColumn(['categoria', 'colaborador_id']);
        });
    }
};
