<?php

namespace App\Documentos\Http;

use App\Documentos\Permissoes;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Piloto: quem não é da gestão recebe 404, igual ao módulo desligado. */
class LiberadoParaGestao
{
    public function handle(Request $request, Closure $next): Response
    {
        $u = $request->user();
        abort_unless($u && Permissoes::podeVerModulo($u), 404);

        return $next($request);
    }
}
