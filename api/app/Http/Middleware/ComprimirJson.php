<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Respostas JSON da API comprimidas com gzip (04/12/2026, pedido do Cleiton). Na Locaweb o nginx comprime os arquivos do
 * app, mas as respostas da API saíam sem compressão — a lista do ano da equipe tem ~6 MB de texto. O navegador
 * descomprime sozinho (o app não muda nada).
 *
 * Só JSON de 1 KB para cima, só quando o pedido aceita gzip; arquivo (foto, ZIP, planilha) e resposta já comprimida
 * passam intactos. Todo JSON ganha "Vary: Accept-Encoding" (somado ao "Origin" do CORS), para nenhum cache entregar a
 * versão comprimida a quem não pediu. Sem a extensão zlib no servidor, nada muda.
 */
class ComprimirJson
{
    public const MINIMO = 1024;

    public const NIVEL = 5;

    public function handle(Request $request, Closure $next): Response
    {
        $resposta = $next($request);

        if (! str_contains(strtolower((string) $resposta->headers->get('Content-Type')), 'application/json')) {
            return $resposta;
        }
        $resposta->setVary('Accept-Encoding', false);

        if ($resposta instanceof StreamedResponse || $resposta instanceof BinaryFileResponse
            || $resposta->headers->has('Content-Encoding') || $request->isMethod('HEAD')
            || ! $this->aceitaGzip((string) $request->headers->get('Accept-Encoding'))
            || ! function_exists('gzencode')) {
            return $resposta;
        }
        $corpo = $resposta->getContent();
        if (! is_string($corpo) || strlen($corpo) < self::MINIMO) {
            return $resposta;
        }
        $gz = gzencode($corpo, self::NIVEL);
        if ($gz === false) {
            return $resposta;
        }
        $resposta->setContent($gz);
        $resposta->headers->set('Content-Encoding', 'gzip');
        $resposta->headers->set('Content-Length', (string) strlen($gz));

        return $resposta;
    }

    /** "gzip" na lista, sem "q=0" (que quer dizer "não aceito"). */
    private function aceitaGzip(string $aceita): bool
    {
        foreach (explode(',', strtolower($aceita)) as $item) {
            $partes = array_map('trim', explode(';', $item));
            if ($partes[0] !== 'gzip' && $partes[0] !== '*') {
                continue;
            }
            foreach (array_slice($partes, 1) as $p) {
                if (preg_match('/^q\s*=\s*0(\.0*)?$/', $p)) {
                    return false;
                }
            }

            return true;
        }

        return false;
    }
}
