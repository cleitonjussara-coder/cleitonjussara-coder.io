#!/usr/bin/env node
// Total da folha no faturamento (build 686, 01/12/2026): um total por mês, na tela da folha e no Resumo da Equipe.
//   node scripts/testar-custo-folha.js
// Roda gestor.js e custo-folha.js de verdade com jsdom. Sai com código 1 se algum caso falhar.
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
  var FusoBR = { partes: () => ({ mes: 3, ano: 2026, dia: 15 }), data: d => d };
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
w.eval(ler('gestor.js') + ';window.Gestor = Gestor;');
const G = w.Gestor,
  C = w.CustoFolha;

const u = (id, nome, extra = {}) => ({
  id,
  nome,
  email: id + '@x.com',
  role: 'colaborador',
  regime: 'rdm_rda',
  ativo: true,
  ...extra,
});
const colabs = [
  u('a', 'Ana'),
  u('b', 'Bia'),
  u('cont', 'Contador', { role: 'contabilidade' }),
  u('g1', 'Gestor', { role: 'gestor' }),
];
let seq = 0;
const nota = (user_id, mes, valor, pagamento = null) => ({
  id: 'n' + ++seq,
  user_id,
  mes,
  ano: 2026,
  tipo: 'RDM',
  subtipo: 'Abastecimento',
  valor,
  pagamento,
  foto_path: 'f',
  deleted: false,
  data: `2026-${String(mes).padStart(2, '0')}-10`,
});
const todas = [nota('a', 3, 100), nota('a', 3, 40, 'empresa'), nota('b', 3, 200), nota('a', 2, 80)];

let banco = [
  { mes: 3, valor: 1500 },
  { mes: 2, valor: 1600.5 },
];
let falhaCarga = false,
  falhaSalvar = false;
const gravados = [];
const sb = {
  notas: {
    list: async (f) =>
      todas.filter(
        (n) => (!f.ano || n.ano === f.ano) && (!f.mes || n.mes === f.mes) && (!f.user_id || n.user_id === f.user_id)
      ),
  },
  repasses: { list: async () => [] },
  colaboradores: { listTodos: async () => colabs, get: async (id) => colabs.find((c) => c.id === id) },
  custoFolha: {
    ano: async (ano) => {
      if (falhaCarga) throw new Error('sem servidor');
      return { totais: ano === 2026 ? banco.map((x) => ({ ...x })) : [] };
    },
    salvarTotal: async (corpo) => {
      if (falhaSalvar) throw new Error('caiu a rede');
      gravados.push(JSON.parse(JSON.stringify(corpo)));
      banco = banco.filter((x) => x.mes !== corpo.mes);
      if (corpo.valor) banco.push({ mes: corpo.mes, valor: corpo.valor });
      return { totais: banco.map((x) => ({ ...x })) };
    },
  },
  notasExtras: { ano: async () => [] },
};
const el = w.document.getElementById('app-content');
const gestor = { id: 'g1', role: 'gestor', nome: 'Gestor' };
const carregar = (mes = 3) => G.renderDashboard(el, sb, gestor, () => {}, { mes, ano: 2026 });
const dinheiro = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const texto = () => el.textContent.replace(/\s+/g, ' ');
const hero = () => el.querySelector('.db-hero-val').textContent.trim();
const campo = () => el.querySelector('input[data-cf="total"]');
const digitar = (v) => {
  const i = campo();
  i.value = v;
  i.dispatchEvent(new w.Event('input', { bubbles: true }));
};
const espera = () => new Promise((r) => setTimeout(r, 20));

(async () => {
  console.log('Leitura do valor digitado');
  for (const [t, v] of [
    ['4.350,00', 4350],
    ['4350', 4350],
    ['4350,5', 4350.5],
    ['R$ 1.234.567,89', 1234567.89],
    ['4350.50', 4350.5],
    ['4.350', 4350],
    ['1.234,50', 1234.5],
    ['  ', null],
    ['', null],
    ['0', 0],
  ]) {
    confere(C.ler(t) === v, `"${t}" → ${v} (veio ${C.ler(t)})`);
  }
  for (const t of ['abc', '10,555', '4,350.00', '-5', '1.23.4', '100000000', '12,', '4.35,0', '1,234'])
    confere(Number.isNaN(C.ler(t)), `"${t}" é recusado (veio ${C.ler(t)})`);

  console.log('mapa()');
  const m = C.mapa({
    totais: [
      { mes: 3, valor: '1500.5' },
      { mes: 12, valor: 10 },
    ],
  });
  confere(
    m instanceof w.Map && m.get(3) === 1500.5 && m.get(12) === 10 && m.size === 2,
    'resposta do servidor vira Map mês → valor'
  );
  confere(C.mapa(null).size === 0 && C.mapa({}).size === 0, 'sem resposta: Map vazio');

  console.log('Resumo');
  await carregar();
  confere(hero() === dinheiro(340 + 1500), `total = notas + total da folha (${hero()})`);
  confere(el.querySelector('.cf-parcela b').textContent === dinheiro(1500), 'parcela da folha');
  const cats = [...el.querySelectorAll('.eqp-cat')].map((b) => b.textContent.replace(/\s+/g, ' '));
  confere(cats[0].includes('Folha de pagamento'), 'folha aparece em Por categoria, na ordem do valor');
  confere(
    texto().includes('comparação só das notas') && el.querySelector('.dl').textContent === '340.00|80.00',
    'comparativo continua só sobre as notas'
  );
  G.eqFiltro('pag', 'colab');
  confere(hero() === dinheiro(300) && !el.querySelector('.cf-parcela'), 'filtro Colaboradores: sem folha');
  G.eqLimpar();
  G.eqFiltro('pag', 'empresa');
  confere(hero() === dinheiro(40) && !el.querySelector('.cf-parcela'), 'filtro Empresa: sem folha');
  G.eqLimpar();
  G.eqFiltro('cat', 'abastecimento');
  confere(hero() === dinheiro(340) && !el.querySelector('.cf-parcela'), 'filtro de categoria: sem folha');
  G.eqLimpar();
  G.eqFiltro('modo', 'anual');
  confere(hero() === dinheiro(420 + 3100.5), `ano soma os meses (${hero()})`);
  confere(
    JSON.parse(decodeURIComponent(el.querySelector('.evo-card').dataset.evo))[1].por.Folha === 1600.5,
    'evolução tem a folha de fevereiro'
  );
  G.eqFiltro('modo', 'mensal');

  console.log('Tela do total');
  G.abrirCustoFolha();
  confere(!!campo() && el.querySelectorAll('input[data-cf]').length === 1, 'um campo só, sem lista de pessoas');
  confere(
    texto().includes('Total da folha de março') && texto().includes('Repetir o total de fevereiro'),
    'textos do mês e do botão de repetir'
  );
  confere(campo().value === '1.500,00', 'mostra o salvo');
  digitar('2.000,50');
  await carregar(); // redesenho vindo de fora (sincronização, voltar à tela)
  G.abrirCustoFolha();
  confere(campo().value === '2.000,50' && C.temRascunho() === true, 'redesenhar não apaga o digitado');
  digitar('1&amp;2 \"x\" <b>');
  await carregar();
  G.abrirCustoFolha();
  confere(
    campo().value === '1&amp;2 \"x\" <b>',
    'o digitado com & aspas e < volta igual (escapado pelo esc): ' + campo().value
  );
  digitar('');
  el.querySelector('.cf-repetir').click();
  await espera();
  confere(
    campo().value === '1.600,50' && gravados.length === 0,
    'repetir preenche o vazio com o total de fevereiro e não grava sozinho (' + campo().value + ')'
  );
  digitar('9');
  el.querySelector('.cf-repetir').click();
  await espera();
  confere(campo().value === '9', 'repetir não troca campo preenchido');

  digitar('abc');
  el.querySelector('.cf-salvar').click();
  await espera();
  confere(
    gravados.length === 0 && campo().getAttribute('aria-invalid') === 'true',
    'valor inválido: nada é gravado e o campo é marcado'
  );
  digitar('2.000,50');
  falhaSalvar = true;
  el.querySelector('.cf-salvar').click();
  await espera();
  confere(
    campo().value === '2.000,50' && !el.querySelector('.cf-salvar').disabled,
    'falha ao salvar mantém o digitado'
  );
  falhaSalvar = false;
  el.querySelector('.cf-salvar').click();
  await espera();
  confere(
    gravados.length === 1 && JSON.stringify(gravados[0]) === JSON.stringify({ ano: 2026, mes: 3, valor: 2000.5 }),
    'grava o total como número: ' + JSON.stringify(gravados[0])
  );
  confere(C.temRascunho() === false, 'salvou: o rascunho some');
  el.querySelector('.cf-voltar').click();
  confere(hero() === dinheiro(340 + 2000.5), `total digitado atualiza o resumo (${hero()})`);

  G.abrirCustoFolha();
  digitar('');
  el.querySelector('.cf-salvar').click();
  await espera();
  confere(gravados.length === 2 && gravados[1].valor === null, 'campo apagado remove o total (valor null)');
  el.querySelector('.cf-voltar').click();
  confere(hero() === dinheiro(340), `sem total, o resumo volta ao que era (${hero()})`);

  console.log('Sem a folha');
  G.reset();
  falhaCarga = true;
  await carregar();
  confere(
    hero() === dinheiro(340) && texto().includes('A folha não carregou'),
    'falhou a carga: total sem ela, com aviso'
  );
  G.abrirCustoFolha();
  confere(!campo() && texto().includes('Tentar de novo'), 'sem saber o que está salvo não deixa digitar');

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
