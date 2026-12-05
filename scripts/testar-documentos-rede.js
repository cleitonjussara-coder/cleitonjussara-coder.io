#!/usr/bin/env node
// Documentos com sinal fraco (04/12/2026, verificação de 30/11, defeitos 9 e 13). Sem navegador e sem servidor:
//   node scripts/testar-documentos-rede.js
// Roda o svelte-documentos/src/api.js DE VERDADE (tempos-limite encurtados) contra um fetch simulado e confere: pedido
// que não responde vira erro de lentidão (não fica em "Assinando…" para sempre); queda de rede vira "Sem conexão"; a
// frase do servidor num 503 aparece (e-mail do código que não saiu) e a frase padrão do Laravel não.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const fonte = fs
  .readFileSync(path.join(__dirname, '..', 'svelte-documentos', 'src', 'api.js'), 'utf8')
  .replace('import.meta.env.VITE_API_URL', 'undefined')
  .replace(/LIMITE_MS = \d+/, 'LIMITE_MS = 60')
  .replace(/LIMITE_ENVIO_MS = \d+/, 'LIMITE_ENVIO_MS = 90');
if (!/LIMITE_MS = 60/.test(fonte)) throw new Error('tempo-limite não encontrado no api.js');
const arq = path.join(os.tmpdir(), `documentos-api-${process.pid}.mjs`);
fs.writeFileSync(arq, fonte);

const resposta = (status, corpo) => ({ status, ok: status >= 200 && status < 300, json: async () => corpo });

(async () => {
  const m = await import(pathToFileURL(arq).href);
  m.configurar({ token: 't' });
  const pega = async (fn) => {
    const t = Date.now();
    try {
      await fn();
      return { ok: true, ms: Date.now() - t };
    } catch (e) {
      return { erro: e.message, ms: Date.now() - t };
    }
  };

  /* servidor que nunca responde, mas respeita o cancelamento (como o fetch do navegador) */
  global.fetch = (url, op) =>
    new Promise((_, rej) => op.signal?.addEventListener('abort', () => rej(new Error('abortado'))));
  let r = await pega(() => m.api.get('/documentos'));
  confere(r.erro === m.MSG_LENTA && r.ms < 1000, `pedido que não responde termina com aviso de lentidão (${r.ms} ms)`);
  r = await pega(() => m.api.postForm('/documentos/x/assinar-app', {}));
  confere(r.erro === m.MSG_LENTA && r.ms >= 80, `envio de arquivo tem tempo-limite maior (${r.ms} ms)`);

  global.fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  r = await pega(() => m.api.get('/documentos'));
  confere(/Sem conexão/.test(r.erro || ''), 'sem rede: "Sem conexão com o servidor"');

  const msg = 'Não conseguimos enviar o código por e-mail agora. Tente de novo em alguns minutos.';
  global.fetch = async () => resposta(503, { message: msg, errors: { email: [msg] } });
  r = await pega(() => m.api.post('/documentos/x/codigo'));
  confere(r.erro === msg, '503 com frase do servidor: a frase aparece (e não "código enviado")');

  global.fetch = async () => resposta(500, { message: 'Server Error' });
  r = await pega(() => m.api.get('/documentos'));
  confere(
    r.erro === 'O servidor falhou. Tente de novo em instantes.',
    '500 do Laravel: frase em português, não "Server Error"'
  );

  global.fetch = async () => resposta(200, { documentos: [1, 2] });
  confere((await m.docs.listar()).length === 2, 'pedido normal continua funcionando');

  fs.unlinkSync(arq);
  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
