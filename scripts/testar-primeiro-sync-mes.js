#!/usr/bin/env node
// Primeiro login de aparelho novo (05/12/2026, verificação de 04/12, R2):
//   node scripts/testar-primeiro-sync-mes.js
// Roda o pullIncremental e o garantirAno do db.js de verdade contra um servidor e um banco simulados.
// O primeiro sync só pode pedir o mês aberto, o anterior, os repasses e as notas da própria pessoa; o ano
// inteiro (e o ano anterior com repasse) vem depois, em segundo plano, sem segurar o sync.
const fs = require('fs');
const path = require('path');

const db = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'db.js'), 'utf8').replace(/\r/g, '');
const recorta = (de, ate) => {
  const i = db.indexOf(de);
  const f = db.indexOf(ate, i);
  if (i < 0 || f < 0) throw new Error('trecho não encontrado: ' + de);
  return db.slice(i, f);
};
const codigo = recorta("  const ANOS_KEY = 'anos_sync';", '  /* Notas de OUTROS colaboradores');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

function monta({ hoje, notasServidor, repsServidor, falharAno = null }) {
  const meta = new Map();
  const local = new Map();
  const pedidos = [];
  const eventos = [];
  let liberaFundo;
  const fundoPreso = new Promise((r) => (liberaFundo = r));
  const sb = {
    notas: {
      list: async (p) => {
        pedidos.push(JSON.stringify(p));
        /* o ano inteiro só responde quando o teste liberar: prova que o sync não espera por ele */
        if (p.ano && !p.mes && !p.since) {
          await fundoPreso;
          if (falharAno === p.ano) throw new Error('sem sinal');
        }
        return notasServidor.filter(
          (n) =>
            (p.ano === undefined || n.ano === p.ano) &&
            (p.mes === undefined || n.mes === p.mes) &&
            (p.user_id === undefined || n.user_id === p.user_id)
        );
      },
      apagadas: async () => [],
    },
    repasses: { list: async () => repsServidor },
  };
  const env = {
    getMeta: async (k, d) => (meta.has(k) ? meta.get(k) : d),
    setMeta: async (k, v) => meta.set(k, v),
    _mesclarRemotas: async (_t, data) => {
      let n = 0;
      for (const r of data || []) if (!local.has(r.id)) (local.set(r.id, r), n++);
      return n;
    },
    _getAll: async () => [...local.values()],
    _get: async (_s, id) => local.get(id) || null,
    purgeNotaLocal: async (id) => local.delete(id),
    FusoBR: { partes: () => hoje },
    API: { horaServidorMs: () => Date.now() },
    navigator: { onLine: true },
    window: { dispatchEvent: (e) => eventos.push(e.detail) },
    CustomEvent: class {
      constructor(t, o) {
        this.type = t;
        this.detail = o.detail;
      }
    },
  };
  const nomes = Object.keys(env);
  // eslint-disable-next-line no-new-func
  const f = new Function(...nomes, codigo + '\nreturn { pullIncremental, garantirAno, aguardarAnosEmSegundoPlano };')(
    ...nomes.map((k) => env[k])
  );
  return { ...f, sb, meta, local, pedidos, eventos, liberaFundo };
}

/* equipe: 3 pessoas, notas em todos os meses de 2026 e em 2025 */
const notas = [];
for (const ano of [2025, 2026])
  for (let mes = 1; mes <= 12; mes++)
    for (const u of ['eu', 'ana', 'bia']) notas.push({ id: `${u}-${ano}-${mes}`, user_id: u, ano, mes });
const reps = [
  { id: 'r1', user_id: 'ana', ano: 2026, mes: 3 },
  { id: 'r2', user_id: 'bia', ano: 2025, mes: 11 },
];

(async () => {
  // 1) dezembro: o sync termina com o mês aberto e o anterior, sem esperar o ano
  let t = monta({ hoje: { ano: 2026, mes: 12 }, notasServidor: notas, repsServidor: reps });
  await t.pullIncremental(t.sb, 'eu');
  const soNotas = (x) => [...x.local.values()].filter((n) => !String(n.id).startsWith('r'));
  const doMes = soNotas(t).filter((n) => n.user_id !== 'eu');
  confere(
    doMes.length === 4 && doMes.every((n) => n.ano === 2026 && (n.mes === 12 || n.mes === 11)),
    'sync termina só com novembro e dezembro da equipe (' + doMes.length + ' notas de outros)'
  );
  confere(
    soNotas(t).filter((n) => n.user_id === 'eu').length === 24,
    'as notas da própria pessoa (todos os anos) já vêm no sync'
  );
  confere(!!(await t.meta.get('last_sync')), 'last_sync gravado: a tela e os próximos syncs não esperam o ano');
  confere(
    !t.pedidos.includes('{"ano":2026}') || t.local.size < notas.length,
    'o ano inteiro ainda não tinha chegado quando o sync terminou'
  );
  t.liberaFundo();
  await t.aguardarAnosEmSegundoPlano();
  confere(soNotas(t).length === notas.length, 'segundo plano traz o resto de 2026 e 2025 (ano com repasse)');
  confere(
    JSON.stringify(t.meta.get('anos_sync').sort()) === '[2025,2026]',
    'anos marcados como completos só depois de chegarem'
  );
  confere(
    t.eventos.some((e) => e.fundo && e.pulled > 0),
    'avisa a tela para refazer as contas ao terminar'
  );
  confere(Number(t.meta.get('revisao_completa')) >= 1, 'aparelho novo não refaz a "revisão completa" no 2º sync');

  // 2) janeiro: o mês anterior é dezembro do ano passado
  t = monta({ hoje: { ano: 2027, mes: 1 }, notasServidor: notas, repsServidor: reps });
  await t.pullIncremental(t.sb, 'eu');
  confere(
    t.pedidos.includes('{"ano":2027,"mes":1}') && t.pedidos.includes('{"ano":2026,"mes":12}'),
    'em janeiro pede janeiro/2027 e dezembro/2026'
  );
  t.liberaFundo();
  await t.aguardarAnosEmSegundoPlano();

  // 3) sinal cai no segundo plano: ano não fica marcado e o próximo sync retoma
  t = monta({ hoje: { ano: 2026, mes: 12 }, notasServidor: notas, repsServidor: reps, falharAno: 2026 });
  await t.pullIncremental(t.sb, 'eu');
  t.liberaFundo();
  await t.aguardarAnosEmSegundoPlano();
  confere(!t.meta.get('anos_sync').includes(2026), 'ano que falhou não é marcado como baixado');
  const antes = t.pedidos.filter((p) => p === '{"ano":2026}').length;
  await t.pullIncremental(t.sb, 'eu');
  await t.aguardarAnosEmSegundoPlano();
  confere(
    t.pedidos.filter((p) => p === '{"ano":2026}').length === antes + 1,
    'o sync seguinte retoma o ano que faltou'
  );

  // 4) o mesmo ano pedido duas vezes ao mesmo tempo vira um pedido só
  t = monta({ hoje: { ano: 2026, mes: 12 }, notasServidor: notas, repsServidor: [] });
  await t.pullIncremental(t.sb, 'eu');
  const p2 = t.garantirAno(t.sb, 'eu', 2026); // a tela pediu o ano enquanto o segundo plano baixava
  t.liberaFundo();
  await Promise.all([p2, t.aguardarAnosEmSegundoPlano()]);
  confere(t.pedidos.filter((p) => p === '{"ano":2026}').length === 1, 'ano pedido em dobro sai num pedido só');

  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
  process.exit(falhas ? 1 : 0);
})();
