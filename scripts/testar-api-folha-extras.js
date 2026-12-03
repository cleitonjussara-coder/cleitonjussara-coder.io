#!/usr/bin/env node
// Cliente da API: folha por linhas (build 687), chave das notas extras e soma total (build 687) e notas fora do
// faturamento (01/12/2026).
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
      blob: async () => ({ size: 1 }),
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
  confere(!('notasExtras' in API), 'notasExtras (notas digitadas do 686) removido');
  await caso(
    'arquivos.somaTotal',
    () => API.arquivos.somaTotal(2026, true),
    'GET',
    '/arquivos/soma-total?ano=2026&extras=1'
  );
  await caso(
    'arquivos.resumo extras=0',
    () => API.arquivos.resumo(2026, false),
    'GET',
    '/arquivos/resumo?ano=2026&extras=0'
  );
  await caso(
    'arquivos.resumo sem a chave no aparelho',
    () => API.arquivos.resumo(2026),
    'GET',
    '/arquivos/resumo?ano=2026&extras=0'
  );
  ctx.FatExtras = { ligado: () => true, ligar: () => true };
  await caso(
    'arquivos.resumo segue a chave',
    () => API.arquivos.resumo(2026),
    'GET',
    '/arquivos/resumo?ano=2026&extras=1'
  );
  await caso(
    'arquivos.somaTotal segue a chave',
    () => API.arquivos.somaTotal(2026),
    'GET',
    '/arquivos/soma-total?ano=2026&extras=1'
  );
  await caso(
    'arquivos.notas do Faturamento',
    () => API.arquivos.notas(null, 2026, 3, true),
    'GET',
    '/arquivos/notas?ano=2026&mes=3&faturamento=1&extras=1'
  );
  await caso(
    'arquivos.notas de colaborador (sem extras)',
    () => API.arquivos.notas('u1', 2026, null, false),
    'GET',
    '/arquivos/notas?user_id=u1&ano=2026'
  );
  await caso(
    'arquivos.zip do Faturamento',
    () => API.arquivos.zip(null, 2026, 3, true, false),
    'GET',
    '/arquivos/zip?ano=2026&mes=3&faturamento=1&extras=0'
  );
  await caso(
    'relatorio.faturamento (PDF do mês)',
    () => API.relatorio.faturamento(2026, 3, undefined, false),
    'GET',
    '/relatorio/faturamento?ano=2026&mes=3&extras=0'
  );
  await caso(
    'relatorio.faturamento (planilha segue a chave)',
    () => API.relatorio.faturamento(2026, null, 'xlsx'),
    'GET',
    '/relatorio/faturamento?ano=2026&formato=xlsx&extras=1'
  );
  delete ctx.FatExtras;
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
