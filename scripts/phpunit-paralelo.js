#!/usr/bin/env node
// Testes do servidor (PHPUnit) em lotes paralelos — 05/12/2026, automação A4 da verificação de 04/12.
//   node scripts/phpunit-paralelo.js [--lotes=N] [--php=caminho/php.exe] [--filtro=texto]
//
// Antes: o publicar.sh rodava os ~1.170 testes num processo só (5–12 min). Aqui cada lote é um processo PHP
// próprio, com a sua pasta temporária (TESTE_LOTE, ver api/tests/TestCase.php) e banco SQLite em memória.
// Os arquivos de teste são divididos pelo tempo que cada um levou na rodada anterior (guardado em
// api/.phpunit.cache/tempos.json); sem histórico, pelo tamanho do arquivo. Um arquivo inteiro fica no
// mesmo lote (os testes dele dividem setUp e dados). memory_limit 512M, o mesmo da produção (api/public/.user.ini).
// Sai com código 1 se qualquer teste falhar, e mostra a saída do lote que falhou.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const raiz = path.join(__dirname, '..');
const api = path.join(raiz, 'api');
const cache = path.join(api, '.phpunit.cache');
const arg = (nome, padrao) => {
  const a = process.argv.find((x) => x.startsWith(`--${nome}=`));
  return a ? a.slice(nome.length + 3) : padrao;
};
const php = arg('php', process.env.PHP || 'php');
const filtro = arg('filtro', '');
/* padrão 4 (05/12/2026, 5 rodadas completas nesta máquina de 8 núcleos: 4, 5, 6 e 7 lotes deram 192–211 s — a máquina
   satura a partir de 4, e mais lotes só pesam mais) */
const lotes = Math.max(1, Math.min(parseInt(arg('lotes', '0'), 10) || Math.min(4, os.cpus().length - 1 || 1), 16));

/* ── arquivos e pesos ─────────────────────────────────────── */
const arquivos = [];
const varre = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) varre(p);
    else if (e.name.endsWith('Test.php')) arquivos.push(path.relative(api, p).split(path.sep).join('/'));
  }
};
varre(path.join(api, 'tests'));
arquivos.sort();
fs.mkdirSync(cache, { recursive: true });
const arqTempos = path.join(cache, 'tempos.json');
let tempos = {};
try {
  tempos = JSON.parse(fs.readFileSync(arqTempos, 'utf8'));
} catch (_) {}
const peso = (f) => tempos[f] ?? fs.statSync(path.join(api, f)).size / 2000; // ~2 KB de teste ≈ 1 s, só para a 1ª vez

/* Arquivo mais pesado que a fatia de um lote (ex.: SaldoAnteriorTest, ~210 s sozinho) é dividido pelos seus métodos
   em pedaços, cada pedaço num lote só dele (o --filter vale para o processo inteiro). Cada teste recria o banco
   (RefreshDatabase), então rodar metade dos métodos de um arquivo num processo e metade noutro dá o mesmo resultado. */
const metodos = (f) => [
  ...new Set([...fs.readFileSync(path.join(api, f), 'utf8').matchAll(/function\s+(test_?\w+)\s*\(/g)].map((m) => m[1])),
];
const pesoTotal = arquivos.reduce((s, f) => s + peso(f), 0);
const fatia = pesoTotal / lotes;
const grupos = [];
let lotesLivres = lotes;
const normais = [];
for (const f of [...arquivos].sort((a, b) => peso(b) - peso(a))) {
  const ms = filtro ? [] : metodos(f);
  const pedacos = Math.min(Math.ceil(peso(f) / fatia), ms.length, lotesLivres - 1);
  if (pedacos >= 2) {
    for (let k = 0; k < pedacos; k++) {
      const parte = ms.filter((_, i) => i % pedacos === k);
      grupos.push({
        arquivos: [f],
        filtro: `/::(?:${parte.join('|')})(?:\\s|$)/`,
        peso: (peso(f) * parte.length) / ms.length,
        pedaco: true,
      });
    }
    lotesLivres -= pedacos;
  } else normais.push(f);
}
/* o resto: maior primeiro, cada um no lote mais leve (bom o bastante e previsível) */
const comuns = Array.from({ length: Math.max(1, lotesLivres) }, () => ({ arquivos: [], peso: 0 }));
for (const f of normais) {
  const g = comuns.reduce((m, x) => (x.peso < m.peso ? x : m));
  g.arquivos.push(f);
  g.peso += peso(f);
}
grupos.push(...comuns.filter((g) => g.arquivos.length));

/* ── um phpunit.xml por lote: o original, só com a lista de arquivos do lote ── */
const base = fs.readFileSync(path.join(api, 'phpunit.xml'), 'utf8');
const abs = (p) => path.join(api, p).split(path.sep).join('/');
const xmlDo = (lista) =>
  base
    .replace(/xsi:noNamespaceSchemaLocation="[^"]*"/, '')
    .replace(/bootstrap="([^"]*)"/, (_, b) => `bootstrap="${abs(b)}" cacheDirectory="${abs('.phpunit.cache')}"`)
    .replace(
      /<testsuites>[\s\S]*?<\/testsuites>/,
      `<testsuites><testsuite name="lote">${lista.map((f) => `<file>${abs(f)}</file>`).join('')}</testsuite></testsuites>`
    )
    .replace(/<source>[\s\S]*?<\/source>/, '');

const rodar = (g, i) =>
  new Promise((ok) => {
    const n = i + 1;
    const cfg = path.join(cache, `lote-${n}.xml`);
    const junit = path.join(cache, `junit-${n}.xml`);
    fs.writeFileSync(cfg, xmlDo(g.arquivos));
    try {
      fs.unlinkSync(junit);
    } catch (_) {}
    const args = [
      '-d',
      'memory_limit=512M',
      'vendor/bin/phpunit',
      '--configuration',
      cfg,
      '--no-progress',
      '--log-junit',
      junit,
    ];
    if (filtro || g.filtro) args.push('--filter', filtro || g.filtro);
    const t0 = Date.now();
    const p = spawn(php, args, {
      cwd: api,
      env: { ...process.env, TESTE_LOTE: String(n), DB_CONNECTION: 'sqlite', DB_DATABASE: ':memory:' },
    });
    let saida = '';
    p.stdout.on('data', (d) => (saida += d));
    p.stderr.on('data', (d) => (saida += d));
    p.on('close', (codigo) => {
      fs.rmSync(cfg, { force: true });
      ok({ n, codigo, saida, seg: (Date.now() - t0) / 1000, junit, arquivos: g.arquivos.length });
    });
    p.on('error', (e) => ok({ n, codigo: 1, saida: String(e), seg: 0, junit, arquivos: g.arquivos.length }));
  });

/* ── junit: totais e tempo por arquivo ─────────────────────── */
const lerJunit = (arq) => {
  const r = { testes: 0, falhas: 0, erros: 0, pulados: 0, porArquivo: {} };
  let xml = '';
  try {
    xml = fs.readFileSync(arq, 'utf8');
  } catch (_) {
    return null;
  }
  /* uma <testsuite> por classe (com file=, sem "::" no nome); as de data provider vêm dentro dela e não contam de novo */
  for (const m of xml.matchAll(/<testsuite\s([^>]*)>/g)) {
    const a = {};
    for (const x of m[1].matchAll(/(\w+)="([^"]*)"/g)) a[x[1]] = x[2];
    if (!a.file || String(a.name).includes('::')) continue;
    const rel = path.relative(api, a.file).split(path.sep).join('/');
    r.testes += +a.tests || 0;
    r.falhas += +a.failures || 0;
    r.erros += +a.errors || 0;
    r.pulados += +a.skipped || 0;
    r.porArquivo[rel] = +a.time || 0;
  }
  return r;
};

(async () => {
  const t0 = Date.now();
  console.log(`PHPUnit em ${lotes} lotes (${arquivos.length} arquivos de teste)…`);
  const res = await Promise.all(grupos.map(rodar));
  let total = { testes: 0, falhas: 0, erros: 0, pulados: 0 };
  let ruim = false;
  const novos = {}; // arquivo dividido em pedaços: o tempo dele é a soma dos pedaços
  for (const r of res.sort((a, b) => a.n - b.n)) {
    const j = lerJunit(r.junit);
    const quebrou = r.codigo !== 0 || !j || j.falhas || j.erros;
    if (j) {
      for (const k of Object.keys(total)) total[k] += j[k];
      for (const [f, s] of Object.entries(j.porArquivo)) novos[f] = (novos[f] || 0) + s;
    }
    const g = grupos[r.n - 1];
    console.log(
      `  lote ${r.n}: ${g.pedaco ? `pedaço de ${path.basename(g.arquivos[0])}` : `${r.arquivos} arquivos`}, ` +
        `${j ? j.testes : '?'} testes, ${r.seg.toFixed(0)} s${quebrou ? '  ← FALHOU' : ''}`
    );
    if (quebrou) {
      ruim = true;
      console.log(`\n──── saída do lote ${r.n} ────\n${r.saida.trim()}\n────────────────────\n`);
    }
  }
  if (!filtro) fs.writeFileSync(arqTempos, JSON.stringify(Object.assign(tempos, novos), null, 1));
  const passou = total.testes - total.falhas - total.erros - total.pulados;
  console.log(
    `${ruim ? '✗' : '✔'} ${total.testes} testes: ${passou} passaram, ${total.falhas} falharam, ${total.erros} erros, ` +
      `${total.pulados} pulados — ${((Date.now() - t0) / 1000).toFixed(0)} s no total`
  );
  process.exit(ruim ? 1 : 0);
})();
