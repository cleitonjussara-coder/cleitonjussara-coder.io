#!/usr/bin/env node
// Início da gestão numa chamada (04/12/2026): o histórico vem com as notas SOMADAS por pessoa, tipo, ano, mês e pagamento.
//   node scripts/testar-gestao-historico.js                      (dados sintéticos)
//   node scripts/testar-gestao-historico.js antigo.json novo.json (exportados de um banco de simulação)
// Roda as contas REAIS do app.js e do gestor.js — saldo devedor (total, RDM, RDA, regime comum e C.V.), gasto do bolso,
// cartão do C.V. e saldos do C.V. — com as notas uma a uma e com as notas somadas, para cada pessoa e cada mês, e
// compara. A diferença máxima aceita é de 1e-6 (ordem diferente de soma de números com casas decimais).
const fs = require('fs');
const path = require('path');

const js = (f) => fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', f), 'utf8').replace(/\r/g, '');
const app = js('app.js');
const funcao = (nome) => {
  const i = app.search(new RegExp(`^(function ${nome}\\(|const ${nome} = )`, 'm'));
  if (i < 0) throw new Error('não achei ' + nome + ' no app.js');
  const linha = app.slice(i, app.indexOf('\n', i));
  if (linha.startsWith('const ')) return linha;
  return app.slice(i, app.indexOf('\n}\n', i) + 2);
};
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));
const ctx = new JSDOM('<main id="app-content"></main>', { runScripts: 'dangerously', url: 'http://localhost/' }).window;
ctx.eval(js('gestor.js'));
ctx.eval('var Gestor = window.Gestor;');
for (const nome of [
  '_n',
  '_soma',
  '_naoEhFaturamento',
  '_notaDoCartao',
  '_repasseEhPedido',
  '_repasseEhRecebido',
  '_repasseEhCarteira',
  '_devedorDe',
  '_gastoBolsoPorTipo',
  '_cartaoPorTipo',
  '_saldosCvDoAno',
])
  ctx.eval(funcao(nome).replace(/^const /, 'var '));

/* o mesmo agrupamento do servidor (NotaController::historicoEquipe) */
function somar(notas) {
  const g = new Map();
  /* quem tem nota com mais de 2 casas vem nota a nota, na mesma ordem (o servidor faz igual) */
  const quebra = (v) => Math.abs(Number(v) * 100 - Math.round(Number(v) * 100)) > 0.000001;
  const quebrados = new Set(notas.filter((n) => !n.deleted && quebra(n.valor)).map((n) => n.user_id));
  const inteiras = notas.filter((n) => !n.deleted && quebrados.has(n.user_id));
  for (const n of notas) {
    if (n.deleted || quebrados.has(n.user_id)) continue;
    const k = [n.user_id, n.tipo, n.ano, n.mes, n.pagamento ?? ''].join(':');
    const s = g.get(k) || {
      id: 'soma:' + k,
      user_id: n.user_id,
      tipo: n.tipo,
      ano: Number(n.ano),
      mes: Number(n.mes),
      pagamento: n.pagamento ?? null,
      deleted: false,
      valor: 0,
      qtd: 0,
    };
    s.valor += Number(n.valor) || 0;
    s.qtd++;
    g.set(k, s);
  }
  return [...g.values(), ...inteiras];
}

function contas(notas, repasses, pessoas, meses) {
  const porUser = {};
  const junta = (arr, campo) =>
    arr.forEach((o) => {
      if (!o || o.deleted || !o.user_id) return;
      (porUser[o.user_id] = porUser[o.user_id] || { ns: [], rs: [] })[campo].push(o);
    });
  junta(notas, 'ns');
  junta(repasses, 'rs');
  const r = {};
  for (const id of pessoas) {
    const d = porUser[id] || { ns: [], rs: [] };
    for (const [mes, ano] of meses) {
      const k = `${id}|${ano}-${mes}`;
      r[k] = {
        total: ctx._devedorDe(d.ns, d.rs, mes, ano, false),
        rdm: ctx._devedorDe(d.ns, d.rs, mes, ano, false, 'RDM'),
        rda: ctx._devedorDe(d.ns, d.rs, mes, ano, false, 'RDA'),
        cvTotal: ctx._devedorDe(d.ns, d.rs, mes, ano, true),
        cvRdm: ctx._devedorDe(d.ns, d.rs, mes, ano, true, 'RDM'),
        bolso: ctx._gastoBolsoPorTipo(d.ns, mes, ano),
        cartao: ctx._cartaoPorTipo(d.ns, d.rs, mes, ano),
        cvAno: ctx._saldosCvDoAno(d.ns, d.rs, ano),
      };
    }
  }
  return r;
}

/* todas as folhas numéricas das duas respostas; devolve a maior diferença e quantos números foram comparados */
function comparar(a, b) {
  let max = 0,
    n = 0,
    faltou = 0,
    centavo = 0;
  const anda = (x, y) => {
    if (typeof x === 'number' || typeof y === 'number') {
      n++;
      if (typeof x !== 'number' || typeof y !== 'number') faltou++;
      else {
        const d = Math.abs(x - y);
        max = Math.max(max, d);
        if (d > 1e-6) centavo++;
      }
      return;
    }
    if (typeof x === 'boolean' || typeof y === 'boolean') {
      n++;
      if (x !== y) faltou++;
      return;
    }
    if (x && typeof x === 'object')
      for (const k of new Set([...Object.keys(x), ...Object.keys(y || {})])) anda(x[k], y?.[k]);
  };
  anda(a, b);
  return { max, n, faltou, centavo };
}

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

/* Tem de dar o mesmo ao centavo. Com notas de 3 casas um total pode cair em meio centavo e o arredondamento final (_r2 do
   gestor.js) dependeria da ordem da soma: por isso quem tem nota assim vem nota a nota, na ordem de sempre. */
function rodar(rotulo, notas, repasses, notasSomadas) {
  const pessoas = [...new Set([...notas, ...repasses].map((o) => o.user_id).filter(Boolean))];
  const anos = [...new Set(notas.map((n) => Number(n.ano)))].sort();
  const meses = [];
  for (const ano of anos) for (let mes = 1; mes <= 12; mes++) meses.push([mes, ano]);
  const t0 = Date.now();
  const antes = contas(notas, repasses, pessoas, meses);
  const t1 = Date.now();
  const depois = contas(notasSomadas, repasses, pessoas, meses);
  const t2 = Date.now();
  const c = comparar(antes, depois);
  console.log(
    `${rotulo}: ${notas.length} notas → ${notasSomadas.length} somas · ${pessoas.length} pessoas × ${meses.length} meses · ${c.n} números comparados · maior diferença ${c.max.toExponential(2)} · contas ${t1 - t0} ms → ${t2 - t1} ms`
  );
  confere(c.faltou === 0, `${rotulo}: nenhum número faltando ou trocado de tipo`);
  confere(c.max < 1e-6, `${rotulo}: mesmos valores, ao centavo (${c.centavo} números diferentes)`);
  const lim = (r) => Object.values(r).filter((x) => x.rdm > 1500).length;
  confere(lim(antes) === lim(depois), `${rotulo}: mesmas pessoas acima do limite de R$ 1.500 (${lim(antes)} casos)`);
}

if (process.argv[3]) {
  const antigo = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const novo = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
  rodar(path.basename(process.argv[2]), antigo.notas, antigo.repasses, novo.notas);
} else {
  /* sintético: 6 pessoas, 2 anos, três formas de pagamento, Faturamento, apagadas, recargas e pedidos */
  const gerar = (comTresCasas) => {
    let s = 7;
    const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    const pessoas = ['a', 'b', 'c', 'd', 'e', 'f'];
    const notas = [];
    const reps = [];
    for (let i = 0; i < 3000; i++) {
      const quem = pessoas[Math.floor(rnd() * 6)];
      const f = comTresCasas.includes(quem) && rnd() < 0.3 ? 1000 : 100;
      notas.push({
        id: 'n' + i,
        user_id: quem,
        tipo: rnd() < 0.6 ? 'RDM' : 'RDA',
        ano: 2025 + (rnd() < 0.5 ? 0 : 1),
        mes: 1 + Math.floor(rnd() * 12),
        pagamento: [null, 'carteira', 'empresa', 'cartao'][Math.floor(rnd() * 4)],
        deleted: rnd() < 0.05,
        valor: Math.round(rnd() * 800 * f) / f,
      });
    }
    for (let i = 0; i < 400; i++)
      reps.push({
        id: 'r' + i,
        user_id: pessoas[Math.floor(rnd() * 6)],
        tipo: rnd() < 0.6 ? 'RDM' : 'RDA',
        ano: 2025 + (rnd() < 0.5 ? 0 : 1),
        mes: 1 + Math.floor(rnd() * 12),
        kind: rnd() < 0.15 ? 'requested' : 'received',
        destino: rnd() < 0.3 ? 'recarga' : 'carteira',
        deleted: false,
        valor: Math.round(rnd() * 300000) / 100,
      });
    return { notas, reps };
  };
  const a = gerar([]);
  rodar('todos em centavos', a.notas, a.reps, somar(a.notas));
  const b = gerar(['e', 'f']);
  const sb = somar(b.notas);
  rodar('duas pessoas com notas de 3 casas', b.notas, b.reps, sb);
  confere(
    sb.filter((x) => String(x.id).startsWith('soma:')).every((x) => !['e', 'f'].includes(x.user_id)) &&
      sb.some((x) => x.user_id === 'e' && !String(x.id).startsWith('soma:')),
    'quem tem nota de 3 casas vem nota a nota; os outros, somados'
  );
  confere(
    somar(a.notas).every((x) => x.qtd > 0),
    'cada soma traz quantas notas juntou'
  );
}
console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
process.exit(falhas ? 1 : 0);
