// Pre-commit (Husky -> lint-staged). Docs: https://github.com/lint-staged/lint-staged (v17)
// Mesmo escopo do ESLint do scripts/publicar.sh: js/*.js e sw.js do app (rda-rdm-app/eslint.config.mjs).
import { existsSync } from 'node:fs';

const eslintBin = 'rda-rdm-app/node_modules/eslint/bin/eslint.js';
const aspas = (f) => `"${f}"`;
const ehLintavel = (f) => /(^|\/)rda-rdm-app\/(js\/[^/]+|sw)\.js$/.test(f.replaceAll('\\', '/'));

export default {
  // 1) formata (o lint-staged devolve o resultado ao commit); 2) depois o ESLint, em sequência
  '*': (arquivos) => {
    const tarefas = [`prettier --write --ignore-unknown ${arquivos.map(aspas).join(' ')}`];
    const js = arquivos.filter(ehLintavel);
    if (js.length) {
      if (!existsSync(eslintBin)) {
        throw new Error('ESLint não instalado: rode "npm ci" dentro de rda-rdm-app e tente de novo.');
      }
      tarefas.push(
        `node ${eslintBin} --config rda-rdm-app/eslint.config.mjs --quiet --no-warn-ignored ${js.map(aspas).join(' ')}`
      );
    }
    return tarefas;
  },
};
