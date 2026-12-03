<script>
  import { onMount } from 'svelte';
  import { retanguloDoToque } from './local.js';

  /* Prévia da página do PDF; o remetente toca onde o colaborador deve assinar.
     onlocal(null | { pagina, x, y, largura, altura }) — frações da página como aparece na tela. */
  let { arquivo, onlocal, carregarPdf = null } = $props();

  const CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174';

  let doc = $state(null);
  let tarefa = null;
  let seq = 0;
  let canvas = $state();
  let largura = $state(0);
  let total = $state(0);
  let pagina = $state(0);
  let marca = $state(null); // { pagina, x, y, largura, altura }
  let falhou = $state(false);
  let carregando = $state(true);

  const SEM_PAGINA = 'Não foi possível mostrar a página. A assinatura vai no fim da última página.';

  function marcar(m) {
    marca = m;
    onlocal?.(m);
  }

  onMount(() => {
    let vivo = true;
    (async () => {
      try {
        if (!carregarPdf) throw new Error('sem leitor');
        const lib = await carregarPdf();
        if (!lib) throw new Error('sem leitor');
        const d = await lib.getDocument({
          data: await arquivo.arrayBuffer(),
          isEvalSupported: false,
          standardFontDataUrl: `${CDN}/standard_fonts/`,
          cMapUrl: `${CDN}/cmaps/`,
          cMapPacked: true,
        }).promise;
        if (!vivo) {
          d.destroy?.();
          return;
        }
        doc = d;
        total = d.numPages;
        pagina = total;
      } catch {
        if (vivo) falhou = true;
      } finally {
        if (vivo) carregando = false;
      }
    })();
    return () => {
      vivo = false;
      seq++;
      try {
        tarefa?.cancel();
      } catch {}
      try {
        doc?.destroy();
      } catch {}
      doc = null;
    };
  });

  $effect(() => {
    const n = pagina;
    const w = Math.round(largura);
    const c = canvas;
    const d = doc;
    if (!d || !c || !n || !w) return;
    const minha = ++seq;
    (async () => {
      try {
        try {
          tarefa?.cancel();
        } catch {}
        const p = await d.getPage(n);
        if (minha !== seq) return;
        const dpr = window.devicePixelRatio || 1;
        const v1 = p.getViewport({ scale: 1 }); // já com a rotação (/Rotate) da página
        const vp = p.getViewport({ scale: (w * dpr) / v1.width });
        c.width = Math.ceil(vp.width);
        c.height = Math.ceil(vp.height);
        c.style.aspectRatio = `${vp.width} / ${vp.height}`;
        // intent 'print': não depende de requestAnimationFrame (mesmo motivo do app.js)
        tarefa = p.render({ canvasContext: c.getContext('2d'), viewport: vp, intent: 'print' });
        await tarefa.promise;
      } catch (e) {
        if (minha === seq && e?.name !== 'RenderingCancelledException') {
          falhou = true;
          marcar(null);
        }
      }
    })();
  });

  function ir(delta) {
    const n = pagina + delta;
    if (n < 1 || n > total) return;
    pagina = n;
  }

  function tocar(ev) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const fx = (ev.clientX - r.left) / r.width;
    const fy = (ev.clientY - r.top) / r.height;
    marcar({ pagina, ...retanguloDoToque(fx, fy) });
  }

  const aqui = $derived(marca && marca.pagina === pagina ? marca : null);
</script>

<div class="local">
  <div class="local-tit">Onde o colaborador assina</div>
  {#if falhou}
    <div class="caixa-info">{SEM_PAGINA}</div>
  {:else if carregando}
    <div class="carregando">Carregando a página…</div>
  {:else}
    <div class="caixa-info" style="font-size:16px">
      Toque na página, no lugar da assinatura. Tocar de novo muda o lugar.
    </div>
    <div class="local-nav">
      <button class="seta" aria-label="Página anterior" disabled={pagina <= 1} onclick={() => ir(-1)}>‹</button>
      <span>Página <b>{pagina}</b> de {total}</span>
      <button class="seta" aria-label="Próxima página" disabled={pagina >= total} onclick={() => ir(1)}>›</button>
    </div>
    <!-- 13/11/2026: role="button" + cursor pointer = o iOS entrega o toque como clique (Enter/Espaço não precisa) -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      class="local-pag"
      role="button"
      tabindex="0"
      aria-label="Página do PDF: toque no lugar da assinatura"
      bind:clientWidth={largura}
      onclick={tocar}
    >
      <canvas bind:this={canvas}></canvas>
      {#if aqui}
        <div
          class="local-marca"
          style="left:{aqui.x * 100}%;top:{aqui.y * 100}%;width:{aqui.largura * 100}%;height:{aqui.altura * 100}%"
        >
          ✍️ Assinatura aqui
        </div>
      {/if}
    </div>
    <div class="local-linha">
      {#if marca}✓ Local marcado na página {marca.pagina}{:else}Sem local marcado: a assinatura vai no fim da última
        página{/if}
    </div>
  {/if}
</div>
