'use strict';
/* Ficha da pessoa e notas "fora do faturamento" (build 686, 01/12/2026): a nota marcada fora continua no gasto e no saldo,
   mas sai do "Faturamento do mês" e da divisão por categoria, como no Resumo e na aba Pessoas. Sem a lista de fora, conta
   tudo e avisa. Build 687: a nota extra (nota_extra) só entra no faturamento com a chave "incluir notas extras" ligada.
   Roda o gestor.js de verdade em jsdom. Sai com código 1 se algum caso falhar.
     node scripts/testar-fat-fora-ficha.js */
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

function montar(chave) {
  const dom = new JSDOM('<main id="app-content"></main>', { runScripts: 'outside-only', url: 'http://localhost/' });
  const w = dom.window;
  if (chave) w.localStorage.setItem('fatIncluiExtras', '1');
  w.eval(`
    var MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
    var MESES_LONGO = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    var esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    var _at = esc;
    var brl = v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
    var fmtData = d => String(d || '');
    var ini = () => 'X';
    var toast = () => {};
    var setLoading = () => {};
    var FusoBR = { data: () => '15/03/2026', hora: () => '12:00', partes: () => ({ ano: 2026, mes: 3, dia: 15 }), hojeISO: () => '2026-03-15' };
    var $ = id => document.getElementById(id);
    var _ehGestorOuAdmin = () => true;
    var currentUser = { id: 'g1', role: 'admin', nome: 'Cleiton' };
  `);
  w.eval(
    'var sb = { fechamento: { aguardando: async () => ({ notas: [] }), lista: async () => ({ fechados: [] }) } };'
  );
  w.DB = { getMeta: async () => [], setMeta: async () => {} };
  w.eval(fonte('fechamento.js'));
  {
    const app = fonte('app.js');
    w.eval(
      app
        .slice(app.indexOf('const CATEGORIAS_CV = ['), app.indexOf('/* ─── Resumo de gastos e saldo devedor'))
        .replace(/^const /gm, 'var ')
    );
  }
  w.eval(fonte('fat-ajuste.js'));
  w.eval(fonte('gestor.js') + ';window.Gestor = Gestor;');
  return w;
}

const nota = (id, user_id, valor, campos = {}) => ({
  id,
  user_id,
  tipo: 'RDM',
  subtipo: 'Alimentação',
  valor,
  data: '2026-03-10',
  mes: 3,
  ano: 2026,
  deleted: false,
  pagamento: null,
  foto_path: 'f',
  razao_social: 'Restaurante',
  ...campos,
});

async function ficha(colab, notas, faturamentoFora, chave = false) {
  const w = montar(chave);
  const doFiltro = (arr, q) =>
    arr.filter(
      (x) => (!q.ano || x.ano === q.ano) && (!q.mes || x.mes === q.mes) && (!q.user_id || x.user_id === q.user_id)
    );
  const sb = {
    notas: { list: async (q) => doFiltro(notas, q) },
    repasses: { list: async () => [] },
    colaboradores: { get: async () => colab },
    faturamentoFora,
  };
  const el = w.document.createElement('div');
  w.document.body.appendChild(el);
  w.Gestor.abrir(colab.id);
  await w.Gestor.renderDashboard(el, sb, { id: 'g1', role: 'admin', nome: 'Cleiton' }, () => {}, { mes: 3, ano: 2026 });
  return { w, el };
}
const txt = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');

(async () => {
  const bia = { id: 'b', nome: 'Bia', email: 'b@x', role: 'colaborador', regime: 'rdm_rda' };
  const notas = [nota('n3', 'b', 200)];

  console.log('Nota da Bia marcada fora');
  {
    const { el } = await ficha(bia, notas, { lista: async () => ({ ids: ['n3'] }) });
    const fat = el.querySelector('[data-painel="kpi-fat"].cdet-kpi');
    confere(
      fat && txt(fat.querySelector('.cdet-kpi-val')) === 'R$ 0,00',
      `Faturamento do mês R$ 0,00 (${txt(fat?.querySelector('.cdet-kpi-val'))})`
    );
    confere(
      txt(fat?.querySelector('.cdet-kpi-sub')).includes('1 nota fora (R$ 200,00)'),
      `sub-linha com a nota fora (${txt(fat?.querySelector('.cdet-kpi-sub'))})`
    );
    const gasto = el.querySelector('[data-painel="kpi-gasto"].cdet-kpi');
    confere(/R\$ 200,00/.test(txt(gasto)), `Gasto continua com a nota (${txt(gasto)})`);
    const det =
      el.querySelector('.cdet-kpi-det[data-painel="kpi-fat"], [data-painel="kpi-fat"].cdet-kpi-det') ||
      [...el.querySelectorAll('.cdet-kpi-det')].find((d) => d.textContent.includes('por categoria'));
    confere(
      det && !det.querySelector('.cdet-cat') && det.textContent.includes('1 nota fora do faturamento'),
      'por categoria sem a nota fora, com o aviso'
    );
  }

  console.log('Nota extra na ficha segue a chave');
  {
    const comExtra = [
      nota('n3', 'b', 200),
      nota('x1', 'b', 300, { pagamento: 'empresa', nota_extra: true }),
      nota('x2', 'b', 500, { pagamento: 'empresa', nota_extra: true }),
    ];
    const semFora = { lista: async () => ({ ids: ['x2'] }) };
    const desl = await ficha(bia, comExtra, semFora);
    const fat = desl.el.querySelector('[data-painel="kpi-fat"].cdet-kpi');
    confere(
      txt(fat?.querySelector('.cdet-kpi-val')) === 'R$ 200,00',
      `chave desligada: a extra fica fora (${txt(fat?.querySelector('.cdet-kpi-val'))})`
    );
    confere(
      /1 nota extra/.test(txt(fat?.querySelector('.cdet-kpi-sub'))),
      `sub-linha conta a extra que ficou fora (${txt(fat?.querySelector('.cdet-kpi-sub'))})`
    );
    const lig = await ficha(bia, comExtra, semFora, true);
    const fat2 = lig.el.querySelector('[data-painel="kpi-fat"].cdet-kpi');
    confere(
      txt(fat2?.querySelector('.cdet-kpi-val')) === 'R$ 500,00',
      `chave ligada: entra a extra, não a marcada fora (${txt(fat2?.querySelector('.cdet-kpi-val'))})`
    );
  }

  console.log('"Pago direto pela empresa" da ficha segue a chave');
  {
    const empresaMaisExtra = [
      nota('e1', 'b', 100, { pagamento: 'empresa' }),
      nota('x9', 'b', 500, { pagamento: 'empresa', nota_extra: true }),
    ];
    const nada = { lista: async () => ({ ids: [] }) };
    const pago = (el) =>
      [...el.querySelectorAll('.cdet-kpi-det-sub, .colab-resumo')]
        .map(txt)
        .filter((t) => t.includes('Pago direto pela empresa'));
    const desl = await ficha(bia, empresaMaisExtra, nada);
    const p1 = pago(desl.el);
    confere(
      p1.length > 0 && p1.every((t) => t.includes('R$ 100,00')),
      `chave desligada: R$ 100,00 em todo lugar (${p1.join(' | ')})`
    );
    confere(
      txt(desl.el.querySelector('[data-painel="kpi-fat"].cdet-kpi .cdet-kpi-val')) === 'R$ 100,00',
      'Faturamento do mês bate: R$ 100,00'
    );
    const lig = await ficha(bia, empresaMaisExtra, nada, true);
    const p2 = pago(lig.el);
    confere(
      p2.length > 0 && p2.every((t) => t.includes('R$ 600,00')),
      `chave ligada: R$ 600,00 em todo lugar (${p2.join(' | ')})`
    );
  }

  console.log('Lista de fora não carregou');
  {
    const { el } = await ficha(bia, notas, {
      lista: async () => {
        throw new Error('sem servidor');
      },
    });
    const fat = el.querySelector('[data-painel="kpi-fat"].cdet-kpi');
    confere(
      fat && txt(fat.querySelector('.cdet-kpi-val')) === 'R$ 200,00',
      `conta tudo como antes (${txt(fat?.querySelector('.cdet-kpi-val'))})`
    );
    confere(
      txt(fat?.querySelector('.cdet-kpi-sub')).includes('fora não carregou'),
      `avisa (${txt(fat?.querySelector('.cdet-kpi-sub'))})`
    );
  }

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
