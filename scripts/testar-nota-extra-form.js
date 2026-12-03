#!/usr/bin/env node
// Chave "Nota extra" no formulário da nota (build 687). Usa o index.html e o app.js de verdade, com jsdom:
//   node scripts/testar-nota-extra-form.js
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const raiz = path.join(__dirname, '..', 'rda-rdm-app');
const app = fs.readFileSync(path.join(raiz, 'js', 'app.js'), 'utf8').replace(/\r/g, '');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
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

const janela = (papel) => {
  const w = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/' }).window;
  w.eval(`
    var $ = id => document.getElementById(id);
    var user = { id: 'u1', nome: 'Ana', role: '${papel}' };
    var _pagamentoForcado = null;
    var avisos = [], toasts = [], salvas = [], fechado = 0, lote = [];
    var _salvandoNota = false, _baseFormNota = null, _semColaboradorForcado = false, _dupEquipeSemResposta = false;
    var fotoBlob = new Blob(['x'], { type: 'image/jpeg' }), fotoExt = 'jpg', viewAtual = 'despesas', _iniEqAberto = false, LANC_DIAS_LIMITE = 999;
    var equipePorId = {}, sb = null, notas = [], guardadas = {};
    var _ehContabilidade = () => user.role === 'contabilidade', _dataNoFuturo = () => null, _consumidorProibido = () => null;
    var _anexoUtilizavel = async () => true, _fotoEmBrancoBarrada = async () => false, _notaDuplicadaChave = () => false;
    var _semChaveNemQr = () => false, _acharDuplicata = () => null, _duplicadaNaEquipe = async () => null;
    var _candidataDoFormulario = () => ({}), _mesAnoDaData = () => [11, 2026], _ehPedagioNoForm = () => false;
    var _placaLimpa = x => x, _horaLimpa = x => x, _portalLimpo = x => x, _extDoArquivo = () => 'jpg';
    var _comprimirImagem = async (b, e) => ({ blob: b, ext: e }), _docPelaChave = () => null, _ehUrlNfse = () => false;
    var setLoading = () => {}, toast = (m) => toasts.push(m), mostrarAviso = async m => avisos.push(m);
    var _pedirAnexoObrigatorio = () => {}, syncBadge = async () => {}, fecharFormNota = () => fechado++;
    var carregarDadosLocais = async () => {}, renderDespesas = () => {}, renderInicio = () => {}, renderNotas = () => {};
    var renderEquipe = () => {}, _diasAtras = () => 0, syncToDrive = async () => {};
    var _notaPorId = id => guardadas[id] || null, _notaSemFotoId = () => false;
    var _digitos = s => String(s || '').replace(/\\D/g, '');
    var BrasilAPI = { formatar: x => x, limpar: x => String(x || '').replace(/\\D/g, '').padStart(14, '0') };
    var DB = { getMeta: async () => null, saveNota: async p => { const o = { ...p, id: p.id || 'novo-' + (salvas.length + 1) }; salvas.push(o); return o; },
      saveFotoLocal: async () => {} };
    window.LoteNotas = { salvou: n => { lote.push(n.id); return true; } };
  `);
  w.eval(var_(trecho('function _ehGestorOuAdmin() {', '/* Petermann Documentos')));
  w.eval(var_(trecho('function _ajustarNotaExtra(', '\n}\n') + '\n}\n'));
  w.eval(var_(trecho('async function salvarNota() {', 'async function editarNota(id) {')));
  return w;
};

const grupo = (w) => w.document.getElementById('nf-nota-extra-group');
const caixa = (w) => w.document.getElementById('nf-nota-extra');
const visivel = (w) => !!grupo(w) && grupo(w).style.display !== 'none';

async function salvar(w, id) {
  const d = w.document;
  d.getElementById('nf-id').value = id || '';
  d.getElementById('nf-tipo').value = 'RDM';
  d.getElementById('nf-data').value = '2026-11-20';
  d.getElementById('nf-valor').value = '50';
  await w.salvarNota();
  if (!w.salvas.length) console.log('    (nada salvo)', w.toasts, w.avisos);
  return w.salvas[w.salvas.length - 1];
}

async function main() {
  console.log('1. Formulário traz o campo');
  {
    const w = janela('gestor');
    confere(!!caixa(w) && caixa(w).type === 'checkbox', 'existe o checkbox nf-nota-extra');
    const dica = w.document.getElementById(caixa(w)?.getAttribute('aria-describedby') || '-');
    confere(
      !!dica && /Só gestor\/admin veem/.test(dica.textContent),
      'a dica está ligada ao checkbox (aria-describedby)'
    );
    confere(/⭐ Nota extra/.test(grupo(w)?.textContent || ''), 'rótulo "⭐ Nota extra"');
    confere(
      /Só gestor\/admin veem\. Fica numa pasta separada do Faturamento e só soma quando você ligar 'incluir notas extras'\./.test(
        (grupo(w)?.textContent || '').replace(/\s+/g, ' ')
      ),
      'dica explica a pasta separada e a chave'
    );
    confere(grupo(w)?.style.display === 'none', 'nasce escondido');
  }

  console.log('2. Quem vê');
  for (const [papel, esperado] of [
    ['gestor', true],
    ['admin', true],
    ['colaborador', false],
    ['contabilidade', false],
  ]) {
    const w = janela(papel);
    w.eval("_pagamentoForcado = 'empresa'");
    w.eval('_ajustarNotaExtra(true)');
    confere(visivel(w) === esperado, `${papel} em nota de Faturamento: ${esperado ? 'aparece' : 'não aparece'}`);
    confere(caixa(w).checked === esperado, `${papel}: marca ${esperado ? 'preenchida' : 'não entra'}`);
  }

  console.log('3. Pagamento diferente de empresa');
  {
    const w = janela('gestor');
    w.eval("_pagamentoForcado = 'empresa'");
    w.eval('_ajustarNotaExtra(true)');
    confere(visivel(w) && caixa(w).checked, 'em Faturamento, aparece marcado');
    w.eval('_pagamentoForcado = null');
    w.eval('_ajustarNotaExtra()');
    confere(!visivel(w), 'fora do Faturamento, some');
    confere(caixa(w).checked === false, 'e a marca é zerada');
    w.eval("_pagamentoForcado = 'empresa'");
    w.eval('_ajustarNotaExtra()');
    confere(visivel(w) && caixa(w).checked === false, 'voltando ao Faturamento não ressuscita a marca');
    const sel = w.document.getElementById('nf-pagamento');
    confere(/_ajustarNotaExtra/.test(sel.getAttribute('onchange') || ''), 'trocar o pagamento reavalia a chave');
  }

  console.log('4. Gravação');
  {
    const w = janela('gestor');
    w.eval("_pagamentoForcado = 'empresa'");
    w.eval('_ajustarNotaExtra(false)');
    caixa(w).checked = true;
    const p = await salvar(w, '');
    confere(p.nota_extra === true && p.pagamento === 'empresa', 'gestor: payload leva nota_extra=true');
    caixa(w).checked = false;
    const q = await salvar(w, '');
    confere(q.nota_extra === false, 'desmarcada: nota_extra=false (boolean, nunca ausente)');
    // marcada mas o pagamento deixou de ser empresa: não vai marcada
    caixa(w).checked = true;
    w.eval('_pagamentoForcado = null');
    const r = await salvar(w, '');
    confere(r.nota_extra === false, 'nota que não é de Faturamento nunca vai como extra');
  }
  for (const papel of ['colaborador', 'contabilidade']) {
    const w = janela(papel);
    w.eval(
      "guardadas['n1'] = { id: 'n1', pagamento: 'empresa', nota_extra: true, user_id: 'u1' }; guardadas['n2'] = { id: 'n2', pagamento: 'empresa', nota_extra: false, user_id: 'u1' };"
    );
    w.eval("_pagamentoForcado = 'empresa'");
    w.eval('_ajustarNotaExtra(true)');
    const p = await salvar(w, 'n1');
    confere(p.nota_extra === true, `${papel} editando nota extra: a marca é preservada`);
    const q = await salvar(w, 'n2');
    confere(q.nota_extra === false, `${papel} editando nota comum: continua sem marca`);
    const n = await salvar(w, '');
    confere(n.nota_extra === false, `${papel} lançando nota nova: sem marca`);
  }

  console.log('5. Fechar o formulário');
  {
    const w = janela('gestor');
    w.eval("_pagamentoForcado = 'empresa'");
    w.eval('_ajustarNotaExtra(true)');
    const f = trecho('function fecharFormNota() {', '\n}\n') + '\n}\n';
    confere(/_ajustarNotaExtra\(\)/.test(f), 'fecharFormNota limpa a chave');
  }

  console.log('6. Abertura e lote');
  {
    const ab = trecho('async function abrirFormNota(', 'window.Fechamento?.abrirForm(dados)');
    confere(
      /_ajustarNotaExtra\(\s*!!dados\.nota_extra\s*\)/.test(ab),
      'abrirFormNota preenche a partir da nota (true, 1 ou "1" marcam)'
    );
    const lote = fs.readFileSync(path.join(raiz, 'js', 'lote-notas.js'), 'utf8');
    confere(/const dados = \{ \.\.\.S\.base,/.test(lote), 'o lote reabre o formulário com S.base (leva a marca)');
    const g = fs.readFileSync(path.join(raiz, 'js', 'gestor.js'), 'utf8');
    confere(/foto_path,pagamento,nota_extra'/.test(g), 'lista do Faturamento traz nota_extra');
    confere(/razao_social,nota_extra'/.test(g), 'lista do Resumo da Equipe traz nota_extra');
  }

  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
