// Serve a pasta do app com gzip e rede de 3G simulada (latência por arquivo + banda dividida entre os downloads).
// Uso: node servir-3g.js <pasta rda-rdm-app> <porta> <kbps_bytes> <latencia_ms> [sem=a.js,b.js]
// "sem=" tira do index.html as tags <script> listadas: simula o app carregando esses arquivos só quando precisar.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const [pasta, porta, kbps, latencia, semArg] = process.argv.slice(2);
const BANDA = Number(kbps) * 1024; // bytes por segundo, para TODOS os downloads juntos
const sem = semArg && semArg.startsWith('sem=') ? semArg.slice(4).split(',').filter(Boolean) : [];
const tipos = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

let ativos = 0;
const fila = new Set();
function enviar(res, buf) {
  return new Promise((ok) => {
    let i = 0;
    const tique = () => {
      if (i >= buf.length) {
        fila.delete(tique);
        res.end();
        return ok();
      }
      const fatia = Math.max(1, Math.floor(BANDA / 20 / Math.max(1, fila.size))); // 20 fatias/s divididas pela fila
      res.write(buf.subarray(i, i + fatia));
      i += fatia;
      setTimeout(tique, 50);
    };
    fila.add(tique);
    tique();
  });
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const arq = path.join(path.resolve(pasta), rel);
    if (!arq.startsWith(path.resolve(pasta)) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) {
      res.writeHead(404);
      return res.end();
    }
    let corpo = fs.readFileSync(arq);
    if (rel.endsWith('index.html')) {
      let t = corpo.toString('utf8');
      /* 05/12/2026: marca o instante em que o campo de e-mail do login aparece (window.__login, ms desde o início da
         navegação) — é o "login pronto" medido, igual em todas as variantes */
      t = t.replace(
        '<head>',
        "<head><script>new MutationObserver(function(m,o){if(document.querySelector('input[type=\"email\"]')){window.__login=performance.now();o.disconnect();if(parent!==window)parent.postMessage({login:window.__login},'*')}}).observe(document.documentElement,{childList:true,subtree:true})</script>"
      );
      for (const s of sem) {
        const antes = t.length;
        t = t.replace(
          new RegExp('\\s*<script defer src="js/' + s.replace(/[.]/g, '[.]') + '(?:[?]v=[0-9]+)?"></script>'),
          ''
        );
        if (t.length === antes) console.log('não achei a tag de ' + s);
      }
      corpo = Buffer.from(t);
    }
    if (rel.endsWith('sw.js')) {
      res.writeHead(404); // sem service worker: mede a primeira visita pura, sempre igual
      return res.end();
    }
    const gz = zlib.gzipSync(corpo, { level: 6 });
    await new Promise((ok) => setTimeout(ok, Number(latencia)));
    ativos++;
    res.writeHead(200, {
      'Content-Type': tipos[path.extname(arq)] || 'application/octet-stream',
      'Content-Encoding': 'gzip',
      'Cache-Control': 'no-store',
    });
    await enviar(res, gz);
    ativos--;
  })
  .listen(Number(porta), '127.0.0.1', () =>
    console.log(`3G simulado em http://127.0.0.1:${porta} sem=[${sem.join(',')}]`)
  );
