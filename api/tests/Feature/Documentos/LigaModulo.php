<?php

namespace Tests\Feature\Documentos;

use App\Models\Colaborador;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** Liga a chave DOCUMENTOS_ATIVO (como o ChaveModuloTest) e dá atalhos para criar gente. */
trait LigaModulo
{
    /** $liberadoPara: 'todos' (padrão dos testes antigos) ou 'gestao' (piloto). */
    protected function ligarModulo(string $liberadoPara = 'todos'): void
    {
        putenv('DOCUMENTOS_ATIVO=true');
        $_ENV['DOCUMENTOS_ATIVO'] = $_SERVER['DOCUMENTOS_ATIVO'] = 'true';
        putenv('DOCUMENTOS_LIBERADO_PARA='.$liberadoPara);
        $_ENV['DOCUMENTOS_LIBERADO_PARA'] = $_SERVER['DOCUMENTOS_LIBERADO_PARA'] = $liberadoPara;
        $this->refreshApplication();
        $this->artisan('migrate'); // o app novo tem outro banco em memória
        Storage::fake('documentos');
    }

    protected function desligarModulo(): void
    {
        /* volta para o valor do phpunit.xml (desligado), em vez de apagar: apagar deixaria o .env local mandar */
        putenv('DOCUMENTOS_ATIVO=false');
        $_ENV['DOCUMENTOS_ATIVO'] = $_SERVER['DOCUMENTOS_ATIVO'] = 'false';
        putenv('DOCUMENTOS_LIBERADO_PARA=gestao');
        $_ENV['DOCUMENTOS_LIBERADO_PARA'] = $_SERVER['DOCUMENTOS_LIBERADO_PARA'] = 'gestao';
    }

    protected function pessoa(string $role = 'colaborador', array $extra = []): Colaborador
    {
        $c = new Colaborador(array_merge([
            'id' => (string) Str::uuid(), 'nome' => ucfirst($role).' '.Str::random(4),
            'email' => Str::random(8).'@teste.local', 'password' => 'segredo123', 'role' => $role,
            'cpf' => '12345678909', 'ativo' => true,
        ], $extra));
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }
}
