#!/usr/bin/env node
// Teste do vencimento do domínio no app (01/12/2026): quadro do Perfil, aviso no sino e mensagem para o TI.
//   node scripts/testar-dominio.js
// Roda o js/dominio.js de verdade e o _notificacoes tirado do app.js, com jsdom. Sai com código 1 se algum caso falhar.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const ler = (f) => fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', f), 'utf8').replace(/\r\n/g, '\n');
const app = ler('js/app.js');
const trecho = (de, ate) => {
  const i = app.indexOf(de);
  const f = app.indexOf(ate, i);
  if (i < 0 || f < 0) throw new Error('trecho: ' + de);
  return app.slice(i, f);
};

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const dom = new JSDOM('<div id="dominio-card"></div>', {
  runScripts: 'dangerously',
  url: 'http://localhost/rda-rdm-app/',
});
const w = dom.window;
w.eval(`
  var hoje = '2028-09-01', papel = 'gestor', vistosSet = new Set(), resposta = null, chamadas = 0, copiado = '', avisos = [], DEMO_MODE = false;
  var user = { id: 'g1', role: 'gestor' };
  var FusoBR = { TZ: 'America/Sao_Paulo', hojeISO: () => hoje };
  var _ehGestorOuAdmin = () => ['gestor','admin'].includes(papel);
  var esc = s => String(s ?? '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
  var toast = m => avisos.push(m);
  var sb = { admin: { dominio: async () => { chamadas++; if (!resposta) throw new Error('Sem conexão com o servidor'); return resposta; } } };
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { copiado = t; } }, configurable: true });
`);
w.eval(ler('js/dominio.js'));
const D = w.DominioApp;
const base = {
  dominio: 'exemplo.com.br',
  vence_em: '2028-11-17',
  situacao: 'active',
  conferido_em: '2028-09-01T07:10:00+00:00',
  erro: null,
};
const em = (dia) => w.eval(`hoje = '${dia}'`);
const card = () => w.document.getElementById('dominio-card');
const item = () => D.itemSino(w.vistosSet);

(async () => {
  confere(item() === null, 'sem nenhuma resposta do servidor não há aviso');

  w.resposta = { ...base };
  await D.pintar();
  confere(
    /Em dia/.test(card().textContent) &&
      /17\/11\/2028/.test(card().textContent) &&
      /faltam 77 dias/.test(card().textContent),
    'quadro em dia mostra a data e os dias que faltam'
  );
  confere(!card().querySelector('button'), 'em dia não oferece mensagem para o TI');
  confere(item() === null, 'com mais de 60 dias não entra no sino');

  em('2028-09-18');
  const a = item();
  confere(a && a.tipo === 'dominio' && /vence em 60 dias/.test(a.titulo), 'a 60 dias entra no sino');
  w.vistosSet.add(a.id);
  confere(item() === null, '"OK, vi" some com o aviso');
  em('2028-10-01');
  confere(item() === null, 'continua dispensado dentro da mesma faixa');
  em('2028-10-18');
  confere(item() && /vence em 30 dias/.test(item().titulo), 'volta na faixa de 30 dias');

  em('2028-11-10');
  await D.pintar();
  confere(
    /Vence em 7 dias/.test(card().textContent) && card().querySelector('[data-nivel="vermelho"]'),
    'a 7 dias o quadro fica vermelho'
  );
  card().querySelector('button').click();
  await new Promise((r) => setTimeout(r, 0));
  confere(
    /exemplo\.com\.br/.test(w.copiado) && /17\/11\/2028/.test(w.copiado) && /registro\.br\/login/.test(w.copiado),
    'o botão copia a mensagem com domínio, data e link'
  );
  confere(
    w.avisos.some((m) => /copiada/i.test(m)),
    'avisa que copiou'
  );

  em('2028-11-16');
  confere(/vence amanhã/.test(item().titulo), 'um dia antes diz "amanhã"');
  em('2028-11-18');
  const v = item();
  confere(/venceu/i.test(v.titulo), 'depois da data diz que venceu');
  w.vistosSet.add(v.id);
  em('2028-11-19');
  confere(item() !== null, 'vencido volta no dia seguinte, mesmo dispensado');

  /* domínio fora do ar: o app não alcança o servidor, mas a gestão continua avisada pelo que ficou guardado */
  w.resposta = null;
  w.vistosSet = new Set();
  await D.buscar();
  confere(item() && /venceu/i.test(item().titulo), 'sem alcançar o servidor, o aviso sai do que ficou no aparelho');
  await D.pintar();
  confere(/Venceu/.test(card().textContent), 'e o quadro mostra a última data conhecida');

  w.resposta = { ...base, vence_em: '2030-11-17' };
  await D.buscar();
  confere(item() === null, 'renovado, o aviso some');

  w.resposta = { ...base, situacao: 'inactive' };
  await D.buscar();
  em('2028-09-01');
  confere(item() && /fora do ar/.test(item().titulo), 'registro parado avisa mesmo longe da data');

  w.resposta = { ...base, vence_em: null, erro: 'Não consegui consultar o Registro.br' };
  w.localStorage.clear();
  await D.pintar();
  confere(/Não consegui consultar o Registro\.br/.test(card().textContent), 'sem data nenhuma o quadro explica o erro');

  w.eval("papel = 'colaborador'");
  w.chamadas = 0;
  await D.buscar();
  confere(w.chamadas === 0 && item() === null, 'colaborador não consulta nem vê o aviso');

  /* o sino do app de verdade inclui o aviso, em primeiro lugar */
  w.eval("papel = 'gestor'; hoje = '2028-11-10'");
  w.resposta = { ...base };
  await D.buscar();
  w.eval(`
    var notas = [], notasEquipe = [], justificativasSino = [], avisosCorrecaoSino = [], repassesEquipe = [], repasses = [], repassesRecusados = [], equipePorId = {};
    var _notifVistos = () => vistosSet, _fotoMarcadaEmBranco = () => false, _equipeCartaoBaixo = () => [], _equipeDevedora = () => [];
    var _repassePendente = () => false, _repasseEhPedido = () => false, _mapaDuplicatas = () => new Map();
  `);
  w.eval(trecho('function _notificacoes() {', 'function fmtDataBR(d)'));
  const lista = w.eval('_notificacoes()');
  confere(lista[0] && lista[0].tipo === 'dominio', 'o sino do app traz o aviso do domínio no topo');

  console.log(falhas ? `\n${falhas} caso(s) falharam` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})();
