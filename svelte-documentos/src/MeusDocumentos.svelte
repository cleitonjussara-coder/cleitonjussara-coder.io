<script>
  import { soData } from './api.js';

  let { gestao, documentos, onabrir, onpainel } = $props();

  const TIPO = { contrato: 'Contrato', ciencia: 'Ciência' };

  /* situação do colaborador (minha_situacao vem do servidor) → texto e cor da etiqueta */
  function selo(d) {
    if (d.cancelado_em) return { txt: 'Cancelado', cor: 'cinza' };
    const s = d.minha_situacao;
    if (s === 'assinado') return { txt: 'Assinado', cor: 'ver' };
    if (s === 'ciente') return { txt: 'Ciente', cor: 'ver' };
    if (s === 'recusado') return { txt: 'Recusado', cor: 'verm' };
    return d.tipo === 'contrato' ? { txt: 'Para assinar', cor: 'lar' } : { txt: 'Para conferir', cor: 'lar' };
  }
  const total = (d) => d.enviados + d.visualizados + d.concluidos + d.recusados;
</script>

{#if documentos.length === 0}
  <div class="vazio">{gestao ? 'Você ainda não enviou documentos.' : 'Nenhum documento para você por enquanto.'}</div>
{/if}

{#each documentos as d (d.id)}
  {@const s = selo(d)}
  <button class="cartao lista" onclick={() => (gestao ? onpainel(d.id) : onabrir(d.id))}>
    <div style="min-width:0">
      <h3>{d.titulo}</h3>
      <div class="meta">{TIPO[d.tipo] ?? d.tipo} · enviado em {soData(d.enviado_em)}{d.competencia ? ' · ' + d.competencia.split('-').reverse().join('/') : ''}</div>
      {#if gestao}<div class="meta">{d.concluidos} de {total(d)} concluídos{d.recusados ? ` · ${d.recusados} recusado${d.recusados > 1 ? 's' : ''}` : ''}</div>{/if}
    </div>
    {#if gestao}
      {#if d.cancelado_em}<span class="selo cinza">Cancelado</span>{/if}
    {:else}
      <span class="selo {s.cor}">{s.txt}</span>
    {/if}
  </button>
{/each}
