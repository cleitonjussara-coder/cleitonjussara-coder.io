#!/usr/bin/env node
// Entrada "⭐ Lançar nota extra" no Início (build 690). Usa o app.js de verdade:
//   node scripts/testar-iniciar-nota-extra.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const app = fs.readFileSync(path.join(__dirname, '..', 'rda-rdm-app', 'js', 'app.js'), 'utf8').replace(/\r/g, '');
const trecho = (de, ate) => {
  const i = app.indexOf(de);
  const f = app.indexOf(ate, i + de.length);
  if (i < 0 || f < 0) throw new Error('trecho não achado: ' + de);
  return app.slice(i, f);
};
const funcao = (cabeca) => trecho(cabeca, '\n}\n') + '\n}\n';
let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

function mundo(respostas, papel = 'gestor') {
  const w = {
    chamadas: [],
    respostas: [...respostas],
    papel,
  };
  vm.createContext(w);
  vm.runInContext(
    `
    var user = { role: papel };
    var _faturamentoPreEscolhido = null, limpou = 0;
    var _ehGestorOuAdmin = () => user.role === 'gestor' || user.role === 'admin';
    var _limparPreEscolhas = () => { limpou++; _faturamentoPreEscolhido = null; };
    var _janelaOpcoes = async (titulo, corpo, opcoes) => { chamadas.push(['janela', titulo, opcoes.map(o => o[0])]); return respostas.shift(); };
    var abrirSeletorColaborador = (t, cb) => cb('colab-1');
    var abrirSeletorTipoLancamento = (d) => chamadas.push(['seletor', d]);
    var iniciarQR = () => chamadas.push(['qr', _faturamentoPreEscolhido]);
    var LoteNotas = { abrir: (d) => chamadas.push(['lote', d]) };
    `,
    w
  );
  vm.runInContext(
    trecho('const _escolherModoNotaExtra', '\nfunction _lancarFaturamento(').replace(/^const /gm, 'var '),
    w
  );
  vm.runInContext(funcao('function _lancarFaturamento('), w);
  vm.runInContext(funcao('async function iniciarNotaExtra('), w);
  return w;
}
const rodar = async (respostas, papel) => {
  const w = mundo(respostas, papel);
  await vm.runInContext('iniciarNotaExtra()', w);
  return w;
};
const ultima = (w) => w.chamadas[w.chamadas.length - 1];

(async () => {
  console.log('Como lançar a nota extra');
  let w = await rodar(['qr', 'indep']);
  confere(w.chamadas[0][2].join() === 'qr,arquivo,manual,lote', 'oferece QR, buscar documento, sem QR e várias');
  confere(
    ultima(w)[0] === 'qr' && ultima(w)[1].nota_extra === true && ultima(w)[1].pagamento === 'empresa',
    'QR: leva Faturamento e a marca de extra até a leitura terminar'
  );
  confere(w.limpou === 1, 'começa limpando escolhas anteriores');

  w = await rodar(['arquivo', 'colab']);
  confere(
    ultima(w)[0] === 'seletor' && ultima(w)[1]._buscarArquivo === true && ultima(w)[1]._manual === true,
    'buscar documento: vai à categoria já pedindo o arquivo'
  );
  confere(ultima(w)[1].nota_extra === true && ultima(w)[1].user_id === 'colab-1', 'com o colaborador e a marca');

  w = await rodar(['manual', 'indep']);
  confere(
    ultima(w)[0] === 'seletor' && !ultima(w)[1]._buscarArquivo && ultima(w)[1].semColaborador === true,
    'sem QR: passo do comprovante, sem colaborador'
  );

  w = await rodar(['lote', 'indep']);
  confere(ultima(w)[0] === 'lote' && ultima(w)[1].nota_extra === true, 'várias: o lote já nasce marcado');

  w = await rodar([null]);
  confere(w.chamadas.length === 1, 'cancelar não abre nada');
  w = await rodar(['qr', 'indep'], 'contabilidade');
  confere(w.chamadas.length === 0, 'contador não lança nota extra');

  console.log('Buscar documento, depois da categoria');
  const s = { pedidos: [] };
  vm.createContext(s);
  vm.runInContext(
    `var _dadosLancamentoPendentes = { _manual: true, _buscarArquivo: true, nota_extra: true, pagamento: 'empresa' };
     var lancarManualComAnexo = (m) => pedidos.push(m);
     var abrirFormNota = () => {}, fecharSeletorTipoLancamento = () => {}, $ = () => ({ style: {} });`,
    s
  );
  vm.runInContext(funcao('function selecionarTipoLancamento('), s);
  vm.runInContext("selecionarTipoLancamento('RDM', 'Abastecimento')", s);
  confere(s.pedidos.join() === 'arquivo', 'abre o seletor de arquivo no mesmo toque da categoria');
  confere(
    /delete dados\._buscarArquivo/.test(funcao('function lancarManualComAnexo(')),
    'a marca do passo não vai para a nota'
  );

  console.log('Início');
  confere(
    /_ehGestorOuAdmin\(\)\s*\?\s*`<button class="ih-cta ih-cta-fat"[\s\S]{0,900}?onclick="iniciarNotaExtra\(\)"[\s\S]{0,400}?Lançar nota extra/.test(
      app
    ),
    'botão "Lançar nota extra" só para gestor/admin, junto do Faturamento'
  );

  console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
