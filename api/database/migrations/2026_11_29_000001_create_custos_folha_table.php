<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/* Custo da folha (29/11/2026, pedido do Cleiton): quanto cada pessoa custou à empresa em um mês (salário e encargos),
   digitado numa lista pelo gestor, admin ou contador. Entra no faturamento da Equipe; não mexe em saldo, nota nem repasse.
   Um valor por pessoa e mês. Aditiva: tabela nova, o app antigo segue funcionando. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('custos_folha', function (Blueprint $t) {
            $t->id();
            $t->char('colaborador_id', 36);
            $t->unsignedSmallInteger('ano');
            $t->unsignedTinyInteger('mes');
            $t->decimal('valor', 12, 2);
            $t->char('alterado_por', 36)->nullable();
            $t->timestamps();
            $t->unique(['colaborador_id', 'ano', 'mes']);
            $t->index(['ano']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('custos_folha');
    }
};
