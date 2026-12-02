#!/usr/bin/env node
// Custo da folha no faturamento (29/11/2026): lista do mês e somas na Equipe e na ficha.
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
  u('x', 'Xico', { ativo: false }),
  u('y', 'Yara', { ativo: false }),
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
  { colaborador_id: 'a', mes: 3, valor: 1000 },
  { colaborador_id: 'x', mes: 3, valor: 500 },
  { colaborador_id: 'a', mes: 2, valor: 900 },
  { colaborador_id: 'b', mes: 2, valor: 700.5 },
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
      return ano === 2026 ? banco.map((x) => ({ ...x })) : [];
    },
    salvar: async (corpo) => {
      if (falhaSalvar) throw new Error('caiu a rede');
      gravados.push(JSON.parse(JSON.stringify(corpo)));
      for (const i of corpo.itens) {
        banco = banco.filter((x) => !(x.colaborador_id === i.colaborador_id && x.mes === corpo.mes));
        if (i.valor) banco.push({ colaborador_id: i.colaborador_id, mes: corpo.mes, valor: i.valor });
      }
      return banco.map((x) => ({ ...x }));
    },
  },
};
const el = w.document.getElementById('app-content');
const gestor = { id: 'g1', role: 'gestor', nome: 'Gestor' };
const carregar = (mes = 3) => G.renderDashboard(el, sb, gestor, () => {}, { mes, ano: 2026 });
const dinheiro = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const texto = () => el.textContent.replace(/\s+/g, ' ');
const hero = () => el.querySelector('.db-hero-val').textContent.trim();
const campo = (id) => el.querySelector(`input[data-cf="${id}"]`);
const digitar = (id, v) => {
  const i = campo(id);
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
    ['  ', null],
    ['', null],
    ['0', 0],
  ]) {
    confere(C.ler(t) === v, `"${t}" → ${v} (veio ${C.ler(t)})`);
  }
  for (const t of ['abc', '10,555', '4,350.00', '-5', '1.23.4', '100000000', '12,', '4.35,0'])
    confere(Number.isNaN(C.ler(t)), `"${t}" é recusado (veio ${C.ler(t)})`);

  console.log('Resumo');
  await carregar();
  confere(hero() === dinheiro(340 + 1500), `total = notas + folha (${hero()})`);
  confere(el.querySelector('.cf-parcela b').textContent === dinheiro(1500), 'parcela da folha');
  confere(
    el.querySelector('.cf-parcela small').textContent.includes('2 de 4'),
    'conta quem foi preenchido (Ana, Bia, Gestor e o desativado com valor): ' +
      el.querySelector('.cf-parcela small').textContent
  );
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
  G.eqFiltro('colab', 'a');
  confere(hero() === dinheiro(140 + 1000), `filtro de pessoa vale para a folha (${hero()})`);
  G.eqLimpar();
  G.eqFiltro('modo', 'anual');
  confere(hero() === dinheiro(420 + 3100.5), `ano soma os meses (${hero()})`);
  confere(
    JSON.parse(decodeURIComponent(el.querySelector('.evo-card').dataset.evo))[1].por.Folha === 1600.5,
    'evolução tem a folha de fevereiro'
  );
  G.eqFiltro('modo', 'mensal');

  console.log('Pessoas');
  G.eqAba('pessoas');
  if (process.env.VER)
    console.log(
      [...el.querySelectorAll('.colab-card')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join('\n')
    );
  const cartao = (nome) =>
    [...el.querySelectorAll('.colab-card')]
      .find((c) => c.querySelector('.colab-nome')?.textContent === nome)
      .textContent.replace(/[ \n\t]+/g, ' '); // sem mexer no espaço fixo do R$
  confere(
    cartao('Ana').includes('+ folha ' + dinheiro(1000)) && cartao('Ana').includes('faturamento ' + dinheiro(1140)),
    'Ana: folha e faturamento com ela'
  );
  confere(
    cartao('Bia').includes('+ folha — sem valor') && cartao('Bia').includes('faturamento ' + dinheiro(200)),
    'Bia: sem valor'
  );
  confere(cartao('Xico').includes(dinheiro(500)), 'desativado com folha mostra o valor');
  confere(!cartao('Contador').includes('folha'), 'contador sem linha de folha');
  G.eqAba('resumo');

  console.log('Lista do mês');
  G.abrirCustoFolha();
  confere(!!campo('a') && !!campo('b') && !!campo('g1') && !!campo('x'), 'lista: ativos e o desativado com valor');
  confere(!campo('cont') && !campo('y'), 'sem contador e sem desativado sem valor');
  confere(campo('a').value === '1.000,00' && campo('b').value === '', 'mostra o salvo');
  digitar('b', '2.000,50');
  confere(el.querySelector('.cf-total b').textContent === dinheiro(3500.5), 'total ao vivo');
  await carregar(); // redesenho vindo de fora (sincronização, voltar à tela)
  confere(campo('b').value === '2.000,50', 'redesenhar não apaga o digitado');
  el.querySelector('.cf-repetir').click();
  await espera();
  confere(
    campo('b').value === '2.000,50' && campo('g1').value === '' && campo('a').value === '1.000,00',
    'repetir não troca campo preenchido nem inventa valor'
  );
  digitar('b', '');
  el.querySelector('.cf-repetir').click();
  await espera();
  confere(campo('b').value === '700,50' && gravados.length === 0, 'repetir preenche o vazio e não grava sozinho');

  digitar('g1', 'abc');
  el.querySelector('.cf-salvar').click();
  await espera();
  confere(
    gravados.length === 0 && campo('g1').getAttribute('aria-invalid') === 'true',
    'valor inválido: nada é gravado e o campo é marcado'
  );
  digitar('g1', '');
  digitar('a', '');
  falhaSalvar = true;
  el.querySelector('.cf-salvar').click();
  await espera();
  confere(
    campo('b').value === '700,50' && campo('a').value === '' && !el.querySelector('.cf-salvar').disabled,
    'falha ao salvar mantém o digitado'
  );
  falhaSalvar = false;
  el.querySelector('.cf-salvar').click();
  await espera();
  const g = gravados[0];
  confere(g && g.ano === 2026 && g.mes === 3 && g.itens.length === 2, 'grava só o que mudou: ' + JSON.stringify(g));
  confere(
    g.itens.find((i) => i.colaborador_id === 'a').valor === null &&
      g.itens.find((i) => i.colaborador_id === 'b').valor === 700.5,
    'campo apagado remove; novo valor vai como número'
  );
  el.querySelector('.cf-voltar').click();
  confere(hero() === dinheiro(340 + 500 + 700.5), `voltar mostra o total novo (${hero()})`);

  console.log('Ficha');
  banco = [{ colaborador_id: 'a', mes: 3, valor: 1000 }];
  await G.renderDashboard(el, sb, gestor, () => {}, { mes: 3, ano: 2026 });
  G.abrir('a');
  await carregar();
  await espera();
  const kpi = [...el.querySelectorAll('.cdet-kpi')].find((k) => k.textContent.includes('Faturamento do mês'));
  confere(
    kpi &&
      kpi.querySelector('.cdet-kpi-val').textContent === dinheiro(1140) &&
      kpi.textContent.includes('folha ' + dinheiro(1000)),
    'ficha: faturamento com a folha'
  );
  const gasto = [...el.querySelectorAll('.cdet-kpi')].find((k) => k.textContent.includes('Gasto no mês'));
  confere(gasto.querySelector('.cdet-kpi-val').textContent === dinheiro(100), 'ficha: gasto não muda');

  console.log('Sem a folha');
  G.reset();
  falhaCarga = true;
  await carregar();
  confere(
    hero() === dinheiro(340) && texto().includes('A folha não carregou'),
    'falhou a carga: total sem ela, com aviso'
  );
  G.abrirCustoFolha();
  confere(!campo('a') && texto().includes('Tentar de novo'), 'sem saber o que está salvo não deixa digitar');

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
