'use strict';
/* Folha de pagamento por linhas (build 687, 03/12/2026, pedido do Paulo; no 686 era UM total por mês). Cada linha tem mês,
   descrição livre ("1ª parcela do 13º"), valor e data de pagamento opcional; o mês pode ter várias (novembro e dezembro
   costumam ter duas). A linha vale no MÊS escolhido, não no da data de pagamento. O gestor.js carrega as linhas do ano
   (sb.folhaLancamentos) e soma as do mês ao faturamento; aqui ficam a leitura do valor e a tela do ano.
   O formulário fica em memória até salvar: redesenhar a tela ou falhar a rede não apaga o que foi digitado. */
window.CustoFolha = (() => {
  const LIMITE = 9999999.99;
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
  const Maiusc = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const numero = (v) =>
    new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
  const brl = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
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
  /* soma de valores de até 2 casas: só tira o resto do ponto flutuante (0,1 + 0,2), não arredonda valor nenhum */
  const centavos = (v) => Math.round(v * 100) / 100;

  /* null = campo vazio; NaN = não dá para entender (nunca adivinha nem arredonda) */
  function ler(texto) {
    let t = String(texto ?? '').replace(/R\$|\s/g, '');
    if (!t) return null;
    if (/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (!/^\d+\.\d{1,2}$/.test(t)) return NaN;
    const v = Number(t);
    return v <= LIMITE ? v : NaN;
  }

  /* resposta do servidor { lancamentos: [...] } → linhas com mês e valor em número */
  const linhas = (resp) =>
    ((resp && Array.isArray(resp.lancamentos) && resp.lancamentos) || []).map((l) => ({
      id: l.id,
      ano: Number(l.ano),
      mes: Number(l.mes),
      descricao: l.descricao ?? null,
      valor: Number(l.valor) || 0,
      data_pagamento: l.data_pagamento ? String(l.data_pagamento).slice(0, 10) : null,
    }));
  /* linhas → Map<mês, soma das linhas do mês> */
  function mapa(ls) {
    const m = new Map();
    (ls || []).forEach((l) => m.set(l.mes, centavos((m.get(l.mes) || 0) + l.valor)));
    return m;
  }

  let _tela = null; // o que a tela aberta recebeu
  let _form = null; // null = sem formulário; { id|null, usuarioId, ano, mes, descricao, valor, data, erro, sujo }
  const _ocupadas = new Set(); // linhas com uma chamada em andamento (toque duplo não repete)

  /* contexto: { el, cabecalho, mes, ano, sb, usuarioId, linhas: [...]|null, aoMudar(linhas), aoVoltar(), aoRecarregar() } */
  function desenhar(c) {
    if (_form && (_form.ano !== c.ano || _form.usuarioId !== c.usuarioId)) _form = null; // outro ano ou outra conta
    _tela = c;
    const topo = `<button type="button" class="btn btn-outline cf-voltar">‹ Voltar</button>
      <h3 class="cf-titulo">💼 Folha de pagamento</h3><p class="cf-dica">Custo para a empresa (salário + encargos), de todos juntos. Cada folha conta no mês escolhido; o mês pode ter várias (13º, férias).</p>${c.cabecalho}`;
    if (!c.linhas) {
      c.el.innerHTML = `<div class="eqp cf">${topo}<div class="db-card"><p>Não deu para carregar a folha. Confira a internet.</p>
        <button type="button" class="btn btn-primary btn-full cf-tentar">Tentar de novo</button></div></div>`;
      c.el.querySelector('.cf-voltar').addEventListener('click', () => c.aoVoltar());
      c.el.querySelector('.cf-tentar').addEventListener('click', () => c.aoRecarregar());
      return;
    }
    const doAno = c.linhas.filter((l) => l.ano === c.ano);
    const totalAno = centavos(doAno.reduce((a, l) => a + l.valor, 0));
    const meses = NOMES.map((nome, i) => {
      const mes = i + 1;
      const dele = doAno.filter((l) => l.mes === mes);
      const total = centavos(dele.reduce((a, l) => a + l.valor, 0));
      const itens = dele
        .map(
          (l) => `<div class="cf-item" data-cf-id="${esc(l.id)}">
          <div class="cf-item-topo"><span class="cf-desc">${esc(l.descricao || 'Folha')}</span><b class="cf-val">${brl(l.valor)}</b></div>
          ${l.data_pagamento ? `<div class="cf-item-sub">pago em ${dataBR(l.data_pagamento)}</div>` : ''}
          <div class="cf-item-acoes">
            <button type="button" class="btn btn-outline" data-acao="editar">✏️ Editar</button>
            <button type="button" class="btn btn-outline" data-acao="apagar">🗑️ Apagar</button>
          </div></div>`
        )
        .join('');
      return `<section class="db-card cf-mes${dele.length ? '' : ' cf-mes-vazio'}${mes === c.mes ? ' cf-mes-atual' : ''}" data-cf-mes="${mes}">
        <div class="cf-mes-topo"><b class="cf-mes-nome">${Maiusc(nome)}</b><b class="cf-mes-total">${brl(total)}</b>
          <button type="button" class="btn btn-outline cf-mes-inserir" aria-label="Inserir folha em ${nome}">＋</button></div>
        ${itens || '<p class="cf-vazio">Nenhuma folha.</p>'}</section>`;
    }).join('');
    c.el.innerHTML = `<div class="eqp cf">${topo}
      <div class="db-card cf-total"><span>Total de ${c.ano}<small>${doAno.length} ${doAno.length === 1 ? 'lançamento' : 'lançamentos'}</small></span><b>${brl(totalAno)}</b></div>
      ${_form ? _formHTML() : '<button type="button" class="btn btn-primary btn-full cf-inserir">＋ Inserir folha</button>'}
      ${meses}
    </div>`;
    c.el.querySelector('.cf-voltar').addEventListener('click', () => c.aoVoltar());
    c.el.querySelector('.cf-inserir')?.addEventListener('click', () => _abrirForm(null, c.mes));
    c.el
      .querySelectorAll('[data-cf-mes]')
      .forEach((sec) =>
        sec
          .querySelector('.cf-mes-inserir')
          .addEventListener('click', () => _abrirForm(null, Number(sec.dataset.cfMes)))
      );
    c.el.querySelectorAll('[data-cf-id]').forEach((item) =>
      item.querySelectorAll('button[data-acao]').forEach((b) =>
        b.addEventListener('click', () => {
          const l = (_tela.linhas || []).find((x) => String(x.id) === item.dataset.cfId);
          if (!l) return;
          if (b.dataset.acao === 'editar') _abrirForm(l);
          else _apagar(l);
        })
      )
    );
    if (_form) _ligarForm();
  }

  function _formHTML() {
    const f = _form;
    return `<div class="db-card cf-form"><h4 class="cf-form-t">${f.id ? 'Editar folha' : 'Inserir folha'}</h4>
      <label class="cf-campo"><span>Mês</span><select class="inp" data-cf-f="mes">${NOMES.map(
        (n, i) =>
          `<option value="${i + 1}"${i + 1 === Number(f.mes) ? ' selected' : ''}>${Maiusc(n)} de ${f.ano}</option>`
      ).join('')}</select></label>
      <label class="cf-campo"><span>Descrição <small>(opcional)</small></span><input class="inp" type="text" maxlength="60" autocomplete="off" placeholder="ex.: 1ª parcela do 13º" data-cf-f="descricao" value="${esc(f.descricao)}"></label>
      <label class="cf-campo"><span>Valor</span><input class="inp" inputmode="decimal" autocomplete="off" placeholder="R$ 0,00" data-cf-f="valor" value="${esc(f.valor)}"></label>
      <label class="cf-campo"><span>Data de pagamento <small>(opcional)</small></span><input class="inp" type="date" data-cf-f="data" value="${esc(f.data)}"></label>
      <p class="cf-erro" role="alert">${esc(f.erro || '')}</p>
      <div class="cf-form-btns"><button type="button" class="btn btn-outline cf-cancelar">Cancelar</button>
        <button type="button" class="btn btn-primary cf-salvar">Salvar</button></div></div>`;
  }

  function _ligarForm() {
    const c = _tela;
    const campos = [...c.el.querySelectorAll('[data-cf-f]')];
    campos.forEach((i) =>
      i.addEventListener(i.tagName === 'SELECT' ? 'change' : 'input', () => {
        _form[i.dataset.cfF] = i.value;
        _form.sujo = true;
        _form.erro = '';
        const e = c.el.querySelector('.cf-erro');
        if (e) e.textContent = '';
        if (i.dataset.cfF === 'valor') i.removeAttribute('aria-invalid');
      })
    );
    c.el.querySelector('.cf-cancelar').addEventListener('click', () => {
      _form = null;
      desenhar(c);
    });
    c.el.querySelector('.cf-salvar').addEventListener('click', _salvar);
  }

  async function _abrirForm(l, mes) {
    const c = _tela;
    /* já há um formulário digitado e não salvo: pergunta antes de trocar (nunca descarta em silêncio) */
    if (_form && _form.sujo) {
      const ok = await window.pedirConfirmacao({
        titulo: 'Descartar o que você digitou?',
        mensagem: `A folha de ${NOMES[_form.mes - 1] || 'mês'} que você estava ${_form.id ? 'editando' : 'inserindo'} ainda não foi salva. Se continuar, o que foi digitado se perde.`,
        confirmar: 'Descartar',
        perigo: true,
      });
      if (!ok || _tela !== c) return;
    }
    _form = {
      id: l ? l.id : null,
      usuarioId: c.usuarioId,
      ano: c.ano,
      mes: l ? l.mes : mes,
      descricao: l ? l.descricao || '' : '',
      valor: l ? numero(l.valor) : '',
      data: l ? l.data_pagamento || '' : '',
      erro: '',
      sujo: false,
    };
    desenhar(c);
    c.el.querySelector('.cf-form')?.scrollIntoView?.({ block: 'nearest' });
  }

  /* devolve o corpo pronto ou escreve o motivo no formulário (nada vai ao servidor) */
  function _corpo() {
    const f = _form;
    const erro = (m, campo) => {
      f.erro = m;
      const e = _tela.el.querySelector('.cf-erro');
      if (e) e.textContent = m;
      const i = campo && _tela.el.querySelector(`[data-cf-f="${campo}"]`);
      if (i) {
        i.setAttribute('aria-invalid', 'true');
        i.focus?.();
      }
      return null;
    };
    const mes = Number(f.mes);
    if (!(mes >= 1 && mes <= 12)) return erro('Escolha o mês.', 'mes');
    const v = ler(f.valor);
    if (v === null) return erro('Informe o valor.', 'valor');
    if (Number.isNaN(v))
      return erro('Valor inválido. Use o formato 1.234,50 (até 2 casas depois da vírgula).', 'valor');
    if (!(v > 0)) return erro('O valor precisa ser maior que zero.', 'valor');
    const descricao = String(f.descricao || '').trim();
    if (descricao.length > 60) return erro('A descrição aceita até 60 caracteres.', 'descricao');
    const data = String(f.data || '');
    if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro('Data de pagamento inválida.', 'data');
    return { ano: f.ano, mes, descricao: descricao || null, valor: v, data_pagamento: data || null };
  }

  /* a lista nova a partir da linha que o servidor devolveu; resposta estranha → busca o ano de novo */
  async function _listaCom(c, resp, idTrocado) {
    if (resp && resp.id !== undefined && resp.id !== null) {
      const nova = linhas({ lancamentos: [resp] })[0];
      const atuais = _tela && _tela.ano === c.ano && _tela.linhas ? _tela.linhas : c.linhas; // a tela pode ter sido redesenhada
      const resto = (atuais || []).filter((l) => String(l.id) !== String(idTrocado ?? nova.id));
      return nova.ano === c.ano ? resto.concat(nova) : resto;
    }
    return linhas(await c.sb.folhaLancamentos.ano(c.ano));
  }

  async function _salvar() {
    const c = _tela,
      f = _form;
    const corpo = _corpo();
    if (!corpo) return;
    const botao = c.el.querySelector('.cf-salvar');
    botao.disabled = true;
    botao.textContent = 'Salvando…';
    let resp;
    try {
      resp = f.id ? await c.sb.folhaLancamentos.editar(f.id, corpo) : await c.sb.folhaLancamentos.criar(corpo);
    } catch (e) {
      f.erro = 'Não salvou: ' + (e?.message || 'erro') + '. O que você digitou continua na tela.';
      if (_tela === c && _form === f) {
        botao.disabled = false;
        botao.textContent = 'Salvar';
        const el = c.el.querySelector('.cf-erro');
        if (el) el.textContent = f.erro;
      }
      return;
    }
    if (_form === f) _form = null;
    toast('✓ Folha salva', 'ok');
    let lista = null;
    try {
      lista = await _listaCom(c, resp, f.id);
    } catch (_) {
      lista = null;
    }
    if (lista) c.aoMudar(lista);
    else c.aoRecarregar();
  }

  async function _apagar(l) {
    const c = _tela;
    if (_ocupadas.has(l.id)) return;
    const ok = await window.pedirConfirmacao({
      titulo: 'Apagar esta folha?',
      mensagem: `${l.descricao || 'Folha'} · ${brl(l.valor)} (${NOMES[l.mes - 1]} de ${l.ano}). Não dá para desfazer.`,
      confirmar: 'Apagar',
      perigo: true,
    });
    if (!ok) return;
    _ocupadas.add(l.id);
    try {
      await c.sb.folhaLancamentos.apagar(l.id);
      toast('Folha apagada', 'ok');
      if (_form && _form.id === l.id) _form = null;
      const atuais = _tela && _tela.ano === c.ano && _tela.linhas ? _tela.linhas : c.linhas;
      c.aoMudar((atuais || []).filter((x) => String(x.id) !== String(l.id)));
    } catch (e) {
      toast('Não apagou: ' + (e?.message || 'erro'), 'err');
    } finally {
      _ocupadas.delete(l.id);
    }
  }

  /* há algo digitado que ainda não foi salvo? (a atualização automática espera) */
  const temRascunho = () => !!(_form && _form.sujo);

  return { ler, linhas, mapa, desenhar, temRascunho };
})();
