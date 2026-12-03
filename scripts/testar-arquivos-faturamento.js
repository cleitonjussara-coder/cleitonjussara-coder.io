'use strict';
/* Pasta Faturamento em Arquivos (build 686, 01/12/2026): os totais da tela batem entre si e com a Planilha de Faturamento.
   - cartão do topo, linhas dos meses e "Total do ano" usam o total do servidor (notas menos as fora + folha + notas extras);
   - dentro do mês, "Total do mês" é o mesmo da linha do mês; a nota fora fica na lista, riscada, com a etiqueta, e não soma;
   - mês só com folha abre e mostra o total; ano só com folha não diz "sem notas".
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

/* O cenário da revisão: março = nota R$ 300 + nota FORA R$ 999 + folha R$ 5.000,50 + extra R$ 1.200,25; abril = só a folha. */
const RESUMO = {
  ano: 2026,
  colaboradores: [],
  faturamento: {
    qtd: 2,
    total: 10500.75,
    com_anexo: 2,
    folha: 9000.5,
    extras: 1200.25,
    fora_qtd: 1,
    fora_total: 999,
    meses: [
      { mes: 3, qtd: 2, total: 6500.75, com_anexo: 2, folha: 5000.5, extras: 1200.25 },
      { mes: 4, qtd: 0, total: 4000, com_anexo: 0, folha: 4000, extras: 0 },
    ],
  },
};
const NOTAS = {
  3: [
    {
      id: 'n1',
      razao_social: 'HOTEL EMPRESA',
      valor: 300,
      data: '2026-03-10',
      grupo: 'RDM · HOSPEDAGENS',
      foto_path: 'a.jpg',
      ext: 'jpg',
      fora: false,
    },
    {
      id: 'n2',
      razao_social: 'HOTEL FORA',
      valor: 999,
      data: '2026-03-10',
      grupo: 'RDM · HOSPEDAGENS',
      foto_path: 'f.jpg',
      ext: 'jpg',
      fora: true,
    },
  ],
};

function montar(resumo) {
  const dom = new JSDOM('<main id="app-content"></main>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.eval(`
    var esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    var brl = v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
  `);
  const dep = {
    sb: {
      arquivos: {
        resumo: async () => resumo,
        notas: async (uid, ano, mes) => ({ notas: mes ? NOTAS[mes] || [] : Object.values(NOTAS).flat() }),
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
  };
  w.eval(fonte('svelte-arquivos.js'));
  const el = w.document.getElementById('app-content');
  w.Arquivos.montar(el, dep);
  return { w, el };
}

(async () => {
  console.log('Pasta Faturamento: folha, notas extras e notas fora');
  {
    const { w, el } = montar(RESUMO);
    await espera();
    const tudo = () => limpa(el.textContent);
    confere(/2 notas · R\$ 10500,75/.test(tudo()), 'cartão do topo: 2 notas · R$ 10500,75');

    w.Arquivos.abrirFaturamento();
    await espera();
    const kpiTotal = () => limpa(el.querySelector('.arq-kpi-total b')?.textContent);
    confere(kpiTotal() === 'R$ 10500,75', `Total do ano: "${kpiTotal()}"`);
    const incl = () => limpa(el.querySelector('.arq-incl')?.textContent);
    confere(
      /folha R\$ 9000,50/.test(incl()) &&
        /notas extras R\$ 1200,25/.test(incl()) &&
        /1 nota fora do faturamento \(R\$ 999,00\)/.test(incl()),
      `linha do ano explica: "${incl()}"`
    );
    const abrirMeses = [...el.querySelectorAll('.arq-ver-meses')].find((b) => /Meses de/.test(b.textContent));
    abrirMeses?.click();
    await espera();
    const mesBt = (nome) =>
      [...el.querySelectorAll('.arq-mes')].find((b) => limpa(b.querySelector('.arq-mes-nome')?.textContent) === nome);
    confere(/R\$ 6500,75/.test(mesBt('Mar')?.textContent), `linha de março: "${limpa(mesBt('Mar')?.textContent)}"`);
    confere(
      /R\$ 4000,00/.test(mesBt('Abr')?.textContent) && !mesBt('Abr')?.disabled,
      `abril (só folha) abre: "${limpa(mesBt('Abr')?.textContent)}"`
    );

    w.Arquivos.abrirMes(3);
    await espera();
    confere(kpiTotal() === 'R$ 6500,75', `Total do mês de março = linha do mês: "${kpiTotal()}"`);
    confere(
      /folha R\$ 5000,50/.test(incl()) &&
        /notas extras R\$ 1200,25/.test(incl()) &&
        /1 nota fora do faturamento \(R\$ 999,00\)/.test(incl()),
      `linha do mês explica: "${incl()}"`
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
    const dentro = [...el.querySelectorAll('.arq-lin-abrir')].find((b) => /HOTEL EMPRESA/.test(b.textContent));
    confere(!!dentro && !dentro.classList.contains('arq-lin-fora'), 'nota que conta não leva a marca');
    const graf = [...el.querySelectorAll('.arq-ver-meses')].find((b) => /Gráficos/.test(b.textContent));
    confere(
      /só das notas/.test(graf?.textContent || ''),
      `gráficos avisam que são só das notas: "${limpa(graf?.textContent)}"`
    );
    graf?.click();
    await espera();
    const cards = [...el.querySelectorAll('.arq-g-card')].map((c) => limpa(c.textContent)).join(' | ');
    confere(
      !!cards && /300,00/.test(cards) && !/999,00/.test(cards) && !/1299,00/.test(cards),
      `gráficos não somam a nota fora: "${cards.slice(0, 160)}…"`
    );

    w.Arquivos.abrirMes(4);
    await espera();
    confere(kpiTotal() === 'R$ 4000,00', `abril só com folha mostra o total: "${kpiTotal()}"`);
    confere(/inclui folha R\$ 4000,00/.test(incl()), `abril explica: "${incl()}"`);
    confere(/Nenhuma nota neste mês/.test(tudo()), 'abril avisa que não há nota (arquivo) no mês');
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
        extras: 0,
        fora_qtd: 0,
        fora_total: 0,
        meses: [{ mes: 4, qtd: 0, total: 4000, com_anexo: 0, folha: 4000, extras: 0 }],
      },
    };
    const { w, el } = montar(soFolha);
    await espera();
    confere(
      !/sem notas em 2026/.test(limpa(el.textContent)) && /0 notas · R\$ 4000,00/.test(limpa(el.textContent)),
      'cartão do topo mostra o total, não "sem notas"'
    );
    w.Arquivos.abrirFaturamento();
    await espera();
    confere(
      limpa(el.querySelector('.arq-kpi-total b')?.textContent) === 'R$ 4000,00',
      'Total do ano aparece mesmo sem nota'
    );
  }

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
