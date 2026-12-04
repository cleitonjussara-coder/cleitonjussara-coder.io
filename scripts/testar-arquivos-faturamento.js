'use strict';
/* Pasta Faturamento em Arquivos (build 686, 01/12/2026; build 687, 03/12/2026): os totais da tela batem entre si e com a
   Planilha de Faturamento.
   - cartão do topo, linhas dos meses e "Total do ano" usam o total do servidor (notas menos as fora + folha, e as notas
     extras só com a chave "incluir notas extras" ligada);
   - a lista normal não mostra as notas extras: elas ficam no cartão "⭐ Notas extras", por categoria, com os arquivos;
   - o cartão "💼 Folha de pagamento (valores)" abre a folha por linhas (Gestor.abrirCustoFolha, pelo app);
   - a chave aparece na pasta, fica no aparelho e vai em todo download (extras=0|1);
   - dentro do mês, a nota fora fica na lista, riscada, com a etiqueta, e não soma; mês só com folha abre;
   - build 693: o ZIP leva SEMPRE os arquivos das notas extras (subpasta "Notas extras"): o "N anexos" do botão conta
     as extras com a chave desligada, e mês/ano só com extras mostra o botão do ZIP.
   Roda o svelte-arquivos.js compilado em jsdom.
     JSDOM_DIR=... node scripts/testar-arquivos-faturamento.js */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));
const JS = path.join(__dirname, '..', 'rda-rdm-app', 'js');
const fonte = (n) => fs.readFileSync(path.join(JS, n), 'utf8');
let falhas = 0;
const confere = (ok, texto) => {
  console.log(`${ok ? '  ok ' : 'FALHOU'} ${texto}`);
  if (!ok) falhas++;
};
const limpa = (t) =>
  String(t || '')
    .replace(/\s+/g, ' ')
    .trim();
const espera = (ms = 60) => new Promise((r) => setTimeout(r, ms));

/* Março = nota R$ 300 + nota FORA R$ 999 + extra R$ 1.200,25 + extra FORA R$ 50 + folha R$ 5.000,50; abril = só a folha.
   O servidor conta os arquivos de todas (qtd/com_anexo) e só soma a extra com extras=1. A extra FORA não tem anexo
   (extras.com_anexo separa): a pasta Faturamento não pode contá-la como "sem anexo". */
const RESUMO = (extras) => ({
  ano: 2026,
  colaboradores: [],
  faturamento: {
    qtd: 4,
    total: 9300.5 + (extras ? 1200.25 : 0),
    com_anexo: 3,
    folha: 9000.5,
    extras: { qtd: 2, total: 1200.25, com_anexo: 1 },
    com_extras: !!extras,
    fora_qtd: 2,
    fora_total: 1049,
    meses: [
      {
        mes: 3,
        qtd: 4,
        total: 5300.5 + (extras ? 1200.25 : 0),
        com_anexo: 3,
        folha: 5000.5,
        extras: { qtd: 2, total: 1200.25, com_anexo: 1 },
      },
      { mes: 4, qtd: 0, total: 4000, com_anexo: 0, folha: 4000, extras: { qtd: 0, total: 0 } },
    ],
  },
});
const n = (id, razao, valor, grupo, campos = {}) => ({
  id,
  razao_social: razao,
  valor,
  data: '2026-03-10',
  grupo,
  foto_path: id + '.jpg',
  ext: 'jpg',
  arquivo: id + '.jpg',
  fora: false,
  extra: false,
  ...campos,
});
const NOTAS = {
  3: [
    n('n1', 'HOTEL EMPRESA', 300, 'RDM · HOSPEDAGENS'),
    n('n2', 'HOTEL FORA', 999, 'RDM · HOSPEDAGENS', { fora: true }),
    n('x1', 'RESTAURANTE EXTRA', 1200.25, 'RDA ALIMENTAÇÃO', { extra: true }),
    n('x2', 'POSTO EXTRA FORA', 50, 'RDM · ABASTECIMENTO', {
      extra: true,
      fora: true,
      foto_path: null,
      ext: null,
      arquivo: null,
    }),
  ],
};

function montar(chave) {
  const dom = new JSDOM('<main id="app-content"></main>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const w = dom.window;
  if (chave) w.localStorage.setItem('fatIncluiExtras', '1');
  w.eval(`
    var esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    var brl = v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
  `);
  w.eval(fonte('fat-ajuste.js'));
  const log = [];
  const dep = {
    sb: {
      arquivos: {
        resumo: async (ano, extras) => {
          log.push(['resumo', extras]);
          return RESUMO(extras);
        },
        notas: async (uid, ano, mes, fat, extras) => {
          log.push(['notas', mes || null, extras]);
          return { notas: mes ? NOTAS[mes] || [] : Object.values(NOTAS).flat() };
        },
        zip: async (uid, ano, mes, fat, extras) => {
          log.push(['zip', mes || null, extras]);
          return new w.Blob(['x']);
        },
      },
      relatorio: {
        faturamento: async (ano, mes, formato, extras) => {
          log.push(['relatorio', mes || null, formato, extras]);
          return new w.Blob(['x']);
        },
      },
    },
    user: { id: 'g1', nome: 'Paulo' },
    esc: w.esc,
    brl: w.brl,
    fmtData: (d) => String(d).split('-').reverse().join('/'),
    filAno: 2026,
    MESES: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
    MESES_LONGO: [
      '',
      'Janeiro',
      'Fevereiro',
      'Março',
      'Abril',
      'Maio',
      'Junho',
      'Julho',
      'Agosto',
      'Setembro',
      'Outubro',
      'Novembro',
      'Dezembro',
    ],
    veEquipe: () => true,
    podeExcluir: () => true,
    toast: () => {},
    setLoading: () => {},
    voltarRodape: () => {},
    carregarAvatares: () => {},
    abrirCustoFolha: () => log.push(['folha']),
    verFotoCompartilhado: (nota) => log.push(['ver', nota.id]),
  };
  w.URL.createObjectURL = () => 'blob:x';
  w.URL.revokeObjectURL = () => {};
  w.eval(fonte('svelte-arquivos.js'));
  const el = w.document.getElementById('app-content');
  w.Arquivos.montar(el, dep);
  return { w, el, log };
}

(async () => {
  console.log('Pasta Faturamento com a chave desligada');
  {
    const { w, el, log } = montar();
    await espera();
    const tudo = () => limpa(el.textContent);
    confere(
      JSON.stringify(log[0]) === JSON.stringify(['resumo', 0]),
      `o resumo vai com extras=0 (${JSON.stringify(log[0])})`
    );
    confere(/2 notas · R\$ 9300,50/.test(tudo()), `cartão do topo sem as extras: "${tudo().slice(0, 120)}"`);
    confere(!/sem anexo/.test(tudo()), 'cartão do topo: a extra sem anexo não conta como "sem anexo"');

    w.Arquivos.abrirFaturamento();
    await espera();
    const kpiTotal = () => limpa(el.querySelector('.arq-kpi-total b')?.textContent);
    confere(kpiTotal() === 'R$ 9300,50', `Total do ano sem as extras: "${kpiTotal()}"`);
    const btZipAno = () => [...el.querySelectorAll('button')].find((b) => /Baixar ZIP do ano/.test(b.textContent));
    confere(
      /\(3 anexos \+ planilha\)/.test(limpa(btZipAno()?.textContent)),
      `ZIP do ano conta os anexos das extras mesmo com a chave desligada: "${limpa(btZipAno()?.textContent)}"`
    );
    confere(
      !/sem anexo/.test(tudo()),
      `ano da pasta: a extra sem anexo não conta ("${(tudo().match(/.{30}sem anexo/) || [''])[0]}")`
    );
    const incl = () => limpa(el.querySelector('.arq-incl')?.textContent);
    confere(
      /folha R\$ 9000,50/.test(incl()) && /notas extras R\$ 1200,25 não somam/.test(incl()),
      `linha do ano explica: "${incl()}"`
    );
    const folhaCard = el.querySelector('.arq-fat-folha');
    confere(
      !!folhaCard && /Folha de pagamento \(valores\)/.test(folhaCard.textContent),
      `cartão "Folha de pagamento (valores)": "${limpa(folhaCard?.textContent)}"`
    );
    folhaCard?.click();
    confere(
      log.some((x) => x[0] === 'folha'),
      'o cartão abre a folha por linhas'
    );
    const extrasCard = el.querySelector('.arq-fat-extras');
    confere(
      !!extrasCard && /Notas extras/.test(extrasCard.textContent) && /2 notas/.test(extrasCard.textContent),
      `cartão "⭐ Notas extras": "${limpa(extrasCard?.textContent)}"`
    );
    confere(
      !!extrasCard?.querySelector('.arq-off') && /1200,25/.test(extrasCard?.querySelector('.arq-off')?.textContent),
      'total das extras em cinza (não soma)'
    );
    const chave = () => el.querySelector('input.fx-chave');
    confere(!!chave() && !chave().checked, 'chave "incluir notas extras" na pasta, desligada');

    const abrirMeses = [...el.querySelectorAll('.arq-ver-meses')].find((b) => /Meses de/.test(b.textContent));
    abrirMeses?.click();
    await espera();
    const mesBt = (nome) =>
      [...el.querySelectorAll('.arq-mes')].find((b) => limpa(b.querySelector('.arq-mes-nome')?.textContent) === nome);
    confere(
      /2 notas/.test(mesBt('Mar')?.textContent) && /R\$ 5300,50/.test(mesBt('Mar')?.textContent),
      `linha de março sem as extras: "${limpa(mesBt('Mar')?.textContent)}"`
    );
    confere(!/sem anexo/.test(mesBt('Mar')?.textContent), 'linha de março: a extra sem anexo não conta');
    confere(
      /R\$ 4000,00/.test(mesBt('Abr')?.textContent) && !mesBt('Abr')?.disabled,
      `abril (só folha) abre: "${limpa(mesBt('Abr')?.textContent)}"`
    );

    w.Arquivos.abrirMes(3);
    await espera();
    confere(kpiTotal() === 'R$ 5300,50', `Total do mês de março = linha do mês: "${kpiTotal()}"`);
    confere(
      /folha R\$ 5000,50/.test(incl()) && /1 nota fora do faturamento \(R\$ 999,00\)/.test(incl()),
      `linha do mês explica: "${incl()}"`
    );
    confere(!/RESTAURANTE EXTRA|POSTO EXTRA/.test(tudo()), 'a lista normal não mostra as notas extras');
    const cats = [...el.querySelectorAll('.arq-cat-nome')].map((e) => limpa(e.textContent)).join(' | ');
    confere(!/ALIMENTA/.test(cats), `categorias só das notas normais (${cats})`);
    /* build 696 (pedido do Paulo): folha e notas extras do mês como cartões de categoria, depois das notas */
    confere(
      /HOSPEDAGENS.*FOLHA DE PAGAMENTO.*NOTAS EXTRAS/.test(cats) && /não somam \(chave desligada\)/.test(cats),
      `março traz os cartões da folha e das extras (${cats})`
    );
    const cat = limpa(el.querySelector('.arq-cat-val')?.textContent);
    confere(cat === 'R$ 300,00', `categoria soma só a nota que conta: "${cat}"`);
    el.querySelector('.arq-cat-hd')?.click();
    await espera();
    const fora = [...el.querySelectorAll('.arq-lin-abrir')].find((b) => /HOTEL FORA/.test(b.textContent));
    confere(
      !!fora && fora.classList.contains('arq-lin-fora') && /fora do faturamento/.test(fora.textContent),
      'nota fora continua na lista, riscada e com a etiqueta'
    );

    confere(
      /\(3 anexos \+ planilha\)/.test(limpa(el.querySelector('.arq-bt-zip')?.textContent)),
      `ZIP do mês conta o anexo da extra (a extra fora não tem arquivo): "${limpa(el.querySelector('.arq-bt-zip')?.textContent)}"`
    );

    console.log('Downloads levam a chave');
    log.length = 0;
    el.querySelector('.arq-bt-zip')?.click();
    await espera();
    confere(
      JSON.stringify(log.find((x) => x[0] === 'zip')) === JSON.stringify(['zip', 3, 0]),
      'ZIP do mês com extras=0'
    );
    [...el.querySelectorAll('button')].find((b) => /Relatório PDF/.test(b.textContent))?.click();
    await espera();
    confere(
      JSON.stringify(log.find((x) => x[0] === 'relatorio')) === JSON.stringify(['relatorio', 3, 'pdf', 0]),
      'PDF do mês com extras=0'
    );

    console.log('Pasta Notas extras');
    w.Arquivos.voltarMeses();
    await espera();
    el.querySelector('.arq-fat-extras')?.click();
    await espera();
    confere(/Notas extras/.test(limpa(el.querySelector('.arq-titulo')?.textContent)), 'abre a pasta Notas extras');
    confere(
      /RESTAURANTE EXTRA/.test(tudo()) && /POSTO EXTRA FORA/.test(tudo()) && !/HOTEL EMPRESA/.test(tudo()),
      'lista só as notas extras'
    );
    const grupos = [...el.querySelectorAll('.arq-grupo-hd')].map((g) => limpa(g.textContent)).join(' | ');
    confere(/ALIMENTA/.test(grupos) && /ABASTECIMENTO/.test(grupos), `por categoria (${grupos})`);
    const foraX = [...el.querySelectorAll('.arq-lin-abrir')].find((b) => /POSTO EXTRA FORA/.test(b.textContent));
    confere(!!foraX && foraX.classList.contains('arq-lin-fora'), 'extra marcada fora aparece riscada');
    const tot = el.querySelector('.arq-extras-total');
    confere(
      !!tot && tot.classList.contains('arq-off') && /1200,25/.test(tot.textContent) && /não soma/.test(tot.textContent),
      `total das extras em cinza: "${limpa(tot?.textContent)}"`
    );
    [...el.querySelectorAll('.arq-lin-abrir')].find((b) => /RESTAURANTE EXTRA/.test(b.textContent))?.click();
    confere(
      log.some((x) => x[0] === 'ver' && x[1] === 'x1'),
      'o arquivo da extra abre (baixável)'
    );

    console.log('Ligar a chave na pasta');
    log.length = 0;
    w.Arquivos.voltarMeses();
    await espera();
    chave().checked = true;
    chave().dispatchEvent(new w.Event('change', { bubbles: true }));
    await espera();
    confere(w.FatExtras.ligado() && w.localStorage.getItem('fatIncluiExtras') === '1', 'grava no aparelho');
    confere(
      log.some((x) => x[0] === 'resumo' && x[1] === 1),
      'busca o resumo de novo com extras=1'
    );
    confere(kpiTotal() === 'R$ 10500,75', `Total do ano com as extras: "${kpiTotal()}"`);
    confere(
      !el.querySelector('.arq-fat-extras .arq-off') && /inclui/.test(incl()) && /notas extras R\$ 1200,25/.test(incl()),
      `extras somando: "${incl()}"`
    );
    [...el.querySelectorAll('button')].find((b) => /Planilha de Faturamento/.test(b.textContent))?.click();
    await espera();
    confere(
      JSON.stringify(log.find((x) => x[0] === 'relatorio')) === JSON.stringify(['relatorio', null, 'xlsx', 1]),
      'planilha do ano com extras=1'
    );

    w.Arquivos.abrirMes(4);
    await espera();
    confere(kpiTotal() === 'R$ 4000,00', `abril só com folha mostra o total: "${kpiTotal()}"`);
    confere(/inclui folha R\$ 4000,00/.test(incl()), `abril explica: "${incl()}"`);
    /* build 696: mês só com folha mostra o cartão da folha no lugar de "Nenhuma nota neste mês" */
    const catsAbril = [...el.querySelectorAll('.arq-cat')].map((c) => limpa(c.textContent)).join(' | ');
    confere(
      /FOLHA DE PAGAMENTO/.test(catsAbril) && /R\$ 4000,00/.test(catsAbril) && !/Nenhuma nota neste mês/.test(tudo()),
      `abril mostra o cartão da folha: "${catsAbril}"`
    );
  }

  console.log('Aparelho com a chave ligada');
  {
    const { el, log } = montar(true);
    await espera();
    confere(JSON.stringify(log[0]) === JSON.stringify(['resumo', 1]), 'abre já com extras=1');
    confere(/2 notas · R\$ 10500,75/.test(limpa(el.textContent)), 'cartão do topo com as extras');
  }

  console.log('Ano só com a folha');
  {
    const soFolha = {
      ano: 2026,
      colaboradores: [],
      faturamento: {
        qtd: 0,
        total: 4000,
        com_anexo: 0,
        folha: 4000,
        extras: { qtd: 0, total: 0 },
        fora_qtd: 0,
        fora_total: 0,
        meses: [{ mes: 4, qtd: 0, total: 4000, com_anexo: 0, folha: 4000, extras: { qtd: 0, total: 0 } }],
      },
    };
    const outro = montarCom(soFolha);
    await espera();
    confere(
      !/sem notas em 2026/.test(limpa(outro.el.textContent)) &&
        /0 notas · R\$ 4000,00/.test(limpa(outro.el.textContent)),
      'cartão do topo mostra o total, não "sem notas"'
    );
    outro.w.Arquivos.abrirFaturamento();
    await espera();
    confere(
      limpa(outro.el.querySelector('.arq-kpi-total b')?.textContent) === 'R$ 4000,00',
      'Total do ano aparece mesmo sem nota'
    );
    confere(
      !outro.el.querySelector('.arq-fat-extras .arq-off') &&
        /nenhuma/i.test(limpa(outro.el.querySelector('.arq-fat-extras')?.textContent)),
      'cartão Notas extras sem extras no ano'
    );
  }

  console.log('Ano só com notas extras (build 693)');
  {
    const soExtras = {
      ano: 2026,
      colaboradores: [],
      faturamento: {
        qtd: 1,
        total: 0,
        com_anexo: 1,
        folha: 0,
        extras: { qtd: 1, total: 80, com_anexo: 1 },
        fora_qtd: 0,
        fora_total: 0,
        meses: [{ mes: 5, qtd: 1, total: 0, com_anexo: 1, folha: 0, extras: { qtd: 1, total: 80, com_anexo: 1 } }],
      },
    };
    const maio = [n('x9', 'EXTRA MAIO', 80, 'RDM · ABASTECIMENTO', { extra: true, data: '2026-05-10' })];
    const outro = montarCom(soExtras, async (uid, ano, mes) => ({ notas: !mes || mes === 5 ? maio : [] }));
    await espera();
    outro.w.Arquivos.abrirFaturamento();
    await espera();
    const zipAno = [...outro.el.querySelectorAll('button')].find((b) => /Baixar ZIP do ano/.test(b.textContent));
    confere(
      /\(1 anexo \+ planilha\)/.test(limpa(zipAno?.textContent)),
      `ano só com extras tem o ZIP: "${limpa(zipAno?.textContent)}"`
    );
    outro.w.Arquivos.abrirMes(5);
    await espera();
    const zipMes = outro.el.querySelector('.arq-bt-zip');
    confere(
      /\(1 anexo \+ planilha\)/.test(limpa(zipMes?.textContent)),
      `mês só com extra tem o ZIP: "${limpa(zipMes?.textContent)}"`
    );
    confere(!/EXTRA MAIO/.test(limpa(outro.el.textContent)), 'a lista normal do mês continua sem a extra');
  }

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

/* uma pasta com outro resumo fixo (ano só com folha) */
function montarCom(resumo, notas = async () => ({ notas: [] })) {
  const dom = new JSDOM('<main id="app-content"></main>', {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'http://localhost/',
  });
  const w = dom.window;
  w.eval(`
    var esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    var brl = v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
  `);
  w.eval(fonte('fat-ajuste.js'));
  const dep = {
    sb: { arquivos: { resumo: async () => resumo, notas } },
    user: { id: 'g1', nome: 'Paulo' },
    esc: w.esc,
    brl: w.brl,
    fmtData: (d) => d,
    filAno: 2026,
    MESES: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'],
    MESES_LONGO: [
      '',
      'Janeiro',
      'Fevereiro',
      'Março',
      'Abril',
      'Maio',
      'Junho',
      'Julho',
      'Agosto',
      'Setembro',
      'Outubro',
      'Novembro',
      'Dezembro',
    ],
    veEquipe: () => true,
    podeExcluir: () => true,
    toast: () => {},
    setLoading: () => {},
    voltarRodape: () => {},
    carregarAvatares: () => {},
  };
  w.eval(fonte('svelte-arquivos.js'));
  const el = w.document.getElementById('app-content');
  w.Arquivos.montar(el, dep);
  return { w, el };
}
