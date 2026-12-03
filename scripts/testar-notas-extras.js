#!/usr/bin/env node
// Pasta "Notas extras" (build 686, 01/12/2026): lista do mês, interruptor soma/não soma, nota nova, editar e apagar.
//   node scripts/testar-notas-extras.js
// Roda custo-folha.js (leitura do valor) e notas-extras.js de verdade com jsdom. Sai com código 1 se algum caso falhar.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const JS = path.join(__dirname, '..', 'rda-rdm-app', 'js');
const ler = (f) => fs.readFileSync(path.join(JS, f), 'utf8');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

const dom = new JSDOM('<main id="app"></main>', { runScripts: 'dangerously' });
const w = dom.window;
let confirma = true;
const avisos = [],
  confirmacoes = [];
w.toast = (m) => avisos.push(m);
w.pedirConfirmacao = async (arg) => {
  confirmacoes.push(arg);
  return confirma;
};
w.FusoBR = { partes: () => ({ mes: 3, ano: 2026, dia: 15 }) };
w.eval(ler('custo-folha.js'));
w.eval(ler('notas-extras.js'));
const NX = w.NotasExtras;

const nx = (id, data, descricao, categoria, valor, soma) => ({
  id,
  data,
  mes: Number(data.slice(5, 7)),
  descricao,
  categoria,
  valor,
  soma_faturamento: soma,
});
let banco = [
  nx(1, '2026-03-05', 'Cartório', 'impostos', 120.5, true),
  nx(2, '2026-03-20', 'Lanche <b>x</b>', 'alimentacao', 80, false),
  nx(3, '2026-02-10', 'Fevereiro', 'outros', 50, true),
];
let proximo = 4,
  falhaRede = false;
const chamadas = [];
const sb = {
  notasExtras: {
    ano: async (ano) => {
      chamadas.push(['ano', ano]);
      return banco.filter((n) => n.data.startsWith(String(ano))).map((n) => ({ ...n }));
    },
    criar: async (corpo) => {
      if (falhaRede) throw new Error('caiu a rede');
      chamadas.push(['criar', JSON.parse(JSON.stringify(corpo))]);
      banco.push({ id: proximo++, mes: Number(corpo.data.slice(5, 7)), ...corpo });
      return banco.filter((n) => n.data.slice(0, 4) === corpo.data.slice(0, 4)).map((n) => ({ ...n }));
    },
    editar: async (id, corpo) => {
      chamadas.push(['editar', id, JSON.parse(JSON.stringify(corpo))]);
      banco = banco.map((n) => (n.id === id ? { id, mes: Number(corpo.data.slice(5, 7)), ...corpo } : n));
      return banco.filter((n) => n.data.slice(0, 4) === corpo.data.slice(0, 4)).map((n) => ({ ...n }));
    },
    apagar: async (id) => {
      chamadas.push(['apagar', id]);
      banco = banco.filter((n) => n.id !== id);
      return banco.map((n) => ({ ...n }));
    },
    soma: async (ids, soma) => {
      chamadas.push(['soma', ids, soma]);
      banco = banco.map((n) => (ids.includes(n.id) ? { ...n, soma_faturamento: soma } : n));
      return banco.map((n) => ({ ...n }));
    },
  },
};
const el = w.document.getElementById('app');
let lista = banco.map((n) => ({ ...n })),
  voltou = 0,
  mudou = [];
const pintar = (extra = {}) =>
  NX.desenhar({
    el,
    cabecalho: '<div class="mes-nav"></div>',
    mes: 3,
    ano: 2026,
    sb,
    lista,
    aoMudar: (l) => {
      mudou.push(l);
      lista = l;
      pintar();
    },
    aoVoltar: () => {
      voltou++;
    },
    aoRecarregar: () => {},
    ...extra,
  });
const texto = () => el.textContent.replace(/\s+/g, ' ');
const dinheiro = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const espera = () => new Promise((r) => setTimeout(r, 20));
const item = (id) => el.querySelector(`.nx-item[data-nx="${id}"]`);
const campo = (n) => el.querySelector(`[data-nx-f="${n}"]`);
const digitar = (n, v) => {
  const i = campo(n);
  i.value = v;
  i.dispatchEvent(new w.Event('input', { bubbles: true }));
};
const zera = () => {
  chamadas.length = 0;
  avisos.length = 0;
  mudou = [];
};

(async () => {
  console.log('Lista do mês');
  pintar();
  confere(!!item(1) && !!item(2) && !item(3), 'só as notas de março aparecem');
  confere(
    item(1).querySelector('.nx-chip').textContent.includes('✅') &&
      item(2).querySelector('.nx-chip').textContent.includes('⛔'),
    'chip ✅ soma / ⛔ não soma'
  );
  confere(
    item(2).querySelector('.nx-desc').innerHTML.includes('&lt;b&gt;') && !item(2).querySelector('b b'),
    'descrição é escapada'
  );
  confere(el.querySelector('.nx-total b').textContent === dinheiro(120.5), 'a soma do mês só conta as que somam');
  confere(texto().includes('Impostos') && texto().includes('05/03/2026'), 'mostra categoria e data');
  el.querySelector('.nx-voltar').click();
  confere(voltou === 1, '‹ Equipe chama aoVoltar');

  console.log('Interruptor soma / não soma');
  zera();
  item(2).querySelector('.nx-chip').click();
  await espera();
  confere(
    JSON.stringify(chamadas[0]) === JSON.stringify(['soma', [2], true]),
    'tocar em ⛔ manda soma([id], true): ' + JSON.stringify(chamadas[0])
  );
  confere(
    mudou.length === 1 && item(2).querySelector('.nx-chip').textContent.includes('✅'),
    'a tela vira ✅ com a lista nova'
  );
  confere(el.querySelector('.nx-total b').textContent === dinheiro(200.5), 'a soma do mês sobe');
  zera();
  item(1).querySelector('.nx-chip').click();
  await espera();
  confere(JSON.stringify(chamadas[0]) === JSON.stringify(['soma', [1], false]), 'tocar em ✅ manda soma([id], false)');

  console.log('Nota nova');
  zera();
  el.querySelector('.nx-nova').click();
  confere(
    !!campo('data') && campo('data').value === '2026-03-15',
    'abre o formulário com a data de hoje no mês de hoje'
  );
  confere(campo('soma').checked === false, '"Somar no faturamento" nasce desmarcado');
  confere(
    [...campo('categoria').options].map((o) => o.value).join() ===
      'alimentacao,abastecimento,hospedagem,locacao,pedagio,manutencao,exames,contabilidade,impostos,outros',
    'categorias aceitas pelo servidor'
  );
  el.querySelector('.nx-salvar').click();
  await espera();
  confere(
    chamadas.length === 0 && el.querySelector('.nx-erro').textContent.includes('descrição'),
    'sem descrição: bloqueia'
  );
  digitar('descricao', '  Cartório novo  ');
  for (const ruim of ['', 'abc', '10,555', '0', '1,234']) {
    digitar('valor', ruim);
    el.querySelector('.nx-salvar').click();
    await espera();
    confere(
      chamadas.length === 0 && el.querySelector('.nx-erro').textContent.length > 0,
      `valor "${ruim}" bloqueia o Salvar (${el.querySelector('.nx-erro').textContent})`
    );
  }
  digitar('valor', '1.234,50');
  confere(el.querySelector('.nx-erro').textContent === '', 'o aviso some ao corrigir');
  campo('categoria').value = 'impostos';
  campo('categoria').dispatchEvent(new w.Event('change', { bubbles: true }));
  falhaRede = true;
  el.querySelector('.nx-salvar').click();
  await espera();
  confere(
    chamadas.length === 0 &&
      campo('valor').value === '1.234,50' &&
      el.querySelector('.nx-erro').textContent.includes('Não salvou'),
    'falha de rede mantém o digitado'
  );
  /* tela fechada no meio do salvamento: o erro não pode virar TypeError (.nx-erro some junto com a tela) */
  const criarOrig = sb.notasExtras.criar;
  let naoTratado = null;
  const aoRejeitar = (e) => {
    naoTratado = e;
  };
  process.once('unhandledRejection', aoRejeitar);
  sb.notasExtras.criar = async () => {
    el.innerHTML = '';
    throw new Error('caiu depois de fechar');
  };
  w.document.getElementById('app');
  pintar();
  el.querySelector('.nx-salvar').click();
  await espera();
  await espera();
  confere(naoTratado === null, 'falha com a tela já fechada não dá erro: ' + (naoTratado && naoTratado.message));
  process.removeListener('unhandledRejection', aoRejeitar);
  sb.notasExtras.criar = criarOrig;
  pintar();
  falhaRede = false;
  el.querySelector('.nx-salvar').click();
  await espera();
  const criar = chamadas.find((c) => c[0] === 'criar');
  confere(
    criar &&
      JSON.stringify(criar[1]) ===
        JSON.stringify({
          data: '2026-03-15',
          descricao: 'Cartório novo',
          categoria: 'impostos',
          valor: 1234.5,
          soma_faturamento: false,
        }),
    'nota nova manda soma_faturamento:false: ' + JSON.stringify(criar && criar[1])
  );
  confere(
    mudou.length === 1 && !el.querySelector('.nx-form') && !!item(4),
    'a lista nova aparece e o formulário fecha'
  );

  zera();
  el.querySelector('.nx-nova').click();
  digitar('descricao', 'Outra');
  digitar('valor', '10');
  campo('soma').checked = true;
  campo('soma').dispatchEvent(new w.Event('change', { bubbles: true }));
  el.querySelector('.nx-salvar').click();
  await espera();
  confere(
    chamadas.find((c) => c[0] === 'criar')[1].soma_faturamento === true,
    'caixa marcada manda soma_faturamento:true'
  );
  zera();
  el.querySelector('.nx-nova').click();
  el.querySelector('.nx-cancelar').click();
  confere(!el.querySelector('.nx-form') && chamadas.length === 0, 'Cancelar fecha sem enviar');

  console.log('Editar');
  zera();
  item(1).querySelector('[data-acao="editar"]').click();
  confere(
    campo('descricao').value === 'Cartório' &&
      campo('valor').value === '120,50' &&
      campo('data').value === '2026-03-05' &&
      campo('categoria').value === 'impostos' &&
      campo('soma').checked === false,
    'formulário vem preenchido (soma já estava desligada pelo teste anterior)'
  );
  digitar('valor', '130');
  digitar('data', '2026-04-02');
  el.querySelector('.nx-salvar').click();
  await espera();
  const ed = chamadas.find((c) => c[0] === 'editar');
  confere(
    ed && ed[1] === 1 && ed[2].valor === 130 && ed[2].data === '2026-04-02',
    'manda PUT com o id: ' + JSON.stringify(ed)
  );
  confere(
    chamadas.some((c) => c[0] === 'ano' && c[1] === 2026) === false,
    'mesmo ano: usa a lista devolvida, sem buscar de novo'
  );
  zera();
  item(2).querySelector('[data-acao="editar"]').click();
  digitar('data', '2027-01-05');
  el.querySelector('.nx-salvar').click();
  await espera();
  confere(
    chamadas.some((c) => c[0] === 'ano' && c[1] === 2026) &&
      mudou.length === 1 &&
      mudou[0].every((n) => n.data.startsWith('2026')),
    'mudou de ano: busca de novo a lista do ano da tela'
  );

  console.log('Apagar');
  zera();
  confirma = false;
  const alvo = lista.find((n) => n.mes === 3);
  item(alvo.id).querySelector('[data-acao="apagar"]').click();
  await espera();
  confere(
    confirmacoes.length === 1 && confirmacoes[0].perigo === true && !chamadas.some((c) => c[0] === 'apagar'),
    'pede confirmação (janela do app) e, se recusar, não apaga'
  );
  confirma = true;
  item(alvo.id).querySelector('[data-acao="apagar"]').click();
  await espera();
  confere(
    JSON.stringify(chamadas.find((c) => c[0] === 'apagar')) === JSON.stringify(['apagar', alvo.id]) && !item(alvo.id),
    'confirmou: apaga e some da lista'
  );

  console.log('Sem a lista');
  pintar({ lista: null });
  confere(
    texto().includes('Tentar de novo') && !el.querySelector('.nx-nova'),
    'sem a lista do servidor não deixa lançar por cima'
  );

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
