#!/usr/bin/env node
// Proteção dos dados do aparelho e versão no login (05/12/2026, verificação de 04/12, itens 10 e 11):
//   node scripts/testar-protecao-dados.js
// Roda _protegerDadosDoAparelho e _mostrarProtecaoDados do app.js de verdade contra navigator.storage simulado.
const fs = require('fs');
const path = require('path');

const app = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'app.js'), 'utf8').replace(/\r/g, '');
const html = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'index.html'), 'utf8');
const recorta = (de, ate) => {
  const i = app.indexOf(de);
  const f = app.indexOf(ate, i);
  if (i < 0 || f < 0) throw new Error('trecho não encontrado: ' + de);
  return app.slice(i, f);
};
const codigo = recorta('async function _protegerDadosDoAparelho() {', 'async function onLogin(authUser) {');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const el = { textContent: '', style: { display: 'none' } };
const $ = (id) => (id === 'perfil-protecao' ? el : null);
const monta = (navigator) =>
  // eslint-disable-next-line no-new-func
  new Function('navigator', '$', codigo + '\nreturn { _protegerDadosDoAparelho, _mostrarProtecaoDados };')(
    navigator,
    $
  );

const storage = (jaTem, concede) => {
  const s = { pedidos: 0, protegido: jaTem };
  s.persisted = async () => s.protegido;
  s.persist = async () => {
    s.pedidos++;
    s.protegido = concede;
    return concede;
  };
  return s;
};

(async () => {
  // 1) ainda não protegido e o navegador concede
  let st = storage(false, true);
  let f = monta({ storage: st });
  confere(
    (await f._protegerDadosDoAparelho()) === true && st.pedidos === 1,
    'sem proteção: pede uma vez e fica protegido'
  );

  // 2) já protegido: não pede de novo (no Firefox o pedido abre uma pergunta)
  st = storage(true, true);
  f = monta({ storage: st });
  confere((await f._protegerDadosDoAparelho()) === true && st.pedidos === 0, 'já protegido: não pede de novo');

  // 3) navegador recusa
  st = storage(false, false);
  f = monta({ storage: st });
  confere((await f._protegerDadosDoAparelho()) === false, 'navegador recusa: devolve false, sem erro');

  // 4) navegador sem suporte: não quebra
  f = monta({});
  confere((await f._protegerDadosDoAparelho()) === null, 'navegador sem navigator.storage: segue como antes');

  // 5) Perfil
  f = monta({ storage: storage(true, true) });
  await f._mostrarProtecaoDados();
  confere(el.style.display === '' && /🔒/.test(el.textContent), 'Perfil mostra "protegidas" quando concedido');
  f = monta({ storage: storage(false, false) });
  await f._mostrarProtecaoDados();
  confere(
    /⚠️/.test(el.textContent) && /iPhone/.test(el.textContent),
    'Perfil avisa e orienta quando não está protegido'
  );
  el.style.display = 'none';
  f = monta({});
  await f._mostrarProtecaoDados();
  confere(el.style.display === 'none', 'Perfil esconde a linha quando o navegador não sabe dizer');

  // 6) chamadas no lugar certo
  confere(
    /_protegerDadosDoAparelho\(\)\.catch/.test(recorta('async function onLogin(authUser) {', '\n}\n')),
    'login pede a proteção'
  );
  confere(/_mostrarProtecaoDados\(\)\.catch/.test(app), 'Perfil pinta a linha de proteção');

  // item 11: versão com o número da publicação no login
  const versoesLogin = app.match(/<p class="auth-versao">[^<]*<\/p>/g) || [];
  confere(
    versoesLogin.length === 2 && versoesLogin.every((v) => v.includes('${APP_BUILD}')),
    'tela de login mostra "Versão v4 · N" nas duas variantes'
  );

  // item 9: texto do caminho sem a nota não promete salvar sem anexo
  confere(!html.includes('preencher e anexar depois'), 'texto antigo "anexar depois" saiu da tela');
  confere(html.includes('Preencher os dados primeiro (a foto é pedida no fim)'), 'texto novo no lugar');

  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
