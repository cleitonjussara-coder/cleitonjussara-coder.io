<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Models\Repasse;
use App\Services\PushService;
use App\Support\ListaRapida;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * 04/12/2026 (primeiro login da gestão): /notas e /repasses montam o JSON sem um objeto Eloquent por linha. A resposta
 * tem de ser IGUAL, byte a byte, à do Eloquent — nulos, booleanos nulos, data gravada com hora, datas do repasse
 * (atendido/confirmado/recusado), valor com 3 casas, campos escolhidos e lista vazia.
 */
class ListaRapidaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->mock(PushService::class, fn ($m) => $m->shouldIgnoreMissing());
    }

    protected function tearDown(): void
    {
        ListaRapida::$desligada = false;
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

    private function dados(): Colaborador
    {
        $ana = $this->pessoa('colaborador', 'Ana');
        $gestor = $this->pessoa('gestor', 'Gil');
        $nota = fn (array $x) => (new Nota(array_merge(['id' => (string) Str::uuid(), 'user_id' => $ana->id, 'tipo' => 'RDM', 'valor' => 10,
            'data' => '2026-10-10', 'mes' => 10, 'ano' => 2026, 'deleted' => false], $x)))->forceFill(['foto_path' => 'u/x.jpg'])->save();
        $nota(['valor' => 150.789, 'razao_social' => 'Posto Ação & Cia "teste" / ç', 'nota_extra' => true]);
        $nota(['valor' => 0, 'subtipo' => null, 'cnpj' => null, 'pagamento' => 'carteira', 'deleted' => true]);
        $nota(['valor' => 1.709, 'numero' => '00123', 'nota_extra' => false]);
        $nota(['mes' => 11, 'data' => '2026-11-03', 'qr_url' => 'https://exemplo.test/qr?p=1|2']);
        DB::table('notas')->where('valor', 1.709)->update(['data' => '2026-10-11 00:00:00']);   // data gravada com hora
        if (Nota::temFotoEmBranco()) {
            DB::table('notas')->where('valor', 0)->update(['foto_em_branco' => 1]);
        }
        (new Repasse(['id' => (string) Str::uuid(), 'user_id' => $ana->id, 'tipo' => 'RDM', 'valor' => 2.42938, 'data' => '2026-10-05',
            'mes' => 10, 'ano' => 2026, 'deleted' => false, 'kind' => 'requested']))->save();
        $r = new Repasse(['id' => (string) Str::uuid(), 'user_id' => $ana->id, 'tipo' => 'RDA', 'valor' => 300, 'data' => '2026-10-20',
            'mes' => 10, 'ano' => 2026, 'deleted' => false, 'kind' => 'received', 'destino' => 'recarga']);
        $r->forceFill(['atendido_em' => '2026-10-20 13:45:10'])->save();

        return $gestor;
    }

    private function igual(Colaborador $quem, string $rota): void
    {
        Sanctum::actingAs($quem);
        ListaRapida::$desligada = true;
        $eloquent = $this->getJson($rota)->assertOk()->getContent();
        ListaRapida::$desligada = false;
        $rapida = $this->getJson($rota)->assertOk()->getContent();
        $this->assertSame($eloquent, $rapida, "resposta diferente em $rota");
    }

    public function test_notas_iguais_ao_eloquent_byte_a_byte(): void
    {
        $gestor = $this->dados();
        foreach (['/api/notas', '/api/notas?ano=2026', '/api/notas?ano=2026&mes=10', '/api/notas?deleted=1', '/api/notas?ano=1999',
            '/api/notas?deleted=0&fields=user_id,tipo,valor,mes,ano,deleted,pagamento,nota_extra',
            '/api/notas?ano=2026&fields=data,valor,razao_social,qr_url,created_at'] as $rota) {
            $this->igual($gestor, $rota);
        }
        $json = $this->getJson('/api/notas?ano=2026')->json();
        $this->assertContains(150.789, array_column($json, 'valor'), 'valor com 3 casas, sem arredondar');
        $this->assertContains('2026-10-11', array_column($json, 'data'), 'data gravada com hora sai só com o dia');
    }

    public function test_repasses_iguais_ao_eloquent_byte_a_byte(): void
    {
        $gestor = $this->dados();
        foreach (['/api/repasses', '/api/repasses?deleted=0', '/api/repasses?ano=2026'] as $rota) {
            $this->igual($gestor, $rota);
        }
        $this->assertContains(2.42938, array_column($this->getJson('/api/repasses')->json(), 'valor'));
    }

    public function test_a_lista_rapida_e_usada_de_verdade(): void
    {
        $this->dados();
        $q = Nota::query()->where('ano', 2026);
        $this->assertNotNull(ListaRapida::linhas($q), 'Nota não pode cair no caminho lento');
        /* o repasse tem um campo calculado (recusado_por_nome): a lista rápida não sabe fazê-lo igual e devolve ao Eloquent */
        $this->assertNull(ListaRapida::linhas(Repasse::query()), 'Repasse com campo calculado usa o Eloquent');
    }
}
