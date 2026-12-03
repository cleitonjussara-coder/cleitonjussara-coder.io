<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/* Folha por linhas (build 687, 03/12/2026, pedido do Paulo): em vez de um total por mês (folha_totais, build 686), o mês
   pode ter várias linhas (ex.: "1ª parcela do 13º" e a folha do mês), cada uma com descrição, valor e data de pagamento.
   O up() copia cada linha de folha_totais como uma linha nova (descricao "Folha", sem data de pagamento) e NÃO apaga
   folha_totais. Aditiva: tabela nova. */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('folha_lancamentos')) {
            return;   // já rodou: nada a criar nem a copiar (não duplica)
        }
        Schema::create('folha_lancamentos', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->unsignedSmallInteger('ano');
            $t->unsignedTinyInteger('mes');
            $t->string('descricao', 60)->nullable();
            $t->decimal('valor', 12, 2);
            $t->date('data_pagamento')->nullable();
            $t->char('created_by', 36)->nullable();
            $t->timestamps();
            $t->index(['ano', 'mes']);
        });

        if (Schema::hasTable('folha_totais')) {
            $agora = now();
            $linhas = DB::table('folha_totais')->orderBy('ano')->orderBy('mes')->get()
                ->map(fn ($l) => [
                    'id' => (string) Str::uuid(), 'ano' => $l->ano, 'mes' => $l->mes, 'descricao' => 'Folha',
                    'valor' => $l->valor, 'data_pagamento' => null, 'created_by' => $l->alterado_por,
                    'created_at' => $agora, 'updated_at' => $agora,
                ])->all();
            if ($linhas) {
                DB::table('folha_lancamentos')->insert($linhas);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('folha_lancamentos');
    }
};
