<script>
  import { soData } from './api.js';

  let { gestao, avisos, onabrir } = $props();
</script>

{#if avisos.length === 0}
  <div class="vazio">{gestao ? 'Você ainda não enviou avisos.' : 'Nenhum aviso por enquanto.'}</div>
{/if}

{#each avisos as a (a.id)}
  <button class="cartao lista" onclick={() => onabrir(a.id)}>
    <div style="min-width:0">
      <h3>
        {#if 'ciente_em' in a && !a.ciente_em}<span class="bola"></span>{/if}{a.titulo}
      </h3>
      <div class="meta">
        Aviso · {soData(a.enviado_em)}{gestao ? ` · leram ${a.cientes} de ${a.destinatarios_total}` : ''}
      </div>
    </div>
    {#if a.cancelado_em}
      <span class="selo cinza">Cancelado</span>
    {:else if 'ciente_em' in a}
      <span class="selo {a.ciente_em ? 'ver' : 'cinza'}">{a.ciente_em ? 'Ciente' : 'Novo'}</span>
    {/if}
  </button>
{/each}
