<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Services\RelatorioFaturamentoPdf;
use App\Services\RelatorioFaturamentoXlsx;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PhpOffice\PhpSpreadsheet\Shared\Date as XlsDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use Tests\TestCase;

/**
 * Build 686 (01/12/2026): a Planilha de Faturamento, o PDF do mês e a pasta Faturamento seguem as marcas do Resumo da
 * Equipe — a folha de pagamento entra; as notas marcadas "fora" saem (o arquivo delas continua na pasta e no ZIP).
 * Build 687 (03/12/2026): a nota extra é uma nota marcada (notas.nota_extra); aqui, com a chave "incluir notas extras"
 * ligada, ela entra, e a nota extra marcada "fora" não. A chave desligada é coberta em NotasExtraFaturamentoTest.
 */
class PlanilhaFaturamentoFolhaExtrasTest extends TestCase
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
        $n = new Nota(array_merge([
            'id' => (string) Str::uuid(), 'user_id' => $dono?->id, 'tipo' => 'RDM', 'subtipo' => 'Hospedagem', 'valor' => 100,
            'data' => sprintf('%d-%02d-10', self::ANO, $mes), 'mes' => $mes, 'ano' => self::ANO, 'razao_social' => 'FORNECEDOR',
            'pagamento' => 'empresa', 'deleted' => false,
        ], $campos));
        $n->forceFill(['created_by' => $this->gestor->id, 'foto_path' => $campos['foto_path'] ?? null, 'nota_extra' => (bool) ($campos['nota_extra'] ?? false)])->save();

        return $n;
    }

    private function folha(int $mes, float $valor, ?string $descricao = null, ?string $pago = null): void
    {
        DB::table('folha_lancamentos')->insert(['id' => (string) \Illuminate\Support\Str::uuid(), 'ano' => self::ANO, 'mes' => $mes, 'descricao' => $descricao, 'valor' => $valor, 'data_pagamento' => $pago, 'created_at' => now(), 'updated_at' => now()]);
    }

    /** Nota extra sem colaborador (build 687); $soma=false é a nota extra marcada "fora", que nunca soma. */
    private function extra(string $data, string $descricao, string $subtipo, float $valor, bool $soma): void
    {
        $n = $this->nota(null, ['data' => $data, 'mes' => (int) substr($data, 5, 2), 'razao_social' => $descricao, 'subtipo' => $subtipo, 'valor' => $valor, 'nota_extra' => true]);
        if (! $soma) {
            DB::table('notas_fora_faturamento')->insert(['nota_id' => $n->id, 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    /**
     * Março: nota de R$ 300 (Hospedagem), nota FORA de R$ 999, folha R$ 5.000,50, nota extra R$ 1.200,25 (Outros),
     * nota extra marcada fora R$ 777. Abril: só a folha de R$ 4.000. Janeiro: nada.
     */
    private function cenario(): Nota
    {
        Storage::fake('fotos');
        Storage::disk('fotos')->put('x/a.jpg', 'jpg');
        Storage::disk('fotos')->put('x/f.jpg', 'jpg');
        $this->gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->paulo = $this->pessoa('colaborador', 'Paulo Silva');
        $this->nota($this->paulo, ['razao_social' => 'HOTEL EMPRESA', 'valor' => 300, 'foto_path' => 'x/a.jpg']);
        $fora = $this->nota($this->paulo, ['razao_social' => 'HOTEL FORA', 'valor' => 999, 'foto_path' => 'x/f.jpg']);
        DB::table('notas_fora_faturamento')->insert(['nota_id' => $fora->id, 'created_at' => now(), 'updated_at' => now()]);
        $this->folha(3, 5000.50);
        $this->folha(4, 4000);
        $this->extra('2026-03-15', 'Aluguel do escritório', 'Outros', 1200.25, true);
        $this->extra('2026-03-20', 'Extra que nao soma', 'Hospedagem', 777, false);

        return $fora;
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

    public function test_folha_e_extra_que_soma_entram_na_aba_do_mes_e_fora_e_extra_que_nao_soma_nao(): void
    {
        $this->cenario();
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, null, true);

        $mar = $this->linhas($ss, 'Mar');
        /* as notas por data (a nota extra de 15/03 com Tipo "Extra"); depois a folha (último dia do mês) */
        $this->assertSame('HOTEL EMPRESA', $mar[4][4]);
        $extra = $mar[5];
        $this->assertSame('2026-03-15', XlsDate::excelToDateTimeObject($extra[0])->format('Y-m-d'));
        $this->assertSame(['Sem colaborador específico', 'Extra', 'Outros', 'Aluguel do escritório'], array_slice($extra, 1, 4));
        $this->assertEqualsWithDelta(1200.25, $extra[8], 0.001);
        $folha = $mar[6];
        $this->assertSame('2026-03-31', XlsDate::excelToDateTimeObject($folha[0])->format('Y-m-d'));
        $this->assertSame(['Empresa', 'Folha', 'Folha de pagamento', 'Folha de pagamento', null, null, null], array_slice($folha, 1, 7));
        $this->assertEqualsWithDelta(5000.50, $folha[8], 0.001);
        $this->assertSame('TOTAL', $mar[7][0]);
        $this->assertEqualsWithDelta(6500.75, $this->totalDaAba($mar), 0.001);
        $this->assertStringContainsString('R$ 6.500,75', (string) $mar[1][0]);

        /* abril: só a folha, sem "Nenhuma nota" */
        $abr = $this->linhas($ss, 'Abr');
        $this->assertSame('Folha de pagamento', $abr[4][3]);
        $this->assertEqualsWithDelta(4000, $this->totalDaAba($abr), 0.001);
        $this->assertStringNotContainsString('Nenhuma nota', json_encode($abr, JSON_UNESCAPED_UNICODE));
        $this->assertNotNull($ss->getSheetByName('Abr')->getAutoFilter()->getRange() ?: null, 'filtro também no mês só com a folha');

        /* janeiro, sem nada: igual a antes */
        $jan = $this->linhas($ss, 'Jan');
        $this->assertStringContainsString('Nenhuma nota de Faturamento', json_encode($jan, JSON_UNESCAPED_UNICODE));
        $this->assertEqualsWithDelta(0, $this->totalDaAba($jan), 0.001);

        $tudo = json_encode(array_map(fn ($a) => $this->linhas($ss, $a), $ss->getSheetNames()), JSON_UNESCAPED_UNICODE);
        foreach (['HOTEL FORA', '999', 'Extra que nao soma', '777'] as $fora) {
            $this->assertStringNotContainsString($fora, $tudo, "{$fora} não pode aparecer");
        }
        $ss->disconnectWorksheets();
    }

    public function test_resumo_tem_coluna_da_folha_linha_da_empresa_e_todos_os_quadros_fecham(): void
    {
        $this->cenario();
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, null, true);
        $res = $this->linhas($ss, 'RESUMO');

        $cab = array_values(array_filter($res, fn ($l) => ($l[0] ?? null) === 'Mês'))[0];
        $this->assertSame(['Outros', 'Folha de pagamento', 'Total', 'Notas'], array_slice($cab, 10, 4));

        $marco = $this->linhaQueComeca($res, 'Março');
        $this->assertEqualsWithDelta(300, $marco[3], 0.001);       // Hospedagem, sem a nota fora nem a nota extra fora
        $this->assertEqualsWithDelta(1200.25, $marco[10], 0.001);  // Outros = o extra
        $this->assertEqualsWithDelta(5000.50, $marco[11], 0.001);  // Folha
        $this->assertEqualsWithDelta(6500.75, $marco[12], 0.001);
        $this->assertSame(2, (int) $marco[13]);                     // a nota + o extra
        $abril = $this->linhaQueComeca($res, 'Abril');
        $this->assertEqualsWithDelta(4000, $abril[11], 0.001);
        $this->assertEqualsWithDelta(4000, $abril[12], 0.001);
        $janeiro = $this->linhaQueComeca($res, 'Janeiro');
        $this->assertEqualsWithDelta(0, $janeiro[12], 0.001);

        $empresa = $this->linhaQueComeca($res, 'Empresa (folha de pagamento)');
        $this->assertNotNull($empresa);
        $this->assertEqualsWithDelta(0, $empresa[10], 0.001, 'a nota extra é de quem a nota é, não da empresa');
        $this->assertEqualsWithDelta(9000.50, $empresa[11], 0.001);
        $this->assertEqualsWithDelta(9000.50, $empresa[12], 0.001);
        $this->assertEqualsWithDelta(1200.25, $this->linhaQueComeca($res, 'Sem colaborador específico')[12], 0.001);
        $paulo = $this->linhaQueComeca($res, 'Paulo Silva');
        $this->assertEqualsWithDelta(300, $paulo[12], 0.001);

        /* os quatro quadros (mês, colaborador, colaborador × mês, trimestre) fecham no mesmo TOTAL GERAL, igual à soma dos
           totais das abas de mês */
        $esperado = 300 + 1200.25 + 5000.50 + 4000;
        $totais = array_values(array_filter($res, fn ($l) => $l[0] === 'TOTAL GERAL'));
        $this->assertCount(4, $totais);
        $this->assertEqualsWithDelta($esperado, $totais[3][12], 0.001);
        $this->assertEqualsWithDelta(6500.75, $this->linhaQueComeca($res, 'T1')[12], 0.001);
        $this->assertEqualsWithDelta(4000, $this->linhaQueComeca($res, 'T2')[12], 0.001);
        $this->assertEqualsWithDelta($esperado, $totais[0][12], 0.001);
        $this->assertEqualsWithDelta($esperado, $totais[1][12], 0.001);
        $this->assertEqualsWithDelta($esperado, $totais[2][13], 0.001);
        $this->assertEqualsWithDelta(5000.50 + 4000, $totais[0][11], 0.001, 'coluna da folha no TOTAL GERAL');
        $somaAbas = 0.0;
        foreach (RelatorioFaturamentoXlsx::MESES as $aba) {
            $somaAbas += $this->totalDaAba($this->linhas($ss, $aba));
        }
        $this->assertEqualsWithDelta($esperado, $somaAbas, 0.001);
        $ss->disconnectWorksheets();
    }

    public function test_relatorio_do_mes_soma_a_folha_e_o_extra_nas_categorias(): void
    {
        $this->cenario();
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, 3, true);

        $this->assertSame(['CATEGORIAS', 'Mar'], $ss->getSheetNames());
        $cat = $this->linhas($ss, 'CATEGORIAS');
        $this->assertSame('Folha de pagamento', $cat[4][0]);
        $this->assertEqualsWithDelta(5000.50, $cat[4][2], 0.001);
        $this->assertSame('Outros', $cat[5][0]);
        $this->assertSame(1, (int) $cat[5][1]);
        $this->assertEqualsWithDelta(1200.25, $cat[5][2], 0.001);
        $this->assertSame('Hospedagem', $cat[6][0]);
        $this->assertEqualsWithDelta(300, $cat[6][2], 0.001);
        $this->assertSame('TOTAL GERAL', $cat[7][0]);
        $this->assertEqualsWithDelta(6500.75, $cat[7][2], 0.001);
        $this->assertEqualsWithDelta(1, $cat[7][3], 0.001);
        $this->assertEqualsWithDelta(6500.75, $this->totalDaAba($this->linhas($ss, 'Mar')), 0.001);
        $this->assertStringNotContainsString('4000', json_encode($this->linhas($ss, 'Mar')), 'a folha de abril não entra em março');
        $ss->disconnectWorksheets();
    }

    public function test_mes_sem_folha_nem_extras_continua_igual(): void
    {
        $this->gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->nota(null, ['razao_social' => 'POSTO', 'valor' => 80.1, 'subtipo' => 'Abastecimento', 'mes' => 5]);
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, null, true);

        $mai = $this->linhas($ss, 'Mai');
        $this->assertSame('TOTAL', $mai[5][0]);
        $this->assertEqualsWithDelta(80.1, $mai[5][8], 0.001);
        $res = $this->linhas($ss, 'RESUMO');
        $this->assertNull($this->linhaQueComeca($res, 'Empresa (folha de pagamento)'), 'sem folha, sem a linha da empresa');
        $this->assertEqualsWithDelta(0, $this->linhaQueComeca($res, 'Maio')[11], 0.001);
        $this->assertEqualsWithDelta(80.1, $this->linhaQueComeca($res, 'Maio')[12], 0.001);
        $ss->disconnectWorksheets();

        $cat = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, 5);
        $this->assertSame(['Abastecimento', 'TOTAL GERAL'], array_slice(array_column($this->linhas($cat, 'CATEGORIAS'), 0), 4, 2));
        $cat->disconnectWorksheets();
    }

    public function test_duas_folhas_no_mesmo_mes_saem_em_linhas_separadas_e_o_total_e_a_soma(): void
    {
        $this->gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->folha(11, 1500.10, '1ª parcela do 13º', '2026-11-28');
        $this->folha(11, 4000.20, 'Folha novembro');
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, null, false);

        $nov = $this->linhas($ss, 'Nov');
        $this->assertSame('Folha de pagamento — 1ª parcela do 13º (pago em 28/11/2026)', $nov[4][4]);
        $this->assertSame('Folha de pagamento — Folha novembro', $nov[5][4]);
        $this->assertEqualsWithDelta(1500.10, $nov[4][8], 0.001);
        $this->assertEqualsWithDelta(4000.20, $nov[5][8], 0.001);
        $this->assertSame('TOTAL', $nov[6][0]);
        $this->assertEqualsWithDelta(5500.30, $this->totalDaAba($nov), 0.001);
        $this->assertStringContainsString('1 mês', json_encode($this->linhas($ss, 'RESUMO'), JSON_UNESCAPED_UNICODE));
        $ss->disconnectWorksheets();

        $html = app(RelatorioFaturamentoPdf::class)->html(self::ANO, 11, $this->gestor, false);
        $this->assertStringContainsString('1ª parcela do 13º (pago em 28/11/2026)', $html);
        $this->assertStringContainsString('Folha novembro', $html);
        $this->assertStringContainsString('R$ 1.500,10', $html);
        $this->assertStringContainsString('R$ 4.000,20', $html);
        $this->assertStringContainsString('R$ 5.500,30', $html);
    }

    public function test_pdf_do_mes_traz_a_folha_e_o_extra_e_tira_a_nota_fora(): void
    {
        $this->cenario();
        $html = app(RelatorioFaturamentoPdf::class)->html(self::ANO, 3, $this->gestor, true);

        $this->assertStringContainsString('Folha de pagamento', $html);
        $this->assertStringContainsString('Aluguel do escritório', $html);
        $this->assertStringContainsString('R$ 6.500,75', $html);
        $this->assertStringNotContainsString('HOTEL FORA', $html);
        $this->assertStringNotContainsString('Extra que nao soma', $html);
        $this->assertStringNotContainsString('R$ 4.000,00', $html, 'a folha de abril não entra em março');

        /* mês sem nada: sem NaN, total zero */
        $vazio = app(RelatorioFaturamentoPdf::class)->html(self::ANO, 1);
        $this->assertStringContainsString('R$ 0,00', $vazio);
        $this->assertStringNotContainsString('NaN', $vazio);
    }

    public function test_pasta_faturamento_soma_folha_e_extras_tira_a_fora_do_valor_mas_mantem_o_arquivo(): void
    {
        $fora = $this->cenario();
        Sanctum::actingAs($this->gestor);

        $r = $this->getJson('/api/arquivos/resumo?extras=1&ano='.self::ANO)->assertOk();
        $this->assertSame(4, $r->json('faturamento.qtd'), 'os quatro arquivos continuam na pasta (inclusive os fora)');
        $this->assertEqualsWithDelta(10500.75, $r->json('faturamento.total'), 0.001);
        $this->assertEqualsWithDelta(9000.50, $r->json('faturamento.folha'), 0.001);
        $this->assertEqualsWithDelta(1200.25, $r->json('faturamento.extras.total'), 0.001);
        $this->assertSame(2, $r->json('faturamento.fora_qtd'));
        $this->assertEqualsWithDelta(999 + 777, $r->json('faturamento.fora_total'), 0.001);
        $meses = collect($r->json('faturamento.meses'))->keyBy('mes');
        $this->assertSame([3, 4], $meses->keys()->all());
        $this->assertEqualsWithDelta(6500.75, $meses[3]['total'], 0.001);
        $this->assertSame(4, $meses[3]['qtd']);
        $this->assertEqualsWithDelta(4000, $meses[4]['total'], 0.001);
        $this->assertSame(0, $meses[4]['qtd']);

        $notas = $this->getJson('/api/arquivos/notas?faturamento=1&ano='.self::ANO.'&mes=3')->assertOk()->json('notas');
        $this->assertContains($fora->id, array_column($notas, 'id'), 'a nota fora continua na lista de arquivos');

        $resp = $this->get('/api/arquivos/zip?faturamento=1&extras=1&ano='.self::ANO.'&mes=3');
        $resp->assertOk();
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($resp->baseResponse->getFile()->getPathname()) === true);
        $nomes = [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $nomes[] = $zip->getNameIndex($i);
        }
        $xlsx = tempnam(sys_get_temp_dir(), 'fat').'.xlsx';
        file_put_contents($xlsx, $zip->getFromName('Faturamento/2026/Planilha_Faturamento_2026.xlsx'));
        $zip->close();
        $this->assertCount(4, $nomes, implode(', ', $nomes));   // 2 anexos (inclusive o da nota fora) + SEM ANEXO (as extras) + a planilha
        $this->assertNotEmpty(array_filter($nomes, fn ($n) => str_contains($n, 'HOTEL FORA')));

        $ss = \PhpOffice\PhpSpreadsheet\IOFactory::load($xlsx);
        $res = $this->linhas($ss, 'RESUMO');
        $this->assertEqualsWithDelta(10500.75, array_values(array_filter($res, fn ($l) => $l[0] === 'TOTAL GERAL'))[0][12], 0.001);
        $ss->disconnectWorksheets();
        @unlink($xlsx);
    }

    public function test_lista_da_pasta_marca_a_nota_fora(): void
    {
        $fora = $this->cenario();
        Sanctum::actingAs($this->gestor);

        $notas = collect($this->getJson('/api/arquivos/notas?faturamento=1&ano='.self::ANO.'&mes=3')->assertOk()->json('notas'))->keyBy('razao_social');
        $this->assertTrue($notas['HOTEL FORA']['fora']);
        $this->assertSame($fora->id, $notas['HOTEL FORA']['id']);
        $this->assertFalse($notas['HOTEL EMPRESA']['fora']);
        /* a pasta do colaborador não leva a marca (só a gestão vê o "fora") */
        $doPaulo = $this->getJson('/api/arquivos/notas?user_id='.$this->paulo->id.'&ano='.self::ANO.'&mes=3')->assertOk()->json('notas');
        $this->assertArrayNotHasKey('fora', $doPaulo[0]);
    }

    public function test_total_da_pasta_e_igual_ao_total_geral_da_planilha_mesmo_com_nota_aguardando_conferencia(): void
    {
        $this->cenario();
        \App\Models\MesFechado::create(['ano' => self::ANO, 'mes' => 3, 'fechado_em' => now()]);
        $atrasada = $this->nota($this->paulo, ['razao_social' => 'POSTO ATRASADO', 'valor' => 287.49]);
        $atrasada->forceFill(['fora_fechamento_em' => now()])->save();
        Sanctum::actingAs($this->gestor);

        $r = $this->getJson('/api/arquivos/resumo?extras=1&ano='.self::ANO)->assertOk();
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $this->gestor, null, true);
        $totalGeral = (float) array_values(array_filter($this->linhas($ss, 'RESUMO'), fn ($l) => $l[0] === 'TOTAL GERAL'))[0][12];
        $marco = (float) $this->totalDaAba($this->linhas($ss, 'Mar'));
        $ss->disconnectWorksheets();

        $this->assertEqualsWithDelta(10500.75, $totalGeral, 0.001, 'a nota que aguarda conferência não entra na planilha');
        $this->assertEqualsWithDelta($totalGeral, $r->json('faturamento.total'), 0.001);
        $this->assertEqualsWithDelta($marco, collect($r->json('faturamento.meses'))->firstWhere('mes', 3)['total'], 0.001);
        $this->assertSame(5, $r->json('faturamento.qtd'), 'o arquivo da nota que aguarda continua contado na pasta');
    }

    public function test_colaborador_comum_continua_barrado(): void
    {
        $this->cenario();
        Sanctum::actingAs($this->paulo);
        $this->get('/api/relatorio/faturamento?formato=xlsx&ano='.self::ANO)->assertForbidden();
        $this->get('/api/relatorio/faturamento?ano='.self::ANO.'&mes=3')->assertForbidden();
        $this->assertNull($this->getJson('/api/arquivos/resumo?ano='.self::ANO)->assertOk()->json('faturamento'));
        $this->get('/api/arquivos/zip?faturamento=1&ano='.self::ANO)->assertForbidden();
    }
}
