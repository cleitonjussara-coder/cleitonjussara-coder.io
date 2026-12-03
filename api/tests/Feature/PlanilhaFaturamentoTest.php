<?php

namespace Tests\Feature;

use App\Models\Colaborador;
use App\Models\Nota;
use App\Services\RelatorioFaturamentoXlsx;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use Tests\TestCase;

/**
 * 22/10/2026 — Planilha própria de Faturamento: só as notas pagas direto pela empresa (pagamento='empresa'), do ano
 * pedido, de qualquer colaborador ou sem colaborador. RESUMO com os totais + uma aba por mês com uma linha por nota.
 */
class PlanilhaFaturamentoTest extends TestCase
{
    use RefreshDatabase;

    private const ANO = 2026;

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

    private function nota(?Colaborador $dono, array $campos, ?Colaborador $lancou = null): Nota
    {
        $mes = $campos['mes'] ?? 3;
        $ano = $campos['ano'] ?? self::ANO;
        $n = new Nota(array_merge([
            'id' => (string) Str::uuid(), 'user_id' => $dono?->id, 'tipo' => 'RDM', 'subtipo' => 'Hospedagem', 'valor' => 100,
            'data' => sprintf('%d-%02d-10', $ano, $mes), 'mes' => $mes, 'ano' => $ano, 'razao_social' => 'FORNECEDOR',
            'pagamento' => 'empresa', 'deleted' => false,
        ], $campos));
        $n->forceFill(['created_by' => $lancou?->id ?? $dono?->id, 'foto_path' => $campos['foto_path'] ?? null])->save();

        return $n;
    }

    /** linhas da aba com os valores crus já calculados (fórmulas resolvidas; data = número de série do Excel) */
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

    public function test_so_entram_as_notas_da_empresa_do_ano_e_nao_apagadas(): void
    {
        Storage::fake('fotos');
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $paulo = $this->pessoa('colaborador', 'Paulo Silva');
        Storage::disk('fotos')->put('x/a.jpg', 'jpg');
        $this->nota($paulo, ['razao_social' => 'HOTEL EMPRESA', 'valor' => 300, 'cnpj' => '12345678000199', 'documento' => 'nfse', 'numero' => '000123', 'foto_path' => 'x/a.jpg'], $gestor);
        $this->nota(null, ['razao_social' => 'POSTO SEM DONO', 'valor' => 200, 'subtipo' => 'Abastecimento', 'cnpj' => '00000000000000', 'mes' => 4], $gestor);
        $this->nota($paulo, ['razao_social' => 'RESTAURANTE RDA', 'valor' => 50.5, 'tipo' => 'RDA', 'subtipo' => null, 'mes' => 4], $gestor);
        $this->nota($paulo, ['razao_social' => 'DO BOLSO', 'valor' => 999, 'pagamento' => null]);
        $this->nota($paulo, ['razao_social' => 'APAGADA', 'valor' => 999, 'deleted' => true], $gestor);
        $this->nota($paulo, ['razao_social' => 'OUTRO ANO', 'valor' => 999, 'ano' => self::ANO - 1], $gestor);

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor);
        $this->assertSame(['RESUMO', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'], $ss->getSheetNames());

        /* aba de março: a nota do Paulo, com tudo que a contabilidade precisa */
        $mar = $this->linhas($ss, 'Mar');
        $this->assertSame(['Data', 'Colaborador', 'Tipo', 'Categoria', 'Fornecedor', 'CNPJ', 'Documento', 'Número', 'Valor (R$)', 'Lançado por', 'Observação', 'Anexo'], $mar[3]);
        $l = $mar[4];
        $this->assertSame('2026-03-10', \PhpOffice\PhpSpreadsheet\Shared\Date::excelToDateTimeObject($l[0])->format('Y-m-d'));
        $this->assertSame('dd/mm/yyyy', $ss->getSheetByName('Mar')->getStyle('A5')->getNumberFormat()->getFormatCode());
        $this->assertSame(['Paulo Silva', 'RDM', 'Hospedagem', 'HOTEL EMPRESA', '12.345.678/0001-99', 'NFS-e', '000123'], array_slice($l, 1, 7));
        $this->assertSame(['Gestora Ana', null, 'Sim'], array_slice($l, 9, 3));
        $this->assertEqualsWithDelta(300, $l[8], 0.001);
        $this->assertSame('TOTAL', $mar[5][0]);
        $this->assertEqualsWithDelta(300, $mar[5][8], 0.001);

        /* abril: sem dono vira "Sem colaborador específico", os 14 zeros NÃO viram CNPJ, RDA é Alimentação */
        $abr = $this->linhas($ss, 'Abr');
        $porForn = collect(array_slice($abr, 4, 2))->keyBy(4);
        $this->assertSame('Sem colaborador específico', $porForn['POSTO SEM DONO'][1]);
        $this->assertSame('Abastecimento', $porForn['POSTO SEM DONO'][3]);
        $this->assertNull($porForn['POSTO SEM DONO'][5]);
        $this->assertSame('Alimentação', $porForn['RESTAURANTE RDA'][3]);
        $this->assertSame('Não', $porForn['RESTAURANTE RDA'][11]);

        /* nada de fora entra em lugar nenhum */
        $tudo = json_encode(array_map(fn ($a) => $this->linhas($ss, $a), $ss->getSheetNames()), JSON_UNESCAPED_UNICODE);
        foreach (['DO BOLSO', 'APAGADA', 'OUTRO ANO', '999', '00.000.000/0000-00', '00000000000000'] as $fora) {
            $this->assertStringNotContainsString($fora, $tudo, "{$fora} não pode aparecer");
        }

        /* RESUMO: por mês, por colaborador e total geral batem com as notas */
        $res = $this->linhas($ss, 'RESUMO');
        $marco = $this->linhaQueComeca($res, 'Março');
        $this->assertEqualsWithDelta(300, $marco[3], 0.001);   // Hospedagem
        $this->assertEqualsWithDelta(0, $marco[11], 0.001);     // Folha de pagamento (build 686): sem folha digitada
        $this->assertEqualsWithDelta(300, $marco[12], 0.001);   // Total
        $this->assertSame(1, (int) $marco[13]);
        $abril = $this->linhaQueComeca($res, 'Abril');
        $this->assertEqualsWithDelta(50.5, $abril[1], 0.001);  // Alimentação (RDA)
        $this->assertEqualsWithDelta(200, $abril[2], 0.001);   // Abastecimento
        $this->assertEqualsWithDelta(250.5, $abril[12], 0.001);
        $this->assertSame(2, (int) $abril[13]);
        $paulo = $this->linhaQueComeca($res, 'Paulo Silva');
        $this->assertEqualsWithDelta(350.5, $paulo[12], 0.001);
        $this->assertSame(2, (int) $paulo[13]);
        $semDono = $this->linhaQueComeca($res, 'Sem colaborador específico');
        $this->assertEqualsWithDelta(200, $semDono[12], 0.001);
        /* quatro quadros, quatro TOTAL GERAL: por mês e por colaborador (build 686: Folha na L, Total na M, Notas na N);
           colaborador × mês (Total na N); por trimestre (build 687, mesmas colunas do quadro por mês) */
        $totais = array_values(array_filter($res, fn ($l) => $l[0] === 'TOTAL GERAL'));
        $this->assertCount(4, $totais);
        $this->assertEqualsWithDelta(550.5, $totais[3][12], 0.001);
        $this->assertSame(3, (int) $totais[3][13]);
        $this->assertEqualsWithDelta(550.5, $totais[0][12], 0.001);
        $this->assertSame(3, (int) $totais[0][13]);
        $this->assertEqualsWithDelta(550.5, $totais[1][12], 0.001);
        $this->assertSame(3, (int) $totais[1][13]);
        $this->assertEqualsWithDelta(550.5, $totais[2][13], 0.001);
        $ss->disconnectWorksheets();
    }

    public function test_pedagio_tem_coluna_propria_no_resumo_e_categoria_na_aba_do_mes(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->nota(null, ['razao_social' => 'CONCESSIONARIA', 'valor' => 14.5, 'subtipo' => 'Pedágio'], $gestor);

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor);

        $res = $this->linhas($ss, 'RESUMO');
        $cab = array_values(array_filter($res, fn ($l) => ($l[0] ?? null) === 'Mês'))[0];
        $this->assertSame('Pedágio', $cab[5]);
        $this->assertEqualsWithDelta(14.5, $this->linhaQueComeca($res, 'Março')[5], 0.001);
        $this->assertSame('Pedágio', $this->linhas($ss, 'Mar')[4][3]);
        $ss->disconnectWorksheets();
    }

    public function test_manutencao_tem_coluna_propria_no_resumo_e_categoria_na_aba_do_mes(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->nota(null, ['razao_social' => 'OFICINA', 'valor' => 350.25, 'subtipo' => 'Manutenção de Veículos'], $gestor);

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor);

        $res = $this->linhas($ss, 'RESUMO');
        $cab = array_values(array_filter($res, fn ($l) => ($l[0] ?? null) === 'Mês'))[0];
        $this->assertSame('Manutenção de Veículos', $cab[6]);
        $this->assertEqualsWithDelta(350.25, $this->linhaQueComeca($res, 'Março')[6], 0.001);
        $this->assertSame('Manutenção de Veículos', $this->linhas($ss, 'Mar')[4][3]);
        $ss->disconnectWorksheets();
    }

    public function test_exames_tem_coluna_propria_no_resumo_e_categoria_na_aba_do_mes(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->nota(null, ['razao_social' => 'CLINICA', 'valor' => 120.75, 'subtipo' => 'Exames'], $gestor);

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor);

        $res = $this->linhas($ss, 'RESUMO');
        $cab = array_values(array_filter($res, fn ($l) => ($l[0] ?? null) === 'Mês'))[0];
        $this->assertSame('Exames', $cab[7]);
        $this->assertEqualsWithDelta(120.75, $this->linhaQueComeca($res, 'Março')[7], 0.001);
        $this->assertSame('Exames', $this->linhas($ss, 'Mar')[4][3]);
        $ss->disconnectWorksheets();
    }

    public function test_contabilidade_tem_coluna_propria_no_resumo_e_categoria_na_aba_do_mes(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->nota(null, ['razao_social' => 'ESCRITORIO', 'valor' => 900.5, 'subtipo' => 'Contabilidade'], $gestor);

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor);

        $res = $this->linhas($ss, 'RESUMO');
        $cab = array_values(array_filter($res, fn ($l) => ($l[0] ?? null) === 'Mês'))[0];
        $this->assertSame('Contabilidade', $cab[8]);
        $this->assertEqualsWithDelta(900.5, $this->linhaQueComeca($res, 'Março')[8], 0.001);
        $this->assertSame('Contabilidade', $this->linhas($ss, 'Mar')[4][3]);
        $ss->disconnectWorksheets();
    }

    public function test_impostos_somam_numa_coluna_e_a_aba_do_mes_diz_qual_imposto(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->nota(null, ['razao_social' => 'CAIXA', 'valor' => 1230, 'subtipo' => 'Imposto - FGTS'], $gestor);
        $this->nota(null, ['razao_social' => 'RECEITA', 'valor' => 840.5, 'subtipo' => 'Imposto - PIS/COFINS'], $gestor);

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor);

        $res = $this->linhas($ss, 'RESUMO');
        $cab = array_values(array_filter($res, fn ($l) => ($l[0] ?? null) === 'Mês'))[0];
        $this->assertSame('Impostos', $cab[9]);
        $this->assertSame('Outros', $cab[10]);
        $this->assertSame('Folha de pagamento', $cab[11]);
        $this->assertEqualsWithDelta(2070.5, $this->linhaQueComeca($res, 'Março')[9], 0.001);
        $cats = array_column(array_slice($this->linhas($ss, 'Mar'), 4), 3);
        $this->assertContains('Imposto - FGTS', $cats);
        $this->assertContains('Imposto - PIS/COFINS', $cats);
        $ss->disconnectWorksheets();
    }

    public function test_homonimos_nao_se_fundem_no_resumo(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $a = $this->pessoa('colaborador', 'João Silva');
        $b = new Colaborador(['id' => (string) Str::uuid(), 'nome' => 'João Silva', 'email' => 'joao.outro@teste.local', 'password' => 'segredo123', 'role' => 'colaborador']);
        $b->forceFill(['regime' => 'rdm_rda', 'ativo' => true]);
        if (Colaborador::temConfirmacao()) {
            $b->forceFill(['confirmado_em' => now()]);
        }
        $b->save();
        $this->nota($a, ['valor' => 10], $gestor);
        $this->nota($a, ['valor' => 5, 'mes' => 4], $gestor);
        $this->nota($b, ['valor' => 20], $gestor);

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor);
        $res = $this->linhas($ss, 'RESUMO');
        $linhaA = $this->linhaQueComeca($res, 'João Silva ('.$a->email.')');
        $linhaB = $this->linhaQueComeca($res, 'João Silva (joao.outro@teste.local)');
        $this->assertNotNull($linhaA, 'cada cadastro com a sua linha');
        $this->assertNotNull($linhaB);
        $this->assertEqualsWithDelta(15, $linhaA[12], 0.001);
        $this->assertSame(2, (int) $linhaA[13]);
        $this->assertEqualsWithDelta(20, $linhaB[12], 0.001);
        $this->assertNull($this->linhaQueComeca($res, 'João Silva'), 'nenhuma linha com os dois somados');
        /* nas abas de mês também dá para saber de quem é cada nota */
        $this->assertContains('João Silva (joao.outro@teste.local)', array_column($this->linhas($ss, 'Mar'), 1));
        $ss->disconnectWorksheets();
    }

    /** Achado da revisão de 22/10/2026: o RESUMO da Planilha de C.V. da equipe somava as notas pagas pela empresa no gasto e no saldo. */
    public function test_resumo_da_planilha_da_equipe_nao_conta_o_faturamento_como_gasto_do_colaborador(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $paulo = $this->pessoa('colaborador', 'Paulo Silva');
        $this->nota($paulo, ['valor' => 300], $gestor);                              // empresa pagou
        $this->nota($paulo, ['valor' => 50, 'pagamento' => 'carteira']);            // do bolso dele
        $this->nota($paulo, ['valor' => 7, 'pagamento' => null, 'mes' => 4]);       // nota antiga sem pagamento: continua contando

        $ss = new Spreadsheet();
        $ss->removeSheetByIndex(0);
        app(\App\Services\RelatorioCv::class)->abaResumo($ss, [$paulo], self::ANO);
        $res = $this->linhas($ss, 'RESUMO');
        $linha = $this->linhaQueComeca($res, 'Paulo Silva');   // quadro 1: Colaborador, 4 categorias, Total gasto, Recebido, Saldo do ano anterior (04/11/2026), Saldo
        $this->assertEqualsWithDelta(57, $linha[5], 0.001, 'Total gasto sem os R$ 300 da empresa');
        $this->assertEqualsWithDelta(-57, $linha[8], 0.001, 'Saldo sem os R$ 300 da empresa');
        $ss->disconnectWorksheets();
    }

    public function test_ano_sem_faturamento_gera_planilha_vazia_sem_erro(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor);
        $this->assertCount(13, $ss->getSheetNames());
        $this->assertStringContainsString('Nenhuma nota de Faturamento', json_encode($this->linhas($ss, 'Jan'), JSON_UNESCAPED_UNICODE));
        $ss->disconnectWorksheets();
    }

    public function test_relatorio_do_mes_traz_so_o_mes_com_as_categorias_da_maior_para_a_menor(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $this->nota(null, ['razao_social' => 'HOTEL MARCO', 'valor' => 100, 'subtipo' => 'Hospedagem'], $gestor);
        $this->nota(null, ['razao_social' => 'POSTO MARCO', 'valor' => 300, 'subtipo' => 'Abastecimento'], $gestor);
        $this->nota(null, ['razao_social' => 'POSTO ABRIL', 'valor' => 999, 'subtipo' => 'Abastecimento', 'mes' => 4], $gestor);

        $ss = app(RelatorioFaturamentoXlsx::class)->gerar(self::ANO, $gestor, 3);

        $this->assertSame(['CATEGORIAS', 'Mar'], $ss->getSheetNames());
        $cat = $this->linhas($ss, 'CATEGORIAS');
        $this->assertSame('Abastecimento', $cat[4][0]);
        $this->assertSame(1, (int) $cat[4][1]);
        $this->assertEqualsWithDelta(300, $cat[4][2], 0.001);
        $this->assertEqualsWithDelta(0.75, $cat[4][3], 0.001);
        $this->assertSame('Hospedagem', $cat[5][0]);
        $this->assertSame('TOTAL GERAL', $cat[6][0]);
        $this->assertEqualsWithDelta(400, $cat[6][2], 0.001);
        $this->assertStringNotContainsString('POSTO ABRIL', json_encode($this->linhas($ss, 'Mar'), JSON_UNESCAPED_UNICODE));
        $ss->disconnectWorksheets();

        Sanctum::actingAs($gestor);
        $resp = $this->get('/api/relatorio/faturamento?formato=xlsx&ano='.self::ANO.'&mes=3');
        $resp->assertOk();
        $this->assertStringContainsString('Relatorio_Faturamento_2026-03.xlsx', (string) $resp->headers->get('content-disposition'));
    }

    public function test_endpoint_entrega_o_xlsx_para_quem_ve_tudo_e_barra_colaborador(): void
    {
        $gestor = $this->pessoa('gestor', 'Gestora Ana');
        $contador = $this->pessoa('contabilidade', 'Contador Beto');
        $paulo = $this->pessoa('colaborador', 'Paulo Silva');
        $this->nota($paulo, ['razao_social' => 'HOTEL EMPRESA', 'valor' => 300], $gestor);

        foreach ([$gestor, $contador] as $quem) {
            Sanctum::actingAs($quem);
            $resp = $this->get('/api/relatorio/faturamento?formato=xlsx&ano='.self::ANO);
            $resp->assertOk();
            $this->assertStringContainsString('Planilha_Faturamento_2026.xlsx', (string) $resp->headers->get('content-disposition'));
            $ss = IOFactory::load($resp->baseResponse->getFile()->getPathname());
            $this->assertSame('RESUMO', $ss->getSheetNames()[0]);
            $ss->disconnectWorksheets();
        }

        /* o PDF continua o padrão quando não se pede formato */
        Sanctum::actingAs($gestor);
        $this->assertStringContainsString('.pdf', (string) $this->get('/api/relatorio/faturamento?ano='.self::ANO.'&mes=3')->headers->get('content-disposition'));

        Sanctum::actingAs($paulo);
        $this->get('/api/relatorio/faturamento?formato=xlsx&ano='.self::ANO)->assertForbidden();
    }
}
