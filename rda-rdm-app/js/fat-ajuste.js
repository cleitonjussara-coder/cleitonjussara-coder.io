'use strict';
/* Notas do faturamento (build 686, 01/12/2026): o gestor escolhe quais notas do mês contam no faturamento do Resumo da
   Equipe. A nota "fora" continua existindo e visível ao colaborador; só deixa de somar. A marca fica no servidor, numa
   tabela à parte (sb.faturamentoFora), nunca na nota. Só gestor, admin e contador; sem internet a tela não abre.
   Build 687: as notas extras (nota_extra) aparecem com o selo ⭐ e o filtro "Só as notas extras" deixa tirar todas ou parte. */

/* Chave "incluir notas extras" (build 687, 03/12/2026): fica no aparelho (localStorage fatIncluiExtras), padrão desligada. O
   Resumo da Equipe, a Soma total, a pasta Faturamento e os downloads (extras=1|0) leem daqui. Sem localStorage (navegador
   que bloqueia), vale enquanto a página está aberta. */
window.FatExtras = (() => {
  const CHAVE = 'fatIncluiExtras';
  let _mem = false;
  let _soMemoria = false; // gravar falhou (modo privado, cota cheia): a partir daí vale a memória
  function ligado() {
    if (_soMemoria) return _mem;
    try {
      return localStorage.getItem(CHAVE) === '1';
    } catch {
      return _mem;
    }
  }
  function ligar(b) {
    _mem = !!b;
    try {
      if (_mem) localStorage.setItem(CHAVE, '1');
      else localStorage.removeItem(CHAVE);
    } catch {
      _soMemoria = true; /* fica só na memória enquanto a página estiver aberta */
    }
    return ligado();
  }
  return { ligado, ligar };
})();

window.FatAjuste = (() => {
  const LOTE = 500; // o servidor aceita até 500 ids por chamada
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
  const semAcento = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  const centavos = (v) => Math.round(v * 100) / 100;

  let _c = null; // o que a tela aberta recebeu
  let _chave = null; // mês aberto: trocar de mês limpa filtros e seleção
  /* nota sem colaborador não pode ter valor '' no filtro: '' é "Todas as pessoas" */
  const SEM = '__sem__';
  const _chavePessoa = (n) => String(n.user_id || '') || SEM;
  let _f = { pessoa: '', cat: '', soFora: false, soExtras: false, busca: '' };
  const _sel = new Set();
  let _ocupado = false,
    _msg = '';

  const _foraDe = (n) => _c.fora.has(String(n.id));
  function _visiveis() {
    const b = semAcento(_f.busca).trim();
    return _c.notas.filter((n) => {
      if (_f.pessoa && _chavePessoa(n) !== _f.pessoa) return false;
      if (_f.cat && _c.categoriaDe(n).chave !== _f.cat) return false;
      if (_f.soFora && !_foraDe(n)) return false;
      if (_f.soExtras && !n.nota_extra) return false;
      if (!b) return true;
      const alvo = [
        _c.nomeDe(n.user_id),
        _c.categoriaDe(n).rotulo,
        n.razao_social,
        n.subtipo,
        n.tipo,
        dataBR(n.data),
        brl(Number(n.valor || 0)),
      ].join(' ');
      return semAcento(alvo).includes(b);
    });
  }

  /* contexto: { el, cabecalho, mes, ano, notas, fora: Set<string>, nomeDe(userId), categoriaDe(n) -> {chave, rotulo}, sb, aoSalvar(ids), aoVoltar() } */
  function desenhar(c) {
    const chave = `${c.ano}-${c.mes}`;
    if (chave !== _chave || c.el !== _c?.el) {
      _chave = chave;
      _f = { pessoa: '', cat: '', soFora: false, soExtras: false, busca: '' };
      _sel.clear();
      _msg = '';
    }
    _c = {
      ...c,
      notas: [...(c.notas || [])].sort((a, b) => String(b.data || '').localeCompare(String(a.data || ''))),
      fora: c.fora || new Set(),
    };
    const ids = new Set(_c.notas.map((n) => String(n.id)));
    [..._sel].forEach((id) => {
      if (!ids.has(id)) _sel.delete(id);
    }); // nota que sumiu (apagada) sai da seleção

    const pessoas = [
      ...new Map(
        _c.notas.map((n) => [_chavePessoa(n), n.user_id ? _c.nomeDe(n.user_id) : 'Faturamento geral (sem colaborador)'])
      ).entries(),
    ].sort((a, b) => a[1].localeCompare(b[1]));
    const cats = [
      ...new Map(
        _c.notas.map((n) => {
          const k = _c.categoriaDe(n);
          return [k.chave, k.rotulo];
        })
      ).entries(),
    ].sort((a, b) => a[1].localeCompare(b[1]));
    const opc = (v, t, atual) => `<option value="${esc(v)}" ${v === atual ? 'selected' : ''}>${esc(t)}</option>`;
    c.el.innerHTML = `<div class="eqp cf fa">
      <button type="button" class="btn btn-outline cf-voltar fa-voltar">‹ Equipe</button>
      <h3 class="cf-titulo">🧾 Notas do faturamento</h3>
      <p class="cf-dica">Marque as notas e toque em "Tirar do faturamento". A nota continua com o colaborador; só deixa de somar no faturamento.</p>
      ${c.cabecalho || ''}
      <div class="db-card fa-filtros">
        <select class="inp fa-pessoa" aria-label="Pessoa">${opc('', 'Todas as pessoas', _f.pessoa)}${pessoas.map(([id, nome]) => opc(id, nome, _f.pessoa)).join('')}</select>
        <select class="inp fa-cat" aria-label="Categoria">${opc('', 'Todas as categorias', _f.cat)}${cats.map(([k, t]) => opc(k, t, _f.cat)).join('')}</select>
        <input class="inp fa-busca" type="search" placeholder="Buscar (nome, empresa, valor…)" autocomplete="off" value="${esc(_f.busca)}" aria-label="Buscar">
        <label class="fa-check"><input type="checkbox" class="fa-sofora" ${_f.soFora ? 'checked' : ''}> Só as de fora</label>
        ${_c.notas.some((n) => n.nota_extra) ? `<label class="fa-check"><input type="checkbox" class="fa-soextras" ${_f.soExtras ? 'checked' : ''}> Só as notas extras ⭐</label>` : ''}
      </div>
      <div class="fa-corpo"></div>
    </div>`;
    const $ = (s) => c.el.querySelector(s);
    $('.fa-voltar').addEventListener('click', () => c.aoVoltar());
    $('.fa-pessoa').addEventListener('change', (e) => {
      _f.pessoa = e.target.value;
      _filtrou();
    });
    $('.fa-cat').addEventListener('change', (e) => {
      _f.cat = e.target.value;
      _filtrou();
    });
    $('.fa-sofora').addEventListener('change', (e) => {
      _f.soFora = e.target.checked;
      _filtrou();
    });
    $('.fa-soextras')?.addEventListener('change', (e) => {
      _f.soExtras = e.target.checked;
      _filtrou();
    });
    $('.fa-busca').addEventListener('input', (e) => {
      _f.busca = e.target.value;
      _filtrou();
    });
    _pintarCorpo();
  }

  /* filtro novo: a seleção fica só com o que continua à vista (nada escondido é gravado sem o gestor ver) */
  function _filtrou() {
    const vis = new Set(_visiveis().map((n) => String(n.id)));
    [..._sel].forEach((id) => {
      if (!vis.has(id)) _sel.delete(id);
    });
    _msg = '';
    _pintarCorpo();
  }

  function _pintarCorpo() {
    const corpo = _c.el.querySelector('.fa-corpo');
    if (!corpo) return;
    const vis = _visiveis();
    const porId = new Map(_c.notas.map((n) => [String(n.id), n]));
    const sel = [..._sel].map((id) => porId.get(id)).filter(Boolean);
    const tirar = sel.filter((n) => !_foraDe(n)),
      por = sel.filter(_foraDe);
    const foraMes = _c.notas.filter(_foraDe);
    const extrasOn = !!window.FatExtras?.ligado();
    /* chave desligada: as extras que não estão "fora" também não somam, e o resumo diz isso (build 687) */
    const extrasSemChave = extrasOn ? [] : _c.notas.filter((n) => n.nota_extra && !_foraDe(n));
    const somaDe = (arr) => brl(centavos(arr.reduce((a, n) => a + Number(n.valor || 0), 0)));
    const avisoExtras = extrasSemChave.length
      ? ` ⭐ ${extrasSemChave.length} ${extrasSemChave.length === 1 ? 'nota extra' : 'notas extras'} (${somaDe(extrasSemChave)}) não ${extrasSemChave.length === 1 ? 'soma' : 'somam'}: a chave "incluir notas extras" está desligada.`
      : '';
    const linhas = vis
      .map((n) => {
        const id = String(n.id),
          f = _foraDe(n);
        return `<label class="db-card fa-item${f ? ' fa-fora' : ''}" data-id="${esc(id)}">
        <input type="checkbox" class="fa-sel" data-id="${esc(id)}" ${_sel.has(id) ? 'checked' : ''}>
        <span class="fa-txt"><span class="fa-topo"><b class="fa-nome">${esc(_c.nomeDe(n.user_id))}</b><b class="fa-val">${brl(Number(n.valor || 0))}</b></span>
        <span class="fa-sub">${n.nota_extra ? `<span class="fa-extra">⭐ nota extra${extrasOn ? '' : ' (só soma com a chave ligada)'}</span> · ` : ''}${esc(dataBR(n.data))} · ${esc(_c.categoriaDe(n).rotulo)}${n.razao_social ? ' · ' + esc(n.razao_social) : ''}${f ? ' · <b>fora do faturamento</b>' : ''}</span></span>
      </label>`;
      })
      .join('');
    corpo.innerHTML = `<div class="db-card fa-resumo">
        <div class="fa-resumo-txt">${foraMes.length ? `${foraMes.length} ${foraMes.length === 1 ? 'nota fora' : 'notas fora'} do faturamento (${somaDe(foraMes)}).` : extrasSemChave.length ? 'As outras notas do mês contam no faturamento.' : 'Todas as notas do mês contam no faturamento.'}${esc(avisoExtras)}</div>
        <div class="fa-btns">
          <button type="button" class="btn btn-outline btn-sm fa-todas" ${vis.length ? '' : 'disabled'}>Selecionar todas do filtro (${vis.length})</button>
          ${_sel.size ? '<button type="button" class="btn btn-outline btn-sm fa-limpar">Limpar seleção</button>' : ''}
          <button type="button" class="btn btn-primary btn-sm fa-tirar" ${tirar.length && !_ocupado ? '' : 'disabled'}>Tirar do faturamento (${tirar.length})</button>
          <button type="button" class="btn btn-outline btn-sm fa-por" ${por.length && !_ocupado ? '' : 'disabled'}>Pôr de volta (${por.length})</button>
        </div>
        ${_ocupado ? '<p class="fa-msg">Salvando…</p>' : _msg ? `<p class="fa-msg" role="status">${esc(_msg)}</p>` : ''}
      </div>
      ${linhas || '<p class="muted-p">Nenhuma nota com esses filtros.</p>'}`;
    const $ = (s) => corpo.querySelector(s);
    $('.fa-todas').addEventListener('click', () => {
      _sel.clear();
      vis.forEach((n) => _sel.add(String(n.id)));
      _msg = '';
      _pintarCorpo();
    });
    $('.fa-limpar')?.addEventListener('click', () => {
      _sel.clear();
      _msg = '';
      _pintarCorpo();
    });
    $('.fa-tirar').addEventListener('click', () =>
      _salvar(
        tirar.map((n) => String(n.id)),
        true
      )
    );
    $('.fa-por').addEventListener('click', () =>
      _salvar(
        por.map((n) => String(n.id)),
        false
      )
    );
    corpo.querySelectorAll('input.fa-sel').forEach((i) =>
      i.addEventListener('change', () => {
        if (i.checked) _sel.add(i.dataset.id);
        else _sel.delete(i.dataset.id);
        _msg = '';
        _pintarCorpo();
      })
    );
  }

  /* grava em lotes de até 500; cada resposta traz a lista inteira de fora, então um lote que falha não desfaz os anteriores */
  async function _salvar(ids, fora) {
    if (_ocupado || !ids.length) return;
    const c = _c;
    _ocupado = true;
    _msg = '';
    _pintarCorpo();
    let ultima = null,
      erro = null;
    for (let i = 0; i < ids.length; i += LOTE) {
      try {
        ultima = await c.sb.faturamentoFora.marcar(ids.slice(i, i + LOTE), fora);
      } catch (e) {
        erro = e;
        break;
      }
    }
    _ocupado = false;
    if (ultima && Array.isArray(ultima.ids)) {
      c.fora = new Set(ultima.ids.map(String));
      if (_c === c) _c.fora = c.fora;
    }
    if (!erro) _sel.clear();
    _msg = erro
      ? `Não deu para salvar${ultima ? ' tudo' : ''}: ${erro.message || 'confira a internet'}. As marcas que aparecem são as gravadas.`
      : `${ids.length} ${ids.length === 1 ? 'nota' : 'notas'} ${fora ? 'fora do faturamento' : 'de volta ao faturamento'}.`;
    if (ultima) c.aoSalvar?.([...c.fora]); // o gestor.js redesenha a tela com a lista nova
    if (_c === c) _pintarCorpo();
  }

  return { desenhar };
})();
