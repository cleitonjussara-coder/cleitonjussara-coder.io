#!/usr/bin/env node
// Notas extras no Resumo da Equipe (build 687, 03/12/2026): a nota extra é uma nota de Faturamento marcada (nota_extra) e só
// entra nos totais com a chave "incluir notas extras" ligada (window.FatExtras, guardada no aparelho em localStorage
// fatIncluiExtras, padrão desligada). A extra marcada "fora" nunca soma; a tela Ajustar mostra as extras com ⭐ e deixa
// tirar todas ou parte.
//   JSDOM_DIR=... node scripts/testar-notas-extras.js
// Roda fat-ajuste.js, custo-folha.js e gestor.js de verdade com jsdom. Sai com código 1 se algum caso falhar.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM_DIR || path.join(__dirname, '..', 'rda-rdm-app', 'node_modules', 'jsdom'));

const JS = path.join(__dirname, '..', 'rda-rdm-app', 'js');
const ler = (f) => fs.readFileSync(path.join(JS, f), 'utf8');
const fonteApp = ler('app.js');
const fonteCategorias = fonteApp
  .slice(fonteApp.indexOf('const CATEGORIAS_CV = ['), fonteApp.indexOf('/* ─── Resumo de gastos e saldo devedor'))
  .replace(/^const /gm, 'var ');

let falhas = 0;
const confere = (ok, msg) => {
  console.log((ok ? '  ok  ' : '  FALHOU  ') + msg);
  if (!ok) falhas++;
};

function montar(guardado) {
  const dom = new JSDOM('<main id="app-content"></main>', { runScripts: 'dangerously', url: 'http://localhost/' });
  const w = dom.window;
  if (guardado !== undefined) w.localStorage.setItem('fatIncluiExtras', guardado);
  w.eval(`
    var MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
    var FusoBR = { partes: () => ({ mes: 5, ano: 2026, dia: 15 }), data: d => d };
    var brl = v => 'R$ ' + Number(v || 0).toFixed(2);
    var chipDelta = (a, b) => '<span class="dl">' + a.toFixed(2) + '|' + b.toFixed(2) + '</span>';
    var avisos = []; var toast = m => avisos.push(m);
    var mudarMesEquipe = () => {}; var mudarAnoEquipe = () => {};
    var equipePorId = {}, notas = [], notasEquipe = [];
    var setLoading = () => {}; var $ = id => document.getElementById(id); var fmtData = d => String(d || '');
    var _ehGestorOuAdmin = () => true; var currentUser = { id: 'g1', role: 'gestor', nome: 'Gestor' };
  `);
  w.eval(fonteCategorias);
  w.eval(ler('custo-folha.js'));
  w.eval(ler('fat-ajuste.js'));
  w.eval(ler('gestor.js') + ';window.Gestor = Gestor;');
  return w;
}

const u = (id, nome, extra = {}) => ({
  id,
  nome,
  email: id + '@x.com',
  role: 'colaborador',
  regime: 'rdm_rda',
  ativo: true,
  ...extra,
});
const colabs = [u('a', 'Ana'), u('g1', 'Gestor', { role: 'gestor' })];
const nota = (id, user_id, mes, valor, subtipo, pagamento = null, extra = {}) => ({
  id,
  user_id,
  mes,
  ano: 2026,
  tipo: 'RDM',
  subtipo,
  valor,
  pagamento,
  foto_path: 'f',
  deleted: false,
  nota_extra: false,
  data: `2026-${String(mes).padStart(2, '0')}-10`,
  ...extra,
});
const todas = [
  nota('n1', 'a', 3, 100, 'Abastecimento'),
  nota('n2', 'a', 3, 40, 'Abastecimento', 'empresa'),
  nota('x1', 'g1', 3, 300, 'Alimentação', 'empresa', {
    nota_extra: true,
    tipo: 'RDA',
    razao_social: 'Restaurante Extra',
  }),
  nota('x2', 'g1', 3, 500, 'Alimentação', 'empresa', { nota_extra: true, tipo: 'RDA', razao_social: 'Extra Fora' }),
  nota('x3', 'g1', 2, 70, 'Abastecimento', 'empresa', { nota_extra: true }),
];
let fora = ['x2'];
const chamadas = [];
const sb = {
  notas: {
    list: async (f) =>
      todas.filter(
        (n) => (!f.ano || n.ano === f.ano) && (!f.mes || n.mes === f.mes) && (!f.user_id || n.user_id === f.user_id)
      ),
  },
  repasses: { list: async () => [] },
  colaboradores: { listTodos: async () => colabs, get: async (id) => colabs.find((c) => c.id === id) },
  folhaLancamentos: {
    ano: async (ano) => ({ lancamentos: [{ id: 'f3', ano, mes: 3, descricao: null, valor: 1500 }] }),
  },
  faturamentoFora: {
    lista: async () => ({ ids: [...fora] }),
    marcar: async (ids, marcar) => {
      chamadas.push(['fora', [...ids], marcar]);
      fora = marcar ? [...new Set([...fora, ...ids])] : fora.filter((id) => !ids.includes(id));
      return { ids: [...fora] };
    },
  },
};
const gestor = { id: 'g1', role: 'gestor', nome: 'Gestor' };
const dinheiro = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const espera = () => new Promise((r) => setTimeout(r, 20));

(async () => {
  console.log('Chave guardada no aparelho');
  {
    const w = montar();
    confere(typeof w.FatExtras?.ligado === 'function' && typeof w.FatExtras?.ligar === 'function', 'window.FatExtras');
    confere(w.FatExtras.ligado() === false, 'padrão: desligada');
    w.FatExtras.ligar(true);
    confere(w.localStorage.getItem('fatIncluiExtras') === '1' && w.FatExtras.ligado(), 'ligar grava "1"');
    w.FatExtras.ligar(false);
    confere(!w.FatExtras.ligado() && w.localStorage.getItem('fatIncluiExtras') !== '1', 'desligar grava');
    confere(montar('1').FatExtras.ligado() === true, 'aparelho com a chave ligada abre ligado');
    // modo privado: ler funciona, gravar falha — a chave precisa ligar mesmo assim (vale na memória)
    const wp = montar();
    const st = wp.localStorage;
    const proto = Object.getPrototypeOf(st);
    const setOrig = proto.setItem;
    proto.setItem = function () {
      throw new Error('QuotaExceededError');
    };
    confere(wp.FatExtras.ligar(true) === true && wp.FatExtras.ligado() === true, 'gravar falhou: liga pela memória');
    confere(wp.FatExtras.ligar(false) === false && wp.FatExtras.ligado() === false, 'gravar falhou: desliga também');
    proto.setItem = setOrig;
  }

  const w = montar();
  const G = w.Gestor;
  const el = w.document.getElementById('app-content');
  const carregar = (mes = 3) => G.renderDashboard(el, sb, gestor, () => {}, { mes, ano: 2026 });
  const hero = () => el.querySelector('.db-hero-val').textContent.trim();
  const texto = () => el.textContent.replace(/\s+/g, ' ');

  console.log('Chave desligada: extras fora de todo total');
  await carregar();
  // notas 100 + 40, folha 1500; x1 (300) só com a chave; x2 (500) marcada fora nunca
  confere(hero() === dinheiro(140 + 1500), `total sem as extras (${hero()})`);
  const info = () => el.querySelector('.fx-info')?.textContent.replace(/[ \t\n]+/g, ' ') || '';
  confere(
    /1 nota extra/.test(info()) && info().includes(dinheiro(300)) && /fora do total/.test(info()),
    `o Resumo avisa as extras que ficaram fora (${info()})`
  );
  confere(
    ![...el.querySelectorAll('.eqp-cat')].some((b) => b.textContent.includes('Alimentação')),
    'Por categoria sem a extra'
  );
  confere(!el.querySelector('.nx-parcela') && !/📁 Notas extras/.test(texto()), 'sem a pasta antiga de notas extras');

  console.log('Ligar pela chave do Resumo');
  const chave = () => el.querySelector('input.fx-chave');
  confere(!!chave() && chave().checked === false, 'chave aparece desligada');
  chave().checked = true;
  chave().dispatchEvent(new w.Event('change', { bubbles: true }));
  confere(
    w.FatExtras.ligado() && w.localStorage.getItem('fatIncluiExtras') === '1',
    'tocar na chave grava no aparelho'
  );
  confere(hero() === dinheiro(140 + 1500 + 300), `com a chave: extra entra, a marcada fora não (${hero()})`);
  confere(/inclui 1 nota extra/.test(info()), `o Resumo diz que inclui (${info()})`);
  const alim = [...el.querySelectorAll('.eqp-cat')].find((b) => b.textContent.includes('Alimentação'));
  confere(!!alim && alim.textContent.includes(dinheiro(300)), 'categoria da extra entra com a chave');
  G.eqFiltro('modo', 'anual');
  confere(hero() === dinheiro(140 + 1500 + 300 + 70), `ano com a chave (${hero()})`);
  G.eqFiltro('modo', 'mensal');
  G.eqFiltro('pag', 'colab');
  confere(hero() === dinheiro(100), `Colaboradores: a extra é da empresa (${hero()})`);
  G.eqLimpar();

  console.log('Aba Pessoas segue a chave');
  G.eqAba('pessoas');
  const ges = () => el.querySelector('.colab-card[data-uid="g1"] .eqp-empresa')?.textContent || '';
  confere(ges().includes('faturamento ' + dinheiro(300)), `faturamento do gestor com a extra (${ges()})`);
  w.FatExtras.ligar(false);
  G.eqAba('pessoas');
  confere(!ges().includes(dinheiro(300)), `sem a chave a extra sai (${ges() || 'linha sem valor da empresa'})`);
  G.eqAba('resumo');

  console.log('"Pago pela empresa" segue a chave (Pessoas, filtro Empresa e Relatórios)');
  {
    const w2 = montar();
    const G2 = w2.Gestor;
    const el2 = w2.document.getElementById('app-content');
    const dados2 = [
      nota('e1', 'a', 3, 100, 'Abastecimento', 'empresa'),
      nota('e2', 'a', 3, 500, 'Alimentação', 'empresa', { nota_extra: true }),
    ];
    const sb2 = {
      ...sb,
      notas: {
        list: async (f) => dados2.filter((n) => (!f.mes || n.mes === f.mes) && (!f.user_id || n.user_id === f.user_id)),
      },
      faturamentoFora: { lista: async () => ({ ids: [] }), marcar: async () => ({ ids: [] }) },
    };
    const confereTudo = async (valor, rot) => {
      await G2.renderDashboard(el2, sb2, gestor, () => {}, { mes: 3, ano: 2026 });
      G2.eqAba('pessoas');
      const ana = () => el2.querySelector('.colab-card[data-uid="a"]');
      const linha = ana()?.querySelector('.eqp-empresa')?.textContent || '';
      confere(
        linha.includes('pago pela empresa ' + dinheiro(valor)) && linha.includes('faturamento ' + dinheiro(valor)),
        `${rot}: Pessoas (${linha})`
      );
      G2.eqFiltro('pag', 'empresa');
      G2.eqAba('pessoas');
      const grande = ana()?.querySelector('.eqp-gasto b')?.textContent.trim() || '';
      confere(grande === dinheiro(valor), `${rot}: filtro Pagamento=Empresa, número grande (${grande})`);
      G2.eqLimpar();
      G2.eqAba('rel');
      const card = [...el2.querySelectorAll('.dash-card')].find((c) =>
        c.textContent.includes('Pago direto pela empresa')
      );
      const valRel = card?.querySelector('div[style*="font-size:22px"]')?.textContent.trim() || '';
      confere(valRel === dinheiro(valor), `${rot}: Relatórios (${valRel})`);
      G2.eqAba('resumo');
    };
    w2.FatExtras.ligar(false);
    await confereTudo(100, 'desligada');
    w2.FatExtras.ligar(true);
    await confereTudo(600, 'ligada');
  }

  console.log('Comparação com o período anterior (histórico) segue a chave');
  {
    const w3 = montar();
    const G3 = w3.Gestor;
    const el3 = w3.document.getElementById('app-content');
    // janeiro compara com dezembro do ano anterior, que vem do histórico (sb.notas.list sem ano, com fields)
    const linhas = [
      nota('j1', 'a', 1, 100, 'Abastecimento'),
      { ...nota('d1', 'a', 12, 50, 'Abastecimento'), ano: 2025, data: '2025-12-10' },
      { ...nota('d2', 'a', 12, 500, 'Alimentação', 'empresa', { nota_extra: true }), ano: 2025, data: '2025-12-10' },
    ];
    /* o servidor devolve só os campos pedidos */
    const soCampos = (n, f) =>
      f ? Object.fromEntries(['id', ...f.split(',')].filter((k) => k in n).map((k) => [k, n[k]])) : n;
    const sb3 = {
      ...sb,
      notas: {
        list: async (f) =>
          linhas
            .filter((n) => (!f.ano || n.ano === f.ano) && (!f.mes || n.mes === f.mes))
            .map((n) => soCampos(n, f.fields)),
      },
      faturamentoFora: { lista: async () => ({ ids: [] }), marcar: async () => ({ ids: [] }) },
    };
    const ant = () => el3.querySelector('.eqp-delta .dl')?.textContent || '';
    w3.FatExtras.ligar(false);
    await G3.renderDashboard(el3, sb3, gestor, () => {}, { mes: 1, ano: 2026 });
    confere(ant().endsWith('|50.00'), `desligada: dezembro sem a extra (${ant()})`);
    w3.FatExtras.ligar(true);
    await G3.renderDashboard(el3, sb3, gestor, () => {}, { mes: 1, ano: 2026 });
    confere(ant().endsWith('|550.00'), `ligada: dezembro com a extra (${ant()})`);
  }

  console.log('Tela Ajustar: chave desligada, o resumo avisa as extras');
  {
    const foraAntes = fora;
    fora = [];
    w.FatExtras.ligar(false);
    await carregar();
    el.querySelector('.fat-ajustar').click();
    const r = el.querySelector('.fa-resumo-txt')?.textContent || '';
    confere(
      !r.includes('Todas as notas do mês contam') &&
        /2 notas extras/.test(r) &&
        r.includes(dinheiro(800)) &&
        /desligada/.test(r),
      `não diz que todas contam (${r})`
    );
    el.querySelector('.fa-voltar').click();
    fora = foraAntes;
  }

  console.log('Tela Ajustar: extras com ⭐ e seleção');
  w.FatExtras.ligar(true);
  await carregar();
  el.querySelector('.fat-ajustar').click();
  const item = (id) => el.querySelector(`.fa-item[data-id="${id}"]`);
  confere(
    !!item('x1')?.querySelector('.fa-extra') &&
      !!item('x2')?.querySelector('.fa-extra') &&
      !item('n1').querySelector('.fa-extra'),
    'selo ⭐ só nas notas extras'
  );
  const so = el.querySelector('input.fa-soextras');
  confere(!!so, 'filtro "Só as notas extras"');
  so.checked = true;
  so.dispatchEvent(new w.Event('change', { bubbles: true }));
  const ids = [...el.querySelectorAll('.fa-item')].map((l) => l.dataset.id).join();
  confere(ids === 'x1,x2' || ids === 'x2,x1', `mostra só as extras (${ids})`);
  el.querySelector('.fa-todas').click();
  el.querySelector('.fa-tirar').click();
  await espera();
  confere(
    JSON.stringify(chamadas.pop()) === JSON.stringify(['fora', ['x1'], true]),
    'tira do faturamento a extra que somava'
  );
  el.querySelector('.fa-voltar').click();
  confere(hero() === dinheiro(140 + 1500), `extra marcada fora não soma nem com a chave (${hero()})`);

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
  process.exit(falhas ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
