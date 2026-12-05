<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Repasse;
use App\Services\PushService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * 04/12/2026 — verificação de 30/11:
 *  defeito 7: o reenvio da fila do colaborador não reabre pedido recusado;
 *  defeito 15 (decisão do Cleiton): o pagamento direto só encerra pedido do MESMO tipo, e apagar o pagamento reabre o
 *  pedido (desfazer a exclusão volta a encerrar).
 */
class PedidoRecusadoEPagamentoTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->mock(PushService::class, fn ($m) => $m->shouldIgnoreMissing());
    }

    private function pessoa(string $role): Colaborador
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'nome' => ucfirst($role), 'email' => $role.'@teste.local', 'password' => 'segredo123', 'role' => $role]);
        $c->forceFill(['ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function corpo(Colaborador $dono, array $extra = []): array
    {
        return array_merge(['user_id' => $dono->id, 'tipo' => 'RDM', 'valor' => 300, 'data' => now()->toDateString(),
            'mes' => (int) now()->month, 'ano' => (int) now()->year, 'kind' => 'received', 'deleted' => false], $extra);
    }

    private function pedidoDe(Colaborador $dono, string $tipo = 'RDM'): Repasse
    {
        Sanctum::actingAs($dono);
        $id = (string) Str::uuid();
        $this->putJson("/api/repasses/$id", $this->corpo($dono, ['kind' => 'requested', 'tipo' => $tipo]))->assertSuccessful();

        return Repasse::findOrFail($id);
    }

    public function test_reenvio_do_colaborador_nao_reabre_pedido_recusado(): void
    {
        $colab = $this->pessoa('colaborador');
        $gestor = $this->pessoa('gestor');
        $p = $this->pedidoDe($colab);
        Sanctum::actingAs($gestor);
        $this->patchJson("/api/repasses/{$p->id}/recusar", ['motivo' => 'não'])->assertOk();

        /* a fila do aparelho reenvia o pedido como estava antes da recusa (deleted=false), até com valor editado */
        Sanctum::actingAs($colab);
        $this->putJson("/api/repasses/{$p->id}", $this->corpo($colab, ['kind' => 'requested', 'valor' => 350]))->assertSuccessful();

        $p->refresh();
        $this->assertTrue($p->deleted, 'continua fora (recusado)');
        $this->assertNotNull($p->recusado_em);
        $this->assertSame(300.0, (float) $p->valor, 'o reenvio não grava nada');
    }

    public function test_pagamento_direto_so_encerra_pedido_do_mesmo_tipo(): void
    {
        $colab = $this->pessoa('colaborador');
        $gestor = $this->pessoa('gestor');
        $pedidoRdm = $this->pedidoDe($colab, 'RDM');

        Sanctum::actingAs($gestor);
        $rda = (string) Str::uuid();
        $this->putJson("/api/repasses/$rda", $this->corpo($colab, ['tipo' => 'RDA', 'valor' => 120]))->assertSuccessful();
        $this->assertNull($pedidoRdm->fresh()->atendido_em, 'pagamento de RDA não encerra pedido de RDM');
        $this->assertNull(Repasse::find($rda)->pedido_id);

        $rdm = (string) Str::uuid();
        $this->putJson("/api/repasses/$rdm", $this->corpo($colab, ['tipo' => 'RDM']))->assertSuccessful();
        $this->assertNotNull($pedidoRdm->fresh()->atendido_em);
        $this->assertSame($pedidoRdm->id, Repasse::find($rdm)->pedido_id);
    }

    public function test_apagar_o_pagamento_reabre_o_pedido_e_desfazer_encerra_de_novo(): void
    {
        $colab = $this->pessoa('colaborador');
        $gestor = $this->pessoa('gestor');
        $pedido = $this->pedidoDe($colab);

        Sanctum::actingAs($gestor);
        $pag = (string) Str::uuid();
        $this->putJson("/api/repasses/$pag", $this->corpo($colab))->assertSuccessful();
        $this->assertNotNull($pedido->fresh()->atendido_em);

        $this->putJson("/api/repasses/$pag", $this->corpo($colab, ['deleted' => true]))->assertSuccessful();
        $this->assertNull($pedido->fresh()->atendido_em, 'pagamento apagado: o pedido volta a ficar aberto');

        $this->putJson("/api/repasses/$pag", $this->corpo($colab, ['deleted' => false]))->assertSuccessful();
        $this->assertNotNull($pedido->fresh()->atendido_em, 'exclusão desfeita: o pedido volta a ser encerrado');
    }
}
