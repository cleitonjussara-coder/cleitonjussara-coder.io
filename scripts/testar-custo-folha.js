#!/usr/bin/env node
// Folha de pagamento por linhas (build 687, 03/12/2026; no 686 era um total por mês): várias folhas no mesmo mês
// (novembro e dezembro têm o 13º), inserir, editar e apagar, e a soma do mês no Resumo da Equipe.
// Build 693: o app gera o id da linha nova e o reutiliza nas novas tentativas (salvar duas vezes não duplica), e a tela
// tem o "🕓 Histórico" (quem criou, alterou e apagou) com "Restaurar" para a linha apagada por engano.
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
  var respostaConfirmacao = true, perguntas = [];
  var pedirConfirmacao = async (o) => { perguntas.push(o); return respostaConfirmacao; };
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

const linha = (id, mes, valor, descricao = null, data_pagamento = null) => ({
  id,
  ano: 2026,
  mes,
  descricao,
  valor,
  data_pagamento,
});
let banco = [
  linha('l1', 3, 1500, 'Folha de março', '2026-04-05'),
  linha('l2', 2, 1600.5),
  linha('l3', 11, 5000, 'Folha de novembro', '2026-12-05'),
  linha('l4', 11, 2500.25, '1ª parcela do 13º', '2026-11-30'),
];
let falhaCarga = false,
  falhaGravar = false,
  caiDepoisDeGravar = false, // o servidor grava e a resposta se perde (a internet cai no meio)
  criarDevolve = null,
  novoId = 0;
let apagadas = [];
let historico = [];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const semId = (c) => {
  const x = copia(c);
  delete x.id;
  return x;
};
const chamadas = [];
const copia = (x) => JSON.parse(JSON.stringify(x));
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
    ano: async (ano) => {
      chamadas.push(['ano', ano]);
      if (falhaCarga) throw new Error('sem servidor');
      return { lancamentos: copia(banco.filter((l) => l.ano === ano)) };
    },
    criar: async (corpo) => {
      chamadas.push(['criar', copia(corpo)]);
      if (falhaGravar) throw new Error('caiu a rede');
      if (criarDevolve) return copia(criarDevolve); // resposta estranha do servidor (outro id)
      /* como o servidor (build 693): id repetido devolve a linha que existe, sem trocar nada */
      const ja = corpo.id && banco.find((x) => x.id === corpo.id);
      if (ja) return copia(ja);
      const l = { descricao: null, data_pagamento: null, ...copia(corpo), id: corpo.id || 'novo' + ++novoId };
      banco.push(l);
      if (caiDepoisDeGravar) {
        caiDepoisDeGravar = false;
        throw new Error('Sem conexão com o servidor');
      }
      return copia(l);
    },
    editar: async (id, corpo) => {
      chamadas.push(['editar', id, copia(corpo)]);
      if (falhaGravar) throw new Error('caiu a rede');
      const l = banco.find((x) => x.id === id);
      Object.assign(l, copia(corpo));
      return copia(l);
    },
    apagar: async (id) => {
      chamadas.push(['apagar', id]);
      if (falhaGravar) throw new Error('caiu a rede');
      apagadas.push(banco.find((x) => x.id === id));
      banco = banco.filter((x) => x.id !== id);
      return { ok: true };
    },
    historico: async (ano) => {
      chamadas.push(['historico', ano]);
      if (falhaCarga) throw new Error('sem servidor');
      return { ano, historico: copia(historico) };
    },
    restaurar: async (id) => {
      chamadas.push(['restaurar', id]);
      if (falhaGravar) throw new Error('caiu a rede');
      const l = apagadas.find((x) => x.id === id);
      apagadas = apagadas.filter((x) => x.id !== id);
      banco.push(l);
      return copia(l);
    },
  },
};
const el = w.document.getElementById('app-content');
const gestor = { id: 'g1', role: 'gestor', nome: 'Gestor' };
const carregar = (mes = 3) => G.renderDashboard(el, sb, gestor, () => {}, { mes, ano: 2026 });
const dinheiro = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const texto = (no = el) => no.textContent.replace(/\s+/g, ' ');
const hero = () => el.querySelector('.db-hero-val').textContent.trim();
const mesEl = (m) => el.querySelector(`[data-cf-mes="${m}"]`);
const itens = (m) => [...mesEl(m).querySelectorAll('[data-cf-id]')];
const campo = (k) => el.querySelector(`[data-cf-f="${k}"]`);
const preencher = (dados) => {
  for (const [k, v] of Object.entries(dados)) {
    const i = campo(k);
    i.value = v;
    i.dispatchEvent(new w.Event(i.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }
};
const salvar = () => el.querySelector('.cf-salvar').click();
const gravacoes = () => chamadas.filter((c) => c[0] !== 'ano' && c[0] !== 'historico'); // só o que grava
const espera = () => new Promise((r) => setTimeout(r, 20));
const acao = (id, a) => el.querySelector(`[data-cf-id="${id}"] [data-acao="${a}"]`).click();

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

  console.log('linhas() e mapa()');
  const ls = C.linhas({ lancamentos: [linha('x', '11', '10.5'), linha('y', 11, 20, 'Folha'), linha('z', 12, 1)] });
  confere(ls.length === 3 && ls[0].mes === 11 && ls[0].valor === 10.5, 'resposta do servidor vira linhas com números');
  const m = C.mapa(ls);
  confere(
    m instanceof w.Map && m.get(11) === 30.5 && m.get(12) === 1 && m.size === 2,
    'mapa soma as linhas do mesmo mês'
  );
  confere(C.linhas(null).length === 0 && C.mapa(C.linhas({})).size === 0, 'sem resposta: nada');

  console.log('Resumo');
  await carregar();
  confere(
    chamadas.some((c) => c[0] === 'ano' && c[1] === 2026),
    'a Equipe busca as linhas do ano em sb.folhaLancamentos'
  );
  confere(hero() === dinheiro(340 + 1500), `total = notas + folha do mês (${hero()})`);
  confere(el.querySelector('.cf-parcela b').textContent === dinheiro(1500), 'parcela da folha');
  const cats = [...el.querySelectorAll('.eqp-cat')].map((b) => b.textContent.replace(/\s+/g, ' '));
  confere(cats[0].includes('Folha de pagamento'), 'folha aparece em Por categoria, na ordem do valor');
  G.eqFiltro('pag', 'colab');
  confere(hero() === dinheiro(300) && !el.querySelector('.cf-parcela'), 'filtro Colaboradores: sem folha');
  G.eqLimpar();
  G.eqFiltro('cat', 'abastecimento');
  confere(hero() === dinheiro(340) && !el.querySelector('.cf-parcela'), 'filtro de categoria: sem folha');
  G.eqLimpar();
  G.eqFiltro('modo', 'anual');
  confere(hero() === dinheiro(420 + 1500 + 1600.5 + 5000 + 2500.25), `ano soma todas as linhas (${hero()})`);
  const evo = JSON.parse(decodeURIComponent(el.querySelector('.evo-card').dataset.evo));
  confere(evo[1].por.Folha === 1600.5, 'evolução tem a folha de fevereiro');
  confere(evo[10].por.Folha === 7500.25, 'evolução de novembro: folha + 13º somados');
  G.eqFiltro('modo', 'mensal');
  await carregar(11);
  confere(hero() === dinheiro(7500.25), `novembro: 13º e folha somam no total do mês (${hero()})`);
  await carregar(3);

  console.log('Tela da folha');
  G.abrirCustoFolha();
  confere(texto().includes('Folha de pagamento'), 'título da tela');
  confere(el.querySelectorAll('[data-cf-mes]').length === 12, 'os 12 meses do ano');
  confere(itens(11).length === 2, 'novembro com duas linhas');
  confere(
    texto(mesEl(11)).includes('1ª parcela do 13º') &&
      texto(mesEl(11)).includes('pago em 30/11/2026') &&
      texto(mesEl(11)).includes(dinheiro(2500.25).replace(/\s+/g, ' ')),
    'linha mostra descrição, data de pagamento e valor'
  );
  confere(
    mesEl(11).querySelector('.cf-mes-total').textContent.trim() === dinheiro(7500.25),
    'total de novembro = soma das duas'
  );
  confere(
    texto(mesEl(2)).includes('Folha') && !texto(mesEl(2)).includes('pago em'),
    'linha sem descrição nem data: "Folha" e sem "pago em"'
  );
  confere(texto(mesEl(1)).includes('Nenhuma folha'), 'mês vazio avisa');
  confere(C.temRascunho() === false, 'tela aberta sem formulário não é rascunho');

  console.log('Inserir');
  el.querySelector('.cf-inserir').click();
  confere(!!el.querySelector('.cf-form') && campo('mes').value === '3', 'formulário abre no mês da Equipe');
  confere(C.temRascunho() === false, 'formulário aberto sem digitar ainda não é rascunho');
  preencher({ mes: '12', descricao: '2ª parcela do 13º', valor: '2.500,25', data: '2026-12-20' });
  confere(C.temRascunho() === true, 'depois de digitar, é rascunho');
  salvar();
  await espera();
  confere(
    gravacoes()[0][0] === 'criar' &&
      JSON.stringify(semId(gravacoes()[0][1])) ===
        JSON.stringify({
          ano: 2026,
          mes: 12,
          descricao: '2ª parcela do 13º',
          valor: 2500.25,
          data_pagamento: '2026-12-20',
        }),
    'inserir chama criar com mês, descrição livre, valor e data: ' + JSON.stringify(gravacoes()[0])
  );
  confere(UUID.test(gravacoes()[0][1].id), 'a linha nova leva o id (UUID) gerado no app: ' + gravacoes()[0][1].id);
  confere(
    !el.querySelector('.cf-form') && itens(12).length === 1,
    'salvou: formulário fecha e dezembro mostra a linha'
  );
  confere(C.temRascunho() === false, 'salvou: rascunho some');

  mesEl(3).querySelector('.cf-mes-inserir').click();
  confere(campo('mes').value === '3', '＋ do mês abre o formulário naquele mês');
  preencher({ descricao: '<b>Férias</b>', valor: '300' });
  salvar();
  await espera();
  confere(
    JSON.stringify(semId(gravacoes()[1][1])) ===
      JSON.stringify({ ano: 2026, mes: 3, descricao: '<b>Férias</b>', valor: 300, data_pagamento: null }),
    'sem data de pagamento vai null: ' + JSON.stringify(gravacoes()[1][1])
  );
  confere(
    UUID.test(gravacoes()[1][1].id) && gravacoes()[1][1].id !== gravacoes()[0][1].id,
    'cada formulário novo tem o seu id'
  );
  confere(
    !mesEl(3).querySelector('b b') && texto(mesEl(3)).includes('<b>Férias</b>'),
    'descrição com < aparece como texto'
  );
  confere(
    mesEl(3).querySelector('.cf-mes-total').textContent.trim() === dinheiro(1800),
    'dois lançamentos em março somam'
  );
  el.querySelector('.cf-voltar').click();
  confere(hero() === dinheiro(340 + 1800), `voltar: o Resumo já soma a linha nova (${hero()})`);

  console.log('Valor inválido não envia');
  G.abrirCustoFolha();
  el.querySelector('.cf-inserir').click();
  const antes = gravacoes().length;
  for (const v of ['10,555', '', 'abc', '0']) {
    preencher({ valor: v });
    salvar();
    await espera();
    confere(
      gravacoes().length === antes && el.querySelector('.cf-erro').textContent.trim() !== '',
      `"${v}": nada enviado, com aviso (${el.querySelector('.cf-erro').textContent.trim()})`
    );
  }
  confere(campo('valor').getAttribute('aria-invalid') === 'true', 'campo do valor marcado');
  el.querySelector('.cf-cancelar').click();
  confere(!el.querySelector('.cf-form') && C.temRascunho() === false, 'cancelar fecha e descarta');

  console.log('Erro de rede');
  el.querySelector('.cf-inserir').click();
  preencher({ mes: '7', descricao: 'Folha de julho', valor: '4.000,10', data: '2026-08-05' });
  falhaGravar = true;
  salvar();
  await espera();
  confere(
    texto().includes('O que você digitou continua na tela') &&
      campo('valor').value === '4.000,10' &&
      campo('descricao').value === 'Folha de julho' &&
      !el.querySelector('.cf-salvar').disabled,
    'falhou: aviso e o digitado continua'
  );
  await carregar();
  G.abrirCustoFolha();
  confere(
    campo('mes').value === '7' && campo('valor').value === '4.000,10' && campo('data').value === '2026-08-05',
    'redesenhar a tela não apaga o rascunho'
  );
  falhaGravar = false;
  salvar();
  await espera();
  confere(itens(7).length === 1 && !el.querySelector('.cf-form'), 'tentou de novo e gravou');
  const julho = gravacoes().filter((c) => c[0] === 'criar' && c[1].mes === 7);
  confere(
    julho.length === 2 && UUID.test(julho[0][1].id) && julho[0][1].id === julho[1][1].id,
    'a nova tentativa reutiliza o mesmo id'
  );

  console.log('Salvar duas vezes quando a internet cai depois de gravar (build 693)');
  el.querySelector('.cf-inserir').click();
  preencher({ mes: '8', descricao: 'Folha de agosto', valor: '3.000' });
  caiDepoisDeGravar = true;
  salvar();
  await espera();
  confere(
    !!el.querySelector('.cf-form') && texto().includes('continua na tela'),
    'a resposta se perdeu: o formulário fica'
  );
  salvar();
  await espera();
  const agosto = gravacoes().filter((c) => c[0] === 'criar' && c[1].mes === 8);
  confere(agosto.length === 2 && agosto[0][1].id === agosto[1][1].id, 'tentou de novo com o mesmo id');
  confere(
    banco.filter((l) => l.mes === 8).length === 1 && itens(8).length === 1 && !el.querySelector('.cf-form'),
    'uma linha só em agosto (sem duplicar), e o formulário fecha'
  );

  console.log('Mesmo id com dados diferentes vira edição (build 693)');
  el.querySelector('.cf-inserir').click();
  preencher({ mes: '9', valor: '100' });
  caiDepoisDeGravar = true;
  salvar();
  await espera();
  preencher({ valor: '150' }); // corrigiu o valor antes de tentar de novo
  salvar();
  await espera();
  const set = gravacoes().slice(-3);
  confere(
    set[0][0] === 'criar' && set[1][0] === 'criar' && set[2][0] === 'editar' && set[2][1] === set[0][1].id,
    'o servidor devolveu a linha antiga (100): o app faz PUT com o valor novo: ' + JSON.stringify(set.map((c) => c[0]))
  );
  confere(
    banco.filter((l) => l.mes === 9).length === 1 && banco.find((l) => l.mes === 9).valor === 150,
    'setembro com uma linha de 150'
  );
  confere(mesEl(9).querySelector('.cf-mes-total').textContent.trim() === dinheiro(150), 'a tela mostra 150');

  console.log('Editar');
  acao('l3', 'editar');
  confere(
    campo('mes').value === '11' &&
      campo('valor').value === '5.000,00' &&
      campo('descricao').value === 'Folha de novembro' &&
      campo('data').value === '2026-12-05',
    'editar abre com os dados da linha'
  );
  preencher({ valor: '5.100', data: '' });
  salvar();
  await espera();
  const ed = gravacoes().at(-1);
  confere(
    JSON.stringify(ed) ===
      JSON.stringify([
        'editar',
        'l3',
        { ano: 2026, mes: 11, descricao: 'Folha de novembro', valor: 5100, data_pagamento: null },
      ]),
    'editar chama editar(id, corpo): ' + JSON.stringify(ed)
  );
  confere(
    mesEl(11).querySelector('.cf-mes-total').textContent.trim() === dinheiro(7600.25) && itens(11).length === 2,
    'novembro atualizado sem duplicar a linha'
  );

  console.log('Formulário digitado não some em silêncio');
  el.querySelector('.cf-inserir').click();
  preencher({ descricao: 'Férias', valor: '900' });
  w.respostaConfirmacao = false;
  acao('l3', 'editar');
  await espera();
  confere(
    w.perguntas.length === 1 && /Descartar/.test(w.perguntas[0].titulo) && campo('valor').value === '900',
    '✏️ com rascunho: pergunta e, se cancelar, o digitado continua'
  );
  mesEl(5).querySelector('.cf-mes-inserir').click();
  await espera();
  confere(w.perguntas.length === 2 && campo('descricao').value === 'Férias', '＋ com rascunho: pergunta também');
  w.respostaConfirmacao = true;
  acao('l3', 'editar');
  await espera();
  confere(
    w.perguntas.length === 3 && campo('valor').value === '5.100,00' && campo('descricao').value === 'Folha de novembro',
    'confirmou: abre a linha escolhida'
  );
  el.querySelector('.cf-cancelar').click();
  el.querySelector('.cf-inserir').click();
  acao('l3', 'editar');
  confere(w.perguntas.length === 3 && campo('mes').value === '11', 'formulário sem nada digitado troca sem perguntar');
  el.querySelector('.cf-cancelar').click();
  w.perguntas.length = 0;
  console.log('Apagar');
  w.respostaConfirmacao = false;
  acao('l4', 'apagar');
  await espera();
  confere(
    w.perguntas.length === 1 && !gravacoes().some((c) => c[0] === 'apagar') && itens(11).length === 2,
    'cancelou a confirmação: nada apagado'
  );
  confere(texto({ textContent: JSON.stringify(w.perguntas[0]) }).includes('1ª parcela do 13º'), 'a pergunta diz qual');
  confere(
    /Histórico/.test(w.perguntas[0].mensagem) && !/Não dá para desfazer/.test(w.perguntas[0].mensagem),
    'a pergunta diz que dá para restaurar pelo Histórico'
  );
  w.respostaConfirmacao = true;
  acao('l4', 'apagar');
  await espera();
  confere(
    JSON.stringify(gravacoes().at(-1)) === JSON.stringify(['apagar', 'l4']) && itens(11).length === 1,
    'confirmou: apagar(id) e a linha sai'
  );
  confere(
    mesEl(11).querySelector('.cf-mes-total').textContent.trim() === dinheiro(5100),
    'total de novembro sem a linha apagada'
  );
  falhaGravar = true;
  acao('l3', 'apagar');
  await espera();
  confere(itens(11).length === 1, 'falha ao apagar: a linha continua');
  falhaGravar = false;

  console.log('Histórico e restaurar (build 693)');
  historico = [
    {
      id: 3,
      folha_id: 'l4',
      acao: 'exclusao',
      alterado_em: '2026-12-04T13:05:00.000000Z',
      por_nome: 'Gestora Ana',
      por_papel: 'Gestor',
      antes: { ano: 2026, mes: 11, descricao: '1ª parcela do 13º', valor: 2500.25, data_pagamento: '2026-11-30' },
      depois: null,
      pode_restaurar: true,
    },
    {
      id: 2,
      folha_id: 'l3',
      acao: 'edicao',
      alterado_em: '2026-12-04T02:30:00.000000Z',
      por_nome: '<i>Contador</i>',
      por_papel: 'Contador',
      antes: { ano: 2026, mes: 11, descricao: 'Folha de novembro', valor: 5000, data_pagamento: '2026-12-05' },
      depois: { ano: 2026, mes: 11, descricao: 'Folha de novembro', valor: 5100, data_pagamento: null },
      pode_restaurar: false,
    },
    {
      id: 1,
      folha_id: 'l3',
      acao: 'criacao',
      alterado_em: '2026-12-01T12:00:00.000000Z',
      por_nome: 'Gestora Ana',
      por_papel: 'Gestor',
      antes: null,
      depois: { ano: 2026, mes: 11, descricao: 'Folha de novembro', valor: 5000, data_pagamento: '2026-12-05' },
      pode_restaurar: false,
    },
  ];
  const btHist = el.querySelector('.cf-historico');
  confere(!!btHist && /Histórico/.test(btHist.textContent), 'botão 🕓 Histórico na tela da folha');
  btHist.click();
  await espera();
  confere(
    chamadas.some((c) => c[0] === 'historico' && c[1] === 2026),
    'abre o histórico do ano em sb.folhaLancamentos.historico'
  );
  const hist = el.querySelector('.cf-hist');
  const th = texto(hist);
  confere(!!hist && el.querySelectorAll('.cf-hist-item').length === 3, 'três registros no histórico');
  confere(th.includes('Apagou') && th.includes('Alterou') && th.includes('Criou'), 'diz criou, alterou e apagou');
  confere(
    th.includes('Gestora Ana') && th.includes('Contador') && !hist.querySelector('i'),
    'diz quem (nome como texto)'
  );
  confere(th.includes('04/12/2026 10:05'), 'hora no fuso de Brasília (13:05 UTC → 10:05): ' + th.slice(0, 200));
  confere(th.includes('03/12/2026 23:30'), 'virada do dia no fuso de Brasília (02:30 UTC do dia 4 → 23:30 do dia 3)');
  confere(
    th.includes(dinheiro(5000).replace(/\s+/g, ' ')) && th.includes(dinheiro(5100).replace(/\s+/g, ' ')),
    'a edição mostra o valor antes e depois'
  );
  const restaurar = [...hist.querySelectorAll('[data-cf-restaurar]')];
  confere(restaurar.length === 1 && restaurar[0].dataset.cfRestaurar === 'l4', 'só a exclusão em vigor tem Restaurar');
  restaurar[0].click();
  await espera();
  confere(
    JSON.stringify(gravacoes().at(-1)) === JSON.stringify(['restaurar', 'l4']) && itens(11).length === 2,
    'restaurar chama restaurar(id) e a linha volta a novembro'
  );
  confere(
    mesEl(11).querySelector('.cf-mes-total').textContent.trim() === dinheiro(5100 + 2500.25),
    'o total de novembro volta a contar a linha'
  );
  el.querySelector('.cf-historico').click();
  await espera();
  el.querySelector('.cf-hist-fechar').click();
  confere(!el.querySelector('.cf-hist'), 'fechar o histórico volta à lista');

  console.log('Histórico aberto acompanha as mudanças (revisão do 693)');
  const nHist = () => chamadas.filter((x) => x[0] === 'historico').length;
  const agostoId = banco.find((l) => l.mes === 8).id;
  el.querySelector('.cf-historico').click();
  await espera();
  let n0 = nHist();
  acao(agostoId, 'apagar');
  await espera();
  confere(
    nHist() === n0 + 1 && !!el.querySelector('.cf-hist') && itens(8).length === 0,
    'apagar com o histórico aberto recarrega o histórico'
  );
  n0 = nHist();
  el.querySelector('.cf-inserir').click();
  preencher({ mes: '10', valor: '10' });
  salvar();
  await espera();
  confere(nHist() === n0 + 1 && !!el.querySelector('.cf-hist'), 'salvar com o histórico aberto recarrega o histórico');
  historico = [
    {
      id: 9,
      folha_id: agostoId,
      acao: 'exclusao',
      alterado_em: '2026-12-04T13:05:00.000000Z',
      por_nome: 'Gestor',
      por_papel: 'Gestor',
      antes: { ano: 2026, mes: 8, descricao: 'Folha de agosto', valor: 3000, data_pagamento: null },
      depois: null,
      pode_restaurar: true,
    },
  ];
  el.querySelector('.cf-historico').click();
  await espera();
  n0 = nHist();
  el.querySelector(`[data-cf-restaurar="${agostoId}"]`).click();
  await espera();
  confere(
    nHist() === n0 + 1 && !!el.querySelector('.cf-hist') && itens(8).length === 1,
    'restaurar recarrega o histórico e a linha volta'
  );
  el.querySelector('.cf-hist-fechar').click();

  console.log('PUT de correção só para o próprio id (revisão do 693)');
  criarDevolve = { id: 'outro-id', ano: 2026, mes: 1, descricao: null, valor: 1, data_pagamento: null };
  const nGrav = gravacoes().length;
  el.querySelector('.cf-inserir').click();
  preencher({ mes: '6', valor: '77' });
  salvar();
  await espera();
  criarDevolve = null;
  confere(
    gravacoes().length === nGrav + 1 && gravacoes().at(-1)[0] === 'criar',
    'resposta com outro id: não faz PUT em cima do id do app: ' +
      JSON.stringify(
        gravacoes()
          .slice(nGrav)
          .map((x) => x[0])
      )
  );

  console.log('Sem a folha');
  G.reset();
  falhaCarga = true;
  await carregar();
  confere(
    hero() === dinheiro(340) && texto().includes('A folha não carregou'),
    'falhou a carga: total sem ela, com aviso'
  );
  G.abrirCustoFolha();
  confere(
    !el.querySelector('.cf-inserir') && texto().includes('Tentar de novo'),
    'sem saber o que está salvo não deixa inserir'
  );
  confere(!el.querySelector('.cf-historico'), 'tela de erro sem o botão 🕓 Histórico (não teria como funcionar)');
  falhaCarga = false;
  el.querySelector('.cf-tentar').click();
  await espera();
  confere(
    !!el.querySelector('.cf-inserir') && itens(11).length === 2,
    'tentar de novo carrega a lista (com a restaurada)'
  );

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
