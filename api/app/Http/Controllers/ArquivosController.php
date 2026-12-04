<?php

namespace App\Http\Controllers;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Services\FotoStorage;
use App\Services\NotasAguardando;
use App\Services\PastaModelo;
use App\Services\PontoCalculo;
use App\Services\RelatorioCv;
use App\Services\FaturamentoAjustes;
use App\Services\RelatorioFaturamentoXlsx;
use App\Services\RelatorioRdmRda;
use App\Services\SaldoAnterior;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use ZipArchive;

/**
 * Tela "Arquivos" (19/09/2026): o que o gestor ia buscar no Drive, agora
 * direto do servidor, montado a partir do banco (nada de varrer disco).
 *   GET /arquivos/resumo?ano            → por colaborador e mês: qtd e total
 *   GET /arquivos/notas?user_id&ano&mes → notas do mês com miniatura assinada
 *   GET /arquivos/zip?user_id&ano[&mes] → ZIP na árvore da pasta modelo
 *   GET /arquivos/soma-total?ano&extras → faturamento + extras + folha + equipe por mês, trimestre e ano (build 687)
 * Colaborador vê só o próprio; gestor/admin vê qualquer um.
 */
class ArquivosController extends Controller
{
    public function __construct(private FotoStorage $fotos, private FotoController $urls) {}

    public function resumo(Request $r): JsonResponse
    {
        $u = $r->user();
        $pedido = $r->validate(['ano' => ['nullable', 'integer', 'min:2020', 'max:2100'], 'extras' => ['nullable', 'boolean']]);
        $ano = (int) ($pedido['ano'] ?? now(PontoCalculo::TZ)->year);
        $comExtras = (bool) ($pedido['extras'] ?? false);   // chave "incluir notas extras" (build 687), só para o Faturamento

        $linhas = Nota::query()->visiveisPara($u)
            ->where('deleted', false)->where('ano', $ano)
            ->selectRaw("user_id, mes, count(*) as qtd, sum(valor) as total, sum(case when foto_path is not null and foto_path != '' then 1 else 0 end) as com_anexo")
            ->groupBy('user_id', 'mes')->get();

        $colabs = Colaborador::query()->orderBy('nome')->get();
        $saldos = $u->veTudo() ? $this->saldosEquipe($ano, $colabs) : [];
        $out = [];
        foreach ($colabs as $c) {
            if (! $u->veTudo() && $c->id !== $u->id) {
                continue;
            }
            $meses = [];
            $qtd = 0;
            $total = 0.0;
            $comAnexo = 0;
            foreach ($linhas->where('user_id', $c->id) as $l) {
                $meses[] = ['mes' => (int) $l->mes, 'qtd' => (int) $l->qtd, 'total' => round((float) $l->total, 2), 'com_anexo' => (int) $l->com_anexo];
                $qtd += (int) $l->qtd;
                $total += (float) $l->total;
                $comAnexo += (int) $l->com_anexo;
            }
            usort($meses, fn ($a, $b) => $a['mes'] <=> $b['mes']);
            $out[] = [
                'user_id' => $c->id, 'nome' => $c->nome, 'email' => $c->email, 'role' => $c->role, 'ativo' => (bool) $c->ativo,
                'foto_path' => $c->foto_path, 'pasta' => PastaModelo::nomeColaborador($c),
                'qtd' => $qtd, 'total' => round($total, 2), 'com_anexo' => $comAnexo, 'meses' => $meses,
                'saldo' => $saldos[$c->id] ?? null,
            ];
        }

        /* Pasta "Faturamento": tudo que a empresa pagou direto (pagamento='empresa'), de qualquer dono ou sem dono.
           Só quem vê tudo; é uma visão a mais — a nota continua também na pasta do colaborador. */
        /* Build 686 (01/12/2026): os VALORES seguem as marcas do Resumo da Equipe, como a Planilha de Faturamento — a nota
           marcada "fora" sai do total (o arquivo dela continua na pasta: qtd e com_anexo contam todas), a folha do mês e as
           notas extras que somam entram. Mês só com folha/extras aparece com qtd 0. */
        /* Build 687 (03/12/2026): a nota extra é uma nota marcada; o arquivo dela conta em qtd/com_anexo (fica na subpasta
           "Notas extras") e o valor só entra no total com extras=1. extras: {qtd, total} do mês é sempre calculado — total é
           o que entraria com a chave ligada (sem as fora e sem a que aguarda conferência). */
        $fat = null;
        if ($u->veTudo()) {
            $base = fn () => Nota::query()->where('pagamento', 'empresa')->where('deleted', false)->where('ano', $ano);
            $porMes = [];
            $vazio = fn (int $m) => ['mes' => $m, 'qtd' => 0, 'total' => 0.0, 'com_anexo' => 0, 'folha' => 0.0, 'extras' => ['qtd' => 0, 'total' => 0.0, 'com_anexo' => 0]];
            foreach ($base()->selectRaw("mes, count(*) as qtd, sum(case when foto_path is not null and foto_path != '' then 1 else 0 end) as com_anexo")
                ->groupBy('mes')->get() as $l) {
                $porMes[(int) $l->mes] = ['qtd' => (int) $l->qtd, 'com_anexo' => (int) $l->com_anexo] + $vazio((int) $l->mes);
            }
            /* o valor é o da Planilha de Faturamento: sem as fora e sem a nota que aguarda conferência (noRelatorio) */
            foreach (FaturamentoAjustes::semFora(FaturamentoAjustes::comExtras($base()->noRelatorio(), $comExtras))->selectRaw('mes, sum(valor) as total')->groupBy('mes')->get() as $l) {
                $porMes[(int) $l->mes] ??= $vazio((int) $l->mes);
                $porMes[(int) $l->mes]['total'] += (float) $l->total;
            }
            /* com_anexo das extras (build 687): a pasta Faturamento conta "sem anexo" sem as notas extras */
            foreach (FaturamentoAjustes::soExtras($base())->selectRaw("mes, count(*) as qtd, sum(case when foto_path is not null and foto_path != '' then 1 else 0 end) as com_anexo")->groupBy('mes')->get() as $l) {
                $porMes[(int) $l->mes] ??= $vazio((int) $l->mes);
                $porMes[(int) $l->mes]['extras']['qtd'] = (int) $l->qtd;
                $porMes[(int) $l->mes]['extras']['com_anexo'] = (int) $l->com_anexo;
            }
            foreach (FaturamentoAjustes::semFora(FaturamentoAjustes::soExtras($base()->noRelatorio()))->selectRaw('mes, sum(valor) as total')->groupBy('mes')->get() as $l) {
                $porMes[(int) $l->mes] ??= $vazio((int) $l->mes);
                $porMes[(int) $l->mes]['extras']['total'] += (float) $l->total;
            }
            foreach (FaturamentoAjustes::folha($ano) as $m => $v) {
                $porMes[$m] ??= $vazio($m);
                $porMes[$m]['folha'] += $v;
                $porMes[$m]['total'] += $v;
            }
            ksort($porMes);
            /* build 694: como na Soma total, sem arredondar para 2 casas antes de somar (nota de 3 casas entra como está) */
            $exato = fn (float $v): float => round($v, 6);
            $meses = array_values(array_map(fn ($x) => ['total' => $exato($x['total']), 'folha' => $exato($x['folha']), 'extras' => ['qtd' => $x['extras']['qtd'], 'total' => $exato($x['extras']['total']), 'com_anexo' => $x['extras']['com_anexo']]] + $x, $porMes));
            $fora = FaturamentoAjustes::soFora($base())->selectRaw('count(*) as qtd, sum(valor) as total')->first();
            $fat = [
                'qtd' => array_sum(array_column($meses, 'qtd')), 'total' => $exato(array_sum(array_column($meses, 'total'))),
                'com_anexo' => array_sum(array_column($meses, 'com_anexo')), 'meses' => $meses,
                'folha' => $exato(array_sum(array_column($meses, 'folha'))),
                'extras' => [
                    'qtd' => array_sum(array_map(fn ($x) => $x['extras']['qtd'], $meses)),
                    'total' => $exato(array_sum(array_map(fn ($x) => $x['extras']['total'], $meses))),
                    'com_anexo' => array_sum(array_map(fn ($x) => $x['extras']['com_anexo'], $meses)),
                ],
                'com_extras' => $comExtras,
                'fora_qtd' => (int) ($fora->qtd ?? 0), 'fora_total' => $exato((float) ($fora->total ?? 0)),
            ];
        }

        return response()->json(['ano' => $ano, 'colaboradores' => $out, 'faturamento' => $fat]);
    }

    /**
     * Quanto a empresa deve a cada colaborador, acumulado até dezembro de $ano (28/10/2026, cartão da lista de
     * Arquivos). Mesma conta do app (_devedorDe, _gastoBolsoPorTipo, _cartaoPorTipo) e do PDF da equipe:
     *   RDM/RDA → gasto (sem Faturamento) − recebido confirmado, por tipo; a recarga do cartão fica fora;
     *   C.V.    → notas do bolso (pagamento=carteira) − repasse recebido; RDM/RDA mostram só a composição do bolso;
     *   cartão  → saldo do ano anterior + recargas − gasto no cartão do ano (negativo = empresa deve). Até 04/11/2026
     *             valia só o ano; agora acumula (SaldoAnterior).
     *
     * Campos *_anterior (04/11/2026): o que veio dos anos antes de $ano, já dentro do número sem o sufixo.
     *   cartao_anterior  sinal de cartao_saldo: recebido − gasto, negativo = empresa deve;
     *   rdm_anterior, rda_anterior, deve_anterior  sinal de deve: gasto − recebido, positivo = empresa deve. No C.V. são o
     *   saldo do reembolso (bolso − repasse), não a composição bruta que rdm/rda mostram.
     *
     * @return array<string, array<string, mixed>>
     */
    private function saldosEquipe(int $ano, $colabs): array
    {
        $svc = app(SaldoAnterior::class);
        $anteriores = $svc->deTodos($ano);
        $acumulados = $svc->deTodos($ano + 1);   // tudo até dezembro de $ano
        $contra = fn (float $v) => round(0.0 - $v, 2);   // vira o sinal sem criar -0.0

        $out = [];
        foreach ($colabs as $c) {
            $p = $anteriores[$c->id] ?? SaldoAnterior::zerado();
            $x = $acumulados[$c->id] ?? SaldoAnterior::zerado();
            if ($c->usaCartao()) {
                $out[$c->id] = [
                    'cv' => true,
                    'deve' => $contra($x['reembolso']['RDM'] + $x['reembolso']['RDA']),
                    'deve_anterior' => $contra($p['reembolso']['RDM'] + $p['reembolso']['RDA']),
                    'rdm' => $x['bolso']['RDM'], 'rda' => $x['bolso']['RDA'],
                    'rdm_anterior' => $contra($p['reembolso']['RDM']), 'rda_anterior' => $contra($p['reembolso']['RDA']),
                    'cartao_gasto' => round($x['cartao_gasto'] - $p['cartao_gasto'], 2),
                    'cartao_saldo' => $x['cartao'], 'cartao_anterior' => $p['cartao'],
                    'carteira' => round($x['bolso']['RDM'] + $x['bolso']['RDA'], 2),
                ];
            } else {
                $rdm = $contra($x['saldo']['RDM']);
                $rda = $contra($x['saldo']['RDA']);
                $rdmAntes = $contra($p['saldo']['RDM']);
                $rdaAntes = $contra($p['saldo']['RDA']);
                $out[$c->id] = [
                    'cv' => false,
                    /* RDM e RDA são independentes (como no PDF da equipe): crédito de um não paga a dívida do outro */
                    'deve' => round(max(0, $rdm) + max(0, $rda), 2),
                    'deve_anterior' => round(max(0, $rdmAntes) + max(0, $rdaAntes), 2),
                    'rdm' => $rdm, 'rda' => $rda, 'rdm_anterior' => $rdmAntes, 'rda_anterior' => $rdaAntes,
                    'cartao_gasto' => null, 'cartao_saldo' => null, 'cartao_anterior' => null,
                    'carteira' => round($x['gasto']['RDM'] + $x['gasto']['RDA'], 2),
                ];
            }
        }

        return $out;
    }

    /** Notas de Faturamento do período (todas as pessoas), mais antigas primeiro. */
    private function notasFaturamento(int $ano, ?int $mes)
    {
        return $this->consultaFaturamento($ano, $mes)->orderBy('data')->orderBy('created_at')->get();
    }

    private function consultaFaturamento(int $ano, ?int $mes)
    {
        return Nota::query()->where('pagamento', 'empresa')->where('deleted', false)->where('ano', $ano)->when($mes, fn ($q) => $q->where('mes', $mes));
    }

    public function notas(Request $r): JsonResponse
    {
        $u = $r->user();
        $d = $r->validate([
            'user_id' => ['nullable', 'string', 'size:36'],
            'ano' => ['nullable', 'integer', 'min:2020', 'max:2100'],
            'mes' => ['nullable', 'integer', 'min:1', 'max:12'],
            'faturamento' => ['nullable', 'boolean'],
            'extras' => ['nullable', 'boolean'],   // aceito por simetria (build 687): a lista mostra as extras de qualquer jeito
        ]);
        $ano = (int) ($d['ano'] ?? now(PontoCalculo::TZ)->year);

        $fat = (bool) ($d['faturamento'] ?? false);
        if ($fat) {
            abort_unless($u->veTudo(), 403, 'Só gestor, admin ou contabilidade abrem o Faturamento');
            $alvo = $u;
            $notas = $this->notasFaturamento($ano, ! empty($d['mes']) ? (int) $d['mes'] : null);
        } else {
            $alvo = $this->alvo($u, $d['user_id'] ?? null);
            $q = Nota::query()->where('user_id', $alvo->id)->where('deleted', false)->where('ano', $ano);
            if (! empty($d['mes'])) {
                $q->where('mes', (int) $d['mes']);
            }
            $notas = $q->orderBy('data')->orderBy('created_at')->get();
        }

        /* build 686: na pasta Faturamento cada nota diz se está marcada "fora do faturamento" — o arquivo continua na
           lista, mas a tela não soma o valor dela. Build 687: e se é nota extra (fica na subpasta "Notas extras", listada
           e baixável mesmo com a chave desligada) */
        $foraIds = $fat ? FaturamentoAjustes::foraEntre($notas->pluck('id')->all()) : [];
        $out = [];
        foreach ($notas as $n) {
            $temArq = $this->fotos->existe($n->foto_path);
            $ext = $temArq ? strtolower(pathinfo($n->foto_path, PATHINFO_EXTENSION)) : null;
            $out[] = [
                'id' => $n->id, 'user_id' => $n->user_id, 'pagamento' => $n->pagamento,
                'data' => $n->data?->format('Y-m-d'), 'mes' => $n->mes, 'ano' => $n->ano,
                'tipo' => $n->tipo, 'subtipo' => $n->subtipo, 'grupo' => PastaModelo::grupoCurto($n),
                'razao_social' => $n->razao_social, 'cnpj' => $n->cnpj, 'valor' => (float) $n->valor,
                'documento' => $n->documento, 'numero' => $n->numero, 'observacao' => $n->observacao,
                'foto_path' => $temArq ? $n->foto_path : null, 'ext' => $ext,
                'mini_url' => $temArq && in_array($ext, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true) ? $this->urls->urlMini($n->foto_path) : null,
                'arquivo' => $temArq ? PastaModelo::nomeArquivo($n, $ext) : null,
                'pasta' => $fat ? PastaModelo::pastaFaturamento($n) : PastaModelo::pastaDaNota($alvo, $n),
            ] + ($fat ? ['fora' => isset($foraIds[$n->id]), 'extra' => (bool) $n->nota_extra] : []);
        }

        if ($fat) {
            return response()->json(['faturamento' => true, 'nome' => 'Faturamento', 'ano' => $ano, 'mes' => $d['mes'] ?? null, 'notas' => $out]);
        }

        return response()->json(['user_id' => $alvo->id, 'nome' => $alvo->nome, 'ano' => $ano, 'mes' => $d['mes'] ?? null, 'notas' => $out]);
    }

    /**
     * ZIP do mês (ou do ano) na árvore da pasta modelo, com a Planilha CV do
     * ano dentro. ZipArchive grava em arquivo temporário: não segura tudo na
     * memória, então o tamanho do mês não importa. Baixa e apaga.
     */
    public function zip(Request $r): BinaryFileResponse
    {
        $u = $r->user();
        $d = $r->validate([
            'user_id' => ['nullable', 'string', 'size:36'],
            'ano' => ['nullable', 'integer', 'min:2020', 'max:2100'],
            'mes' => ['nullable', 'integer', 'min:1', 'max:12'],
            'planilha' => ['nullable', 'boolean'],
            'faturamento' => ['nullable', 'boolean'],
            'extras' => ['nullable', 'boolean'],   // Faturamento: chave "incluir notas extras" (build 687)
        ]);
        $fat = (bool) ($d['faturamento'] ?? false);
        $comExtras = (bool) ($d['extras'] ?? false);
        abort_if($fat && ! $u->veTudo(), 403, 'Só gestor, admin ou contabilidade baixam o Faturamento');
        $alvo = $fat ? $u : $this->alvo($u, $d['user_id'] ?? null);
        $ano = (int) ($d['ano'] ?? now(PontoCalculo::TZ)->year);
        $mes = isset($d['mes']) ? (int) $d['mes'] : null;
        $comPlanilha = (bool) ($d['planilha'] ?? true);

        @ini_set('memory_limit', '512M');
        @set_time_limit(170);

        /* 06/11/2026: o ZIP é entregável. Nota que aguarda conferência sai com o anexo e tudo, e um .txt conta quais são; se só
           houver ela no período, o ZIP sai com o aviso, para o 404 não dizer que não há nota nenhuma. */
        /* build 687: no Faturamento, a nota extra vai na subpasta "Notas extras" (a marcada "fora" vai também, como a nota
           fora comum: o arquivo existe; a planilha é que não a soma). Build 693: os arquivos das extras vão SEMPRE — a chave
           "incluir notas extras" só muda totais, planilha e PDF; antes, com ela desligada, os arquivos ficavam de fora e o mês
           só com extras dava 404. */
        $base = $fat ? $this->consultaFaturamento($ano, $mes) : Nota::query()->where('user_id', $alvo->id)->where('deleted', false)->where('ano', $ano)->when($mes, fn ($q) => $q->where('mes', $mes));
        $notas = (clone $base)->noRelatorio()->orderBy('data')->orderBy('created_at')->get();
        $aguardando = (clone $base)->aguardandoConferencia()->orderBy('data')->get();
        abort_if($notas->isEmpty() && $aguardando->isEmpty(), 404, 'Nenhuma nota nesse período');

        $tmp = $this->temporario('arq_', 'zip');
        $zip = new ZipArchive;
        abort_unless($zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE) === true, 500, 'Não consegui criar o ZIP');

        $raiz = rtrim($this->fotos->disk()->path(''), '/\\');
        $usados = [];
        $semAnexo = [];
        foreach ($notas as $n) {
            if (! $this->fotos->existe($n->foto_path)) {
                $semAnexo[] = $n;

                continue;
            }
            $ext = strtolower(pathinfo($n->foto_path, PATHINFO_EXTENSION));
            $destino = $this->nomeLivre(($fat ? PastaModelo::pastaFaturamento($n) : PastaModelo::pastaDaNota($alvo, $n)).'/'.PastaModelo::nomeArquivo($n, $ext), $usados);
            $zip->addFile($raiz.'/'.$n->foto_path, $destino);
            $zip->setCompressionName($destino, ZipArchive::CM_STORE);   // jpg não comprime; STORE é instantâneo
        }

        $pastaColab = ($fat ? 'Faturamento' : PastaModelo::nomeColaborador($alvo)).'/'.$ano;
        if ($semAnexo) {
            $txt = 'Notas sem anexo no servidor ('.count($semAnexo)."):\n";
            foreach ($semAnexo as $n) {
                $txt .= sprintf("%s  %-40s  R$ %s  [%s]\n", $n->data?->format('Y-m-d') ?: 'sem-data', mb_substr((string) $n->razao_social, 0, 40), number_format((float) $n->valor, 2, ',', '.'), PastaModelo::grupoCurto($n));
            }
            $zip->addFromString("{$pastaColab}/SEM ANEXO.txt", $txt);
        }
        if ($aguardando->isNotEmpty()) {
            $zip->addFromString("{$pastaColab}/AGUARDANDO CONFERENCIA.txt", NotasAguardando::texto($aguardando, 'neste ZIP'));
        }

        $xlsx = null;
        if ($comPlanilha) {
            try {
                /* 14/10/2026: cada um recebe a planilha do SEU regime. Antes era sempre a de CV: para quem é RDM/RDA as
                   abas CV ALELO e CV REEMBOLSO ficavam com as mesmas notas ("tudo junto") e a planilha dele ficava
                   igual à de quem é CV. */
                /* 22/10/2026: a pasta Faturamento leva a Planilha de Faturamento do ano (RelatorioFaturamentoXlsx). */
                $xlsx = $this->temporario('cv_', 'xlsx');
                if ($fat) {
                    $svc = app(RelatorioFaturamentoXlsx::class);
                    $rotulo = 'Faturamento';
                    $ss = $svc->gerar($ano, $u, null, $comExtras);
                } else {
                    $ehCv = $alvo->usaCartao();
                    $svc = $ehCv ? app(RelatorioCv::class) : app(RelatorioRdmRda::class);
                    $rotulo = $ehCv ? 'CV' : 'RDM_RDA';
                    $ss = $svc->gerar($alvo, $ano);
                }
                $svc->xlsx($ss, $xlsx);
                $ss->disconnectWorksheets();
                $zip->addFile($xlsx, "{$pastaColab}/Planilha_{$rotulo}_{$ano}.xlsx");
            } catch (\Throwable $e) {
                $zip->addFromString("{$pastaColab}/PLANILHA NAO GERADA.txt", 'A planilha não pôde ser gerada: '.$e->getMessage());
            }
        }

        $zip->close();   // só aqui os arquivos são lidos e gravados no .zip
        if ($xlsx && is_file($xlsx)) {
            @unlink($xlsx);
        }

        $nome = $fat ? 'Faturamento' : preg_replace('/[^A-Za-z0-9_-]+/', '_', PastaModelo::nomeColaborador($alvo));
        $periodo = $mes ? sprintf('%d-%02d', $ano, $mes) : (string) $ano;

        return response()->download($tmp, "Notas_{$nome}_{$periodo}.zip", ['Content-Type' => 'application/zip'])
            ->deleteFileAfterSend(true);
    }

    /**
     * "Soma total" (build 687, 03/12/2026): por mês, trimestre e ano, o faturamento (notas de empresa que não são extras),
     * as notas extras, a folha e a equipe (notas que não são de empresa), e o total. As extras entram no total só com
     * extras=1, mas o valor delas vem sempre. As regras são as da Planilha de Faturamento: nota marcada "fora" não soma, e
     * nota que aguarda conferência (noRelatorio) também não — vale igual para a equipe. Só quem vê tudo.
     *
     * Build 693: cada linha (mês, trimestre, ano) traz também `aguardando` — o valor que ficou fora do total SÓ por aguardar
     * conferência (o Resumo da Equipe conta essas notas, e os números diferiam sem explicação). Segue a chave das extras e
     * as marcas "fora" (a nota fora não soma de qualquer jeito, então não é "aguardando"). A regra do total não muda.
     */
    public function somaTotal(Request $r): JsonResponse
    {
        $u = $r->user();
        abort_unless($u->veTudo(), 403, 'Só gestor, admin ou contabilidade veem a soma total');
        $d = $r->validate([
            'ano' => ['nullable', 'integer', 'min:2020', 'max:2100'],
            'extras' => ['nullable', 'boolean'],
        ]);
        $ano = (int) ($d['ano'] ?? now(PontoCalculo::TZ)->year);
        $comExtras = (bool) ($d['extras'] ?? false);

        $base = fn () => FaturamentoAjustes::semFora(Nota::query()->where('deleted', false)->where('ano', $ano)->noRelatorio());
        $empresa = fn () => $base()->where('pagamento', 'empresa');
        $porMes = fn ($q) => $q->selectRaw('mes, sum(valor) as total')->groupBy('mes')->pluck('total', 'mes')->map(fn ($v) => (float) $v)->all();
        $partes = [
            'faturamento' => $porMes(FaturamentoAjustes::semExtras($empresa())),
            'extras' => $porMes(FaturamentoAjustes::soExtras($empresa())),
            'folha' => FaturamentoAjustes::folha($ano),
            'equipe' => $porMes($base()->where(fn ($q) => $q->where('pagamento', '!=', 'empresa')->orWhereNull('pagamento'))),
        ];
        $aguardaBase = fn () => FaturamentoAjustes::semFora(Nota::query()->where('deleted', false)->where('ano', $ano)->aguardandoConferencia());
        $aguardando = $porMes(FaturamentoAjustes::comExtras($aguardaBase(), $comExtras));
        $aguardaExtras = $porMes(FaturamentoAjustes::soExtras($aguardaBase()->where('pagamento', 'empresa')));
        $linha = function (array $meses) use ($partes, $comExtras, $aguardando, $aguardaExtras): array {
            /* build 694: sem arredondar para 2 casas. Nota com 3 casas (123,457) entra como está e o total sai da soma dos valores
               gravados (regra do Cleiton, 18/11/2026: somas idênticas); round(…, 6) só tira o ruído do ponto flutuante. Quem
               mostra em reais é a tela. */
            $exato = fn (float $v): float => round($v, 6);
            $x = [];
            foreach ($partes as $k => $valores) {
                $x[$k] = $exato(array_sum(array_map(fn ($m) => $valores[$m] ?? 0.0, $meses)));
            }
            $x['total'] = $exato($x['faturamento'] + ($comExtras ? $x['extras'] : 0.0) + $x['folha'] + $x['equipe']);
            $x['aguardando'] = $exato(array_sum(array_map(fn ($m) => $aguardando[$m] ?? 0.0, $meses)));   // fora do total
            /* a parte das extras que aguarda, sempre (como `extras`): a tela troca a chave sem buscar de novo */
            $x['aguardando_extras'] = $exato(array_sum(array_map(fn ($m) => $aguardaExtras[$m] ?? 0.0, $meses)));

            return $x;
        };

        $meses = [];
        for ($m = 1; $m <= 12; $m++) {
            $meses[] = ['mes' => $m] + $linha([$m]);
        }
        $trimestres = [];
        for ($t = 1; $t <= 4; $t++) {
            $trimestres[] = ['t' => $t] + $linha(range(3 * $t - 2, 3 * $t));
        }

        return response()->json(['meses' => $meses, 'trimestres' => $trimestres, 'ano' => $linha(range(1, 12)), 'com_extras' => $comExtras]);
    }

    /**
     * ZIP da EQUIPE inteira (03/10/2026, pedido da contabilidade): as notas de
     * todos os colaboradores de uma vez, cada um na sua pasta, na mesma árvore
     * do ZIP individual. Sem planilhas aqui — elas têm rota própria
     * (/relatorio/cv-equipe?modo=zip) e levam ~20 s por pessoa no modelo
     * RDM/RDA; juntar as duas coisas estouraria o tempo de uma requisição.
     * Só gestor, admin e contabilidade.
     */
    public function zipEquipe(Request $r): BinaryFileResponse
    {
        $u = $r->user();
        abort_unless($u->veTudo(), 403, 'Só gestor, admin ou contabilidade baixam as notas da equipe');
        $d = $r->validate([
            'ano' => ['nullable', 'integer', 'min:2020', 'max:2100'],
            'mes' => ['nullable', 'integer', 'min:1', 'max:12'],
        ]);
        $ano = (int) ($d['ano'] ?? now(PontoCalculo::TZ)->year);
        $mes = isset($d['mes']) ? (int) $d['mes'] : null;

        @ini_set('memory_limit', '512M');
        @set_time_limit(600);

        $q = Nota::query()->where('deleted', false)->where('ano', $ano)->whereNotNull('user_id');
        if ($mes) {
            $q->where('mes', $mes);
        }
        /* 06/11/2026: como no ZIP individual, nota que aguarda conferência fica fora e o LEIAME diz quais são */
        $aguardando = (clone $q)->aguardandoConferencia()->orderBy('data')->get();
        $porColab = $q->noRelatorio()->orderBy('data')->get()->groupBy('user_id');
        abort_if($porColab->isEmpty() && $aguardando->isEmpty(), 404, 'Nenhuma nota nesse período');

        $tmp = $this->temporario('arq_', 'zip');
        $zip = new ZipArchive;
        abort_unless($zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE) === true, 500, 'Não consegui criar o ZIP');

        $raiz = rtrim($this->fotos->disk()->path(''), '/\\');
        $usados = [];
        $resumo = '';
        foreach (Colaborador::query()->whereIn('id', $porColab->keys())->orderBy('nome')->get() as $c) {
            $semAnexo = [];
            $qtd = 0;
            $total = 0.0;
            foreach ($porColab[$c->id] as $n) {
                $qtd++;
                $total += (float) $n->valor;
                if (! $this->fotos->existe($n->foto_path)) {
                    $semAnexo[] = $n;

                    continue;
                }
                $ext = strtolower(pathinfo($n->foto_path, PATHINFO_EXTENSION));
                $destino = $this->nomeLivre(PastaModelo::pastaDaNota($c, $n).'/'.PastaModelo::nomeArquivo($n, $ext), $usados);
                $zip->addFile($raiz.'/'.$n->foto_path, $destino);
                $zip->setCompressionName($destino, ZipArchive::CM_STORE);
            }
            $pasta = PastaModelo::nomeColaborador($c).'/'.$ano;
            if ($semAnexo) {
                $txt = 'Notas sem anexo no servidor ('.count($semAnexo)."):\n";
                foreach ($semAnexo as $n) {
                    $txt .= sprintf("%s  %-40s  R$ %s  [%s]\n", $n->data?->format('Y-m-d') ?: 'sem-data', mb_substr((string) $n->razao_social, 0, 40), number_format((float) $n->valor, 2, ',', '.'), PastaModelo::grupoCurto($n));
                }
                $zip->addFromString("{$pasta}/SEM ANEXO.txt", $txt);
            }
            $resumo .= sprintf("%-40s %4d nota(s)  R$ %s  (%d sem anexo)\n", PastaModelo::nomeColaborador($c), $qtd, number_format($total, 2, ',', '.'), count($semAnexo));
        }
        $zip->addFromString('LEIAME.txt', 'Notas da equipe — '.($mes ? sprintf('%02d/%d', $mes, $ano) : (string) $ano)."\n\n".($aguardando->isEmpty() ? '' : NotasAguardando::texto($aguardando, 'neste ZIP')."\n").$resumo."\nUma pasta por colaborador (Ano / Grupo / Categoria / mês). As planilhas baixam à parte, no botão \"Planilhas de todos\".\n");
        $zip->close();

        $periodo = $mes ? sprintf('%d-%02d', $ano, $mes) : (string) $ano;

        return response()->download($tmp, "Notas_Equipe_{$periodo}.zip", ['Content-Type' => 'application/zip'])
            ->deleteFileAfterSend(true);
    }

    /**
     * Caminho ainda não usado no ZIP: duas notas iguais no mesmo dia → " (2)". A comparação ignora maiúsculas
     * (22/10/2026): "HOTEL IPE" e "Hotel Ipe" são o mesmo arquivo no Windows, e ao extrair um sobrescrevia o outro —
     * na pasta Faturamento isso é comum (pessoas diferentes, mesmo hotel, mesmo dia).
     */
    private function nomeLivre(string $destino, array &$usados): string
    {
        $base = $destino;
        for ($i = 2; isset($usados[mb_strtolower($destino)]); $i++) {
            $destino = preg_replace('/\.([a-z0-9]+)$/', " ($i).$1", $base);
        }
        $usados[mb_strtolower($destino)] = true;

        return $destino;
    }

    private function alvo(Colaborador $u, ?string $userId): Colaborador
    {
        $id = $userId ?: $u->id;
        abort_unless($id === $u->id || $u->veTudo(), 403, 'Sem permissão para os arquivos de outro colaborador');

        return Colaborador::findOrFail($id);
    }
}
