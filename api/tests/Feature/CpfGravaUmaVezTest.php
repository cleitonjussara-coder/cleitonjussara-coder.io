<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Services\PushService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * 04/12/2026 — verificação de 30/11, defeito 6 (decisão do Cleiton): o CPF valida a assinatura dos documentos. O
 * colaborador grava o próprio CPF uma vez; depois só gestor ou admin trocam, e a troca fica no histórico (mascarada).
 */
class CpfGravaUmaVezTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->mock(PushService::class, fn ($m) => $m->shouldIgnoreMissing());
    }

    private function pessoa(string $role, string $nome, ?string $cpf = null): Colaborador
    {
        $c = new Colaborador(['id' => (string) Str::uuid(), 'nome' => $nome, 'email' => strtolower($nome).'@teste.local', 'password' => 'segredo123', 'role' => $role]);
        $c->forceFill(['ativo' => true, 'cpf' => $cpf]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    public function test_colaborador_grava_o_cpf_quando_esta_vazio(): void
    {
        $ana = $this->pessoa('colaborador', 'Ana');
        Sanctum::actingAs($ana);
        $this->patchJson("/api/colaboradores/{$ana->id}", ['cpf' => '529.982.247-25'])->assertOk();
        $this->assertSame('52998224725', $ana->fresh()->cpf);
        $this->assertSame(0, DB::table('colaboradores_historico')->where('campo', 'cpf')->count(), 'primeiro preenchimento não é troca');
    }

    public function test_colaborador_nao_troca_o_cpf_ja_gravado(): void
    {
        $ana = $this->pessoa('colaborador', 'Ana', '52998224725');
        Sanctum::actingAs($ana);
        $this->patchJson("/api/colaboradores/{$ana->id}", ['cpf' => '11144477735'])->assertForbidden();
        $this->patchJson("/api/colaboradores/{$ana->id}", ['cpf' => ''])->assertForbidden();
        $this->assertSame('52998224725', $ana->fresh()->cpf);
    }

    public function test_salvar_o_perfil_com_o_mesmo_cpf_continua_passando(): void
    {
        $ana = $this->pessoa('colaborador', 'Ana', '52998224725');
        Sanctum::actingAs($ana);
        $this->patchJson("/api/colaboradores/{$ana->id}", ['nome' => 'Ana Maria', 'cpf' => '529.982.247-25'])->assertOk();
        $this->assertSame('Ana Maria', $ana->fresh()->nome);
    }

    public function test_gestor_troca_e_fica_no_historico_mascarado(): void
    {
        $ana = $this->pessoa('colaborador', 'Ana', '52998224725');
        $gil = $this->pessoa('gestor', 'Gil');
        Sanctum::actingAs($gil);
        $this->patchJson("/api/colaboradores/{$ana->id}", ['cpf' => '11144477735'])->assertOk();
        $this->assertSame('11144477735', $ana->fresh()->cpf);
        $h = DB::table('colaboradores_historico')->where('colaborador_id', $ana->id)->where('campo', 'cpf')->first();
        $this->assertSame(['***725', '***735', $gil->id], [$h->de, $h->para, $h->alterado_por]);
    }
}
