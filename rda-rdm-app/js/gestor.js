'use strict';
/* ─────────────────────────────────────────────────────────────
   Gestor.js — dashboard de equipe (gestor / admin)
───────────────────────────────────────────────────────────── */
window.Gestor = (() => {
  const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const MESES_LONGO = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ];
  const ROLES = ['colaborador', 'gestor', 'admin', 'contabilidade']; // contabilidade: só vê e baixa (21/09/2026)
  /* o que cada papel faz, em uma linha — é o que aparece no seletor da Equipe */
  const PAPEL_TXT = {
    colaborador: 'Colaborador — lança as próprias notas',
    gestor: 'Gestor — vê a equipe, edita papéis e cuida do servidor',
    admin: 'Administrador — tudo, inclusive promover administrador',
    contabilidade: 'Contador — só vê e baixa relatórios',
  };

  const brl = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
  const ini = (nome) =>
    (nome || '?')
      .split(' ')
      .slice(0, 2)
      .map((n) => n[0] || '')
      .join('')
      .toUpperCase();
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  /* para atributo (data-*, value, title): escapa também as aspas. Dado nunca vai dentro do JS do onclick — vai num data-* e o handler lê this.dataset */
  const _at = (s) => esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  /* Gráfico de evolução do ano (Equipe e ficha do colaborador). 14/10/2026, pedido do
     Paulo: tocar numa coluna mostra os valores do mês (RDM, RDA, Total), igual ao
     gráfico do Painel; "Abrir" leva a tela para aquele mês. Redesenha só a faixa. */
  const _tipoEvo = (n) => (n.tipo === 'RDM' || n.tipo === 'RDA' ? n.tipo : n.tipo || 'Outros');
  /* Estado entre redesenhos (a tela é refeita quando o mês muda): a coluna tocada continua aberta no mês novo, a rolagem
     volta para onde estava, e as prévias abertas dos colaboradores e a grade de ações da ficha não fecham sozinhas. */
  let _evoMantem = null; // mês cuja faixa de valores já volta aberta depois de redesenhar
  let _evoScroll = null; // rolagem da tela, devolvida depois do redesenho
  const _previasAbertas = new Set(); // colaboradores com a prévia dos gastos aberta (lista da Equipe)
  let _kpisAbertos = false; // cartões de resumo da ficha C.V. (20/10/2026: começam escondidos, botão abre)
  let _acoesAbertas = false; // grade de relatórios/ações da ficha aberta
  let _planAberto = null; // detalhe aberto na faixa C.V. (recebido ou saldo); sobrevive ao redesenho da mesma ficha
  let _planDono = null; // colaborador|ano desse detalhe: outra pessoa ou outro ano começam fechados
  let _planFiltros = {}; // filtro da lista de gastos, por quadro (cartao, reemb); some junto com o detalhe
  let _fichaSeq = 0; // número do último redesenho da ficha; fechar a ficha também o avança
  const _restaurarRolagem = (el) => {
    if (_evoScroll !== null) {
      const y = _evoScroll;
      _evoScroll = null;
      if (el) el.scrollTop = y;
    }
  };
  const _evoDica = '<div class="db-hint">Toque numa coluna para ver esse mês</div>';
  const _evoDrillHtml = (d, i) => {
    const tipos = [...new Set(['RDM', 'RDA', ...Object.keys(d.por)])];
    return `<div class="db-drill">
      <span><b>${MESES[i]}</b></span>
      ${tipos.map((t) => `<span>${esc(t)} <b>${brl(d.por[t] || 0)}</b></span>`).join('')}
      <span>Total <b>${brl(d.total)}</b></span>
      <span class="sp"><button class="btn btn-sm btn-outline" onclick="Gestor.tocarBarra(this.closest('.evo-card').querySelectorAll('.evo-col')[${i}],${i})">Fechar</button></span>
    </div>`;
  };
  function _evoCard(titulo, direita, mes, lista) {
    const dados = [];
    for (let m = 1; m <= 12; m++) {
      const doMes = lista.filter((n) => n.mes === m);
      const por = {};
      doMes.forEach((n) => {
        const t = _tipoEvo(n);
        por[t] = (por[t] || 0) + Number(n.valor || 0);
      });
      dados.push({ por, total: Object.values(por).reduce((a, b) => a + b, 0) });
    }
    const max = Math.max(1, ...dados.map((d) => d.total));
    const sel = _evoMantem === mes ? mes - 1 : -1; // veio de um toque numa coluna: a faixa deste mês já abre
    if (sel >= 0) _evoMantem = null;
    return `<div class="dash-card evo-card" data-mes="${mes}" data-evo="${encodeURIComponent(JSON.stringify(dados))}">
      <div class="dash-card-title">${titulo}${direita ? ` <span style="float:right">${direita}</span>` : ''}</div>
      <div class="evo">
        ${dados
          .map(
            (
              d,
              i
            ) => `<div class="evo-col evo-tap ${i + 1 === mes ? 'cur' : ''} ${i === sel ? 'sel' : ''}" title="${MESES[i]}: ${brl(d.total)}" onclick="Gestor.tocarBarra(this,${i})">
          <div class="evo-bar" style="height:${Math.max(2, Math.round((d.total / max) * 100))}%"></div>
        </div>`
          )
          .join('')}
      </div>
      <div class="evo-labels">${MESES.map((m, i) => `<span class="${i + 1 === mes ? 'cur' : ''}">${m.slice(0, 1)}</span>`).join('')}</div>
      <div class="evo-drill" style="margin-top:8px">${sel >= 0 ? _evoDrillHtml(dados[sel], sel) : _evoDica}</div>
    </div>`;
  }

  /* Notas do Faturamento (pagamento='empresa') do mês, em lista única — sem nome de colaborador (15/10/2026).
     O painel só traz colunas resumidas, então a lista vem do servidor ao tocar em "Ver notas". */
  async function verNotasFaturamento(btn, ano, mes) {
    const box = btn.closest('.dash-card').querySelector('.fat-notas');
    if (box.style.display !== 'none') {
      box.style.display = 'none';
      btn.textContent = '👁 Ver notas';
      return;
    }
    box.style.display = 'block';
    btn.textContent = '🙈 Esconder notas';
    box.innerHTML = '<div style="color:var(--text2);font-size:13px;padding:8px 0">Carregando…</div>';
    try {
      const todas = await _ctx.sb.notas.list({
        ano,
        mes,
        deleted: '0',
        fields: 'data,tipo,subtipo,valor,razao_social,cnpj,foto_path,pagamento,nota_extra',
      });
      const lista = (todas || [])
        .filter((n) => n.pagamento === 'empresa')
        .sort((a, b) => String(b.data).localeCompare(String(a.data)));
      box.innerHTML = lista.length
        ? lista
            .map(
              (n) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:13.5px;padding:7px 0;border-top:1px solid var(--border)">
          <div style="min-width:0">
            <div style="font-weight:700;overflow:hidden;text-overflow:ellipsis">${esc(n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa'))}</div>
            <div style="color:var(--text2);font-size:12.5px">${fmtDataBR(n.data)} · ${esc(n.tipo)}${n.subtipo ? ' · ' + esc(n.subtipo) : ''}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;white-space:nowrap">
            <b>${brl(n.valor)}</b>
            ${n.foto_path ? `<button class="btn-icon-sm" data-nota="${_at(n.id)}" onclick="verFoto(this.dataset.nota)" title="Ver o anexo">📎</button>` : ''}
          </div>
        </div>`
            )
            .join('')
        : '<div style="color:var(--text2);font-size:13px;padding:8px 0">Nenhuma nota neste mês.</div>';
    } catch (e) {
      box.innerHTML =
        '<div style="color:var(--danger,#c0392b);font-size:13px;padding:8px 0">Não foi possível carregar as notas. Tente de novo.</div>';
    }
  }

  function tocarBarra(el, i) {
    const card = el.closest('.evo-card');
    if (!card) return;
    const dados = JSON.parse(decodeURIComponent(card.dataset.evo || '%5B%5D'));
    const mesAberto = Number(card.dataset.mes);
    const doAno = !_detalheId && _eqF.modo === 'anual'; // na Equipe em modo Ano, a coluna leva àquele mês
    if (doAno) _eqF.modo = 'mensal';
    if (doAno && i + 1 === mesAberto) {
      _pintarEquipe();
      return;
    }
    /* Outro mês: a tela INTEIRA vai para ele — cartão de Faturamento da equipe, cartões e notas dos colaboradores
       (pedido do Paulo, 14/10/2026). Não há mais botão "Abrir": o próprio toque abre. */
    if (i + 1 !== mesAberto && dados[i]) {
      _evoMantem = i + 1;
      const rol = document.getElementById('app-content');
      _evoScroll = rol ? rol.scrollTop : null;
      mudarMesEquipe(i + 1 - mesAberto);
      return;
    }
    const area = card.querySelector('.evo-drill');
    const jaSel = el.classList.contains('sel');
    card.querySelectorAll('.evo-col.sel').forEach((c) => c.classList.remove('sel'));
    if (jaSel || !dados[i]) {
      area.innerHTML = _evoDica;
      return;
    }
    el.classList.add('sel');
    area.innerHTML = _evoDrillHtml(dados[i], i);
  }

  /* ⋯ no cartão do colaborador: abre e recolhe a prévia dos gastos (pedido do Paulo, 14/10/2026 — muita informação de
     várias pessoas ao mesmo tempo numa página só). Quem foi aberto continua aberto quando o mês muda. */
  function alternarPrevia(btn, id) {
    const prev = btn.closest('.colab-card')?.querySelector('.colab-previa');
    if (!prev) return;
    const abrir = prev.style.display === 'none';
    prev.style.display = abrir ? 'block' : 'none';
    btn.classList.toggle('on', abrir);
    btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    if (abrir) _previasAbertas.add(id);
    else _previasAbertas.delete(id);
  }
  /* ⋯ na ficha: recolhe a grade de relatórios e ações (mesmo pedido) */
  function alternarKpis(btn) {
    const g = document.querySelector('.cdet-kpis');
    if (!g) return;
    const abrir = g.style.display === 'none';
    g.style.display = abrir ? '' : 'none';
    const det = document.querySelector('.cdet-kpis-det'); // painéis dos cartões (07/11/2026) somem junto
    if (det) det.style.display = abrir ? '' : 'none';
    btn.classList.toggle('on', abrir);
    btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    btn.querySelector('.txt').textContent = abrir ? 'Esconder resumo do mês' : 'Abrir resumo do mês';
    _kpisAbertos = abrir;
  }
  /* Faixa C.V. da ficha (03/11/2026): Total recebido e Saldo RDM/RDA são botões que abrem o que formou aquele número. */
  function _aplicarPlanAberto() {
    document.querySelectorAll('.cdet-plan-det').forEach((p) => {
      p.hidden = p.dataset.painel !== _planAberto;
    });
    document.querySelectorAll('[data-painel].cdet-plan-toque').forEach((b) => {
      const on = b.dataset.painel === _planAberto;
      b.classList.toggle('on', on);
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
  }
  function alternarPlanilha(painel) {
    _planAberto = _planAberto === painel ? null : painel;
    _aplicarPlanAberto();
  }
  /* Filtro da lista de gastos da faixa C.V. (04/11/2026, pedido do Cleiton sobre o print): tipo e período. Só esconde
     linhas e mostra a soma do que sobrou; os totais da faixa continuam sendo os do ano. */
  const _filtroGastos = (k) => _planFiltros[k] || (_planFiltros[k] = { tp: '', de: '', ate: '' });
  function _aplicarFiltroGastos() {
    document.querySelectorAll('.cdet-plan-det[data-gastos]').forEach((p) => {
      const f = _filtroGastos(p.dataset.gastos);
      const linhas = [...p.querySelectorAll('.cdet-plan-nota')];
      let n = 0,
        total = 0;
      linhas.forEach((l) => {
        const dia = l.dataset.dia;
        const ok = (!f.tp || l.dataset.tp === f.tp) && (!f.de || dia >= f.de) && (!f.ate || dia <= f.ate);
        l.hidden = !ok;
        if (ok) {
          n++;
          total += Number(l.dataset.valor) || 0;
        }
      });
      p.querySelectorAll('[data-gf-tp]').forEach((c) => {
        const on = c.dataset.gfTp === f.tp;
        c.classList.toggle('btn-primary', on);
        c.classList.toggle('btn-outline', !on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      const de = p.querySelector('[data-gf-de]'),
        ate = p.querySelector('[data-gf-ate]');
      if (de && ate) {
        de.value = f.de;
        ate.value = f.ate;
        de.max = f.ate || ate.dataset.fim;
        ate.min = f.de || de.dataset.ini;
      }
      const res = p.querySelector('.cdet-plan-filtro-res');
      if (res) {
        res.hidden = !(f.tp || f.de || f.ate);
        res.querySelector('.txt').textContent = `${n} de ${linhas.length} · ${brl(Math.round(total * 100) / 100)}`;
      }
      const vazio = p.querySelector('[data-gf-vazio]');
      if (vazio) vazio.hidden = n > 0;
    });
  }
  function filtrarGastos(k, campo, valor) {
    _filtroGastos(k)[campo] = valor || '';
    _aplicarFiltroGastos();
  }
  function limparFiltroGastos(k) {
    delete _planFiltros[k];
    _aplicarFiltroGastos();
  }
  function alternarAcoes(btn) {
    const g = document.querySelector('.cdet-acoes');
    if (!g) return;
    const abrir = g.style.display === 'none';
    g.style.display = abrir ? 'grid' : 'none';
    btn.classList.toggle('on', abrir);
    btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    _acoesAbertas = abrir;
  }

  const fmtData = (d) => {
    const s = String(d || '').slice(0, 10);
    const [a, m, dd] = s.split('-');
    return dd ? `${dd}/${m}/${a}` : s;
  };

  /* ── Saldo ACUMULADO (01/10/2026: "sempre somar os saldos acumulativos dos meses anteriores")
     Uma regra só para toda a Equipe, igual à do app do colaborador
     (_saldoAcumuladoAte) e à da ficha: saldo = repasses recebidos − gastos de
     TODOS os meses até o mês em foco, por tipo (RDM e RDA separados).
       gasto    → sem Faturamento (pagamento='empresa'): quem pagou foi a empresa;
       recebido → sem pedido pendente e sem recarga do cartão (CV): recarga vai
                  para o cartão, não é dinheiro que a pessoa recebeu (28/09/2026).
     O histórico vem do SERVIDOR (todos os anos) — o IndexedDB do aparelho só
     tem o ano atual das notas e daria crédito fantasma. */
  const _chaveAM = (o) => Number(o.ano) * 12 + Number(o.mes);
  const _contaRecebido = (r) => !r.deleted && (!r.kind || r.kind === 'received') && r.destino !== 'recarga';
  const _contaGasto = (n) => !n.deleted && n.pagamento !== 'empresa';
  /* centavos: somas de float deixavam -0,00000000000004 no saldo de quem está quitado e pintavam o cartão de vermelho */
  const _r2 = (v) => {
    const x = Math.round((Number(v) + Number.EPSILON) * 100) / 100;
    return x === 0 ? 0 : x;
  };

  /* notas e repasses de TODOS os anos (opcionalmente de um só colaborador);
     null se não deu (offline ou erro) — quem chama avisa que o saldo é só do mês. */
  async function _historico(sb, extra = {}) {
    try {
      const [notas, repasses] = await Promise.all([
        sb.notas.list({ ...extra, deleted: '0', fields: 'user_id,tipo,subtipo,valor,data,mes,ano,deleted,pagamento' }),
        sb.repasses.list({ ...extra, deleted: '0' }),
      ]);
      return Array.isArray(notas) && Array.isArray(repasses) ? { notas, repasses } : null;
    } catch (_) {
      return null;
    }
  }

  /* saldo ANTERIOR ao mês (mes/ano) de cada colaborador: Map user_id → { RDM, RDA } */
  function saldoAnteriorPorUsuario(notas, repasses, mes, ano) {
    const k = ano * 12 + mes;
    const mapa = new Map();
    const slot = (id) => {
      let s = mapa.get(id);
      if (!s) {
        s = { RDM: 0, RDA: 0 };
        mapa.set(id, s);
      }
      return s;
    };
    for (const r of repasses) {
      if (r.user_id && (r.tipo === 'RDM' || r.tipo === 'RDA') && _contaRecebido(r) && _chaveAM(r) < k)
        slot(r.user_id)[r.tipo] += Number(r.valor || 0);
    }
    for (const n of notas) {
      if (n.user_id && (n.tipo === 'RDM' || n.tipo === 'RDA') && _contaGasto(n) && _chaveAM(n) < k)
        slot(n.user_id)[n.tipo] -= Number(n.valor || 0);
    }
    for (const v of mapa.values()) {
      v.RDM = _r2(v.RDM);
      v.RDA = _r2(v.RDA);
    }
    return mapa;
  }

  /* Saldo do ano anterior (04/11/2026, pedido do dono: "valores acumulativo de um ano, acumula para o ano
     posterior, com especificação de saldo de ano anterior"): tudo o que veio de TODOS os anos antes de `ano`,
     de UM colaborador, na conta única de sempre.
       RDM/RDA → recebido − gasto, por tipo (regime RDM/RDA);
       cartao  → recargas − notas fora de carteira/empresa, um valor só (sem separar RDM/RDA);
       reemb   → reembolsos − notas de carteira (regime C.V.), com reembRDM e reembRDA. */
  function saldoAnoAnterior(notas, repasses, ano) {
    const s = { RDM: 0, RDA: 0, cartao: 0, reemb: 0, reembRDM: 0, reembRDA: 0 };
    const antes = (o) => Number(o.ano) < Number(ano);
    for (const r of repasses || []) {
      if (!antes(r) || r.deleted || (r.kind && r.kind !== 'received')) continue;
      const v = Number(r.valor || 0);
      if (r.destino === 'recarga') {
        s.cartao += v;
        continue;
      }
      s.reemb += v;
      if (r.tipo === 'RDM' || r.tipo === 'RDA') {
        s[r.tipo] += v;
        s['reemb' + r.tipo] += v;
      }
    }
    for (const n of notas || []) {
      if (!antes(n) || !_contaGasto(n)) continue;
      const v = Number(n.valor || 0);
      if (n.tipo === 'RDM' || n.tipo === 'RDA') s[n.tipo] -= v;
      if (n.pagamento !== 'carteira') {
        s.cartao -= v;
        continue;
      }
      s.reemb -= v;
      if (n.tipo === 'RDM' || n.tipo === 'RDA') s['reemb' + n.tipo] -= v;
    }
    for (const k of Object.keys(s)) s[k] = _r2(s[k]);
    return s;
  }

  /* Quadros de saldo do C.V. no ANO (04/11/2026, decisão do dono: todo quadro igual à planilha, cartão e reembolso
     separados; substitui a conta de 01/10, recebido − gasto sem a recarga, que mostrava dívida que não existe).
     É a conta da faixa da ficha e de SaldoAnterior no servidor. Cada conta = { ant, gasto, rec, saldo }, negativo = a
     empresa deve: cartao (recargas × notas fora de carteira/empresa), RDM e RDA (repasse do tipo × carteira do tipo) e
     reemb (RDM + RDA). temRecarga: sem nenhuma recarga até `ano` ele nunca teve cartão (cartoes:verificar faz igual). */
  function saldoCvDoAno(notas, repasses, ano) {
    const a = saldoAnoAnterior(notas, repasses, ano);
    const conta = (ant) => ({ ant, gasto: 0, rec: 0, saldo: 0 });
    const c = {
      cartao: conta(a.cartao),
      reemb: conta(a.reemb),
      RDM: conta(a.reembRDM),
      RDA: conta(a.reembRDA),
      temRecarga: false,
    };
    const noAno = (o) => Number(o.ano) === Number(ano);
    for (const r of repasses || []) {
      if (r.deleted || (r.kind && r.kind !== 'received')) continue;
      const v = Number(r.valor || 0);
      if (r.destino === 'recarga') {
        if (v > 0 && Number(r.ano) <= Number(ano)) c.temRecarga = true;
        if (noAno(r)) c.cartao.rec += v;
      } else if (noAno(r)) {
        c.reemb.rec += v;
        if (r.tipo === 'RDM' || r.tipo === 'RDA') c[r.tipo].rec += v;
      }
    }
    for (const n of notas || []) {
      if (!noAno(n) || !_contaGasto(n)) continue;
      const v = Number(n.valor || 0);
      if (n.pagamento !== 'carteira') {
        c.cartao.gasto += v;
        continue;
      }
      c.reemb.gasto += v;
      if (n.tipo === 'RDM' || n.tipo === 'RDA') c[n.tipo].gasto += v;
    }
    for (const k of ['cartao', 'reemb', 'RDM', 'RDA']) {
      const x = c[k];
      x.gasto = _r2(x.gasto);
      x.rec = _r2(x.rec);
      x.saldo = _r2(x.ant + x.rec - x.gasto);
    }
    return c;
  }

  /* A mesma conta cortada no fim de `mes` (04/11/2026): o que veio depois não entra; é o número do PDF da equipe. */
  function saldoCvAteMes(notas, repasses, mes, ano) {
    const ate = (o) => Number(o.ano) < Number(ano) || (Number(o.ano) === Number(ano) && Number(o.mes) <= Number(mes));
    return saldoCvDoAno((notas || []).filter(ate), (repasses || []).filter(ate), ano);
  }

  /* Quem deve, em palavras (04/11/2026): o cartão e a ficha usam negativo = a empresa deve; o "a receber" do C.V. usa
     positivo = a empresa deve (devePositivo). O número fica como a conta do quadro pede; a frase tira a dúvida do sinal. */
  /* Em tela estreita o navegador quebrava a linha logo depois do menos e o valor parecia positivo (visto a 320 px, 04/11/2026). */
  const brlInteiro = (v) => brl(v).replace('-', '-⁠');
  function sentidoSaldo(v, devePositivo = false) {
    const x = _r2(Number(v) || 0);
    if (!x) return '';
    return (devePositivo ? x > 0 : x < 0) ? 'a empresa deve' : 'a favor da empresa';
  }

  /* Prévia do colaborador C.V. na lista da Equipe: os dois quadros da ficha, sem somar um no outro. */
  function _balCvHTML(c, ano, acumOk) {
    /* 04/11/2026: a 360 e 390 px o valor partia nos dígitos; inteiro e com a letra menor ele cabe. 118 px = o menor miolo do quadro
       (base de 140 menos as margens); .58 em = largura média do caractere com folga, a mesma de _valorInteiroHTML no app.js. */
    const inteiro = (v) => {
      const t = brlInteiro(v);
      return `<span style="white-space:nowrap;font-size:min(1em,calc(118px / ${(t.replace('⁠', '').length * 0.58).toFixed(2)}))">${t}</span>`;
    };
    const box = (rot, x, recRot, extra = '') => {
      const s = sentidoSaldo(x.ant);
      return `<div class="bal-box ${x.saldo < -0.004 ? 'neg' : 'pos'}" style="flex:1 1 140px;min-width:0;overflow-wrap:anywhere">
                <span class="bal-type">${rot} · ${acumOk ? ano : 'só o ano'}</span>
                <span class="bal-val">${inteiro(x.saldo)}</span>
                ${extra}
                <span class="bal-detail">${acumOk ? `Saldo do ano anterior ${inteiro(x.ant)}${s ? ` (${s})` : ''}` : 'Saldo do ano anterior: indisponível'}</span>
                <span class="bal-detail">Gasto ${inteiro(x.gasto)}</span>
                <span class="bal-detail">${recRot} ${inteiro(x.rec)}</span>
              </div>`;
    };
    /* flex-wrap: a 320 px os dois lado a lado cortavam o segundo (visto no teste, 04/11/2026); aqui um fica embaixo do outro */
    return `<div class="colab-bal" style="flex-wrap:wrap">
              ${box('💳 Cartão', c.cartao, 'Recargas')}
              ${box('💵 Reembolso', c.reemb, 'Recebido', `<span class="bal-detail">RDM <b>${inteiro(c.RDM.saldo)}</b></span><span class="bal-detail">RDA <b>${inteiro(c.RDA.saldo)}</b></span>`)}
            </div>`;
  }

  /* O que um colaborador trazia ao abrir o ANO (saldo até dezembro do ano anterior);
     null se o histórico não carregou. Usado pelo Excel anual. `fora`: ids que o relatório deixa de fora (06/11/2026), para
     o saldo final de um ano continuar igual ao anterior do seguinte, como em SaldoAnterior::doRelatorio. */
  async function aberturaAnual(sb, userId, ano, fora = null) {
    const h = await _historico(sb, { user_id: userId });
    if (!h) return null;
    const ns = fora ? h.notas.filter((n) => !fora.has(n.id)) : h.notas;
    return saldoAnteriorPorUsuario(ns, h.repasses, 1, ano).get(userId) || { RDM: 0, RDA: 0 };
  }

  /* Detalhe de um colaborador: id aberto e o contexto do último render, para
     abrir/fechar sem o app.js precisar saber de nada além de re-renderizar. */
  let _detalheId = null;
  let _ctx = null;
  let _cvEquipe = null; // { collabs, mes, ano, comLancAno, comLancMes } do último dashboard, para o seletor de colaboradores
  let _anoFicha = null; // ano da ficha aberta (as setas da ficha mudam o ano sem passar por renderDashboard)
  /* Pessoa anterior / próxima (30/11/2026, fase 2): a ordem é a que a aba Pessoas mostrava (filtros e busca juntos) ao abrir
     a primeira ficha, e fica parada enquanto se anda por ela, mesmo trocando de mês. Ficha aberta direto: de A a Z. */
  let _ordemFicha = null;
  const _passaBusca = (c) =>
    _buscaTxt
      .split(/\s+/)
      .filter(Boolean)
      .every((t) => ((c.nome || '') + ' ' + (c.email || '')).toLowerCase().includes(t));
  function _guardarOrdem() {
    _ordemFicha = _eq
      ? _eqPessoasOrdenadas()
          .pessoas.map((x) => x.m)
          .filter(_passaBusca)
          .map((m) => ({ id: m.id, nome: m.nome || m.email }))
      : null;
  }
  function _ordemDe(id) {
    if (_ordemFicha) return _ordemFicha.some((p) => p.id === id) ? _ordemFicha : [];
    const todos = Object.values(typeof equipePorId !== 'undefined' ? equipePorId : {});
    return todos
      .filter((c) => c && c.ativo !== false)
      .map((c) => ({ id: c.id, nome: c.nome || c.email }))
      .sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
  }
  function _vizinhasHTML(id) {
    const lista = _ordemDe(id),
      i = lista.findIndex((p) => p.id === id);
    if (i < 0 || lista.length < 2) return '';
    const botao = (d, rotulo) => {
      const p = lista[i + d];
      return `<button type="button" data-viz="${d}" ${p ? `data-uid="${_at(p.id)}" onclick="Gestor.abrir(this.dataset.uid)"` : 'disabled'}>
        <b>${rotulo}</b><span>${p ? esc(String(p.nome).split(/\s+/).slice(0, 2).join(' ')) : '—'}</span></button>`;
    };
    return `<div class="cdet-pessoas">${botao(-1, '‹ Anterior')}<small>${i + 1} de ${lista.length}</small>${botao(1, 'Próxima ›')}</div>`;
  }
  function abrir(id) {
    if (!_detalheId) _guardarOrdem();
    if (id !== _detalheId) {
      _evoScroll = null;
      _rolarParaNotas = false;
    }
    _detalheId = id;
    _ctx?.onRebuild?.();
  } // outra pessoa não herda a rolagem da ficha anterior
  /* Busca (20/09/2026): filtra os cartões na hora, sem ir ao servidor;
     abre a seção de desativados se algum deles bater. */
  let _buscaTxt = '';
  function filtrar(txt) {
    _buscaTxt = String(txt || '')
      .trim()
      .toLowerCase();
    const termos = _buscaTxt.split(/\s+/).filter(Boolean);
    let vistos = 0;
    document.querySelectorAll('.colab-card[data-busca]').forEach((c) => {
      const ok = termos.every((t) => c.dataset.busca.includes(t));
      c.style.display = ok ? '' : 'none';
      if (ok) vistos++;
    });
    const det = document.querySelector('details.dash-card');
    if (det && termos.length) det.open = true;
    const vazio = document.getElementById('busca-vazio');
    if (vazio) vazio.style.display = termos.length && !vistos ? '' : 'none';
  }
  /* Entrada direta (20/10/2026): marca o colaborador ANTES de a tela da Equipe desenhar, então ela já nasce na ficha dele —
     sem passar pela lista (o abrir() com atraso brigava com o carregamento da lista e podia cair nela). */
  /* Fila de decisões (27/11/2026): a ficha abre no mês das notas, com "☐ Falta conferir" ligado e rolada até a lista */
  function abrirParaConferir(id, ano, mes) {
    _evoScroll = null;
    _detalheId = id;
    _ordemFicha = null;
    _filtroNotas = { chave: `${id}|${ano}|${mes}`, falta: true };
    _rolarParaNotas = true;
  }
  function abrirDireto(id) {
    if (id !== _detalheId) {
      _evoScroll = null;
      _rolarParaNotas = false;
    }
    _detalheId = id;
    _ordemFicha = null;
  }
  function fechar() {
    _detalheId = null;
    _fichaSeq++;
    _desarmarFicha();
    _ctx?.onRebuild?.();
  } // a rolagem guardada era da ficha: a lista começa do topo

  /* Setas da lista de repasses na ficha: delta -1/+1 muda o mês, 0 volta ao
     mês atual. Reaproveita o seletor da Equipe (filMes/filAno), então o resto
     da ficha acompanha. */
  let _rolarParaRepasses = false;
  let _rolarParaNotas = false; // veio de um lançamento da faixa C.V.: depois de trocar de mês, a tela para na lista de notas
  /* Filtro das notas da ficha (16/10/2026, pedido do Cleiton): tocar em Cartão corporativo ou Carteira lista SÓ as notas
     daquele pagamento. Vale para a ficha/mês abertos (chave) e sobrevive ao redesenho depois de corrigir/excluir nota. */
  let _filtroNotas = null; // { chave, tipo: 'cartao' | 'carteira', tp: 'RDM' | 'RDA' | null }
  let _chaveFichaAtual = null;
  /* Idem para a lista de repasses (16/10/2026): Repasse recebido lista os repasses, Recarga do cartão lista as recargas. */
  let _filtroReps = null; // { chave (= id da pessoa), dest, tp, sit }
  /* 17/11/2026 (Lote 1): o filtro dos repasses é da PESSOA, não do mês — o gestor marca RDA + Pedidos pagos e vai passando os
     meses sem perder a escolha. Só a primeira abertura da ficha da pessoa começa no padrão RDM + Recebidos. */
  const _chaveRep = () => String(_chaveFichaAtual || '').split('|')[0];
  function mesRepasses(delta) {
    _rolarParaRepasses = true;
    if (delta === 0) irParaMesAtualEquipe();
    else mudarMesEquipe(delta);
  }
  /* Toque no cartão "Recebido" da ficha (16/10/2026, Paulo/Cleiton): desce até a lista de repasses do mês aberto. Antes o
     cartão parecia botão e não fazia nada. */
  /* Cartões de gasto da ficha (Cartão, Carteira, Gasto no mês) descem até a lista de notas do mês. */
  const _ROT_FILTRO_REP = { repasse: 'Repasses', recarga: 'Recargas do cartão' };
  /* 17/11/2026 (áudio do Paulo): "o que for pedido fica no pedido, o que foi recebido fica no recebido". Desde o build 621
     pagar o pedido já lança o repasse recebido, então o pedido pago e o recebido são o MESMO dinheiro — o antigo
     "Finalizados" juntava os dois e a soma da faixa saía dobrada. Agora são três situações separadas. */
  const _ROT_SIT_REP = { rec: 'Recebidos', pago: 'Pedidos pagos', pend: 'Pedidos pendentes' };
  /* Estado do filtro (28/10/2026): dest = 'repasse' | 'recarga' (cartões do C.V.), tp = 'RDM' | 'RDA' (sem as recargas,
     que têm o chip próprio, como no resumo "Recebido em"), sit = 'rec' (recebido) | 'pago' (pedido já pago) | 'pend'
     (pedido pendente). Os três se combinam. Filtro vazio continua guardado ({ chave }) para a ficha redesenhada não
     voltar ao padrão RDM + Recebidos depois que a pessoa limpou. */
  function _aplicarFiltroReps() {
    const f = _filtroReps && _filtroReps.chave === _chaveRep() ? _filtroReps : {};
    const itens = [...document.querySelectorAll('#cdet-replista .cdet-rep')];
    const passa = (it) =>
      (!f.dest || it.dataset.dest === f.dest) &&
      (!f.tp || (it.dataset.tp === f.tp && it.dataset.dest !== 'recarga')) &&
      (!f.sit || it.dataset.sit === f.sit);
    itens.forEach((it) => {
      it.style.display = passa(it) ? '' : 'none';
    });
    const ativo = !!(f.dest || f.tp || f.sit);
    document
      .querySelectorAll('.cdet-kpi[data-filtro-rep]')
      .forEach((k) => k.classList.toggle('ativo', k.dataset.filtroRep === f.dest));
    document.querySelectorAll('#cdet-filtros-rep [data-fr]').forEach((c) => {
      const [g, v] = c.dataset.fr.split(':');
      const on =
        g === 'tp'
          ? v === 'todos'
            ? !f.tp && !f.dest
            : v === 'recarga'
              ? f.dest === 'recarga'
              : f.tp === v
          : v === 'todos'
            ? !f.sit
            : f.sit === v;
      c.classList.toggle('btn-primary', on);
      c.classList.toggle('btn-outline', !on);
    });
    const info = document.getElementById('cdet-filtro-reps');
    const visiveis = itens.filter((it) => it.style.display !== 'none');
    if (info) {
      /* a faixa aparece sempre (é a conta da conferência); "Limpar filtros" só quando há filtro */
      info.style.display = itens.length ? 'flex' : 'none';
      const btLimpar = info.querySelector('button');
      if (btLimpar) btLimpar.style.display = ativo ? '' : 'none';
      const partes = [f.dest ? _ROT_FILTRO_REP[f.dest] : '', f.tp || '', f.sit ? _ROT_SIT_REP[f.sit] : ''].filter(
        Boolean
      );
      const soma = (arr) => arr.reduce((t, it) => t + (Number(it.dataset.val) || 0), 0);
      const txt = info.querySelector('.txt');
      if (!visiveis.length) {
        txt.textContent = `Nenhum repasse com esse filtro neste mês (${partes.join(' · ')}).`;
      } else if (f.sit) {
        txt.textContent = `Só ${partes.join(' · ')}: ${visiveis.length} de ${itens.length} · ${brl(soma(visiveis))}${_confTxt(visiveis, false)}`;
      } else {
        /* Situação = Todos: a soma conta só o recebido. O pedido pago já virou recebido (seria dobrar) e o pendente
           ainda não saiu do caixa. */
        const rec = visiveis.filter((it) => it.dataset.sit === 'rec');
        const nPago = visiveis.filter((it) => it.dataset.sit === 'pago').length;
        const nPend = visiveis.filter((it) => it.dataset.sit === 'pend').length;
        const fora = [
          nPago
            ? `${nPago} pedido${nPago > 1 ? 's' : ''} pago${nPago > 1 ? 's' : ''} (já ${nPago > 1 ? 'estão' : 'está'} no recebido)`
            : '',
          nPend ? `${nPend} pendente${nPend > 1 ? 's' : ''}` : '',
        ].filter(Boolean);
        txt.innerHTML =
          `${esc(partes.length ? partes.join(' · ') + ' · ' : '')}${visiveis.length} ite${visiveis.length === 1 ? 'm' : 'ns'} · recebido <b>${brl(soma(rec))}</b>${_confTxt(visiveis, false)}` +
          (fora.length
            ? `<span style="display:block;font-size:12px;opacity:.85">Fora da soma: ${esc(fora.join(' e '))}</span>`
            : '');
      }
    }
    const n = document.getElementById('cdet-seltodos-n');
    if (n) n.textContent = visiveis.length;
    const ocultos = new Set(
      itens
        .filter((it) => it.style.display === 'none')
        .map((it) => it.querySelector('.rep-chk')?.value)
        .filter(Boolean)
    );
    [..._selRep].forEach((id) => {
      if (ocultos.has(id)) _selRep.delete(id);
    }); // escondido não fica selecionado: nunca se exclui o que não se vê
    _selAtualizar();
  }
  /* cartões Repasse recebido / Recarga do C.V.: tipo = 'repasse' | 'recarga'; tocar de novo (ou "Limpar filtros") volta à lista inteira */
  function filtrarRepasses(tipo) {
    const atual = _filtroReps && _filtroReps.chave === _chaveRep() ? _filtroReps : {};
    if (!tipo || atual.dest === tipo) _filtroReps = { chave: _chaveRep() };
    else _filtroReps = { ...atual, chave: _chaveRep(), dest: tipo, tp: null };
    _aplicarFiltroReps();
    if (_filtroReps.dest) irParaRepasses();
  }
  /* chips da lista: grupo 'tp' (RDM | RDA | recarga) ou 'sit' (rec | pago | pend); valor repetido ou 'todos' limpa o grupo */
  function filtrarReps(grupo, valor) {
    const f = { ...(_filtroReps && _filtroReps.chave === _chaveRep() ? _filtroReps : {}), chave: _chaveRep() };
    if (grupo === 'sit') f.sit = valor === 'todos' || f.sit === valor ? null : valor;
    else if (valor === 'todos' || (valor === 'recarga' ? f.dest === 'recarga' : f.tp === valor)) {
      f.tp = null;
      f.dest = null;
    } else if (valor === 'recarga') {
      f.dest = 'recarga';
      f.tp = null;
    } else {
      f.tp = valor;
      f.dest = null;
    }
    _filtroReps = f;
    _aplicarFiltroReps();
  }
  /* "✓ Conferido" (18/11/2026, Lote 3 da revisão do gestor): marca de nota e repasse conferidos, guardada no servidor
     (tabela conferencias — não mexe no registro). _conf: 'nota:id' | 'repasse:id' → linha do servidor; _confReg: a mesma
     chave → updated_at do registro, para "mudou depois de conferida" (o registro foi corrigido depois da marca). */
  let _conf = new Map(),
    _confReg = new Map(),
    _confOk = false;
  const _confChave = (tipo, id) => `${tipo}:${id}`;
  function _confEstado(tipo, id) {
    const c = _conf.get(_confChave(tipo, id));
    if (!c || !c.conferido) return 'nao';
    const mudou = Date.parse(_confReg.get(_confChave(tipo, id)) || '') - Date.parse(c.conferido_em || '');
    return mudou > 5000 ? 'mudou' : 'sim';
  }
  const _confQuando = (iso) => {
    try {
      return new Date(iso).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (_) {
      return '';
    }
  };
  function _confHTML(tipo, id) {
    const est = _confEstado(tipo, id),
      c = _conf.get(_confChave(tipo, id));
    const fem = tipo === 'nota';
    const rot = est === 'sim' ? `✓ Conferid${fem ? 'a' : 'o'}` : est === 'mudou' ? '☐ Conferir de novo' : '☐ Conferir';
    const quem =
      est === 'sim'
        ? `por ${esc(c.conferido_por_nome || 'gestor')} · ${_confQuando(c.conferido_em)}`
        : est === 'mudou'
          ? `⚠️ mudou depois de conferid${fem ? 'a' : 'o'} (${esc(c.conferido_por_nome || 'gestor')} · ${_confQuando(c.conferido_em)})`
          : '';
    return `<span class="conf-quem">${quem}</span><button type="button" class="conf-bt ${est === 'sim' ? 'ok' : ''}" aria-pressed="${est === 'sim'}" data-tipo="${tipo}" data-id="${_at(id)}" onclick="event.stopPropagation();Gestor.conferir(this.dataset.tipo,this.dataset.id,this)">${rot}</button>`;
  }
  /* põe (ou atualiza) a linha do conferido em cada nota e repasse da ficha e o atributo que as faixas contam */
  function _pintarConferidos() {
    if (!_confOk) return;
    document
      .querySelectorAll('#notas-list .nota-card[data-nid], #cdet-replista .cdet-rep[data-rid]')
      .forEach((card) => {
        const tipo = card.dataset.nid ? 'nota' : 'repasse',
          id = card.dataset.nid || card.dataset.rid;
        const est = _confEstado(tipo, id);
        card.dataset.conf = est === 'sim' ? '1' : '';
        card.classList.toggle('conferido', est === 'sim');
        let linha = card.querySelector(':scope > .conf-linha');
        if (!linha) {
          linha = document.createElement('div');
          linha.className = 'conf-linha';
          card.appendChild(linha);
        }
        linha.innerHTML = _confHTML(tipo, id);
      });
  }
  const _confTxt = (vis, fem) =>
    _confOk && vis.length
      ? ` · ✓ ${vis.filter((c) => c.dataset.conf === '1').length} de ${vis.length} conferid${fem ? 'as' : 'os'}`
      : '';
  async function conferir(tipo, id, bt) {
    if (typeof sb === 'undefined' || !sb?.conferencias || !navigator.onLine) {
      toast('Precisa de internet para marcar o conferido', 'err');
      return;
    }
    const marcar = _confEstado(tipo, id) !== 'sim';
    if (
      !marcar &&
      typeof pedirConfirmacao === 'function' &&
      !(await pedirConfirmacao({
        mensagem: `Desmarcar ${tipo === 'nota' ? 'esta nota' : 'este repasse'} como conferid${tipo === 'nota' ? 'a' : 'o'}?`,
        confirmar: 'Desmarcar',
      }))
    )
      return;
    if (bt) bt.disabled = true;
    try {
      const r = await sb.conferencias.salvar({ tipo, registro_id: id, conferido: marcar });
      _conf.set(_confChave(tipo, id), r);
      _pintarConferidos();
      _aplicarFiltroNotas();
      _aplicarFiltroReps();
    } catch (e) {
      toast('Não deu para marcar: ' + (e?.message || 'erro'), 'err');
      if (bt) bt.disabled = false;
    }
  }
  /* Conferir em lote (27/11/2026, fase 3 item 2): as notas que a caixa verde contou. O servidor confere a regra de novo e devolve
     as que pulou (apagada, sem anexo ou sem valor); desmarcar continua uma a uma. */
  async function conferirLote() {
    if (typeof sb === 'undefined' || !sb?.conferencias?.lote || !navigator.onLine) {
      toast('Precisa de internet para marcar o conferido', 'err');
      return;
    }
    const vao = [...document.querySelectorAll('#notas-list .nota-card[data-nid]')].filter(
      (c) => c.style.display !== 'none' && c.dataset.lote === '1' && c.dataset.conf !== '1'
    );
    if (!vao.length) return;
    const soma = vao.reduce((t, c) => t + (Number(c.dataset.val) || 0), 0);
    const um = vao.length === 1;
    if (
      typeof pedirConfirmacao === 'function' &&
      !(await pedirConfirmacao({
        titulo: 'Conferir em lote',
        mensagem: `Marcar ${um ? '1 nota' : `${vao.length} notas`} como conferid${um ? 'a' : 'as'} (${brl(soma)})?

Dá para desmarcar uma por uma depois.`,
        confirmar: um ? 'Conferir' : `Conferir as ${vao.length}`,
      }))
    )
      return;
    if (typeof setLoading === 'function') setLoading(true, 'Marcando…');
    try {
      const ids = vao.map((c) => c.dataset.nid);
      let ok = 0,
        pulados = 0;
      for (let i = 0; i < ids.length; i += 500) {
        const r = await sb.conferencias.lote(ids.slice(i, i + 500));
        (r?.conferidas || []).forEach((c) => {
          _conf.set(_confChave('nota', c.registro_id), c);
          ok++;
        });
        pulados += (r?.pulados || []).length;
      }
      _pintarConferidos();
      _aplicarFiltroNotas();
      toast(
        `✓ ${ok} nota${ok === 1 ? ' conferida' : 's conferidas'}${pulados ? ` · ${pulados} ficou${pulados === 1 ? '' : 'aram'} de fora (sem anexo ou sem valor no servidor)` : ''}`,
        'ok',
        5000
      );
    } catch (e) {
      toast('Não deu para marcar: ' + (e?.message || 'erro'), 'err');
    } finally {
      if (typeof setLoading === 'function') setLoading(false);
    }
  }
  const _ROT_FILTRO = { cartao: 'Cartão corporativo', carteira: 'Carteira (do bolso)' };
  function _aplicarFiltroNotas() {
    const vale = _filtroNotas && _filtroNotas.chave === _chaveFichaAtual;
    const f = vale ? _filtroNotas.tipo : null;
    const tp = vale ? _filtroNotas.tp || null : null;
    const ativo = !!(f || tp || (vale && (_filtroNotas.pend || _filtroNotas.falta))); // regime RDM/RDA filtra só pelo grupo (tp), sem carteira nem cartão
    const semEmp = !!(vale && _filtroNotas.semEmpresa); // veio do gasto do mês no regime RDM/RDA: o valor não conta o Faturamento
    const pend = !!(vale && _filtroNotas.pend); // cartão Pendências: só as notas sem foto ou sem valor (Lote 1, 17/11/2026)
    const falta = !!(vale && _filtroNotas.falta); // "☐ Falta conferir" (18/11/2026)
    const rot = falta
      ? 'falta conferir'
      : pend
        ? 'pendências (sem foto ou sem valor)'
        : f
          ? `${tp ? tp + ' ' : ''}${_ROT_FILTRO[f]}`
          : `${tp || ''}${semEmp ? ' sem Faturamento' : ''}`;
    const cards = [...document.querySelectorAll('#notas-list .nota-card')];
    cards.forEach((c) => {
      c.style.display = (
        falta
          ? c.dataset.conf !== '1'
          : pend
            ? c.dataset.pend === '1'
            : (!f || c.dataset.pag === f) && (!tp || c.dataset.tipo === tp) && (!semEmp || c.dataset.pag !== 'empresa')
      )
        ? ''
        : 'none';
    });
    document
      .querySelectorAll('.cdet-kpi[data-filtro]')
      .forEach((k) => k.classList.toggle('ativo', pend ? k.dataset.filtro === 'pend' : !tp && k.dataset.filtro === f));
    document.querySelectorAll('#cdet-filtros-notas [data-fn]').forEach((c) => {
      const on =
        !semEmp && c.dataset.fn === (falta ? 'falta' : pend ? '-' : ativo ? `${f || ''}:${tp || ''}` : 'todas');
      c.classList.toggle('btn-primary', on);
      c.classList.toggle('btn-outline', !on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const info = document.getElementById('cdet-filtro-info');
    if (info) {
      /* faixa sempre com a soma, como a dos repasses (Lote 1): com filtro, o que está na tela; sem filtro, o mês inteiro */
      info.style.display = cards.length ? 'flex' : 'none';
      const bt = info.querySelector('button');
      if (bt) bt.style.display = ativo ? '' : 'none';
      const vis = cards.filter((c) => c.style.display !== 'none');
      const somaN = (arr) => arr.reduce((t, c) => t + (Number(c.dataset.val) || 0), 0);
      const qtd = (k) => `${k} nota${k === 1 ? '' : 's'}`;
      info.querySelector('.txt').textContent = !cards.length
        ? 'Nenhuma nota neste mês.'
        : !ativo
          ? `${qtd(cards.length)} no mês · ${brl(somaN(cards))}${_confTxt(cards, true)}`
          : !vis.length
            ? falta
              ? 'Todas as notas do mês já foram conferidas ✓'
              : `Nenhuma nota de ${rot} neste mês.`
            : `Só ${rot}: ${vis.length} de ${qtd(cards.length)} · ${brl(somaN(vis))}${_confTxt(vis, true)}`;
    }
    const nFalta = document.querySelector('#cdet-filtros-notas .conf-falta-n');
    if (nFalta) nFalta.textContent = cards.filter((c) => c.dataset.conf !== '1').length;
    const caixa = document.getElementById('cdet-lote');
    if (caixa) {
      const vao = falta
        ? cards.filter((c) => c.style.display !== 'none' && c.dataset.lote === '1' && c.dataset.conf !== '1')
        : [];
      const resto = falta
        ? cards.filter((c) => c.style.display !== 'none' && c.dataset.conf !== '1').length - vao.length
        : 0;
      caixa.hidden = !vao.length;
      if (vao.length) {
        const soma = vao.reduce((t, c) => t + (Number(c.dataset.val) || 0), 0);
        caixa.innerHTML = `<b>${vao.length} nota${vao.length === 1 ? '' : 's'} sem pendência</b>
          <span>com foto, valor e sem duplicata · ${brl(soma)}</span>
          <button type="button" class="btn btn-sm btn-primary" onclick="Gestor.conferirLote()">✓ Conferir ${vao.length === 1 ? 'esta' : `as ${vao.length}`}</button>
          ${resto ? `<small>${resto === 1 ? 'A 1 com pendência fica' : `As ${resto} com pendência ficam`} na lista para olhar uma a uma.</small>` : ''}`;
      }
    }
    if (typeof _selNotasAtualizar === 'function') _selNotasAtualizar(); // o que o filtro escondeu sai da seleção
  }
  /* tipo = 'cartao' | 'carteira'; tp = 'RDM' | 'RDA' nos botões da lista (03/11/2026); tocar de novo no mesmo botão
     (ou "Mostrar todas") volta à lista inteira. Os botões já estão na lista: só os cartões do resumo rolam até ela. */
  function filtrarNotas(tipo, tp = null) {
    const atual = _filtroNotas && _filtroNotas.chave === _chaveFichaAtual ? _filtroNotas : null;
    if (tipo === 'falta') {
      // "☐ Falta conferir": tocar de novo volta à lista inteira
      _filtroNotas = atual && atual.falta ? null : { chave: _chaveFichaAtual, falta: true };
      _aplicarFiltroNotas();
      return;
    }
    if (tipo === 'pend') {
      // cartão Pendências: tocar de novo volta à lista inteira
      _filtroNotas = atual && atual.pend ? null : { chave: _chaveFichaAtual, pend: true };
      _aplicarFiltroNotas();
      if (_filtroNotas) irParaNotas();
      return;
    }
    if (
      (!tipo && !tp) ||
      (atual &&
        !atual.semEmpresa &&
        !atual.pend &&
        !atual.falta &&
        (atual.tipo || null) === (tipo || null) &&
        (atual.tp || null) === tp)
    )
      _filtroNotas = null;
    else _filtroNotas = { chave: _chaveFichaAtual, tipo, tp };
    _aplicarFiltroNotas();
    if (_filtroNotas && !tp) irParaNotas();
  }
  function irParaNotas() {
    document.getElementById('cdet-notas')?.scrollIntoView({ block: 'start' });
  }
  /* Lançamento da faixa C.V. (03/11/2026): abre as notas daquele mês já filtradas pelo grupo, com foto e correção à mão. */
  function irParaNotasDoMes(pag, tp, mes) {
    const [id, ano, aberto] = String(_chaveFichaAtual).split('|');
    const m = Number(mes),
      mesAberto = Number(aberto);
    if (!id || !m) return;
    _filtroNotas = { chave: `${id}|${ano}|${m}`, tipo: pag || null, tp: tp || null, semEmpresa: !pag }; // regime RDM/RDA não tem carteira nem cartão
    if (m === mesAberto) {
      _aplicarFiltroNotas();
      irParaNotas();
      return;
    }
    _rolarParaNotas = true;
    irParaMesEquipe(m, Number(ano)); // destino absoluto: o mês global pode já não ser o da ficha pintada
  }
  /* seta ↑ dos cabeçalhos Notas/Repasses: desfaz o salto dos cartões do resumo (↓) */
  function irParaTopoFicha() {
    (document.querySelector('.cdet-kpis') || document.querySelector('.page-hd'))?.scrollIntoView({ block: 'start' });
  }
  function irParaRepasses() {
    document.getElementById('cdet-repasses')?.scrollIntoView({ block: 'start' }); // direto, como as setas da lista (sem animação: não depende do aparelho)
  }
  /* Voltar para a Equipe reabre a ficha que estava aberta, na mesma rolagem (07/11/2026, pedido do Cleiton). switchView()
     guarda isto ao sair (antes do reset) e devolve ao voltar, antes de desenhar. */
  function estado() {
    return { id: _detalheId, filtros: { ..._eqF }, busca: _buscaTxt };
  }
  function restaurar(e, rolagem) {
    if (!e) return;
    if (e.filtros) Object.assign(_eqF, e.filtros);
    _buscaTxt = e.busca || '';
    _detalheId = e.id || null;
    _evoScroll = typeof rolagem === 'number' ? rolagem : null; // a ficha e a lista devolvem a rolagem depois de desenhar
  }
  function reset() {
    _detalheId = null;
    _ordemFicha = null;
    _fichaSeq++;
    _desarmarFicha();
    Object.assign(_eqF, _EQ_FILTROS);
    _buscaTxt = '';
    _custoAberto = false;
    _extrasAberto = false;
  }
  /* o que um redesenho da ficha deixou "armado" para o próximo (rolagem guardada, rolar até os repasses, faixa do mês aberta)
     não vale mais quando a ficha é fechada antes de ele terminar */
  function _desarmarFicha() {
    _evoScroll = null;
    _rolarParaRepasses = false;
    _rolarParaNotas = false;
    _evoMantem = null;
  }

  /* Exclusão em lote dos repasses da ficha (05/10/2026): "Selecionar" mostra
     uma caixinha em cada linha; "todos" marca só o que está na tela (o mês
     aberto). A confirmação e a exclusão em si ficam em excluirRepassesDeOutro. */
  const _selRep = new Set();
  function _selBarra() {
    const lista = document.getElementById('cdet-replista');
    const barra = document.getElementById('cdet-selbar');
    if (!lista || !barra) return null;
    return { lista, barra, chks: [...lista.querySelectorAll('.rep-chk')] };
  }
  function _selAtualizar() {
    const s = _selBarra();
    if (!s) return;
    const n = _selRep.size;
    s.barra.querySelector('.sel-qtd').textContent = n ? `${n} selecionado${n > 1 ? 's' : ''}` : 'Nenhum selecionado';
    const bx = s.barra.querySelector('.sel-excluir');
    bx.disabled = !n;
    bx.textContent = n ? `🗑 Excluir ${n}` : '🗑 Excluir';
    s.chks.forEach((c) => {
      c.checked = _selRep.has(c.value);
      c.closest('.cdet-rep')?.classList.toggle('sel', c.checked);
    });
  }
  function selecionarRepasses(ligar) {
    const s = _selBarra();
    if (!s) return;
    _selRep.clear();
    s.lista.classList.toggle('rep-sel-on', !!ligar);
    s.barra.style.display = ligar ? 'flex' : 'none';
    document.getElementById('cdet-selbtn')?.classList.toggle('on', !!ligar);
    _selAtualizar();
  }
  function marcarRepasse(id, on) {
    on ? _selRep.add(id) : _selRep.delete(id);
    _selAtualizar();
  }
  function marcarTodosRepasses(on) {
    const s = _selBarra();
    if (!s) return;
    _selRep.clear();
    if (on) s.chks.filter((c) => c.closest('.cdet-rep')?.style.display !== 'none').forEach((c) => _selRep.add(c.value)); // o que o filtro escondeu não entra
    _selAtualizar();
  }
  async function excluirSelecionados() {
    const ids = [..._selRep];
    if (!ids.length) return;
    const feito = await excluirRepassesDeOutro(ids);
    if (feito) _selRep.clear(); // a ficha foi redesenhada; sem isso a seleção velha voltaria
  }

  /* ── Equipe unificada (06/11/2026, pedido do Cleiton) ─────
     A aba Equipe e o antigo Dashboard Equipe viraram uma tela com três abas: Resumo (números e gráficos), Pessoas (lista e
     fichas) e Relatórios (downloads, Faturamento e Fechamento). Filtro e troca de aba só redesenham: o que veio do servidor
     fica em _eq; só mudar de mês ou de ano busca de novo. Os três totais antigos continuam aqui: "Todos" é o Faturamento,
     "Colaboradores" é o Gasto da equipe e "Empresa" é o Pago direto. */
  const _EQ_FILTROS = {
    pag: 'todos',
    reg: 'todos',
    colab: 'todos',
    cat: null,
    modo: 'mensal',
    ord: 'gasto',
    mais: false,
  };
  const _eqF = { aba: 'resumo', ..._EQ_FILTROS };
  let _eq = null; // dados do último carregamento da Equipe
  let _extrasAberto = false; // pasta de notas extras (01/12/2026), irmã da tela do total da folha
  let _extrasSeq = 0; // descarta resposta atrasada da lista de notas extras
  let _custoAberto = false; // lista do mês do custo da folha (29/11/2026) por cima das abas
  let _fatAberto = false; // tela "Notas do faturamento" (01/12/2026): quais notas do mês contam
  const _EQ_COR = {
    alimentacao: '#b9e24a',
    abastecimento: '#F4A261',
    hospedagem: '#ffd166',
    pedagio: '#60a5fa',
    manutencao: '#c4b5fd',
    exames: '#5eead4',
    locacao: '#fdba74',
    contabilidade: '#f9a8d4',
    impostos: '#fca5a5',
    outros: '#cbd5e1',
  };
  const _eqSoma = (arr) => arr.reduce((a, x) => a + Number(x.valor || 0), 0);
  const _eqQtd = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;

  /* null = não entra em nenhum regime: nota sem colaborador, Contador, ou pessoa que já não existe */
  function _eqRegimeDe(id) {
    const c = _eq.porId.get(id);
    if (!c || c.role === 'contabilidade') return null;
    return c.regime === 'cv' ? 'cv' : 'rdm_rda';
  }
  function _eqNome(id) {
    if (!id) return '🏢 Faturamento geral (sem colaborador)';
    const c = _eq.porId.get(id);
    return c?.nome || c?.email || 'Colaborador removido';
  }
  const _eqPassaPessoa = (n) =>
    (_eqF.colab === 'todos' || n.user_id === _eqF.colab) &&
    (_eqF.reg === 'todos' || _eqRegimeDe(n.user_id) === _eqF.reg);
  const _eqPassaCat = (n) => !_eqF.cat || _chaveCategoriaDetalhe(n) === _eqF.cat;
  const _eqPassaPag = (n) => _eqF.pag === 'todos' || (n.pagamento === 'empresa') === (_eqF.pag === 'empresa');
  /* Notas fora do faturamento (build 686, 01/12/2026): marcadas pelo gestor numa tabela à parte; continuam do colaborador, só não
     somam. _eq.fora null = a lista não carregou: conta tudo e o Resumo avisa. */
  const _eqPassaFat = (n) => !_eq.fora?.has(String(n.id));
  const _eqPassaTudo = (n) => _eqPassaPessoa(n) && _eqPassaCat(n) && _eqPassaPag(n) && _eqPassaFat(n);

  function _eqRanking(lista) {
    const mapa = new Map();
    lista.forEach((n) => {
      const id = n.user_id || null;
      const c = mapa.get(id) || { id, nome: _eqNome(id), val: 0, qtd: 0 };
      c.val += Number(n.valor || 0);
      c.qtd++;
      mapa.set(id, c);
    });
    return [...mapa.values()].sort((a, b) => b.val - a.val);
  }

  /* Folha de pagamento (build 687; no 686 era um total por mês): as linhas do ano (_eq.folhaLinhas, null = não carregou), sem
     dono; o total do mês é a soma das linhas daquele mês (folha + 13º, por exemplo). Não é nota: só conta com "Todos" no
     pagamento e sem filtro de pessoa ou regime (é da empresa, não de alguém); categoria de nota deixa a folha fora do total. */
  const _eqFolha = () =>
    (_eq.folhaLinhas || []).map((l) => ({
      user_id: null,
      mes: Number(l.mes),
      valor: Number(l.valor) || 0,
      tipo: 'Folha',
    }));
  /* Notas extras que o gestor marcou para somar (01/12/2026). Também são da empresa: valem as mesmas regras da folha, mas cada uma
     tem categoria, então entram na linha dela em "Por categoria" e no total quando essa categoria está filtrada. */
  const _eqExtrasLista = () =>
    _eq.extras && _eq.extras.ano === _eq.ano && Array.isArray(_eq.extras.lista) ? _eq.extras.lista : null;
  const _eqExtrasSoma = () =>
    (_eqExtrasLista() || [])
      .filter((x) => x.soma_faturamento)
      .map((x) => ({
        id: x.id,
        user_id: null,
        mes: Number(x.mes),
        valor: Number(x.valor) || 0,
        categoria: CATEGORIAS_TODAS.some((c) => c.chave === x.categoria) ? x.categoria : 'outros',
        tipo: 'Notas extras',
      }));
  const _eqDaEmpresa = () => _eqF.pag === 'todos' && _eqF.colab === 'todos' && _eqF.reg === 'todos';

  /* Tudo o que o Resumo mostra. Cada gráfico ignora só o próprio filtro: as categorias não somem ao tocar em uma delas. */
  function _eqCalculos() {
    const anual = _eqF.modo === 'anual';
    const { mes, ano, nsAno, ns, hist } = _eq;
    const periodo = anual ? nsAno : ns;
    const lista = periodo.filter(_eqPassaTudo);
    const totalNotas = _eqSoma(lista);
    const daEmpresa = _eqDaEmpresa();
    const folhaAno = daEmpresa ? _eqFolha() : [];
    const folhaPer = folhaAno.filter((x) => anual || x.mes === mes);
    const folhaCat = _r2(_eqSoma(folhaPer)); // linha de Por categoria (as categorias ignoram o próprio filtro)
    const folha = _eqF.cat ? 0 : folhaCat; // parcela que entra no total
    const extrasAno = daEmpresa ? _eqExtrasSoma() : [];
    const extrasPer = extrasAno.filter((x) => anual || x.mes === mes);
    const extrasNoTotal = extrasPer.filter((x) => !_eqF.cat || x.categoria === _eqF.cat);
    const extras = _eqSoma(extrasNoTotal); // parcela das notas extras (com categoria filtrada, só as dela)
    const total = _r2(totalNotas + folha + extras);
    /* notas tiradas do faturamento no período, com os mesmos filtros do total (a nota apagada depois de marcada não está aqui) */
    const foraPer = _eq.fora
      ? periodo.filter((n) => _eqPassaPessoa(n) && _eqPassaCat(n) && _eqPassaPag(n) && !_eqPassaFat(n))
      : [];
    const semPag = periodo.filter((n) => _eqPassaPessoa(n) && _eqPassaCat(n) && _eqPassaFat(n));
    const empresa = _eqSoma(semPag.filter((n) => n.pagamento === 'empresa'));
    const colaboradores = _eqSoma(semPag.filter((n) => n.pagamento !== 'empresa'));

    /* Período em andamento (06/11/2026): 6 dias de novembro contra outubro inteiro dava "▼ 87%" sem queda nenhuma. Enquanto o
       mês ou o ano não acaba, a comparação para no mesmo dia do período anterior. */
    const alvoAno = anual || mes === 1 ? ano - 1 : ano;
    const alvoMes = anual ? null : mes === 1 ? 12 : mes - 1;
    const hoje = FusoBR.partes();
    const emAndamento = hoje.ano === ano && (anual || hoje.mes === mes);
    const p2 = (v) => String(v).padStart(2, '0');
    const limite = emAndamento ? `${alvoAno}-${p2(anual ? hoje.mes : alvoMes)}-${p2(hoje.dia)}` : null;
    const fonteAnt = alvoAno === ano ? nsAno : hist?.notas; // sem o histórico não dá para comparar com o ano anterior
    const doAnt = fonteAnt
      ? fonteAnt.filter(
          (n) =>
            !n.deleted &&
            Number(n.ano) === alvoAno &&
            (alvoMes === null || Number(n.mes) === alvoMes) &&
            (!limite || String(n.data || '').slice(0, 10) <= limite)
        )
      : null;
    const anterior = doAnt ? _eqSoma(doAnt.filter(_eqPassaTudo)) : null;
    /* Comparativo (27/11/2026, fase 3 item 4): categoria e pessoa contra o mesmo trecho do período anterior, com os mesmos filtros
       de cada quadro. null = sem o histórico para comparar (o chip não aparece). */
    const antCat = doAnt ? new Map() : null,
      antPessoa = doAnt ? new Map() : null;
    if (doAnt) {
      doAnt.forEach((n) => {
        const v = Number(n.valor || 0);
        if (_eqPassaPessoa(n) && _eqPassaPag(n) && _eqPassaFat(n)) {
          const k = _chaveCategoriaDetalhe(n);
          antCat.set(k, (antCat.get(k) || 0) + v);
        }
        if (_eqPassaTudo(n)) {
          const k = n.user_id || null;
          antPessoa.set(k, (antPessoa.get(k) || 0) + v);
        }
      });
    }
    const nomeAnt = anual ? String(alvoAno) : MESES_LONGO[alvoMes - 1].toLowerCase();
    const comparacao = !emAndamento
      ? `vs. ${nomeAnt}`
      : anual
        ? `vs. mesmo período de ${alvoAno}`
        : `vs. dia 1 a ${hoje.dia} de ${nomeAnt}`;

    const paraCats = periodo.filter((n) => _eqPassaPessoa(n) && _eqPassaPag(n) && _eqPassaFat(n));
    const totalCats = _eqSoma(paraCats) + folhaCat + _eqSoma(extrasPer);
    const cats = CATEGORIAS_TODAS.map((c) => {
      const dela = paraCats.filter((n) => _chaveCategoriaDetalhe(n) === c.chave);
      const extrasDela = extrasPer.filter((x) => x.categoria === c.chave);
      return {
        ...c,
        cor: _EQ_COR[c.chave] || _EQ_COR.outros,
        val: _eqSoma(dela) + _eqSoma(extrasDela),
        valNotas: _eqSoma(dela),
        qtd: dela.length + extrasDela.length,
      };
    })
      .filter((c) => c.qtd > 0)
      .sort((a, b) => b.val - a.val);

    const ranking = _eqRanking(lista);
    const comDono = ranking.filter((p) => p.id);
    const tipos = new Map();
    lista.forEach((n) => {
      const t = _tipoEvo(n);
      tipos.set(t, (tipos.get(t) || 0) + Number(n.valor || 0));
    });
    return {
      lista,
      total,
      totalNotas,
      folha,
      folhaCat,
      extras,
      extrasQtd: extrasNoTotal.length,
      foraQtd: foraPer.length,
      foraVal: _eqSoma(foraPer),
      daEmpresa,
      empresa,
      colaboradores,
      anterior,
      antCat,
      antPessoa,
      comparacao,
      cats,
      totalCats,
      ranking,
      nPessoas: comDono.length,
      media: comDono.length ? _eqSoma(comDono.map((p) => ({ valor: p.val }))) / comDono.length : 0,
      tipos: [...tipos].sort((a, b) => b[1] - a[1]),
      evo: nsAno.filter(_eqPassaTudo).concat(
        _eqF.cat ? [] : folhaAno,
        extrasAno.filter((x) => !_eqF.cat || x.categoria === _eqF.cat)
      ),
    };
  }

  function _eqCabecalho() {
    const rel = _eqF.aba === 'rel';
    const anual = _eqF.modo === 'anual' && !rel; // relatório é sempre do mês: a aba Relatórios anda de mês em mês
    const { mes, ano, collabs, offline } = _eq;
    const seg = (m, t) =>
      `<button class="seg-btn ${_eqF.modo === m ? 'active' : ''}" onclick="Gestor.eqFiltro('modo','${m}')">${t}</button>`;
    const aba = (k, ico, t) =>
      `<button role="tab" aria-selected="${_eqF.aba === k}" class="${_eqF.aba === k ? 'on' : ''}" onclick="Gestor.eqAba('${k}')"><span aria-hidden="true">${ico}</span>${t}</button>`;
    return `<div class="ini-ola" style="padding:4px 2px 6px"><h2>👥 Equipe</h2><span>${_eqQtd(collabs.length, 'colaborador ativo', 'colaboradores ativos')}</span></div>
      <div class="db-header eqp-topo">
        <div class="mes-nav">
          <button class="btn-mes-nav" onclick="Gestor.mudarPeriodo(-1)" aria-label="Período anterior">‹</button>
          <span class="mes-label">${anual ? ano : `${MESES_LONGO[mes - 1]} ${ano}`}</span>
          <button class="btn-mes-nav" onclick="Gestor.mudarPeriodo(1)" aria-label="Próximo período">›</button>
        </div>
        ${rel ? '' : `<div class="seg">${seg('mensal', 'Mês')}${seg('anual', 'Ano')}</div>`}
      </div>
      ${
        offline
          ? '<div class="eqp-aviso">Sem internet: estes números são os guardados neste aparelho. Pessoas e Relatórios voltam com a conexão.</div>'
          : `<div class="eqp-abas" role="tablist">${aba('resumo', '📊', 'Resumo')}${aba('pessoas', '👥', 'Pessoas')}${aba('rel', '📥', 'Relatórios')}</div>`
      }`;
  }

  function _eqFiltrosHTML() {
    const { collabs, inativos, nsAno } = _eq;
    const pag = (k, t) =>
      `<button class="seg-btn ${_eqF.pag === k ? 'active' : ''}" onclick="Gestor.eqFiltro('pag','${k}')">${t}</button>`;
    const reg = (k, t) =>
      `<button class="chip ${_eqF.reg === k ? 'active' : ''}" onclick="Gestor.eqFiltro('reg','${k}')">${t}</button>`;
    const comNota = new Set(nsAno.map((n) => n.user_id));
    const gente = collabs
      .concat(inativos.filter((c) => comNota.has(c.id)))
      .filter((c) => c.role !== 'contabilidade')
      .sort((a, b) => String(a.nome || a.email).localeCompare(String(b.nome || b.email)));
    const ativos = [];
    if (_eqF.cat) {
      const c = CATEGORIAS_TODAS.find((x) => x.chave === _eqF.cat);
      ativos.push([`${c?.ico || ''} ${c?.nome || _eqF.cat}`, `Gestor.eqFiltro('cat',null)`]);
    }
    if (_eqF.reg !== 'todos') ativos.push([_eqF.reg === 'cv' ? 'C.V.' : 'RDM/RDA', `Gestor.eqFiltro('reg','todos')`]);
    if (_eqF.colab !== 'todos') ativos.push([`👤 ${_eqNome(_eqF.colab)}`, `Gestor.eqFiltro('colab','todos')`]);
    return `<div class="db-card eqp-filtros">
      <div class="seg eqp-seg">${pag('todos', 'Todos')}${pag('colab', 'Colaboradores')}${pag('empresa', 'Empresa')}</div>
      <button class="eqp-mais" aria-expanded="${_eqF.mais}" onclick="Gestor.eqFiltro('mais',${!_eqF.mais})">🔍 Regime e colaborador ${_eqF.mais ? '▴' : '▾'}</button>
      ${
        _eqF.mais
          ? `<div class="fil-tipo" style="flex-wrap:wrap">${reg('todos', 'Todos')}${reg('rdm_rda', 'RDM/RDA')}${reg('cv', 'C.V.')}</div>
      <select class="inp" aria-label="Colaborador" onchange="Gestor.eqFiltro('colab',this.value)">
        <option value="todos">Todos os colaboradores</option>
        ${gente.map((c) => `<option value="${_at(c.id)}" ${_eqF.colab === c.id ? 'selected' : ''}>${esc(c.nome || c.email)}</option>`).join('')}
      </select>`
          : ''
      }
      ${ativos.length ? `<div class="eqp-chips">${ativos.map(([t, a]) => `<button class="chip active" onclick="${a}">${esc(t)} ✕</button>`).join('')}<button class="eqp-limpar" onclick="Gestor.eqLimpar()">limpar tudo</button></div>` : ''}
    </div>`;
  }

  /* Cartão "Notas do faturamento" (build 686, 01/12/2026): quantas notas estão fora (com botão para a tela de ajuste) e o filtro de
     fechamento das notas extras: cada extra do período com a caixa "soma no faturamento". O que não carregou não é editável. */
  function _eqFatCardHTML(c, rotulo) {
    const anual = _eqF.modo === 'anual';
    const podeFora = !!_eq.fora && !!window.FatAjuste && !!_eq.sb?.faturamentoFora;
    const lista = _eqExtrasLista();
    const doPer = (lista || []).filter((x) => anual || Number(x.mes) === _eq.mes);
    const nomeCat = (k) => {
      const x = CATEGORIAS_TODAS.find((y) => y.chave === k);
      return x ? `${x.ico} ${x.nome}` : k;
    };
    const dataBR = (d) =>
      String(d || '')
        .slice(0, 10)
        .split('-')
        .reverse()
        .join('/');
    const fora = !_eq.fora
      ? '<div class="cf-aviso fat-aviso">⚠️ As notas fora do faturamento não carregaram: o total conta todas as notas. Confira a internet.</div>'
      : `${c.foraQtd ? `<p class="fat-fora-txt">${_eqQtd(c.foraQtd, 'nota fora', 'notas fora')} do faturamento (${brl(c.foraVal)})</p>` : '<p class="muted-p">Todas as notas contam no faturamento.</p>'}
        ${podeFora ? `<button type="button" class="btn btn-outline btn-sm fat-ajustar" onclick="Gestor.abrirFatAjuste()">Ajustar${anual ? ` (${esc(MESES_LONGO[_eq.mes - 1].toLowerCase())})` : ''}</button>` : ''}`;
    const extras =
      !window.NotasExtras || !_eq.sb?.notasExtras
        ? ''
        : !lista
          ? '<div class="cf-aviso fat-aviso">⚠️ As notas extras não carregaram: o total está sem elas.</div>'
          : `<div class="fat-nx-bloco"><div class="fat-nx-tit"><b>📁 Notas extras · ${esc(rotulo)}</b>${
              doPer.length > 1
                ? `<span class="fat-nx-lote">
          <button type="button" class="eqp-limpar fat-nx-todas" onclick="Gestor.somarExtras(true)">marcar todas</button>
          <button type="button" class="eqp-limpar fat-nx-nenhuma" onclick="Gestor.somarExtras(false)">desmarcar todas</button></span>`
                : ''
            }</div>
        ${
          doPer.length
            ? doPer
                .map(
                  (x) => `<label class="fat-nx-item">
          <input type="checkbox" class="fat-nx" data-id="${_at(x.id)}" ${x.soma_faturamento ? 'checked' : ''} ${_nxOcupado ? 'disabled' : ''} onchange="Gestor.somarExtra(this.dataset.id,this.checked)">
          <span class="fat-nx-txt"><span>${esc(x.descricao)}</span><small>${esc(dataBR(x.data))} · ${esc(nomeCat(x.categoria))}</small></span>
          <b>${brl(Number(x.valor) || 0)}</b></label>`
                )
                .join('')
            : '<p class="muted-p">Nenhuma nota extra no período.</p>'
        }
        <small class="fat-nx-dica">Marcadas entram no faturamento.</small></div>`;
    return `<div class="db-card fat-card">
      <div class="db-card-title"><span>🧾 Notas do faturamento</span></div>
      ${fora}${extras}
    </div>`;
  }

  /* marca/desmarca a soma das notas extras do período; o servidor devolve a lista do ano, que substitui a guardada */
  let _nxOcupado = false;
  async function _somarExtrasIds(ids, soma) {
    if (!_eq || !ids.length || !_eqExtrasLista()) return;
    if (_nxOcupado) {
      toast('Aguarde, salvando a nota extra…');
      return;
    }
    const atual = _eq,
      ano = atual.ano;
    _nxOcupado = true;
    /* trava as caixas já, antes da espera: um segundo toque não fica sem resposta */
    document.querySelectorAll('.fat-nx, .fat-nx-todas, .fat-nx-nenhuma').forEach((e) => {
      e.disabled = true;
    });
    let lista = null,
      erro = null;
    try {
      for (let i = 0; i < ids.length; i += 500) lista = await atual.sb.notasExtras.soma(ids.slice(i, i + 500), soma);
    } catch (e) {
      erro = e;
    }
    _nxOcupado = false;
    if (_eq !== atual) return;
    if (Array.isArray(lista))
      _eq.extras = { ano, lista: lista.filter((x) => String(x.data || '').startsWith(String(ano))) };
    else if (erro) {
      try {
        _eq.extras = { ano, lista: await atual.sb.notasExtras.ano(ano) };
      } catch (_) {
        /* fica a lista que já estava */
      }
    }
    if (erro) toast(`Não deu para mudar a nota extra: ${erro.message || 'confira a internet'}`);
    _pintarEquipe();
  }
  function somarExtra(id, soma) {
    const x = (_eqExtrasLista() || []).find((n) => String(n.id) === String(id));
    if (x) _somarExtrasIds([x.id], !!soma);
  }
  function somarExtras(soma) {
    const anual = _eqF.modo === 'anual';
    const ids = (_eqExtrasLista() || [])
      .filter((x) => (anual || Number(x.mes) === _eq.mes) && !!x.soma_faturamento !== !!soma)
      .map((x) => x.id);
    _somarExtrasIds(ids, !!soma);
  }

  function _eqResumoHTML() {
    const { mes, ano, offline } = _eq;
    const c = _eqCalculos();
    const anual = _eqF.modo === 'anual';
    const rotulo = anual ? String(ano) : `${MESES_LONGO[mes - 1]} ${ano}`;
    const catSel = _eqF.cat ? CATEGORIAS_TODAS.find((x) => x.chave === _eqF.cat) : null;
    const quem =
      _eqF.pag === 'colab'
        ? 'Gasto dos colaboradores'
        : _eqF.pag === 'empresa'
          ? 'Pago direto pela empresa'
          : 'Total de despesas';
    const maxCat = Math.max(c.cats[0]?.val || 0, c.folhaCat) || 1;
    const top = c.ranking.slice(0, 5);
    const maxTop = top[0]?.val || 1;
    const lado = (k, rot, val) =>
      `<button class="${_eqF.pag === k ? 'on' : ''}" onclick="Gestor.eqFiltro('pag','${k}')"><small>${rot}</small><b>${brl(val)}</b></button>`;
    const mostraFolha = !offline && c.daEmpresa && !_eqF.cat && !!window.CustoFolha;
    const parcela =
      (!mostraFolha
        ? ''
        : _eq.folhaLinhas
          ? `<div class="eqp-soma cf-soma"><span aria-hidden="true">+</span><button class="cf-parcela" onclick="Gestor.abrirCustoFolha()"><small>💼 Folha de pagamento</small><b>${brl(c.folha)}</b></button></div>`
          : '<div class="cf-aviso">⚠️ A folha não carregou: o total está sem ela.</div>') +
      (offline || !c.daEmpresa || !window.NotasExtras || !_eqExtrasLista() || !c.extrasQtd
        ? ''
        : `<div class="eqp-soma cf-soma"><span aria-hidden="true">+</span><button class="cf-parcela nx-parcela" onclick="Gestor.abrirNotasExtras()"><small>📁 Notas extras · ${_eqQtd(c.extrasQtd, 'nota', 'notas')}</small><b>${brl(c.extras)}</b></button></div>`);
    /* valNotas: o chip compara só as notas (a lista do período anterior não traz as extras dele), então a linha passa o valor sem as extras */
    const linhaCat = (
      rot,
      val,
      cor,
      classes,
      acao,
      extra,
      valNotas = val
    ) => `<button class="eqp-cat ${classes}" ${extra} onclick="${acao}">
            <span class="eqp-cat-l"><span>${rot}</span><b>${brl(val)} <small>${c.totalCats > 0 ? Math.round((val / c.totalCats) * 100) : 0}%</small>${c.antCat && extra ? ' ' + chipDelta(valNotas, _r2(c.antCat.get(classes.split(' ')[0]) || 0), false) : ''}</b></span>
            <span class="eqp-track"><span style="width:${Math.max(3, Math.round((val / maxCat) * 100))}%;background:${cor}"></span></span>
          </button>`;
    const linhasCat = c.cats.map((k) => ({
      val: k.val,
      html: linhaCat(
        `${k.ico} ${esc(k.nome)}`,
        k.val,
        k.cor,
        `${k.chave} ${_eqF.cat === k.chave ? 'on' : ''} ${_eqF.cat && _eqF.cat !== k.chave ? 'off' : ''}`,
        `Gestor.eqFiltro('cat','${k.chave}')`,
        `aria-pressed="${_eqF.cat === k.chave}"`,
        k.valNotas
      ),
    }));
    if (c.folhaCat > 0) {
      linhasCat.push({
        val: c.folhaCat,
        html: linhaCat(
          '💼 Folha de pagamento',
          c.folhaCat,
          '#86efac',
          `cf-cat ${_eqF.cat ? 'off' : ''}`,
          'Gestor.abrirCustoFolha()',
          ''
        ),
      });
      linhasCat.sort((a, b) => b.val - a.val);
    }
    return `${_eqFiltrosHTML()}
      <div class="db-hero">
        <div class="db-hero-top">
          <div style="min-width:0">
            <div class="db-hero-lbl">${esc(catSel ? catSel.nome : quem)} · ${esc(rotulo)}</div>
            <div class="db-hero-val">${brl(c.total)}</div>
          </div>
          ${c.anterior === null ? '' : `<div class="eqp-delta">${chipDelta(c.totalNotas, c.anterior, false)}<small>${esc(c.comparacao)}${c.folha || c.extras ? ' · comparação só das notas' : ''}</small></div>`}
        </div>
        <div class="eqp-soma">${lado('colab', '👥 Colaboradores', c.colaboradores)}<span aria-hidden="true">+</span>${lado('empresa', '🏢 Empresa pagou', c.empresa)}</div>
        ${parcela}
        <div class="db-hero-meta">
          <span>${_eqQtd(c.lista.length, 'nota', 'notas')}</span>
          <span>${_eqQtd(c.nPessoas, 'colaborador', 'colaboradores')}</span>
          <span>média ${brl(c.media)}</span>
          ${c.tipos.map(([t, v]) => `<span>${esc(t)} ${brl(v)}</span>`).join('')}
        </div>
      </div>
      ${offline || !window.CustoFolha ? '' : '<button class="btn btn-primary btn-full cf-abrir" onclick="Gestor.abrirCustoFolha()">💼 Folha de pagamento</button><button class="btn btn-outline btn-full cf-abrir" onclick="Gestor.abrirNotasExtras()">📁 Notas extras</button>'}
      ${offline ? '' : _eqFatCardHTML(c, rotulo)}
      <div class="db-card">
        <div class="db-card-title"><span>Por categoria</span><span class="eqp-dica">${c.antCat ? esc(c.comparacao) + ' · ' : ''}toque para filtrar</span></div>
        ${linhasCat.length ? linhasCat.map((l) => l.html).join('') : '<p class="muted-p">Nenhuma despesa com esses filtros.</p>'}
      </div>
      ${_evoCard(`Evolução do gasto · ${ano}`, '', mes, c.evo)}
      <div class="db-card">
        <div class="db-card-title"><span>Quem mais gastou</span>${offline ? '' : `<button class="eqp-limpar" onclick="Gestor.eqAba('pessoas')">ver todos ›</button>`}</div>
        <div class="db-rank">
          ${
            top.length
              ? top
                  .map(
                    (p, i) => `
            <div class="db-rank-item" ${p.id && _eq.porId.has(p.id) && !offline ? `style="cursor:pointer" data-uid="${_at(p.id)}" onclick="Gestor.abrir(this.dataset.uid)"` : ''}>
              <div class="db-rank-meta">
                <span class="db-rank-pos">${i + 1}º</span>
                <span class="db-rank-name">${esc(p.nome)}</span>
                <span class="db-rank-val">${brl(p.val)}${c.antPessoa ? ' ' + chipDelta(p.val, _r2(c.antPessoa.get(p.id) || 0), false) : ''}</span>
              </div>
              <div class="db-rank-track"><div class="db-rank-fill" style="width:${Math.max(4, Math.round((p.val / maxTop) * 100))}%"></div></div>
            </div>`
                  )
                  .join('')
              : '<p class="muted-p">Nenhum gasto com esses filtros.</p>'
          }
        </div>
      </div>`;
  }

  function _eqPessoaHTML(m, pessoa, maxVal) {
    const { ns, rs, mes, ano, acumOk, antPorUser, antAnoPorUser, cvPorUser, currentUser } = _eq;
    const mns = ns.filter((n) => n.user_id === m.id);
    const mrs = rs.filter((r) => r.user_id === m.id);
    /* Faturamento (pagamento='empresa') não é gasto do bolso do
       colaborador — fica de fora do Gasto/Saldo RDM/RDA e aparece
       separado, como valor pago direto pela empresa em nome dele. */
    const mnsProprias = mns.filter((n) => n.pagamento !== 'empresa');
    const pagoEmpresaM = _eqSoma(mns.filter((n) => n.pagamento === 'empresa'));
    /* a folha é um total da empresa (01/12/2026) e a nota marcada "fora" continua da pessoa, só não conta no faturamento */
    const faturamentoM = _r2(_eqSoma(mns.filter(_eqPassaFat)));
    /* Recebido = repasse que conta no saldo: recarga do cartão (CV) fica de fora,
       como no app do colaborador e na ficha (28/09/2026) */
    const mrsConta = mrs.filter(_contaRecebido);
    const recargaM = _eqSoma(mrs.filter((r) => r.destino === 'recarga'));
    const rdmG = _eqSoma(mnsProprias.filter((n) => n.tipo === 'RDM'));
    const rdmR = _eqSoma(mrsConta.filter((r) => r.tipo === 'RDM'));
    const rdaG = _eqSoma(mnsProprias.filter((n) => n.tipo === 'RDA'));
    const rdaR = _eqSoma(mrsConta.filter((r) => r.tipo === 'RDA'));
    /* saldo ACUMULADO: o que sobrou (ou faltou) dos meses anteriores + recebido − gasto do mês */
    const ant = antPorUser.get(m.id) || { RDM: 0, RDA: 0 };
    const antAno = antAnoPorUser.get(m.id) || { RDM: 0, RDA: 0 };
    const rdmAcum = _r2(ant.RDM + rdmR - rdmG);
    const rdaAcum = _r2(ant.RDA + rdaR - rdaG);
    const cvM = cvPorUser.get(m.id);

    /* o Contador só visualiza e baixa relatórios: não lança nota nem tem saldo (14/10/2026) */
    const ehContador = m.role === 'contabilidade';
    const previaAberta = _previasAbertas.has(m.id);
    const canEdit = currentUser.role === 'admin' || currentUser.role === 'gestor';
    const semFoto = pessoa.notas.filter((n) => !n.foto_path).length;
    const semValor = pessoa.notas.filter((n) => Number(n.valor || 0) <= 0).length;
    const notasTxt = pessoa.notas.length
      ? _eqQtd(pessoa.notas.length, 'nota', 'notas') +
        (semFoto ? ` · <span class="alerta">${semFoto} sem foto</span>` : '') +
        (semValor ? ` · <span class="alerta">${semValor} sem valor</span>` : '')
      : 'Nenhuma nota';
    return `
      <div class="colab-card clicavel ${!ehContador && !pessoa.show ? 'eqp-zero' : ''}" data-busca="${_at(((m.nome || '') + ' ' + (m.email || '')).toLowerCase())}" data-uid="${_at(m.id)}" onclick="Gestor.abrir(this.dataset.uid)" title="Ver notas de ${_at(m.nome || m.email)}">
        <div class="colab-head">
          <div class="avatar ${m.foto_path ? 'clicavel' : ''}" data-foto="${_at(m.foto_path || '')}" data-nome="${_at(m.nome || m.email)}" data-sub="${_at(m.email)} · ${_at(m.role)}" title="Ver foto" onclick="if(this.dataset.foto){event.stopPropagation();Gestor.verFoto(this)}">${esc(ini(m.nome))}</div>
          <div class="colab-info">
            <div class="colab-nome">${esc(m.nome || m.email)}</div>
            <div class="colab-email">${esc(m.email)}</div>
          </div>
          <span class="role-pill role-${_at(m.role)}">${esc(m.role)}</span>${m.regime === 'cv' ? '<span class="role-pill" style="background:#0e7c86;color:#fff" title="Cartão corporativo">💳 CV</span>' : ''}
          ${'confirmado_em' in m && !m.confirmado_em ? '<span class="role-pill" style="background:#fef3c7;color:#92400e" title="Cadastro novo: confirme a entrada para liberar o app">🙋 aguardando liberação</span>' : ''}
          ${canEdit ? `<button class="btn-icon-sm" data-eid="${_at(m.id)}" title="Editar">✏️</button>` : ''}
          ${ehContador ? '' : `<button type="button" class="btn-icon-sm colab-mais ${previaAberta ? 'on' : ''}" aria-expanded="${previaAberta}" title="Prévia dos gastos" aria-label="Prévia dos gastos" data-uid="${_at(m.id)}" onclick="event.stopPropagation();Gestor.alternarPrevia(this,this.dataset.uid)">⋯</button>`}
          <span class="colab-seta">›</span>
        </div>
        ${
          ehContador
            ? ''
            : `<div class="eqp-gasto"><span class="colab-resumo">${notasTxt}</span><b>${brl(pessoa.show)}</b></div>
        ${_eqF.pag === 'todos' && pessoa.empresa ? `<div class="eqp-empresa">gasto do colaborador · + pago pela empresa ${brl(pessoa.empresa)} · faturamento ${brl(pessoa.val)}</div>` : ''}
        <span class="eqp-track"><span style="width:${pessoa.show ? Math.max(3, Math.round((pessoa.show / maxVal) * 100)) : 0}%;background:var(--primary-l)"></span></span>`
        }
        <div class="colab-previa" style="display:${previaAberta ? 'block' : 'none'}">
        ${_eqF.modo === 'anual' && !ehContador ? `<div class="colab-resumo">Prévia até ${MESES_LONGO[mes - 1]} de ${ano}:</div>` : ''}
        ${
          ehContador
            ? ''
            : cvM
              ? _balCvHTML(cvM, ano, acumOk)
              : `<div class="colab-bal">
          <div class="bal-box ${rdmAcum < 0 ? 'neg' : 'pos'}">
            <span class="bal-type">RDM${acumOk ? ' · saldo acumulado' : ' · só o mês'}</span>
            <span class="bal-val">${brl(rdmAcum)}</span>
            ${acumOk ? `<span class="bal-detail">Saldo do ano anterior ${brlInteiro(antAno.RDM)}</span>${mes > 1 ? `<span class="bal-detail">Meses anteriores de ${ano} ${brlInteiro(_r2(ant.RDM - antAno.RDM))}</span>` : ''}` : ''}
            <span class="bal-detail">Gasto ${brl(rdmG)}</span>
            <span class="bal-detail">Recebido ${brl(rdmR)}</span>
          </div>
          <div class="bal-box ${rdaAcum < 0 ? 'neg' : 'pos'}">
            <span class="bal-type">RDA${acumOk ? ' · saldo acumulado' : ' · só o mês'}</span>
            <span class="bal-val">${brl(rdaAcum)}</span>
            ${acumOk ? `<span class="bal-detail">Saldo do ano anterior ${brlInteiro(antAno.RDA)}</span>${mes > 1 ? `<span class="bal-detail">Meses anteriores de ${ano} ${brlInteiro(_r2(ant.RDA - antAno.RDA))}</span>` : ''}` : ''}
            <span class="bal-detail">Gasto ${brl(rdaG)}</span>
            <span class="bal-detail">Recebido ${brl(rdaR)}</span>
          </div>
        </div>`
        }
        ${recargaM && !ehContador ? `<div class="colab-resumo">💳 Recarga do cartão no mês: <b>${brl(recargaM)}</b> <span style="color:var(--text2)">(${cvM ? 'já está no saldo do cartão' : 'vai para o cartão, não entra no saldo'})</span></div>` : ''}
        ${mns.length && !ehContador ? `<div class="colab-resumo">🧮 Faturamento: <b>${brl(faturamentoM)}</b> <span style="color:var(--text2)">(soma de todas as despesas)</span></div>` : ''}
        ${pagoEmpresaM && !ehContador ? `<div class="colab-resumo">🏢 Pago direto pela empresa: <b>${brl(pagoEmpresaM)}</b> <span style="color:var(--text2)">(não entra no saldo)</span></div>` : ''}
        </div>
      </div>`;
  }

  /* Quem aparece na aba Pessoas e em que ordem. Serve à própria aba e ao "anterior / próxima" da ficha. */
  function _eqPessoasOrdenadas() {
    const { collabs, nsAno, ns } = _eq;
    /* nota "fora do faturamento" continua sendo gasto da pessoa (01/12/2026): conta no número grande e na quantidade;
       só sai de val, o faturamento, que fecha com o Resumo */
    const lista = (_eqF.modo === 'anual' ? nsAno : ns).filter(
      (n) => _eqPassaPessoa(n) && _eqPassaCat(n) && _eqPassaPag(n)
    );
    const porPessoa = new Map();
    lista.forEach((n) => {
      const id = n.user_id || null;
      if (!porPessoa.has(id)) porPessoa.set(id, []);
      porPessoa.get(id).push(n);
    });
    /* Lote 1 (17/11/2026): com "Todos" no pagamento, o número grande é o gasto do colaborador — o mesmo "Gasto no mês" da ficha —
       e o pago direto pela empresa vem na linha de baixo. val (tudo) continua sendo a soma que fecha com o Resumo. */
    const dados = (id) => {
      const notas = porPessoa.get(id) || [];
      const bruto = _eqSoma(notas);
      const val = _eqSoma(notas.filter(_eqPassaFat));
      const empresa = _eqSoma(notas.filter((n) => n.pagamento === 'empresa'));
      return { notas, val, empresa, show: _eqF.pag === 'todos' ? _r2(bruto - empresa) : bruto };
    };
    const visivel = (m) =>
      (_eqF.colab === 'todos' || m.id === _eqF.colab) && (_eqF.reg === 'todos' || _eqRegimeDe(m.id) === _eqF.reg);
    const pessoas = collabs.filter(visivel).map((m) => ({ m, p: dados(m.id) }));
    const nome = (x) => String(x.m.nome || x.m.email);
    pessoas.sort(
      _eqF.ord === 'nome'
        ? (a, b) => nome(a).localeCompare(nome(b))
        : (a, b) => b.p.show - a.p.show || nome(a).localeCompare(nome(b))
    );
    return { pessoas, porPessoa, dados, visivel };
  }

  function _eqPessoasHTML() {
    const { collabs, inativos, podeConsolidar } = _eq;
    const { pessoas, porPessoa, dados, visivel } = _eqPessoasOrdenadas();
    const maxVal = Math.max(1, ...pessoas.map((x) => x.p.show));
    const ord = (k, t) =>
      `<button class="seg-btn ${_eqF.ord === k ? 'active' : ''}" onclick="Gestor.eqFiltro('ord','${k}')">${t}</button>`;
    /* o que não tem cartão de pessoa ativa aparece numa linha própria: a soma da lista precisa fechar com o Resumo */
    const ativos = new Set(collabs.map((c) => c.id)),
      desativados = new Set(inativos.map((c) => c.id));
    const avulsas = [...porPessoa.keys()].filter(
      (id) =>
        !ativos.has(id) && !desativados.has(id) && (_eqF.colab === 'todos' || id === _eqF.colab) && _eqF.reg === 'todos'
    );
    return `${_eqFiltrosHTML()}
      <div class="busca-colab">
        <span class="busca-ico">🔍</span>
        <input class="inp" id="busca-colab" type="search" placeholder="Buscar pessoa…" autocomplete="off" value="${_at(_buscaTxt)}" oninput="Gestor.filtrar(this.value)">
      </div>
      <div class="eqp-ord"><span>${_eqQtd(pessoas.length, 'colaborador', 'colaboradores')}</span><div class="seg">${ord('gasto', 'Maior gasto')}${ord('nome', 'A–Z')}</div></div>
      <div class="colab-list">
        ${pessoas.map((x) => _eqPessoaHTML(x.m, x.p, maxVal)).join('')}
        ${avulsas
          .map(
            (id) => `<div class="colab-card">
          <div class="eqp-gasto"><span class="colab-nome">${esc(_eqNome(id))}</span><b>${brl(dados(id).val)}</b></div>
          <div class="colab-resumo">${_eqQtd(dados(id).notas.length, 'nota', 'notas')}</div>
        </div>`
          )
          .join('')}
        ${(() => {
          const c = _eqCalculos(),
            emp = c.folha + c.extras;
          return emp
            ? `<div class="colab-card eqp-da-empresa">
          <div class="eqp-gasto"><span class="colab-nome">🏢 Da empresa (folha e notas extras)</span><b>${brl(emp)}</b></div>
          <div class="colab-resumo">não é de nenhum colaborador · entra no faturamento do Resumo</div>
        </div>`
            : '';
        })()}
      </div>
      ${
        inativos.length
          ? `<details class="dash-card" style="margin-top:10px"><summary style="cursor:pointer;font-weight:800">🚫 Desativados (${inativos.length})</summary>
        <div class="colab-list" style="margin-top:8px;opacity:.85">${inativos
          .map(
            (m) => `
        <div class="colab-card" data-busca="${_at(((m.nome || '') + ' ' + (m.email || '')).toLowerCase())}">
          <div class="colab-head">
            <div class="avatar" data-foto="${_at(m.foto_path || '')}">${esc(ini(m.nome))}</div>
            <div class="colab-info">
              <div class="colab-nome">${esc(m.nome || m.email)}</div>
              <div class="colab-email">${esc(m.email)} · desativado${m.desativado_em ? ' em ' + FusoBR.data(m.desativado_em) : ''}</div>
            </div>
            ${podeConsolidar ? `<button class="btn-icon-sm" data-eid="${_at(m.id)}" title="Editar">✏️</button>` : ''}
          </div>
          ${visivel(m) && dados(m.id).val ? `<div class="eqp-gasto"><span class="colab-resumo">${_eqQtd(dados(m.id).notas.length, 'nota', 'notas')}</span><b>${brl(dados(m.id).val)}</b></div>` : ''}
        </div>`
          )
          .join('')}</div></details>`
          : ''
      }
      <div class="empty-state" id="busca-vazio" style="display:none">Ninguém com esse nome.</div>
      ${collabs.length ? '' : '<div class="empty-state">Nenhum colaborador encontrado.</div>'}`;
  }

  function _eqRelatoriosHTML() {
    const { ns, mes, ano, todos, podeConsolidar } = _eq;
    const rotulo = `${MESES_LONGO[mes - 1]} ${ano}`;
    /* Pago direto pela empresa (pagamento='empresa'): recorte do total — não entra no saldo de ninguém, mas é lançado pelo
       gestor/admin e precisa mostrar quem lançou cada uma. */
    const pagoEmpresa = ns.filter((n) => n.pagamento === 'empresa');
    const porLancador = new Map();
    pagoEmpresa.forEach((n) => {
      const lid = n.created_by || '';
      const cur = porLancador.get(lid) || {
        nome: todos.find((c) => c.id === lid)?.nome || 'Desconhecido',
        val: 0,
        qtd: 0,
      };
      cur.val += Number(n.valor || 0);
      cur.qtd++;
      porLancador.set(lid, cur);
    });
    const acoes = [
      podeConsolidar
        ? `<button class="btn btn-sm btn-outline" onclick="Gestor.abrirConvite()" title="Convidar por link (Contador, colaborador…)">✉️ Convidar</button>`
        : '',
      podeConsolidar && window.GDrive?.isConfigured?.()
        ? `<button class="btn btn-sm btn-outline" onclick="enviarFotosEquipeDrive()" title="Enviar fotos ao Drive">☁️ Fotos ao Drive</button>`
        : '',
      podeConsolidar
        ? `<button class="btn btn-sm btn-outline" onclick="switchView('rastreio')">🛰️ Rastreio</button>`
        : '',
      podeConsolidar
        ? `<button class="btn btn-sm btn-outline" onclick="switchView('repasses')">💸 Repasses</button>`
        : '',
    ].join('');
    return `<div class="dash-card">
        <div class="dash-card-title">📥 Relatórios da equipe</div>
        <div class="eqp-txt">${esc(rotulo)} · você marca quem entra</div>
        <div class="eqp-btns">
          <button class="btn btn-sm btn-primary" onclick="Gestor.abrirPdfEquipe()" title="Relatório do mês em PDF: escolha os colaboradores">📕 PDF do mês</button>
          <button class="btn btn-sm btn-outline" onclick="Gestor.abrirExcelEquipe()" title="Resumo do mês em Excel: escolha os colaboradores">📗 Excel do mês</button>
          <button class="btn btn-sm btn-outline" onclick="Gestor.abrirCvEquipe()" title="Planilhas no modelo da empresa (CV ou RDM/RDA, conforme o regime de cada um)">📗 Planilhas ${ano}</button>
        </div>
      </div>
      <div class="dash-card">
        <div class="dash-card-title">🏢 Pago direto pela empresa · ${esc(rotulo)}</div>
        <div style="font-size:22px;font-weight:800;color:var(--primary-d)">${brl(_eqSoma(pagoEmpresa))}</div>
        <div style="font-size:13px;color:var(--text2);margin-bottom:8px">${pagoEmpresa.length ? `${_eqQtd(pagoEmpresa.length, 'nota', 'notas')} sem passar pelo colaborador — já incluída no total do Resumo, não entra no saldo de ninguém` : 'Nenhuma nota paga direto neste mês'}</div>
        ${[...porLancador.values()]
          .sort((a, b) => b.val - a.val)
          .map(
            (p) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px;padding:4px 0;border-top:1px solid var(--border)">
          <span>Lançado por <b>${esc(p.nome)}</b></span>
          <span style="font-weight:700">${brl(p.val)} · ${_eqQtd(p.qtd, 'nota', 'notas')}</span>
        </div>`
          )
          .join('')}
        <div class="eqp-btns" style="margin-top:10px">
          ${
            pagoEmpresa.length
              ? `<button class="btn btn-sm btn-outline" onclick="Gestor.verNotasFaturamento(this, ${ano}, ${mes})">👁 Ver notas</button>
          <button class="btn btn-sm btn-outline" onclick="baixarRelatorioFaturamento()">📕 Baixar relatório (PDF)</button>`
              : ''
          }
          <button class="btn btn-sm btn-outline" onclick="baixarPlanilhaFaturamento()">📊 Planilha do ano (Excel)</button>
        </div>
        <div class="fat-notas" style="display:none;margin-top:8px"></div>
      </div>
      <div id="fech-quadro"></div>
      ${acoes ? `<div class="dash-card"><div class="dash-card-title">Mais ações</div><div class="eqp-btns">${acoes}</div></div>` : ''}`;
  }

  function _pintarEquipe({ topo = false } = {}) {
    if (!_eq || _detalheId) return;
    const { el, todos, sb, onRebuild, currentUser } = _eq;
    const y = el.scrollTop;
    if (_eq.offline) _eqF.aba = 'resumo';
    if (_custoAberto && !_eq.offline && window.CustoFolha) return _pintarCusto(topo);
    if (_extrasAberto && !_eq.offline && window.NotasExtras && window.CustoFolha) return _pintarExtras(topo);
    if (_fatAberto && !_eq.offline && window.FatAjuste && _eq.fora) return _pintarFat(topo);
    _fatAberto = false; // sem a lista de fora (ou sem internet) a tela não abre: volta ao Resumo
    const conteudo =
      _eqF.aba === 'pessoas' ? _eqPessoasHTML() : _eqF.aba === 'rel' ? _eqRelatoriosHTML() : _eqResumoHTML();
    el.innerHTML = `<div class="eqp">${_eqCabecalho()}${conteudo}</div>`;
    if (_evoScroll !== null) _restaurarRolagem(el);
    else el.scrollTop = topo ? 0 : y;
    if (_eqF.aba === 'rel') window.Fechamento?.pintar().catch(() => {}); // não segura a tela: o quadro aparece quando o servidor responder
    if (_eqF.aba === 'pessoas' && _buscaTxt) filtrar(_buscaTxt);
    el.querySelectorAll('[data-eid]').forEach((btn) =>
      btn.addEventListener('click', (e) => {
        e.stopPropagation(); // o cartão inteiro abre o detalhe
        const c = todos.find((x) => x.id === btn.dataset.eid);
        if (c) showEditModal(c, sb, onRebuild, currentUser);
      })
    );
  }

  const _cabecalhoMes = () => `<div class="db-header eqp-topo"><div class="mes-nav">
        <button class="btn-mes-nav" onclick="mudarMesEquipe(-1)" aria-label="Mês anterior">‹</button>
        <span class="mes-label">${MESES_LONGO[_eq.mes - 1]} ${_eq.ano}</span>
        <button class="btn-mes-nav" onclick="mudarMesEquipe(1)" aria-label="Próximo mês">›</button></div></div>`;

  /* a folha mostra o ano inteiro (build 687): a seta troca o ano */
  const _cabecalhoAno = () => `<div class="db-header eqp-topo"><div class="mes-nav">
        <button class="btn-mes-nav" onclick="mudarAnoEquipe(-1)" aria-label="Ano anterior">‹</button>
        <span class="mes-label">${_eq.ano}</span>
        <button class="btn-mes-nav" onclick="mudarAnoEquipe(1)" aria-label="Próximo ano">›</button></div></div>`;

  /* Folha de pagamento por linhas (build 687): as linhas do ano ficam em _eq.folhaLinhas; cada mudança devolve a lista nova */
  function _pintarCusto(topo) {
    const { el, mes, ano, sb, currentUser } = _eq;
    const y = el.scrollTop;
    window.CustoFolha.desenhar({
      el,
      cabecalho: _cabecalhoAno(),
      mes,
      ano,
      sb,
      usuarioId: currentUser.id,
      linhas: _eq.folhaLinhas || null,
      aoMudar: (linhas) => {
        if (!_eq || _eq.ano !== ano) return;
        _eq.folhaLinhas = linhas;
        if (_custoAberto) _pintarEquipe();
      },
      aoVoltar: fecharCustoFolha,
      aoRecarregar: _recarregarFolha,
    });
    el.scrollTop = topo ? 0 : y;
  }
  let _folhaSeq = 0; // descarta resposta atrasada da folha
  async function _recarregarFolha() {
    const atual = _eq;
    if (!atual) return;
    const seq = ++_folhaSeq;
    const linhas = await _folhaDoAno(atual.sb, atual.ano);
    if (_eq !== atual || seq !== _folhaSeq) return;
    if (!linhas) {
      toast('Não deu para carregar a folha. Confira a internet.', 'err');
      return;
    }
    _eq.folhaLinhas = linhas;
    _pintarEquipe();
  }

  /* Notas extras (01/12/2026): a lista do ano vem do servidor ao abrir a pasta e fica em _eq.extras ({ ano, lista|null }) */
  function _pintarExtras(topo) {
    const { el, mes, ano, sb } = _eq;
    const y = el.scrollTop;
    if (!_eq.extras || _eq.extras.ano !== ano) {
      el.innerHTML = `<div class="eqp cf nx"><button type="button" class="btn btn-outline cf-voltar" onclick="Gestor.fecharNotasExtras()">‹ Equipe</button>
        <h3 class="cf-titulo">📁 Notas extras</h3>${_cabecalhoMes()}<div class="db-card"><p>Carregando…</p></div></div>`;
      _carregarExtras();
      return;
    }
    window.NotasExtras.desenhar({
      el,
      cabecalho: _cabecalhoMes(),
      mes,
      ano,
      sb,
      lista: _eq.extras.lista,
      aoMudar: (lista) => {
        if (!_eq || _eq.ano !== ano) return;
        _eq.extras = { ano, lista };
        if (_extrasAberto) _pintarEquipe();
      },
      aoVoltar: fecharNotasExtras,
      aoRecarregar: () => {
        if (_eq) {
          _eq.extras = null;
          _pintarEquipe();
        }
      },
    });
    el.scrollTop = topo ? 0 : y;
  }
  async function _carregarExtras() {
    const atual = _eq,
      ano = atual.ano,
      seq = ++_extrasSeq;
    let lista = null;
    try {
      lista = await atual.sb.notasExtras.ano(ano);
    } catch (_) {
      lista = null;
    }
    if (_eq !== atual || seq !== _extrasSeq || !_extrasAberto) return;
    _eq.extras = { ano, lista };
    _pintarEquipe();
  }
  /* Notas do faturamento (01/12/2026): as notas do mês aberto, com a marca "fora" vinda do servidor */
  function _pintarFat(topo) {
    const { el, mes, ano, sb, ns } = _eq;
    const y = el.scrollTop;
    window.FatAjuste.desenhar({
      el,
      cabecalho: _cabecalhoMes(),
      mes,
      ano,
      sb,
      notas: ns,
      fora: _eq.fora,
      nomeDe: _eqNome,
      categoriaDe: (n) => {
        const k = _chaveCategoriaDetalhe(n);
        const c = CATEGORIAS_TODAS.find((x) => x.chave === k);
        return { chave: k, rotulo: c ? `${c.ico} ${c.nome}` : k };
      },
      aoSalvar: (ids) => {
        if (!_eq || _eq.ano !== ano) return;
        _eq.fora = new Set(ids.map(String));
        if (_fatAberto) _pintarEquipe();
      },
      aoVoltar: fecharFatAjuste,
    });
    el.scrollTop = topo ? 0 : y;
  }
  function abrirFatAjuste() {
    if (_eq && !_eq.offline && _eq.fora && window.FatAjuste) {
      _fatAberto = true;
      _custoAberto = false;
      _extrasAberto = false;
      _pintarEquipe({ topo: true });
    }
  }
  function fecharFatAjuste() {
    _fatAberto = false;
    _pintarEquipe({ topo: true });
  }
  function abrirNotasExtras() {
    if (_eq && !_eq.offline) {
      _extrasAberto = true;
      _custoAberto = false;
      _fatAberto = false;
      _pintarEquipe({ topo: true });
    }
  }
  /* atalho do menu: como o do total da folha, a pasta aparece quando a Equipe terminar de carregar */
  function pedirNotasExtras() {
    _detalheId = null;
    _fichaSeq++;
    _desarmarFicha();
    _eqF.aba = 'resumo';
    _extrasAberto = true;
    _custoAberto = false;
    _fatAberto = false;
  }
  function fecharNotasExtras() {
    _extrasAberto = false;
    _pintarEquipe({ topo: true });
  }
  function abrirCustoFolha() {
    if (_eq && !_eq.offline) {
      _custoAberto = true;
      _extrasAberto = false;
      _fatAberto = false;
      _pintarEquipe({ topo: true });
    }
  }
  /* atalho do menu: fecha a ficha que estiver aberta e deixa a lista pedida; ela aparece quando a Equipe terminar de carregar */
  function pedirCustoFolha() {
    _detalheId = null;
    _fichaSeq++;
    _desarmarFicha();
    _eqF.aba = 'resumo';
    _custoAberto = true;
    _extrasAberto = false;
    _fatAberto = false;
  }
  function fecharCustoFolha() {
    _custoAberto = false;
    _pintarEquipe({ topo: true });
  }

  /* Tocar de novo no mesmo filtro desliga: categoria e quem pagou funcionam como interruptor. */
  function eqFiltro(campo, valor) {
    if (!(campo in _EQ_FILTROS)) return;
    if (campo === 'cat' && _eqF.cat === valor) _eqF.cat = null;
    else if (campo === 'pag' && _eqF.pag === valor) _eqF.pag = 'todos';
    else _eqF[campo] = valor;
    _pintarEquipe();
  }
  function eqLimpar() {
    Object.assign(_eqF, { pag: 'todos', reg: 'todos', colab: 'todos', cat: null });
    _pintarEquipe();
  }
  function eqAba(aba) {
    _eqF.aba = aba;
    _custoAberto = false;
    _extrasAberto = false;
    _fatAberto = false;
    _pintarEquipe({ topo: true });
  }
  function definirAba(aba) {
    _eqF.aba = aba;
  } // quem chega por um link já cai na aba certa (aviso do Fechamento)
  function mudarPeriodo(delta) {
    if (_eqF.modo === 'anual' && _eqF.aba !== 'rel') mudarAnoEquipe(delta);
    else mudarMesEquipe(delta);
  }

  /* Sem internet o Resumo segue com o que está guardado no aparelho, como o antigo Dashboard. O saldo depende do histórico
     do servidor, então Pessoas e Relatórios esperam a conexão. Só gestor e admin têm as notas da equipe no aparelho. */
  function _eqDoAparelho(el, sb, currentUser, onRebuild, mes, ano) {
    if (navigator.onLine || !['gestor', 'admin'].includes(currentUser.role)) return false;
    const collabs = Object.values(equipePorId).filter((c) => c && c.ativo !== false);
    const nsAno = notas.concat(notasEquipe).filter((n) => !n.deleted && n.ano === ano);
    _eq = {
      el,
      sb,
      currentUser,
      onRebuild,
      todos: collabs,
      collabs,
      inativos: [],
      nsAno,
      ns: nsAno.filter((n) => n.mes === mes),
      rs: [],
      hist: null,
      mes,
      ano,
      offline: true,
      porId: new Map([[currentUser.id, currentUser], ...collabs.map((c) => [c.id, c])]),
    };
    _pintarEquipe();
    return true;
  }

  /* linhas da folha do ano; null = não carregou (o Resumo avisa e a tela não deixa lançar por cima do que não viu) */
  async function _folhaDoAno(sb, ano) {
    if (!window.CustoFolha || !sb.folhaLancamentos) return null;
    try {
      const r = await sb.folhaLancamentos.ano(ano);
      return r && Array.isArray(r.lancamentos) ? window.CustoFolha.linhas(r) : null;
    } catch (_) {
      return null;
    }
  }
  /* notas extras do ano ({ ano, lista|null }) e ids das notas fora do faturamento (Set|null), no mesmo estilo */
  async function _extrasDoAno(sb, ano) {
    if (!sb.notasExtras) return { ano, lista: null };
    try {
      const l = await sb.notasExtras.ano(ano);
      return { ano, lista: Array.isArray(l) ? l : null };
    } catch (_) {
      return { ano, lista: null };
    }
  }
  async function _foraDoFaturamento(sb) {
    if (!sb.faturamentoFora) return null;
    try {
      const r = await sb.faturamentoFora.lista();
      return Array.isArray(r?.ids) ? new Set(r.ids.map(String)) : null;
    } catch (_) {
      return null;
    }
  }

  /* ── Dashboard principal ──────────────────────────────── */
  async function renderDashboard(el, sb, currentUser, onRebuild, options = {}) {
    const mes = options.mes || FusoBR.partes().mes;
    const ano = options.ano || FusoBR.partes().ano;

    _ctx = { el, sb, currentUser, onRebuild };
    if (_detalheId) return renderColaborador(el, sb, currentUser, _detalheId, mes, ano);

    el.innerHTML = '<div class="loading-state"><div class="spin"></div><p>Carregando gestão…</p></div>';
    const podeConsolidar = currentUser.role === 'admin' || currentUser.role === 'gestor';
    try {
      const todos = await sb.colaboradores.listTodos();
      const collabs = todos.filter((c) => c.ativo !== false);
      const inativos = todos.filter((c) => c.ativo === false);

      /* o ANO inteiro (evolução e mês, com fotos e quem lançou) + o HISTÓRICO de todos os anos só
         com o que o saldo precisa: dele sai o saldo dos meses anteriores de cada colaborador.
         Se o histórico não carregar, a lista segue com o ano e avisa que o saldo é só do mês. */
      const [notasAno, repAno, hist, folhaLinhas, extras, fora] = await Promise.all([
        sb.notas.list({
          ano,
          fields:
            'user_id,tipo,subtipo,valor,data,mes,ano,foto_path,deleted,pagamento,created_by,razao_social,nota_extra',
        }),
        sb.repasses.list({ ano }),
        _historico(sb),
        _folhaDoAno(sb, ano),
        _extrasDoAno(sb, ano),
        _foraDoFaturamento(sb),
      ]);
      const acumOk = !!hist;
      const antPorUser = acumOk ? saldoAnteriorPorUsuario(hist.notas, hist.repasses, mes, ano) : new Map();
      const antAnoPorUser = acumOk ? saldoAnteriorPorUsuario(hist.notas, hist.repasses, 1, ano) : new Map(); // até dezembro do ano anterior (04/11/2026)
      const nsAno = (notasAno || []).filter((n) => !n.deleted);
      /* só o que foi RECEBIDO conta como repasse; pedido pendente (kind='requested') não é dinheiro na mão */
      const rsAno = (repAno || []).filter((r) => !r.deleted && (!r.kind || r.kind === 'received'));
      const ns = nsAno.filter((n) => n.mes === mes);
      const rs = rsAno.filter((r) => r.mes === mes);
      /* C.V. na lista (04/11/2026, decisão do dono): cartão e reembolso do ANO, os números da ficha e da planilha.
         Sem histórico sai só o movimento do ano, e o cartão de cada um diz isso. */
      const fonteN = acumOk ? hist.notas : nsAno,
        fonteR = acumOk ? hist.repasses : rsAno;
      const cvPorUser = new Map(
        collabs
          .filter((c) => c.regime === 'cv')
          .map((c) => [
            c.id,
            saldoCvDoAno(
              fonteN.filter((n) => n.user_id === c.id),
              fonteR.filter((r) => r.user_id === c.id),
              ano
            ),
          ])
      );
      /* quem carrega saldo de meses anteriores entra nos relatórios do mês mesmo sem lançar nada nele; no C.V. a conta é a do regime dele */
      /* 04/11/2026: o PDF do mês corta no fim do mês, então a marcação olha esse corte: quem tinha saldo no mês e zerou depois não pode vir desmarcado */
      const carregaNoMes = (id) => {
        const v = saldoCvAteMes(
          fonteN.filter((n) => n.user_id === id),
          fonteR.filter((r) => r.user_id === id),
          mes,
          ano
        );
        return [v.cartao, v.RDM, v.RDA].some((x) => Math.abs(x.saldo) > 0.004);
      };
      const comSaldoAnterior = [...antPorUser]
        .filter(([id, v]) => !cvPorUser.has(id) && (Math.abs(v.RDM) > 0.004 || Math.abs(v.RDA) > 0.004))
        .map(([id]) => id)
        .concat(acumOk ? [...cvPorUser.keys()].filter(carregaNoMes) : []);
      /* 04/11/2026: o modal manda `ids`, então quem só carrega saldo de ano anterior precisa vir marcado, senão fica fora do
         arquivo e do RESUMO. Olha cada conta do regime dele, como SaldoAnterior::quemCarrega no servidor. */
      const carregaSaldoAno = !acumOk
        ? []
        : collabs
            .filter((c) => {
              const s = saldoAnoAnterior(
                hist.notas.filter((n) => n.user_id === c.id),
                hist.repasses.filter((r) => r.user_id === c.id),
                ano
              );
              return (c.regime === 'cv' ? [s.cartao, s.reembRDM, s.reembRDA] : [s.RDM, s.RDA]).some(
                (v) => Math.abs(v) > 0.004
              );
            })
            .map((c) => c.id);
      /* para o modal "CV da equipe": quem entra na lista e quem movimentou no ano */
      _cvEquipe = {
        collabs,
        mes,
        ano,
        comLancAno: new Set([...nsAno, ...rsAno].map((x) => x.user_id).concat(carregaSaldoAno)),
        comLancMes: new Set([...ns, ...rs].map((x) => x.user_id).concat(comSaldoAnterior)),
      };
      _eq = {
        el,
        sb,
        currentUser,
        onRebuild,
        todos,
        collabs,
        inativos,
        nsAno,
        ns,
        rs,
        hist,
        acumOk,
        antPorUser,
        antAnoPorUser,
        cvPorUser,
        mes,
        ano,
        podeConsolidar,
        folhaLinhas,
        extras,
        fora,
        porId: new Map([[currentUser.id, currentUser], ...todos.map((c) => [c.id, c])]),
      };
      window._equipeCache = { collabs, notas: ns, repasses: rs, mes, ano };
      _pintarEquipe();
    } catch (e) {
      if (_eqDoAparelho(el, sb, currentUser, onRebuild, mes, ano)) return;
      el.innerHTML = `<div class="error-state">Erro ao carregar: ${esc(e.message)}</div>`;
    }
  }

  /* ── Detalhe de um colaborador ──────────────────────────
     Notas e repasses do mês, com o mesmo cartão da aba Notas (app.js:
     cardNotaHTML) — miniatura, ver anexo, editar, excluir — e os saldos. */
  async function renderColaborador(el, sb, currentUser, id, mes, ano) {
    _anoFicha = ano;
    /* 15/10/2026: a MESMA ficha redesenhada (nota corrigida, grupo trocado, repasse mexido) fica onde estava — antes o "Carregando…"
       encolhia a tela e a ficha voltava ao topo. Outro colaborador ou outro mês começam do topo, como sempre. A guarda de
       sequência impede que uma resposta atrasada de um redesenho antigo pinte por cima do mais novo (ou da lista, se a ficha
       foi fechada). */
    const chaveFicha = `${id}|${ano}|${mes}`;
    _chaveFichaAtual = chaveFicha;
    if (_filtroNotas && _filtroNotas.chave !== chaveFicha) _filtroNotas = null; // outro mês ou outra pessoa: lista inteira
    if (_filtroReps && _filtroReps.chave !== String(id)) _filtroReps = null; // outra pessoa: volta ao padrão; outro mês mantém
    if (_planDono !== `${id}|${ano}`) {
      _planDono = `${id}|${ano}`;
      _planAberto = null;
      _planFiltros = {};
    }
    const seq = ++_fichaSeq;
    const fichaAntes = el.querySelector('.cdet');
    if (_evoScroll === null && fichaAntes && fichaAntes.dataset.ficha === chaveFicha) _evoScroll = el.scrollTop;
    el.innerHTML = '<div class="loading-state"><div class="spin"></div><p>Carregando…</p></div>';
    try {
      /* notas fora do faturamento (01/12/2026): a lista da Equipe se já estiver na memória; null = não carregou (conta tudo e avisa) */
      const foraDaFicha = _eq?.fora ? Promise.resolve(_eq.fora) : _foraDoFaturamento(sb);
      const [colab, ns, rs, nsAno, histNotas, histReps, aguardando] = await Promise.all([
        sb.colaboradores.get(id).catch(() => null),
        sb.notas.list({ user_id: id, ano, mes, deleted: '0' }),
        sb.repasses.list({ user_id: id, ano, mes, deleted: '0' }),
        sb.notas.list({ user_id: id, ano, deleted: '0', fields: 'valor,mes,tipo,subtipo,pagamento' }).catch(() => []),
        /* histórico completo para o saldo acumulado (01/10/2026) */
        sb.notas
          .list({ user_id: id, deleted: '0', fields: 'valor,mes,ano,tipo,pagamento,data,subtipo,razao_social' })
          .catch(() => null),
        sb.repasses.list({ user_id: id, deleted: '0' }).catch(() => null),
        window.Fechamento ? Fechamento.aguardando() : [],
        (currentUser.role === 'admin' || currentUser.role === 'gestor') && sb.conferencias
          ? sb.conferencias
              .list({ dono_id: id })
              .then((l) => ({ ok: true, l }))
              .catch(() => ({ ok: false, l: [] }))
          : { ok: false, l: [] },
      ]).then((r) => {
        _conf = new Map((r[7].l || []).map((c) => [_confChave(c.tipo, c.registro_id), c]));
        _confOk = !!r[7].ok;
        return r;
      });
      if (seq !== _fichaSeq) return; // chegou depois de outro redesenho (ou de a ficha ser fechada): não pinta por cima
      if (!colab) {
        _evoScroll = null;
        fechar();
        return;
      }
      const notas = ns || [],
        reps = rs || [];
      _confReg = new Map([
        ...notas.map((n) => [_confChave('nota', n.id), n.updated_at]),
        ...reps.map((x) => [_confChave('repasse', x.id), x.updated_at]),
      ]);
      /* 24/09/2026: o app precisa achar o repasse pelo id para corrigir ou
         apagar — a ficha é quem tem a lista mais fresca. */
      window._repassesDaFicha = [...reps, ...(histReps || [])]; // o detalhe da faixa C.V. lista o ano inteiro, não só o mês aberto
      const soma = (arr) => arr.reduce((a, x) => a + Number(x.valor || 0), 0);
      const recebido = (r) => !r.kind || r.kind === 'received';
      /* recarga do cartão (CV) não é dinheiro que a pessoa recebeu — vai para
         o cartão. Mesma regra do app do colaborador (_repasseEhCarteira). */
      const ehRecargaR = (x) => x.destino === 'recarga';
      /* O que a empresa paga DIRETO (pagamento='empresa') não é dívida com o
         colaborador — fica fora do Gasto/Saldo (26/09/2026), senão o saldo
         mostraria uma dívida que a empresa já quitou na hora. "Faturamento"
         (pedido do Cleiton) é outra coisa: a soma de TODAS as despesas dele
         no período, pago por quem for — é só informativo, nunca entra no
         saldo. */
      const notasProprias = notas.filter((n) => n.pagamento !== 'empresa');
      const pagoEmpresa = notas.filter((n) => n.pagamento === 'empresa');
      const pagoEmpresaMes = soma(pagoEmpresa);
      /* a folha virou um total da empresa por mês (build 686): não entra mais no faturamento de uma pessoa. As notas marcadas
         "fora" continuam no gasto e no saldo; só saem do faturamento, como no Resumo e na aba Pessoas. */
      const fora = await foraDaFicha;
      if (seq !== _fichaSeq) return;
      const notasFat = fora ? notas.filter((n) => !fora.has(String(n.id))) : notas;
      const notasForaFat = fora ? notas.filter((n) => fora.has(String(n.id))) : [];
      const faturamentoMes = _r2(soma(notasFat));
      const foraSub = !fora
        ? ' · fora não carregou'
        : notasForaFat.length
          ? ` · ${notasForaFat.length} ${notasForaFat.length === 1 ? 'nota fora' : 'notas fora'} (${brl(soma(notasForaFat))})`
          : '';
      const g = (t) => soma(notasProprias.filter((n) => n.tipo === t));
      const r = (t) => soma(reps.filter((x) => x.tipo === t && recebido(x) && !ehRecargaR(x)));
      /* Saldo dos meses ANTERIORES ao aberto (01/10/2026): o que sobrou de
         repasse — ou ficou devendo — passa para o mês seguinte, como no app
         do colaborador (_saldoAcumuladoAte). Sem isto a ficha "zerava" na
         virada do mês e o repasse parecia ter sumido. */
      const chave = (o) => Number(o.ano) * 12 + Number(o.mes);
      const kAberto = ano * 12 + mes;
      const acumOk = Array.isArray(histNotas) && Array.isArray(histReps);
      const anterior = (t) =>
        !acumOk
          ? 0
          : soma(histReps.filter((x) => x.tipo === t && recebido(x) && !ehRecargaR(x) && chave(x) < kAberto)) -
            soma(histNotas.filter((n) => n.tipo === t && n.pagamento !== 'empresa' && chave(n) < kAberto));
      const antRDM = anterior('RDM'),
        antRDA = anterior('RDA');
      const anoAnt = acumOk ? saldoAnoAnterior(histNotas, histReps, ano) : null; // null = histórico não carregou: a tela diz isso, não inventa R$ 0,00
      const recebidos0 = reps.filter((x) => recebido(x) && !ehRecargaR(x));
      const gasto = g('RDM') + g('RDA');
      const rec = r('RDM') + r('RDA');
      /* Recebido dividido (16/10/2026, pedido do Cleiton): repasse com RDM e RDA, e a recarga do cartão à parte (regime CV).
         Só leitura — o saldo continua com a conta de sempre, que deixa a recarga de fora. */
      const recargas = reps.filter((x) => recebido(x) && ehRecargaR(x));
      const recargaTotal = soma(recargas);
      const _splitLinha = (rot, v) => `<span class="cdet-kpi-split"><span>${rot}</span><b>${brl(v)}</b></span>`;
      const _splitRDMRDA = (rdm, rda) =>
        `<span class="cdet-kpi-splits">${_splitLinha('RDM', rdm)}${_splitLinha('RDA', rda)}</span>`;
      const saldo = rec - gasto;

      /* Regime CV (16/10/2026, pedido do Cleiton): o gasto do mês se divide por QUEM PAGOU — o cartão da empresa
         ou a carteira do colaborador (a reembolsar). O saldo do C.V. é o da faixa abaixo (04/11/2026, decisão do dono);
         o `saldo` acima só aparece sem histórico. "A reembolsar" = carteira − reembolsos recebidos, ACUMULADO até o mês aberto,
         igual a _devedorDe() do app do colaborador (a recarga do cartão fica fora). */
      const ehCVcolab = colab.regime === 'cv' && colab.role !== 'contabilidade';
      const nCartao = notasProprias.filter((n) => n.pagamento !== 'carteira');
      const nCarteira = notasProprias.filter((n) => n.pagamento === 'carteira');
      const gastoCartao = soma(nCartao),
        gastoCarteira = soma(nCarteira);
      const aReembolsar = acumOk
        ? soma(histNotas.filter((n) => n.pagamento === 'carteira' && chave(n) <= kAberto)) -
          soma(histReps.filter((x) => recebido(x) && !ehRecargaR(x) && chave(x) <= kAberto))
        : gastoCarteira - rec;
      /* Faixa igual à da planilha (20/10/2026, pedido do Cleiton: "deixar igual mostra na planilha, lá os registros estão
         corretos"): por aba, no ANO — SALDO DO ANO ANTERIOR | TOTAL DE GASTO ACUMULADO | TOTAL RECEBIDO | SALDO = anterior +
         recebido − gasto (negativo = a empresa ainda deve; o anterior entrou em 04/11/2026). Cartão corporativo: gasto das
         notas fora da carteira × recargas. CV REEMBOLSO: gasto da carteira × reembolsos (repasses que não são recarga). */
      const planilhaCV =
        ehCVcolab && acumOk
          ? (() => {
              const doAno = (o) => Number(o.ano) === Number(ano);
              const ns1 = histNotas.filter((n) => doAno(n) && n.pagamento !== 'empresa');
              const rs1 = histReps.filter((x) => doAno(x) && recebido(x));
              const cartaoN = ns1.filter((n) => n.pagamento !== 'carteira'),
                carteiraN = ns1.filter((n) => n.pagamento === 'carteira');
              const porTipo = (arr, t) => soma(arr.filter((x) => x.tipo === t));
              const recargasA = rs1.filter(ehRecargaR),
                reembA = rs1.filter((x) => !ehRecargaR(x));
              const aba = (k, ico, nome, gastoL, recL) => ({
                k,
                ico,
                nome,
                gastoL,
                recL,
                gasto: soma(gastoL),
                rec: soma(recL),
                ant: k === 'cartao' ? anoAnt.cartao : anoAnt.reemb,
                antRDM: anoAnt.reembRDM,
                antRDA: anoAnt.reembRDA,
                gRDM: porTipo(gastoL, 'RDM'),
                gRDA: porTipo(gastoL, 'RDA'),
                rRDM: porTipo(recL, 'RDM'),
                rRDA: porTipo(recL, 'RDA'),
              });
              return [
                aba('cartao', '💳', 'Cartão corporativo', cartaoN, recargasA),
                aba('reemb', '💵', 'Repasse', carteiraN, reembA),
              ]; // "Repasse" na tela (13/11/2026, pedido do Cleiton); a aba do Excel segue CV REEMBOLSO
            })()
          : null;
      const semFoto = notas.filter((n) => !n.foto_path).length;
      const semValor = notas.filter((n) => Number(n.valor || 0) <= 0).length;
      const pendReps = reps.filter((x) => !recebido(x) && !x.atendido_em).length; // pedido já pago não é pendência (21/09/2026)

      /* RDM por categoria (barra proporcional) */
      const porCat = CATEGORIAS_TODAS.filter((c) => c.tipo === 'RDM')
        .map((c) => [
          `${c.ico} ${c.nome}`,
          soma(notasProprias.filter((n) => n.tipo === 'RDM' && _chaveCategoriaDetalhe(n) === c.chave)),
          c.chave,
        ])
        .filter(([, v, k]) => v > 0 || ['abastecimento', 'hospedagem', 'outros'].includes(k));
      const maxCat = Math.max(1, ...porCat.map((x) => x[1]));

      /* evolução do ano (só deste colaborador, sem Faturamento) */
      const nsAnoProprias = (nsAno || []).filter((n) => n.pagamento !== 'empresa');
      const totalAno = soma(nsAnoProprias);

      const podeEditar = currentUser.role === 'admin' || currentUser.role === 'gestor';
      /* o Contador só visualiza e baixa relatórios: a ficha dele traz só os dados da pessoa (14/10/2026) */
      const ehContador = colab.role === 'contabilidade';
      const bal = (t, ico, gasto, rec, ant, tp) => {
        const sd = centavos(ant + rec - gasto);
        const antAno = anoAnt ? anoAnt[tp] : 0;
        const miolo = `<span class="cdet-bal-ico">${ico}</span>
          <span class="cdet-bal-tipo">${t}</span>
          <span class="cdet-bal-val" title="Saldo acumulado até ${MESES_LONGO[mes - 1]}">${brl(sd)}</span>
          <span class="cdet-bal-det">Saldo acumulado${acumOk ? '' : ' (histórico indisponível — só o mês)'}<br>
            ${acumOk ? `Saldo do ano anterior <b>${brl(antAno)}</b>` : 'Saldo do ano anterior: indisponível, fora da conta'}<br>
            ${acumOk && mes > 1 ? `Meses anteriores de ${ano} <b>${brl(centavos(ant - antAno))}</b> · ` : ''}Recebido <b>${brl(rec)}</b> − Gasto <b>${brl(gasto)}</b></span>`;
        const cor = `cdet-bal ${sd < 0 ? 'neg' : 'pos'}`;
        return acumOk
          ? planToque(`reg-${tp}`, `Ver a conta do saldo ${tp}`, `${miolo}<span class="ver">Ver a conta ›</span>`, cor)
          : `<div class="${cor}">${miolo}</div>`;
      };
      const acumTotal = antRDM + antRDA + saldo;

      /* Detalhe da faixa C.V. (03/11/2026, pedido do Cleiton sobre o print): tocar em Total recebido lista os lançamentos que
         formam o valor; tocar no Saldo RDM ou RDA abre a conta daquele grupo, mês a mês. Tudo no ANO, como a faixa. */
      const centavos = (v) => Math.round(v * 100) / 100 || 0; // conta fechada dá resíduo de ponto flutuante, que sairia "-R$ 0,00"
      const planLancamentos = (lista) =>
        lista.length
          ? [...lista]
              .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))
              .map(
                (x) => `
          <div class="cdet-plan-rep">
            <span class="tipo-badge tipo-${_at(x.tipo)}">${esc(x.tipo)}</span>
            <div class="t"><span class="n">${esc(x.descricao || (ehRecargaR(x) ? 'Recarga do cartão' : 'Repasse recebido'))}</span><span class="s">${fmtData(x.data)}</span></div>
            <b class="v">${brl(x.valor)}</b>
            ${
              podeEditar
                ? `<div class="a">
              <button class="btn-icon-sm" title="Corrigir" aria-label="Corrigir" data-rep="${_at(x.id)}" onclick="editarRepasseDeOutro(this.dataset.rep)">✏️</button>
              <button class="btn-icon-sm danger" title="Excluir" aria-label="Excluir" data-rep="${_at(x.id)}" onclick="excluirRepasseDeOutro(this.dataset.rep)">🗑</button>
            </div>`
                : ''
            }
          </div>`
              )
              .join('')
          : `<div class="cdet-plan-vazio">Nenhum lançamento em ${ano}.</div>`;
      const planPag = (a) => (a.k === 'cartao' ? 'cartao' : 'carteira'); // mesmo valor do data-pag do cartão da nota
      const planFiltroGastos = (a) => {
        const chip = (t, rot, qtd) =>
          `<button type="button" class="btn btn-sm btn-outline" data-gf-tp="${t}" aria-pressed="false" onclick="Gestor.filtrarGastos('${a.k}','tp',this.dataset.gfTp)">${rot} ${qtd}</button>`;
        return `<div class="cdet-plan-filtro">
            <div class="cdet-plan-filtro-tipos" role="group" aria-label="Filtrar por tipo">${chip('', 'Todos', a.gastoL.length)}${['RDM', 'RDA'].map((t) => chip(t, t, a.gastoL.filter((n) => n.tipo === t).length)).join('')}</div>
            <div class="cdet-plan-filtro-datas">
              <label><span>De</span><input class="inp" type="date" data-gf-de data-ini="${ano}-01-01" min="${ano}-01-01" max="${ano}-12-31" onchange="Gestor.filtrarGastos('${a.k}','de',this.value)"></label>
              <label><span>Até</span><input class="inp" type="date" data-gf-ate data-fim="${ano}-12-31" min="${ano}-01-01" max="${ano}-12-31" onchange="Gestor.filtrarGastos('${a.k}','ate',this.value)"></label>
            </div>
          </div>
          <div class="cdet-plan-filtro-res" hidden><span class="txt"></span><button type="button" class="btn btn-sm btn-outline" onclick="Gestor.limparFiltroGastos('${a.k}')">Limpar filtro</button></div>`;
      };
      const planGasto = (
        a
      ) => `<div class="cdet-plan-det" data-painel="${a.k}-gasto"${a.gastoL.length ? ` data-gastos="${a.k}"` : ''} hidden>
          <div class="cdet-plan-det-tit">Gastos lançados em ${ano} · ${a.gastoL.length}</div>
          ${a.gastoL.length ? planFiltroGastos(a) : ''}
          ${
            a.gastoL.length
              ? [...a.gastoL]
                  .sort((p, q) => String(q.data || '').localeCompare(String(p.data || '')))
                  .map(
                    (n) => `
          <button type="button" class="cdet-plan-rep cdet-plan-nota" title="Abrir nas notas de ${MESES[Number(n.mes) - 1]}" data-pag="${planPag(a)}" data-tp="${_at(n.tipo)}" data-mes="${Number(n.mes)}" data-dia="${_at(String(n.data || '').slice(0, 10))}" data-valor="${Number(n.valor) || 0}" onclick="Gestor.irParaNotasDoMes(this.dataset.pag,this.dataset.tp,this.dataset.mes)">
            <span class="tipo-badge tipo-${_at(n.tipo)}">${esc(n.tipo)}</span>
            <span class="t"><span class="n">${esc(n.razao_social || 'Sem fornecedor')}</span><span class="s">${fmtData(n.data)}${n.subtipo ? ` · ${esc(n.subtipo)}` : ''}</span></span>
            <b class="v">${brl(n.valor)}</b><i aria-hidden="true">›</i>
          </button>`
                  )
                  .join('') + '<div class="cdet-plan-vazio" data-gf-vazio hidden>Nenhum gasto com este filtro.</div>'
              : `<div class="cdet-plan-vazio">Nenhum lançamento em ${ano}.</div>`
          }
        </div>`;
      const planRecebido = (a) => `<div class="cdet-plan-det" data-painel="${a.k}-rec" hidden>
          <div class="cdet-plan-det-tit">${a.k === 'cartao' ? 'Recargas lançadas' : 'Reembolsos lançados'} em ${ano} · ${a.recL.length}</div>
          ${planLancamentos(a.recL)}
        </div>`;
      const planContaHTML = (painel, titulo, conta, gL, rL, pag, t) => {
        const meses = [...new Set([...gL, ...rL].map((x) => Number(x.mes)))].sort((p, q) => p - q);
        const doMes = (arr, m) => soma(arr.filter((x) => Number(x.mes) === m));
        return `<div class="cdet-plan-det" data-painel="${painel}" hidden>
          <div class="cdet-plan-det-tit">${titulo}</div>
          <div class="cdet-plan-conta">${conta}</div>
          ${
            meses.length
              ? `<table class="cdet-plan-meses"><thead><tr><th>Mês</th><th>Gasto</th><th>Recebido</th></tr></thead><tbody>
            ${meses
              .map(
                (m) =>
                  `<tr><td>${MESES[m - 1]}</td><td>${
                    doMes(gL, m) > 0.004
                      ? `<button type="button" class="cdet-plan-mes" title="Abrir as notas ${t} de ${MESES[m - 1]}" data-pag="${pag}" data-tp="${t}" data-mes="${m}" onclick="Gestor.irParaNotasDoMes(this.dataset.pag,this.dataset.tp,this.dataset.mes)">${brl(doMes(gL, m))} ›</button>`
                      : brl(0)
                  }</td><td>${brl(doMes(rL, m))}</td></tr>`
              )
              .join('')}
          </tbody></table>`
              : ''
          }
          <div class="cdet-plan-det-tit">Recebido ${t} · ${rL.length}</div>
          ${planLancamentos(rL)}
        </div>`;
      };
      /* A conta aberta, uma parcela por linha; a primeira é sempre "Saldo do ano anterior" (04/11/2026). */
      const planContaLinhas = (linhas) =>
        linhas
          .map(
            ([rot, v], i) =>
              `<span class="cdet-plan-sep"${i === linhas.length - 1 ? ' style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(234,247,238,.3)"' : ''}><span style="min-width:0">${rot}</span><b style="margin-left:auto;flex:none">${brl(v)}</b></span>`
          )
          .join('');
      const planSaldo = (a, t) => {
        const gL = a.gastoL.filter((x) => x.tipo === t),
          rL = a.recL.filter((x) => x.tipo === t);
        const antT = t === 'RDM' ? a.antRDM : a.antRDA;
        return planContaHTML(
          `${a.k}-saldo-${t}`,
          `Saldo ${t} em ${ano}`,
          planContaLinhas([
            ['Saldo do ano anterior', antT],
            [`+ Recebido em ${ano}`, soma(rL)],
            [`− Gasto em ${ano}`, soma(gL)],
            [`= Saldo ${t}`, centavos(antT + soma(rL) - soma(gL))],
          ]),
          gL,
          rL,
          planPag(a),
          t
        );
      };
      /* Regime RDM/RDA (03/11/2026, pedido do Cleiton sobre o print): os cartões do saldo abrem a mesma conta, até o mês aberto. */
      const regSaldo = (t, gasto, rec, ant) => {
        const doPeriodo = (o) => Number(o.ano) === Number(ano) && chave(o) <= kAberto;
        return planContaHTML(
          `reg-${t}`,
          `Saldo ${t} até ${MESES[mes - 1]} de ${ano}`,
          planContaLinhas([
            ['Saldo do ano anterior', anoAnt[t]],
            ...(mes > 1 ? [[`+ Meses anteriores de ${ano}`, centavos(ant - anoAnt[t])]] : []),
            [`+ Recebido em ${MESES[mes - 1]}`, rec],
            [`− Gasto em ${MESES[mes - 1]}`, gasto],
            [`= Saldo ${t}`, centavos(ant + rec - gasto)],
          ]),
          histNotas.filter((n) => doPeriodo(n) && n.tipo === t && n.pagamento !== 'empresa'),
          histReps.filter((x) => doPeriodo(x) && x.tipo === t && recebido(x) && !ehRecargaR(x)),
          '',
          t
        );
      };
      const planLinha = (t, v) => `<span class="cdet-plan-sep"><span>${t}</span><b>${brl(v)}</b></span>`;
      const planToque = (painel, titulo, miolo, classe = '') =>
        `<button type="button" class="cdet-plan-toque ${classe}" data-painel="${painel}" aria-expanded="false" title="${titulo}" onclick="Gestor.alternarPlanilha(this.dataset.painel)">${miolo}</button>`;
      const planAbaHTML = (a) => {
        const sd = centavos(a.ant + a.rec - a.gasto),
          reemb = a.k === 'reemb';
        const sdT = (t) => centavos(t === 'RDM' ? a.antRDM + a.rRDM - a.gRDM : a.antRDA + a.rRDA - a.gRDA);
        const linhaSaldo = (t) =>
          planToque(
            `${a.k}-saldo-${t}`,
            `Ver a conta do saldo ${t}`,
            `<span>${t}</span><b>${brl(sdT(t))}</b><i aria-hidden="true">›</i>`,
            `cdet-plan-sep ${sdT(t) < -0.004 ? 'neg' : ''}`
          );
        return `<div class="cdet-plan-aba">
            <div class="cdet-plan-tit">${a.ico} ${a.nome} · ${ano}</div>
            <div class="cdet-plan-grade">
              <div class="cdet-plan-cel ${a.ant < -0.004 ? 'neg' : ''}"><span class="l">Saldo do ano anterior</span><b>${brl(a.ant)}</b>${
                reemb ? `${planLinha('RDM', a.antRDM)}${planLinha('RDA', a.antRDA)}` : ''
              }<span class="d">tudo até dezembro de ${ano - 1}${sentidoSaldo(a.ant) ? ` · ${sentidoSaldo(a.ant)}` : ''}</span></div>
              ${planToque(
                `${a.k}-gasto`,
                'Ver os lançamentos deste valor',
                `<span class="l">Total de gasto acumulado</span><b>${brl(a.gasto)}</b>${
                  reemb
                    ? `${planLinha('RDM', a.gRDM)}${planLinha('RDA', a.gRDA)}`
                    : `<span class="d">RDM ${brl(a.gRDM)} · RDA ${brl(a.gRDA)}</span>`
                }<span class="ver">Ver lançamentos ›</span>`,
                'cdet-plan-cel'
              )}
              ${planToque(
                `${a.k}-rec`,
                'Ver os lançamentos deste valor',
                `<span class="l">Total recebido</span><b>${brl(a.rec)}</b><span class="d">RDM ${brl(a.rRDM)} · RDA ${brl(a.rRDA)}</span><span class="ver">Ver lançamentos ›</span>`,
                'cdet-plan-cel'
              )}
              <div class="cdet-plan-cel ${sd < -0.004 ? 'neg' : ''}"><span class="l">Saldo</span><b>${brl(sd)}</b>${
                reemb ? `${linhaSaldo('RDM')}${linhaSaldo('RDA')}` : ''
              }<span class="d">${sd < -0.004 ? 'a empresa ainda deve' : 'anterior + recebido − gasto'}</span></div>
            </div>
            ${planGasto(a)}${planRecebido(a)}${reemb ? planSaldo(a, 'RDM') + planSaldo(a, 'RDA') : ''}
          </div>`;
      };

      /* Cartões do resumo do mês interativos (07/11/2026, pedido do Cleiton sobre o print), nos dois regimes:
         Gasto → RDM e RDA separados e as notas do mês; Recebido → repasses e recargas do mês, com corrigir e apagar;
         Saldo → RDM e RDA separados, cada um com a sua conta; Faturamento → do mês, aberto por categoria. Um painel por vez. */
      const MES_TXT = `${MESES_LONGO[mes - 1]} de ${ano}`;
      const pagNota = (n) =>
        n.pagamento === 'carteira' ? 'carteira' : n.pagamento === 'empresa' ? 'empresa' : 'cartao';
      const kpiToque = (painel, titulo, miolo, classe = '') =>
        `<button type="button" class="cdet-kpi link cdet-plan-toque ${classe}" data-painel="${painel}" aria-expanded="false" title="${titulo}" onclick="Gestor.alternarPlanilha(this.dataset.painel)">${miolo}<span class="cdet-kpi-ver">Ver detalhes ›</span></button>`;
      const kpiDet = (painel, titulo, miolo) => `<div class="cdet-plan-det cdet-kpi-det" data-painel="${painel}" hidden>
          <div class="cdet-kpi-det-hd"><div class="cdet-plan-det-tit">${titulo}</div><button type="button" class="btn btn-sm btn-outline" data-painel="${painel}" onclick="Gestor.alternarPlanilha(this.dataset.painel)">Fechar ✕</button></div>
          ${miolo}
        </div>`;
      const kpiTotais = (linhas) =>
        `<div class="cdet-kpi-det-tot">${linhas.map(([rot, v, cls]) => `<div class="${cls || ''}"><span>${rot}</span><b>${brl(v)}</b></div>`).join('')}</div>`;
      const kpiNotas = (lista) =>
        lista.length
          ? [...lista]
              .sort((p, q) => String(q.data || '').localeCompare(String(p.data || '')))
              .map(
                (n) => `
          <button type="button" class="cdet-plan-rep cdet-plan-nota" title="Abrir esta nota na lista" data-pag="${ehCVcolab ? pagNota(n) : ''}" data-tp="${_at(n.tipo)}" data-mes="${mes}" onclick="Gestor.irParaNotasDoMes(this.dataset.pag,this.dataset.tp,this.dataset.mes)">
            <span class="tipo-badge tipo-${_at(n.tipo)}">${esc(n.tipo)}</span>
            <span class="t"><span class="n">${esc(n.razao_social || 'Sem fornecedor')}</span><span class="s">${fmtData(n.data)}${n.subtipo ? ` · ${esc(n.subtipo)}` : ''}${ehCVcolab ? ` · ${{ carteira: '💵 carteira', cartao: '💳 cartão', empresa: '🏢 empresa' }[pagNota(n)]}` : ''}</span></span>
            <b class="v">${brl(n.valor)}</b><i aria-hidden="true">›</i>
          </button>`
              )
              .join('')
          : `<div class="cdet-plan-vazio">Nenhuma nota em ${MES_TXT}.</div>`;
      const kpiReps = (lista, vazio) =>
        lista.length ? planLancamentos(lista) : `<div class="cdet-plan-vazio">${vazio}</div>`;
      const kpiLancar = (destino) =>
        podeEditar
          ? `<button type="button" class="btn btn-sm btn-outline cdet-kpi-det-add" data-uid="${_at(colab.id)}" data-nome="${_at((colab.nome || colab.email || '').replace(/'/g, ''))}" onclick="abrirFormRepasse('received', null, { id: this.dataset.uid, nome: this.dataset.nome }${destino ? `, '${destino}'` : ''})">＋ ${destino === 'recarga' ? 'Lançar recarga' : 'Lançar repasse'}</button>`
          : '';
      const gCV = (pag, t) => soma(notasProprias.filter((n) => pagNota(n) === pag && n.tipo === t));
      const detGasto = kpiDet(
        'kpi-gasto',
        `Gasto em ${MES_TXT} · ${notasProprias.length} nota${notasProprias.length === 1 ? '' : 's'}`,
        kpiTotais([
          ['RDM · Despesas', g('RDM')],
          ['RDA · Alimentação', g('RDA')],
          ...(ehCVcolab
            ? [
                ['💵 Carteira (RDM / RDA)', gastoCarteira],
                ['💳 Cartão (RDM / RDA)', gastoCartao],
              ]
            : []),
          ['Total', gasto, 'tot'],
        ]) +
          (ehCVcolab
            ? `<div class="cdet-kpi-det-sub">💵 Carteira: RDM ${brl(gCV('carteira', 'RDM'))} · RDA ${brl(gCV('carteira', 'RDA'))}<br>💳 Cartão: RDM ${brl(gCV('cartao', 'RDM'))} · RDA ${brl(gCV('cartao', 'RDA'))}</div>`
            : '') +
          (pagoEmpresaMes
            ? `<div class="cdet-kpi-det-sub">🏢 Pago direto pela empresa: ${brl(pagoEmpresaMes)} (fora do gasto, entra no Faturamento)</div>`
            : '') +
          kpiNotas(notasProprias)
      );
      const repsMes = reps.filter((x) => recebido(x) && !ehRecargaR(x));
      const pedidosMes = reps.filter((x) => !recebido(x));
      const detRec = kpiDet(
        'kpi-rec',
        `${ehCVcolab ? 'Repasses recebidos' : 'Recebido'} em ${MES_TXT}`,
        kpiTotais([
          ['RDM', r('RDM')],
          ['RDA', r('RDA')],
          ['Total de repasses', rec, 'tot'],
          ...(ehCVcolab || recargas.length ? [['💳 Recarga do cartão', recargaTotal]] : []),
        ]) +
          `<div class="cdet-plan-det-tit">💰 Repasses · ${repsMes.length}</div>${kpiReps(repsMes, `Nenhum repasse recebido em ${MES_TXT}.`)}` +
          (ehCVcolab || recargas.length
            ? `<div class="cdet-plan-det-tit">💳 Recargas do cartão · ${recargas.length}</div>${kpiReps(recargas, `Nenhuma recarga em ${MES_TXT}.`)}`
            : '') +
          (pedidosMes.length
            ? `<div class="cdet-kpi-det-sub">⏳ ${pedidosMes.length} pedido${pedidosMes.length > 1 ? 's' : ''} de repasse no mês: veja em <a href="#" onclick="event.preventDefault();Gestor.irParaRepasses()">Repasses ↓</a></div>`
            : '') +
          `<div class="cdet-kpi-det-btns">${kpiLancar(ehCVcolab ? 'carteira' : '')}${ehCVcolab ? kpiLancar('recarga') : ''}</div>`
      );
      const detRecarga = ehCVcolab
        ? kpiDet(
            'kpi-recarga',
            `Recargas do cartão em ${MES_TXT}`,
            kpiTotais([
              ['RDM', soma(recargas.filter((x) => x.tipo === 'RDM'))],
              ['RDA', soma(recargas.filter((x) => x.tipo === 'RDA'))],
              ['Total', recargaTotal, 'tot'],
            ]) +
              kpiReps(recargas, `Nenhuma recarga em ${MES_TXT}.`) +
              `<div class="cdet-kpi-det-btns">${kpiLancar('recarga')}</div>`
          )
        : '';
      const sdMes = (t) => centavos(r(t) - g(t));
      const sdAcum = (t) => centavos((t === 'RDM' ? antRDM : antRDA) + r(t) - g(t));
      const detSaldo = kpiDet(
        'kpi-saldo',
        `Resultado do mês e saldo acumulado · ${MES_TXT}`,
        `<table class="cdet-plan-meses"><thead><tr><th></th><th>RDM</th><th>RDA</th></tr></thead><tbody>
          ${acumOk ? `<tr><td>Saldo anterior</td><td>${brl(centavos(antRDM))}</td><td>${brl(centavos(antRDA))}</td></tr>` : ''}
          <tr><td>+ Recebido no mês</td><td>${brl(r('RDM'))}</td><td>${brl(r('RDA'))}</td></tr>
          <tr><td>− Gasto no mês</td><td>${brl(g('RDM'))}</td><td>${brl(g('RDA'))}</td></tr>
          <tr><td><b>= Resultado do mês</b></td><td><b>${brl(sdMes('RDM'))}</b></td><td><b>${brl(sdMes('RDA'))}</b></td></tr>
          ${acumOk ? `<tr><td><b>= Saldo acumulado</b></td><td><b>${brl(sdAcum('RDM'))}</b></td><td><b>${brl(sdAcum('RDA'))}</b></td></tr>` : ''}
        </tbody></table>
        <div class="cdet-kpi-det-sub">${acumOk ? 'Saldo acumulado = saldo anterior + recebido − gasto. Negativo: a empresa ainda deve.' : 'Histórico indisponível: só o mês.'}</div>
        ${acumOk ? `<div class="cdet-kpi-det-btns">${['RDM', 'RDA'].map((t) => `<button type="button" class="btn btn-sm btn-outline" data-painel="reg-${t}" onclick="Gestor.alternarPlanilha(this.dataset.painel);document.querySelector('.cdet-bals-det')?.scrollIntoView({block:'start'})">Conta ${t} no ano ›</button>`).join('')}</div>` : ''}`
      );
      /* Faturamento por categoria: TODAS as notas do mês (inclusive o que a empresa pagou), como o valor do cartão. */
      const fatCats = CATEGORIAS_TODAS.map((c) => {
        const ns2 = notasFat.filter((n) => _chaveCategoriaDetalhe(n) === c.chave);
        return { rot: `${c.ico} ${c.nome}`, tipo: c.tipo, ns: ns2, v: soma(ns2) };
      })
        .filter((c) => c.ns.length)
        .sort((p, q) => q.v - p.v);
      const maxFat = Math.max(1, ...fatCats.map((c) => c.v));
      const fatPor = (pag) => soma(notasFat.filter((n) => pagNota(n) === pag));
      const empresaFat = soma(notasFat.filter((n) => n.pagamento === 'empresa'));
      const detFat = kpiDet(
        'kpi-fat',
        `Faturamento de ${MES_TXT} por categoria`,
        kpiTotais([
          ['RDM', soma(notasFat.filter((n) => n.tipo === 'RDM'))],
          ['RDA', soma(notasFat.filter((n) => n.tipo === 'RDA'))],
          ...(ehCVcolab
            ? [
                ['💵 Carteira', fatPor('carteira')],
                ['💳 Cartão', fatPor('cartao')],
              ]
            : [['Pago pelo colaborador', soma(notasFat.filter((n) => n.pagamento !== 'empresa'))]]),
          ...(empresaFat ? [['🏢 Pago pela empresa', empresaFat]] : []),
          ['Faturamento do mês', faturamentoMes, 'tot'],
        ]) +
          (notasForaFat.length
            ? `<div class="cdet-kpi-det-sub cdet-fat-fora">${notasForaFat.length} ${notasForaFat.length === 1 ? 'nota fora' : 'notas fora'} do faturamento (${brl(soma(notasForaFat))}): continuam no gasto e no saldo.</div>`
            : '') +
          (fatCats.length
            ? fatCats
                .map(
                  (c) => `
          <div class="cdet-cat">
            <span class="cdet-cat-rot">${c.rot}<small>${c.ns.length} nota${c.ns.length === 1 ? '' : 's'} · ${c.tipo}</small></span>
            <span class="cdet-cat-bar"><span style="width:${Math.round((c.v / maxFat) * 100)}%"></span></span>
            <span class="cdet-cat-val">${brl(c.v)}</span>
          </div>`
                )
                .join('')
            : `<div class="cdet-plan-vazio">Nenhuma despesa em ${MES_TXT}.</div>`)
      );

      if (typeof _voltarRodape === 'function') _voltarRodape('Gestor.fechar()', '‹ Equipe');
      /* 06/11/2026: a ficha mostra o dinheiro real e a planilha fica sem a nota até a conferência; quem compara os dois precisa saber por quê.
         Só até o ano aberto: nota de ano depois deste não mexe na planilha deste ano.
         Sem Faturamento: ele fica fora do saldo desta ficha e da planilha do colaborador, então não cria diferença entre os dois. */
      const pendentesDaFicha = (aguardando || []).filter(
        (n) => n.user_id === id && n.pagamento !== 'empresa' && Number(n.ano) <= ano
      );
      const avisoConferencia = pendentesDaFicha.length
        ? `<div class="cdet-pendente"><div>🕓 ${esc(Fechamento.frase(pendentesDaFicha, 'na planilha'))}. Esta tela já conta com ${pendentesDaFicha.length === 1 ? 'ela' : 'elas'}, então o saldo daqui e o da planilha podem ser diferentes até a conferência em Fechamento de mês.</div></div>`
        : '';
      let html = `${
        ehContador
          ? ''
          : `<div class="page-hd">
        <div class="mes-nav">
          <button class="btn-mes-nav" onclick="mudarMesEquipe(-1)">‹</button>
          <span class="mes-label">${MESES[mes - 1]} ${ano}</span>
          <button class="btn-mes-nav" onclick="mudarMesEquipe(1)">›</button>
        </div>
      </div>`
      }

      <div class="cdet" data-ficha="${_at(chaveFicha)}">
        ${_vizinhasHTML(id)}
        ${avisoConferencia}
        <div class="cdet-hero">
          <div class="avatar cdet-avatar ${colab.foto_path ? 'clicavel' : ''}" data-foto="${_at(colab.foto_path || '')}" data-nome="${_at(colab.nome || colab.email)}" data-sub="${_at(colab.email)} · ${_at(colab.role)}" title="Ver foto" onclick="if(this.dataset.foto){event.stopPropagation();Gestor.verFoto(this)}">${esc(ini(colab.nome))}</div>
          <div class="cdet-nome">${esc(colab.nome || colab.email)}</div>
          <div class="cdet-email">${esc(colab.email)}</div>
          <div class="cdet-pills"><span class="role-pill role-${_at(colab.role)}">${esc(colab.role)}</span>${ehContador ? '' : colab.regime === 'cv' ? '<span class="role-pill" style="background:#0e7c86;color:#fff">💳 CV · cartão corporativo</span>' : '<span class="role-pill" style="background:rgba(255,255,255,.14);color:#eef9f0">💰 RDM/RDA</span>'}${colab.ativo === false ? '<span class="role-pill" style="background:#fde2e2;color:#9b1c1c">🚫 desativado</span>' : ''}${'confirmado_em' in colab && !colab.confirmado_em ? '<span class="role-pill" style="background:#fef3c7;color:#92400e">🙋 aguardando liberação</span>' : ''}</div>
        </div>

        ${
          podeEditar && 'confirmado_em' in colab && !colab.confirmado_em
            ? `
        <div class="cdet-pendente">
          <b>🙋 Cadastro novo aguardando liberação</b>
          <p>${esc(colab.nome || colab.email)} criou a conta ${{ convite: 'pelo link de convite', google: 'entrando com o Google', livre: 'pelo cadastro do app' }[colab.criado_via] || 'pelo app'}${colab.created_at ? ' em ' + new Date(colab.created_at).toLocaleDateString('pt-BR') : ''} e só usa o app depois que você confirmar.</p>
          <div class="cdet-pendente-btns">
            <button class="btn btn-sm btn-primary" data-uid="${_at(colab.id)}" onclick="confirmarEntrada(this.dataset.uid, true, this)">✅ Confirmar entrada</button>
            <button class="btn btn-sm btn-danger-outline" data-uid="${_at(colab.id)}" onclick="confirmarEntrada(this.dataset.uid, false, this)">🚫 Recusar</button>
          </div>
        </div>`
            : ''
        }

        <!-- atalhos (Lote 1, 17/11/2026): descer direto às listas, sem rolar a ficha inteira -->
        <div class="cdet-atalhos">
          <button type="button" class="btn btn-sm btn-primary" onclick="Gestor.irParaNotas()">🧾 Notas ${notas.length} ↓</button>
          ${ehContador ? '' : `<button type="button" class="btn btn-sm btn-primary" onclick="Gestor.irParaRepasses()">💸 Repasses ${reps.length} ↓</button>`}
        </div>
        <!-- dashboard da ficha (05/11/2026): os indicadores vêm antes dos relatórios e ações -->
        ${ehContador || !ehCVcolab ? '' : `<div class="cdet-mais-wrap"><button type="button" class="btn btn-sm btn-outline cdet-mais ${_kpisAbertos ? 'on' : ''}" aria-expanded="${_kpisAbertos}" onclick="Gestor.alternarKpis(this)">📊 <span class="txt">${_kpisAbertos ? 'Esconder resumo do mês' : 'Abrir resumo do mês'}</span></button></div>`}
        ${
          ehContador
            ? ''
            : `<div class="cdet-kpis" ${ehCVcolab && !_kpisAbertos ? 'style="display:none"' : ''}>
          ${
            ehCVcolab
              ? `
          <div class="cdet-kpi link ${aReembolsar > 0.004 ? 'warn' : ''}" role="button" tabindex="0" data-filtro="carteira" title="Listar só as notas de carteira" onclick="Gestor.filtrarNotas('carteira')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();Gestor.filtrarNotas('carteira')}"><span class="cdet-kpi-ico">💵</span><span class="cdet-kpi-lbl">A pagar</span><span class="cdet-kpi-val">${brl(Math.max(aReembolsar, 0))}</span><span class="cdet-kpi-sub">${aReembolsar < -0.004 ? 'reembolsado a mais ' + brl(-aReembolsar) + ' · ' : ''}carteira − reembolsos${acumOk ? ' (acumulado)' : ' do mês'} · ${nCarteira.length} nota${nCarteira.length === 1 ? '' : 's'} no mês <span aria-hidden="true">↓</span></span></div>`
              : ''
          }
          ${kpiToque(
            'kpi-gasto',
            'Ver o gasto do mês por RDM e RDA',
            `<span class="cdet-kpi-ico">💸</span><span class="cdet-kpi-lbl">Gasto no mês</span><span class="cdet-kpi-val">${brl(gasto)}</span><span class="cdet-kpi-sub">${notasProprias.length} nota${notasProprias.length === 1 ? '' : 's'} em ${MESES[mes - 1]}</span>${_splitRDMRDA(g('RDM'), g('RDA'))}`
          )}
          ${kpiToque(
            'kpi-rec',
            'Ver os repasses e recargas do mês',
            `<span class="cdet-kpi-ico">💰</span><span class="cdet-kpi-lbl">${ehCVcolab ? 'Repasse recebido' : 'Recebido'}</span><span class="cdet-kpi-val">${brl(rec)}</span><span class="cdet-kpi-sub">${pendReps ? pendReps + ' pedido' + (pendReps > 1 ? 's' : '') + ' pendente' + (pendReps > 1 ? 's' : '') : `repasses de ${MESES[mes - 1]}`}</span>${_splitRDMRDA(r('RDM'), r('RDA'))}`
          )}
          ${
            ehCVcolab
              ? kpiToque(
                  'kpi-recarga',
                  'Ver as recargas do cartão do mês',
                  `<span class="cdet-kpi-ico">💳</span><span class="cdet-kpi-lbl">Recarga do cartão</span><span class="cdet-kpi-val">${brl(recargaTotal)}</span><span class="cdet-kpi-sub">${recargas.length ? recargas.length + ' recarga' + (recargas.length > 1 ? 's' : '') + ' no mês' : 'nenhuma no mês'}</span>${_splitRDMRDA(soma(recargas.filter((x) => x.tipo === 'RDM')), soma(recargas.filter((x) => x.tipo === 'RDA')))}`
                )
              : ''
          }
          ${
            planilhaCV
              ? ''
              : kpiToque(
                  'kpi-saldo',
                  'Ver o resultado do mês e o saldo acumulado, RDM e RDA separados',
                  `<span class="cdet-kpi-ico">📊</span><span class="cdet-kpi-lbl">Resultado do mês</span><span class="cdet-kpi-val">${brl(saldo)}</span><span class="cdet-kpi-sub">recebido − gasto em ${MESES[mes - 1]}${acumOk ? ` · saldo acumulado ${brl(acumTotal)}` : ''}</span>${_splitRDMRDA(sdMes('RDM'), sdMes('RDA'))}`,
                  saldo < 0 ? 'neg' : ''
                )
          }
          ${kpiToque(
            'kpi-fat',
            'Ver o faturamento do mês por categoria',
            `<span class="cdet-kpi-ico">🧮</span><span class="cdet-kpi-lbl">Faturamento do mês</span><span class="cdet-kpi-val">${brl(faturamentoMes)}</span><span class="cdet-kpi-sub">${MESES_LONGO[mes - 1]} · ${notasForaFat.length ? 'despesas que contam' : 'todas as despesas'}${esc(foraSub)}</span>${_splitRDMRDA(soma(notasFat.filter((n) => n.tipo === 'RDM')), soma(notasFat.filter((n) => n.tipo === 'RDA')))}`
          )}
          <div class="cdet-kpi ${semFoto || semValor ? 'warn link' : ''}" ${semFoto || semValor ? `role="button" tabindex="0" data-filtro="pend" title="Listar só as notas sem foto ou sem valor" onclick="Gestor.filtrarNotas('pend')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();Gestor.filtrarNotas('pend')}"` : ''}><span class="cdet-kpi-ico">${semFoto || semValor ? '⚠️' : '✅'}</span><span class="cdet-kpi-lbl">Pendências</span><span class="cdet-kpi-val">${semFoto + semValor}</span><span class="cdet-kpi-sub">${semFoto} sem foto · ${semValor} sem valor</span>${semFoto || semValor ? '<span class="cdet-kpi-ver">Ver quais ›</span>' : ''}</div>
        </div>
        <div class="cdet-kpis-det" ${ehCVcolab && !_kpisAbertos ? 'style="display:none"' : ''}>${detGasto}${detRec}${detRecarga}${planilhaCV ? '' : detSaldo}${detFat}</div>`
        }

        ${ehContador ? '' : `<div class="cdet-mais-wrap"><button type="button" class="btn btn-sm btn-outline cdet-mais ${_acoesAbertas ? 'on' : ''}" aria-expanded="${_acoesAbertas}" onclick="Gestor.alternarAcoes(this)">⋯ Relatórios e ações</button></div>`}
        <div class="cdet-acoes" style="display:${ehContador || _acoesAbertas ? 'grid' : 'none'}">
          ${
            ehContador
              ? ''
              : `${
                  colab.regime === 'cv'
                    ? `
          <button class="cdet-acao" data-uid="${_at(colab.id)}" data-nome="${_at(colab.nome || '')}" onclick="baixarRelatorioCv('xlsx',this.dataset.uid,this.dataset.nome)"><span class="cdet-acao-ico">📗</span><span class="cdet-acao-lbl">Planilha CV</span><span class="cdet-acao-sub">Excel ${ano}</span></button>
          <button class="cdet-acao" data-uid="${_at(colab.id)}" data-nome="${_at(colab.nome || '')}" onclick="baixarRelatorioCv('pdf',this.dataset.uid,this.dataset.nome)"><span class="cdet-acao-ico">📕</span><span class="cdet-acao-lbl">Planilha CV</span><span class="cdet-acao-sub">PDF ${ano}</span></button>`
                    : `
          <button class="cdet-acao" data-uid="${_at(colab.id)}" data-nome="${_at(colab.nome || '')}" onclick="baixarRelatorioRdmRda(this.dataset.uid,this.dataset.nome)"><span class="cdet-acao-ico">📗</span><span class="cdet-acao-lbl">Planilha RDM/RDA</span><span class="cdet-acao-sub">modelo · Excel ${ano}</span></button>
          <button class="cdet-acao" data-uid="${_at(colab.id)}" data-nome="${_at(colab.nome || '')}" onclick="baixarRelatorioRdmRda(this.dataset.uid,this.dataset.nome,'pdf')"><span class="cdet-acao-ico">📕</span><span class="cdet-acao-lbl">Planilha RDM/RDA</span><span class="cdet-acao-sub">PDF ${ano}</span></button>`
                }
          ${
            podeEditar
              ? colab.regime === 'cv'
                ? `
          <button class="cdet-acao" data-uid="${_at(colab.id)}" data-nome="${_at((colab.nome || colab.email || '').replace(/'/g, ''))}" onclick="abrirFormRepasse('received', null, { id: this.dataset.uid, nome: this.dataset.nome }, 'carteira')"><span class="cdet-acao-ico">💵</span><span class="cdet-acao-lbl">Lançar repasse</span><span class="cdet-acao-sub">carteira, entra direto no saldo</span></button>
          <button class="cdet-acao" data-uid="${_at(colab.id)}" data-nome="${_at((colab.nome || colab.email || '').replace(/'/g, ''))}" onclick="abrirFormRepasse('received', null, { id: this.dataset.uid, nome: this.dataset.nome }, 'recarga')"><span class="cdet-acao-ico">💳</span><span class="cdet-acao-lbl">Lançar recarga</span><span class="cdet-acao-sub">cartão corporativo, sem esperar pedido</span></button>
          `
                : `<button class="cdet-acao" data-uid="${_at(colab.id)}" data-nome="${_at((colab.nome || colab.email || '').replace(/'/g, ''))}" onclick="abrirFormRepasse('received', null, { id: this.dataset.uid, nome: this.dataset.nome })"><span class="cdet-acao-ico">💰</span><span class="cdet-acao-lbl">Lançar repasse</span><span class="cdet-acao-sub">entra direto no saldo</span></button>`
              : ''
          }
          <button class="cdet-acao" data-uid="${_at(colab.id)}" onclick="const u=this.dataset.uid;switchView('arquivos');setTimeout(()=>Arquivos.abrirColab(u),50)"><span class="cdet-acao-ico">📁</span><span class="cdet-acao-lbl">Arquivos</span><span class="cdet-acao-sub">fotos e ZIP</span></button>`
          }
          ${podeEditar ? `<button class="cdet-acao" id="cdet-editar"><span class="cdet-acao-ico">✏️</span><span class="cdet-acao-lbl">Editar</span><span class="cdet-acao-sub">papel, situação</span></button>` : ''}
        </div>

        ${
          ehContador
            ? ''
            : `${acumOk && !planilhaCV && !recebidos0.length && (antRDM > 0.004 || antRDA > 0.004) ? `<div class="colab-resumo" style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px 14px;margin-bottom:10px">ℹ️ Sem repasses em <b>${MESES_LONGO[mes - 1]}</b>, mas há saldo acumulado de meses anteriores: <b>RDM ${brl(antRDM)}</b> · <b>RDA ${brl(antRDA)}</b>.</div>` : ''}
        ${
          planilhaCV
            ? `<div class="cdet-plan">${planilhaCV.map(planAbaHTML).join('')}</div>`
            : `<div class="cdet-bals">${bal('RDM · Despesas', '🧾', g('RDM'), r('RDM'), antRDM, 'RDM')}${bal('RDA · Alimentação', '🍽️', g('RDA'), r('RDA'), antRDA, 'RDA')}</div>
          ${acumOk ? `<div class="cdet-bals-det">${regSaldo('RDM', g('RDM'), r('RDM'), antRDM)}${regSaldo('RDA', g('RDA'), r('RDA'), antRDA)}</div>` : ''}`
        }
        ${pagoEmpresaMes ? `<div class="colab-resumo" style="background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px 14px;margin-top:10px">🏢 Pago direto pela empresa: <b>${brl(pagoEmpresaMes)}</b> <span style="color:var(--text2)">(já incluso no Faturamento acima, não entra no saldo)</span></div>` : ''}

        <div class="dash-card">
          <div class="dash-card-title">RDM por categoria · ${MESES[mes - 1]}</div>
          ${porCat
            .map(
              ([rot, v]) => `
            <div class="cdet-cat">
              <span class="cdet-cat-rot">${rot}</span>
              <span class="cdet-cat-bar"><span style="width:${Math.round((v / maxCat) * 100)}%"></span></span>
              <span class="cdet-cat-val">${brl(v)}</span>
            </div>`
            )
            .join('')}
        </div>

        ${_evoCard(`Gasto no ano · ${ano}`, brl(totalAno), mes, nsAnoProprias)}`
        }
      </div>`;

      if (!ehContador) {
        const _podeSelNotas = podeEditar && notas.length && typeof selNotasBarraHTML === 'function';
        html += `<div class="section-hd" id="cdet-notas" style="flex-wrap:wrap;gap:8px 12px"><span>🧾 Notas · ${notas.length}</span><button class="btn btn-sm btn-outline" title="Voltar ao topo" aria-label="Voltar ao topo" onclick="Gestor.irParaTopoFicha()">↑ Topo</button>${_podeSelNotas ? `<button class="btn btn-sm btn-outline" id="nota-selbtn" onclick="selecionarNotas(!this.classList.contains('on'))">☑️ Selecionar</button>` : ''}</div>`;
        if (notas.length) {
          /* 03/11/2026 (pedido do Cleiton sobre o print): C.V. tem RDM e RDA de carteira e de cartão, com a mesma regra do data-pag do
           cartão da nota; o regime RDM/RDA não tem carteira nem cartão, então filtra só pelo grupo. */
          const _pagDe = (n) =>
            n.pagamento === 'carteira' ? 'carteira' : n.pagamento === 'empresa' ? 'empresa' : 'cartao';
          const _chipN = (pag, tp, rot) =>
            `<button type="button" class="btn btn-sm btn-outline" data-fn="${pag}:${tp}" aria-pressed="false" onclick="Gestor.filtrarNotas('${pag}','${tp}')">${rot} ${notas.filter((n) => _pagDe(n) === pag && n.tipo === tp).length}</button>`;
          html += `<div id="cdet-filtros-notas" style="display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;padding:0 6px">
          <button type="button" class="btn btn-sm btn-outline" data-fn="todas" aria-pressed="false" onclick="Gestor.filtrarNotas(null)">Todas ${notas.length}</button>
          ${
            ehCVcolab
              ? `${_chipN('carteira', 'RDM', '💵 RDM Carteira')}${_chipN('carteira', 'RDA', '💵 RDA Carteira')}${_chipN('cartao', 'RDM', '💳 RDM Cartão')}${_chipN('cartao', 'RDA', '💳 RDA Cartão')}`
              : ['RDM', 'RDA']
                  .map(
                    (t) =>
                      `<button type="button" class="btn btn-sm btn-outline" data-fn=":${t}" aria-pressed="false" onclick="Gestor.filtrarNotas(null,'${t}')">${t} ${notas.filter((n) => n.tipo === t).length}</button>`
                  )
                  .join('')
          }
          ${_confOk && podeEditar ? `<button type="button" class="btn btn-sm btn-outline" data-fn="falta" aria-pressed="false" onclick="Gestor.filtrarNotas('falta')">☐ Falta conferir <span class="conf-falta-n"></span></button>` : ''}
        </div>`;
        }
        html +=
          '<div id="cdet-filtro-info" class="cdet-filtro-info" style="display:none"><span class="txt"></span><button class="btn btn-sm btn-outline" onclick="Gestor.filtrarNotas(null)">Mostrar todas</button></div>';
        /* Conferir em lote (27/11/2026, fase 3 item 2): aparece com "☐ Falta conferir" ligado; _aplicarFiltroNotas conta e mostra */
        if (_confOk && podeEditar && notas.length) html += '<div id="cdet-lote" class="cdet-lote" hidden></div>';
        if (!notas.length) {
          html += '<div class="empty-state" style="padding:24px 14px">Nenhuma nota neste mês.</div>';
        } else if (typeof cardNotaHTML === 'function') {
          if (typeof garantirNotasNaLista === 'function') garantirNotasNaLista(notas);
          if (_podeSelNotas) html += selNotasBarraHTML();
          /* 30/11/2026: o selo "duplicada?" dos cartões da ficha confere as notas dela (do servidor) contra a equipe */
          if (typeof window._recalcularDuplicatas === 'function') window._recalcularDuplicatas(null, notas);
          /* data-lote (27/11/2026): pode entrar no "Conferir em lote" — com foto, com valor, sem duplicata e sem foto em branco.
           Duplicata pela mesma regra do sino, contra as notas da equipe inteira. */
          const _dups =
            typeof window._mapaDuplicatas === 'function'
              ? window._mapaDuplicatas(
                  (typeof notasEquipe !== 'undefined' && notasEquipe ? notasEquipe : []).concat(notas)
                )
              : new Map();
          const _branca = (n) => typeof window._fotoMarcadaEmBranco === 'function' && window._fotoMarcadaEmBranco(n);
          const _lote = (n) => !!n.foto_path && Number(n.valor || 0) > 0 && !_dups.has(n.id) && !_branca(n);
          html += `<div class="notas-list" id="notas-list">${notas
            .map((n) =>
              cardNotaHTML(n, 'eqthumb-', { semDono: true, cv: ehCVcolab }).replace(
                '<div class="nota-card ',
                `<div data-nid="${_at(n.id)}" data-val="${Number(n.valor) || 0}" data-pend="${!n.foto_path || Number(n.valor || 0) <= 0 ? '1' : ''}" data-lote="${_lote(n) ? '1' : ''}" class="nota-card `
              )
            )
            .join('')}</div>`;
        }

        /* 01/10/2026: a lista de repasses mostra de QUE MÊS é e tem a própria
         navegação — o seletor lá do alto ficava fora de vista, e o repasse
         lançado para outro mês parecia ter sumido. A conferência mês a mês
         agora se faz sem sair daqui. */
        const _hojeD = FusoBR.partes();
        const _ehMesAtual = mes === _hojeD.mes && ano === _hojeD.ano;
        const recebidos = reps.filter(recebido);
        const ehRecarga = (x) => x.destino === 'recarga';
        const recRDM = soma(recebidos.filter((x) => x.tipo === 'RDM' && !ehRecarga(x)));
        const recRDA = soma(recebidos.filter((x) => x.tipo === 'RDA' && !ehRecarga(x)));
        const recCartao = soma(recebidos.filter(ehRecarga));
        html += `<div class="section-hd" id="cdet-repasses" style="flex-wrap:wrap;gap:8px 12px">
        <span>💸 Repasses · ${reps.length}</span>
        <button class="btn btn-sm btn-outline" title="Voltar ao topo" aria-label="Voltar ao topo" onclick="Gestor.irParaTopoFicha()">↑ Topo</button>
        ${podeEditar && reps.length ? `<button class="btn btn-sm btn-outline" id="cdet-selbtn" onclick="Gestor.selecionarRepasses(!this.classList.contains('on'))">☑️ Selecionar</button>` : ''}
        <div class="mes-nav" style="margin-left:auto">
          <button class="btn-mes-nav" title="Mês anterior" onclick="Gestor.mesRepasses(-1)">‹</button>
          <span class="mes-label">${MESES_LONGO[mes - 1]} ${ano}</span>
          <button class="btn-mes-nav" title="Próximo mês" onclick="Gestor.mesRepasses(1)">›</button>
          ${_ehMesAtual ? '' : '<button class="btn btn-sm btn-outline" onclick="Gestor.mesRepasses(0)">Mês atual</button>'}
        </div>
      </div>`;
        if (reps.length) {
          html += `<div class="cdet-rep-resumo" style="display:flex;flex-wrap:wrap;gap:6px 16px;font-size:14px;margin:0 0 10px;padding:0 6px;color:#cfe8d6">
          <span>Recebido em ${MESES_LONGO[mes - 1]}:</span>
          <span><b>RDM</b> ${brl(recRDM)}</span>
          <span><b>RDA</b> ${brl(recRDA)}</span>
          ${recCartao ? `<span>💳 <b>Recarga do cartão</b> ${brl(recCartao)}</span>` : ''}
        </div>`;
        }
        const _sit = (x) => (recebido(x) ? 'rec' : x.atendido_em ? 'pago' : 'pend'); // situação do repasse: recebido, pedido pago ou pendente
        if (reps.length) {
          /* primeira vez na ficha desta pessoa: começa em RDM + Recebidos, a conta que o gestor confere (áudio do Paulo, 17/11/2026) */
          if (!_filtroReps || _filtroReps.chave !== String(id)) {
            _filtroReps = {
              chave: String(id),
              sit: 'rec',
              tp: reps.some((x) => x.tipo === 'RDM' && !ehRecarga(x)) ? 'RDM' : null,
            };
          }
          const _chip = (g, v, rot, n) =>
            `<button type="button" class="btn btn-sm btn-outline" data-fr="${g}:${v}" onclick="Gestor.filtrarReps('${g}','${v}')">${rot}${n === '' ? '' : ' ' + n}</button>`;
          const _nRec = reps.filter(ehRecarga).length;
          html += `<div id="cdet-filtros-rep" style="display:flex;flex-direction:column;gap:6px;margin:0 0 10px;padding:0 6px">
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><span style="font-size:12px;color:#cfe8d6;min-width:56px">Tipo</span>
            ${_chip('tp', 'todos', 'Todos', reps.length)}${_chip('tp', 'RDM', 'RDM', reps.filter((x) => x.tipo === 'RDM' && !ehRecarga(x)).length)}${_chip('tp', 'RDA', 'RDA', reps.filter((x) => x.tipo === 'RDA' && !ehRecarga(x)).length)}${_nRec ? _chip('tp', 'recarga', '💳 Recarga do cartão', _nRec) : ''}</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center"><span style="font-size:12px;color:#cfe8d6;min-width:56px">Situação</span>
            ${_chip('sit', 'rec', '✅ Recebidos', reps.filter((x) => _sit(x) === 'rec').length)}${_chip('sit', 'pago', '💸 Pedidos pagos', reps.filter((x) => _sit(x) === 'pago').length)}${_chip('sit', 'pend', '⏳ Pendentes', reps.filter((x) => _sit(x) === 'pend').length)}${_chip('sit', 'todos', 'Todos', '')}</div>
        </div>`;
          html +=
            '<div id="cdet-filtro-reps" class="cdet-filtro-info" style="display:none"><span class="txt"></span><button class="btn btn-sm btn-outline" onclick="Gestor.filtrarRepasses(null)">Limpar filtros</button></div>';
        }
        if (!reps.length) {
          html += `<div class="empty-state" style="padding:24px 14px">Nenhum repasse em ${MESES_LONGO[mes - 1]} de ${ano}. Use ‹ › para ver outros meses.</div>`;
        } else {
          if (podeEditar)
            html += `<div id="cdet-selbar" class="cdet-selbar" style="display:none">
          <span class="sel-qtd"></span>
          <a href="#" onclick="event.preventDefault();Gestor.marcarTodosRepasses(true)">marcar todos (<span id="cdet-seltodos-n">${reps.length}</span>)</a>
          <a href="#" onclick="event.preventDefault();Gestor.marcarTodosRepasses(false)">limpar</a>
          <button class="btn btn-sm btn-danger-outline sel-excluir" onclick="Gestor.excluirSelecionados()" disabled>🗑 Excluir</button>
          <button class="btn btn-sm btn-outline" onclick="Gestor.selecionarRepasses(false)">Cancelar</button>
        </div>`;
          html += `<div class="colab-list" id="cdet-replista">${reps
            .map(
              (x) => `
          <div class="rep-item cdet-rep" data-rid="${_at(x.id)}" data-dest="${ehRecarga(x) ? 'recarga' : 'repasse'}" data-tp="${_at(x.tipo)}" data-sit="${_sit(x)}" data-val="${Number(x.valor) || 0}" onclick="if(event.target.closest('button,input'))return;const c=this.querySelector('.rep-chk');if(c&&c.offsetParent){c.checked=!c.checked;Gestor.marcarRepasse(c.value,c.checked)}">
            ${podeEditar ? `<input type="checkbox" class="rep-chk" value="${_at(x.id)}" onchange="Gestor.marcarRepasse(this.value,this.checked)">` : ''}
            <span class="cdet-rep-ico">${recebido(x) ? '✅' : x.atendido_em ? '💸' : '⏳'}</span>
            <span class="tipo-badge tipo-${_at(x.tipo)}">${esc(x.tipo)}</span>
            <div style="flex:1;min-width:0">
              <div class="rep-desc">${esc(x.descricao || (recebido(x) ? 'Repasse recebido' : 'Solicitação de repasse'))}</div>
              <div class="cdet-rep-sub">${fmtData(x.data)} · ${recebido(x) ? 'recebido' : x.atendido_em ? 'pedido pago ✅' : 'pedido pendente'}${ehRecarga(x) ? ' · 💳 recarga do cartão' : ''}</div>
            </div>
            <span class="rep-val cdet-rep-val">${brl(x.valor)}</span>
            ${
              podeEditar
                ? `
            <div style="display:flex;gap:4px">
              <button class="btn-icon-sm" title="Corrigir este repasse" data-rep="${_at(x.id)}" onclick="editarRepasseDeOutro(this.dataset.rep)">✏️</button>
              <button class="btn-icon-sm danger" title="Excluir este repasse" data-rep="${_at(x.id)}" onclick="excluirRepasseDeOutro(this.dataset.rep)">🗑</button>
            </div>`
                : ''
            }
          </div>`
            )
            .join('')}</div>`;
        }
      }

      el.innerHTML = html;
      _restaurarRolagem(el);
      _selRep.clear(); // ficha nova (outro mês/colaborador): começa sem seleção
      if (typeof _selNotas !== 'undefined') _selNotas.clear(); // idem para as notas (app.js)
      if (podeEditar) _pintarConferidos();
      else _confOk = false; // a marca é só de gestor/admin
      _aplicarFiltroNotas(); // o filtro por Cartão/Carteira continua depois de corrigir ou excluir uma nota
      _aplicarFiltroReps(); // idem para Repasse/Recarga
      _aplicarPlanAberto(); // o detalhe da faixa C.V. continua aberto depois de corrigir um lançamento
      _aplicarFiltroGastos(); // e o filtro da lista de gastos também
      /* veio das setas da lista de repasses: volta para ela, não para o topo */
      if (_rolarParaRepasses) {
        _rolarParaRepasses = false;
        el.querySelector('#cdet-repasses')?.scrollIntoView({ block: 'start' });
      }
      if (_rolarParaNotas) {
        _rolarParaNotas = false;
        el.querySelector('#cdet-notas')?.scrollIntoView({ block: 'start' });
      }
      const be = el.querySelector('#cdet-editar');
      if (be) be.onclick = () => showEditModal(colab, sb, () => _ctx?.onRebuild?.(), currentUser);
      if (typeof _carregarMiniaturas === 'function') _carregarMiniaturas(notas, 'eqthumb-').catch(() => {});
    } catch (e) {
      if (seq !== _fichaSeq) return;
      _evoScroll = null; // a rolagem guardada era desta ficha; não deve sobrar para o próximo desenho
      el.innerHTML = `<div class="error-state">Erro ao carregar: ${esc(e.message)}</div>
        <div style="padding:14px"><button class="btn btn-outline" onclick="Gestor.fechar()">‹ Voltar</button></div>`;
    }
  }

  async function renderForExcel(sb, currentUser, mes, ano) {
    const collabs = await sb.colaboradores.list();
    /* histórico completo: o mês sai dele e o saldo ANTERIOR de cada colaborador também
       (01/10/2026). Sem histórico (offline/erro), cai no mês só — `anterior` fica null. */
    const hist = await _historico(sb);
    /* 06/11/2026: este Excel é relatório: nota que aguarda conferência fica fora do mês e do saldo, como no PDF da equipe */
    const aguardando = window.Fechamento ? await Fechamento.aguardando() : [];
    const fora = new Set(aguardando.map((n) => n.id));
    if (hist) hist.notas = hist.notas.filter((n) => !fora.has(n.id));
    let notas, repasses;
    if (hist) {
      const doMes = (o) => Number(o.ano) === ano && Number(o.mes) === mes;
      notas = hist.notas.filter(doMes);
      repasses = hist.repasses.filter(doMes);
    } else {
      [notas, repasses] = await Promise.all([
        sb.notas.list({
          ano,
          mes,
          fields: 'user_id,tipo,subtipo,valor,data,cnpj,razao_social,mes,ano,deleted,pagamento',
        }),
        sb.repasses.list({ ano, mes }),
      ]);
      notas = (notas || []).filter((n) => !fora.has(n.id));
    }
    const anterior = hist ? Object.fromEntries(saldoAnteriorPorUsuario(hist.notas, hist.repasses, mes, ano)) : null;
    /* C.V. no Excel (04/11/2026, decisão do dono): cartão e reembolso até o fim do mês, os números do PDF da equipe; null sem histórico */
    const cv = hist
      ? Object.fromEntries(
          (collabs || [])
            .filter((c) => c.regime === 'cv')
            .map((c) => [
              c.id,
              saldoCvAteMes(
                hist.notas.filter((n) => n.user_id === c.id),
                hist.repasses.filter((r) => r.user_id === c.id),
                mes,
                ano
              ),
            ])
        )
      : null;
    /* "Repasse" na planilha = só o que conta no saldo: sem pedido pendente e sem recarga do cartão */
    return {
      collabs: collabs || [],
      notas: (notas || []).filter((n) => !n.deleted),
      repasses: (repasses || []).filter(_contaRecebido),
      mes,
      ano,
      anterior,
      cv,
      aguardando,
    };
  }

  async function exportEquipeExcel(sb, currentUser, mes, ano, ids = []) {
    setLoading(true, 'Gerando a planilha da equipe…');
    try {
      let {
        collabs,
        notas,
        repasses,
        mes: m,
        ano: a,
        anterior,
        cv,
        aguardando,
      } = await renderForExcel(sb, currentUser, mes, ano);
      if (ids.length) {
        // só os marcados no seletor (21/09/2026)
        const sel = new Set(ids);
        collabs = collabs.filter((c) => sel.has(c.id));
        notas = notas.filter((n) => sel.has(n.user_id));
        repasses = repasses.filter((r) => sel.has(r.user_id));
      }
      const avisos = window.Fechamento
        ? Fechamento.avisos(aguardando, { ano: a, mes: m, ids: ids.length ? ids : null, onde: 'neste relatório' })
        : [];
      await Excel.exportarEquipe(notas, repasses, collabs, m, a, currentUser.nome, anterior, cv, avisos);
      toast(
        anterior
          ? 'Planilha gerada 📗'
          : 'Planilha gerada 📗 — sem o saldo dos meses anteriores (histórico indisponível)'
      );
    } catch (e) {
      toast('Erro ao exportar: ' + e.message, 'err');
    } finally {
      setLoading(false);
    }
  }

  /* ── Seletor de colaboradores (21/09/2026) ─────────────────
     Antes de gerar Excel, PDF ou Planilha CV da equipe, o gestor marca quem
     entra. Quem não movimentou no período começa desmarcado (a saída ficaria
     vazia). botoes = [{ label, title, primario, modo }]; onGerar(ids, modo). */
  function abrirSelecaoColabs({ titulo, dica, comLanc, etiqueta, segundos, botoes, onGerar, apenas = null }) {
    if (!_cvEquipe) {
      toast('Abra a Equipe com internet primeiro', 'err');
      return;
    }
    const collabs = apenas || _cvEquipe.collabs;
    const ov = document.createElement('div');
    ov.className = 'modal-overlay open';
    ov.innerHTML = `
      <div class="modal-card" onclick="event.stopPropagation()">
        <div class="modal-hd">
          <h3>${esc(titulo)}</h3>
          <button class="btn-close-modal">✕</button>
        </div>
        <div class="modal-bd">
          <p style="font-size:15px;color:var(--text2);line-height:1.5;margin-bottom:8px">${dica}</p>
          <div style="display:flex;gap:10px;font-size:14px;margin-bottom:8px">
            <a href="#" id="sel-todos">marcar todos</a> · <a href="#" id="sel-nenhum">desmarcar todos</a>
          </div>
          <div style="max-height:46vh;overflow:auto;border:1px solid var(--border);border-radius:8px;padding:6px 10px">
            ${collabs
              .map(
                (c) => `
              <label style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--border);font-size:15.5px;cursor:pointer">
                <input type="checkbox" class="sel-chk" value="${_at(c.id)}" ${comLanc.has(c.id) ? 'checked' : ''} style="width:18px;height:18px">
                <span style="flex:1">${esc(c.nome || c.email)} <span style="font-size:13px;color:var(--text2)">${c.regime === 'cv' ? '💳 CV' : '💰 RDM/RDA'}</span></span>
                ${comLanc.has(c.id) ? '' : `<span style="font-size:13px;color:var(--text2)">${esc(etiqueta)}</span>`}
              </label>`
              )
              .join('')}
          </div>
          <p id="sel-qtd" style="font-size:14px;color:var(--text2);margin-top:8px"></p>
        </div>
        <div class="modal-ft" style="flex-wrap:wrap">
          ${botoes.map((b) => `<button class="btn ${b.primario ? 'btn-primary' : 'btn-outline'}" data-modo="${_at(b.modo)}" title="${_at(b.title || '')}">${b.label}</button>`).join('')}
        </div>
      </div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener('click', (e) => {
      if (e.target === ov) close();
    });
    ov.querySelector('.btn-close-modal').onclick = close;
    const chks = () => [...ov.querySelectorAll('.sel-chk')];
    const marcados = () =>
      chks()
        .filter((c) => c.checked)
        .map((c) => c.value);
    const btns = [...ov.querySelectorAll('.modal-ft button')];
    const atualizar = () => {
      const n = marcados().length;
      const tempo = segundos ? ` · uns ${Math.max(segundos, n * segundos)} s para gerar` : '';
      ov.querySelector('#sel-qtd').textContent = n
        ? `${n} colaborador${n > 1 ? 'es' : ''} selecionado${n > 1 ? 's' : ''}${tempo}`
        : 'Ninguém selecionado';
      btns.forEach((b) => (b.disabled = !n));
    };
    chks().forEach((c) => (c.onchange = atualizar));
    ov.querySelector('#sel-todos').onclick = (e) => {
      e.preventDefault();
      chks().forEach((c) => (c.checked = true));
      atualizar();
    };
    ov.querySelector('#sel-nenhum').onclick = (e) => {
      e.preventDefault();
      chks().forEach((c) => (c.checked = false));
      atualizar();
    };
    atualizar();
    btns.forEach(
      (b) =>
        (b.onclick = () => {
          const ids = marcados();
          close();
          onGerar(ids, b.dataset.modo);
        })
    );
  }

  /* Planilhas da equipe no modelo da empresa (21/09/2026): cada pessoa sai
     no modelo do SEU regime — CV → Planilha CV; RDM/RDA → Planilha de RDM e
     RDA. Excel único (aba RESUMO + abas de cada um) ou ZIP. Base: quem lançou no ANO. */
  function abrirCvEquipe() {
    if (!_cvEquipe) {
      toast('Abra a Equipe com internet primeiro', 'err');
      return;
    }
    const { ano, comLancAno, collabs } = _cvEquipe;
    const nCV = collabs.filter((c) => c.regime === 'cv').length;
    abrirSelecaoColabs({
      titulo: `Planilhas da equipe · ${ano}`,
      dica: `Cada pessoa sai no modelo do seu regime: <b>💳 CV</b> → Planilha de C.V. (${nCV}); <b>💰 RDM/RDA</b> → Planilha de RDM e RDA (${collabs.length - nCV}). Quem não lançou nada em ${ano} e não traz saldo do ano anterior começa desmarcado.`,
      comLanc: comLancAno,
      etiqueta: 'sem lançamento no ano',
      segundos: 15,
      botoes: [
        { label: '🗜️ ZIP separado', title: 'Um arquivo .xlsx completo por pessoa (+ Resumo_Geral)', modo: 'zip' },
        {
          label: '📗 Excel único',
          title: 'Um só .xlsx: aba RESUMO + abas de cada pessoa',
          modo: 'unico',
          primario: true,
        },
      ],
      onGerar: (ids, modo) => window.baixarCvEquipe(ids, modo),
    });
  }

  /* Excel resumido e PDF do MÊS: base = quem lançou no mês escolhido. */
  function abrirExcelEquipe() {
    if (!_cvEquipe) {
      toast('Abra a Equipe com internet primeiro', 'err');
      return;
    }
    const { mes, ano, comLancMes } = _cvEquipe;
    abrirSelecaoColabs({
      titulo: `Excel da equipe · ${MESES[mes - 1]} ${ano}`,
      dica: `Resumo do mês (saldo anterior, gasto, repasse e saldo acumulado RDM/RDA por pessoa; quem é do C.V. sai num quadro próprio de cartão e reembolso, até o fim do mês). Quem não lançou nada em ${MESES[mes - 1]} e não tem saldo de meses anteriores começa desmarcado.`,
      comLanc: comLancMes,
      etiqueta: 'sem lançamento no mês',
      botoes: [{ label: '📗 Gerar Excel', modo: 'xlsx', primario: true }],
      onGerar: (ids) => window.exportExcelEquipe(ids),
    });
  }
  function abrirPdfEquipe() {
    if (!_cvEquipe) {
      toast('Abra a Equipe com internet primeiro', 'err');
      return;
    }
    const { mes, ano, comLancMes } = _cvEquipe;
    abrirSelecaoColabs({
      titulo: `Relatório da equipe (PDF) · ${MESES[mes - 1]} ${ano}`,
      dica: `Resumo do mês, quadro por colaborador (com o saldo acumulado dos meses anteriores) e as notas e repasses de cada um. Quem não lançou nada em ${MESES[mes - 1]} e não tem saldo de meses anteriores começa desmarcado.`,
      comLanc: comLancMes,
      etiqueta: 'sem lançamento no mês',
      botoes: [{ label: '📕 Gerar PDF', modo: 'pdf', primario: true }],
      onGerar: (ids) => window.baixarRelatorioEquipe(ids),
    });
  }

  /* ── Convidar por link (21/09/2026, reunião) ─────────────────
     Gestor/admin gera um link com o papel já definido (Contador, p.ex.)
     e manda pelo WhatsApp. Quem abre cria a conta com aquele papel. Uso
     único, vale 7 dias. Só o admin convida gestor. */
  const PAPEL_NOME = {
    colaborador: 'Colaborador',
    gestor: 'Gestor',
    admin: 'Administrador',
    contabilidade: 'Contador',
  };
  async function abrirConvite() {
    const sb = _ctx?.sb,
      eu = _ctx?.currentUser || window.user || {};
    if (!sb) {
      toast('Abra a Equipe com internet primeiro', 'err');
      return;
    }
    if (!(eu.role === 'admin' || eu.role === 'gestor')) {
      toast('Só gestor ou admin convida', 'err');
      return;
    }
    const ov = document.createElement('div');
    ov.className = 'modal-overlay open';
    ov.innerHTML = `
      <div class="modal-card" onclick="event.stopPropagation()">
        <div class="modal-hd">
          <h3>✉️ Convidar por link</h3>
          <button class="btn-close-modal">✕</button>
        </div>
        <div class="modal-bd">
          <p style="font-size:15px;color:var(--text2);line-height:1.5;margin-bottom:10px">
            Gere um link e mande pelo WhatsApp. Quem abrir cria a conta <b>já com o papel escolhido</b>. O link serve para <b>uma</b> pessoa e vale <b>7 dias</b>.
          </p>
          <label class="lbl">Papel</label>
          <select class="inp" id="cv-role">
            <option value="contabilidade" selected>Contador — só vê e baixa relatórios</option>
            <option value="colaborador">Colaborador — lança as próprias notas</option>
            <option value="gestor">Gestor — vê e administra a equipe</option>
          </select>
          <label class="lbl">Nome de quem vai entrar (opcional)</label>
          <input class="inp" id="cv-nome" type="text" placeholder="Ex.: Maria do Contador" autocapitalize="words">
          <button class="btn btn-primary btn-full" id="cv-gerar" style="margin-top:10px">🔗 Gerar link</button>
          <div id="cv-resultado" style="display:none;margin-top:12px;padding:10px;border:1px solid var(--border);border-radius:10px">
            <div style="font-size:14px;color:var(--text2);margin-bottom:6px">Link gerado (vale 7 dias):</div>
            <input class="inp" id="cv-url" readonly style="font-size:14px" onclick="this.select()">
            <div style="display:flex;gap:8px;margin-top:8px">
              <button class="btn btn-outline" id="cv-copiar" style="flex:1">📋 Copiar</button>
              <a class="btn btn-primary" id="cv-whats" style="flex:1;text-align:center;text-decoration:none" target="_blank" rel="noopener">💬 WhatsApp</a>
            </div>
          </div>
          <details style="margin-top:12px;font-size:15px">
            <summary style="cursor:pointer;color:var(--text2)">Convites recentes</summary>
            <div id="cv-lista" style="margin-top:8px;color:var(--text2)">Carregando…</div>
          </details>
        </div>
        <div class="modal-ft"><button class="btn btn-outline" id="cv-fechar">Fechar</button></div>
      </div>`;
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener('click', (e) => {
      if (e.target === ov) close();
    });
    ov.querySelector('.btn-close-modal').onclick = close;
    ov.querySelector('#cv-fechar').onclick = close;

    const listar = async () => {
      const box = ov.querySelector('#cv-lista');
      try {
        const itens = await sb.convites.lista();
        if (!itens.length) {
          box.textContent = 'Nenhum convite ainda.';
          return;
        }
        box.innerHTML = itens
          .map((c) => {
            const st = c.usado_em
              ? `✅ usado por ${esc(c.usado_por || '—')} em ${fmtData(c.usado_em)}`
              : c.valido
                ? `⏳ aguardando · vence ${fmtData(c.expira_em)}`
                : '⌛ vencido';
            return `<div style="padding:6px 0;border-bottom:1px solid var(--border)"><b>${esc(PAPEL_NOME[c.role] || c.role)}</b>${c.nome ? ' · ' + esc(c.nome) : ''}<br><span style="font-size:13.5px">${st} · por ${esc(c.criado_por || '')}</span></div>`;
          })
          .join('');
      } catch (e) {
        box.textContent = 'Não carregou: ' + e.message;
      }
    };
    listar();

    ov.querySelector('#cv-gerar').onclick = async () => {
      const role = ov.querySelector('#cv-role').value,
        nome = ov.querySelector('#cv-nome').value.trim();
      const btn = ov.querySelector('#cv-gerar');
      btn.disabled = true;
      try {
        const r = await sb.convites.criar(role, nome);
        ov.querySelector('#cv-url').value = r.url;
        const msg = `Olá${nome ? ', ' + nome : ''}! Este é o seu convite para entrar no PETERMANN - DESPESAS como ${PAPEL_NOME[role] || role}. Abra o link no celular e crie sua conta (vale 7 dias): ${r.url}`;
        ov.querySelector('#cv-whats').href = 'https://wa.me/?text=' + encodeURIComponent(msg);
        ov.querySelector('#cv-resultado').style.display = '';
        ov.querySelector('#cv-copiar').onclick = async () => {
          try {
            await navigator.clipboard.writeText(r.url);
            toast('Link copiado 📋');
          } catch (_) {
            ov.querySelector('#cv-url').select();
            toast('Selecione e copie o link', 'err');
          }
        };
        listar();
      } catch (e) {
        toast('Não gerou: ' + e.message, 'err');
      } finally {
        btn.disabled = false;
      }
    };
  }

  /* Excel anual RDM/RDA de outro colaborador (21/09/2026): usa as notas/repasses
     da equipe que já estão neste aparelho (notasEquipe / repassesEquipe). */
  /* ── Modal edição de colaborador (gestor e admin) ─────── */
  function showEditModal(colab, sb, onSaved, currentUser) {
    const eu = currentUser || window.user || {};
    const ehAdmin = eu.role === 'admin';
    const souEu = colab.id === eu.id;
    /* Gestor é o cargo maior da empresa; "admin" é o papel técnico de quem
       cuida do sistema (22/09/2026). Os dois editam nome, papel e regime de
       QUALQUER um — inclusive o gestor rebaixar um admin. Só não se mexe no
       próprio papel. O servidor repete a mesma regra. */
    const podeEditar = !souEu && (ehAdmin || eu.role === 'gestor');
    const podeRegime = podeEditar;
    /* Atividade em campo (08/11/2026): gestor/admin ligam para qualquer um, inclusive para si. */
    const podeCampo = (ehAdmin || eu.role === 'gestor') && colab.role !== 'contabilidade';
    const papeis = ROLES;
    const inativo = colab.ativo === false;
    const ov = document.createElement('div');
    ov.className = 'modal-overlay open';
    ov.innerHTML = `
      <div class="modal-card" onclick="event.stopPropagation()">
        <div class="modal-hd">
          <h3>Editar Colaborador</h3>
          <button class="btn-close-modal">✕</button>
        </div>
        <div class="modal-bd">
          <label class="lbl">Nome</label>
          <input class="inp" id="g-nome" value="${_at(colab.nome || '')}" autocapitalize="words" ${podeEditar || (ehAdmin && souEu) ? '' : 'disabled'}>
          <label class="lbl">Papel</label>
          <select class="inp" id="g-role" ${podeEditar && !souEu ? '' : 'disabled'}>
            ${papeis.map((r) => `<option value="${r}"${r === colab.role ? ' selected' : ''}>${PAPEL_TXT[r] || r}</option>`).join('')}
          </select>
          ${
            souEu
              ? '<p style="font-size:14px;color:var(--text2);line-height:1.4;margin-top:4px">Você não muda o próprio papel — peça a outro gestor.</p>'
              : '<p style="font-size:14px;color:var(--text2);line-height:1.4;margin-top:4px"><b>Gestor</b> é o cargo maior: vê a equipe, edita papéis e cuida do sistema. <b>Administrador</b> é o papel técnico de quem mantém o app — faz o mesmo que o gestor.</p>'
          }
          <label class="lbl">Regime de despesas</label>
          <select class="inp" id="g-regime" ${podeRegime && colab.role !== 'contabilidade' ? '' : 'disabled'}>
            <option value="rdm_rda"${(colab.regime || 'rdm_rda') === 'rdm_rda' ? ' selected' : ''}>💰 RDM/RDA — recebe dinheiro em conta; gera Excel RDM/RDA</option>
            <option value="cv"${colab.regime === 'cv' ? ' selected' : ''}>💳 CV — cartão corporativo; repasse do que sai do bolso; gera Planilha CV</option>
          </select>
          <p style="font-size:14px;color:var(--text2);line-height:1.4;margin-top:4px">Mudar o regime troca as telas e os relatórios da pessoa. As notas já lançadas continuam como estão.</p>
          ${
            podeCampo
              ? `
          <label class="lbl" style="display:flex;gap:10px;align-items:flex-start;margin-top:12px;cursor:pointer">
            <input type="checkbox" id="g-campo" style="width:22px;height:22px;flex:none;margin-top:1px" ${colab.atividade_campo ? 'checked' : ''}>
            <span>📍 Registra atividade em campo</span>
          </label>
          <p style="font-size:14px;color:var(--text2);line-height:1.4;margin-top:4px">Mostra para a pessoa o botão de início e fim de atividade (fazenda, campo e localização no toque). Quem não tem não vê a função.</p>
          ${
            colab.role === 'gestor' || colab.role === 'admin'
              ? ''
              : `
          <label class="lbl" style="display:flex;gap:10px;align-items:flex-start;margin-top:12px;cursor:pointer">
            <input type="checkbox" id="g-focal" style="width:22px;height:22px;flex:none;margin-top:1px" ${colab.focal_campo ? 'checked' : ''}>
            <span>📡 Focal — acompanha a equipe em campo</span>
          </label>
          <p style="font-size:14px;color:var(--text2);line-height:1.4;margin-top:4px">Na atividade em campo, faz o mesmo que o gestor: vê quem está em campo e onde, todos os registros, painel e planilha, e cadastra e corrige campos. Fora disso continua colaborador (não vê despesas nem repasses da equipe).</p>`
          }`
              : ''
          }
          ${
            !podeEditar
              ? ''
              : `
          <div style="border-top:1px solid var(--border);margin-top:14px;padding-top:12px">
            <label class="lbl">Situação</label>
            <p style="font-size:15px;color:var(--text2);line-height:1.5;margin-bottom:8px">
              ${
                inativo
                  ? `🚫 <b>Desativado</b>${colab.desativado_em ? ' em ' + FusoBR.data(colab.desativado_em) : ''}. Não entra no app e não aparece na equipe; o histórico continua.`
                  : '✅ <b>Ativo.</b> Desativar tira a pessoa do app e das listas, sem apagar nada — dá para reativar depois.'
              }
            </p>
            <button class="btn btn-outline btn-full" id="g-ativo">${inativo ? '↩️ Reativar colaborador' : '🚫 Desativar colaborador'}</button>
          </div>
          ${
            eu.role === 'gestor'
              ? `<div style="border-top:1px solid var(--border);margin-top:14px;padding-top:12px">
            <label class="lbl" style="color:var(--danger)">Excluir de vez (limpeza do banco)</label>
            <p style="font-size:15px;color:var(--text2);line-height:1.5;margin-bottom:8px">
              Apaga o colaborador e <b>tudo</b> dele: notas, anexos, repasses, KM e ponto. Não tem volta.
              Só o gestor exclui. Para confirmar, é preciso <b>digitar EXCLUIR</b>; não pede e-mail nem senha.
            </p>
            <button class="btn btn-danger-outline btn-full" id="g-excluir">🗑️ Excluir colaborador</button>
          </div>`
              : ''
          }`
          }
        </div>
        <div class="modal-ft">
          <button class="btn btn-outline" id="g-cancel">Fechar</button>
          ${podeEditar || (ehAdmin && souEu) || podeCampo ? '<button class="btn btn-primary" id="g-save">Salvar</button>' : ''}
        </div>
      </div>`;
    document.body.appendChild(ov);

    const close = () => ov.remove();
    ov.addEventListener('click', (e) => {
      if (e.target === ov) close();
    });
    ov.querySelector('.btn-close-modal').onclick = close;
    ov.querySelector('#g-cancel').onclick = close;

    const btnSave = ov.querySelector('#g-save');
    if (btnSave)
      btnSave.onclick = async () => {
        const nome = ov.querySelector('#g-nome').value.trim();
        const role = ov.querySelector('#g-role').value;
        const regime = ov.querySelector('#g-regime')?.value;
        const dados = { nome, role, regime }; // o servidor filtra o que este papel pode gravar
        const chkCampo = ov.querySelector('#g-campo');
        if (chkCampo) dados.atividade_campo = chkCampo.checked;
        const chkFocal = ov.querySelector('#g-focal');
        if (chkFocal) dados.focal_campo = chkFocal.checked;
        /* Entrar ou sair de "administrador" mexe em quem mantém o sistema:
         confirma antes, dos dois lados. */
        const quem = colab.nome || colab.email;
        if (role !== colab.role) {
          if (
            role === 'admin' &&
            !(await pedirConfirmacao({
              mensagem: `Tornar ${quem} ADMINISTRADOR?\n\nÉ o papel técnico de quem mantém o app: passa a ter os mesmos poderes do gestor: editar qualquer perfil, mudar papéis e apagar lançamento em definitivo.`,
              confirmar: 'Tornar administrador',
              perigo: true,
            }))
          )
            return;
          if (
            colab.role === 'admin' &&
            !(await pedirConfirmacao({
              mensagem: `Tirar o ADMINISTRADOR de ${quem}?\n\nEle deixa de manter o sistema e passa a ${PAPEL_TXT[role] ? PAPEL_TXT[role].split(' — ')[0].toLowerCase() : role}. Dá para devolver o papel depois.`,
              confirmar: 'Tirar administrador',
              perigo: true,
            }))
          )
            return;
        }
        try {
          await sb.colaboradores.update(colab.id, dados);
        } catch (e) {
          await mostrarAviso('Erro: ' + e.message);
          return;
        }
        /* ligou/desligou para si: o menu já mostra (ou esconde) a Atividade em campo sem precisar sair e entrar */
        if (souEu && chkCampo && typeof user !== 'undefined' && user) user.atividade_campo = chkCampo.checked;
        close();
        onSaved();
      };

    const btnAtivo = ov.querySelector('#g-ativo');
    if (btnAtivo)
      btnAtivo.onclick = async () => {
        const msg = inativo
          ? `Reativar ${colab.nome || colab.email}? A pessoa volta a entrar no app.`
          : `Desativar ${colab.nome || colab.email}?\n\nEla não consegue mais entrar e sai das listas. Nada é apagado.`;
        if (
          !(await pedirConfirmacao({ mensagem: msg, confirmar: inativo ? 'Reativar' : 'Desativar', perigo: !inativo }))
        )
          return;
        try {
          await sb.colaboradores.ativo(colab.id, inativo);
        } catch (e) {
          await mostrarAviso('Erro: ' + e.message);
          return;
        }
        toast(inativo ? 'Colaborador reativado' : 'Colaborador desativado');
        close();
        onSaved();
      };

    const btnExcluir = ov.querySelector('#g-excluir');
    if (btnExcluir)
      btnExcluir.onclick = async () => {
        const confirmouExcluir = await pedirPalavra({
          titulo: 'Excluir colaborador',
          mensagem: `${colab.nome || ''}\n${colab.email}\n\nSerão apagados AGORA: todas as notas e anexos, repasses, KM e ponto. Não tem volta.`,
          confirmar: 'Excluir colaborador',
        });
        if (!confirmouExcluir) return;
        setLoading(true);
        let resumoExcluido = null;
        try {
          const r = await sb.colaboradores.excluir(colab.id, 'EXCLUIR');
          try {
            await DB.purgeNotasDeUsuario?.(colab.id);
          } catch (_) {}
          resumoExcluido = `Colaborador excluído.\nNotas: ${r.notas ?? 0} · Repasses: ${r.repasses ?? 0} · KM: ${r.km ?? 0} · Ponto: ${r.pontos ?? 0}`;
        } catch (e) {
          setLoading(false);
          await mostrarAviso('Erro: ' + e.message);
          return;
        } finally {
          setLoading(false);
        }
        await mostrarAviso(resumoExcluido);
        close();
        onSaved();
      };
  }

  /* Foto de perfil nos cartões (19/09/2026): os avatares saem com
     data-foto; aqui trocamos a inicial pela imagem (URL assinada, em lote).
     Observa o DOM, então vale para o painel e para o detalhe do colaborador. */
  const _avatarCache = {};
  async function _carregarAvatares() {
    const els = [...document.querySelectorAll('.avatar[data-foto]')].filter(
      (e) => e.dataset.foto && !e.querySelector('img')
    );
    if (!els.length || !sb) return;
    const paths = [...new Set(els.map((e) => e.dataset.foto).filter((p) => !_avatarCache[p]))];
    if (paths.length) {
      try {
        Object.assign(_avatarCache, await sb.fotos.urls(paths));
      } catch (_) {}
    }
    els.forEach((e) => {
      const u = _avatarCache[e.dataset.foto];
      if (u) {
        e.innerHTML = `<img src="${_at(u)}" alt="">`;
        e.classList.add('com-foto');
      }
    });
  }
  new MutationObserver(() => {
    if (document.querySelector('.avatar[data-foto]:not(.com-foto)')) _carregarAvatares();
  }).observe(document.body, { childList: true, subtree: true });

  /* Toque na foto → visualizador em tela cheia, com nome e cargo, para
     identificar o colaborador (19/09/2026). */
  async function verFoto(el) {
    const path = el?.dataset?.foto;
    if (!path) return;
    let url = _avatarCache[path];
    if (!url) {
      try {
        url = (await sb.fotos.urls([path]))[path];
        _avatarCache[path] = url;
      } catch (_) {}
    }
    if (!url) {
      toast('Foto não encontrada', 'err');
      return;
    }
    $('foto-viewer-img').src = url;
    $('foto-viewer-info').innerHTML =
      `<b style="font-size:19.5px;color:#fff">${esc(el.dataset.nome || '')}</b><br>${esc(el.dataset.sub || '')}`;
    $('foto-viewer-overlay').style.display = 'flex';
  }

  return {
    conferir,
    conferirLote,
    abrirParaConferir,
    saldoAnoAnterior,
    saldoCvDoAno,
    sentidoSaldo,
    brlInteiro,
    abrirDireto,
    filtrarRepasses,
    filtrarReps,
    filtrarNotas,
    irParaNotas,
    irParaNotasDoMes,
    irParaRepasses,
    irParaTopoFicha,
    verNotasFaturamento,
    tocarBarra,
    alternarPrevia,
    alternarAcoes,
    alternarKpis,
    alternarPlanilha,
    filtrarGastos,
    limparFiltroGastos,
    renderDashboard,
    abrirCustoFolha,
    pedirCustoFolha,
    fecharCustoFolha,
    abrirNotasExtras,
    pedirNotasExtras,
    fecharNotasExtras,
    abrirFatAjuste,
    fecharFatAjuste,
    somarExtra,
    somarExtras,
    eqFiltro,
    eqLimpar,
    eqAba,
    definirAba,
    mudarPeriodo,
    showEditModal,
    exportEquipeExcel,
    renderForExcel,
    abrir,
    fechar,
    reset,
    estado,
    restaurar,
    carregarAvatares: _carregarAvatares,
    verFoto,
    filtrar,
    abrirCvEquipe,
    abrirExcelEquipe,
    abrirPdfEquipe,
    abrirConvite,
    mesRepasses,
    selecionarRepasses,
    marcarRepasse,
    marcarTodosRepasses,
    excluirSelecionados,
    saldoAnteriorPorUsuario,
    aberturaAnual,
  };
})();
