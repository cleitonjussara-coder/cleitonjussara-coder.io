<?php
// Gera um banco DESCARTÁVEL com volume simulado a partir do banco fictício (contas @exemplo.test).
// Uso: php gerar.php <pasta api> <base.sqlite> <saida.sqlite> <pessoas> <notas_por_mes> <meses>
// Semente fixa: o mesmo comando gera sempre o mesmo banco. ~2% das notas repetem outra (duplicata de propósito).
[$_, $api, $base, $saida, $pessoas, $porMes, $meses] = $argv;
[$pessoas, $porMes, $meses] = [(int) $pessoas, (int) $porMes, (int) $meses];
copy($base, $saida);
$pdo = new PDO('sqlite:'.$saida);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
mt_srand(42);
$uuid = fn () => sprintf('%04x%04x-%04x-4%03x-%04x-%04x%04x%04x', mt_rand(0, 0xffff), mt_rand(0, 0xffff), mt_rand(0, 0xffff),
    mt_rand(0, 0xfff), mt_rand(0x8000, 0xbfff), mt_rand(0, 0xffff), mt_rand(0, 0xffff), mt_rand(0, 0xffff));

$pdo->beginTransaction();
// pessoas: as colaboradoras fictícias + clones até o total pedido
$colabs = $pdo->query("select * from colaboradores where role='colaborador'")->fetchAll(PDO::FETCH_ASSOC);
$ids = array_column($colabs, 'id');
for ($i = count($ids); $i < $pessoas; $i++) {
    $c = $colabs[$i % count($colabs)];
    $c['id'] = $uuid();
    $c['email'] = "sim{$i}@exemplo.test";
    $c['nome'] = "Pessoa Simulada {$i}";
    foreach (['google_id', 'cpf', 'remember_token'] as $k) {
        if (array_key_exists($k, $c)) {
            $c[$k] = null;
        }
    }
    $cols = array_keys($c);
    $pdo->prepare('insert into colaboradores ('.implode(',', $cols).') values ('.rtrim(str_repeat('?,', count($cols)), ',').')')->execute(array_values($c));
    $ids[] = $c['id'];
}
$ids = array_slice($ids, 0, $pessoas);

$modelos = $pdo->query('select * from notas where deleted=0')->fetchAll(PDO::FETCH_ASSOC);
$repModelos = $pdo->query("select * from repasses where deleted=0 and (kind is null or kind='received')")->fetchAll(PDO::FETCH_ASSOC);
$pdo->exec('delete from notas');      // só o volume simulado (o banco fictício tem out–dez)
$pdo->exec('delete from repasses');
$colsN = array_keys($modelos[0]);
$insN = $pdo->prepare('insert into notas ('.implode(',', $colsN).') values ('.rtrim(str_repeat('?,', count($colsN)), ',').')');
$colsR = array_keys($repModelos[0]);
$insR = $pdo->prepare('insert into repasses ('.implode(',', $colsR).') values ('.rtrim(str_repeat('?,', count($colsR)), ',').')');

$total = 0;
$dups = 0;
$feitas = [];
$t0 = strtotime('2026-01-01 08:00:00');
for ($m = 1; $m <= $meses; $m++) {
    $ano = 2026 + intdiv($m - 1, 12);
    $mes = (($m - 1) % 12) + 1;
    $diasMes = cal_days_in_month(CAL_GREGORIAN, $mes, $ano);
    for ($k = 0; $k < $porMes; $k++) {
        $n = $modelos[mt_rand(0, count($modelos) - 1)];
        $dia = mt_rand(1, $diasMes);
        $n['id'] = $uuid();
        $n['user_id'] = $ids[mt_rand(0, count($ids) - 1)];
        $n['data'] = sprintf('%04d-%02d-%02d', $ano, $mes, $dia);
        $n['mes'] = $mes;
        $n['ano'] = $ano;
        /* notas de 3 casas: 10% de todas (padrão, pior caso) ou só das N primeiras pessoas (TRES_CASAS_PESSOAS=N, realista) */
        $tres = getenv('TRES_CASAS_PESSOAS') === false ? true : array_search($n['user_id'], $ids, true) < (int) getenv('TRES_CASAS_PESSOAS');
        $n['valor'] = mt_rand(500, 80000) / 100 + ($tres && mt_rand(0, 9) === 0 ? 0.001 * mt_rand(1, 9) : 0);
        $n['numero'] = (string) mt_rand(1000, 999999);
        $n['chave_nfce'] = $n['chave_nfce'] ? str_pad((string) mt_rand(0, PHP_INT_MAX), 44, (string) mt_rand(1, 9), STR_PAD_LEFT) : null;
        $n['qr_url'] = $n['chave_nfce'] ? 'https://sefaz.exemplo.test/qr?p='.$n['chave_nfce'] : null;
        if ($k > 0 && mt_rand(1, 100) <= 2) {   // duplicata de propósito: repete uma nota do mesmo mês
            $o = $feitas[mt_rand(max(0, count($feitas) - $k), count($feitas) - 1)];
            foreach (['cnpj', 'razao_social', 'numero', 'serie', 'data', 'valor', 'chave_nfce', 'qr_url', 'tipo'] as $c) {
                $n[$c] = $o[$c];
            }
            $dups++;
        }
        $criado = date('Y-m-d H:i:s', strtotime($n['data'].' 12:00:00') + mt_rand(0, 86400 * 3));
        $n['created_at'] = $criado;
        $n['updated_at'] = $criado;
        $n['deleted'] = 0;
        $insN->execute(array_map(fn ($c) => $n[$c], $colsN));
        $feitas[] = $n;
        $total++;
    }
    foreach ($ids as $uid) {   // dois repasses recebidos por pessoa e mês
        for ($j = 0; $j < 2; $j++) {
            $r = $repModelos[mt_rand(0, count($repModelos) - 1)];
            $r['id'] = $uuid();
            $r['user_id'] = $uid;
            $r['mes'] = $mes;
            $r['ano'] = $ano;
            $r['data'] = sprintf('%04d-%02d-%02d', $ano, $mes, $j ? 5 : 20);
            $r['valor'] = mt_rand(20000, 150000) / 100;
            $r['created_at'] = $r['updated_at'] = $r['data'].' 10:00:00';
            $insR->execute(array_map(fn ($c) => $r[$c], $colsR));
        }
    }
}
$pdo->commit();
printf("%s: %d pessoas, %d notas (%d duplicatas de propósito), %d repasses, %.1f MB\n", basename($saida), count($ids), $total, $dups,
    $pdo->query('select count(*) from repasses')->fetchColumn(), filesize($saida) / 1048576);
