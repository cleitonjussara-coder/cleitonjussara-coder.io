<?php
// Início da gestão: as duas listas de hoje (todas as notas + todos os repasses) x GET /gestao/historico, N vezes cada,
// num banco DESCARTÁVEL, como a gestora fictícia. Grava as respostas para a prova de resultado igual:
//   node scripts/testar-gestao-historico.js <saida>-antigo.json <saida>-novo.json
// Uso: php medir-gestao.php <pasta api> <banco.sqlite> <N> <saida (sem extensão)>
[$_, $api, $banco, $n, $saida] = $argv;
putenv('DB_DATABASE='.$banco);
$_ENV['DB_DATABASE'] = $_SERVER['DB_DATABASE'] = $banco;
require $api.'/vendor/autoload.php';
$app = require $api.'/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$g = App\Models\Colaborador::where('email', 'gestor@exemplo.test')->first();
$get = function (string $rota) use ($kernel, $g, $app) {
    Laravel\Sanctum\Sanctum::actingAs($g, ['*']);
    $t = hrtime(true);
    $res = $kernel->handle(Illuminate\Http\Request::create($rota, 'GET', [], [], [], ['HTTP_ACCEPT' => 'application/json']));
    $ms = (hrtime(true) - $t) / 1e6;
    $app->forgetInstance('auth');

    return [$ms, $res->getContent(), $res->getStatusCode()];
};
$med = function (array $v) {
    sort($v);
    $m = count($v);

    return ['mediana' => round($m % 2 ? $v[intdiv($m, 2)] : ($v[$m / 2 - 1] + $v[$m / 2]) / 2, 1), 'min' => round($v[0], 1), 'max' => round($v[$m - 1], 1)];
};
$antigo = ['/api/notas?deleted=0&fields=user_id,tipo,valor,mes,ano,deleted,pagamento', '/api/repasses?deleted=0'];
foreach ([1, 2] as $_) {   // aquecimento
    foreach ($antigo as $r) {
        $get($r);
    }
    $get('/api/gestao/historico');
}
$tA = $tN = [];
for ($i = 0; $i < (int) $n; $i++) {   // alternado: antes, depois
    $soma = 0;
    $corpos = [];
    foreach ($antigo as $r) {
        [$ms, $c] = $get($r);
        $soma += $ms;
        $corpos[] = $c;
    }
    $tA[] = $soma;
    [$ms, $novo, $st] = $get('/api/gestao/historico');
    $tN[] = $ms;
}
file_put_contents("$saida-antigo.json", '{"notas":'.$corpos[0].',"repasses":'.$corpos[1].'}');
file_put_contents("$saida-novo.json", $novo);
$j = json_decode($novo, true);
echo json_encode([
    'banco' => basename($banco), 'status' => $st, 'repeticoes' => (int) $n,
    'antes' => ['chamadas' => 2, 'ms' => $med($tA), 'kb' => round((strlen($corpos[0]) + strlen($corpos[1])) / 1024), 'linhas_notas' => count(json_decode($corpos[0], true))],
    'depois' => ['chamadas' => 1, 'ms' => $med($tN), 'kb' => round(strlen($novo) / 1024), 'linhas_notas' => count($j['notas']),
        'pessoas_nota_a_nota' => count(array_unique(array_column(array_filter($j['notas'], fn ($x) => ! str_starts_with($x['id'], 'soma:')), 'user_id')))],
], JSON_UNESCAPED_UNICODE), "\n";
