<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use App\Documentos\Http\LiberadoParaGestao;
use App\Http\Middleware\ExigeConfirmacao;
use App\Http\Middleware\SomenteLeitura;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        /* 05/12/2026 (A5): toda tarefa agendada anota quando terminou e com que código — o painel de saúde e o
           monitor externo (GitHub Actions) avisam quando uma delas para de rodar ou falha */
        \Illuminate\Support\Facades\Event::listen(
            \Illuminate\Console\Events\CommandFinished::class,
            fn (\Illuminate\Console\Events\CommandFinished $e) => \App\Support\Agendamentos::registrar((string) $e->command, (int) $e->exitCode)
        );

        /* 04/11/2026: login limitado por conta, não só por IP. A equipe costuma sair pelo mesmo IP (escritório, 4G), então
           o erro de um não pode travar os outros; e 20 tentativas por minuto numa conta só era folga demais. */
        RateLimiter::for('login', function (Request $r) {
            /* roda antes da validação: e-mail pode chegar como lista, e isso tem que dar 422 lá na frente, não 500 aqui */
            $email = $r->input('email');
            $conta = mb_strtolower(trim(is_string($email) ? $email : ''));
            $espere = fn () => response()->json(['message' => 'Muitas tentativas de entrar. Aguarde 1 minuto e tente de novo.'], 429);

            return [
                Limit::perMinute(8)->by('conta:'.$conta.'|'.$r->ip())->response($espere),
                Limit::perMinute(20)->by('ip:'.$r->ip())->response($espere),
            ];
        });

        /* Documentos e Avisos: desligado, nenhuma rota existe (404). */
        if (config('documentos.ativo')) {
            Route::prefix('api/documentos')
                ->middleware(['api', 'auth:sanctum', ExigeConfirmacao::class, LiberadoParaGestao::class, SomenteLeitura::class])
                ->group(base_path('routes/documentos.php'));
        }
    }
}
