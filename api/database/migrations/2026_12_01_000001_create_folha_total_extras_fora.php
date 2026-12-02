<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/* Folha total, notas extras e notas fora do faturamento (build 686, 01/12/2026, pedido do Cleiton):
   - folha_totais: o custo da folha passa a ser um total por mês (antes era por pessoa, em custos_folha);
   - notas_extras: lançamentos digitados só para o faturamento, sem foto nem saldo (ano/mes saem da data);
   - notas_fora_faturamento: notas reais que o gestor tira da soma do faturamento sem apagá-las.
   Aditiva: tabelas novas, o app antigo segue funcionando. O up() leva a soma de custos_folha por mês para
   folha_totais e NÃO apaga custos_folha. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('folha_totais', function (Blueprint $t) {
            $t->id();
            $t->unsignedSmallInteger('ano');
            $t->unsignedTinyInteger('mes');
            $t->decimal('valor', 12, 2);
            $t->char('alterado_por', 36)->nullable();
            $t->timestamps();
            $t->unique(['ano', 'mes']);
        });

        Schema::create('notas_extras', function (Blueprint $t) {
            $t->id();
            $t->date('data');
            $t->unsignedSmallInteger('ano');
            $t->unsignedTinyInteger('mes');
            $t->string('descricao', 120);
            $t->string('categoria', 40);
            $t->decimal('valor', 12, 2);
            $t->boolean('soma_faturamento')->default(false);
            $t->char('alterado_por', 36)->nullable();
            $t->timestamps();
            $t->index(['ano', 'mes']);
        });

        // notas.id é char(36) (uuid); aqui string(64) para não travar com ids de outra origem.
        Schema::create('notas_fora_faturamento', function (Blueprint $t) {
            $t->id();
            $t->string('nota_id', 64)->unique();
            $t->char('alterado_por', 36)->nullable();
            $t->timestamps();
        });

        if (Schema::hasTable('custos_folha')) {
            $agora = now();
            $linhas = DB::table('custos_folha')
                ->selectRaw('ano, mes, SUM(valor) as total')
                ->groupBy('ano', 'mes')
                ->get()
                ->map(fn ($l) => [
                    'ano' => $l->ano, 'mes' => $l->mes, 'valor' => round((float) $l->total, 2),
                    'created_at' => $agora, 'updated_at' => $agora,
                ])->all();
            if ($linhas) {
                DB::table('folha_totais')->insert($linhas);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('notas_fora_faturamento');
        Schema::dropIfExists('notas_extras');
        Schema::dropIfExists('folha_totais');
    }
};
