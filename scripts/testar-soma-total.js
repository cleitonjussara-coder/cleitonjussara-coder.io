#!/usr/bin/env node
// Cartão "Soma total" do Resumo da Equipe (build 687, 03/12/2026): faturamento + notas extras + folha + equipe, por mês,
// trimestre e ano, lido de GET /arquivos/soma-total. As notas extras só entram no total com a chave "incluir notas extras"
// ligada; desligada, a linha aparece em cinza, só como informação. Mês só com folha também soma.
//   JSDOM_DIR=... node scripts/testar-soma-total.js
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

const dom = new JSDOM('<main id="app-content"></main>', { runScripts: 'dangerously', url: 'http://localhost/' });
const w = dom.window;
w.eval(`
  var MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  var FusoBR = { partes: () => ({ mes: 5, ano: 2026, dia: 15 }), data: d => d };
  var brl = v => 'R$ ' + Number(v || 0).toFixed(2);
  var chipDelta = () => '';
  var toast = () => {};
  var mudarMesEquipe = () => {}; var mudarAnoEquipe = () => {};
  var equipePorId = {}, notas = [], notasEquipe = [];
  var setLoading = () => {}; var $ = id => document.getElementById(id); var fmtData = d => String(d || '');
  var _ehGestorOuAdmin = () => true; var currentUser = { id: 'g1', role: 'gestor', nome: 'Gestor' };
`);
w.eval(fonteCategorias);
w.eval(ler('custo-folha.js'));
w.eval(ler('fat-ajuste.js'));
w.eval(ler('gestor.js') + ';window.Gestor = Gestor;');
const G = w.Gestor;

/* o servidor manda o total já com a chave do pedido; a tela recalcula quando a chave muda */
/* build 693: `aguardando` (fora do total só por aguardar conferência) segue a chave do pedido; `aguardando_extras` vem sempre */
const linha = (faturamento, extras, folha, equipe, comExtras, ag = 0, agEx = 0) => ({
  faturamento,
  extras,
  folha,
  equipe,
  total: Math.round((faturamento + (comExtras ? extras : 0) + folha + equipe) * 100) / 100,
  aguardando: Math.round((ag + (comExtras ? agEx : 0)) * 100) / 100,
  aguardando_extras: agEx,
});
const SOMA = (comExtras) => {
  const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, ...linha(0, 0, 0, 0, comExtras) }));
  meses[0] = { mes: 1, ...linha(10, 0, 0, 5, comExtras) };
  meses[2] = { mes: 3, ...linha(40, 300, 1500, 100, comExtras, 70.5, 30) };
  meses[3] = { mes: 4, ...linha(0, 0, 4000, 0, comExtras) }; // abril: só a folha
  return {
    meses,
    trimestres: [
      { t: 1, ...linha(50, 300, 1500, 105, comExtras, 70.5, 30) },
      { t: 2, ...linha(0, 0, 4000, 0, comExtras) },
      { t: 3, ...linha(0, 0, 0, 0, comExtras) },
      { t: 4, ...linha(0, 0, 0, 0, comExtras) },
    ],
    ano: linha(50, 300, 5500, 105, comExtras, 70.5, 30),
    com_extras: !!comExtras,
  };
};
const pedidos = [];
let falhar = false;
const sb = {
  notas: { list: async () => [] },
  repasses: { list: async () => [] },
  colaboradores: { listTodos: async () => [{ id: 'g1', nome: 'Gestor', role: 'gestor', ativo: true }] },
  folhaLancamentos: { ano: async () => ({ lancamentos: [] }) },
  faturamentoFora: { lista: async () => ({ ids: [] }) },
  arquivos: {
    somaTotal: async (ano, extras) => {
      pedidos.push([ano, extras]);
      if (falhar) throw new Error('sem servidor');
      return SOMA(!!extras);
    },
  },
};
const el = w.document.getElementById('app-content');
const carregar = (mes = 3) => G.renderDashboard(el, sb, { id: 'g1', role: 'gestor' }, () => {}, { mes, ano: 2026 });
const dinheiro = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const card = () => el.querySelector('.st-card');
const linhaDe = (k) => card()?.querySelector(`.st-linha[data-parte="${k}"]`);
const valor = (k) => linhaDe(k)?.querySelector('b')?.textContent.trim();
const total = () => card()?.querySelector('.st-total b')?.textContent.trim();
const aba = (k) => card()?.querySelector(`button.st-aba[data-aba="${k}"]`);
const titulo = () => card()?.querySelector('.st-periodo')?.textContent.trim();

(async () => {
  console.log('Mês (chave desligada)');
  await carregar();
  confere(!!card(), 'cartão Soma total no Resumo');
  confere(
    JSON.stringify(pedidos[pedidos.length - 1]) === JSON.stringify([2026, 0]),
    `pede /arquivos/soma-total do ano com extras=0 (${JSON.stringify(pedidos)})`
  );
  confere(
    ['mes', 'tri', 'ano'].every((k) => !!aba(k)) && aba('mes').getAttribute('aria-selected') === 'true',
    'abas Mês | Trimestre | Ano, começa no mês'
  );
  confere(/Março/.test(titulo() || ''), `período: ${titulo()}`);
  const obs = () => (card()?.querySelector('.st-obs')?.textContent || '').replace(/\s+/g, ' ').trim();
  confere(
    obs() === 'Aguardando conferência (ainda fora do total): R$ 70,50',
    `mostra o valor que aguarda conferência, sem a extra com a chave desligada ("${obs()}")`
  );
  confere(!/Não inclui/.test(card().textContent), 'o texto fixo antigo saiu');
  confere(
    valor('faturamento') === dinheiro(40) &&
      valor('extras') === dinheiro(300) &&
      valor('folha') === dinheiro(1500) &&
      valor('equipe') === dinheiro(100),
    'mostra faturamento, notas extras, folha e equipe'
  );
  confere(linhaDe('extras').classList.contains('st-off'), 'notas extras em cinza (fora do total)');
  confere(total() === dinheiro(40 + 1500 + 100), `total sem as extras (${total()})`);

  console.log('Chave ligada no próprio cartão');
  const chave = card().querySelector('input.fx-chave');
  confere(!!chave && !chave.checked, 'chave "incluir notas extras" no cartão');
  chave.checked = true;
  chave.dispatchEvent(new w.Event('change', { bubbles: true }));
  confere(w.FatExtras.ligado(), 'grava a chave');
  confere(!linhaDe('extras').classList.contains('st-off'), 'linha das extras deixa de ser cinza');
  confere(total() === dinheiro(40 + 300 + 1500 + 100), `total com as extras (${total()})`);
  confere(
    obs() === 'Aguardando conferência (ainda fora do total): R$ 100,50',
    `com a chave, a extra que aguarda entra na linha, sem buscar de novo ("${obs()}")`
  );

  console.log('Trimestre e ano');
  aba('tri').click();
  confere(
    aba('tri').getAttribute('aria-selected') === 'true' && /1º trimestre/.test(titulo() || ''),
    `T1 (${titulo()})`
  );
  confere(valor('faturamento') === dinheiro(50) && valor('equipe') === dinheiro(105), 'trimestre soma janeiro a março');
  confere(total() === dinheiro(50 + 300 + 1500 + 105), `total do trimestre (${total()})`);
  aba('ano').click();
  confere(/2026/.test(titulo() || '') && valor('folha') === dinheiro(5500), 'ano inteiro');
  confere(total() === dinheiro(50 + 300 + 5500 + 105), `total do ano (${total()})`);
  w.FatExtras.ligar(false);
  G.eqAba('resumo');
  confere(total() === dinheiro(50 + 5500 + 105), `desligada, o ano fica sem as extras (${total()})`);
  confere(aba('ano').getAttribute('aria-selected') === 'true', 'a aba escolhida fica ao redesenhar');

  console.log('Mês só com folha');
  aba('mes').click();
  await carregar(4);
  confere(
    valor('folha') === dinheiro(4000) && valor('faturamento') === dinheiro(0) && total() === dinheiro(4000),
    `abril: só a folha (${total()})`
  );
  confere(!card().querySelector('.st-obs'), 'sem valor aguardando, não mostra a linha');
  const pedidosAntes = pedidos.length;
  await carregar(3);
  confere(
    pedidos.length > pedidosAntes && JSON.stringify(pedidos.at(-1)) === JSON.stringify([2026, 0]),
    'buscou de novo com a chave desligada'
  );
  confere(obs() === 'Aguardando conferência (ainda fora do total): R$ 70,50', 'buscou com extras=0: sem a extra');
  w.FatExtras.ligar(true);
  G.eqAba('resumo');
  confere(obs().endsWith('R$ 100,50'), `ligou depois de buscar com extras=0: soma a parte das extras ("${obs()}")`);
  w.FatExtras.ligar(false);
  await carregar(4);
  aba('tri').click();
  confere(/2º trimestre/.test(titulo() || '') && total() === dinheiro(4000), `abril cai no T2 (${titulo()})`);
  aba('mes').click();

  console.log('Falha ao carregar');
  falhar = true;
  await carregar();
  confere(!!card() && /não carregou/.test(card().textContent), 'avisa que a soma não carregou');
  confere(!!card().querySelector('input.fx-chave'), 'a chave continua no cartão');
  confere(!/NaN/.test(el.textContent), 'nunca NaN');

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
