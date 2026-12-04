<?php
// Prova de resultado igual: achar() nota a nota (como hoje) x acharVarias() (protótipo), em TODOS os meses do banco.
// Uso: php equivalencia.php <pasta api> <banco.sqlite>
[$_, $api, $banco] = $argv;
putenv('DB_DATABASE='.$banco);
$_ENV['DB_DATABASE'] = $_SERVER['DB_DATABASE'] = $banco;
require $api.'/vendor/autoload.php';
$app = require $api.'/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use App\Models\Nota;
use App\Services\DuplicataNota;

$dup = $app->make(DuplicataNota::class);
$meses = Nota::where('deleted', false)->selectRaw('ano, mes, count(*) c')->groupBy('ano', 'mes')->orderBy('ano')->orderBy('mes')->get();
$total = $iguais = $achadas = 0;
$difs = [];
$tA = $tB = 0;
foreach ($meses as $m) {
    $notas = Nota::where('deleted', false)->where('ano', $m->ano)->where('mes', $m->mes)->get();
    $t = hrtime(true);
    $lote = $dup->acharVarias($notas);
    $tB += hrtime(true) - $t;
    foreach ($notas as $n) {
        $t = hrtime(true);
        $um = $dup->achar(DuplicataNota::dadosDe($n), $n->id);
        $tA += hrtime(true) - $t;
        $outro = $lote[$n->id] ?? null;
        $a = $um ? $um[0]->id.'|'.$um[1] : '-';
        $b = $outro ? $outro[0]->id.'|'.$outro[1] : '-';
        $total++;
        if ($um) {
            $achadas++;
        }
        if ($a === $b) {
            $iguais++;
        } elseif (count($difs) < 5) {
            $difs[] = "{$n->id}: achar=$a  lote=$b";
        }
    }
}
printf("%s: %d notas em %d meses, %d com duplicata; iguais %d/%d; achar() %.0f ms, acharVarias() %.0f ms\n",
    basename($banco), $total, count($meses), $achadas, $iguais, $total, $tA / 1e6, $tB / 1e6);
foreach ($difs as $d) {
    echo "  DIFERENTE $d\n";
}
exit($iguais === $total ? 0 : 1);
