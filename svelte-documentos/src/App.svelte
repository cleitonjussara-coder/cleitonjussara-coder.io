<script>
  import { onMount } from 'svelte';
  import { docs, avisos as avisosApi, eu as buscarEu } from './api.js';
  import MeusDocumentos from './MeusDocumentos.svelte';
  import Avisos from './Avisos.svelte';
  import AvisoDetalhe from './AvisoDetalhe.svelte';
  import AbrirDocumento from './AbrirDocumento.svelte';
  import AssinarGovbr from './AssinarGovbr.svelte';
  import AssinarApp from './AssinarApp.svelte';
  import Painel from './Painel.svelte';
  import EnviarDocumento from './EnviarDocumento.svelte';

  let { papel = 'colaborador', aoSair = null, carregarPdf = null } = $props();

  let usuario = $state(null);
  let lista = $state([]);
  let listaAvisos = $state([]);
  let carregando = $state(true);
  let erro = $state('');
  let aba = $state('docs');
  let aviso = $state('');
  /* pilha de telas: a última é a que aparece */
  let pilha = $state([{ nome: 'inicio' }]);

  const atual = $derived(pilha[pilha.length - 1]);
  /* piloto: chave ausente (servidor antigo) vale 'gestao', o lado seguro */
  const liberadoPara = $derived(usuario?.documentos?.liberado_para ?? 'gestao');
  const papelAtual = $derived(usuario?.role ?? papel);
  /* contabilidade só chega até aqui com liberado_para=todos: no piloto o servidor responde 404 e a tela nem abre (13/11/2026) */
  const gestao = $derived(['contabilidade', 'gestor', 'admin'].includes(papelAtual));
  const temAvisoNovo = $derived(listaAvisos.some((a) => 'ciente_em' in a && !a.ciente_em && !a.cancelado_em));

  const titulos = $derived({
    abrir: 'Documento',
    govbr: 'Assinar pelo gov.br',
    app: 'Assinar pelo app',
    painel: 'Painel de documentos',
    enviar: 'Enviar documento',
    novoAviso: 'Novo aviso',
    aviso: gestao ? 'Acompanhar aviso' : 'Aviso',
  });

  async function carregar() {
    erro = '';
    try {
      const [d, a] = await Promise.all([docs.listar(), avisosApi.listar()]);
      lista = d;
      listaAvisos = a;
    } catch (e) {
      erro = e.message;
    } finally {
      carregando = false;
    }
  }

  onMount(async () => {
    try {
      usuario = await buscarEu();
    } catch (e) {
      erro = e.message;
    }
    await carregar();
  });

  /* 13/11/2026: dentro do app quem rola é o #app-content, não a janela; fora dele (tela avulsa) vale window */
  function rolarAoTopo() {
    document.getElementById('app-content')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  function ir(nome, params = {}) {
    aviso = '';
    pilha = [...pilha, { nome, ...params }];
    rolarAoTopo();
  }
  function voltar(mensagem = '') {
    if (pilha.length > 1) pilha = pilha.slice(0, -1);
    aviso = mensagem;
    rolarAoTopo();
    carregar();
  }
  /* depois de assinar/enviar: volta para a tela mais recente com esse nome (ou o início) */
  function voltarPara(nome, mensagem = '') {
    const i = pilha.findLastIndex((t) => t.nome === nome);
    pilha = i >= 0 ? pilha.slice(0, i + 1) : [{ nome: 'inicio' }];
    aviso = mensagem;
    rolarAoTopo();
    carregar();
  }
  function substituir(nome, params = {}) {
    pilha = [...pilha.slice(0, -1), { nome, ...params }];
    aviso = '';
    rolarAoTopo();
  }
</script>

<div class="pd">
  <header class="hdr">
    {#if atual.nome === 'inicio'}
      <div class="logo">PETERMANN<span>/DOCUMENTOS</span></div>
      {#if aoSair}
        <button
          class="voltar"
          style="margin-left:auto;font-size:14px;width:auto;padding:0 14px;border-radius:22px"
          onclick={aoSair}>Sair</button
        >
      {/if}
    {:else}
      <button class="voltar" onclick={() => voltar()} aria-label="Voltar">‹</button>
      <div class="tit">{titulos[atual.nome] ?? ''}</div>
    {/if}
  </header>

  <main class="corpo">
    {#if aviso}<div class="ok" role="status">{aviso}</div>{/if}

    {#if atual.nome === 'inicio'}
      {#if gestao}
        <div class="linha2">
          <button class="btn pri peq" onclick={() => ir('enviar')}>Enviar documento</button>
          <button class="btn sec peq" onclick={() => ir('novoAviso')}>Novo aviso</button>
        </div>
      {/if}
      <div class="abas" role="tablist">
        <button
          class="aba"
          class:on={aba === 'docs'}
          role="tab"
          aria-selected={aba === 'docs'}
          onclick={() => (aba = 'docs')}>Documentos</button
        >
        <button
          class="aba"
          class:on={aba === 'avisos'}
          role="tab"
          aria-selected={aba === 'avisos'}
          onclick={() => (aba = 'avisos')}
        >
          Avisos{#if temAvisoNovo}<span class="bola" style="margin:0 0 0 6px" aria-label="aviso novo"></span>{/if}
        </button>
      </div>
      {#if carregando}
        <div class="carregando">Carregando…</div>
      {:else if erro}
        <div class="erro" role="alert">{erro}</div>
        <button class="btn sec peq" onclick={carregar}>Tentar de novo</button>
      {:else if aba === 'docs'}
        <MeusDocumentos
          {gestao}
          documentos={lista}
          onabrir={(id) => ir('abrir', { id })}
          onpainel={(id) => ir('painel', { id })}
        />
      {:else}
        <Avisos {gestao} avisos={listaAvisos} onabrir={(id) => ir('aviso', { id })} />
      {/if}
    {:else if atual.nome === 'abrir'}
      <AbrirDocumento
        id={atual.id}
        {usuario}
        {gestao}
        ongovbr={() => ir('govbr', { id: atual.id })}
        onapp={() => ir('app', { id: atual.id })}
        onfeito={(m) => voltar(m)}
      />
    {:else if atual.nome === 'govbr'}
      <AssinarGovbr
        id={atual.id}
        onapp={() => substituir('app', { id: atual.id })}
        onfeito={() => voltarPara('inicio', 'Documento assinado pelo gov.br.')}
      />
    {:else if atual.nome === 'app'}
      <AssinarApp id={atual.id} {usuario} onfeito={() => voltarPara('inicio', 'Documento assinado pelo app.')} />
    {:else if atual.nome === 'painel'}
      <Painel id={atual.id} onfeito={(m) => voltarPara('inicio', m)} />
    {:else if atual.nome === 'enviar'}
      <EnviarDocumento
        modo="documento"
        {liberadoPara}
        {carregarPdf}
        onfeito={(m) => {
          aba = 'docs';
          voltarPara('inicio', m);
        }}
      />
    {:else if atual.nome === 'novoAviso'}
      <EnviarDocumento
        modo="aviso"
        {liberadoPara}
        onfeito={(m) => {
          aba = 'avisos';
          voltarPara('inicio', m);
        }}
      />
    {:else if atual.nome === 'aviso'}
      <AvisoDetalhe id={atual.id} {gestao} onfeito={(m) => voltarPara('inicio', m)} />
    {/if}
  </main>
</div>
