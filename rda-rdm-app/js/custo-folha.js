'use strict';
/* Total da folha (build 686, 01/12/2026, pedido do Cleiton): em vez de um valor por pessoa, a gestão digita UM total por mês
   (salário + encargos de todos). O gestor.js soma esse total ao faturamento; aqui ficam a leitura do valor e a tela do mês.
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
  const numero = (v) =>
    new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);

  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  /* null = campo vazio; NaN = não dá para entender (nunca adivinha nem arredonda) */
  function ler(texto) {
    let t = String(texto ?? '').replace(/R\$|\s/g, '');
    if (!t) return null;
    if (/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (!/^\d+\.\d{1,2}$/.test(t)) return NaN;
    const v = Number(t);
    return v <= LIMITE ? v : NaN;
  }

  /* resposta do servidor { totais: [{ mes, valor }] } → Map<mes, valor> */
  const mapa = (resp) => new Map(((resp && resp.totais) || []).map((l) => [Number(l.mes), Number(l.valor)]));

  const _rascunhos = new Map(); // `usuário|ano-mes` → texto digitado
  let _tela = null; // o que a tela aberta recebeu

  const _chave = (c) => `${c.usuarioId}|${c.ano}-${c.mes}`;
  const _salvo = (c) => c.salvos.get(c.mes) ?? null;
  const _texto = (c) => {
    const d = _rascunhos.get(_chave(c));
    if (d !== undefined) return d;
    const v = _salvo(c);
    return v === null ? '' : numero(v);
  };
  const _anterior = (c) => (c.mes === 1 ? { mes: 12, ano: c.ano - 1 } : { mes: c.mes - 1, ano: c.ano });

  /* aviso embaixo do campo e marca de erro; devolve o valor lido */
  function _conferir() {
    const campo = _tela.el.querySelector('input[data-cf]');
    const aviso = _tela.el.querySelector('.cf-falta');
    if (!campo) return null;
    const v = ler(campo.value);
    aviso.textContent = Number.isNaN(v) ? '⚠️ valor inválido' : v > 0 ? '' : '⚠️ falta preencher';
    campo.setAttribute('aria-invalid', Number.isNaN(v) ? 'true' : 'false');
    return v;
  }

  /* contexto: { el, cabecalho, mes, ano, sb, usuarioId, salvos: Map<mes, valor>|null, aoSalvar(resp, ano), aoRecarregar() } */
  function desenhar(c) {
    _tela = c;
    const ant = _anterior(c);
    const topo = `<button type="button" class="btn btn-outline cf-voltar" onclick="Gestor.fecharCustoFolha()">‹ Equipe</button>
      <h3 class="cf-titulo">💼 Total da folha</h3><p class="cf-dica">Custo total para a empresa (salário + encargos), de todos juntos.</p>${c.cabecalho}`;
    if (!c.salvos) {
      c.el.innerHTML = `<div class="eqp cf">${topo}<div class="db-card"><p>Não deu para carregar o valor salvo. Confira a internet.</p>
        <button type="button" class="btn btn-primary btn-full cf-tentar">Tentar de novo</button></div></div>`;
      c.el.querySelector('.cf-tentar').addEventListener('click', () => c.aoRecarregar());
      return;
    }
    c.el.innerHTML = `<div class="eqp cf">${topo}
      <button type="button" class="btn btn-outline btn-full cf-repetir">📋 Repetir o total de ${NOMES[ant.mes - 1]}</button>
      <div class="db-card cf-unico"><label class="cf-linha"><span><b>Total da folha de ${NOMES[c.mes - 1]}</b><small class="cf-falta"></small></span>
        <input class="inp" data-cf="total" inputmode="decimal" autocomplete="off" placeholder="R$ 0,00" value="${esc(_texto(c))}"></label></div>
      <button type="button" class="btn btn-primary btn-full cf-salvar">Salvar</button>
    </div>`;
    const campo = c.el.querySelector('input[data-cf]');
    _conferir();
    campo.addEventListener('input', () => {
      _rascunhos.set(_chave(c), campo.value);
      _conferir();
    });
    c.el.querySelector('.cf-repetir').addEventListener('click', _repetir);
    c.el.querySelector('.cf-salvar').addEventListener('click', _salvar);
  }

  /* preenche só o campo vazio; nada vai ao servidor antes do Salvar */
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
    const campo = c.el.querySelector('input[data-cf]');
    const v = fonte.get(ant.mes);
    if (campo.value.trim()) {
      toast('O campo já está preenchido.');
      return;
    }
    if (!v) {
      toast(`Nada para repetir de ${NOMES[ant.mes - 1]}.`);
      return;
    }
    campo.value = numero(v);
    _rascunhos.set(_chave(c), campo.value);
    _conferir();
    toast('Total preenchido. Confira e toque em Salvar.');
  }

  async function _salvar() {
    const c = _tela;
    const lido = _conferir();
    if (Number.isNaN(lido)) {
      c.el.querySelector('input[data-cf]').focus();
      toast('Confira o valor do total da folha.', 'err');
      return;
    }
    const valor = lido > 0 ? lido : null;
    if (valor === _salvo(c)) {
      toast('Nada mudou.');
      return;
    }
    const botao = c.el.querySelector('.cf-salvar');
    botao.disabled = true;
    botao.textContent = 'Salvando…';
    try {
      const resp = await c.sb.custoFolha.salvarTotal({ ano: c.ano, mes: c.mes, valor });
      _rascunhos.delete(_chave(c));
      toast('✓ Total da folha salvo', 'ok');
      c.aoSalvar(resp, c.ano);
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
