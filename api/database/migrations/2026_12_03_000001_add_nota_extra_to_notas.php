<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Nota extra (03/12/2026, pedido do Paulo): nota normal de Faturamento que o gestor/admin marca ao lançar. As extras ficam
 * numa subdivisão da pasta Faturamento e só entram nos totais quando a gestão liga a chave "incluir notas extras".
 * Migração aditiva: false para tudo que já existe.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('notas', function (Blueprint $table) {
            $table->boolean('nota_extra')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('notas', fn (Blueprint $t) => $t->dropColumn('nota_extra'));
    }
};
