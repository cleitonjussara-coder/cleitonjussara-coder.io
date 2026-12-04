<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Models\Repasse;
use App\Services\PushService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * 04/12/2026 (simulações): a Equipe baixava o ano aberto duas vezes. sem_ano= traz todos os anos MENOS um (anteriores
 * e seguintes), para o app juntar com o ano que já baixou. Sem o parâmetro, a lista continua igual.
 */
class ListaSemAnoTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->mock(PushService::class, fn ($m) => $m->shouldIgnoreMissing());
    }

    public function test_notas_e_repasses_sem_o_ano_aberto(): void
    {
        $g = new Colaborador(['id' => (string) Str::uuid(), 'nome' => 'Gil', 'email' => 'gil@teste.local', 'password' => 'segredo123', 'role' => 'gestor']);
        $g->forceFill(['ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $g->forceFill(['confirmado_em' => now()]);
        }
        $g->save();
        foreach ([2025, 2026, 2026, 2027] as $i => $ano) {
            (new Nota(['id' => (string) Str::uuid(), 'user_id' => $g->id, 'tipo' => 'RDM', 'valor' => 10 + $i, 'data' => "$ano-05-10",
                'mes' => 5, 'ano' => $ano, 'razao_social' => "F$i", 'deleted' => false]))->forceFill(['foto_path' => 'u/x.jpg'])->save();
            (new Repasse(['id' => (string) Str::uuid(), 'user_id' => $g->id, 'tipo' => 'RDM', 'valor' => 100 + $i, 'data' => "$ano-05-05",
                'mes' => 5, 'ano' => $ano, 'deleted' => false]))->save();
        }
        Sanctum::actingAs($g);

        $anos = fn ($r) => collect($r->json())->pluck('ano')->map(fn ($a) => (int) $a)->sort()->values()->all();
        $this->assertSame([2025, 2027], $anos($this->getJson('/api/notas?deleted=0&sem_ano=2026')->assertOk()));
        $this->assertSame([2025, 2027], $anos($this->getJson('/api/repasses?deleted=0&sem_ano=2026')->assertOk()));
        $this->assertSame([2025, 2026, 2026, 2027], $anos($this->getJson('/api/notas?deleted=0')->assertOk()), 'sem o parâmetro, tudo como antes');
    }
}
