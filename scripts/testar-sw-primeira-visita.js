#!/usr/bin/env node
// Verificação de 04/12/2026: no primeiro acesso de um aparelho a página recarregava sozinha.
//   node scripts/testar-sw-primeira-visita.js
// Sem service worker ainda, o worker novo instala, assume (clients.claim) e dispara 'controllerchange'; o index.html
// recarregava. No teste a recarga caiu no meio do login e apagou e-mail e senha. Em rede lenta a instalação baixa o
// app inteiro (~2,9 MB) e a recarga chega quando a pessoa já está digitando. Na primeira visita o código já veio da
// rede: não há versão velha para trocar. Atualização de quem já tinha worker continua recarregando.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const html = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'index.html'), 'utf8').replace(/\r/g, '');
const i = html.indexOf("      if ('serviceWorker' in navigator) {");
const f = html.indexOf('</script>', i);
if (i < 0 || f < 0) throw new Error('script do service worker não encontrado no index.html');
const script = html.slice(i, f);

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

async function abre(comControle) {
  const dom = new JSDOM('<body></body>', { runScripts: 'outside-only', url: 'http://localhost/' });
  const w = dom.window;
  const ouvintes = {};
  let recargas = 0;
  const sw = {
    controller: comControle ? {} : null,
    addEventListener: (ev, fn) => (ouvintes[ev] = fn),
    register: () => Promise.resolve({ update: () => Promise.resolve(), waiting: null, addEventListener: () => {} }),
  };
  Object.defineProperty(w.navigator, 'serviceWorker', { value: sw, configurable: true });
  w._recarregar = () => recargas++;
  w._momentoBomParaRecarregar = () => true;
  w.eval(script.replace(/location\.reload\(\)/g, '_recarregar()'));
  await new Promise((r) => setTimeout(r, 20));
  sw.controller = {};
  if (ouvintes.controllerchange) ouvintes.controllerchange();
  return recargas;
}

(async () => {
  confere((await abre(false)) === 0, 'primeira visita (sem worker): não recarrega quando o worker assume');
  confere((await abre(true)) === 1, 'aparelho com worker: versão nova assume e recarrega uma vez');
  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
