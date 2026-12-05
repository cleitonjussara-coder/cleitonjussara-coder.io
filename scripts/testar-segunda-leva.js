#!/usr/bin/env node
// Abertura em 3G (05/12/2026): os arquivos que a tela de login não usa saíram do index.html (a "segunda leva").
//   node scripts/testar-segunda-leva.js
// Confere: (1) nenhum deles está mais no index.html e o sw.js guarda todos (sem internet vêm do cache);
// (2) a lista do app.js tem exatamente esses arquivos, na ordem em que estavam no index.html;
// (3) todo caminho que entra no app (onLogin, modo local, demonstração) espera a segunda leva ANTES de abrir o banco;
// (4) carregarSegundaLeva de verdade: baixa uma vez só, executa na ordem (async = false), tenta de novo depois de falhar;
// (5) a tela de login dispara o download logo depois de aparecer.
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..', 'rda-rdm-app');
const ler = (f) => fs.readFileSync(path.join(raiz, f), 'utf8').replace(/\r/g, '');
let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const LEVA = [
  'ocr',
  'scanner',
  'foto-branca',
  'recorte',
  'editor-foto',
  'lote-notas',
  'custo-folha',
  'fat-ajuste',
  'gestor',
  'rastreio',
  'repasses-equipe',
  'fechamento',
  'revisao',
  'svelte-historico',
  'svelte-arquivos',
  'svelte-perfil',
];
const html = ler('index.html');
const sw = ler('sw.js');
const app = ler('js/app.js');
const tags = [...html.matchAll(/<script[^>]*\ssrc="js\/([^"?]+)\.js/g)].map((m) => m[1]);
for (const f of LEVA) {
  confere(!tags.includes(f), `a abertura não carrega ${f}.js`);
  confere(sw.includes(`'./js/${f}.js'`), `o service worker guarda ${f}.js`);
}
const lista = (app.match(/const _SEGUNDA_LEVA = \[([^\]]*)\]/) || [])[1] || '';
const noApp = [...lista.matchAll(/'([^']+)'/g)].map((m) => m[1]);
confere(JSON.stringify(noApp) === JSON.stringify(LEVA), 'a lista do app.js é a mesma, na ordem antiga do index.html');
for (const f of LEVA) confere(fs.existsSync(path.join(raiz, 'js', f + '.js')), `js/${f}.js existe`);

/* (3) quem entra no app espera antes de abrir o banco */
const trecho = (de, ate) => {
  const i = app.indexOf(de);
  const f = app.indexOf(ate, i + de.length);
  if (i < 0 || f < 0) throw new Error('trecho não encontrado: ' + de);
  return app.slice(i, f);
};
const esperaAntesDoBanco = (t) => {
  const a = t.indexOf('await _esperarSegundaLeva()');
  const b = t.indexOf('await DB.open()');
  return a >= 0 && b > a;
};
confere(
  esperaAntesDoBanco(trecho('async function onLogin(authUser) {', "showTela('app')")),
  'onLogin espera a segunda leva'
);
confere(esperaAntesDoBanco(trecho('async function usarSemConta() {', '\n}\n')), 'modo local espera a segunda leva');
confere(
  esperaAntesDoBanco(trecho('// modo demo sem servidor', "showTela('app')")),
  'demonstração espera a segunda leva'
);
confere(
  /function renderAuth\(mode = 'login'\) \{[\s\S]{0,300}carregarSegundaLeva\(\)/.test(app),
  'a tela de login dispara o download logo depois de aparecer'
);

/* (4) carregarSegundaLeva de verdade, contra um document simulado */
const codigo = trecho('const _SEGUNDA_LEVA = [', '/* Excel: só na hora');
const criados = [];
let falharNa = null;
const document = {
  createElement: () => ({}),
  head: {
    appendChild: (s) => {
      criados.push(s);
      setTimeout(() => (falharNa && s.src.includes(falharNa) ? s.onerror() : s.onload()), 1);
    },
  },
};
const toasts = [];
// eslint-disable-next-line no-new-func
const mod = new Function(
  'document',
  'APP_BUILD',
  'toast',
  codigo + '\nreturn { carregarSegundaLeva, _esperarSegundaLeva };'
)(document, 707, (m) => toasts.push(m));

(async () => {
  const p1 = mod.carregarSegundaLeva();
  const p2 = mod.carregarSegundaLeva();
  confere(p1 === p2, 'pedida duas vezes ao mesmo tempo: um download só');
  await p1;
  confere(criados.length === LEVA.length, `baixou os ${LEVA.length} arquivos uma vez cada (${criados.length})`);
  confere(
    criados.every((s) => s.async === false),
    'todos com async = false (executam na ordem da lista)'
  );
  confere(
    criados.map((s) => s.src).join() === LEVA.map((f) => `js/${f}.js?v=707`).join(),
    'na ordem certa e com o número do build (o cache do service worker acerta a versão)'
  );
  await mod.carregarSegundaLeva();
  confere(criados.length === LEVA.length, 'depois de pronta, não baixa de novo');

  /* falha: a próxima chamada tenta de novo; quem entra no app entra mesmo assim, com aviso */
  const outro = new Function(
    'document',
    'APP_BUILD',
    'toast',
    codigo + '\nreturn { carregarSegundaLeva, _esperarSegundaLeva };'
  )(document, 707, (m) => toasts.push(m));
  criados.length = 0;
  falharNa = 'gestor';
  let erro = null;
  try {
    await outro.carregarSegundaLeva();
  } catch (e) {
    erro = e;
  }
  confere(erro && /gestor/.test(erro.message), 'sem rede: a falha aparece (gestor)');
  await outro._esperarSegundaLeva();
  confere(toasts.length === 1, 'quem entra no app recebe aviso em vez de travar');
  falharNa = null;
  criados.length = 0;
  await outro.carregarSegundaLeva();
  confere(criados.length === LEVA.length, 'depois da falha, tenta de novo');

  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
