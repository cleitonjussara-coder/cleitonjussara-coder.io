<?php
// Prova de resposta igual: /notas e /repasses pelo Eloquent x pela ListaRapida, byte a byte, nos pedidos que o app faz,
// como gestora e como colaboradora, num banco DESCARTÁVEL. Mede também o tempo de cada caminho (N repetições).
// Uso: php equivalencia-lista.php <pasta api> <banco.sqlite> <N>
[$_, $api, $banco, $n] = $argv;
putenv('DB_DATABASE='.$banco);
$_ENV['DB_DATABASE'] = $_SERVER['DB_DATABASE'] = $banco;
require $api.'/vendor/autoload.php';
$app = require $api.'/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Support\ListaRapida;

$campos = 'user_id,tipo,subtipo,valor,data,mes,ano,foto_path,deleted,pagamento,created_by,razao_social,nota_extra';
$rotas = [
    '/api/notas?ano=2026', '/api/notas?ano=2026&mes=11', '/api/notas?deleted=0', '/api/notas?deleted=1',
    "/api/notas?ano=2026&fields=$campos", '/api/notas?deleted=0&fields=user_id,tipo,valor,mes,ano,deleted,pagamento',
    '/api/notas?since=2026-11-01T00:00:00.000Z', '/api/notas?deleted=0&sem_ano=2026', '/api/repasses?deleted=0',
    '/api/repasses?ano=2026', '/api/repasses?since=2026-11-01T00:00:00.000Z',
];
$get = function ($u, string $rota) use ($kernel, $app) {
    Laravel\Sanctum\Sanctum::actingAs($u, ['*']);
    $t = hrtime(true);
    $res = $kernel->handle(Illuminate\Http\Request::create($rota, 'GET', [], [], [], ['HTTP_ACCEPT' => 'application/json']));
    $ms = (hrtime(true) - $t) / 1e6;
    $app->forgetInstance('auth');

    return [$ms, $res->getContent(), $res->getStatusCode()];
};
$med = function (array $v) {
    sort($v);
    $m = count($v);

    return round($m % 2 ? $v[intdiv($m, 2)] : ($v[$m / 2 - 1] + $v[$m / 2]) / 2);
};
$iguais = $total = 0;
foreach (['gestor@exemplo.test', 'ana@exemplo.test'] as $email) {
    $u = App\Models\Colaborador::where('email', $email)->first();
    foreach ($rotas as $rota) {
        ListaRapida::$desligada = true;
        [, $antes, $s1] = $get($u, $rota);
        ListaRapida::$desligada = false;
        [, $depois, $s2] = $get($u, $rota);
        $total++;
        $ok = $antes === $depois && $s1 === 200 && $s2 === 200;
        $iguais += $ok ? 1 : 0;
        if (! $ok) {
            echo "DIFERENTE $email $rota (".strlen($antes).' x '.strlen($depois)." bytes, status $s1/$s2)\n";
        }
    }
}
echo "respostas iguais byte a byte: $iguais de $total\n";

$g = App\Models\Colaborador::where('email', 'gestor@exemplo.test')->first();
$tA = $tB = [];
for ($i = 0; $i < (int) $n; $i++) {   // alternado
    ListaRapida::$desligada = true;
    [$ms, $corpo] = $get($g, '/api/notas?ano=2026');
    $tA[] = $ms;
    ListaRapida::$desligada = false;
    [$ms] = $get($g, '/api/notas?ano=2026');
    $tB[] = $ms;
}
printf("%s · /notas?ano=2026 (%d notas, %.1f MB) · Eloquent %d ms (%d–%d) · ListaRapida %d ms (%d–%d)\n", basename($banco),
    count(json_decode($corpo, true)), strlen($corpo) / 1048576, $med($tA), min($tA), max($tA), $med($tB), min($tB), max($tB));
exit($iguais === $total ? 0 : 1);
