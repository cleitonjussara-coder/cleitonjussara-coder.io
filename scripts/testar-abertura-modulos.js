#!/usr/bin/env node
// Abertura mais rápida (04/12/2026): jsQR, Excel, Painel/Planilha da Frota, Ajuda e Documentos saíram da abertura.
//   node scripts/testar-abertura-modulos.js
// Confere: (1) o index.html não os carrega mais; (2) o sw.js continua guardando todos (sem internet funciona);
// (3) carregarModulo() do app.js baixa uma vez só, devolve o módulo e tenta de novo depois de falhar;
// (4) ninguém chama o Excel direto (sem _excel()), o que quebraria a planilha com o arquivo ainda não carregado.
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..', 'rda-rdm-app');
const ler = (f) => fs.readFileSync(path.join(raiz, f), 'utf8').replace(/\r/g, '');
let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const FORA = [
  'vendor/jsQR-1.4.0.js',
  'excel.js',
  'frota-painel.js',
  'frota-planilha.js',
  'svelte-ajuda.js',
  'svelte-documentos.js',
];
const html = ler('index.html');
const tags = [...html.matchAll(/<script[^>]*\ssrc="js\/([^"?]+)/g)].map((m) => m[1]);
for (const f of FORA) confere(!tags.includes(f), `a abertura não carrega ${f}`);
/* 05/12/2026: o gestor.js saiu da abertura para a segunda leva, que o app espera antes de entrar (testar-segunda-leva.js) */
confere(tags.includes('app.js'), 'app.js continua na abertura');
const sw = ler('sw.js');
for (const f of FORA) confere(sw.includes(`'./js/${f}'`), `o service worker guarda ${f} (funciona sem internet)`);

// carregarModulo de verdade, recortado do app.js
const app = ler('js/app.js');
const i = app.indexOf('const _modulosCarregando = {};');
const f = app.indexOf('/* Excel: só na hora', i);
if (i < 0 || f < 0) throw new Error('carregarModulo não encontrado no app.js');
const pedidos = [];
let falhar = false;
const window = {};
const _loadScript = (src) => {
  pedidos.push(src);
  return new Promise((ok, erro) =>
    setTimeout(() => {
      if (falhar) return erro(new Error('sem rede'));
      window.Excel = { ok: true };
      ok();
    }, 5)
  );
};
// eslint-disable-next-line no-new-func
const carregarModulo = new Function('window', '_loadScript', 'APP_BUILD', app.slice(i, f) + '\nreturn carregarModulo;')(
  window,
  _loadScript,
  698
);

(async () => {
  falhar = true;
  let deuErro = false;
  try {
    await carregarModulo('excel', 'Excel');
  } catch (_) {
    deuErro = true;
  }
  confere(deuErro, 'sem rede: avisa o erro (quem chama mostra a mensagem)');
  falhar = false;
  const [a, b] = await Promise.all([carregarModulo('excel', 'Excel'), carregarModulo('excel', 'Excel')]);
  confere(a === window.Excel && b === window.Excel, 'devolve o módulo carregado');
  confere(pedidos.length === 2, 'depois da falha tenta de novo, e duas chamadas juntas baixam uma vez só');
  confere(pedidos[1] === 'js/excel.js?v=698', 'pede o arquivo com o número do build (cache certo)');
  await carregarModulo('excel', 'Excel');
  confere(pedidos.length === 2, 'já carregado: não baixa de novo');

  // ninguém chama Excel.export… direto
  const diretos = fs
    .readdirSync(path.join(raiz, 'js'))
    .filter((n) => n.endsWith('.js') && n !== 'excel.js')
    .flatMap((n) =>
      ler('js/' + n)
        .split('\n')
        .map((l, k) => [n, k + 1, l])
        .filter(([, , l]) => /(^|[^.\w])Excel\.export/.test(l))
    );
  confere(
    diretos.length === 0,
    'nenhuma chamada direta a Excel.export… ' + diretos.map(([n, k]) => n + ':' + k).join(' ')
  );

  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
