<script>
  import { onMount } from 'svelte';
  import { docs, avisos, colaboradores } from './api.js';
  import { copiarArquivo } from './arquivo.js';
  import LocalAssinatura from './LocalAssinatura.svelte';

  /* modo 'documento' (PDF, contrato ou ciência) ou 'aviso' (texto, anexo opcional) */
  let { modo = 'documento', liberadoPara = 'gestao', onfeito, carregarPdf = null } = $props();

  let gente = $state([]);
  let carregandoGente = $state(true);
  let arquivo = $state(null);
  let tipo = $state('contrato');
  let titulo = $state('');
  let texto = $state('');
  let competencia = $state('');
  let todos = $state(true);
  let marcados = $state({});
  let busca = $state('');
  let erro = $state('');
  let enviando = $state(false);
  let local = $state(null); // { pagina, x, y, largura, altura } ou null (só contrato)

  /* mesma regra do servidor (Permissoes::podeReceber): ativo, já confirmado na entrada, fora da contabilidade
     e, no piloto (liberadoPara 'gestao'), só gestor e admin.
     Sem o campo confirmado_em (coluna ainda não migrada) ninguém conta como pendente, como no servidor. */
  const confirmado = (c) => !('confirmado_em' in c) || !!c.confirmado_em;
  const elegiveis = $derived(
    gente.filter(
      (c) =>
        c.ativo !== false &&
        confirmado(c) &&
        c.role !== 'contabilidade' &&
        (liberadoPara !== 'gestao' || c.role === 'gestor' || c.role === 'admin')
    )
  );
  const visiveis = $derived(
    elegiveis.filter((c) => !busca.trim() || c.nome.toLowerCase().includes(busca.trim().toLowerCase()))
  );
  const qtdMarcados = $derived(elegiveis.filter((c) => marcados[c.id]).length);

  onMount(async () => {
    try {
      gente = await colaboradores();
    } catch (e) {
      erro = e.message;
    } finally {
      carregandoGente = false;
    }
  });

  async function escolher(ev) {
    const campo = ev.currentTarget; // depois do await o evento perde o currentTarget
    const r = await copiarArquivo(campo.files?.[0]);
    campo.value = '';
    erro = r.erro ?? '';
    arquivo = r.arquivo ?? null;
    local = null;
    if (arquivo && modo === 'documento' && !titulo.trim()) titulo = arquivo.name.replace(/\.[^.]+$/, '');
  }

  async function enviar() {
    erro = '';
    if (modo === 'documento' && !arquivo) erro = 'Escolha o arquivo PDF.';
    else if (!titulo.trim()) erro = 'Informe o título.';
    else if (modo === 'aviso' && !texto.trim()) erro = 'Escreva o aviso.';
    else if (!todos && qtdMarcados === 0)
      erro = `Escolha quem vai receber, ou marque ${liberadoPara === 'gestao' ? 'Toda a gestão' : 'Todos'}.`;
    if (erro) return;

    const f = new FormData();
    f.append('titulo', titulo.trim());
    if (modo === 'documento') {
      f.append('arquivo', arquivo);
      f.append('tipo', tipo);
      if (competencia) f.append('competencia', competencia);
      if (tipo === 'contrato' && local) {
        f.append('assinatura_pagina', String(local.pagina));
        f.append('assinatura_x', String(local.x));
        f.append('assinatura_y', String(local.y));
        f.append('assinatura_largura', String(local.largura));
        f.append('assinatura_altura', String(local.altura));
      }
    } else {
      f.append('texto', texto.trim());
      if (arquivo) f.append('anexo', arquivo);
    }
    if (todos) f.append('todos', '1');
    else for (const c of elegiveis) if (marcados[c.id]) f.append('destinatarios[]', c.id);

    enviando = true;
    try {
      if (modo === 'documento') {
        const r = await docs.enviar(f);
        /* 13/11/2026: o servidor não conseguiu usar o local marcado (PDF que o leitor não entende) */
        onfeito(r?.aviso_local ? 'Documento enviado. ' + r.aviso_local : 'Documento enviado.');
      } else {
        await avisos.enviar(f);
        onfeito('Aviso enviado.');
      }
    } catch (e) {
      erro = e.message;
    } finally {
      enviando = false;
    }
  }
</script>

<label class="envio" style="cursor:pointer">
  {#if arquivo}
    <span style="overflow-wrap:anywhere">{arquivo.name}</span><small>toque para trocar</small>
  {:else}
    {modo === 'documento' ? 'Escolher o PDF' : 'Anexar um arquivo (opcional)'}<small
      >{modo === 'documento' ? 'somente PDF, até 10 MB' : 'PDF, JPEG ou PNG, até 10 MB'}</small
    >
  {/if}
  <input
    type="file"
    accept={modo === 'documento' ? 'application/pdf,.pdf' : 'application/pdf,image/jpeg,image/png'}
    onchange={escolher}
    style="display:none"
  />
</label>

{#if modo === 'documento'}
  <div class="campo">
    <span style="font-size:14px;font-weight:700;color:var(--text2)">Tipo</span>
    <button
      class="rad"
      onclick={() => {
        tipo = 'contrato';
        local = null;
      }}><i class:on={tipo === 'contrato'}></i>Contrato (pede assinatura)</button
    >
    <button
      class="rad"
      onclick={() => {
        tipo = 'ciencia';
        local = null;
      }}><i class:on={tipo === 'ciencia'}></i>Holerite ou ciência</button
    >
  </div>
{/if}

{#if modo === 'documento' && tipo === 'contrato' && arquivo}
  {#key arquivo}
    <LocalAssinatura {arquivo} {carregarPdf} onlocal={(l) => (local = l)} />
  {/key}
{/if}

<div class="campo">
  <label for="tit">Título</label>
  <input id="tit" class="in" bind:value={titulo} maxlength="120" />
</div>

{#if modo === 'documento'}
  <div class="campo">
    <label for="comp">Competência (mês/ano)</label>
    <input id="comp" class="in" type="month" bind:value={competencia} />
  </div>
{:else}
  <div class="campo">
    <label for="txt">Texto do aviso</label>
    <textarea id="txt" class="in" bind:value={texto} maxlength="5000"></textarea>
  </div>
{/if}

<div class="campo">
  <span style="font-size:14px;font-weight:700;color:var(--text2)">Destinatários</span>
  <button class="dest" onclick={() => (todos = !todos)}>
    <span class="cx" class:on={todos}>{todos ? '✓' : ''}</span>
    <span class="n"
      >{#if liberadoPara === 'gestao'}<b>Toda a gestão</b> ({elegiveis.length}){:else}<b>Todos</b> ({elegiveis.length} colaboradores
        ativos){/if}</span
    >
  </button>
  {#if !todos}
    <input class="in" type="search" placeholder="Buscar por nome" bind:value={busca} style="margin:4px 0" />
    {#if carregandoGente}<div class="carregando">Carregando…</div>{/if}
    <div class="lista-dest">
      {#each visiveis as c (c.id)}
        <button class="dest" onclick={() => (marcados[c.id] = !marcados[c.id])}>
          <span class="cx" class:on={marcados[c.id]}>{marcados[c.id] ? '✓' : ''}</span>
          <span class="n">{c.nome}</span>
        </button>
      {/each}
    </div>
    <div class="caixa-info">{qtdMarcados} escolhido{qtdMarcados === 1 ? '' : 's'}</div>
  {/if}
</div>

{#if erro}<div class="erro" role="alert">{erro}</div>{/if}

<button class="btn pri" disabled={enviando} onclick={enviar}>{enviando ? 'Enviando…' : 'Enviar'}</button>
