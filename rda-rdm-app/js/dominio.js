/* Vencimento do domínio do app (01/12/2026): quadro "Domínio do app" no Perfil e aviso no sino, para gestor e admin.
   O domínio venceu sem ninguém ver e o app parou de conectar. A resposta do servidor (GET /admin/dominio) fica
   guardada no aparelho, e os dias são contados aqui: se o domínio sair do ar, o servidor não responde, mas o aviso
   continua saindo da última data conhecida. */
(function () {
  'use strict';
  const CHAVE = 'dominio_app_v1';
  const FAIXAS = [0, 1, 3, 7, 15, 30, 60];

  const guardado = () => {
    try {
      return JSON.parse(localStorage.getItem(CHAVE) || 'null');
    } catch (_) {
      return null;
    }
  };
  const dataBR = (iso) =>
    String(iso || '')
      .split('-')
      .reverse()
      .join('/');
  const pode = () => !!user && _ehGestorOuAdmin();

  function medir(d) {
    if (!d || !d.vence_em) return null;
    const dias = Math.round((Date.parse(d.vence_em) - Date.parse(FusoBR.hojeISO())) / 86400_000);
    const parado = !!d.situacao && d.situacao !== 'active';
    const nivel = dias < 0 || parado || dias <= 15 ? 'vermelho' : dias <= 60 ? 'amarelo' : 'verde';
    return { ...d, dias, parado, nivel };
  }

  const frase = (m) =>
    m.dias < 0
      ? 'Venceu'
      : m.parado
        ? 'Fora do ar'
        : m.dias === 0
          ? 'Vence hoje'
          : m.dias === 1
            ? 'Vence amanhã'
            : m.dias <= 60
              ? `Vence em ${m.dias} dias`
              : 'Em dia';

  const mensagem = (m) =>
    `O domínio ${m.dominio} ${m.dias < 0 ? 'venceu' : 'vence'} em ${dataBR(m.vence_em)}. Preciso que seja renovado no Registro.br: https://registro.br/login/ (cartão ou Pix confirmam mais rápido que boleto). Sem a renovação o aplicativo para de conectar. Avise quando pagar.`;

  async function buscar() {
    if (!pode() || !sb?.admin?.dominio || DEMO_MODE || !navigator.onLine) return false;
    try {
      const r = await sb.admin.dominio();
      if (!r) return false;
      const antes = localStorage.getItem(CHAVE);
      const agora = JSON.stringify(r);
      localStorage.setItem(CHAVE, agora);
      return antes !== agora;
    } catch (_) {
      return false;
    } // sem rede ou API ainda sem a rota: fica o que já veio
  }

  /* Uma entrada para o sino, ou null. O id muda a cada faixa (e, vencido, a cada dia): "OK, vi" não cala o próximo. */
  function itemSino(vistos) {
    const m = pode() ? medir(guardado()) : null;
    if (!m || m.nivel === 'verde') return null;
    const faixa = m.dias < 0 || m.parado ? 'parado-' + FusoBR.hojeISO() : FAIXAS.find((f) => m.dias <= f);
    const id = `dominio:${m.vence_em}:${faixa}`;
    if (vistos.has(id)) return null;
    const titulo =
      m.dias < 0
        ? 'O domínio do app venceu'
        : m.parado
          ? 'O domínio do app está fora do ar'
          : `O domínio do app ${frase(m).replace(/^V/, 'v')}`;
    return {
      id,
      tipo: 'dominio',
      titulo,
      sub: `${m.dominio} · vencimento ${dataBR(m.vence_em)}. Peça ao TI para renovar no Registro.br; sem isso o app para de conectar.`,
    };
  }

  async function copiar() {
    const m = medir(guardado());
    if (!m) return;
    try {
      await navigator.clipboard.writeText(mensagem(m));
      toast('Mensagem copiada ✅');
    } catch (_) {
      toast('Não consegui copiar — anote: renovar no registro.br até ' + dataBR(m.vence_em), 'err');
    }
  }

  const CORES = {
    verde: 'background:#F0FBF4;border:1.5px solid #74C69D;color:#1B4332',
    amarelo: 'background:#FFF7ED;border:1.5px solid #FDBA74;color:#7C2D12',
    vermelho: 'background:#FEF2F2;border:1.5px solid #FCA5A5;color:#7F1D1D',
  };

  function html(d, falhou) {
    const m = medir(d);
    if (!m) return esc(d?.erro || (falhou ? 'Não consegui conferir o domínio agora.' : 'Conferindo o domínio…'));
    const quando = m.conferido_em
      ? new Date(m.conferido_em).toLocaleString('pt-BR', {
          timeZone: FusoBR.TZ,
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '—';
    const linha =
      m.nivel === 'verde'
        ? `Vence em ${dataBR(m.vence_em)} · faltam ${m.dias} dias`
        : `Vencimento: ${dataBR(m.vence_em)}. Peça ao TI para renovar no Registro.br; sem isso o app para de conectar.`;
    return `
      <div data-nivel="${m.nivel}" style="${CORES[m.nivel]};border-radius:10px;padding:10px 12px">
        <b style="color:inherit">${frase(m)}</b>
        <p style="margin-top:4px;line-height:1.5;color:inherit">${esc(linha)}</p>
        ${m.nivel === 'verde' ? '' : '<button type="button" class="btn btn-sm btn-primary btn-full" style="margin-top:8px" onclick="DominioApp.copiar()">📋 Copiar mensagem para o TI</button>'}
      </div>
      <p style="font-size:13px;margin-top:6px;overflow-wrap:anywhere">${esc(m.dominio)} · conferido em ${esc(quando)}${m.erro || falhou ? ' · não consegui conferir agora' : ''}</p>`;
  }

  async function pintar() {
    const alvo = () => document.getElementById('dominio-card');
    if (!alvo() || !pode()) return;
    alvo().innerHTML = html(guardado(), false);
    let falhou = false;
    try {
      const r = await sb.admin.dominio();
      localStorage.setItem(CHAVE, JSON.stringify(r));
    } catch (_) {
      falhou = true;
    }
    if (alvo()) alvo().innerHTML = html(guardado(), falhou);
  }

  globalThis.DominioApp = { buscar, itemSino, pintar, copiar };
})();
