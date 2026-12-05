<?php
// Primeiro sync de aparelho novo da gestão (R2, 05/12/2026): o que o app pede ANTES de mostrar os números.
// Antes: ano inteiro + repasses + notas próprias. Depois: mês aberto + mês anterior + repasses + notas próprias
// (o ano inteiro vai para o segundo plano). N vezes alternado, com gzip, como a gestora, num banco DESCARTÁVEL.
// Confere que o que o aparelho tem no fim (primeira leva + segundo plano) é o MESMO conjunto de notas de antes.
// O tempo em 3G é CALCULADO (bytes ÷ 200 KB/s + 300 ms por pedido), não medido.
// Uso: php medir-primeiro-sync.php <pasta api> <banco.sqlite> <N> <ano> <mes>
[$_, $api, $banco, $n, $ano, $mes] = $argv;
[$ano, $mes] = [(int) $ano, (int) $mes];
putenv('DB_DATABASE='.$banco);
$_ENV['DB_DATABASE'] = $_SERVER['DB_DATABASE'] = $banco;
require $api.'/vendor/autoload.php';
$app = require $api.'/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$g = App\Models\Colaborador::where('email', 'gestor@exemplo.test')->first();
$get = function (string $rota) use ($kernel, $g, $app) {
    Laravel\Sanctum\Sanctum::actingAs($g, ['*']);
    $h = ['HTTP_ACCEPT' => 'application/json', 'HTTP_ACCEPT_ENCODING' => 'gzip'];
    $t = hrtime(true);
    $res = $kernel->handle(Illuminate\Http\Request::create($rota, 'GET', [], [], [], $h));
    $ms = (hrtime(true) - $t) / 1e6;
    $app->forgetInstance('auth');
    $corpo = $res->getContent();
    $json = $res->headers->get('Content-Encoding') === 'gzip' ? gzdecode($corpo) : $corpo;

    return [$ms, strlen($corpo), json_decode($json, true)];
};
$med = function (array $v) {
    sort($v);
    $m = count($v);

    return $m % 2 ? $v[intdiv($m, 2)] : ($v[$m / 2 - 1] + $v[$m / 2]) / 2;
};
[$aAnt, $mAnt] = $mes === 1 ? [$ano - 1, 12] : [$ano, $mes - 1];
$uid = $g->id;
$planos = [
    /* antes: em janeiro o ano anterior (com repasse) também vinha inteiro no primeiro sync */
    'antes' => array_merge(["/api/notas?ano=$ano"], $mes === 1 ? ['/api/notas?ano='.($ano - 1)] : [], ['/api/repasses', "/api/notas?user_id=$uid"]),
    'depois' => ["/api/notas?ano=$ano&mes=$mes", "/api/notas?ano=$aAnt&mes=$mAnt", '/api/repasses', "/api/notas?user_id=$uid"],
];
$res = [];
$ids = [];
for ($i = 0; $i < (int) $n + 2; $i++) {
    foreach ($planos as $nome => $rotas) {
        $ms = 0;
        $bytes = 0;
        $vistos = [];
        foreach ($rotas as $r) {
            [$t, $b, $dados] = $get($r);
            $ms += $t;
            $bytes += $b;
            if (str_starts_with($r, '/api/notas')) {
                foreach ($dados as $nota) {
                    $vistos[$nota['id']] = true;
                }
            }
        }
        if ($i >= 2) {
            $res[$nome]['ms'][] = $ms;
            $res[$nome]['kb'] = $bytes / 1024;
            $res[$nome]['pedidos'] = count($rotas);
            $res[$nome]['notas'] = count($vistos);
        }
        $ids[$nome] = $vistos;
    }
}
/* segundo plano do "depois": o ano inteiro (e o anterior, se tiver repasse) — o conjunto final tem de ser o mesmo */
$final = $ids['depois'];
foreach (array_unique([$ano, $aAnt]) as $a) {
    [, , $anoTodo] = $get("/api/notas?ano=$a");
    foreach ($anoTodo as $nota) {
        $final[$nota['id']] = true;
    }
}
$faltam = count(array_diff_key($ids['antes'], $final));
foreach ($res as $nome => $r) {
    printf("%-7s %d pedidos · %5d notas · %7.1f KB gzip · servidor mediana %5.0f ms (mín %4.0f, máx %4.0f) · 3G calc. %4.1f s\n",
        $nome, $r['pedidos'], $r['notas'], $r['kb'], $med($r['ms']), min($r['ms']), max($r['ms']),
        $r['kb'] / 200 + 0.3 * $r['pedidos']);
}
printf("%s: depois do segundo plano faltam %d notas do conjunto de antes\n", basename($banco), $faltam);
exit($faltam === 0 ? 0 : 1);
