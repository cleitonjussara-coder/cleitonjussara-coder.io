<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\MesFechado;
use App\Models\Nota;
use App\Services\RelatorioFaturamentoPdf;
use App\Services\RelatorioFaturamentoXlsx;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use Tests\TestCase;

/**
 * Build 687 (03/12/2026): a nota extra é uma nota de Faturamento marcada (notas.nota_extra). Com extras=0 (padrão) ela fica
 * fora de todo total, planilha, PDF e ZIP do Faturamento, mas continua listada na pasta (extra: true, subpasta "Notas
 * extras"); com extras=1 entra, menos a marcada "fora", que nunca soma. "Soma total" = faturamento + extras (com a chave)
 * + folha + equipe, por mês, trimestre e ano.
 */
class NotasExtraFaturamentoTest extends TestCase
{
    use RefreshDatabase;

    private const ANO = 2026;

    private Colaborador $gestor;

    private Colaborador $paulo;

    private function pessoa(string $role, string $nome): Colaborador
    {
        $c = new Colaborador([
            'id' => (string) Str::uuid(), 'nome' => $nome, 'email' => Str::slug($nome).'@teste.local',
            'password' => 'segredo123', 'role' => $role,
        ]);
        $c->forceFill(['regime' => 'rdm_rda', 'ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $c->forceFill(['confirmado_em' => now()]);
        }
        $c->save();

        return $c;
    }

    private function nota(?Colaborador $dono, array $campos): Nota
    {
        $mes = $campos['mes'] ?? 3;
        $extra = (bool) ($campos['nota_extra'] ?? false);
        unset($campos['nota_extra']);
        $n = new Nota(array_merge([
            'id' => (string) Str::uuid(), 'user_id' => $dono?->id, 'tipo' => 'RDM', 'subtipo' => 'Hospedagem', 'valor' => 100,
            'data' => sprintf('%d-%02d-10', self::ANO, $mes), 'mes' => $mes, 'ano' => self::ANO, 'razao_social' => 'FORNECEDOR',
            'pagamento' => 'empresa', 'deleted' => false,
        ], $campos));
        $n->forceFill(['created_by' => $this->gestor->id, 'foto_path' => $campos['foto_path'] ?? null, 'nota_extra' => $extra])->save();

        return $n;
    }

    private function folha(int $mes, float $valor, string $descricao): void
    {
        DB::table('folha_lancamentos')->insert(['id' => (string) Str::uuid(), 'ano' => self::ANO, 'mes' => $mes, 'descricao' => $descricao, 'valor' => $valor, 'created_at' => now(), 'updated_at' => now()]);
    }

    /**
     * Março: nota normal R$ 300 (Hospedagem), nota extra R$ 1.200,25 (Outros), nota extra marcada FORA R$ 500, folha em
     * duas linhas (R$ 5.000,50 + R$ 1.000), nota da equipe R$ 50,10 e uma apagada da equipe R$ 9.999.
     * Maio: só uma nota extra de R$ 80 (Abastecimento). Junho: nota da equipe que aguarda conferência (mês fechado), R$ 70.
     */
    private function cenario(): void
    {
        Storage::fake('fotos');
        foreach (['a', 'e', 'f', 'm'] as $x) {
            Storage::disk('fotos')->put("x/{$x}.jpg", 'jpg');
        }
        $this->gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->paulo = $this->pessoa('colaborador', 'Paulo Silva');
        $this->nota($this->paulo, ['razao_social' => 'HOTEL NORMAL', 'valor' => 300, 'foto_path' => 'x/a.jpg']);
        $this->nota(null, ['razao_social' => 'ALUGUEL EXTRA', 'valor' => 1200.25, 'subtipo' => 'Outros', 'data' => '2026-03-15', 'foto_path' => 'x/e.jpg', 'nota_extra' => true]);
        $fora = $this->nota(null, ['razao_social' => 'EXTRA FORA', 'valor' => 500, 'foto_path' => 'x/f.jpg', 'nota_extra' => true]);
        DB::table('notas_fora_faturamento')->insert(['nota_id' => $fora->id, 'created_at' => now(), 'updated_at' => now()]);
        $this->folha(3, 5000.50, 'Folha');
        $this->folha(3, 1000, '1ª parcela do 13º');
        $this->nota($this->paulo, ['razao_social' => 'POSTO DA EQUIPE', 'valor' => 50.10, 'pagamento' => 'carteira']);
        $this->nota($this->paulo, ['razao_social' => 'APAGADA', 'valor' => 9999, 'pagamento' => 'carteira', 'deleted' => true]);
        $this->nota(null, ['razao_social' => 'EXTRA MAIO', 'valor' => 80, 'subtipo' => 'Abastecimento', 'mes' => 5, 'foto_path' => 'x/m.jpg', 'nota_extra' => true]);
        MesFechado::create(['ano' => self::ANO, 'mes' => 6, 'fechado_em' => now()]);
        $atrasada = $this->nota($this->paulo, ['razao_social' => 'ATRASADA', 'valor' => 70, 'pagamento' => 'carteira', 'mes' => 6]);
        $atrasada->forceFill(['fora_fechamento_em' => now()])->save();
    }

    private function linhas(Spreadsheet $ss, string $aba): array
    {
        $ws = $ss->getSheetByName($aba);
        $this->assertNotNull($ws, "aba {$aba}");

        return $ws->toArray(null, true, false, false);
    }

    private function linhaQueComeca(array $linhas, string $inicio): ?array
    {
        foreach ($linhas as $l) {
            if (($l[0] ?? null) === $inicio) {
                return $l;
            }
        }

        return null;
    }

    private function totalDaAba(array $linhas): float
    {
        return (float) $this->linhaQueComeca($linhas, 'TOTAL')[8];
    }

    private function totaisGerais(array $res): array
    {
        return array_values(array_filter($res, fn ($l) => ($l[0] ?? null) === 'TOTAL GERAL'));
    }

    private function nomesDoZip(string $url): array
    {
        $resp = $this->get($url);
        $resp->assertOk();
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($resp->baseResponse->getFile()->getPathname()) === true);
        $nomes = [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $nomes[] = $zip->getNameIndex($i);
        }
        $zip->close();

        return $nomes;
    }

    public function test_planilha_sem_a_chave_deixa_as_notas_extras_de_fora(): void
    {
        $this->cenario();
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor);

        $mar = $this->linhas($ss, 'Mar');
        $this->assertEqualsWithDelta(300 + 6000.50, $this->totalDaAba($mar), 0.001);
        $this->assertStringContainsString('Nenhuma nota de Faturamento', json_encode($this->linhas($ss, 'Mai'), JSON_UNESCAPED_UNICODE));
        $tudo = json_encode(array_map(fn ($a) => $this->linhas($ss, $a), $ss->getSheetNames()), JSON_UNESCAPED_UNICODE);
        foreach (['ALUGUEL EXTRA', 'EXTRA FORA', 'EXTRA MAIO', 'POSTO DA EQUIPE'] as $fora) {
            $this->assertStringNotContainsString($fora, $tudo, "{$fora} não pode aparecer");
        }

        $res = $this->linhas($ss, 'RESUMO');
        $this->assertEqualsWithDelta(6300.50, $this->totaisGerais($res)[0][12], 0.001);
        $this->assertEqualsWithDelta(0, $this->linhaQueComeca($res, 'Maio')[12], 0.001);
        /* bloco trimestral */
        $this->assertEqualsWithDelta(6300.50, $this->linhaQueComeca($res, 'T1')[12], 0.001);
        $this->assertEqualsWithDelta(0, $this->linhaQueComeca($res, 'T2')[12], 0.001);
        $ss->disconnectWorksheets();
    }

    public function test_planilha_com_a_chave_soma_as_extras_com_tipo_extra_e_nunca_a_fora(): void
    {
        $this->cenario();
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, null, true);

        $mar = $this->linhas($ss, 'Mar');
        $extra = array_values(array_filter($mar, fn ($l) => ($l[4] ?? null) === 'ALUGUEL EXTRA'))[0] ?? null;
        $this->assertNotNull($extra);
        $this->assertSame('Extra', $extra[2], 'coluna Tipo');
        $this->assertSame('Outros', $extra[3], 'coluna Categoria');
        $this->assertEqualsWithDelta(300 + 1200.25 + 6000.50, $this->totalDaAba($mar), 0.001);
        $mai = $this->linhas($ss, 'Mai');
        $this->assertSame('Extra', $mai[4][2]);
        $this->assertEqualsWithDelta(80, $this->totalDaAba($mai), 0.001, 'mês só com nota extra abre e soma');
        $tudo = json_encode(array_map(fn ($a) => $this->linhas($ss, $a), $ss->getSheetNames()), JSON_UNESCAPED_UNICODE);
        $this->assertStringNotContainsString('EXTRA FORA', $tudo);

        $res = $this->linhas($ss, 'RESUMO');
        $cab = array_values(array_filter($res, fn ($l) => ($l[0] ?? null) === 'Mês'))[0];
        $this->assertSame(['Outros', 'Folha de pagamento', 'Total', 'Notas'], array_slice($cab, 10, 4), 'as colunas do 686 continuam');
        $marco = $this->linhaQueComeca($res, 'Março');
        $this->assertEqualsWithDelta(1200.25, $marco[10], 0.001);
        $this->assertEqualsWithDelta(6000.50, $marco[11], 0.001);
        $this->assertEqualsWithDelta(7500.75, $marco[12], 0.001);
        $this->assertSame(2, (int) $marco[13]);
        $this->assertEqualsWithDelta(80, $this->linhaQueComeca($res, 'Maio')[12], 0.001);

        $esperado = 7500.75 + 80;
        $totais = $this->totaisGerais($res);
        $this->assertCount(4, $totais, 'mês, colaborador, colaborador × mês e trimestre');
        $this->assertEqualsWithDelta($esperado, $totais[0][12], 0.001);
        $this->assertEqualsWithDelta($esperado, $totais[1][12], 0.001);
        $this->assertEqualsWithDelta($esperado, $totais[2][13], 0.001);
        $this->assertEqualsWithDelta($esperado, $totais[3][12], 0.001);
        $this->assertEqualsWithDelta(7500.75, $this->linhaQueComeca($res, 'T1')[12], 0.001);
        $this->assertEqualsWithDelta(80, $this->linhaQueComeca($res, 'T2')[12], 0.001);
        $this->assertEqualsWithDelta(0, $this->linhaQueComeca($res, 'T4')[12], 0.001);
        $ss->disconnectWorksheets();
    }

    public function test_relatorio_do_mes_so_com_extras(): void
    {
        $this->cenario();
        $sem = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, 5);
        $this->assertEqualsWithDelta(0, $this->totalDaAba($this->linhas($sem, 'Mai')), 0.001);
        $sem->disconnectWorksheets();

        $com = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, 5, true);
        $cat = $this->linhas($com, 'CATEGORIAS');
        $this->assertSame('Abastecimento', $cat[4][0]);
        $this->assertSame(1, (int) $cat[4][1]);
        $this->assertEqualsWithDelta(80, $cat[4][2], 0.001);
        $com->disconnectWorksheets();
    }

    public function test_pdf_do_mes_respeita_a_chave(): void
    {
        $this->cenario();
        $sem = app(RelatorioFaturamentoPdf::class)->html(self::ANO, 3, $this->gestor);
        $this->assertStringNotContainsString('ALUGUEL EXTRA', $sem);
        $this->assertStringContainsString('R$ 6.300,50', $sem);

        $com = app(RelatorioFaturamentoPdf::class)->html(self::ANO, 3, $this->gestor, true);
        $this->assertStringContainsString('ALUGUEL EXTRA', $com);
        $this->assertStringContainsString('>Extra<', $com);
        $this->assertStringContainsString('R$ 7.500,75', $com);
        $this->assertStringNotContainsString('EXTRA FORA', $com);
    }

    public function test_rota_da_planilha_e_do_pdf_aceita_o_parametro(): void
    {
        $this->cenario();
        Sanctum::actingAs($this->gestor);
        $this->get('/api/relatorio/faturamento?formato=xlsx&extras=1&ano='.self::ANO)->assertOk();
        $this->get('/api/relatorio/faturamento?extras=0&ano='.self::ANO.'&mes=3')->assertOk();
        $this->getJson('/api/relatorio/faturamento?extras=talvez&ano='.self::ANO.'&mes=3')->assertStatus(422);
    }

    public function test_resumo_da_pasta_traz_as_extras_do_mes_e_o_total_segue_a_chave(): void
    {
        $this->cenario();
        Sanctum::actingAs($this->gestor);

        $r = $this->getJson('/api/arquivos/resumo?ano='.self::ANO)->assertOk();
        $meses = collect($r->json('faturamento.meses'))->keyBy('mes');
        $this->assertSame([3, 5], $meses->keys()->all(), 'mês só com nota extra aparece');
        $this->assertSame(3, $meses[3]['qtd'], 'os arquivos das extras continuam na pasta');
        $this->assertEqualsWithDelta(6300.50, $meses[3]['total'], 0.001);
        $this->assertSame(2, $meses[3]['extras']['qtd']);
        $this->assertSame(2, $meses[3]['extras']['com_anexo'], 'arquivos das extras, para o "sem anexo" da pasta');
        $this->assertEqualsWithDelta(1200.25, $meses[3]['extras']['total'], 0.001, 'a extra fora não soma');
        $this->assertEqualsWithDelta(0, $meses[5]['total'], 0.001);
        $this->assertEqualsWithDelta(80, $meses[5]['extras']['total'], 0.001);
        $this->assertEqualsWithDelta(6300.50, $r->json('faturamento.total'), 0.001);
        $this->assertSame(1, $r->json('faturamento.fora_qtd'));

        $r = $this->getJson('/api/arquivos/resumo?extras=1&ano='.self::ANO)->assertOk();
        $meses = collect($r->json('faturamento.meses'))->keyBy('mes');
        $this->assertEqualsWithDelta(7500.75, $meses[3]['total'], 0.001);
        $this->assertEqualsWithDelta(80, $meses[5]['total'], 0.001);
        $this->assertEqualsWithDelta(7580.75, $r->json('faturamento.total'), 0.001);
        $this->assertEqualsWithDelta(1280.25, $r->json('faturamento.extras.total'), 0.001);
        $this->assertSame(3, $r->json('faturamento.extras.qtd'));
        $this->assertSame(3, $r->json('faturamento.extras.com_anexo'));

        /* o total do Faturamento na pasta bate com o TOTAL GERAL da planilha, com e sem a chave */
        foreach ([false, true] as $com) {
            $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, null, $com);
            $tg = (float) $this->totaisGerais($this->linhas($ss, 'RESUMO'))[0][12];
            $ss->disconnectWorksheets();
            $pasta = $this->getJson('/api/arquivos/resumo?extras='.($com ? 1 : 0).'&ano='.self::ANO)->json('faturamento.total');
            $this->assertEqualsWithDelta($tg, $pasta, 0.001);
        }
    }

    public function test_lista_da_pasta_marca_a_extra_e_a_poe_em_notas_extras(): void
    {
        $this->cenario();
        Sanctum::actingAs($this->gestor);

        $notas = collect($this->getJson('/api/arquivos/notas?faturamento=1&ano='.self::ANO.'&mes=3')->assertOk()->json('notas'))->keyBy('razao_social');
        $this->assertSame(['HOTEL NORMAL', 'EXTRA FORA', 'ALUGUEL EXTRA'], $notas->keys()->all());   // por data
        $this->assertFalse($notas['HOTEL NORMAL']['extra']);
        $this->assertTrue($notas['ALUGUEL EXTRA']['extra']);
        $this->assertTrue($notas['EXTRA FORA']['extra']);
        $this->assertTrue($notas['EXTRA FORA']['fora']);
        $this->assertStringStartsWith('Faturamento/2026/Notas extras/', $notas['ALUGUEL EXTRA']['pasta']);
        $this->assertStringNotContainsString('Notas extras', $notas['HOTEL NORMAL']['pasta']);
        /* com a chave ligada a lista é a mesma */
        $this->assertCount(3, $this->getJson('/api/arquivos/notas?faturamento=1&extras=1&ano='.self::ANO.'&mes=3')->assertOk()->json('notas'));
    }

    /**
     * Build 693: o ZIP do Faturamento leva SEMPRE os arquivos das notas extras, na subpasta "Notas extras" — a chave só
     * muda totais, planilha e PDF. Antes, com a chave desligada, os arquivos das extras não iam e o mês só com extras dava 404.
     */
    public function test_zip_leva_sempre_os_arquivos_das_extras_em_notas_extras(): void
    {
        $this->cenario();
        Sanctum::actingAs($this->gestor);

        foreach (['', '&extras=1'] as $chave) {
            $nomes = $this->nomesDoZip('/api/arquivos/zip?faturamento=1'.$chave.'&ano='.self::ANO.'&mes=3');
            $this->assertCount(4, $nomes, implode(', ', $nomes));   // o hotel, as duas extras (inclusive a fora: o arquivo continua) + a planilha
            $extras = array_values(array_filter($nomes, fn ($n) => str_contains($n, 'EXTRA')));
            $this->assertCount(2, $extras, "chave '{$chave}'");
            foreach ($extras as $n) {
                $this->assertStringStartsWith('Faturamento/2026/Notas extras/', $n);
            }
            $this->assertCount(1, array_filter($nomes, fn ($n) => str_contains($n, 'HOTEL NORMAL') && ! str_contains($n, 'Notas extras')));
        }

        /* mês só com nota extra: baixa com e sem a chave */
        foreach (['', '&extras=1'] as $chave) {
            $nomes = $this->nomesDoZip('/api/arquivos/zip?faturamento=1'.$chave.'&ano='.self::ANO.'&mes=5');
            $this->assertCount(2, $nomes, implode(', ', $nomes));   // a extra de maio + a planilha
            $this->assertNotEmpty(array_filter($nomes, fn ($n) => str_starts_with($n, 'Faturamento/2026/Notas extras/')));
        }

        /* mês sem nota nenhuma continua 404 */
        $this->get('/api/arquivos/zip?faturamento=1&ano='.self::ANO.'&mes=8')->assertNotFound();
    }

    public function test_soma_total_por_mes_trimestre_e_ano(): void
    {
        $this->cenario();
        Sanctum::actingAs($this->gestor);

        $r = $this->getJson('/api/arquivos/soma-total?ano='.self::ANO)->assertOk()->json();
        $this->assertCount(12, $r['meses']);
        $this->assertCount(4, $r['trimestres']);
        $marco = $r['meses'][2];
        $this->assertSame(3, $marco['mes']);
        $this->assertEqualsWithDelta(300, $marco['faturamento'], 0.001);
        $this->assertEqualsWithDelta(1200.25, $marco['extras'], 0.001);
        $this->assertEqualsWithDelta(6000.50, $marco['folha'], 0.001);
        $this->assertEqualsWithDelta(50.10, $marco['equipe'], 0.001, 'sem a apagada');
        $this->assertEqualsWithDelta(6350.60, $marco['total'], 0.001, 'sem a chave, as extras não entram no total');
        $this->assertEqualsWithDelta(80, $r['meses'][4]['extras'], 0.001);
        $this->assertEqualsWithDelta(0, $r['meses'][4]['total'], 0.001);
        $this->assertEqualsWithDelta(0, $r['meses'][5]['equipe'], 0.001, 'nota que aguarda conferência segue a regra do relatório');
        $this->assertSame(1, $r['trimestres'][0]['t']);
        $this->assertEqualsWithDelta(6350.60, $r['trimestres'][0]['total'], 0.001);
        $this->assertEqualsWithDelta(80, $r['trimestres'][1]['extras'], 0.001);
        $this->assertEqualsWithDelta(0, $r['trimestres'][1]['total'], 0.001);
        $this->assertEqualsWithDelta(6350.60, $r['ano']['total'], 0.001);
        $this->assertEqualsWithDelta(1280.25, $r['ano']['extras'], 0.001);

        $r = $this->getJson('/api/arquivos/soma-total?extras=1&ano='.self::ANO)->assertOk()->json();
        $this->assertEqualsWithDelta(7550.85, $r['meses'][2]['total'], 0.001);
        $this->assertEqualsWithDelta(80, $r['meses'][4]['total'], 0.001);
        $this->assertEqualsWithDelta(7550.85, $r['trimestres'][0]['total'], 0.001);
        $this->assertEqualsWithDelta(80, $r['trimestres'][1]['total'], 0.001);
        $this->assertEqualsWithDelta(7630.85, $r['ano']['total'], 0.001);

        /* o total é sempre a soma das partes, e o ano é a soma dos trimestres e dos meses */
        foreach (array_merge($r['meses'], $r['trimestres'], [$r['ano']]) as $x) {
            $this->assertEqualsWithDelta($x['faturamento'] + $x['extras'] + $x['folha'] + $x['equipe'], $x['total'], 0.001);
        }
        foreach (['faturamento', 'extras', 'folha', 'equipe', 'total'] as $k) {
            $this->assertEqualsWithDelta($r['ano'][$k], array_sum(array_column($r['trimestres'], $k)), 0.001);
            $this->assertEqualsWithDelta($r['ano'][$k], array_sum(array_column($r['meses'], $k)), 0.001);
        }
    }

    /**
     * Build 694 (simulação de 04/12/2026): a Soma total arredondava cada parte para 2 casas antes de somar, e a nota de
     * R$ 123,457 virava 123,46. Regra do Cleiton (18/11/2026): valor com 3 casas fica como está e as somas batem com as notas.
     * A pasta Faturamento soma do mesmo jeito.
     */
    public function test_soma_total_e_pasta_faturamento_nao_arredondam_valor_de_tres_casas(): void
    {
        $this->gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->paulo = $this->pessoa('colaborador', 'Paulo Silva');
        $this->nota(null, ['valor' => 123.457, 'nota_extra' => true, 'mes' => 4]);
        $this->nota(null, ['valor' => 10.004, 'nota_extra' => true, 'mes' => 4]);
        $this->nota(null, ['valor' => 50.333, 'mes' => 4]);
        $this->nota($this->paulo, ['valor' => 1.709, 'pagamento' => 'carteira', 'mes' => 4]);
        Sanctum::actingAs($this->gestor);

        $r = $this->getJson('/api/arquivos/soma-total?extras=1&ano='.self::ANO)->assertOk()->json();
        $abril = $r['meses'][3];
        $this->assertEqualsWithDelta(133.461, $abril['extras'], 0.0000001);
        $this->assertEqualsWithDelta(50.333, $abril['faturamento'], 0.0000001);
        $this->assertEqualsWithDelta(1.709, $abril['equipe'], 0.0000001);
        $this->assertEqualsWithDelta(185.503, $abril['total'], 0.0000001, 'soma dos valores gravados, sem arredondar as partes');
        $this->assertEqualsWithDelta(185.503, $r['trimestres'][1]['total'], 0.0000001);
        $this->assertEqualsWithDelta(185.503, $r['ano']['total'], 0.0000001);

        $pasta = $this->getJson('/api/arquivos/resumo?extras=1&ano='.self::ANO)->assertOk()->json('faturamento');
        $this->assertEqualsWithDelta(183.794, $pasta['total'], 0.0000001, 'notas 50,333 + extras 133,461');
        $this->assertEqualsWithDelta(133.461, $pasta['extras']['total'], 0.0000001);
    }

    /**
     * Build 693: a Soma total não conta a nota que aguarda conferência (regra do relatório), e o Resumo da Equipe conta — os
     * números diferiam sem explicação. A regra do total fica; a rota devolve também `aguardando` (o valor que ficou fora só
     * por aguardar conferência), por mês, trimestre e ano, respeitando a chave das extras e as marcas "fora".
     */
    public function test_soma_total_devolve_o_valor_que_aguarda_conferencia(): void
    {
        $this->cenario();   // junho: nota da equipe de R$ 70 aguardando conferência
        $junho = fn (array $campos) => tap($this->nota(null, $campos + ['mes' => 6, 'data' => '2026-06-10']))->forceFill(['fora_fechamento_em' => now()])->save();
        $junho(['razao_social' => 'EMPRESA ATRASADA', 'valor' => 20.25]);
        $junho(['razao_social' => 'EXTRA ATRASADA', 'valor' => 30, 'nota_extra' => true]);
        $foraAtrasada = $this->nota(null, ['razao_social' => 'FORA ATRASADA', 'valor' => 999, 'mes' => 6, 'data' => '2026-06-10']);
        $foraAtrasada->forceFill(['fora_fechamento_em' => now()])->save();
        DB::table('notas_fora_faturamento')->insert(['nota_id' => $foraAtrasada->id, 'created_at' => now(), 'updated_at' => now()]);
        /* conferida: volta ao total e não é mais "aguardando" */
        $conferida = $this->nota($this->paulo, ['razao_social' => 'CONFERIDA', 'valor' => 5, 'pagamento' => 'carteira', 'mes' => 6, 'data' => '2026-06-11']);
        $conferida->forceFill(['fora_fechamento_em' => now(), 'fora_conferida_em' => now()])->save();
        Sanctum::actingAs($this->gestor);

        $r = $this->getJson('/api/arquivos/soma-total?ano='.self::ANO)->assertOk()->json();
        $this->assertEqualsWithDelta(90.25, $r['meses'][5]['aguardando'], 0.001, 'equipe 70 + empresa 20,25 (sem a extra, sem a fora)');
        $this->assertEqualsWithDelta(5, $r['meses'][5]['total'], 0.001, 'o total não muda: só a conferida');
        $this->assertEqualsWithDelta(0, $r['meses'][2]['aguardando'], 0.001);
        $this->assertEqualsWithDelta(90.25, $r['trimestres'][1]['aguardando'], 0.001);
        $this->assertEqualsWithDelta(0, $r['trimestres'][0]['aguardando'], 0.001);
        $this->assertEqualsWithDelta(90.25, $r['ano']['aguardando'], 0.001);
        $this->assertEqualsWithDelta(6355.60, $r['ano']['total'], 0.001, 'total do ano igual ao de antes + a conferida');
        /* a parte das extras vem sempre (a tela troca a chave sem buscar de novo) */
        $this->assertEqualsWithDelta(30, $r['meses'][5]['aguardando_extras'], 0.001);
        $this->assertEqualsWithDelta(30, $r['ano']['aguardando_extras'], 0.001);
        $this->assertFalse($r['com_extras']);

        $r = $this->getJson('/api/arquivos/soma-total?extras=1&ano='.self::ANO)->assertOk()->json();
        $this->assertEqualsWithDelta(120.25, $r['meses'][5]['aguardando'], 0.001, 'com a chave, a extra que aguarda entra');
        $this->assertEqualsWithDelta(120.25, $r['ano']['aguardando'], 0.001);
        $this->assertEqualsWithDelta(5, $r['meses'][5]['total'], 0.001);
        $this->assertEqualsWithDelta(30, $r['meses'][5]['aguardando_extras'], 0.001);
        $this->assertTrue($r['com_extras']);
    }

    public function test_ano_padrao_da_pasta_segue_o_fuso_de_brasilia(): void
    {
        $this->cenario();
        Sanctum::actingAs($this->gestor);
        /* 01/01/2027 01:00 em UTC ainda é 31/12/2026 22:00 em Brasília: sem ?ano, a pasta abre 2026 */
        $this->travelTo(\Carbon\Carbon::parse('2027-01-01 01:00:00', 'UTC'));
        try {
            $this->assertSame(self::ANO, $this->getJson('/api/arquivos/resumo')->assertOk()->json('ano'));
            $this->assertSame(self::ANO, $this->getJson('/api/arquivos/notas?faturamento=1')->assertOk()->json('ano'));
            $this->get('/api/arquivos/zip?faturamento=1&extras=1&mes=3')->assertOk(); // em 2027 não haveria notas (404)
            $this->get('/api/relatorio/faturamento?formato=xlsx&mes=3')->assertOk();
        } finally {
            $this->travelBack();
        }
    }

    public function test_soma_total_so_para_quem_ve_tudo(): void
    {
        $this->cenario();
        Sanctum::actingAs($this->paulo);
        $this->getJson('/api/arquivos/soma-total?ano='.self::ANO)->assertForbidden();
        Sanctum::actingAs($this->pessoa('contabilidade', 'Contadora'));
        $this->getJson('/api/arquivos/soma-total?ano='.self::ANO)->assertOk();
        $this->getJson('/api/arquivos/soma-total?ano=1999')->assertStatus(422);
    }

    public function test_extras_digitadas_do_686_sairam_de_uso(): void
    {
        $this->cenario();
        DB::table('notas_extras')->insert([
            'data' => '2026-03-15', 'ano' => 2026, 'mes' => 3, 'descricao' => 'DIGITADA ANTIGA', 'categoria' => 'outros',
            'valor' => 4321, 'soma_faturamento' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Sanctum::actingAs($this->gestor);
        $this->getJson('/api/notas-extras?ano='.self::ANO)->assertNotFound();
        $this->assertEqualsWithDelta(7580.75, $this->getJson('/api/arquivos/resumo?extras=1&ano='.self::ANO)->json('faturamento.total'), 0.001);
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, null, true);
        $this->assertStringNotContainsString('DIGITADA ANTIGA', json_encode($this->linhas($ss, 'Mar'), JSON_UNESCAPED_UNICODE));
        $ss->disconnectWorksheets();
        $this->assertSame(1, DB::table('notas_extras')->count(), 'a tabela e os dados ficam');
    }
}
