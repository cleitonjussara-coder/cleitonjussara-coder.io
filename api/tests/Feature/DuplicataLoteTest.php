<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Services\DuplicataNota;
use App\Services\PushService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * 04/12/2026 (verificação, simulações de desempenho): o resumo do fechamento procurava duplicata nota a nota — uma
 * consulta por nota (663 com 657 notas no mês). acharVarias() faz o mesmo em lote. Aqui: resultado IGUAL ao de achar()
 * em cada caso das regras (chave, NFS-e, número com zeros à esquerda, dia + valor, pedágio, número diferente, outro
 * mês, lixeira) e o resumo com número de consultas que não cresce com o mês.
 */
class DuplicataLoteTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-11-06 15:00:00', 'UTC'));
        $this->mock(PushService::class, fn ($m) => $m->shouldIgnoreMissing());
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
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

    private int $seq = 0;

    private function nota(Colaborador $dono, array $extra = []): Nota
    {
        $this->seq++;
        $n = new Nota(array_merge(['id' => (string) Str::uuid(), 'user_id' => $dono->id, 'tipo' => 'RDM', 'valor' => 100 + $this->seq,
            'data' => '2026-10-20', 'mes' => 10, 'ano' => 2026, 'razao_social' => 'FORNECEDOR '.$this->seq, 'deleted' => false], $extra));
        $n->forceFill(['foto_path' => 'u/n.jpg', 'created_at' => sprintf('2026-10-21 10:%02d:00', $this->seq)])->save();

        return $n;
    }

    /** Cada regra de duplicata, e as que separam, num mês só. */
    private function cenario(): array
    {
        $ana = $this->pessoa('colaborador', 'Ana');
        $ze = $this->pessoa('colaborador', 'Ze');
        $chave = str_repeat('5', 44);
        $this->nota($ana, ['chave_nfce' => $chave]);
        $this->nota($ze, ['chave_nfce' => $chave]);                                                   // chave
        $this->nota($ana, ['qr_url' => 'https://nfse.exemplo.test/a?x=1']);
        $this->nota($ana, ['qr_url' => 'https://nfse.exemplo.test/a?x=1']);                          // NFS-e
        $this->nota($ana, ['cnpj' => '11222333000181', 'numero' => '00123']);
        $this->nota($ze, ['cnpj' => '11222333000181', 'numero' => '123', 'data' => '2026-10-25']);   // número (zeros à esquerda)
        $this->nota($ana, ['razao_social' => 'POSTO X', 'valor' => 77.7, 'data' => '2026-10-09']);
        $this->nota($ana, ['razao_social' => 'POSTO X', 'valor' => 77.7, 'data' => '2026-10-09']);  // mesmo dia + valor
        $this->nota($ana, ['razao_social' => 'POSTO Y', 'valor' => 50, 'data' => '2026-10-09', 'numero' => '1']);
        $this->nota($ana, ['razao_social' => 'POSTO Y', 'valor' => 50, 'data' => '2026-10-09', 'numero' => '2']);  // número diferente separa
        $this->nota($ana, ['razao_social' => 'PRACA', 'subtipo' => 'Pedágio', 'valor' => 14.5, 'numero' => '9', 'data' => '2026-10-10']);
        $this->nota($ana, ['razao_social' => 'PRACA', 'subtipo' => 'Pedágio', 'valor' => 14.5, 'numero' => '9', 'data' => '2026-10-11']);  // pedágio em outro dia
        $this->nota($ana, ['razao_social' => 'MERCADO', 'valor' => 30, 'data' => '2026-10-12']);
        $this->nota($ana, ['razao_social' => 'OUTRO', 'valor' => 30, 'data' => '2026-10-12']);       // fornecedor diferente
        $this->nota($ana, ['cnpj' => '44555666000110', 'numero' => '777', 'mes' => 9, 'data' => '2026-09-30']);
        $this->nota($ze, ['cnpj' => '44555666000110', 'numero' => '777']);                            // repete nota de outro mês
        $this->nota($ana, ['razao_social' => 'LIXO', 'valor' => 9, 'data' => '2026-10-13', 'deleted' => true]);
        $this->nota($ana, ['razao_social' => 'LIXO', 'valor' => 9, 'data' => '2026-10-13']);         // a outra está na lixeira
        for ($i = 0; $i < 20; $i++) {
            $this->nota($i % 2 ? $ana : $ze);                                                         // notas comuns
        }

        return [$ana, $ze];
    }

    public function test_lote_da_o_mesmo_resultado_que_nota_a_nota(): void
    {
        $this->cenario();
        $dup = app(DuplicataNota::class);
        $notas = Nota::where('deleted', false)->where('ano', 2026)->where('mes', 10)->get();
        $lote = $dup->acharVarias($notas);
        $achadas = 0;
        foreach ($notas as $n) {
            $um = $dup->achar(DuplicataNota::dadosDe($n), $n->id);
            $esperado = $um ? $um[0]->id.'|'.$um[1] : null;
            $obtido = ($lote[$n->id] ?? null) ? $lote[$n->id][0]->id.'|'.$lote[$n->id][1] : null;
            $this->assertSame($esperado, $obtido, "nota {$n->razao_social} {$n->numero}");
            $achadas += $um ? 1 : 0;
        }
        $this->assertSame(9, $achadas, '4 pares no mês (as duas pontas) + a nota que repete uma de setembro');
    }

    public function test_resumo_do_fechamento_nao_faz_uma_consulta_por_nota(): void
    {
        $this->cenario();
        $gestor = $this->pessoa('gestor', 'Gil');
        Sanctum::actingAs($gestor);
        DB::enableQueryLog();
        $r = $this->getJson('/api/fechamento/resumo?ano=2026&mes=10')->assertOk();
        $consultas = count(DB::getQueryLog());
        DB::disableQueryLog();
        $this->assertSame(5, $r->json('duplicatas'));
        $this->assertLessThan(20, $consultas, "o resumo fez {$consultas} consultas para 37 notas");
    }
}
