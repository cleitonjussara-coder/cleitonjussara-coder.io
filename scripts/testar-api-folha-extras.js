#!/usr/bin/env node
// Cliente da API: total da folha, notas extras e notas fora do faturamento (01/12/2026).
//   node scripts/testar-api-folha-extras.js
const fs = require('fs'),
  path = require('path'),
  vm = require('vm');
const chamadas = [];
const mem = {};
const ctx = {
  console,
  setTimeout,
  clearTimeout,
  URL,
  URLSearchParams,
  AbortController,
  Intl,
  Date,
  JSON,
  Promise,
  location: { hostname: 'localhost', origin: 'http://localhost', search: '', href: 'http://localhost/' },
  localStorage: {
    getItem: (k) => mem[k] ?? null,
    setItem: (k, v) => {
      mem[k] = String(v);
    },
    removeItem: (k) => {
      delete mem[k];
    },
  },
  navigator: { onLine: true },
  fetch: async (url, o) => {
    chamadas.push({ url: String(url), method: o.method, body: o.body });
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({}),
      text: async () => '{}',
    };
  },
};
ctx.globalThis = ctx;
ctx.self = ctx;
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'api.js'), 'utf8'), ctx);
const API = ctx.API;
let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};
(async () => {
  const caso = async (nome, fn, metodo, caminho, corpo) => {
    chamadas.length = 0;
    try {
      await fn();
    } catch (e) {
      confere(false, nome + ' lançou ' + e.message);
      return;
    }
    const c = chamadas[0] || {};
    const u = c.url || '';
    const certo =
      c.method === metodo &&
      u.slice(u.indexOf('/api') + 4) === caminho &&
      (corpo === undefined ? !c.body : c.body === JSON.stringify(corpo));
    confere(certo, `${nome} -> ${c.method} ${u.replace(/^.*\/api/, '')} ${c.body || ''}`);
  };
  await caso('custoFolha.ano', () => API.custoFolha.ano(2026), 'GET', '/custo-folha?ano=2026');
  await caso(
    'custoFolha.salvarTotal',
    () => API.custoFolha.salvarTotal({ ano: 2026, mes: 3, valor: 1234.5 }),
    'PUT',
    '/custo-folha/total',
    { ano: 2026, mes: 3, valor: 1234.5 }
  );
  await caso('notasExtras.ano', () => API.notasExtras.ano(2026), 'GET', '/notas-extras?ano=2026');
  await caso(
    'notasExtras.criar',
    () => API.notasExtras.criar({ data: '2026-03-01', valor: 5 }),
    'POST',
    '/notas-extras',
    { data: '2026-03-01', valor: 5 }
  );
  await caso('notasExtras.editar', () => API.notasExtras.editar(7, { valor: 6 }), 'PUT', '/notas-extras/7', {
    valor: 6,
  });
  await caso('notasExtras.apagar', () => API.notasExtras.apagar(7), 'DELETE', '/notas-extras/7');
  await caso('notasExtras.soma', () => API.notasExtras.soma([1, 2], true), 'PUT', '/notas-extras/soma', {
    ids: [1, 2],
    soma: true,
  });
  await caso('faturamentoFora.lista', () => API.faturamentoFora.lista(), 'GET', '/faturamento/fora');
  await caso('faturamentoFora.marcar', () => API.faturamentoFora.marcar(['a'], true), 'PUT', '/faturamento/fora', {
    ids: ['a'],
    fora: true,
  });
  confere(!('salvar' in API.custoFolha), 'custoFolha.salvar removido');
  process.exit(falhas ? 1 : 0);
})();
