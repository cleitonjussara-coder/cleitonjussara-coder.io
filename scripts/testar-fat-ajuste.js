#!/usr/bin/env node
// Faturamento do Resumo da Equipe (build 686, 01/12/2026): notas (menos as marcadas "fora") + total da folha + notas extras
// marcadas para somar; tela "Ajustar" (fat-ajuste.js) que escolhe quais notas contam.
//   node scripts/testar-fat-ajuste.js
// Roda gestor.js, custo-folha.js, notas-extras.js e fat-ajuste.js de verdade com jsdom. Sai com código 1 se algum caso falhar.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const JS = path.join(__dirname, '..', 'rda-rdm-app', 'js');
const ler = (f) => fs.readFileSync(path.join(JS, f), 'utf8');
const fonteApp = ler('app.js');
const fonteCategorias = fonteApp
  .slice(fonteApp.indexOf('const CATEGORIAS_CV = ['), fonteApp.indexOf('/* ─── Resumo de gastos e saldo devedor'))
  .replace(/^const /gm, 'var ');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const dom = new JSDOM('<main id="app-content"></main>', { runScripts: 'dangerously' });
const w = dom.window;
w.eval(`
  var MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  var FusoBR = { partes: () => ({ mes: 5, ano: 2026, dia: 15 }), data: d => d };
  var brl = v => 'R$ ' + Number(v || 0).toFixed(2);
  var chipDelta = (a, b) => '<span class="dl">' + a.toFixed(2) + '|' + b.toFixed(2) + '</span>';
  var avisos = []; var toast = m => avisos.push(m);
  var mudarMesEquipe = () => {}; var mudarAnoEquipe = () => {};
  var equipePorId = {}, notas = [], notasEquipe = [];
  var setLoading = () => {}; var $ = id => document.getElementById(id); var fmtData = d => String(d || '');
  var _ehGestorOuAdmin = () => true; var currentUser = { id: 'g1', role: 'gestor', nome: 'Gestor' };
`);
w.eval(fonteCategorias);
w.eval(ler('custo-folha.js'));
w.eval(ler('notas-extras.js'));
w.eval(ler('fat-ajuste.js'));
w.eval(ler('gestor.js') + ';window.Gestor = Gestor;');
const G = w.Gestor;

const u = (id, nome, extra = {}) => ({
  id,
  nome,
  email: id + '@x.com',
  role: 'colaborador',
  regime: 'rdm_rda',
  ativo: true,
  ...extra,
});
const colabs = [u('a', 'Ana'), u('b', 'Bia'), u('g1', 'Gestor', { role: 'gestor' })];
const nota = (id, user_id, mes, valor, subtipo, pagamento = null, extra = {}) => ({
  id,
  user_id,
  mes,
  ano: 2026,
  tipo: 'RDM',
  subtipo,
  valor,
  pagamento,
  foto_path: 'f',
  deleted: false,
  data: `2026-${String(mes).padStart(2, '0')}-10`,
  ...extra,
});
const todas = [
  nota('n1', 'a', 3, 100, 'Abastecimento'),
  nota('n2', 'a', 3, 40, 'Abastecimento', 'empresa', { razao_social: '<img src=x onerror=alert(1)>Posto' }),
  nota('n3', 'b', 3, 200, 'Alimentação'),
  nota('n4', 'a', 2, 80, 'Abastecimento'),
];
const nx = (id, data, categoria, valor, soma) => ({
  id,
  data,
  mes: Number(data.slice(5, 7)),
  descricao: 'Extra ' + id,
  categoria,
  valor,
  soma_faturamento: soma,
});

let folha = [
  { mes: 3, valor: 1500 },
  { mes: 2, valor: 1600.5 },
];
let extras = [
  nx(1, '2026-03-05', 'alimentacao', 50, true),
  nx(2, '2026-03-08', 'outros', 70, false),
  nx(3, '2026-02-10', 'outros', 30, true),
];
let fora = ['n3', 'apagada-depois']; // a segunda nota foi apagada depois de marcada
let falhaFora = false,
  falhaExtras = false;
const chamadas = [];
const sb = {
  notas: {
    list: async (f) =>
      todas.filter(
        (n) => (!f.ano || n.ano === f.ano) && (!f.mes || n.mes === f.mes) && (!f.user_id || n.user_id === f.user_id)
      ),
  },
  repasses: { list: async () => [] },
  colaboradores: { listTodos: async () => colabs, get: async (id) => colabs.find((c) => c.id === id) },
  folhaLancamentos: {
    ano: async (ano) => ({
      lancamentos: ano === 2026 ? folha.map((x) => ({ id: 'f' + x.mes, ano, descricao: null, ...x })) : [],
    }),
  },
  notasExtras: {
    ano: async (ano) => {
      if (falhaExtras) throw new Error('sem servidor');
      return extras.filter((n) => n.data.startsWith(String(ano))).map((n) => ({ ...n }));
    },
    soma: async (ids, soma) => {
      chamadas.push(['soma', [...ids], soma]);
      extras = extras.map((n) => (ids.includes(n.id) ? { ...n, soma_faturamento: soma } : n));
      return extras.map((n) => ({ ...n }));
    },
  },
  faturamentoFora: {
    lista: async () => {
      if (falhaFora) throw new Error('sem servidor');
      return { ids: [...fora] };
    },
    marcar: async (ids, marcar) => {
      chamadas.push(['fora', [...ids], marcar]);
      fora = marcar ? [...new Set([...fora, ...ids])] : fora.filter((id) => !ids.includes(id));
      return { ids: [...fora] };
    },
  },
};
const el = w.document.getElementById('app-content');
const gestor = { id: 'g1', role: 'gestor', nome: 'Gestor' };
const carregar = (mes = 3) => G.renderDashboard(el, sb, gestor, () => {}, { mes, ano: 2026 });
const dinheiro = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const texto = () => el.textContent.replace(/\s+/g, ' ');
const hero = () => el.querySelector('.db-hero-val').textContent.trim();
const espera = () => new Promise((r) => setTimeout(r, 20));
const valorDe = (t) => {
  const m = String(t).match(/R\$\s*([\d.,]+)/);
  return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : NaN;
};
const somaCats = () =>
  [...el.querySelectorAll('.eqp-cat .eqp-cat-l b')].reduce((a, b) => a + valorDe(b.textContent), 0);
const somaRank = () => [...el.querySelectorAll('.db-rank-val')].reduce((a, b) => a + valorDe(b.textContent), 0);
const perto = (a, b) => Math.abs(a - b) < 0.005;
const linhas = () => [...el.querySelectorAll('.fa-item')];
const marcadas = () =>
  linhas()
    .filter((l) => l.querySelector('input.fa-sel').checked)
    .map((l) => l.dataset.id);
const mudar = (sel, v) => {
  const i = el.querySelector(sel);
  if (i.type === 'checkbox') i.checked = v;
  else i.value = v;
  i.dispatchEvent(new w.Event(i.tagName === 'SELECT' || i.type === 'checkbox' ? 'change' : 'input', { bubbles: true }));
};

(async () => {
  console.log('Total do Resumo');
  await carregar();
  // notas 100 + 40 + 200, menos a n3 (fora) = 140; folha 1500; extra 1 (soma) 50; extra 2 (não soma) fica de fora
  confere(hero() === dinheiro(140 + 1500 + 50), `total = notas − fora + folha + extras que somam (${hero()})`);
  confere(
    el.querySelector('.cf-parcela:not(.nx-parcela) b')?.textContent === dinheiro(1500),
    'parcela da folha separada'
  );
  confere(
    el.querySelector('.nx-parcela b')?.textContent === dinheiro(50),
    'parcela das notas extras separada (só a que soma)'
  );
  confere(
    el.querySelector('.fat-fora-txt')?.textContent === `1 nota fora do faturamento (${dinheiro(200)})`,
    'cartão mostra a nota fora e o valor dela (a apagada não conta)'
  );
  confere(!!el.querySelector('.fat-ajustar'), 'botão Ajustar');
  confere(perto(somaCats(), 1690), `Por categoria fecha com o total (${somaCats()})`);
  confere(perto(somaRank(), 140), `ranking soma só as notas que contam (${somaRank()})`);
  confere(
    ![...el.querySelectorAll('.db-rank-name')].some((e) => e.textContent.includes('Bia')),
    'quem só tem nota fora não entra no ranking'
  );
  confere(!el.querySelector('img'), 'nada interpolado vira HTML');

  console.log('Filtros');
  G.eqFiltro('cat', 'alimentacao');
  confere(
    hero() === dinheiro(50),
    `categoria Alimentação: nota fora sai, extra da categoria entra, folha sai (${hero()})`
  );
  const alim = [...el.querySelectorAll('.eqp-cat')].find((b) => b.textContent.includes('Alimentação'));
  confere(alim && valorDe(alim.querySelector('b').textContent) === 50, 'linha da categoria bate com o total filtrado');
  confere(
    !el.querySelector('.cf-parcela:not(.nx-parcela)') &&
      el.querySelector('.nx-parcela b')?.textContent === dinheiro(50),
    'categoria: sem a parcela da folha, com a da extra da categoria'
  );
  G.eqLimpar();
  G.eqFiltro('cat', 'abastecimento');
  confere(
    hero() === dinheiro(140) && !el.querySelector('.nx-parcela'),
    `categoria Abastecimento: só as notas (${hero()})`
  );
  G.eqLimpar();
  G.eqFiltro('colab', 'a');
  confere(
    hero() === dinheiro(140) && !el.querySelector('.cf-parcela') && !el.querySelector('.nx-parcela'),
    `filtro de pessoa: folha e extras ficam fora (${hero()})`
  );
  confere(perto(somaCats(), 140), 'categorias com filtro de pessoa batem com o total');
  G.eqLimpar();
  G.eqFiltro('reg', 'cv');
  confere(hero() === dinheiro(0) && !el.querySelector('.cf-parcela'), 'filtro de regime: folha fora');
  G.eqLimpar();
  G.eqFiltro('pag', 'colab');
  confere(
    hero() === dinheiro(100) && !el.querySelector('.nx-parcela'),
    `Colaboradores: sem folha e sem extras (${hero()})`
  );
  G.eqLimpar();
  G.eqFiltro('modo', 'anual');
  confere(hero() === dinheiro(220 + 3100.5 + 80), `ano: notas − fora + folhas + extras que somam (${hero()})`);
  confere(perto(somaCats(), 220 + 3100.5 + 80), 'ano: categorias fecham com o total');
  G.eqFiltro('modo', 'mensal');

  console.log('Mês sem folha');
  await carregar(4);
  confere(hero() === dinheiro(0) && !texto().includes('NaN'), `mês vazio mostra 0 e nunca NaN (${hero()})`);
  confere(!texto().includes('nota fora do faturamento'), 'sem nota fora, sem a frase');
  await carregar();

  console.log('Notas extras no fechamento');
  const caixa = (id) => el.querySelector(`input.fat-nx[data-id="${id}"]`);
  confere(
    caixa(1)?.checked === true && caixa(2)?.checked === false && !caixa(3),
    'lista as extras do mês com a marca de soma'
  );
  caixa(2).checked = true;
  caixa(2).dispatchEvent(new w.Event('change', { bubbles: true }));
  await espera();
  confere(JSON.stringify(chamadas.pop()) === JSON.stringify(['soma', [2], true]), 'marcar manda soma([id], true)');
  confere(hero() === dinheiro(140 + 1500 + 120), `extra marcada entra no total (${hero()})`);
  el.querySelector('.fat-nx-nenhuma').click();
  await espera();
  confere(JSON.stringify(chamadas.pop()) === JSON.stringify(['soma', [1, 2], false]), 'desmarcar todas em lote');
  confere(hero() === dinheiro(140 + 1500), `sem extras somando (${hero()})`);
  caixa(1).checked = true;
  caixa(1).dispatchEvent(new w.Event('change', { bubbles: true }));
  await espera();
  chamadas.length = 0;

  console.log('Tela Ajustar');
  el.querySelector('.fat-ajustar').click();
  confere(linhas().length === 3, 'lista as 3 notas do mês');
  confere(el.querySelector('.fa-item[data-id="n3"]').classList.contains('fa-fora'), 'nota fora aparece riscada');
  confere(!el.querySelector('img'), 'razão social com HTML aparece escapada');
  mudar('select.fa-pessoa', 'a');
  confere(linhas().length === 2, 'filtro por pessoa');
  el.querySelector('.fa-todas').click();
  confere(marcadas().join() === 'n1,n2', 'selecionar todas do filtro marca só as visíveis');
  confere(el.querySelector('.fa-tirar').textContent.includes('(2)'), 'botão Tirar mostra quantas');
  el.querySelector('.fa-tirar').click();
  await espera();
  confere(
    JSON.stringify(chamadas.pop()) === JSON.stringify(['fora', ['n1', 'n2'], true]),
    'grava só as selecionadas e visíveis'
  );
  mudar('select.fa-pessoa', '');
  mudar('input.fa-sofora', true);
  confere(
    linhas().length === 3 && linhas().every((l) => l.classList.contains('fa-fora')),
    '"só as de fora" mostra as 3'
  );
  mudar('input.fa-sofora', false);
  mudar('input.fa-busca', 'bia');
  confere(linhas().length === 1 && linhas()[0].dataset.id === 'n3', 'busca por texto (nome)');
  el.querySelector('.fa-todas').click();
  el.querySelector('.fa-por').click();
  await espera();
  confere(JSON.stringify(chamadas.pop()) === JSON.stringify(['fora', ['n3'], false]), 'pôr de volta');
  el.querySelector('.fa-voltar').click();
  confere(hero() === dinheiro(200 + 1500 + 50), `depois de salvar o Resumo recalcula (${hero()})`);
  confere(texto().includes('2 notas fora do faturamento'), 'contagem nova');

  console.log('Lotes de até 500');
  const muitas = Array.from({ length: 1201 }, (_, i) => ({ id: 'm' + i, user_id: 'a', valor: 1, data: '2026-03-01' }));
  const lotes = [];
  let salvo = null;
  const el2 = w.document.createElement('div');
  w.document.body.appendChild(el2);
  w.FatAjuste.desenhar({
    el: el2,
    cabecalho: '',
    mes: 3,
    ano: 2026,
    notas: muitas,
    fora: new w.Set(),
    nomeDe: () => 'Ana',
    categoriaDe: () => ({ chave: 'outros', rotulo: 'Outros' }),
    sb: {
      faturamentoFora: {
        marcar: async (ids, f) => {
          lotes.push(ids.length);
          return { ids: f ? ids : [] };
        },
      },
    },
    aoSalvar: (ids) => {
      salvo = ids;
    },
    aoVoltar: () => {},
  });
  el2.querySelector('.fa-todas').click();
  el2.querySelector('.fa-tirar').click();
  await espera();
  await espera();
  confere(lotes.join() === '500,500,201' && salvo !== null, `manda em lotes de 500 (${lotes.join()})`);
  el2.remove();

  console.log('Nota sem colaborador não se confunde com "Todas as pessoas"');
  {
    const el3 = w.document.createElement('div');
    w.document.body.appendChild(el3);
    const sem = [
      { id: 's1', user_id: '', valor: 10, data: '2026-03-01' },
      { id: 's2', user_id: 'a', valor: 20, data: '2026-03-02' },
    ];
    w.FatAjuste.desenhar({
      el: el3,
      cabecalho: '',
      mes: 3,
      ano: 2026,
      notas: sem,
      fora: new w.Set(),
      nomeDe: (id) => (id ? 'Ana' : ''),
      categoriaDe: () => ({ chave: 'outros', rotulo: 'Outros' }),
      sb: { faturamentoFora: { marcar: async () => ({ ids: [] }) } },
      aoSalvar: () => {},
      aoVoltar: () => {},
    });
    const sel = el3.querySelector('select.fa-pessoa');
    const valores = [...sel.options].map((o) => o.value);
    confere(
      valores.filter((v) => v === '').length === 1 && valores.includes('__sem__'),
      'opção própria para o faturamento geral (' + valores.join('|') + ')'
    );
    sel.value = '__sem__';
    sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    const ids = [...el3.querySelectorAll('.fa-item')].map((l) => l.dataset.id);
    confere(ids.join() === 's1', 'filtrar o faturamento geral mostra só a nota sem colaborador (' + ids.join() + ')');
    sel.value = '';
    sel.dispatchEvent(new w.Event('change', { bubbles: true }));
    confere(el3.querySelectorAll('.fa-item').length === 2, 'Todas as pessoas mostra as duas');
    el3.remove();
  }

  console.log('Aba Pessoas: nota fora continua gasto da pessoa');
  fora = ['n1', 'n3']; // Ana: n1 R$ 100 (dela) fora, n2 R$ 40 pago pela empresa (faturamento 40); Bia: n3 R$ 200 fora (faturamento 0): pelo gasto Bia vem antes, pelo faturamento seria a Ana
  await carregar();
  G.eqAba('pessoas');
  const ana = el.querySelector('.colab-card[data-uid="a"]');
  confere(
    ana.querySelector('.eqp-gasto b').textContent === dinheiro(100),
    `número grande é o gasto da Ana (${ana.querySelector('.eqp-gasto b').textContent})`
  );
  confere(ana.querySelector('.eqp-gasto .colab-resumo').textContent.startsWith('2 notas'), 'conta as 2 notas');
  confere(
    ana.querySelector('.eqp-empresa').textContent.includes('faturamento ' + dinheiro(40)),
    `faturamento sem a nota fora (${ana.querySelector('.eqp-empresa').textContent})`
  );
  const prev = [...ana.querySelectorAll('.colab-previa .colab-resumo')].find((d) =>
    d.textContent.includes('Faturamento')
  );
  confere(
    prev && prev.querySelector('b').textContent === dinheiro(40),
    `prévia 🧮 Faturamento = ${prev?.querySelector('b').textContent}`
  );
  const ordem = [...el.querySelectorAll('.colab-list > .colab-card[data-uid]')].map((c) => c.dataset.uid);
  confere(
    ordem.indexOf('b') >= 0 && ordem.indexOf('b') < ordem.indexOf('a'),
    'Maior gasto ordena pelo gasto, não pelo faturamento (Bia gasto 200 e faturamento 0 antes de Ana gasto 100 e faturamento 40)'
  );
  G.eqAba('resumo');

  console.log('Valor com 3 casas não é arredondado nas somas');
  {
    const antes = todas.length;
    fora = [];
    todas.push(nota('t1', 'a', 3, 10.004, 'Abastecimento'), nota('t2', 'a', 3, 10.004, 'Abastecimento'));
    await carregar();
    const linha = [...el.querySelectorAll('.eqp-cat')].find((b) => b.textContent.includes('Abastecimento'));
    confere(
      !!linha && linha.querySelector('.eqp-cat-l b').textContent.includes(dinheiro(100 + 40 + 20.008)),
      'linha da categoria soma sem arredondar cada parcela (' +
        (linha && linha.querySelector('.eqp-cat-l b').textContent) +
        ')'
    );
    confere(
      hero() === dinheiro(100 + 40 + 20.008 + 200 + 1500 + 50),
      'total soma as mesmas parcelas sem arredondar (' + hero() + ')'
    );
    todas.length = antes;
  }

  console.log('Falha ao carregar');
  G.reset();
  falhaFora = true;
  falhaExtras = true;
  await carregar();
  confere(
    texto().includes('notas fora do faturamento não carregaram') && texto().includes('notas extras não carregaram'),
    'avisa o que não carregou'
  );
  confere(!el.querySelector('.fat-ajustar') && !el.querySelector('input.fat-nx'), 'não deixa editar o que não viu');
  confere(hero() === dinheiro(340 + 1500), `total sem a marca de fora e sem extras (${hero()})`);
  G.abrirFatAjuste?.();
  confere(!el.querySelector('.fa-item'), 'tela Ajustar não abre sem a lista de fora');

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
