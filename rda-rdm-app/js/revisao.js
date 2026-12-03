'use strict';
/* ─────────────────────────────────────────────────────────────
   REVISAR NA PRÓPRIA FOTO (30/11/2026, verificação, fase 2 item 3)
   Gestor, admin e contador tocam na foto e veem junto os dados da nota, o que o app apontou, Corrigir, Pedir correção e
   a troca de nota. Colaborador continua com o visualizador de sempre. É o MESMO visualizador (#foto-viewer-overlay): quem
   carrega a foto é o verFoto() do app.js; daqui saem o cabeçalho, o quadro de dados e a sequência.
   Corrigir esconde a foto, abre o formulário e volta: na nota seguinte se salvou, na mesma se desistiu.
   Depende de globais do app.js: $, esc, brl, toast, fmtData, MESES, user, equipePorId, _notaPorId, _corrigeNotaDeOutro,
   _ehContabilidade, _ehNotaDeOutroUsuario, _rotuloProprietario, _podeAvisarCorrecao, _motivosDaNota,
   _recalcularDuplicatas, BrasilAPI, verFoto, fecharFotoViewer, editarNota, pedirCorrecaoNota.
───────────────────────────────────────────────────────────── */
window.Revisao = (() => {
  /* { ids, i, aoFechar, corrigindo, salva, salvas: Map } — null = não está revisando */
  let r = null;

  const vale = () => _corrigeNotaDeOutro();
  const ativa = () => !!r;
  const corrigindo = () => !!r?.corrigindo;
  const nota = (id) => {
    const n = _notaPorId(id);
    return n ? { ...n, ...(r?.salvas.get(id) || {}) } : r?.salvas.get(id) || null;
  };

  /* todas as notas visíveis na tela, na ordem em que aparecem — inclusive as sem anexo, que só têm o ✏️ */
  function sequencia(id) {
    const ids = [];
    document.querySelectorAll('[onclick*="verFoto("], [onclick*="editarNota("]').forEach((el) => {
      if (!el.offsetParent || el.closest('#foto-viewer-overlay')) return;
      const oc = el.getAttribute('onclick') || '';
      const m = /(?:verFoto|editarNota)\('([^']+)'\)/.exec(oc);
      const d = m ? null : /(?:verFoto|editarNota)\(this\.dataset\.(\w+)\)/.exec(oc);
      const x = m ? m[1] : d ? el.dataset[d[1]] : '';
      if (x && !ids.includes(x) && _notaPorId(x)) ids.push(x);
    });
    return ids.includes(id) ? ids : [id];
  }

  /* quem tem a própria lista (resumo do fechamento): revisa nessa ordem e é avisado ao fechar */
  async function abrir(ids, id, aoFechar) {
    r = {
      ids: [...ids],
      i: Math.max(0, ids.indexOf(id)),
      aoFechar,
      corrigindo: false,
      salva: false,
      salvas: new Map(),
    };
    await verFoto(r.ids[r.i], true);
  }

  /* chamado pelo verFoto a cada nota mostrada */
  function mostrar(id, seq) {
    /* 03/12/2026: o verFoto só pinta a revisão com o formulário fechado. Se ela ainda está "corrigindo", a correção ficou
       para trás sem avisar (formFechou não veio) e todos os botões ficariam mudos: começa uma revisão nova. */
    if (r?.corrigindo) r = null;
    if (!r)
      r = {
        ids: seq?.length ? [...seq] : [id],
        i: 0,
        aoFechar: null,
        corrigindo: false,
        salva: false,
        salvas: new Map(),
      };
    if (!r.ids.includes(id)) r.ids = [id];
    r.i = r.ids.indexOf(id);
    pintar(id);
  }

  async function ir(passo) {
    if (!r || r.corrigindo) return;
    for (let i = r.i + passo; i >= 0 && i < r.ids.length; i += passo) {
      if (!nota(r.ids[i])) continue; // sumiu da lista (apagada em outro aparelho)
      r.i = i;
      await verFoto(r.ids[i], true);
      return;
    }
  }

  function corrigir() {
    if (!r || r.corrigindo) return;
    const id = r.ids[r.i];
    if (!_notaPorId(id)) {
      toast('Nota não encontrada', 'err');
      return;
    }
    r.corrigindo = true;
    r.salva = false;
    $('foto-viewer-overlay').style.display = 'none';
    editarNota(id);
  }

  function pedir() {
    if (!r || r.corrigindo) return;
    const n = nota(r.ids[r.i]);
    if (!n || _ehContabilidade() || !_podeAvisarCorrecao(n)) return;
    pedirCorrecaoNota(n.id, 'cartao');
  }

  /* o salvarNota() avisa antes de fechar o formulário */
  function salvou(n) {
    if (!r?.corrigindo || !n?.id) return;
    r.salva = true;
    r.salvas.set(n.id, n);
  }

  function formFechou() {
    if (!r?.corrigindo) return;
    const estado = r;
    /* espera o formulário terminar de fechar antes de pintar a foto por cima */
    setTimeout(async () => {
      if (r !== estado) return;
      const salva = r.salva;
      r.corrigindo = false;
      r.salva = false;
      if (salva && r.i < r.ids.length - 1) return ir(1);
      if (salva) toast('Corrigida. Essa era a última nota.');
      await verFoto(r.ids[r.i], true);
    }, 0);
  }

  /* o visualizador foi fechado de vez */
  function fechou() {
    if (!r || r.corrigindo) return;
    const volta = r.aoFechar;
    r = null;
    limparTela();
    volta?.();
  }

  /* o visualizador passou a mostrar outra coisa (recibo, anexo compartilhado): sai do modo revisão sem chamar ninguém */
  function sair() {
    r = null;
    limparTela();
  }

  function limparTela() {
    $('foto-viewer-overlay')?.classList.remove('revisao');
    document.body.classList.remove('revisao-aberta');
    const aviso = $('rev-aviso');
    if (aviso) aviso.style.display = 'none';
  }

  function pintar(id) {
    const n = nota(id);
    if (!n || !r) return;
    const ov = $('foto-viewer-overlay');
    ov.classList.add('revisao');
    document.body.classList.add('revisao-aberta');
    _recalcularDuplicatas(null, [n]);
    const dono = _ehNotaDeOutroUsuario(n) ? _rotuloProprietario(n) : user?.nome || 'Você';
    const mes = String(n.data || '')
      .slice(0, 7)
      .split('-');
    const quando = mes.length === 2 ? ` · ${MESES[Number(mes[1]) - 1] || mes[1]} ${mes[0]}` : '';
    $('rev-topo').innerHTML =
      `<div class="rev-quem"><b>Revisando · ${esc(dono)}</b><span>Nota ${r.i + 1} de ${r.ids.length}${esc(quando)}</span></div>
      <button type="button" class="rev-ico" data-rev="baixar" aria-label="Baixar o anexo" title="Baixar" onclick="baixarFotoViewer()">⬇</button>
      <button type="button" class="rev-ico" data-rev="enviar" aria-label="Compartilhar o anexo" title="Compartilhar" onclick="compartilharFotoViewer()">↗</button>
      <button type="button" class="rev-ico" data-rev="fechar" aria-label="Fechar a revisão" onclick="fecharFotoViewer()">✕</button>`;
    const linha = (rotulo, valor) => `<div class="rev-linha"><span>${rotulo}</span><b>${esc(valor || '—')}</b></div>`;
    const categoria =
      [n.tipo, n.subtipo].filter(Boolean).join(' · ') +
      (n.pagamento === 'empresa' ? ' · pago pela empresa' : n.pagamento === 'cv' ? ' · cartão' : '');
    const viu = _motivosDaNota(n);
    const pode = !_ehContabilidade() && _podeAvisarCorrecao(n);
    const primeira = r.i <= 0,
      ultima = r.i >= r.ids.length - 1;
    $('rev-painel').innerHTML =
      `<div class="rev-topo-valor"><b>${Number(n.valor) > 0 ? brl(n.valor) : 'sem valor'}</b><span>${esc(fmtData(n.data))}</span></div>
      ${linha('Fornecedor', n.razao_social)}
      ${linha('CNPJ', n.cnpj ? BrasilAPI.formatar(n.cnpj) : '')}
      ${linha('Número', n.numero)}
      ${linha('Categoria', categoria)}
      ${viu.length ? `<div class="rev-viu">⚠️ <b>O app viu:</b> ${esc(viu.join(', '))}</div>` : ''}
      <div class="rev-botoes">
        <button type="button" data-rev="corrigir" onclick="Revisao.corrigir()">✏️ Corrigir<kbd>C</kbd></button>
        ${pode ? '<button type="button" data-rev="pedir" onclick="Revisao.pedir()">📣 Pedir correção<kbd>P</kbd></button>' : ''}
      </div>
      <div class="rev-botoes">
        <button type="button" class="rev-ant" data-rev="ant" aria-label="Nota anterior" ${primeira ? 'disabled' : ''} onclick="Revisao.ir(-1)">‹<kbd>←</kbd></button>
        <button type="button" class="rev-prox" data-rev="prox" ${ultima ? 'disabled' : ''} onclick="Revisao.ir(1)">Próxima nota ›<kbd>→</kbd></button>
      </div>
      <div class="rev-dica">Teclado: ← → trocam de nota · C corrige${pode ? ' · P pede correção' : ''} · Esc fecha</div>`;
  }

  /* devolve true quando a tecla é da revisão (o visualizador comum não deve tratar) */
  function tecla(e) {
    if (!r) return false;
    /* formulário ou janela por cima: o teclado é deles */
    if (r.corrigindo || e.defaultPrevented || $('modal-pedir') || e.ctrlKey || e.metaKey || e.altKey) return true;
    const k = String(e.key || '');
    if (k === 'Escape') fecharFotoViewer();
    else if (k === 'ArrowLeft') ir(-1);
    else if (k === 'ArrowRight') ir(1);
    else if (k.toLowerCase() === 'c') {
      e.preventDefault();
      corrigir();
    } else if (k.toLowerCase() === 'p') {
      e.preventDefault();
      pedir();
    }
    return true;
  }

  return {
    vale,
    ativa,
    corrigindo,
    sequencia,
    abrir,
    mostrar,
    ir,
    corrigir,
    pedir,
    salvou,
    formFechou,
    fechou,
    sair,
    limparTela,
    tecla,
  };
})();
