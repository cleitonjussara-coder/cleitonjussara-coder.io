#!/usr/bin/env node
// Fase 2 da conferência (30/11/2026): revisar na própria foto, pessoa anterior/próxima na ficha e resumo do fechamento
// clicável. Sem navegador e sem servidor:  node scripts/testar-fase2.js
// Roda o código de verdade do app em jsdom. Sai com código 1 se algum caso falhar.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const BASE = path.join(__dirname, '..', 'rda-rdm-app');
const ler = (n) => fs.readFileSync(path.join(BASE, n), 'utf8').replace(/\r/g, '');
const app = ler('js/app.js');
const html = ler('index.html');
const trecho = (de, ate) => {
  const i = app.indexOf(de);
  const f = app.indexOf(ate, i);
  if (i < 0 || f < 0) throw new Error('trecho: ' + de);
  return app.slice(i, f);
};
const pausa = (ms = 5) => new Promise((r) => setTimeout(r, ms));

let falhas = 0;
const confere = (ok, texto) => {
  console.log(`${ok ? '  ok  ' : '  FALHOU  '}${texto}`);
  if (!ok) falhas++;
};

const COMUM = `
  var $ = id => document.getElementById(id);
  var esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  var _at = esc;
  var brl = v => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
  var fmtData = d => String(d || '').split('-').reverse().join('/');
  var fmtDataBR = fmtData;
  var MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  var toasts = [], toast = m => toasts.push(m);
  var setLoading = () => {};
`;

/* ── 1. Revisar na própria foto ─────────────────────────── */
function revisao({ papel = 'gestor' } = {}) {
  const overlay = html.slice(
    html.search(/<div\s+id="foto-viewer-overlay"/),
    html.indexOf('<!-- ═══════════ MODAL TRANSFERIR PENDÊNCIA')
  );
  const botoes = (id) =>
    `<div class="nota-card"><button data-nota="${id}" onclick="verFoto(this.dataset.nota)">📎</button><button data-nota="${id}" onclick="editarNota(this.dataset.nota)">✏️</button></div>`;
  const dom = new JSDOM(
    `<main id="app-content">${botoes('a')}<div class="nota-card"><button data-nota="b" onclick="editarNota(this.dataset.nota)">✏️</button></div>${botoes('c')}</main>${overlay}`,
    { runScripts: 'dangerously' }
  );
  const w = dom.window;
  /* jsdom não desenha: "visível" é não ter display:none no caminho */
  Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', {
    get() {
      for (let e = this; e; e = e.parentElement) if (e.style.display === 'none') return null;
      return w.document.body;
    },
    configurable: true,
  });
  w.eval(
    COMUM +
      `
    var user = { id: 'g1', role: '${papel}', nome: 'Gil Gestor' };
    var equipePorId = { u1: { id: 'u1', nome: 'Ana Silva', role: 'colaborador' } };
    var _notas = {
      a: { id: 'a', user_id: 'u1', tipo: 'RDM', subtipo: 'Abastecimento', valor: 119.13, data: '2026-11-25', razao_social: 'Posto <b>Rota</b>', cnpj: '00000000000100', numero: '801605', foto_path: 'u1/a.jpg' },
      b: { id: 'b', user_id: 'u1', tipo: 'RDA', valor: 0, data: '2026-11-20', razao_social: '', foto_path: null },
      c: { id: 'c', user_id: 'u1', tipo: 'RDA', valor: 50, data: '2026-11-18', razao_social: 'Hotel', foto_path: 'u1/c.jpg' },
    };
    var _notaPorId = id => _notas[id] || null;
    var _ehGestorOuAdmin = () => ['gestor','admin'].includes(user.role);
    var _ehContabilidade = () => user.role === 'contabilidade';
    var _corrigeNotaDeOutro = () => _ehGestorOuAdmin() || _ehContabilidade();
    var _ehNotaDeOutroUsuario = n => n.user_id !== user.id;
    var _rotuloProprietario = n => equipePorId[n.user_id]?.nome || 'Colaborador';
    var _podeAvisarCorrecao = n => _ehGestorOuAdmin() && !!equipePorId[n.user_id];
    var _motivosDaNota = n => [!n.foto_path && 'sem anexo', !(n.valor > 0) && 'sem valor'].filter(Boolean);
    var _recalcularDuplicatas = () => {};
    var BrasilAPI = { formatar: c => 'CNPJ:' + c };
    var DB = { getFotoLocal: async () => null };
    var GDrive = {};
    var sb = { fotos: { url: async p => 'http://x/' + p } };
    var _extDeUrl = p => String(p).split('.').pop();
    var _extDoArquivo = () => 'jpg';
    var chamadas = [];
    var editarNota = id => chamadas.push('editar:' + id);
    var pedirCorrecaoNota = (id, o) => chamadas.push('pedir:' + id + ':' + o);
    var baixarFotoViewer = () => {}, compartilharFotoViewer = () => {};
    window.fetch = async () => ({ ok: true, blob: async () => new window.Blob(['x']) });
  `
  );
  w.eval(trecho('let _fotoSeq = [];', 'async function _esperarAnexo(a) {').replace(/^let /gm, 'var '));
  w.eval(ler('js/revisao.js'));
  const $ = (id) => w.document.getElementById(id);
  const t = () =>
    $('rev-overlay-nao-existe') || ($('rev-topo').textContent + ' ' + $('rev-painel').textContent).replace(/\s+/g, ' ');
  const tecla = (key, extra = {}) =>
    w.Revisao.tecla(new w.KeyboardEvent('keydown', { key, cancelable: true, ...extra }));
  const aberto = () => $('foto-viewer-overlay').style.display === 'flex';
  const botao = (acao) => w.document.querySelector(`#foto-viewer-overlay [data-rev="${acao}"]`);
  return { w, $, t, tecla, aberto, botao, chamadas: () => w.eval('chamadas.join()') };
}

async function parteRevisao() {
  console.log('Revisar na própria foto');
  const T = revisao();
  await T.w.verFoto('a');
  await pausa();
  confere(
    T.aberto() && T.$('foto-viewer-overlay').classList.contains('revisao'),
    'gestor: tocar na foto abre a revisão'
  );
  confere(
    /Revisando · Ana Silva/.test(T.t()) && /Nota 1 de 3 · Nov 2026/.test(T.t()),
    'cabeçalho com a pessoa e a posição, contando a nota sem anexo'
  );
  confere(
    /R\$ 119,13/.test(T.t()) &&
      /25\/11\/2026/.test(T.t()) &&
      /CNPJ:00000000000100/.test(T.t()) &&
      /801605/.test(T.t()) &&
      /RDM · Abastecimento/.test(T.t()),
    'valor, data, CNPJ, número e categoria'
  );
  confere(
    T.t().includes('Posto <b>Rota</b>') && !T.$('rev-painel').querySelector('b b'),
    'texto da nota não vira marcação'
  );
  confere(!/O app viu/.test(T.t()), 'sem problema, sem quadro "O app viu"');
  confere(T.$('foto-viewer-img').src === 'http://x/u1/a.jpg', 'a foto aparece');
  confere(T.botao('ant').disabled && !T.botao('prox').disabled, 'primeira nota: sem anterior');

  T.botao('prox').click();
  await pausa();
  confere(
    /Nota 2 de 3/.test(T.t()) && /O app viu: sem anexo, sem valor/.test(T.t()),
    'próxima: a nota sem anexo entra, com o que o app viu'
  );
  confere(
    /Nota sem anexo/.test(T.$('rev-aviso').textContent) &&
      T.$('rev-aviso').style.display !== 'none' &&
      T.$('foto-viewer-img').style.display === 'none',
    'no lugar da foto, "Nota sem anexo"'
  );

  T.tecla('ArrowRight');
  await pausa();
  confere(
    /Nota 3 de 3/.test(T.t()) && T.botao('prox').disabled && T.$('rev-aviso').style.display === 'none',
    'teclado → vai à última, que não tem próxima'
  );
  T.tecla('ArrowRight');
  await pausa();
  confere(/Nota 3 de 3/.test(T.t()), 'não passa do fim');
  T.tecla('ArrowLeft');
  T.tecla('ArrowLeft');
  await pausa();
  confere(/Nota 1 de 3/.test(T.t()), 'teclado ← volta');

  T.tecla('c', { ctrlKey: true });
  confere(T.chamadas() === '', 'Ctrl+C continua sendo copiar');
  T.tecla('p');
  confere(T.chamadas() === 'pedir:a:cartao', 'tecla P pede correção');

  const janela = T.w.document.createElement('div');
  janela.id = 'modal-pedir';
  T.w.document.body.appendChild(janela);
  T.tecla('ArrowRight');
  T.tecla('c');
  await pausa();
  confere(
    /Nota 1 de 3/.test(T.t()) && T.chamadas() === 'pedir:a:cartao',
    'com uma janela aberta, o teclado não mexe na revisão'
  );
  janela.remove();

  /* Corrigir e desistir: volta na mesma nota */
  T.botao('corrigir').click();
  await pausa();
  confere(
    T.chamadas().endsWith('editar:a') && !T.aberto() && T.w.Revisao.ativa(),
    'Corrigir esconde a foto e abre o formulário'
  );
  T.tecla('Escape');
  confere(T.w.Revisao.ativa(), 'Esc no formulário não encerra a revisão');
  T.w.Revisao.formFechou();
  await pausa(20);
  confere(T.aberto() && /Nota 1 de 3/.test(T.t()), 'fechou sem salvar: volta na mesma nota');

  /* Corrigir e salvar: vai à próxima; voltando, mostra o que foi salvo */
  T.botao('corrigir').click();
  await pausa();
  T.w.Revisao.salvou({ ...T.w.eval('_notas.a'), valor: 120 });
  T.w.Revisao.formFechou();
  await pausa(20);
  confere(T.aberto() && /Nota 2 de 3/.test(T.t()), 'salvou: volta já na próxima nota');
  T.tecla('ArrowLeft');
  await pausa();
  confere(/R\$ 120,00/.test(T.t()), 'a nota corrigida mostra o valor novo mesmo antes de a lista recarregar');

  T.tecla('ArrowRight');
  T.tecla('ArrowRight');
  await pausa();
  T.botao('corrigir').click();
  await pausa();
  T.w.Revisao.salvou({ ...T.w.eval('_notas.c'), valor: 51 });
  T.w.Revisao.formFechou();
  await pausa(20);
  confere(
    /Nota 3 de 3/.test(T.t()) && T.w.eval('toasts.join()').includes('última'),
    'salvou a última: fica nela e avisa'
  );

  T.tecla('Escape');
  confere(!T.aberto() && !T.w.Revisao.ativa(), 'Esc fecha');
  T.w.Revisao.formFechou();
  await pausa(20);
  confere(!T.aberto(), 'depois de fechada, salvar uma nota não reabre a revisão');

  /* lista própria (resumo do fechamento) e aviso de fechamento */
  let voltou = 0;
  await T.w.Revisao.abrir(['c', 'a'], 'c', () => voltou++);
  await pausa();
  confere(/Nota 1 de 2/.test(T.t()), 'abre com a lista que recebeu');
  T.botao('fechar').click();
  confere(voltou === 1, 'ao fechar, devolve para quem abriu');

  /* anexo que demora não passa por cima da nota seguinte */
  T.w.eval('sb.fotos.url = p => new Promise(r => setTimeout(() => r("http://x/" + p), p.endsWith("a.jpg") ? 30 : 1))');
  const lenta = T.w.verFoto('a');
  await pausa(1);
  await T.w.Revisao.ir(1);
  await T.w.Revisao.ir(1);
  await lenta;
  await pausa(40);
  confere(
    /Nota 3 de 3/.test(T.t()) && T.$('foto-viewer-img').src === 'http://x/u1/c.jpg',
    'resposta atrasada é ignorada'
  );
  T.w.fecharFotoViewer();
  const tarde = T.w.verFoto('a');
  T.w.fecharFotoViewer();
  await tarde;
  await pausa(40);
  confere(!T.aberto(), 'fechar durante o carregamento não reabre');

  const C = revisao({ papel: 'contabilidade' });
  await C.w.verFoto('a');
  await pausa();
  confere(!!C.botao('corrigir') && !C.botao('pedir'), 'contador corrige, sem "Pedir correção"');
  C.tecla('p');
  confere(C.chamadas() === '', 'e a tecla P não faz nada para ele');

  /* "⤢ Abrir" dentro do formulário é só ver o anexo: não vira revisão nem encerra a que está esperando */
  const F = revisao();
  const form = F.w.document.createElement('div');
  form.id = 'nota-form-overlay';
  form.style.display = 'none';
  F.w.document.body.appendChild(form);
  await F.w.verFoto('a');
  await pausa();
  F.botao('corrigir').click();
  form.style.display = 'flex';
  await F.w.verFoto('a');
  await pausa();
  confere(
    F.aberto() && !F.$('foto-viewer-overlay').classList.contains('revisao'),
    '"Abrir" no formulário mostra só o anexo'
  );
  F.w.fecharFotoViewer();
  confere(F.w.Revisao.ativa(), 'e fechar esse anexo não encerra a revisão');
  form.style.display = 'none';
  F.w.Revisao.formFechou();
  await pausa(20);
  confere(
    F.aberto() && F.$('foto-viewer-overlay').classList.contains('revisao'),
    'depois do formulário, a revisão volta'
  );

  /* 03/12/2026: formulário que sumiu sem passar pelo fecharFormNota deixava a revisão presa em "corrigindo", com todos os
     botões mudos, até o ✕ não encerrava */
  const S = revisao();
  await S.w.verFoto('a');
  await pausa();
  S.botao('corrigir').click();
  await pausa();
  await S.w.verFoto('a');
  await pausa();
  S.botao('prox').click();
  await pausa();
  confere(!S.w.Revisao.corrigindo() && /Nota 2 de 3/.test(S.t()), 'correção abandonada: Próxima volta a funcionar');
  S.botao('corrigir').click();
  confere(S.chamadas() === 'editar:a,editar:b', 'e Corrigir também');

  /* 03/12/2026: no computador a grade da revisão usa display !important. O seletor [style*='flex'] casava também com o
     "flex-direction" do visualizador ESCONDIDO: Corrigir não tirava a foto da frente e o formulário abria por trás */
  const grade = html.match(/(#foto-viewer-overlay\.revisao\[style[^\]]*\])\s*\{\s*display:\s*grid\s*!important/)?.[1];
  const D = revisao();
  const visor = () => D.$('foto-viewer-overlay');
  await D.w.verFoto('a');
  await pausa();
  confere(!!grade && visor().matches(grade), 'computador: revisão aberta usa a grade');
  D.botao('corrigir').click();
  confere(!visor().matches(grade), 'computador: Corrigir tira a foto da frente do formulário');
  D.w.Revisao.formFechou();
  await pausa(20);
  confere(visor().matches(grade), 'computador: fechado o formulário, a grade volta');

  const P = revisao({ papel: 'colaborador' });
  await P.w.verFoto('a');
  await pausa();
  confere(
    P.aberto() && !P.$('foto-viewer-overlay').classList.contains('revisao') && !P.w.Revisao.ativa(),
    'colaborador continua com a foto de sempre'
  );

  const A = revisao();
  await A.w.verFoto('a');
  await pausa();
  A.w._mostrarViewer({ url: 'http://x/z.jpg', ext: 'jpg', nome: 'z.jpg', html: 'z', blob: new A.w.Blob(['z']) });
  confere(
    !A.$('foto-viewer-overlay').classList.contains('revisao') && !A.w.Revisao.ativa(),
    'outro anexo no mesmo visualizador sai do modo revisão'
  );

  /* 01/12/2026: as faixas "Instalar o app" e "Versão nova" cobriam os botões da revisão */
  const I = revisao();
  const regra = I.w.document.createElement('style');
  regra.textContent = (html.match(/[^{}]*#instalar-faixa[^{}]*\{\s*display:\s*none;?\s*\}/g) || []).join('\n');
  I.w.document.head.appendChild(regra);
  I.w.document.body.insertAdjacentHTML(
    'beforeend',
    '<div id="instalar-faixa">x</div><div class="aviso-versao">y</div>'
  );
  const some = () =>
    ['#instalar-faixa', '.aviso-versao']
      .map((s) => I.w.getComputedStyle(I.w.document.querySelector(s)).display === 'none')
      .join();
  confere(some() === 'false,false', 'fora da revisão, as faixas aparecem');
  await I.w.verFoto('a');
  await pausa();
  confere(some() === 'true,true', 'na revisão, "Instalar o app" e "Versão nova" não cobrem os botões');
  I.botao('corrigir').click();
  await pausa();
  I.w.Revisao.formFechou();
  await pausa(20);
  confere(some() === 'true,true', 'continuam escondidas ao voltar do Corrigir');
  I.w.fecharFotoViewer();
  confere(some() === 'false,false', 'ao fechar a revisão, voltam');
}

/* ── 2. Pessoa anterior e próxima na ficha ──────────────── */
async function parteFicha() {
  console.log('Pessoa anterior e próxima');
  const dom = new JSDOM('<main id="app-content"></main>', { runScripts: 'dangerously' });
  const w = dom.window;
  w.eval(
    COMUM +
      `
    var MESES_LONGO = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    var ini = () => 'X';
    var FusoBR = { data: () => '30/11/2026', hora: () => '12:00', partes: () => ({ ano: 2026, mes: 11, dia: 30 }), hojeISO: () => '2026-11-30' };
    var _ehGestorOuAdmin = () => true;
    var equipePorId = {};
    var sb = { fechamento: { aguardando: async () => ({ notas: [] }), lista: async () => ({ fechados: [] }) } };
  `
  );
  w.DB = { getMeta: async () => [], setMeta: async () => {} };
  w.eval(ler('js/fechamento.js'));
  w.eval(
    app
      .slice(app.indexOf('const CATEGORIAS_CV = ['), app.indexOf('/* ─── Resumo de gastos e saldo devedor'))
      .replace(/^const /gm, 'var ')
  );
  w.eval(ler('js/gestor.js') + ';window.Gestor = Gestor;');

  const pessoas = [
    ['u1', 'Ana Silva'],
    ['u2', 'Bruno Lima'],
    ['u3', 'Carla Souza'],
  ]
    .map(([id, nome]) => ({ id, nome, email: id + '@x', role: 'colaborador', regime: 'rdm_rda', ativo: true }))
    .concat({ id: 'u9', nome: 'Zé Saiu', email: 'z@x', role: 'colaborador', ativo: false });
  const nota = (id, user_id, valor) => ({
    id,
    user_id,
    tipo: 'RDM',
    subtipo: 'Outros',
    valor,
    data: '2026-11-05',
    mes: 11,
    ano: 2026,
    deleted: false,
    foto_path: 'f',
    razao_social: 'P',
  });
  const notas = [nota('n1', 'u1', 50), nota('n2', 'u2', 900), nota('n3', 'u3', 300)];
  const sbG = {
    notas: {
      list: async (q) => notas.filter((n) => (!q.user_id || n.user_id === q.user_id) && (!q.mes || n.mes === q.mes)),
    },
    repasses: { list: async () => [] },
    colaboradores: { listTodos: async () => pessoas, get: async (id) => pessoas.find((p) => p.id === id) },
  };
  const eu = { id: 'g1', role: 'gestor', nome: 'Gil' };
  const el = w.document.getElementById('app-content');
  let desenho = Promise.resolve();
  const pintar = () => (desenho = w.Gestor.renderDashboard(el, sbG, eu, pintar, { mes: 11, ano: 2026 }));
  const barra = () => el.querySelector('.cdet-pessoas');
  const texto = () => (barra()?.textContent || '').replace(/\s+/g, ' ');
  const nomeFicha = () => el.querySelector('.cdet-nome, .cdet-hero')?.textContent || '';
  const tocar = async (d) => {
    barra().querySelector(`[data-viz="${d}"]`).click();
    await pausa();
    await desenho;
    await pausa();
  };

  await pintar();
  w.Gestor.eqAba('pessoas');
  w.Gestor.abrir('u3');
  await desenho;
  await pausa();
  confere(
    !!barra() && /2 de 3/.test(texto()),
    `da lista (maior gasto), Carla é a 2ª de 3, sem desativados (${texto()})`
  );
  confere(/Bruno Lima/.test(texto()) && /Ana Silva/.test(texto()), 'os botões dizem quem vem antes e depois');
  await tocar(1);
  confere(/Ana Silva/.test(nomeFicha()) && /3 de 3/.test(texto()), 'Próxima abre a ficha seguinte');
  confere(barra().querySelector('[data-viz="1"]').disabled, 'para na última');
  await tocar(-1);
  await tocar(-1);
  confere(
    /Bruno Lima/.test(nomeFicha()) && barra().querySelector('[data-viz="-1"]').disabled,
    'Anterior volta até a primeira'
  );

  w.Gestor.fechar();
  await desenho;
  w.Gestor.eqFiltro('ord', 'nome');
  w.Gestor.abrir('u2');
  await desenho;
  await pausa();
  confere(/2 de 3/.test(texto()) && texto().indexOf('Ana') < texto().indexOf('Carla'), 'em A–Z a ordem acompanha');

  w.Gestor.fechar();
  await desenho;
  w.Gestor.filtrar('carla');
  w.Gestor.abrir('u3');
  await desenho;
  await pausa();
  confere(!barra(), 'busca com uma pessoa só: sem barra');
  w.Gestor.fechar();
  await desenho;
  w.Gestor.filtrar('');

  w.Gestor.reset();
  w.eval(`equipePorId = ${JSON.stringify(Object.fromEntries(pessoas.map((p) => [p.id, p])))};`);
  w.Gestor.abrirDireto('u2');
  await pintar();
  await pausa();
  confere(/2 de 3/.test(texto()), 'ficha aberta direto (busca ou aviso): ordem de A–Z');
}

/* ── 3. Resumo do fechamento clicável ───────────────────── */
async function parteFechamento() {
  console.log('Resumo do fechamento clicável');
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  const w = dom.window;
  const nota = (id, extra = {}) => ({
    id,
    user_id: 'u1',
    dono_nome: 'Ana <Silva>',
    tipo: 'RDM',
    valor: 31,
    data: '2026-10-03',
    razao_social: 'Mercado ' + id,
    ...extra,
  });
  const resumo = {
    notas: 5,
    conferidas: null,
    sem_anexo: 2,
    sem_valor: 0,
    duplicatas: 1,
    pedidos_abertos: 1,
    pedidos_valor: 800.25,
    itens: {
      sem_anexo: [nota('s1'), nota('s2')],
      sem_valor: [],
      duplicatas: [nota('d1'), nota('d2')],
      pedidos: [{ id: 'p1', dono_nome: 'Ana', tipo: 'RDM', valor: 800.25, data: '2026-10-22' }],
    },
  };
  w.eval(
    COMUM +
      `
    var avisados = [], fechou = [], revisoes = [], idas = [], filas = 0, pedidos = 0;
    var _ehGestorOuAdmin = () => true;
    var mostrarAviso = async m => avisados.push(m);
    var pedirConfirmacao = async o => { avisados.push(o.mensagem); return false; };
    var FusoBR = { data: () => '', hora: () => '' };
    var _NL = String.fromCharCode(10);
    var _notasDesenhadas = new Map(), _notaPorId = id => _notasDesenhadas.get(id) || null;
    var _enviarFilaAntesDaFicha = async () => { filas++; };
    var abrirNotificacoes = t => idas.push(t);
    window.Revisao = { vale: () => true, abrir: (ids, id, voltar) => revisoes.push({ ids, id, voltar }) };
  `
  );
  w.eval(trecho('function _janelaApp(resolve, vazio) {', '/* string única → primeira linha é o título'));
  w.DB = { getMeta: async () => [], setMeta: async () => {} };
  w.resumoAtual = resumo;
  w.eval(`var sb = { fechamento: {
    lista: async () => ({ fechados: [] }),
    resumo: async () => { pedidos++; return window.resumoAtual; },
    fechar: async (a, m) => { fechou.push(a + '-' + m); return { fechados: [] }; },
  } };`);
  w.eval(ler('js/fechamento.js'));
  const janela = () => w.document.getElementById('modal-pedir');
  const t = () => (janela()?.textContent || '').replace(/\s+/g, ' ');
  const item = (k) => janela().querySelector(`[data-alerta="${k}"]`);
  const botao = (re) => [...janela().querySelectorAll('button')].find((b) => re.test(b.textContent));

  let fim = w.Fechamento.fechar({ ano: '2026', mes: '10' });
  await pausa();
  confere(!!janela() && /Fechar outubro\/2026\?/.test(t()), 'abre a janela do resumo');
  confere(
    !!item('sem_anexo') && !!item('duplicatas') && !!item('pedidos') && !item('sem_valor'),
    'só os alertas com algo são botões'
  );
  confere(
    !/Conferidas/.test(t()) && /Sem valor/.test(t()) && /Notas no mês/.test(t()),
    'as linhas sem alerta continuam informando'
  );
  item('sem_anexo').click();
  confere(
    /Mercado s1/.test(t()) && /Mercado s2/.test(t()) && t().includes('Ana <Silva>') && /Voltar ao resumo/.test(t()),
    'alerta abre a lista das notas'
  );
  janela().querySelector('[data-nota="s2"]').click();
  const r = w.eval('revisoes[0]');
  confere(
    r.ids.join() === 's1,s2' &&
      r.id === 's2' &&
      w.document.querySelector('.fech-resumo-janela').style.display === 'none' &&
      !janela(),
    'tocar na nota abre a revisão com a lista do alerta'
  );
  confere(
    w.eval('_notasDesenhadas.get("s2").razao_social') === 'Mercado s2',
    'a nota fica disponível para ver e corrigir'
  );
  const outra = w.eval('_janelaApp(() => {}, false)');
  outra.abrir();
  outra.fechar();
  confere(
    !!w.document.querySelector('.fech-resumo-janela'),
    'pedir correção (outra janela) não fecha o resumo que espera'
  );
  w.resumoAtual = { ...resumo, sem_anexo: 1, itens: { ...resumo.itens, sem_anexo: [nota('s1')] } };
  await r.voltar();
  await pausa();
  confere(
    janela().style.display !== 'none' && /Mercado s1/.test(t()) && !/Mercado s2/.test(t()) && w.eval('filas') === 1,
    'ao voltar, envia a correção e atualiza a lista'
  );
  botao(/Voltar ao resumo/).click();
  confere(/Sem anexo.*1/.test(item('sem_anexo').textContent.replace(/\s+/g, ' ')), 'o resumo mostra o número novo');
  botao(/Fechar mesmo assim/).click();
  await fim;
  confere(w.eval('fechou.join()') === '2026-10' && !janela(), 'fecha o mês pelo resumo');

  w.eval('fechou = []');
  w.resumoAtual = resumo;
  fim = w.Fechamento.fechar({ ano: '2026', mes: '10' });
  await pausa();
  item('pedidos').click();
  confere(/R\$ 800,25/.test(t()), 'lista dos pedidos abertos');
  botao(/Resolver nos pedidos/).click();
  await fim;
  confere(
    w.eval('idas.join()') === 'pedido' && w.eval('fechou.length') === 0 && !janela(),
    'leva aos pedidos sem fechar o mês'
  );

  fim = w.Fechamento.fechar({ ano: '2026', mes: '10' });
  await pausa();
  botao(/Voltar e resolver/).click();
  await fim;
  confere(w.eval('fechou.length') === 0 && !janela(), '"Voltar e resolver" não fecha');

  w.resumoAtual = { ...resumo, itens: undefined };
  w.eval('avisados = []');
  await w.Fechamento.fechar({ ano: '2026', mes: '10' });
  confere(
    !janela() && /Sem anexo: 2/.test(w.eval('avisados[0]')),
    'servidor antigo (sem as listas): a janela de antes'
  );
}

/* ── ligações no app ────────────────────────────────────── */
function parteLigacoes() {
  console.log('Ligações no app');
  const salvar = trecho('async function _salvarNotaInterno() {', 'async function editarNota(id) {');
  const iSalvou = salvar.indexOf('Revisao?.salvou(saved)'),
    iFecha = salvar.indexOf('fecharFormNota();', salvar.indexOf('_notaGravada = true'));
  confere(iSalvou > 0 && iSalvou < iFecha, 'salvar avisa a revisão antes de fechar o formulário');
  confere(
    trecho('function fecharFormNota() {', 'function atualizarBannerTipoLancamento').includes('Revisao?.formFechou()'),
    'fechar o formulário devolve à revisão'
  );
  confere(
    /Revisao\?\.ativa\?\.\(\)/.test(
      trecho('function _momentoBomParaRecarregar() {', 'async function _aplicarAtualizacao() {')
    ),
    'atualização automática espera a revisão'
  );
  confere(/Revisao\?\.tecla\(e\)/.test(app), 'o teclado passa pela revisão');
  confere(
    /* 05/12/2026: saiu da abertura para a segunda leva (carrega antes de o app entrar) */
    (/js\/revisao\.js\?v=\d+/.test(html) || /_SEGUNDA_LEVA = \[[^\]]*'revisao'/.test(app)) &&
      ler('sw.js').includes('./js/revisao.js'),
    'revisao.js carregado e guardado para uso sem internet'
  );
}

(async () => {
  for (const parte of [parteRevisao, parteFicha, parteFechamento, parteLigacoes]) {
    try {
      await parte();
    } catch (e) {
      confere(false, `${parte.name}: ${e.message}`);
    }
  }
  console.log(falhas ? `\n${falhas} caso(s) falharam.` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
})();
