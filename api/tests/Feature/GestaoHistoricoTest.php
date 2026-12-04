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
 * 04/12/2026: GET /gestao/historico — o Início da gestão numa chamada. Notas somadas por pessoa, tipo, ano, mês e
 * pagamento; quem tem nota com mais de 2 casas vem nota a nota (o arredondamento final das contas não muda); apagadas
 * fora; repasses inteiros; cada papel vê o mesmo que na lista de notas.
 */
class GestaoHistoricoTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->mock(PushService::class, fn ($m) => $m->shouldIgnoreMissing());
    }

    private function pessoa(string $role, string $nome): Colaborador
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'nome' => $nome, 'email' => strtolower($nome).'@teste.local', 'password' => 'segredo123', 'role' => $role]);
        $c->forceFill(['ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function nota(Colaborador $dono, float $valor, array $extra = []): void
    {
        (new Nota(array_merge(['id' => (string) Str::uuid(), 'user_id' => $dono->id, 'tipo' => 'RDM', 'valor' => $valor,
            'data' => '2026-10-10', 'mes' => 10, 'ano' => 2026, 'razao_social' => 'F', 'deleted' => false], $extra)))
            ->forceFill(['foto_path' => 'u/x.jpg'])->save();
    }

    public function test_somas_por_pessoa_tipo_mes_e_pagamento(): void
    {
        $ana = $this->pessoa('colaborador', 'Ana');
        $ze = $this->pessoa('colaborador', 'Ze');
        $gestor = $this->pessoa('gestor', 'Gil');
        $this->nota($ana, 10.10);
        $this->nota($ana, 20.20);
        $this->nota($ana, 5.00, ['pagamento' => 'carteira']);
        $this->nota($ana, 99.99, ['deleted' => true]);                       // apagada não entra
        $this->nota($ana, 7.50, ['mes' => 11, 'data' => '2026-11-03']);
        $this->nota($ze, 1.709);                                             // 3 casas: o Ze vem nota a nota
        $this->nota($ze, 3.30, ['tipo' => 'RDA']);
        (new Repasse(['id' => (string) Str::uuid(), 'user_id' => $ana->id, 'tipo' => 'RDM', 'valor' => 2.42938, 'data' => '2026-10-05',
            'mes' => 10, 'ano' => 2026, 'deleted' => false]))->save();

        Sanctum::actingAs($gestor);
        $r = $this->getJson('/api/gestao/historico')->assertOk();
        $notas = collect($r->json('notas'));

        $out = $notas->first(fn ($n) => $n['user_id'] === $ana->id && $n['mes'] === 10 && $n['pagamento'] === null);
        $this->assertEqualsWithDelta(30.30, $out['valor'], 1e-9);
        $this->assertSame(2, $out['qtd']);
        $this->assertStringStartsWith('soma:', $out['id']);
        $this->assertSame(5.0, (float) $notas->first(fn ($n) => $n['user_id'] === $ana->id && $n['pagamento'] === 'carteira')['valor']);
        $this->assertSame(3, $notas->where('user_id', $ana->id)->count(), 'out sem pagamento, out carteira, nov');

        $doZe = $notas->where('user_id', $ze->id)->values();
        $this->assertCount(2, $doZe, 'nota a nota');
        $this->assertFalse(str_starts_with($doZe[0]['id'], 'soma:'));
        $this->assertSame([1.709, 3.3], $doZe->pluck('valor')->map(fn ($v) => (float) $v)->sort()->values()->all(), 'sem arredondar');

        $this->assertSame([2.42938], collect($r->json('repasses'))->pluck('valor')->map(fn ($v) => (float) $v)->all(), 'repasse inteiro, sem arredondar');
    }

    public function test_colaborador_so_ve_o_proprio(): void
    {
        $ana = $this->pessoa('colaborador', 'Ana');
        $ze = $this->pessoa('colaborador', 'Ze');
        $this->nota($ana, 10);
        $this->nota($ze, 20);
        Sanctum::actingAs($ana);
        $ids = collect($this->getJson('/api/gestao/historico')->assertOk()->json('notas'))->pluck('user_id')->unique()->values()->all();
        $this->assertSame([$ana->id], $ids);
    }

    public function test_exige_login(): void
    {
        $this->getJson('/api/gestao/historico')->assertUnauthorized();
    }
}
