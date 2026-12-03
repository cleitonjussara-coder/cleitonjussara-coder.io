#!/usr/bin/env node
// Conferência do lançamento em lote a 320 px (build 693): o nome do fornecedor e o campo de valor apareciam cortados à
// direita. Medido no navegador interno (Chrome, 320 e 360 px): o fornecedor lido sem espaço
// ("COMERCIALDECOMBUSTIVEIS...") passava da borda (a área rolava 395 px em 320) e, com a grade fixa em 2 colunas, cada
// campo ficava com 141 px e a data (com o ícone do calendário) não cabia. jsdom não calcula layout: este teste confere as
// regras do CSS que resolvem isso, para elas não voltarem.
//   node scripts/testar-lote-conf-320.js
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(process.env.INDEX_HTML || path.join(__dirname, '..', 'rda-rdm-app', 'index.html'), 'utf8');
let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};
/* corpo da regra exata (seletor sozinho antes da chave) */
const regra = (sel) => {
  const re = new RegExp('(^|[\\s}])' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm');
  const m = html.match(re);
  return m ? m[2] : null;
};

const campoB = regra('.lote-conf-campo b');
confere(
  !!campoB && /overflow-wrap:\s*anywhere/.test(campoB),
  'fornecedor sem espaço quebra a linha (overflow-wrap: anywhere)'
);
confere(!!campoB && /min-width:\s*0/.test(campoB), 'o texto do campo pode encolher (min-width: 0)');

const grade = regra('.lote-conf-grade');
confere(!!grade, 'regra .lote-conf-grade existe');
confere(
  !!grade && !/repeat\(\s*2\s*,/.test(grade) && /auto-fit/.test(grade) && /minmax\(\s*min\(100%/.test(grade),
  'data e valor lado a lado só se couberem (auto-fit com mínimo), senão um embaixo do outro: ' +
    (grade || '').replace(/\s+/g, ' ').trim()
);
const inp = regra('.lote-conf-grade .inp');
confere(!!inp && /min-width:\s*0/.test(inp) && /width:\s*100%/.test(inp), 'campos ocupam a coluna sem forçar largura');

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);
