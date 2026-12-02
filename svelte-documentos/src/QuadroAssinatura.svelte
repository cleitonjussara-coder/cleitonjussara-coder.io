<script>
  import { onMount } from 'svelte';

  /* Quadro de assinatura: canvas com pointer events, fundo branco, traço preto de 2,5 px.
     Os traços ficam guardados em coordenadas relativas (0 a 1), então girar a tela só redesenha.
     onpronto recebe um Blob PNG; onlimpar avisa que o desenho foi descartado. */
  let { onpronto, onlimpar = () => {} } = $props();

  const LARGURA_PNG = 600;
  const ESPESSURA = 2.5;

  let canvas;
  let caixa;
  let tracos = []; // cada traço: [{x, y}, ...] em 0..1
  let atual = null;
  let desenhando = false;
  let temTraco = $state(false);
  let pronto = $state(false);
  let previa = $state('');
  let mensagem = $state('');
  /* 13/11/2026 (pedido do Cleiton): "Assinar com o celular deitado". O app instalado é travado em pé
     (manifest orientation: portrait); no Android, tela cheia + screen.orientation.lock('landscape') gira
     sozinho. No iPhone não há lock: a tela cheia abre e pede para virar o celular. */
  let wrap;
  let cheia = $state(false);
  let emPe = $state(true);

  async function abrirCheia() {
    cheia = true;
    mensagem = '';
    try {
      await wrap?.requestFullscreen?.({ navigationUI: 'hide' });
    } catch {
      /* sem tela cheia (iPhone): o quadro ocupa a página do mesmo jeito */
    }
    try {
      await screen.orientation?.lock?.('landscape');
    } catch {
      /* sem giro automático: a dica pede para virar o celular */
    }
    queueMicrotask(ajustar);
  }

  async function fecharCheia() {
    if (!cheia) return;
    cheia = false;
    try {
      screen.orientation?.unlock?.();
    } catch {
      /* nada a destravar */
    }
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        /* já saiu */
      }
    }
    queueMicrotask(ajustar);
  }

  /* voltar do Android ou gesto do sistema tira a tela cheia: o quadro volta ao formulário */
  function saiuDaTelaCheia() {
    if (!document.fullscreenElement && cheia) fecharCheia();
  }

  function ajustar() {
    emPe = window.innerHeight >= window.innerWidth;
    if (!canvas || !caixa) return;
    const r = caixa.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    redesenhar();
  }

  function redesenhar() {
    if (!canvas) return;
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    pintar(
      c,
      canvas.width,
      canvas.height,
      ESPESSURA * (canvas.width / (canvas.getBoundingClientRect().width || canvas.width))
    );
  }

  function pintar(c, w, h, espessura) {
    c.strokeStyle = '#000';
    c.fillStyle = '#000';
    c.lineWidth = espessura;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const t of tracos) {
      if (t.length === 1) {
        c.beginPath();
        c.arc(t[0].x * w, t[0].y * h, espessura / 2, 0, Math.PI * 2);
        c.fill();
        continue;
      }
      c.beginPath();
      c.moveTo(t[0].x * w, t[0].y * h);
      for (let i = 1; i < t.length; i++) c.lineTo(t[i].x * w, t[i].y * h);
      c.stroke();
    }
  }

  function ponto(ev) {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)),
    };
  }

  function comecar(ev) {
    ev.preventDefault();
    try {
      canvas.setPointerCapture?.(ev.pointerId);
    } catch {
      /* sem captura o traço continua dentro do quadro */
    }
    desenhando = true;
    atual = [ponto(ev)];
    tracos.push(atual);
    temTraco = true;
    mensagem = '';
    redesenhar();
  }
  function mover(ev) {
    if (!desenhando) return;
    ev.preventDefault();
    atual.push(ponto(ev));
    redesenhar();
  }
  function terminar(ev) {
    if (!desenhando) return;
    desenhando = false;
    atual = null;
    try {
      canvas.releasePointerCapture?.(ev.pointerId);
    } catch {
      /* nada a soltar */
    }
  }

  function limpar() {
    tracos = [];
    temTraco = false;
    pronto = false;
    previa = '';
    mensagem = '';
    redesenhar();
    onlimpar();
  }

  /* PNG de tamanho fixo (LARGURA_PNG de largura), com a mesma proporção da caixa; o traço mantém a espessura relativa */
  function exportar() {
    const r = canvas.getBoundingClientRect();
    const w = LARGURA_PNG;
    const h = Math.max(1, Math.round(LARGURA_PNG * (r.height / r.width)));
    const fora = document.createElement('canvas');
    fora.width = w;
    fora.height = h;
    const c = fora.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, w, h);
    pintar(c, w, h, ESPESSURA * (w / r.width));
    return new Promise((res) => fora.toBlob(res, 'image/png'));
  }

  async function concluir() {
    if (!temTraco) {
      mensagem = 'Desenhe sua assinatura antes de continuar.';
      return;
    }
    const blob = await exportar();
    if (!blob) {
      mensagem = 'Não foi possível gerar a imagem. Tente de novo.';
      return;
    }
    previa = URL.createObjectURL(blob);
    pronto = true;
    onpronto(blob);
    fecharCheia();
  }

  function refazer() {
    if (previa) URL.revokeObjectURL(previa);
    limpar();
    queueMicrotask(ajustar);
  }

  onMount(() => {
    ajustar();
    const ro = new ResizeObserver(ajustar);
    ro.observe(caixa);
    window.addEventListener('orientationchange', ajustar);
    window.addEventListener('resize', ajustar);
    document.addEventListener('fullscreenchange', saiuDaTelaCheia);
    return () => {
      ro.disconnect();
      window.removeEventListener('orientationchange', ajustar);
      window.removeEventListener('resize', ajustar);
      document.removeEventListener('fullscreenchange', saiuDaTelaCheia);
      fecharCheia();
      if (previa) URL.revokeObjectURL(previa);
    };
  });
</script>

{#if pronto}
  <div class="quadro-wrap">
    <div class="prev-assinatura"><img src={previa} alt="Sua assinatura desenhada" /></div>
    <button class="btn sec peq" onclick={refazer}>Refazer a assinatura</button>
  </div>
{/if}

<div class="quadro-wrap" class:editando={!pronto} class:cheia={cheia && !pronto} hidden={pronto} bind:this={wrap}>
  {#if cheia}
    <div class="topo-cheia">
      <b>Sua assinatura</b>
      <span>{emPe ? 'Vire o celular de lado para ter mais espaço' : 'Assine com o dedo de ponta a ponta'}</span>
      <button class="fechar-cheia" onclick={fecharCheia} aria-label="Sair da tela cheia">✕</button>
    </div>
  {/if}
  <div class="quadro" bind:this={caixa}>
    <canvas
      bind:this={canvas}
      aria-label="Quadro para desenhar a assinatura com o dedo"
      onpointerdown={comecar}
      onpointermove={mover}
      onpointerup={terminar}
      onpointercancel={terminar}
    ></canvas>
    <div class="guia"></div>
    <div class="dica">{temTraco ? '' : 'Assine aqui com o dedo'}</div>
  </div>
  {#if mensagem}<div class="erro" role="alert">{mensagem}</div>{/if}
  <div class="linha2">
    <button class="btn sec peq" onclick={limpar}>Limpar</button>
    <button class="btn pri peq" onclick={concluir}>Pronto</button>
  </div>
  {#if !cheia}
    <button class="btn deit" onclick={abrirCheia}>↔️ Assinar com o celular deitado</button>
  {/if}
</div>
