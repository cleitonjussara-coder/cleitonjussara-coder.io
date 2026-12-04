#!/usr/bin/env node
// Verificação de 04/12/2026: depois da sincronização o Início tem de ser redesenhado.
//   node scripts/testar-inicio-pos-sync.js
// Defeito: o aviso "Sincronizado: 0 enviados, 30 recebidos" aparecia, mas o Início (a tela principal desde o build 194)
// continuava com "R$ 0,00" e "Ainda não há lançamentos" no primeiro login de um aparelho novo, e com valores velhos
// depois de cada sincronização, até a pessoa trocar de tela. O ouvinte de 'db-synced' só redesenhava home/notas/lixeira/saldo.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const app = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'app.js'), 'utf8').replace(/\r/g, '');
const de = "  window.addEventListener('db-synced', async (e) => {";
const ate = "  window.addEventListener('ocr-progress'";
const i = app.indexOf(de);
const f = app.indexOf(ate, i);
if (i < 0 || f < 0) throw new Error('trecho do db-synced não encontrado');
const ouvinte = app.slice(i, f);

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const dom = new JSDOM('<main id="app-content"></main>', { runScripts: 'dangerously', url: 'http://localhost/' });
const w = dom.window;
w.eval(`
  var viewAtual = 'inicio', desenhou = [], avisos = [];
  var driveOk = false, _pedidoEquipeTimer = 1, _enviandoAgora = false;
  var syncBadge = () => {}, pullFromDrive = async () => {}, carregarDadosLocais = async () => {};
  var renderInicio = () => desenhou.push('inicio'), renderHome = () => desenhou.push('home');
  var renderNotas = () => desenhou.push('notas'), renderNotasApagadas = () => desenhou.push('lixeira');
  var renderSaldo = () => desenhou.push('saldo');
  var toast = (m) => avisos.push(m), _avisarFalhaAnexo = () => {};
`);
w.eval(ouvinte);

const sincroniza = async (view, detail) => {
  w.eval(`viewAtual = '${view}'; desenhou = []; avisos = [];`);
  w.dispatchEvent(new w.CustomEvent('db-synced', { detail }));
  await new Promise((r) => setTimeout(r, 20));
  return { desenhou: w.eval('desenhou.slice()'), avisos: w.eval('avisos.slice()') };
};

(async () => {
  const r = await sincroniza('inicio', { ok: 0, pulled: 30 });
  confere(
    r.avisos.some((a) => /30 recebidos/.test(a)),
    'mostra o aviso "30 recebidos"'
  );
  confere(r.desenhou.includes('inicio'), 'no Início, a sincronização redesenha o Início');

  const h = await sincroniza('home', { ok: 1, pulled: 0 });
  confere(h.desenhou.includes('home') && !h.desenhou.includes('inicio'), 'no Painel redesenha só o Painel');

  const p = await sincroniza('perfil', { ok: 0, pulled: 2 });
  confere(p.desenhou.length === 0, 'no Perfil não redesenha nada (não apaga o que está sendo digitado)');

  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
