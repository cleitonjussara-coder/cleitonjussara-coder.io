<script>
  import { onMount } from 'svelte';
  import { docs, abrirEmAba } from './api.js';
  import { copiarArquivo } from './arquivo.js';

  let { id, onapp, onfeito } = $props();

  let doc = $state(null);
  let erro = $state('');
  let enviando = $state(false);
  let arquivo = $state(null);
  let baixou = $state(false);

  onMount(async () => {
    try {
      doc = await docs.ver(id);
    } catch (e) {
      erro = e.message;
    }
  });

  async function baixar() {
    erro = '';
    try {
      await abrirEmAba(() => docs.arquivo(id, 'original'));
      baixou = true;
    } catch (e) {
      erro = e.message;
    }
  }

  async function escolher(ev) {
    const campo = ev.currentTarget; // depois do await o evento perde o currentTarget
    const r = await copiarArquivo(campo.files?.[0]);
    campo.value = '';
    erro = r.erro ?? '';
    arquivo = r.arquivo ?? null;
  }

  async function enviar() {
    if (!arquivo) {
      erro = 'Escolha o PDF assinado.';
      return;
    }
    enviando = true;
    erro = '';
    try {
      const f = new FormData();
      f.append('arquivo', arquivo);
      await docs.govbr(id, f);
      onfeito();
    } catch (e) {
      erro = e.message;
    } finally {
      enviando = false;
    }
  }
</script>

<div class="cartao">
  <h3>{doc?.titulo ?? 'Carregando…'}</h3>
  <div class="meta">Faça os 3 passos abaixo, na ordem.</div>
</div>

<div class="cartao passo">
  <div class="num">1</div>
  <div>
    <h3>Baixar o PDF</h3>
    <button class="btn sec peq" onclick={baixar}>Baixar o PDF</button>
  </div>
</div>

<div class="cartao passo">
  <div class="num">2</div>
  <div>
    <h3>Abrir o assinador gov.br</h3>
    <div class="caixa-info" style="margin-bottom:6px">
      Abre assinador.iti.br em outra aba. Assine lá e baixe o PDF assinado.
    </div>
    <a class="btn sec peq" href="https://assinador.iti.br" target="_blank" rel="noopener noreferrer"
      >Abrir o assinador gov.br</a
    >
  </div>
</div>

<div class="cartao passo">
  <div class="num">3</div>
  <div>
    <h3>Enviar o PDF assinado</h3>
    <label class="btn sec peq arquivo-esc" style="margin-bottom:8px">
      {arquivo ? 'Trocar o arquivo' : 'Escolher o arquivo'}
      <input type="file" accept="application/pdf,.pdf" onchange={escolher} style="display:none" />
    </label>
    {#if arquivo}<div class="caixa-info" style="margin-bottom:8px;overflow-wrap:anywhere">{arquivo.name}</div>{/if}
    <button class="btn pri peq" disabled={!arquivo || enviando} onclick={enviar}
      >{enviando ? 'Conferindo a assinatura…' : 'Enviar o PDF assinado'}</button
    >
  </div>
</div>

{#if erro}<div class="erro" role="alert">{erro}</div>{/if}

<button class="link verde" onclick={onapp}>Prefiro assinar pelo app</button>
