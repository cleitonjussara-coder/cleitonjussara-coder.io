<?php
// Mede endpoints N vezes (depois de 2 de aquecimento) num banco DESCARTÁVEL, como a gestora fictícia.
// Uso: php medir.php <pasta api> <banco.sqlite> <N> <rotulo> > resultado.json
[$_, $api, $banco, $n, $rotulo] = $argv;
putenv('DB_DATABASE='.$banco);
$_ENV['DB_DATABASE'] = $_SERVER['DB_DATABASE'] = $banco;
require $api.'/vendor/autoload.php';
$app = require $api.'/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\DB;

$campos2 = 'user_id,tipo,subtipo,valor,data,mes,ano,deleted,pagamento,nota_extra';
$A = (int) (getenv('ANO') ?: 2026);   // ano aberto na tela
$nova = getenv('EQUIPE') === 'nova';  // histórico sem o ano aberto (protótipo de 04/12/2026)
$campos1 = 'user_id,tipo,subtipo,valor,data,mes,ano,foto_path,deleted,pagamento,created_by,razao_social,nota_extra'; // o que a Equipe pede do ano
$grupos = [
    'fechamento' => ["/api/fechamento/resumo?ano=$A&mes=11"],
    'equipe' => [
        '/api/colaboradores?todos=1', "/api/notas?ano=$A&fields=$campos1", "/api/repasses?ano=$A",
        $nova ? "/api/notas?deleted=0&sem_ano=$A&fields=$campos2" : "/api/notas?deleted=0&fields=$campos2",
        $nova ? "/api/repasses?deleted=0&sem_ano=$A" : '/api/repasses?deleted=0',
        "/api/folha?ano=$A", "/api/arquivos/soma-total?ano=$A&extras=0", '/api/faturamento/fora',
    ],
    'login_gestao' => [
        '/api/me', '/api/notas?ano=2026', '/api/repasses?deleted=0', '/api/colaboradores?todos=1',
        '/api/fechamento/aguardando', '/api/justificativas/sino', '/api/avisos-correcao/sino', '/api/admin/dominio',
        "/api/notas?deleted=0&fields=$campos2", '/api/notas/apagadas?since=2026-01-01T00:00:00Z',
    ],
];
if (getenv('GRUPOS')) {
    $grupos = array_intersect_key($grupos, array_flip(explode(',', getenv('GRUPOS'))));
}
$g = App\Models\Colaborador::where('email', 'gestor@exemplo.test')->first();
$chamar = function (string $rota) use ($kernel, $g, $app) {
    DB::flushQueryLog();
    DB::enableQueryLog();
    Laravel\Sanctum\Sanctum::actingAs($g, ['*']);
    $t = hrtime(true);
    $res = $kernel->handle(Illuminate\Http\Request::create($rota, 'GET', [], [], [], ['HTTP_ACCEPT' => 'application/json']));
    $ms = (hrtime(true) - $t) / 1e6;
    $q = count(DB::getQueryLog());
    DB::disableQueryLog();
    $app->forgetInstance('auth');

    return [$ms, $q, strlen($res->getContent()), $res->getStatusCode(), $res->getContent()];
};
$estat = function (array $v) {
    sort($v);
    $m = count($v);

    return ['mediana' => round($m % 2 ? $v[intdiv($m, 2)] : ($v[$m / 2 - 1] + $v[$m / 2]) / 2, 1), 'min' => round($v[0], 1), 'max' => round($v[$m - 1], 1)];
};
$saida = ['rotulo' => $rotulo, 'banco' => basename($banco), 'repeticoes' => (int) $n,
    'notas' => DB::table('notas')->where('deleted', 0)->count(), 'notas_nov' => DB::table('notas')->where('deleted', 0)->where('ano', 2026)->where('mes', 11)->count(),
    'pessoas' => DB::table('colaboradores')->where('role', 'colaborador')->count()];
foreach ($grupos as $nome => $rotas) {
    foreach ($rotas as $r) {
        $chamar($r);
        $chamar($r);   // aquecimento
    }
    $tempos = [];
    $porRota = [];
    for ($i = 0; $i < (int) $n; $i++) {
        $soma = 0;
        foreach ($rotas as $r) {
            [$ms, $q, $b, $st, $corpo] = $chamar($r);
            $soma += $ms;
            $porRota[$r]['ms'][] = $ms;
            $porRota[$r] += ['consultas' => $q, 'bytes' => $b, 'status' => $st];
            if ($nome === 'fechamento') {
                $porRota[$r]['md5'] = md5($corpo);
            }
        }
        $tempos[] = $soma;
    }
    $saida[$nome] = ['total_ms' => $estat($tempos), 'chamadas' => count($rotas),
        'consultas' => array_sum(array_column($porRota, 'consultas')), 'bytes' => array_sum(array_column($porRota, 'bytes')),
        'rotas' => array_map(fn ($x) => ['ms' => $estat($x['ms'])] + array_diff_key($x, ['ms' => 1]), $porRota)];
}
echo json_encode($saida, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), "\n";
