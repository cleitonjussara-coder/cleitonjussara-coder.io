<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Models\Repasse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * 05/12/2026 (automação A2 da verificação de 04/12): conta as consultas ao banco das telas pesadas.
 *
 * O defeito que o fechamento tinha (uma consulta de duplicata POR NOTA: 663 consultas com 657 notas) passou
 * despercebido porque nenhum teste olhava isso. Aqui cada rota roda com POUCAS notas e com MUITAS (8x mais) e:
 *   1) o número de consultas não pode crescer com o número de notas (folga de 2, por causa de lotes de 500);
 *   2) e não pode passar do teto da rota.
 * Quem mexer numa rota e estourar: ou é N+1 (consertar), ou o teto subiu de propósito (ajustar aqui, com motivo).
 */
class ConsultasPorTelaTest extends TestCase
{
    use RefreshDatabase;

    /**
     * rota => teto de consultas. Medido em 05/12/2026 (maior valor entre poucas e muitas notas, com o gestor e
     * 4 pessoas) + folga de ~3: fechamento/resumo 7, fechamento 7, gestao 4, notas 1, sem_ano 3, repasses 1,
     * arquivos/resumo 18, soma-total 14, folha 5. Rodar com MOSTRAR_CONSULTAS=1 imprime as contagens.
     */
    public static function rotas(): array
    {
        return [
            'fechamento/resumo' => ['/api/fechamento/resumo?ano=2026&mes=10', 10],
            'fechamento' => ['/api/fechamento', 10],
            'gestao/historico' => ['/api/gestao/historico', 6],
            'notas do ano' => ['/api/notas?ano=2026', 3],
            'notas sem o ano (Equipe)' => ['/api/notas?deleted=0&sem_ano=2026&fields=user_id,tipo,valor,data,mes,ano,deleted,pagamento', 5],
            'repasses' => ['/api/repasses', 3],
            'arquivos/resumo' => ['/api/arquivos/resumo?ano=2026', 22],
            'arquivos/soma-total' => ['/api/arquivos/soma-total?ano=2026&mes=10', 18],
            'folha' => ['/api/folha?ano=2026&mes=10', 8],
        ];
    }

    private function pessoa(string $role): Colaborador
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'nome' => ucfirst($role).' '.Str::random(4), 'email' => Str::random(8).'@teste.local',
            'password' => 'segredo123', 'role' => $role, 'regime' => 'cv']);
        $c->forceFill(['ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    /** $porPessoa notas e 1 repasse por pessoa, em outubro e em 2025 (para o sem_ano), com 1 duplicata de propósito. */
    private function volume(array $pessoas, int $porPessoa): void
    {
        foreach ($pessoas as $i => $p) {
            for ($k = 0; $k < $porPessoa; $k++) {
                $ano = $k % 4 === 3 ? 2025 : 2026;
                (new Nota(['id' => (string) Str::uuid(), 'user_id' => $p->id, 'tipo' => $k % 2 ? 'RDA' : 'RDM',
                    'valor' => 10 + $k + $i / 100, 'data' => sprintf('%d-10-%02d', $ano, 1 + $k % 28), 'mes' => 10, 'ano' => $ano,
                    'razao_social' => 'Posto '.$k, 'cnpj' => sprintf('%014d', 1000 + $k), 'numero_nota' => (string) (500 + $k),
                    'pagamento' => $k % 3 ? 'carteira' : 'empresa', 'deleted' => false]))->forceFill(['foto_path' => 'u/x.jpg'])->save();
            }
            (new Repasse(['id' => (string) Str::uuid(), 'user_id' => $p->id, 'tipo' => 'RDM', 'valor' => 100, 'data' => '2026-10-05',
                'mes' => 10, 'ano' => 2026, 'deleted' => false]))->save();
        }
        $n = Nota::where('ano', 2026)->first();
        (new Nota(['id' => (string) Str::uuid()] + $n->only(['user_id', 'tipo', 'valor', 'data', 'mes', 'ano', 'razao_social', 'cnpj', 'numero_nota', 'pagamento', 'deleted'])))
            ->forceFill(['foto_path' => 'u/y.jpg'])->save();
    }

    private function contar(Colaborador $gestor, string $rota): array
    {
        Sanctum::actingAs($gestor);
        DB::flushQueryLog();
        DB::enableQueryLog();
        $res = $this->getJson($rota);
        $n = count(DB::getQueryLog());
        DB::disableQueryLog();
        $this->app->forgetInstance('auth');

        return [$res->status(), $n];
    }

    #[DataProvider('rotas')]
    public function test_consultas_nao_crescem_com_as_notas_e_ficam_no_teto(string $rota, int $teto): void
    {
        $gestor = $this->pessoa('gestor');
        $equipe = [$this->pessoa('colaborador'), $this->pessoa('colaborador'), $this->pessoa('colaborador'), $gestor];

        $this->volume($equipe, 5);
        [$st1, $poucas] = $this->contar($gestor, $rota);

        $this->volume($equipe, 40);   // 8x mais notas, mesmas pessoas
        [$st2, $muitas] = $this->contar($gestor, $rota);

        if (getenv('MOSTRAR_CONSULTAS')) {
            fwrite(STDERR, sprintf("\n%-60s poucas %3d · muitas %3d · teto %3d", $rota, $poucas, $muitas, $teto));
        }
        $this->assertSame(200, $st1, "$rota respondeu $st1");
        $this->assertSame(200, $st2);
        $this->assertLessThanOrEqual($poucas + 2, $muitas,
            "$rota: $poucas consultas com poucas notas e $muitas com 8x mais — consulta por nota (N+1)?");
        $this->assertLessThanOrEqual($teto, $muitas, "$rota: $muitas consultas, teto $teto");
    }
}
