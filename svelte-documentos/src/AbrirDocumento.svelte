<script>
  import { onMount } from 'svelte';
  import { docs, abrirEmAba, soData } from './api.js';

  let { id, usuario, gestao = false, ongovbr, onapp, onfeito } = $props();

  let doc = $state(null);
  let erro = $state('');
  let ocupado = $state(false);
  let abriu = $state(false);
  let recusando = $state(false);
  let motivo = $state('');

  /* a linha é a do usuário logado (gestor/admin recebem a lista inteira, então não vale destinatarios[0]) */
  const linha = $derived(
    usuario
      ? (doc?.destinatarios?.find((x) => x.colaborador_id === usuario.id) ?? null)
      : gestao
        ? null
        : (doc?.destinatarios?.[0] ?? null)
  );
  const pendente = $derived(linha && ['enviado', 'visualizado'].includes(linha.situacao));
  const aberto = $derived(abriu || (linha && linha.situacao !== 'enviado'));

  async function carregar() {
    try {
      doc = await docs.ver(id);
    } catch (e) {
      erro = e.message;
    }
  }
  onMount(carregar);

  async function abrirPdf() {
    erro = '';
    try {
      await abrirEmAba(() => docs.arquivo(id, 'original'));
      abriu = true;
    } catch (e) {
      erro = e.message;
    }
  }

  async function baixar(busca) {
    erro = '';
    try {
      await abrirEmAba(busca);
    } catch (e) {
      erro = e.message;
    }
  }

  async function ciente() {
    ocupado = true;
    erro = '';
    try {
      await docs.ciente(id);
      onfeito('Ciência registrada.');
    } catch (e) {
      erro = e.message;
    } finally {
      ocupado = false;
    }
  }

  async function recusar() {
    if (!motivo.trim()) {
      erro = 'Conte o motivo da recusa.';
      return;
    }
    ocupado = true;
    erro = '';
    try {
      await docs.recusar(id, motivo.trim());
      onfeito('Recusa registrada.');
    } catch (e) {
      erro = e.message;
    } finally {
      ocupado = false;
    }
  }
</script>

{#if !doc && !erro}
  <div class="carregando">Carregando…</div>
{/if}

{#if doc}
  <div class="cartao">
    <h3>{doc.titulo}</h3>
    <div class="meta">
      {doc.categoria ? 'Folha de pagamento' : doc.tipo === 'contrato' ? 'Contrato' : 'Ciência'} · Petermann &amp; Morais
    </div>
    <div class="meta">Enviado em {doc.enviado_em}</div>
    {#if doc.descricao}<div class="meta forte" style="margin-top:6px">{doc.descricao}</div>{/if}
  </div>

  <div class="pdf">
    <span class="rot"
      >{doc.categoria
        ? 'Leia o documento antes de assinar.'
        : doc.tipo === 'contrato'
          ? 'Leia o contrato antes de assinar.'
          : 'Abra o PDF para conferir.'}</span
    >
    <button class="btn sec peq" style="width:auto;padding:0 18px" onclick={abrirPdf}>Abrir o PDF</button>
  </div>

  {#if linha}
    {#if pendente}
      {#if doc.tipo === 'ciencia'}
        <div class="caixa-info">
          {aberto
            ? 'Você abriu o documento. Agora é só confirmar.'
            : 'Leia o documento acima. O botão fica ativo depois que você abrir o PDF.'}
        </div>
        <button class="btn pri" disabled={!aberto || ocupado} onclick={ciente}>Li e estou ciente</button>
      {:else}
        {#if !aberto}<div class="caixa-info">
            Abra e leia o PDF acima. Os botões de assinar ficam ativos depois que você abrir.
          </div>{/if}
        <button class="btn pri" disabled={!aberto || ocupado} onclick={ongovbr}
          >Assinar pelo gov.br<small>precisa de conta gov.br prata ou ouro</small></button
        >
        <button class="btn sec" disabled={!aberto || ocupado} onclick={onapp}
          >Assinar pelo app<small>não tenho gov.br prata/ouro</small></button
        >
      {/if}

      {#if !recusando}
        <button class="link" onclick={() => (recusando = true)}>Recusar</button>
      {:else}
        <div class="cartao modal-motivo">
          <div class="campo">
            <label for="motivo">Por que você está recusando?</label>
            <textarea id="motivo" class="in" bind:value={motivo} maxlength="500"></textarea>
          </div>
          <div class="linha2">
            <button
              class="btn sec peq"
              onclick={() => {
                recusando = false;
                erro = '';
              }}>Voltar</button
            >
            <button class="btn perigo peq" disabled={ocupado} onclick={recusar}>Confirmar recusa</button>
          </div>
        </div>
      {/if}
    {:else}
      <div class="cartao">
        {#if linha.situacao === 'assinado'}
          <span class="selo ver">Assinado</span>
          <div class="meta">em {linha.concluido_em} · {linha.metodo === 'govbr' ? 'pelo gov.br' : 'pelo app'}</div>
        {:else if linha.situacao === 'ciente'}
          <span class="selo ver">Ciente</span>
          <div class="meta">em {linha.concluido_em}</div>
        {:else if linha.situacao === 'recusado'}
          <span class="selo verm">Recusado</span>
          <div class="meta">
            em {soData(linha.concluido_em)}{linha.recusa_motivo ? ' · ' + linha.recusa_motivo : ''}
          </div>
        {/if}
      </div>
      {#if linha.situacao === 'assinado'}
        {#if linha.carimbado === false}<div class="caixa-info">Assinatura em folha anexa (veja o comprovante)</div>{/if}
        {#if linha.tem_assinado}<button class="btn sec peq" onclick={() => baixar(() => docs.arquivo(id, 'assinado'))}
            >Baixar o PDF assinado</button
          >{/if}
        <button class="btn sec peq" onclick={() => baixar(() => docs.comprovante(id))}>Baixar o comprovante</button>
      {/if}
    {/if}
  {/if}
{/if}

{#if erro}<div class="erro" role="alert">{erro}</div>{/if}
