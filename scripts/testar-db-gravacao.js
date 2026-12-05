#!/usr/bin/env node
// Banco do aparelho (04/12/2026, verificação de 30/11, defeito 12):
//   node scripts/testar-db-gravacao.js
// Roda _tx, _put e _del do db.js de verdade contra transações simuladas. Gravação só confirma quando a transação termina;
// se ela abortar depois de aceitar o pedido (aparelho cheio, cota estourada), a gravação dá erro em vez de "salvo".
const fs = require('fs');
const path = require('path');

const db = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'db.js'), 'utf8').replace(/\r/g, '');
const recorta = (de, ate) => {
  const i = db.indexOf(de);
  const f = db.indexOf(ate, i);
  if (i < 0 || f < 0) throw new Error('trecho não encontrado: ' + de);
  return db.slice(i, f);
};
const codigo = recorta('  function _tx(stores, mode, fn) {', '  const _getAll = (store) =>');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

/* transação simulada: o pedido dá certo; depois a transação completa ou aborta, conforme o cenário */
let cenario = 'completa';
const eventos = [];
const open = async () => ({
  transaction: () => {
    const t = {};
    t.objectStore = () => {
      const pedido = (r) => {
        setTimeout(() => {
          eventos.push('pedido ok');
          r.onsuccess?.();
          setTimeout(() => {
            if (cenario === 'completa') {
              eventos.push('transação concluída');
              t.oncomplete?.();
            } else {
              t.error = new DOMException('QuotaExceededError', 'QuotaExceededError');
              eventos.push('transação abortada');
              t.onabort?.();
            }
          }, 5);
        }, 1);
        return r;
      };
      return { put: () => pedido({}), delete: () => pedido({}) };
    };
    return t;
  },
});
// eslint-disable-next-line no-new-func
const { _put, _del } = new Function('open', codigo + '\nreturn { _put, _del };')(open);

(async () => {
  cenario = 'completa';
  eventos.length = 0;
  const obj = { id: 'n1', valor: 150.789 };
  const r = await _put('notas', obj);
  eventos.push('app recebeu "salvo"');
  confere(r === obj, 'gravação normal devolve o registro');
  confere(
    eventos.indexOf('app recebeu "salvo"') > eventos.indexOf('transação concluída'),
    'o "salvo" só chega depois de a transação terminar (' + eventos.join(' → ') + ')'
  );

  cenario = 'aborta';
  let erro = null;
  try {
    await _put('notas', obj);
  } catch (e) {
    erro = e;
  }
  confere(
    erro && /Quota/.test(erro.name || erro.message),
    'aparelho cheio (transação abortada): a gravação dá erro, não "salvo"'
  );

  erro = null;
  try {
    await _del('notas', 'n1');
  } catch (e) {
    erro = e;
  }
  confere(!!erro, 'exclusão abortada também dá erro');

  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
