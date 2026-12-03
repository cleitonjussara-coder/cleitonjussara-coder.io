#!/usr/bin/env node
// Lote de notas (📚 Várias notas) e a marca de nota extra (build 687): no lote de Faturamento, só gestor/admin veem
// "⭐ Lançar como notas extras"; marcada, vale para todas as notas do lote (S.base.nota_extra) e cada nota ainda pode tirar a
// marca na conferência. Roda o lote-notas.js de verdade em jsdom, com o formulário simulado.
//   node scripts/testar-lote-nota-extra.js
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const fonte = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'lote-notas.js'), 'utf8');
let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};
const espera = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function janela(papel) {
  const w = new JSDOM('<!doctype html><body><div id="nota-form-overlay"><div class="form-body"></div></div></body>', {
    runScripts: 'outside-only',
    url: 'http://localhost/',
  }).window;
  w.URL.createObjectURL = () => 'blob:x';
  w.URL.revokeObjectURL = () => {};
  w.eval(`
    var papel = '${papel}';
    var _ehGestorOuAdmin = () => papel === 'gestor' || papel === 'admin';
    var esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    var _at = esc;
    var toasts = []; var toast = m => toasts.push(m);
    var equipePorId = { c1: { nome: 'Ana' } };
    var CATEGORIAS_SO_FATURAMENTO = [{ subtipo: 'Locação de Veículos' }];
    var _extDoArquivo = f => String(f.name).split('.').pop().toLowerCase();
    var _ehImagemExt = e => ['jpg','jpeg','png'].includes(e);
    var aberturas = [];
    var fotoBlob, fotoOriginal, fotoExt, fotoURL;
    var atualizarPreviewFoto = () => {}, extrairDadosDoXML = async () => {}, extrairDadosDaFoto = async () => {};
    var fecharFormNota = () => {};
    var abrirFormNota = async dados => { aberturas.push(dados); LoteNotas.formAberto(dados); };
    var salvarNota = async () => { LoteNotas.salvou({ id: 'n' + aberturas.length }); };
  `);
  w.eval(fonte);
  return w;
}
const xml = (w, n) => {
  const f = new w.File(['<nfeProc/>'], `nota${n}.xml`, { type: 'text/xml' });
  f.slice = () => ({ arrayBuffer: async () => new ArrayBuffer(4) });
  return f;
};
const caixa = (w) => w.document.getElementById('lote-extra');

(async () => {
  console.log('Quem vê a caixa');
  for (const p of ['colaborador', 'contabilidade']) {
    const w = janela(p);
    w.LoteNotas.abrir({ pagamento: 'empresa', user_id: 'c1' });
    confere(!caixa(w), `${p}: sem a caixa no lote de Faturamento`);
  }
  {
    const w = janela('gestor');
    w.LoteNotas.abrir({ pagamento: 'cv', user_id: 'c1' });
    confere(!caixa(w), 'gestor: sem a caixa fora do Faturamento');
  }
  {
    const w = janela('admin');
    w.LoteNotas.abrir({ pagamento: 'empresa', user_id: 'c1' });
    confere(!!caixa(w) && caixa(w).checked === false, 'admin: caixa no lote de Faturamento, desmarcada');
    confere(
      /Lançar como notas extras/.test(caixa(w).closest('label')?.textContent || ''),
      'rótulo "⭐ Lançar como notas extras"'
    );
  }

  console.log('"Enviar todas" com a caixa marcada');
  {
    const w = janela('gestor');
    const L = w.LoteNotas;
    L.abrir({ pagamento: 'empresa', user_id: 'c1' });
    caixa(w).checked = true;
    caixa(w).dispatchEvent(new w.Event('change', { bubbles: true }));
    confere(L._estado.base.nota_extra === true, 'marcar grava em S.base.nota_extra');
    L.adicionar([xml(w, 1), xml(w, 2), xml(w, 3)]);
    await espera();
    confere(
      L._estado.itens.every((i) => i.status === 'lida'),
      'as 3 notas ficaram prontas'
    );

    /* a 2ª nota tira a marca na conferência */
    L.conferir(1);
    const marcaConf = () => w.document.querySelector('#lote-conf input.lote-conf-extra');
    confere(!!marcaConf() && marcaConf().checked === true, 'conferência mostra a marca da nota, já marcada');
    marcaConf().checked = false;
    marcaConf().dispatchEvent(new w.Event('change', { bubbles: true }));
    L._mover(1);
    L._mover(-1);
    confere(marcaConf()?.checked === false, 'a nota guarda a escolha dela ao passar para outra');

    await L.enviar();
    for (let i = 0; i < 50 && L._estado.itens.some((x) => x.status !== 'salva'); i++) await espera(50);
    const marcas = w.aberturas.map((d) => d.nota_extra);
    confere(w.aberturas.length === 3, `as 3 notas passaram pelo formulário (${w.aberturas.length})`);
    confere(
      JSON.stringify(marcas) === '[true,false,true]',
      `cada nota vai com a sua marca (${JSON.stringify(marcas)})`
    );
    confere(
      w.aberturas.every((d) => d.pagamento === 'empresa' && d._lote === true),
      'continua sendo lote de Faturamento'
    );
  }

  console.log('Caixa desmarcada');
  {
    const w = janela('gestor');
    const L = w.LoteNotas;
    L.abrir({ pagamento: 'empresa', user_id: 'c1', nota_extra: true });
    confere(caixa(w).checked === true, 'reabrir com a base marcada mostra marcada');
    caixa(w).checked = false;
    caixa(w).dispatchEvent(new w.Event('change', { bubbles: true }));
    L.adicionar([xml(w, 1)]);
    await espera();
    await L.enviar();
    for (let i = 0; i < 30 && L._estado.itens.some((x) => x.status !== 'salva'); i++) await espera(50);
    confere(w.aberturas[0]?.nota_extra === false, 'desmarcada: a nota vai sem a marca');
  }
  {
    const w = janela('colaborador');
    const L = w.LoteNotas;
    L.abrir({ pagamento: 'empresa', user_id: 'c1', nota_extra: true });
    L.adicionar([xml(w, 1)]);
    await espera();
    await L.enviar();
    for (let i = 0; i < 30 && L._estado.itens.some((x) => x.status !== 'salva'); i++) await espera(50);
    confere(!w.aberturas[0]?.nota_extra, 'quem não é gestor/admin nunca manda a marca');
  }

  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
