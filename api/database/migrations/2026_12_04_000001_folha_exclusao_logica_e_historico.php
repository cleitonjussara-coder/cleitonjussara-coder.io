<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Folha com rastro (build 693, 04/12/2026): apagar uma linha da folha deixa de ser definitivo. A linha ganha deleted_at e
   deleted_by (some das listas e de todos os totais, mas pode ser restaurada) e a tabela folha_historico guarda quem criou,
   alterou, apagou ou restaurou cada linha, quando, e os valores antes/depois. Aditiva e idempotente: rodar duas vezes não
   duplica nada; nada existente é apagado. */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('folha_lancamentos')) {
            if (! Schema::hasColumn('folha_lancamentos', 'deleted_at')) {
                Schema::table('folha_lancamentos', fn (Blueprint $t) => $t->timestamp('deleted_at')->nullable());
            }
            if (! Schema::hasColumn('folha_lancamentos', 'deleted_by')) {
                Schema::table('folha_lancamentos', fn (Blueprint $t) => $t->char('deleted_by', 36)->nullable());
            }
        }

        if (! Schema::hasTable('folha_historico')) {
            Schema::create('folha_historico', function (Blueprint $t) {
                $t->id();
                $t->char('folha_id', 36)->index();
                $t->unsignedSmallInteger('ano')->index();   // ano da linha depois da ação (na exclusão, o ano que ela tinha)
                $t->string('acao', 20);                     // criacao | edicao | exclusao | restauracao
                $t->text('antes')->nullable();              // JSON {ano, mes, descricao, valor, data_pagamento}
                $t->text('depois')->nullable();
                $t->char('alterado_por', 36)->nullable();
                $t->string('alterado_papel', 20)->nullable();
                $t->timestamp('alterado_em');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('folha_historico');
        if (Schema::hasTable('folha_lancamentos')) {
            foreach (['deleted_at', 'deleted_by'] as $c) {
                if (Schema::hasColumn('folha_lancamentos', $c)) {
                    Schema::table('folha_lancamentos', fn (Blueprint $t) => $t->dropColumn($c));
                }
            }
        }
    }
};
