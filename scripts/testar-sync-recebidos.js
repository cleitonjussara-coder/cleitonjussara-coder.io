#!/usr/bin/env node
// Verificação de 04/12/2026: "Sincronizado: 0 enviados, 1 recebidos" se repetia a cada ciclo.
//   node scripts/testar-sync-recebidos.js
// A marca do sync volta 5 minutos (folga para o relógio), então a mesma linha chega de novo por alguns ciclos. A mescla
// regrava (correto: o remoto vence no empate) mas contava a linha como "recebida", e o aviso aparecia de novo sem nada novo.
const fs = require('fs');
const path = require('path');

const db = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'db.js'), 'utf8').replace(/\r/g, '');
/* _mesclarRemotas e, desde 04/12/2026 (gravação em lote), _decidirMescla e _mesclarLote */
const recorta = (de) => {
  const i = db.indexOf(de);
  const f = db.indexOf('\n  }\n', i);
  if (i < 0 || f < 0) throw new Error('trecho não encontrado: ' + de);
  return db.slice(i, f + 4);
};
const codigo = [
  '  async function _mesclarRemotas(table, data) {',
  '  function _decidirMescla(table, row, local, comEdicao) {',
  '  function _mesclarLote(table, rows, decidir) {',
]
  .map(recorta)
  .join('\n');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const banco = { notas: new Map(), repasses: new Map(), sync_queue: new Map() };
const _getAll = async (t) => [...banco[t].values()];
/* banco do aparelho em memória: pedidos assíncronos e "transação concluída" quando não sobra pedido, como no navegador */
const open = async () => ({
  transaction: ([t]) => {
    const tx = { pendentes: 0 };
    const pedido = (fn) => {
      const r = {};
      tx.pendentes++;
      queueMicrotask(() => {
        r.result = fn();
        r.onsuccess?.();
        if (!--tx.pendentes) queueMicrotask(() => !tx.pendentes && tx.oncomplete?.());
      });
      return r;
    };
    tx.objectStore = () => ({
      get: (k) => pedido(() => banco[t].get(k)),
      put: (o) => pedido(() => banco[t].set(o.id, o)),
    });
    return tx;
  },
});
// eslint-disable-next-line no-new-func
const _mesclarRemotas = new Function('open', '_getAll', codigo + '\nreturn _mesclarRemotas;')(open, _getAll);

(async () => {
  const v1 = { id: 'r1', valor: 400, updated_at: '2026-12-04T15:50:00.000000Z' };
  confere((await _mesclarRemotas('repasses', [v1])) === 1, 'linha nova conta como recebida');
  confere((await _mesclarRemotas('repasses', [{ ...v1 }])) === 0, 'a mesma versão de novo (janela de 5 min) não conta');
  confere(banco.repasses.get('r1').synced === true, 'a mesma versão continua gravada como sincronizada');

  const v2 = { ...v1, valor: 450, updated_at: '2026-12-04T15:52:00.000000Z' };
  confere((await _mesclarRemotas('repasses', [v2])) === 1, 'versão mais nova conta como recebida');
  confere(banco.repasses.get('r1').valor === 450, 'versão mais nova substitui a local');

  const velha = { ...v1, valor: 1, updated_at: '2026-12-04T15:00:00.000000Z' };
  confere((await _mesclarRemotas('repasses', [velha])) === 0, 'versão mais velha não conta');
  confere(banco.repasses.get('r1').valor === 450, 'versão mais velha não sobrescreve');

  const n1 = { id: 'n1', valor: 10, foto_path: 'a/n1.jpg', updated_at: '2026-12-04T15:50:00.000000Z' };
  await _mesclarRemotas('notas', [n1]);
  const semFoto = { ...n1, foto_path: null };
  confere((await _mesclarRemotas('notas', [semFoto])) === 0, 'nota igual (só sem foto_path) não conta');
  confere(banco.notas.get('n1').foto_path === 'a/n1.jpg', 'foto_path local é preservado');

  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
