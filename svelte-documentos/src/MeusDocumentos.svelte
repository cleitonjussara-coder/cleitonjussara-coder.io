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
  {@const recebi = !!d.minha_situacao}
  <div class="cartao cartao-doc">
    <button class="lista-corpo" onclick={() => (!gestao || recebi ? onabrir(d.id) : onpainel(d.id))}>
      <span style="min-width:0">
        <span class="h3">{d.titulo}</span>
        <span class="meta" style="display:block"
          >{d.categoria ? 'Folha de pagamento' : (TIPO[d.tipo] ?? d.tipo)} · enviado em {soData(
            d.enviado_em
          )}{d.competencia ? ' · ' + d.competencia.split('-').reverse().join('/') : ''}</span
        >
        {#if gestao}<span class="meta" style="display:block"
            >{d.concluidos} de {total(d)} concluídos{d.recusados
              ? ` · ${d.recusados} recusado${d.recusados > 1 ? 's' : ''}`
              : ''}</span
          >{/if}
      </span>
      {#if d.cancelado_em}
        <span class="selo cinza">Cancelado</span>
      {:else if recebi || !gestao}
        <span class="selo {s.cor}">{s.txt}</span>
      {/if}
    </button>
    {#if gestao && recebi}
      <button class="btn sec peq" onclick={() => onpainel(d.id)}>Painel (acompanhar)</button>
    {/if}
  </div>
{/each}
