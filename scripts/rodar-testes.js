#!/usr/bin/env node
// Roda todos os scripts/testar-*.js (jsdom, sem navegador e sem servidor) e resume o resultado.
// Uso:  npm test        (sai com código 1 se algum teste falhar)
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const pasta = __dirname;
const testes = fs
  .readdirSync(pasta)
  .filter((n) => /^testar-.*\.js$/.test(n))
  .sort();

const falhas = [];
for (const nome of testes) {
  const r = spawnSync(process.execPath, [path.join(pasta, nome)], { encoding: 'utf8' });
  const ok = r.status === 0;
  console.log(`${ok ? '  ok     ' : '  FALHOU '}${nome}`);
  if (!ok) {
    falhas.push(nome);
    console.log(((r.stdout || '') + (r.stderr || '')).split('\n').slice(-15).join('\n'));
  }
}

console.log(`\n${testes.length - falhas.length}/${testes.length} testes passaram`);
if (falhas.length) {
  console.log('Falharam: ' + falhas.join(', '));
  process.exit(1);
}
