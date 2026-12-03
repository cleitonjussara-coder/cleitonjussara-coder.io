#!/usr/bin/env node
// Cliente da API: folha por linhas (build 687), notas extras e notas fora do faturamento (01/12/2026).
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
  await caso('folhaLancamentos.ano', () => API.folhaLancamentos.ano(2026), 'GET', '/folha?ano=2026');
  const linha = { ano: 2026, mes: 11, descricao: '1ª parcela do 13º', valor: 1234.5, data_pagamento: '2026-11-30' };
  await caso('folhaLancamentos.criar', () => API.folhaLancamentos.criar(linha), 'POST', '/folha', linha);
  await caso('folhaLancamentos.editar', () => API.folhaLancamentos.editar('a b', { valor: 6 }), 'PUT', '/folha/a%20b', {
    valor: 6,
  });
  await caso('folhaLancamentos.apagar', () => API.folhaLancamentos.apagar('x1'), 'DELETE', '/folha/x1');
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
  confere(!('custoFolha' in API), 'custoFolha (total único do 686) removido');
  confere(
    typeof API.folha.listar === 'function' && typeof API.folha.apagar === 'function',
    'folha (holerites) continua igual'
  );
  process.exit(falhas ? 1 : 0);
})();
