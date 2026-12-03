<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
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

    /**
     * Rollback do 693 (rode `php artisan migrate:rollback --step=1` ANTES de voltar o código para o 692): o 692 não conhece
     * deleted_at e somaria de novo as linhas apagadas. Por isso, antes de tirar a coluna, cada linha apagada vai para
     * folha_lancamentos_apagadas (mesmas colunas + deleted_at/deleted_by) e sai de folha_lancamentos — nada é apagado de vez.
     * O histórico (folha_historico) também fica guardado. Pode rodar mais de uma vez.
     */
    public function down(): void
    {
        if (Schema::hasTable('folha_lancamentos') && Schema::hasColumn('folha_lancamentos', 'deleted_at')) {
            if (! Schema::hasTable('folha_lancamentos_apagadas')) {
                Schema::create('folha_lancamentos_apagadas', function (Blueprint $t) {
                    $t->char('id', 36)->primary();
                    $t->unsignedSmallInteger('ano');
                    $t->unsignedTinyInteger('mes');
                    $t->string('descricao', 60)->nullable();
                    $t->decimal('valor', 12, 2);
                    $t->date('data_pagamento')->nullable();
                    $t->char('created_by', 36)->nullable();
                    $t->timestamps();
                    $t->timestamp('deleted_at')->nullable();
                    $t->char('deleted_by', 36)->nullable();
                });
            }
            DB::transaction(function () {
                $cols = ['id', 'ano', 'mes', 'descricao', 'valor', 'data_pagamento', 'created_by', 'created_at', 'updated_at', 'deleted_at', 'deleted_by'];
                foreach (DB::table('folha_lancamentos')->whereNotNull('deleted_at')->get() as $l) {
                    $linha = array_intersect_key((array) $l, array_flip($cols));
                    DB::table('folha_lancamentos_apagadas')->updateOrInsert(['id' => $l->id], $linha);
                    DB::table('folha_lancamentos')->where('id', $l->id)->delete();   // já está guardada na outra tabela
                }
            });
        }
        /* o histórico não é apagado: ao subir de novo (up), a tabela já existe e continua de onde parou */
        if (Schema::hasTable('folha_lancamentos')) {
            foreach (['deleted_at', 'deleted_by'] as $c) {
                if (Schema::hasColumn('folha_lancamentos', $c)) {
                    Schema::table('folha_lancamentos', fn (Blueprint $t) => $t->dropColumn($c));
                }
            }
        }
    }
};
