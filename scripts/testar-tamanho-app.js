#!/usr/bin/env node
// Teto de tamanho do app (05/12/2026, automação A3 da verificação de 04/12):
//   node scripts/testar-tamanho-app.js              confere contra scripts/tamanho-app-base.json
//   node scripts/testar-tamanho-app.js --atualizar  grava os tamanhos de agora como nova base (crescimento de propósito)
//
// O app cresce a cada build e ninguém vê: a primeira abertura chegou a 2,84 MB (04/12) antes de os módulos passarem a
// carregar só quando a tela precisa (build 699). Aqui medimos, comprimido com gzip (o que viaja pela rede):
//   - js/app.js e index.html, os dois maiores;
//   - a PRIMEIRA ABERTURA: index.html + todo script e CSS que ele carrega de cara (não os carregados depois).
// Passou de 10% acima da base: reprova (CI e publicar.sh param). De 5% a 10%: só avisa.
// Cresceu de propósito? Rode com --atualizar e faça commit da base junto, dizendo no commit por que cresceu.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const app = path.join(__dirname, '..', 'rda-rdm-app');
const arqBase = path.join(__dirname, 'tamanho-app-base.json');
const AVISO = 0.05;
const TETO = 0.1;

const ler = (rel) => fs.readFileSync(path.join(app, rel));
const medir = (bufs) => ({
  bruto: bufs.reduce((s, b) => s + b.length, 0),
  gzip: bufs.reduce((s, b) => s + zlib.gzipSync(b, { level: 9 }).length, 0),
});

const html = ler('index.html');
/* o que o index.html carrega de cara: <script src> e <link rel="stylesheet" href>, só arquivos do próprio app */
const deCara = new Set();
const texto = html.toString('utf8');
for (const m of texto.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) deCara.add(m[1]);
for (const m of texto.matchAll(
  /<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"|<link\b[^>]*href="([^"]+)"[^>]*rel="stylesheet"/g
))
  deCara.add(m[1] || m[2]);
const locais = [...deCara]
  .map((u) => u.split('?')[0].split('#')[0])
  .filter((u) => !/^(https?:)?\/\//.test(u) && fs.existsSync(path.join(app, u)));

const agora = {
  'js/app.js': medir([ler('js/app.js')]),
  'index.html': medir([html]),
  'primeira abertura': { ...medir([html, ...locais.map(ler)]), arquivos: locais.length + 1 },
};

const kb = (n) => (n / 1024).toFixed(1).replace('.', ',') + ' KB';
if (process.argv.includes('--atualizar')) {
  fs.writeFileSync(
    arqBase,
    JSON.stringify({ medido_em: new Date().toISOString().slice(0, 10), ...agora }, null, 2) + '\n'
  );
  for (const [k, v] of Object.entries(agora))
    console.log(`  ${k.padEnd(18)} ${kb(v.gzip)} gzip (${kb(v.bruto)} sem compressão)`);
  console.log('Base gravada em scripts/tamanho-app-base.json — faça commit dela junto.');
  process.exit(0);
}

let base;
try {
  base = JSON.parse(fs.readFileSync(arqBase, 'utf8'));
} catch (_) {
  console.log('  FALHOU  sem scripts/tamanho-app-base.json — rode com --atualizar uma vez');
  process.exit(1);
}
let falhas = 0;
for (const [k, v] of Object.entries(agora)) {
  const b = base[k];
  if (!b) continue;
  const cresceu = v.gzip / b.gzip - 1;
  const pct = (cresceu * 100).toFixed(1).replace('.', ',') + '%';
  const linha = `${k}: ${kb(v.gzip)} gzip, base ${kb(b.gzip)} (${cresceu >= 0 ? '+' : ''}${pct})`;
  if (cresceu > TETO) {
    falhas++;
    console.log(
      `  FALHOU  ${linha} — passou de +10%. Cresceu de propósito? node scripts/testar-tamanho-app.js --atualizar`
    );
  } else if (cresceu > AVISO) console.log(`  aviso  ${linha} — perto do teto de +10%`);
  else console.log(`  ok  ${linha}`);
}
if (agora['primeira abertura'].arquivos !== base['primeira abertura']?.arquivos)
  console.log(
    `  aviso  a primeira abertura agora baixa ${agora['primeira abertura'].arquivos} arquivos (base: ${base['primeira abertura']?.arquivos})`
  );
console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
process.exit(falhas ? 1 : 0);
