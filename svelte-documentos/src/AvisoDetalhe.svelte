<script>
  import { onMount } from 'svelte';
  import { avisos, abrirEmAba } from './api.js';

  let { id, gestao, onfeito } = $props();

  let aviso = $state(null);
  let erro = $state('');
  let info = $state('');
  let ocupado = $state(false);
  let cancelando = $state(false);
  let motivo = $state('');

  const leram = $derived((aviso?.destinatarios ?? []).filter((d) => d.ciente_em));
  const naoLeram = $derived((aviso?.destinatarios ?? []).filter((d) => !d.ciente_em));
  /* a gestão também recebe aviso: o servidor só manda ciente_em quando ela está na lista */
  const souDestinatario = $derived(!!aviso && 'ciente_em' in aviso);
  const pct = $derived(aviso?.destinatarios_total ? Math.round((aviso.cientes / aviso.destinatarios_total) * 100) : 0);

  async function carregar() {
    try {
      aviso = await avisos.ver(id);
    } catch (e) {
      erro = e.message;
    }
  }
  onMount(carregar);

  async function ciente() {
    ocupado = true;
    erro = '';
    try {
      aviso = await avisos.ciente(id);
      info = 'Ciência registrada.';
    } catch (e) {
      erro = e.message;
    } finally {
      ocupado = false;
    }
  }

  async function lembrar() {
    ocupado = true;
    erro = '';
    info = '';
    try {
      const r = await avisos.lembrar(id);
      info = r.enviados
        ? `Lembrete enviado para ${r.enviados} pessoa${r.enviados > 1 ? 's' : ''}.`
        : r.ignorados
          ? 'Já foi enviado um lembrete há menos de 12 h. Tente mais tarde.'
          : 'Todos já deram ciência.';
      await carregar();
    } catch (e) {
      erro = e.message;
    } finally {
      ocupado = false;
    }
  }

  async function cancelar() {
    if (!motivo.trim()) {
      erro = 'Informe o motivo do cancelamento.';
      return;
    }
    ocupado = true;
    erro = '';
    try {
      await avisos.cancelar(id, motivo.trim());
      onfeito('Aviso cancelado.');
    } catch (e) {
      erro = e.message;
    } finally {
      ocupado = false;
    }
  }

  async function abrirAnexo() {
    erro = '';
    try {
      /* o link do anexo vence em 5 minutos: pede o aviso de novo para ter um link novo a cada clique */
      await abrirEmAba(async () => {
        const novo = await avisos.ver(id);
        if (!novo?.anexo_url) throw new Error('O anexo não está mais disponível.');
        aviso = novo;
        return novo.anexo_url;
      });
    } catch (e) {
      erro = e.message;
    }
  }
</script>

{#if !aviso && !erro}<div class="carregando">Carregando…</div>{/if}

{#if aviso}
  <div class="cartao">
    <h3>{aviso.titulo}</h3>
    <div class="meta">Enviado em {aviso.enviado_em}</div>
    {#if aviso.cancelado_em}<div class="meta">
        <span class="selo cinza peq">Cancelado</span>
        {aviso.cancelado_motivo}
      </div>{/if}
  </div>

  <div class="cartao texto-aviso">{aviso.texto}</div>

  {#if aviso.tem_anexo}
    <div class="cartao">
      <button
        class="anexo link verde"
        style="justify-content:flex-start;width:auto;text-decoration:none"
        onclick={abrirAnexo}>📎 Abrir o anexo</button
      >
    </div>
  {/if}

  {#if gestao}
    <div class="cartao">
      <h3 style="margin-bottom:6px">Leram {aviso.cientes} de {aviso.destinatarios_total}</h3>
      <div class="barra"><div style="width:{pct}%"></div></div>
      <div class="meta" style="margin-top:6px">
        {aviso.visualizados}
        {aviso.visualizados === 1 ? 'pessoa abriu' : 'pessoas abriram'} o aviso
      </div>
    </div>
    <div class="dois-col">
      <div class="lst">
        <h4>Leram ({leram.length})</h4>
        {#each leram as d (d.colaborador_id)}<p title={d.ciente_em}>{d.nome}</p>{/each}
      </div>
      <div class="lst">
        <h4>Não leram ({naoLeram.length})</h4>
        {#each naoLeram as d (d.colaborador_id)}<p>{d.nome}</p>{/each}
      </div>
    </div>
    {#if souDestinatario && !aviso.cancelado_em}
      {#if aviso.ciente_em}
        <div class="cartao">
          <span class="selo ver">Você deu ciência</span>
          <div class="meta">em {aviso.ciente_em}</div>
        </div>
      {:else}
        <button class="btn pri" disabled={ocupado} onclick={ciente}>Estou ciente</button>
      {/if}
    {/if}
    {#if info}<div class="ok" role="status">{info}</div>{/if}
    {#if !aviso.cancelado_em}
      <button class="btn laranja" disabled={ocupado || naoLeram.length === 0} onclick={lembrar}
        >Lembrar quem não leu</button
      >
      {#if aviso.ultimo_lembrete_em}<div class="caixa-info" style="text-align:center">
          Último lembrete: {aviso.ultimo_lembrete_em}
        </div>{/if}
      {#if !cancelando}
        <button class="btn perigo" onclick={() => (cancelando = true)}>Cancelar aviso</button>
      {:else}
        <div class="cartao modal-motivo">
          <div class="campo">
            <label for="mot">Motivo do cancelamento</label>
            <textarea id="mot" class="in" bind:value={motivo} maxlength="500"></textarea>
          </div>
          <div class="linha2">
            <button
              class="btn sec peq"
              onclick={() => {
                cancelando = false;
                erro = '';
              }}>Voltar</button
            >
            <button class="btn perigo peq" disabled={ocupado} onclick={cancelar}>Confirmar</button>
          </div>
        </div>
      {/if}
    {/if}
  {:else}
    {#if info}<div class="ok" role="status">{info}</div>{/if}
    {#if aviso.ciente_em}
      <div class="cartao">
        <span class="selo ver">Ciente</span>
        <div class="meta">em {aviso.ciente_em}</div>
      </div>
    {:else}
      <button class="btn pri" disabled={ocupado} onclick={ciente}>Estou ciente</button>
    {/if}
  {/if}
{/if}

{#if erro}<div class="erro" role="alert">{erro}</div>{/if}
