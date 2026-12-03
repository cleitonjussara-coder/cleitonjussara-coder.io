'use strict';
/* Pasta "Notas extras" (build 686, 01/12/2026): despesas lançadas à mão só para o faturamento, sem foto nem saldo de ninguém.
   Cada nota tem um interruptor "soma no faturamento" (nasce desligado). Gestor, admin e contador. A lista do ano vem do
   servidor (sb.notasExtras); depois de qualquer mudança o gestor.js recebe a lista nova por aoMudar. */
window.NotasExtras = (() => {
  const NOMES = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
  ];
  /* as mesmas chaves que o servidor aceita (NotasExtrasController::CATEGORIAS); nomes e ícones vêm do app quando ele os tem */
  const CATEGORIAS_LOCAL = [
    ['alimentacao', '🍽️', 'Alimentação'],
    ['abastecimento', '⛽', 'Abastecimento'],
    ['hospedagem', '🏨', 'Hospedagem'],
    ['locacao', '🚗', 'Locação de Veículos'],
    ['pedagio', '🛣️', 'Pedágio'],
    ['manutencao', '🔧', 'Manutenção de Veículos'],
    ['exames', '🩺', 'Exames'],
    ['contabilidade', '🧮', 'Contabilidade'],
    ['impostos', '🏛️', 'Impostos'],
    ['outros', '📦', 'Outros'],
  ];
  function _categorias() {
    const app = typeof CATEGORIAS_TODAS !== 'undefined' ? CATEGORIAS_TODAS : [];
    return CATEGORIAS_LOCAL.map(([chave, ico, nome]) => {
      const a = app.find((c) => c.chave === chave);
      return { chave, ico: a?.ico || ico, nome: a?.nome || nome };
    });
  }
  const brl = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
  const numero = (v) =>
    new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  const dataBR = (d) =>
    String(d || '')
      .slice(0, 10)
      .split('-')
      .reverse()
      .join('/');
  const centavos = (v) => Math.round(v * 100) / 100;

  let _tela = null; // o que a pasta aberta recebeu
  let _form = null; // null = sem formulário; { id|null, data, descricao, categoria, valor, soma, erro }
  const _ocupadas = new Set(); // notas com uma chamada em andamento (toque duplo não repete)

  const _hoje = (mes, ano) => {
    const h = window.FusoBR?.partes?.();
    if (h && h.mes === mes && h.ano === ano)
      return `${ano}-${String(mes).padStart(2, '0')}-${String(h.dia).padStart(2, '0')}`;
    return `${ano}-${String(mes).padStart(2, '0')}-01`;
  };
  const _doMes = (c) => (c.lista || []).filter((n) => Number(n.mes) === c.mes);

  /* contexto: { el, cabecalho, mes, ano, sb, lista: [...]|null, aoMudar(lista), aoVoltar(), aoRecarregar() } */
  function desenhar(c) {
    if (_tela && (_tela.mes !== c.mes || _tela.ano !== c.ano)) _form = null;
    _tela = c;
    const topo = `<button type="button" class="btn btn-outline cf-voltar nx-voltar">‹ Equipe</button>
      <h3 class="cf-titulo">📁 Notas extras</h3><p class="cf-dica">Despesas lançadas à mão, sem foto. Só entram no faturamento as que estiverem com ✅.</p>${c.cabecalho}`;
    if (!c.lista) {
      c.el.innerHTML = `<div class="eqp cf nx">${topo}<div class="db-card"><p>Não deu para carregar as notas extras. Confira a internet.</p>
        <button type="button" class="btn btn-primary btn-full nx-tentar">Tentar de novo</button></div></div>`;
      c.el.querySelector('.nx-voltar').addEventListener('click', () => c.aoVoltar());
      c.el.querySelector('.nx-tentar').addEventListener('click', () => c.aoRecarregar?.());
      return;
    }
    const notas = _doMes(c);
    const cats = new Map(_categorias().map((k) => [k.chave, k]));
    const somando = centavos(notas.filter((n) => n.soma_faturamento).reduce((a, n) => a + Number(n.valor), 0));
    const linhas = notas
      .map((n) => {
        const k = cats.get(n.categoria);
        const soma = !!n.soma_faturamento;
        return `<div class="db-card nx-item${soma ? '' : ' nx-fora'}" data-nx="${esc(n.id)}">
        <div class="nx-topo"><b class="nx-desc">${esc(n.descricao)}</b><b class="nx-val">${brl(Number(n.valor))}</b></div>
        <div class="nx-sub">${dataBR(n.data)} · ${k ? `${k.ico} ${esc(k.nome)}` : esc(n.categoria)}</div>
        <div class="nx-acoes">
          <button type="button" class="btn nx-chip ${soma ? 'nx-sim' : 'nx-nao'}" data-acao="soma" aria-pressed="${soma}">${soma ? '✅ Soma' : '⛔ Não soma'}</button>
          <button type="button" class="btn btn-outline nx-btn" data-acao="editar" aria-label="Editar">✏️ Editar</button>
          <button type="button" class="btn btn-outline nx-btn" data-acao="apagar" aria-label="Apagar">🗑️ Apagar</button>
        </div></div>`;
      })
      .join('');
    c.el.innerHTML = `<div class="eqp cf nx">${topo}
      ${_form ? _formHTML(c) : '<button type="button" class="btn btn-primary btn-full nx-nova">+ Nova nota extra</button>'}
      <div class="db-card cf-total nx-total"><span>Soma no faturamento<small>${notas.length} ${notas.length === 1 ? 'nota' : 'notas'} em ${NOMES[c.mes - 1]}</small></span><b>${brl(somando)}</b></div>
      ${linhas || '<div class="db-card"><p class="muted-p">Nenhuma nota extra neste mês.</p></div>'}
    </div>`;
    c.el.querySelector('.nx-voltar').addEventListener('click', () => c.aoVoltar());
    c.el.querySelector('.nx-nova')?.addEventListener('click', () => _abrirForm(null));
    c.el.querySelectorAll('.nx-item').forEach((item) => {
      const id = item.dataset.nx;
      item.querySelectorAll('button[data-acao]').forEach((b) =>
        b.addEventListener('click', () => {
          const nota = (c.lista || []).find((n) => String(n.id) === id);
          if (!nota) return;
          if (b.dataset.acao === 'soma') _alternar(nota);
          else if (b.dataset.acao === 'editar') _abrirForm(nota);
          else _apagar(nota);
        })
      );
    });
    if (_form) _ligarForm(c);
  }

  function _formHTML(c) {
    const f = _form;
    return `<div class="db-card nx-form"><h4 class="nx-form-t">${f.id ? 'Editar nota extra' : 'Nova nota extra'}</h4>
      <label class="nx-campo"><span>Data</span><input class="inp" type="date" data-nx-f="data" value="${esc(f.data)}"></label>
      <label class="nx-campo"><span>Descrição</span><input class="inp" type="text" maxlength="120" autocomplete="off" data-nx-f="descricao" value="${esc(f.descricao)}"></label>
      <label class="nx-campo"><span>Categoria</span><select class="inp" data-nx-f="categoria">${_categorias()
        .map(
          (k) =>
            `<option value="${k.chave}"${k.chave === f.categoria ? ' selected' : ''}>${k.ico} ${esc(k.nome)}</option>`
        )
        .join('')}</select></label>
      <label class="nx-campo"><span>Valor</span><input class="inp" inputmode="decimal" autocomplete="off" placeholder="R$ 0,00" data-nx-f="valor" value="${esc(f.valor)}"></label>
      <label class="nx-soma"><input type="checkbox" data-nx-f="soma"${f.soma ? ' checked' : ''}><span>Somar no faturamento</span></label>
      <p class="nx-erro" role="alert">${esc(f.erro || '')}</p>
      <div class="nx-form-btns"><button type="button" class="btn btn-outline nx-cancelar">Cancelar</button>
        <button type="button" class="btn btn-primary nx-salvar">Salvar</button></div></div>`;
  }

  function _ligarForm(c) {
    const campos = [...c.el.querySelectorAll('[data-nx-f]')];
    const ler = () => {
      campos.forEach((i) => {
        _form[i.dataset.nxF] = i.type === 'checkbox' ? i.checked : i.value;
      });
    };
    campos.forEach((i) =>
      i.addEventListener(i.type === 'checkbox' || i.tagName === 'SELECT' ? 'change' : 'input', () => {
        ler();
        _form.erro = '';
        const el = c.el.querySelector('.nx-erro');
        if (el) el.textContent = '';
      })
    );
    c.el.querySelector('.nx-cancelar').addEventListener('click', () => {
      _form = null;
      desenhar(c);
    });
    c.el.querySelector('.nx-salvar').addEventListener('click', () => {
      ler();
      _salvar();
    });
  }

  function _abrirForm(nota) {
    const c = _tela;
    _form = nota
      ? {
          id: nota.id,
          data: String(nota.data).slice(0, 10),
          descricao: nota.descricao,
          categoria: nota.categoria,
          valor: numero(Number(nota.valor)),
          soma: !!nota.soma_faturamento,
          erro: '',
        }
      : { id: null, data: _hoje(c.mes, c.ano), descricao: '', categoria: 'outros', valor: '', soma: false, erro: '' };
    desenhar(c);
    c.el.querySelector('.nx-form')?.scrollIntoView?.({ block: 'nearest' });
  }

  /* devolve o corpo pronto ou escreve o motivo no formulário */
  function _corpo() {
    const f = _form;
    const erro = (m) => {
      f.erro = m;
      const el = _tela?.el?.querySelector('.nx-erro');
      if (el) el.textContent = m;
      return null;
    };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.data)) return erro('Informe a data.');
    if (!String(f.descricao).trim()) return erro('Informe a descrição.');
    const v = window.CustoFolha.ler(f.valor);
    if (v === null) return erro('Informe o valor.');
    if (Number.isNaN(v)) return erro('Valor inválido. Use o formato 1.234,50 (até 2 casas depois da vírgula).');
    if (!(v > 0)) return erro('O valor precisa ser maior que zero.');
    return {
      data: f.data,
      descricao: String(f.descricao).trim(),
      categoria: f.categoria,
      valor: v,
      soma_faturamento: !!f.soma,
    };
  }

  /* a lista do ano que está na tela: a resposta serve quando é do mesmo ano; senão busca de novo (nota que mudou de ano) */
  async function _listaDoAno(c, resp, anoDaResposta) {
    if (anoDaResposta === c.ano) return resp;
    return c.sb.notasExtras.ano(c.ano);
  }

  async function _salvar() {
    const c = _tela,
      f = _form;
    const corpo = _corpo();
    if (!corpo) return;
    const botao = c.el.querySelector('.nx-salvar');
    botao.disabled = true;
    botao.textContent = 'Salvando…';
    try {
      const resp = f.id ? await c.sb.notasExtras.editar(f.id, corpo) : await c.sb.notasExtras.criar(corpo);
      let lista;
      try {
        lista = await _listaDoAno(c, resp, Number(corpo.data.slice(0, 4)));
      } catch (_) {
        lista = null;
      }
      _form = null;
      toast('✓ Nota extra salva', 'ok');
      if (lista) c.aoMudar(lista);
      else c.aoRecarregar?.();
    } catch (e) {
      f.erro = 'Não salvou: ' + (e?.message || 'erro') + '. O que você digitou continua aqui.';
      botao.disabled = false;
      botao.textContent = 'Salvar';
      const el = c.el.querySelector('.nx-erro');
      if (el) el.textContent = f.erro;
    }
  }

  async function _alternar(nota) {
    const c = _tela;
    if (_ocupadas.has(nota.id)) return;
    _ocupadas.add(nota.id);
    try {
      const resp = await c.sb.notasExtras.soma([nota.id], !nota.soma_faturamento);
      const lista = resp.some((n) => String(n.id) === String(nota.id)) ? resp : await c.sb.notasExtras.ano(c.ano);
      c.aoMudar(lista);
    } catch (e) {
      toast('Não deu para mudar: ' + (e?.message || 'erro'), 'err');
    } finally {
      _ocupadas.delete(nota.id);
    }
  }

  async function _apagar(nota) {
    const c = _tela;
    if (_ocupadas.has(nota.id)) return;
    const ok = await window.pedirConfirmacao({
      titulo: 'Apagar nota extra?',
      mensagem: `${nota.descricao} · ${brl(Number(nota.valor))} (${dataBR(nota.data)}). Não dá para desfazer.`,
      confirmar: 'Apagar',
      perigo: true,
    });
    if (!ok) return;
    _ocupadas.add(nota.id);
    try {
      const resp = await c.sb.notasExtras.apagar(nota.id);
      toast('Nota extra apagada', 'ok');
      c.aoMudar(resp);
    } catch (e) {
      toast('Não apagou: ' + (e?.message || 'erro'), 'err');
    } finally {
      _ocupadas.delete(nota.id);
    }
  }

  return { desenhar };
})();
