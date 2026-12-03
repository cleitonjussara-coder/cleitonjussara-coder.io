#!/usr/bin/env node
// Fase 1 da verificação de 30/11/2026: cinco defeitos. Roda as funções tiradas do próprio app.js, com jsdom:
//   node scripts/testar-fase1.js
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const app = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'app.js'), 'utf8').replace(/\r/g, '');
const trecho = (de, ate) => {
  const i = app.indexOf(de);
  const f = app.indexOf(ate, i + de.length);
  if (i < 0 || f < 0) throw new Error('trecho: ' + de);
  return app.slice(i, f);
};
const var_ = (t) => t.replace(/^(const|let) /gm, 'var ');
let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const janela = (html) => {
  const w = new JSDOM(html || '<div></div>', { runScripts: 'outside-only', url: 'http://localhost/' }).window;
  w.eval(`
    var $ = id => document.getElementById(id);
    var esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    var _at = esc;
    var brl = v => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',');
    var fmtDataBR = d => d, fmtData = d => d;
    var _digitos = s => String(s || '').replace(/\\D/g, '');
    var BrasilAPI = { formatar: x => x, limpar: x => String(x || '').replace(/\\D/g, '').padStart(14, '0') };
  `);
  return w;
};

/* ── 1. falha ao salvar não é muda e não perde a foto ───────────── */
async function salvar() {
  console.log('1. Salvar nota quando o aparelho não guarda a foto');
  const campos = [
    'nf-id',
    'nf-tipo',
    'nf-valor',
    'nf-data',
    'nf-owner-id',
    'nf-consumidor',
    'nf-chave',
    'nf-cnpj',
    'nf-razao',
    'nf-obs',
    'nf-numero',
    'nf-serie',
    'nf-qr-url',
    'nf-documento',
    'nf-subtipo',
    'nf-hora',
    'nf-placa',
    'nf-portal',
    'nf-pagamento',
    'nf-uf',
    'nf-metodo',
  ];
  const w = janela(campos.map((i) => `<input id="${i}">`).join('') + '<button id="nf-btn-salvar"></button>');
  w.eval(`
    var avisos = [], toasts = [], salvas = [], fotos = [], fechado = 0, lote = [], falharFoto = true, falharNota = false;
    var _salvandoNota = false, _notaAtual, _baseFormNota = null, _semColaboradorForcado = false, _pagamentoForcado = null, _dupEquipeSemResposta = false;
    var fotoBlob = new Blob(['x'], { type: 'image/jpeg' }), fotoExt = 'jpg', viewAtual = 'despesas', _iniEqAberto = false, LANC_DIAS_LIMITE = 999;
    var user = { id: 'u1', nome: 'Ana' }, equipePorId = {}, sb = null, notas = [];
    var _ehGestorOuAdmin = () => false, _ehContabilidade = () => false, _dataNoFuturo = () => null, _consumidorProibido = () => null, _anexoUtilizavel = async () => true;
    var _fotoEmBrancoBarrada = async () => false, _notaDuplicadaChave = () => false, _semChaveNemQr = () => false, _acharDuplicata = () => null;
    var _duplicadaNaEquipe = async () => null, _candidataDoFormulario = () => ({}), _mesAnoDaData = () => [11, 2026], _ehPedagioNoForm = () => false;
    var _placaLimpa = x => x, _horaLimpa = x => x, _portalLimpo = x => x, _extDoArquivo = () => 'jpg', _comprimirImagem = async (b, e) => ({ blob: b, ext: e });
    var _docPelaChave = () => null, _ehUrlNfse = () => false, setLoading = () => {}, toast = (m) => toasts.push(m);
    var mostrarAviso = async m => avisos.push(m), _pedirAnexoObrigatorio = () => {}, syncBadge = async () => {}, fecharFormNota = () => fechado++;
    var carregarDadosLocais = async () => {}, renderDespesas = () => {}, renderInicio = () => {}, renderNotas = () => {}, renderEquipe = () => {};
    var _diasAtras = () => 0, syncToDrive = async () => {};
    var _notaPorId = id => salvas.filter(n => n.id === id).pop() || null;
    var DB = {
      getMeta: async () => null,
      saveNota: async p => { if (falharNota) throw new Error('QuotaExceededError'); const o = { ...p, id: p.id || 'novo-' + (salvas.length + 1) }; salvas.push(o); return o; },
      saveFotoLocal: async (id) => { if (falharFoto) throw new Error('QuotaExceededError'); fotos.push(id); },
    };
    window.LoteNotas = { salvou: n => { lote.push(n.id); return true; } };
  `);
  w.eval(var_(trecho('async function salvarNota() {', 'async function editarNota(id) {')));
  const preencher = () => {
    w.document.getElementById('nf-tipo').value = 'RDM';
    w.document.getElementById('nf-data').value = '2026-11-20';
    w.document.getElementById('nf-valor').value = '50';
  };
  preencher();
  let escapou = null;
  await w.salvarNota().catch((e) => {
    escapou = e;
  });
  confere(!escapou, 'o erro não escapa calado');
  confere(
    w.avisos.length === 1 && /foto/i.test(w.avisos[0]) && /Salvar/.test(w.avisos[0]),
    'aparece um aviso dizendo que a foto não foi guardada e o que fazer'
  );
  confere(w.fechado === 0, 'o formulário continua aberto, com a foto');
  confere(
    w.document.getElementById('nf-id').value === 'novo-1',
    'o formulário passa a apontar para a nota criada (não cria outra)'
  );
  confere(w.salvas[w.salvas.length - 1].foto_local === null, 'a nota não fica marcada como "com anexo" sem a foto');
  confere(!w.toasts.some((t) => /^Nota salva/.test(t)), 'não diz "Nota salva"');
  confere(w.document.getElementById('nf-btn-salvar').disabled === false, 'o botão Salvar volta a funcionar');

  w.falharFoto = false;
  await w.salvarNota();
  confere(new Set(w.salvas.map((n) => n.id)).size === 1, 'tocar de novo salva a MESMA nota');
  confere(w.fotos.join() === 'novo-1' && w.fechado === 1, 'a foto é guardada e o formulário fecha');
  confere(w.lote.join() === 'novo-1', 'no lançamento de várias notas, o lote segue para a próxima');

  w.eval('falharNota = true; avisos = []; toasts = []; fechado = 0;');
  w.document.getElementById('nf-id').value = '';
  preencher();
  escapou = null;
  await w.salvarNota().catch((e) => {
    escapou = e;
  });
  confere(
    !escapou && w.avisos.length === 1 && /não foi salva/i.test(w.avisos[0]) && w.fechado === 0,
    'se nem a nota grava, avisa e mantém o formulário'
  );

  w.eval("falharNota = false; avisos = []; toasts = []; renderDespesas = () => { throw new Error('tela'); };");
  w.document.getElementById('nf-id').value = '';
  preencher();
  await w.salvarNota().catch((e) => {
    escapou = e;
  });
  confere(
    !escapou && !w.avisos.some((a) => /não foi salva/i.test(a)) && w.toasts.some((t) => /salva/i.test(t)),
    'erro DEPOIS de gravar não diz que a nota se perdeu'
  );
}

/* ── 2. atualização automática não recarrega Documentos nem a Folha ─ */
function recarga() {
  console.log('2. Atualização automática');
  const w = janela('<div id="app-content"></div>');
  Object.defineProperty(w.document, 'hidden', { value: false, configurable: true }); // o jsdom nasce "escondido"
  w.eval(
    'var _salvandoRepasse = false, _salvandoNota = false, _lendoFoto = 0, _formEsperandoLeitura = false, viewAtual = "inicio";'
  );
  w.eval(trecho('function _momentoBomParaRecarregar() {', 'async function _aplicarAtualizacao()'));
  const ct = w.document.getElementById('app-content');
  const bom = () => w.eval('_momentoBomParaRecarregar()');
  confere(bom() === true, 'no Início pode atualizar');
  w.viewAtual = 'documentos';
  confere(bom() === false, 'em Documentos (envio e assinatura) não recarrega');
  w.viewAtual = 'equipe';
  ct.innerHTML = '<div class="eqp cf"></div>';
  confere(bom() === false, 'com o Custo da folha aberto não recarrega');
  ct.innerHTML = '';
  w.CustoFolha = { temRascunho: () => true };
  confere(bom() === false, 'com valor da folha digitado e não salvo não recarrega');
  w.CustoFolha = { temRascunho: () => false };
  w.viewAtual = 'arquivos';
  ct.innerHTML = '<div class="arq-grupo arq-folha-form"></div>';
  confere(bom() === false, 'com o envio de holerite aberto não recarrega');
  ct.innerHTML = '<div class="arq-folha-apagar"></div>';
  confere(bom() === false, 'escrevendo o motivo de apagar não recarrega');
  ct.innerHTML = '<div class="arq-grupo"></div>';
  confere(bom() === true, 'em Arquivos sem formulário pode atualizar');

  /* o rascunho do custo da folha é informado pelo próprio módulo */
  const cf = janela('<div id="el"></div>');
  cf.toast = () => {};
  cf.eval(fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'custo-folha.js'), 'utf8'));
  const el = cf.document.getElementById('el');
  cf.CustoFolha.desenhar({ el, cabecalho: '', mes: 11, ano: 2026, linhas: [], usuarioId: 'g' });
  el.querySelector('.cf-inserir').click();
  confere(cf.CustoFolha.temRascunho?.() === false, 'formulário da folha aberto sem digitar não conta como rascunho');
  const campo = el.querySelector('input[data-cf-f="valor"]');
  campo.value = '10';
  campo.dispatchEvent(new cf.Event('input'));
  confere(cf.CustoFolha.temRascunho?.() === true, 'depois de digitar, conta');
}

/* ── 3. duplicata entre notas da equipe ─────────────────────────── */
function duplicatas() {
  console.log('3. Duplicata da equipe nas listas');
  const w = janela();
  w.eval('var notas = [], notasEquipe = [], papel = "gestor"; var _ehGestorOuAdmin = () => papel === "gestor";');
  w.eval(var_(trecho('function _mesmoFornecedor(a, b) {', '/* ── Duplicata contra a EQUIPE inteira')));
  w.eval(var_(trecho('let _dupMapa = new Map();', 'function _resumoNota(n)')));
  const nota = (id, extra = {}) => ({
    id,
    user_id: 'ana',
    tipo: 'RDA',
    valor: 87.5,
    data: '2026-11-07',
    cnpj: '11222333000181',
    numero: '4521',
    ...extra,
  });
  w.notasEquipe = [nota('a'), nota('b', { user_id: 'joao' })];
  w._recalcularDuplicatas(w.notas);
  confere(w.eval('_dupMapa.has("a") && _dupMapa.has("b")'), 'gestor: par repetido da equipe é marcado');
  w.notasEquipe = [nota('a')];
  w._recalcularDuplicatas(w.notas);
  confere(w.eval('_dupMapa.size') === 0, 'uma nota só não é duplicata');
  w._recalcularDuplicatas(w.notas, [nota('a')]);
  confere(w.eval('_dupMapa.size') === 0, 'a mesma nota vinda da ficha e do aparelho não é duplicata dela mesma');
  w._recalcularDuplicatas(w.notas, [nota('c', { user_id: 'joao' })]);
  confere(w.eval('_dupMapa.has("c") && _dupMapa.has("a")'), 'nota que só a ficha conhece é conferida contra a equipe');
  w.notasEquipe = [nota('a')];
  w._recalcularDuplicatas(w.notas, [nota('a', { deleted: true }), nota('c')]);
  confere(w.eval('_dupMapa.size') === 0, 'a cópia da ficha (apagada) vale mais que a antiga do aparelho');
  w.papel = 'colaborador';
  w.notasEquipe = [nota('a'), nota('b')];
  w._recalcularDuplicatas([]);
  confere(w.eval('_dupMapa.size') === 0, 'colaborador não compara com lista de equipe');
}

/* ── 4. "✓ ok" só quando não falta nada ─────────────────────────── */
function selo() {
  console.log('4. Selo do cartão da nota');
  const w = janela();
  w.eval('var _dupMapa = new Map(); var _dataNoFuturo = () => null;');
  w.eval(trecho('function _statusNota(n) {', '/* Nota igual ATIVA do mesmo dono'));
  w.eval(trecho('function _fotoMarcadaEmBranco(n) {', '/* Notas com alguma pendência'));
  const s = (n) => w._statusNota({ id: 'x', valor: 10, foto_path: 'f', data: '2026-11-01', ...n });
  confere(/✓ ok/.test(s({})), 'nota completa: ✓ ok');
  confere(
    /sem anexo/.test(s({ foto_path: null })) && !/✓ ok/.test(s({ foto_path: null })),
    'sem anexo: diz "sem anexo", não "ok"'
  );
  confere(
    /foto em branco/.test(s({ foto_em_branco: true })) && !/✓ ok/.test(s({ foto_em_branco: true })),
    'foto em branco: diz isso'
  );
  confere(!/✓ ok/.test(s({ valor: 0 })), 'sem valor: não diz ok');
  w.eval('_dupMapa.set("x", {})');
  confere(!/✓ ok/.test(s({})), 'possível duplicata: não diz ok');
  w.eval('_dupMapa.clear()');
  confere(/pendente/.test(s({ synced: false, foto_path: null })), 'não enviada continua "pendente"');
  confere(/falhou/.test(s({ sync_status: 'failed' })), 'falha de envio continua "falhou"');
}

/* ── 5. "Ver o que falta" abre só a pessoa escolhida ────────────── */
function fila() {
  console.log('5. Fila de decisões → O que falta corrigir');
  const w = janela('<body></body>');
  w.eval(`
    var _avisosPend = new Map(), _avisosCartaoVistos = new Set(), toasts = [];
    var lista = [
      { nota: { id: 'a1', user_id: 'ana', user_nome: 'Ana', tipo: 'RDM', razao_social: 'Posto A', valor: 1 }, motivos: ['sem anexo'] },
      { nota: { id: 'b1', user_id: 'bia', user_nome: 'Bia', tipo: 'RDM', razao_social: 'Posto B', valor: 1 }, motivos: ['sem anexo'] },
      { nota: { id: 'f1', user_id: null, tipo: 'RDM', razao_social: 'Posto F', valor: 1 }, motivos: ['sem anexo'] },
    ];
    var _notasComPendencia = () => lista, _ehGestorOuAdmin = () => true, _ehNotaDeOutroUsuario = () => true;
    var _rotuloProprietario = n => n.user_id ? n.user_nome : 'Faturamento', _fmtEnvioServidor = () => null, _podeAvisarCorrecao = () => false;
    var _marcarPendenciasFantasma = async () => {}, _carregarAvisosPend = async () => {}, toast = m => toasts.push(m);
    var equipePorId = { ana: { nome: 'Ana' }, bia: { nome: 'Bia' } };
  `);
  w.eval(
    trecho(
      'function abrirPendencias(',
      '/* ═══════════════════════════════════════════════════════════\n   AVISO PARA CORRIGIR NOTA — lado do gestor/admin'
    )
  );
  const texto = () => w.document.getElementById('pend-overlay')?.textContent || '';
  const fecha = () => w.document.getElementById('pend-overlay')?.remove();
  w.abrirPendencias('ana');
  confere(/Posto A/.test(texto()) && !/Posto B|Posto F/.test(texto()), 'só as notas da Ana');
  confere(/Ana/.test(w.document.querySelector('#pend-overlay h3')?.textContent || ''), 'o título diz de quem é');
  const todos = [...w.document.querySelectorAll('#pend-overlay button')].find((b) =>
    /Ver de todos/.test(b.textContent)
  );
  confere(!!todos && /3/.test(todos.textContent), 'há o botão "Ver de todos (3)"');
  fecha();
  w.abrirPendencias('');
  confere(/Posto F/.test(texto()) && !/Posto A|Posto B/.test(texto()), 'dono vazio = só o Faturamento sem colaborador');
  fecha();
  w.abrirPendencias();
  confere(
    /Posto A/.test(texto()) && /Posto B/.test(texto()) && /Posto F/.test(texto()),
    'sem pessoa: todas, como antes'
  );
  confere((texto().match(/sem anexo/g) || []).length === 6, 'cada cartão mantém o motivo e o lugar do anexo');
  const agir = trecho('function agirDecisao(i) {', '/* abre a ficha da pessoa');
  confere(
    /abrirPendencias\(x\.dono\)/.test(agir) && /tipo: 'corrigir',\s*dono: k/.test(app),
    'a fila passa a pessoa do item'
  );
}

(async () => {
  for (const parte of [salvar, recarga, duplicatas, selo, fila]) {
    try {
      await parte();
    } catch (e) {
      confere(false, parte.name + ' estourou: ' + e.message);
    }
  }
  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
  process.exit(falhas ? 1 : 0);
})();
