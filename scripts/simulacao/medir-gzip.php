<?php
// JSON da API com e sem gzip (middleware ComprimirJson), N vezes alternado, num banco DESCARTÁVEL, como a gestora.
// Mede bytes e tempo do servidor (com o custo de comprimir) e confere que o descomprimido é IGUAL ao sem compressão.
// O tempo de transferência em 3G é CALCULADO (bytes ÷ 200 KB/s), não medido.
// Uso: php medir-gzip.php <pasta api> <banco.sqlite> <N>
[$_, $api, $banco, $n] = $argv;
putenv('DB_DATABASE='.$banco);
$_ENV['DB_DATABASE'] = $_SERVER['DB_DATABASE'] = $banco;
require $api.'/vendor/autoload.php';
$app = require $api.'/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$g = App\Models\Colaborador::where('email', 'gestor@exemplo.test')->first();
$get = function (string $rota, bool $gzip) use ($kernel, $g, $app) {
    Laravel\Sanctum\Sanctum::actingAs($g, ['*']);
    $h = ['HTTP_ACCEPT' => 'application/json'] + ($gzip ? ['HTTP_ACCEPT_ENCODING' => 'gzip, deflate, br'] : []);
    $t = hrtime(true);
    $res = $kernel->handle(Illuminate\Http\Request::create($rota, 'GET', [], [], [], $h));
    $ms = (hrtime(true) - $t) / 1e6;
    $app->forgetInstance('auth');

    return [$ms, $res->getContent(), $res->headers->get('Content-Encoding')];
};
$med = function (array $v) {
    sort($v);
    $m = count($v);

    return round($m % 2 ? $v[intdiv($m, 2)] : ($v[$m / 2 - 1] + $v[$m / 2]) / 2);
};
$rotas = ['/api/notas?ano=2026', '/api/notas?deleted=0&fields=user_id,tipo,subtipo,valor,data,mes,ano,deleted,pagamento,nota_extra',
    '/api/repasses?deleted=0', '/api/gestao/historico', '/api/fechamento/resumo?ano=2026&mes=11'];
$iguais = 0;
foreach ($rotas as $rota) {
    $tS = $tC = [];
    for ($i = 0; $i < (int) $n + 2; $i++) {
        [$ms, $sem] = $get($rota, false);
        if ($i >= 2) {
            $tS[] = $ms;
        }
        [$ms, $com, $enc] = $get($rota, true);
        if ($i >= 2) {
            $tC[] = $ms;
        }
    }
    $igual = $enc === 'gzip' && gzdecode($com) === $sem;
    $iguais += $igual ? 1 : 0;
    printf("%-52s %8.0f KB → %6.0f KB (%4.1f%%) · servidor %5d → %5d ms · 3G calc. %5.1f → %4.1f s · %s\n", substr($rota, 4, 52),
        strlen($sem) / 1024, strlen($com) / 1024, 100 * strlen($com) / strlen($sem), $med($tS), $med($tC),
        strlen($sem) / 1024 / 200, strlen($com) / 1024 / 200, $igual ? 'igual' : 'DIFERENTE');
}
echo basename($banco).": $iguais de ".count($rotas)." iguais depois de descomprimir\n";
exit($iguais === count($rotas) ? 0 : 1);
