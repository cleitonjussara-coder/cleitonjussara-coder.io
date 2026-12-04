<?php
// Prova de resultado igual na Equipe: histórico de hoje (todos os anos) x histórico sem o ano aberto + o ano que a
// tela já baixa — mesmos registros, e em cada um os mesmos valores nos campos que o saldo usa.
// Uso: php equivalencia-equipe.php <pasta api> <banco.sqlite> <ano aberto>
[$_, $api, $banco, $ano] = $argv;
putenv('DB_DATABASE='.$banco);
$_ENV['DB_DATABASE'] = $_SERVER['DB_DATABASE'] = $banco;
require $api.'/vendor/autoload.php';
$app = require $api.'/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

$g = App\Models\Colaborador::where('email', 'gestor@exemplo.test')->first();
$get = function (string $rota) use ($kernel, $g, $app) {
    Laravel\Sanctum\Sanctum::actingAs($g, ['*']);
    $res = $kernel->handle(Illuminate\Http\Request::create($rota, 'GET', [], [], [], ['HTTP_ACCEPT' => 'application/json']));
    $app->forgetInstance('auth');

    return [json_decode($res->getContent(), true), strlen($res->getContent())];
};
$fh = 'user_id,tipo,subtipo,valor,data,mes,ano,deleted,pagamento,nota_extra';
$fa = 'user_id,tipo,subtipo,valor,data,mes,ano,foto_path,deleted,pagamento,created_by,razao_social,nota_extra';
[$hN, $b1] = $get("/api/notas?deleted=0&fields=$fh");
[$hR, $b2] = $get('/api/repasses?deleted=0');
[$aN] = $get("/api/notas?ano=$ano&fields=$fa");
[$aR] = $get("/api/repasses?ano=$ano");
[$sN, $b3] = $get("/api/notas?deleted=0&sem_ano=$ano&fields=$fh");
[$sR, $b4] = $get("/api/repasses?deleted=0&sem_ano=$ano");
// o que o gestor.js novo monta
$vivo = fn ($x) => empty($x['deleted']);
$novoN = array_merge(array_filter($sN, fn ($n) => (int) $n['ano'] !== (int) $ano), array_filter($aN, $vivo));
$novoR = array_merge(array_filter($sR, fn ($r) => (int) $r['ano'] !== (int) $ano), array_filter($aR, $vivo));
$compara = function (array $velho, array $novo, array $campos) {
    $porId = [];
    foreach ($novo as $x) {
        $porId[$x['id']] = $x;
    }
    $dif = 0;
    foreach ($velho as $x) {
        $y = $porId[$x['id']] ?? null;
        if (! $y) {
            $dif++;

            continue;
        }
        foreach ($campos as $c) {
            if (json_encode($x[$c] ?? null) !== json_encode($y[$c] ?? null)) {
                $dif++;
                break;
            }
        }
    }

    return [count($velho), count($novo), $dif];
};
$cN = $compara($hN, $novoN, explode(',', $fh));
$cR = $compara($hR, $novoR, array_keys($hR[0] ?? []));
printf("%s ano %d: notas hoje %d / novo %d / diferentes %d · repasses hoje %d / novo %d / diferentes %d · histórico baixado %d KB → %d KB\n",
    basename($banco), $ano, $cN[0], $cN[1], $cN[2], $cR[0], $cR[1], $cR[2], ($b1 + $b2) / 1024, ($b3 + $b4) / 1024);
exit($cN[0] === $cN[1] && $cN[2] === 0 && $cR[0] === $cR[1] && $cR[2] === 0 ? 0 : 1);
