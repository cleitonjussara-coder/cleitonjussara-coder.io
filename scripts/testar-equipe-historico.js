#!/usr/bin/env node
// Simulações de 04/12/2026: a Equipe baixava o ano aberto duas vezes (no ano e de novo no histórico de todos os anos).
//   node scripts/testar-equipe-historico.js
// Agora o histórico vem sem o ano (sem_ano=) e recebe o ano já baixado. Roda o trecho REAL do gestor.js e confere:
// com a API nova e com a API antiga (que ignora sem_ano e manda o ano de novo), o histórico montado é o mesmo de antes
// — nada somado duas vezes, apagados de fora, outros anos (inclusive seguintes) mantidos.
const fs = require('fs');
const path = require('path');

const g = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'gestor.js'), 'utf8').replace(/\r/g, '');
const i = g.indexOf('      const hist =\n        histSemAno');
const f = g.indexOf('      const acumOk = !!hist;', i);
if (i < 0 || f < 0) throw new Error('trecho da junção do histórico não encontrado no gestor.js');
// eslint-disable-next-line no-new-func
const montar = new Function('histSemAno', 'notasAno', 'repAno', 'ano', g.slice(i, f) + '\nreturn hist;');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const ano = 2026;
const n = (id, a, extra = {}) => ({
  id,
  ano: a,
  mes: 5,
  user_id: 'u1',
  tipo: 'RDM',
  valor: 10,
  deleted: false,
  ...extra,
});
const r = (id, a, extra = {}) => ({
  id,
  ano: a,
  mes: 5,
  user_id: 'u1',
  tipo: 'RDM',
  valor: 100,
  deleted: false,
  ...extra,
});
// o servidor: notas e repasses de 3 anos, com apagados
const notas = [
  n('a', 2025),
  n('b', 2026),
  n('c', 2026, { deleted: true }),
  n('d', 2027),
  n('e', 2026, { valor: 1.709 }),
];
const reps = [r('x', 2025), r('y', 2026), r('z', 2026, { deleted: true }), r('w', 2027)];
const vivo = (o) => !o.deleted;
const antes = { notas: notas.filter(vivo), repasses: reps.filter(vivo) }; // o histórico de hoje (deleted=0, todos os anos)
const notasAno = notas.filter((o) => o.ano === ano); // a Equipe pede o ano com apagados
const repAno = reps.filter((o) => o.ano === ano);
const ids = (l) =>
  l
    .map((o) => o.id)
    .sort()
    .join(',');

const nova = montar(
  { notas: antes.notas.filter((o) => o.ano !== ano), repasses: antes.repasses.filter((o) => o.ano !== ano) },
  notasAno,
  repAno,
  ano
);
confere(ids(nova.notas) === ids(antes.notas), 'API nova: mesmas notas que o histórico de hoje');
confere(ids(nova.repasses) === ids(antes.repasses), 'API nova: mesmos repasses que o histórico de hoje');
confere(nova.notas.find((o) => o.id === 'e').valor === 1.709, 'valor com 3 casas passa como está');

const velha = montar(antes, notasAno, repAno, ano); // servidor sem sem_ano: o ano vem de novo
confere(ids(velha.notas) === ids(antes.notas), 'API antiga: nenhuma nota do ano somada duas vezes');
confere(ids(velha.repasses) === ids(antes.repasses), 'API antiga: nenhum repasse do ano somado duas vezes');

confere(
  montar(null, notasAno, repAno, ano) === null,
  'histórico que não carregou continua null (tela avisa saldo só do mês)'
);
confere(
  montar(antes, null, repAno, ano) === null,
  'ano que não veio como lista: sem histórico, em vez de histórico sem o ano'
);

console.log(falhas ? `\n${falhas} caso(s) falharam` : '\nTodos os casos passaram');
process.exit(falhas ? 1 : 0);
