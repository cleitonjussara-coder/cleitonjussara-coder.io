'use strict';
/* Custo da folha (29/11/2026, pedido do Cleiton): a lista do mês, onde gestor, admin e contador digitam quanto cada pessoa
   custou à empresa (salário e encargos). O gestor.js soma esses valores ao faturamento; aqui ficam a leitura do valor e a lista.
   O digitado fica em memória até salvar: redesenhar a tela ou trocar de mês não apaga. */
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

  const mapa = (linhas) => new Map((linhas || []).map((l) => [`${l.colaborador_id}|${l.mes}`, Number(l.valor)]));

  const _rascunhos = new Map(); // `usuário|ano-mes` → { idDaPessoa: texto digitado }
  let _tela = null; // o que a lista aberta recebeu

  const _chave = (c) => `${c.usuarioId}|${c.ano}-${c.mes}`;
  const _salvo = (c, id) => c.salvos.get(`${id}|${c.mes}`) ?? null;
  const _texto = (c, id) => {
    const d = _rascunhos.get(_chave(c))?.[id];
    if (d !== undefined) return d;
    const v = _salvo(c, id);
    return v === null ? '' : numero(v);
  };
  function _digitar(c, id, texto) {
    const k = _chave(c);
    if (!_rascunhos.has(k)) _rascunhos.set(k, {});
    _rascunhos.get(k)[id] = texto;
  }
  const _anterior = (c) => (c.mes === 1 ? { mes: 12, ano: c.ano - 1 } : { mes: c.mes - 1, ano: c.ano });

  function _totais() {
    const c = _tela;
    const valores = c.pessoas.map((p) => ler(_texto(c, p.id))).filter((v) => v > 0);
    const caixa = c.el.querySelector('.cf-total');
    if (!caixa) return;
    caixa.querySelector('b').textContent = brl(centavos(valores.reduce((a, b) => a + b, 0)));
    caixa.querySelector('small').textContent = `${valores.length} de ${c.pessoas.length} preenchidos`;
  }
  const _falta = (campo) => {
    const aviso = campo.closest('.cf-linha').querySelector('.cf-falta');
    const v = ler(campo.value);
    aviso.textContent = Number.isNaN(v) ? '⚠️ valor inválido' : v > 0 ? '' : '⚠️ falta preencher';
    campo.setAttribute('aria-invalid', Number.isNaN(v) ? 'true' : 'false');
  };

  /* contexto: { el, cabecalho, mes, ano, pessoas:[{id,nome}], salvos:Map|null, usuarioId, sb, aoSalvar(linhas, ano), aoRecarregar() } */
  function desenhar(c) {
    _tela = c;
    const ant = _anterior(c);
    const topo = `<button type="button" class="btn btn-outline cf-voltar" onclick="Gestor.fecharCustoFolha()">‹ Equipe</button>
      <h3 class="cf-titulo">💼 Custo da folha</h3><p class="cf-dica">Custo total para a empresa (salário + encargos).</p>${c.cabecalho}`;
    if (!c.salvos) {
      c.el.innerHTML = `<div class="eqp cf">${topo}<div class="db-card"><p>Não deu para carregar os valores salvos. Confira a internet.</p>
        <button type="button" class="btn btn-primary btn-full cf-tentar">Tentar de novo</button></div></div>`;
      c.el.querySelector('.cf-tentar').addEventListener('click', () => c.aoRecarregar());
      return;
    }
    c.el.innerHTML = `<div class="eqp cf">${topo}
      <button type="button" class="btn btn-outline btn-full cf-repetir">📋 Repetir os valores de ${NOMES[ant.mes - 1]}</button>
      <div class="db-card">${
        c.pessoas
          .map(
            (p) => `<label class="cf-linha"><span><b>${esc(p.nome)}</b><small class="cf-falta"></small></span>
        <input class="inp" data-cf="${esc(p.id)}" inputmode="decimal" autocomplete="off" placeholder="R$ 0,00" value="${esc(_texto(c, p.id))}"></label>`
          )
          .join('') || '<p>Ninguém na lista.</p>'
      }</div>
      <div class="db-card cf-total"><span>Total do mês<small></small></span><b></b></div>
      <button type="button" class="btn btn-primary btn-full cf-salvar">Salvar</button>
    </div>`;
    c.el.querySelectorAll('input[data-cf]').forEach((campo) => {
      _falta(campo);
      campo.addEventListener('input', () => {
        _digitar(c, campo.dataset.cf, campo.value);
        _falta(campo);
        _totais();
      });
    });
    c.el.querySelector('.cf-repetir').addEventListener('click', _repetir);
    c.el.querySelector('.cf-salvar').addEventListener('click', _salvar);
    _totais();
  }

  /* preenche só os campos vazios; nada vai ao servidor antes do Salvar */
  async function _repetir() {
    const c = _tela,
      ant = _anterior(c);
    let fonte = c.salvos;
    if (ant.ano !== c.ano) {
      try {
        fonte = mapa(await c.sb.custoFolha.ano(ant.ano));
      } catch (_) {
        toast('Não deu para buscar o mês anterior. Tente de novo.', 'err');
        return;
      }
      if (_tela !== c) return;
    }
    let n = 0;
    c.el.querySelectorAll('input[data-cf]').forEach((campo) => {
      const v = fonte.get(`${campo.dataset.cf}|${ant.mes}`);
      if (campo.value.trim() || !v) return;
      campo.value = numero(v);
      _digitar(c, campo.dataset.cf, campo.value);
      _falta(campo);
      n++;
    });
    _totais();
    toast(
      n
        ? `${n} ${n === 1 ? 'campo preenchido' : 'campos preenchidos'}. Confira e toque em Salvar.`
        : `Nada para repetir de ${NOMES[ant.mes - 1]}.`
    );
  }

  async function _salvar() {
    const c = _tela;
    const itens = [];
    for (const p of c.pessoas) {
      const lido = ler(_texto(c, p.id));
      if (Number.isNaN(lido)) {
        const campo = [...c.el.querySelectorAll('input[data-cf]')].find((i) => i.dataset.cf === String(p.id));
        if (campo) {
          _falta(campo);
          campo.focus();
        }
        toast(`Confira o valor de ${p.nome}.`, 'err');
        return;
      }
      const valor = lido > 0 ? lido : null;
      if (valor !== _salvo(c, p.id)) itens.push({ colaborador_id: p.id, valor });
    }
    if (!itens.length) {
      toast('Nada mudou.');
      return;
    }
    const botao = c.el.querySelector('.cf-salvar');
    botao.disabled = true;
    botao.textContent = 'Salvando…';
    try {
      const linhas = await c.sb.custoFolha.salvar({ ano: c.ano, mes: c.mes, itens });
      _rascunhos.delete(_chave(c));
      toast('✓ Custo da folha salvo', 'ok');
      c.aoSalvar(linhas, c.ano);
    } catch (e) {
      toast('Não salvou: ' + (e?.message || 'erro') + '. O que você digitou continua na tela.', 'err', 6000);
      botao.disabled = false;
      botao.textContent = 'Salvar';
    }
  }

  /* há valor digitado que ainda não foi salvo? (a atualização automática espera) */
  const temRascunho = () => _rascunhos.size > 0;

  return { ler, mapa, desenhar, temRascunho };
})();
