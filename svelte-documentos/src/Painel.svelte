<script>
  import { onMount } from 'svelte';
  import { docs, abrirEmAba, soData } from './api.js';

  let { id, onfeito } = $props();

  let doc = $state(null);
  let erro = $state('');
  let info = $state('');
  let ocupado = $state(false);
  let filtro = $state('todos');
  let cancelando = $state(false);
  let motivo = $state('');

  const FILTROS = [
    ['todos', 'Todos'],
    ['naoabriu', 'Não abriram'],
    ['abriu', 'Abriram e não concluíram'],
    ['concluidos', 'Concluídos'],
    ['recusados', 'Recusados'],
  ];
  const SELO = {
    enviado: ['cinza', 'Enviado'],
    visualizado: ['lar', 'Visualizado'],
    assinado: ['ver', 'Assinado'],
    ciente: ['ver', 'Ciente'],
    recusado: ['verm', 'Recusado'],
  };
  const CASA = {
    todos: () => true,
    naoabriu: (x) => x.situacao === 'enviado',
    abriu: (x) => x.situacao === 'visualizado',
    concluidos: (x) => ['assinado', 'ciente'].includes(x.situacao),
    recusados: (x) => x.situacao === 'recusado',
  };

  const pessoas = $derived((doc?.destinatarios ?? []).filter(CASA[filtro]));
  /* desativado não recebe lembrete (o servidor ignora), então não conta como pendente */
  const pendentes = $derived(
    (doc?.destinatarios ?? []).filter((x) => x.ativo !== false && ['enviado', 'visualizado'].includes(x.situacao))
      .length
  );

  async function carregar() {
    try {
      doc = await docs.ver(id);
    } catch (e) {
      erro = e.message;
    }
  }
  onMount(carregar);

  async function lembrar() {
    ocupado = true;
    erro = '';
    info = '';
    try {
      const r = await docs.lembrar(id);
      info = r.enviados
        ? `${r.enviados} lembrete${r.enviados > 1 ? 's' : ''} enviado${r.enviados > 1 ? 's' : ''}.` +
          (r.ignorados
            ? ` ${r.ignorados} já ${r.ignorados > 1 ? 'receberam' : 'recebeu'} lembrete há menos de 12 h.`
            : '')
        : r.ignorados
          ? 'Todos os pendentes já receberam lembrete há menos de 12 h.'
          : 'Não há pendentes.';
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
      await docs.cancelar(id, motivo.trim());
      onfeito('Documento cancelado.');
    } catch (e) {
      erro = e.message;
    } finally {
      ocupado = false;
    }
  }

  async function abrir(busca) {
    erro = '';
    try {
      await abrirEmAba(busca);
    } catch (e) {
      erro = e.message;
    }
  }
</script>

{#if !doc && !erro}<div class="carregando">Carregando…</div>{/if}

{#if doc}
  <div class="cartao">
    <h3>{doc.titulo}</h3>
    <div class="meta">
      {doc.categoria ? 'Folha de pagamento' : doc.tipo === 'contrato' ? 'Contrato' : 'Ciência'} · enviado em {soData(
        doc.enviado_em
      )}
    </div>
    {#if doc.cancelado_em}<div class="meta">
        <span class="selo cinza peq">Cancelado</span>
        {doc.cancelado_motivo}
      </div>{/if}
    <div class="meta" style="margin-top:6px">
      <button
        class="link verde"
        style="width:auto;min-height:44px;font-size:14px"
        onclick={() => abrir(() => docs.arquivo(id, 'original'))}>Ver o PDF enviado</button
      >
    </div>
  </div>

  <div class="contadores">
    <div class="cont">
      <b>{doc.enviados + doc.visualizados + doc.concluidos + doc.recusados}</b><span>Enviados</span>
    </div>
    <div class="cont"><b>{doc.visualizados + doc.concluidos + doc.recusados}</b><span>Abriram</span></div>
    <div class="cont"><b>{doc.concluidos}</b><span>Concluídos</span></div>
    <div class="cont vm"><b>{doc.recusados}</b><span>Recusados</span></div>
  </div>

  <div class="chips">
    {#each FILTROS as [k, rot] (k)}
      <button class="chip" class:on={filtro === k} onclick={() => (filtro = k)}>{rot}</button>
    {/each}
  </div>

  <div class="cartao" style="padding:4px 12px">
    {#each pessoas as x (x.id)}
      {@const s = SELO[x.situacao] ?? ['cinza', x.situacao]}
      <div class="pessoa">
        <b
          >{x.nome ?? '(sem nome)'}{#if x.ativo === false}
            <span class="selo cinza peq">Desativado</span>{/if}</b
        ><span class="selo {s[0]}">{s[1]}</span>
        <div class="meta">
          {x.concluido_em ?? x.visualizado_em ?? doc.enviado_em ?? ''}
          {#if x.metodo}<span class="selo cinza peq">{x.metodo === 'govbr' ? 'gov.br' : 'pelo app'}</span>{/if}
          {#if x.lembretes}<span class="selo cinza peq">{x.lembretes} lembrete{x.lembretes > 1 ? 's' : ''}</span>{/if}
        </div>
        {#if x.recusa_motivo}<div class="meta" style="grid-column:1/-1;color:var(--danger)">
            Motivo: {x.recusa_motivo}
          </div>{/if}
        {#if x.situacao === 'assinado'}
          {#if x.carimbado === false}<div class="meta" style="grid-column:1/-1">
              Assinatura em folha anexa (veja o comprovante)
            </div>{/if}
          <div class="acoes">
            {#if x.tem_assinado}<button onclick={() => abrir(() => docs.arquivo(id, 'assinado', x.colaborador_id))}
                >PDF assinado</button
              >{/if}
            <button onclick={() => abrir(() => docs.comprovante(id, x.colaborador_id))}>Comprovante</button>
          </div>
        {/if}
      </div>
    {:else}
      <div class="vazio">Ninguém neste filtro.</div>
    {/each}
  </div>

  {#if info}<div class="ok" role="status">{info}</div>{/if}

  {#if !doc.cancelado_em}
    <button class="btn laranja" disabled={ocupado || pendentes === 0} onclick={lembrar}
      >Lembrar pendentes{pendentes ? ` (${pendentes})` : ''}</button
    >
    {#if !cancelando}
      <button class="btn perigo" onclick={() => (cancelando = true)}>Cancelar documento</button>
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
{/if}

{#if erro}<div class="erro" role="alert">{erro}</div>{/if}
