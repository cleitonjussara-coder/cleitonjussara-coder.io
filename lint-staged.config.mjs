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
      /* 04/12/2026 (verificação): sem --config. No ESLint 10 o --config faz o caminho-base ser a pasta de onde o
         commit roda (a raiz), e os padrões js/*.js e sw.js do eslint.config.mjs deixavam de casar: só as regras
         gerais valiam e o commit de app.js/sw.js reprovava com ~1.500 erros falsos ('self', 'fetch' não definidos).
         Sem a opção, o ESLint 10 acha o rda-rdm-app/eslint.config.mjs a partir do arquivo, como o publicar.sh. */
      tarefas.push(`node ${eslintBin} --quiet --no-warn-ignored ${js.map(aspas).join(' ')}`);
    }
    return tarefas;
  },
};
