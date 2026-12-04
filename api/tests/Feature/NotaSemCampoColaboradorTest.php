<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Build 695 (simulação de 04/12/2026): PUT /notas/{id} sem o campo user_id dava 500 ("Undefined array key"). A validação só
 * exige o campo fora da empresa, então o pedido era válido. Agora: campo ausente = o dono que a nota já tem; nota nova sem o
 * campo = sem colaborador (o mesmo que o app manda com user_id: null).
 */
class NotaSemCampoColaboradorTest extends TestCase
{
    use RefreshDatabase;

    private function pessoa(string $role, string $nome): Colaborador
    {
        $c = new Colaborador([
            'id' => (string) Str::uuid(), 'nome' => $nome, 'email' => Str::slug($nome).'@teste.local',
            'password' => 'segredo123', 'role' => $role,
        ]);
        $c->forceFill(['regime' => 'rdm_rda', 'ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function nota(?Colaborador $dono, string $pagamento, Colaborador $criador): Nota
    {
        $n = new Nota([
            'id' => (string) Str::uuid(), 'user_id' => $dono?->id, 'tipo' => 'RDM', 'subtipo' => 'Hospedagem', 'valor' => 100,
            'data' => '2026-03-10', 'mes' => 3, 'ano' => 2026, 'razao_social' => 'HOTEL', 'pagamento' => $pagamento,
            'deleted' => false,
        ]);
        $n->forceFill(['created_by' => $criador->id, 'foto_path' => 'x/a.jpg'])->save();

        return $n;
    }

    /** o corpo que o aparelho manda numa correção, sem o campo user_id */
    private function corpo(Nota $n, array $mudar = []): array
    {
        return array_merge([
            'tipo' => $n->tipo, 'subtipo' => $n->subtipo, 'pagamento' => $n->pagamento, 'valor' => 150.5,
            'data' => '2026-03-10', 'mes' => 3, 'ano' => 2026, 'razao_social' => $n->razao_social,
            'updated_at' => $n->updated_at?->toISOString(),
        ], $mudar);
    }

    public function test_nota_que_nao_e_da_empresa_sem_o_campo_recebe_aviso_e_nao_erro(): void
    {
        $paulo = $this->pessoa('colaborador', 'Paulo');
        $n = $this->nota($paulo, 'carteira', $paulo);
        Sanctum::actingAs($paulo);

        $this->putJson("/api/notas/{$n->id}", $this->corpo($n))->assertStatus(422)->assertJsonValidationErrors('user_id');
        $this->assertEqualsWithDelta(100, (float) $n->fresh()->valor, 0.0001, 'nada gravado');
    }

    public function test_gestor_corrige_nota_da_empresa_sem_o_campo(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora');
        $paulo = $this->pessoa('colaborador', 'Paulo');
        $n = $this->nota($paulo, 'empresa', $gestor);
        Sanctum::actingAs($gestor);

        $this->putJson("/api/notas/{$n->id}", $this->corpo($n))->assertOk();
        $this->assertSame($paulo->id, $n->fresh()->user_id, 'campo ausente não tira o colaborador da nota');
    }

    public function test_contador_na_nota_da_empresa_sem_o_campo_recebe_a_regra_e_nao_erro(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora');
        $paulo = $this->pessoa('colaborador', 'Paulo');
        $contador = $this->pessoa('contabilidade', 'Contador');
        $n = $this->nota($paulo, 'empresa', $gestor);
        Sanctum::actingAs($contador);

        /* regra antiga: nota de Faturamento é só da gestão; antes do 695 o pedido sem o campo nem chegava nela (500) */
        $this->putJson("/api/notas/{$n->id}", $this->corpo($n))->assertForbidden()
            ->assertJsonPath('message', 'Só gestor ou admin lança nota de Faturamento.');
        $this->assertSame($paulo->id, $n->fresh()->user_id);
    }

    public function test_nota_nova_da_empresa_sem_o_campo_nao_da_erro_500(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora');
        Sanctum::actingAs($gestor);
        $id = (string) Str::uuid();

        $r = $this->putJson("/api/notas/{$id}", [
            'tipo' => 'RDA', 'pagamento' => 'empresa', 'valor' => 10, 'data' => '2026-03-10', 'mes' => 3, 'ano' => 2026,
            'razao_social' => 'POSTO',
        ]);
        $this->assertNotSame(500, $r->status(), 'sem anexo responde o aviso de anexo, não erro do servidor');
        $this->assertSame(422, $r->status());
        $this->assertStringContainsString('Anexo', (string) $r->json('message'));
    }
}
