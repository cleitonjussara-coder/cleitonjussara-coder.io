<script>
  import { copiarArquivo } from '../../svelte-documentos/src/arquivo.js';

  /* Pasta "Folha de pagamento" de um colaborador (28/11/2026). `dados` vem pronto do main.js (itens do servidor);
     o formulário de envio vive aqui, sem remontar enquanto a pessoa preenche. */
  let { dados, ano, meses, onEnviar, onAbrir, onApagar, onRestaurar, onBaixarZip } = $props();

  const TIPOS = [
    ['holerite', 'Holerite'],
    ['comprovante', 'Comprovante de pagamento'],
    ['ferias', 'Férias'],
    ['decimo', '13º salário'],
    ['rescisao', 'Rescisão'],
    ['outro', 'Outro'],
  ];

  let enviando = $state(false);
  let formAberto = $state(false);
  let competencia = $state(dados.competenciaPadrao);
  let categoria = $state('holerite');
  let assinatura = $state(false);
  let observacao = $state('');
  let arquivo = $state(null);
  let erro = $state('');
  let apagando = $state(null); // id do documento esperando o motivo
  let motivo = $state('');
  let verApagados = $state(false);

  const grupos = $derived.by(() => {
    const por = new Map();
    for (const d of dados.itens) {
      const m = Number(d.competencia.slice(5, 7));
      if (!por.has(m)) por.set(m, []);
      por.get(m).push(d);
    }
    return [...por].sort((a, b) => b[0] - a[0]).map(([m, itens]) => ({ nome: meses[m - 1], itens }));
  });
  const qtdTxt = (q) => `${q} documento${q === 1 ? '' : 's'}`;
  const dia = (s) => String(s || '').slice(0, 5);

  function situacao(d) {
    if (d.situacao === 'enviado') return { txt: '✍️ Falta assinar · ainda não abriu', cor: 'espera' };
    if (d.situacao === 'visualizado') return { txt: '👁 Abriu · falta assinar', cor: 'espera' };
    if (d.situacao === 'assinado')
      return {
        txt: `✅ Assinado ${dia(d.concluido_em)} ${d.metodo === 'govbr' ? 'pelo gov.br' : 'pelo app'}`,
        cor: 'ok',
      };
    if (d.situacao === 'recusado')
      return { txt: `⛔ Recusado${d.recusa_motivo ? ': ' + d.recusa_motivo : ''}`, cor: 'ruim' };
    return null;
  }

  async function escolher(ev) {
    const campo = ev.currentTarget;
    const r = await copiarArquivo(campo.files?.[0]); // o seletor do celular entrega uma referência que expira
    campo.value = '';
    erro = r.erro ?? '';
    arquivo = r.arquivo ?? null;
  }

  const ehPdf = (f) => !!f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name));

  async function salvar() {
    erro = !competencia
      ? 'Informe o mês de referência.'
      : !arquivo
        ? 'Escolha o arquivo.'
        : assinatura && !ehPdf(arquivo)
          ? 'Para pedir assinatura o arquivo precisa ser PDF.'
          : '';
    if (erro) return;
    const f = new FormData();
    f.append('competencia', competencia);
    f.append('categoria', categoria);
    f.append('arquivo', arquivo);
    f.append('assinatura', assinatura ? '1' : '0');
    if (observacao.trim()) f.append('observacao', observacao.trim());
    enviando = true;
    try {
      await onEnviar(f, assinatura); // deu certo: o main.js remonta a pasta
    } catch (e) {
      erro = e.message || 'Não foi possível enviar.';
    } finally {
      enviando = false;
    }
  }

  async function apagar(id) {
    if (!motivo.trim()) {
      erro = 'Escreva o motivo.';
      return;
    }
    enviando = true;
    try {
      await onApagar(id, motivo.trim());
    } catch (e) {
      erro = e.message || 'Não foi possível apagar.';
    } finally {
      enviando = false;
    }
  }
</script>

{#if formAberto}
  <div class="arq-grupo arq-folha-form">
    <div class="arq-grupo-hd"><span>＋ Enviar documento</span></div>
    <label class="arq-f"
      ><small>Mês de referência</small><input
        type="month"
        bind:value={competencia}
        min="2000-01"
        max="2099-12"
      /></label
    >
    <label class="arq-f"
      ><small>Tipo</small>
      <select bind:value={categoria}
        >{#each TIPOS as [v, r]}<option value={v}>{r}</option>{/each}</select
      >
    </label>
    <label class="arq-folha-arq">
      {#if arquivo}<span>📎 {arquivo.name}</span><small>toque para trocar</small>
      {:else}<span>📎 Escolher arquivo ou tirar foto</span><small
          >{assinatura ? 'somente PDF, até 10 MB' : 'PDF ou foto, até 10 MB'}</small
        >{/if}
      <input
        type="file"
        accept={assinatura ? 'application/pdf,.pdf' : 'application/pdf,.pdf,image/jpeg,image/png'}
        onchange={escolher}
      />
    </label>
    <label class="arq-folha-marca">
      <input type="checkbox" bind:checked={assinatura} disabled={!dados.podePedirAssinatura} />
      <span
        ><b>Pedir assinatura do colaborador</b>
        <small
          >{!dados.podePedirAssinatura
            ? 'Indisponível para esta pessoa (desativada, sem confirmação ou sem acesso a Documentos).'
            : 'A pessoa recebe o aviso e assina em Documentos. Ela vê só este documento.'}</small
        ></span
      >
    </label>
    {#if assinatura && !dados.temCpf}<div class="arq-folha-alerta">
        ⚠️ Sem CPF no cadastro: a pessoa não consegue assinar até o CPF ser preenchido.
      </div>{/if}
    <label class="arq-f"
      ><small>Observação (opcional)</small><input type="text" bind:value={observacao} maxlength="2000" /></label
    >
  </div>
  {#if erro}<div class="arq-folha-erro" role="alert">{erro}</div>{/if}
  <button class="btn btn-primary btn-full" style="min-height:54px" disabled={enviando} onclick={salvar}
    >{enviando ? 'Enviando…' : assinatura ? 'Enviar para assinar' : 'Salvar na pasta'}</button
  >
  <button
    class="btn btn-outline btn-full"
    style="min-height:50px"
    disabled={enviando}
    onclick={() => {
      formAberto = false;
      erro = '';
    }}>Cancelar</button
  >
{:else}
  <button
    class="btn btn-primary btn-full"
    style="min-height:50px"
    onclick={() => {
      formAberto = true;
      erro = '';
      apagando = null;
    }}>＋ Enviar documento</button
  >
  {#if !dados.itens.length}<div class="db-card" style="text-align:center;color:var(--text2)">
      Nenhum documento em {ano}.
    </div>{/if}
  {#each grupos as g}
    <div class="arq-grupo">
      <div class="arq-grupo-hd"><span>{g.nome}</span><span>{qtdTxt(g.itens.length)}</span></div>
      {#each g.itens as d (d.id)}
        {@const s = situacao(d)}
        <div class="arq-lin">
          <button
            class="arq-lin-abrir arq-folha-lin"
            onclick={() => onAbrir(d, d.tem_assinado ? 'assinado' : 'original')}
          >
            <b>{d.titulo}</b>
            <small
              >enviado {dia(d.enviado_em)}{d.enviado_por ? ' por ' + d.enviado_por : ''} · {d.extensao === 'pdf'
                ? 'PDF'
                : 'Foto'}</small
            >
            {#if d.observacao}<small>{d.observacao}</small>{/if}
            {#if s}<em class="arq-folha-sit {s.cor}">{s.txt}</em>{/if}
          </button>
          <div class="arq-folha-bts">
            {#if d.tem_comprovante}<button
                class="arq-acao"
                onclick={() => onAbrir(d, 'comprovante')}
                title="Comprovante da assinatura"
                aria-label="Comprovante da assinatura">📜</button
              >{/if}
            {#if dados.podeApagar}<button
                class="arq-acao"
                onclick={() => {
                  apagando = d.id;
                  motivo = '';
                  erro = '';
                }}
                title="Apagar"
                aria-label="Apagar">🗑</button
              >{/if}
          </div>
        </div>
        {#if apagando === d.id}
          <div class="arq-folha-apagar">
            <label class="arq-f"
              ><small>Por que apagar? (vai para Apagados, dá para restaurar)</small><input
                type="text"
                bind:value={motivo}
                maxlength="500"
              /></label
            >
            {#if erro}<div class="arq-folha-erro" role="alert">{erro}</div>{/if}
            <div class="arq-bts">
              <button
                class="btn btn-outline"
                disabled={enviando}
                onclick={() => {
                  apagando = null;
                  erro = '';
                }}>Voltar</button
              >
              <button class="btn btn-primary" disabled={enviando} onclick={() => apagar(d.id)}>Apagar</button>
            </div>
          </div>
        {/if}
      {/each}
    </div>
  {/each}
  {#if dados.itens.length}
    <button class="btn btn-outline btn-full" style="min-height:50px" onclick={onBaixarZip}
      >⬇️ Baixar tudo de {ano} (ZIP)</button
    >
  {/if}
  {#if dados.apagados.length}
    <button
      type="button"
      class="arq-ver-meses"
      aria-expanded={verApagados}
      onclick={() => (verApagados = !verApagados)}
    >
      <span>🗑 Apagados ({dados.apagados.length})</span><span class="arq-abrir"
        >{verApagados ? 'Fechar ▲' : 'Abrir ▼'}</span
      >
    </button>
    {#if verApagados}
      <div class="arq-grupo">
        {#each dados.apagados as d (d.id)}
          <div class="arq-lin">
            <button class="arq-lin-abrir arq-folha-lin" onclick={() => onAbrir(d, 'original')}>
              <b>{d.titulo}</b><small>apagado {dia(d.cancelado_em)} · {d.cancelado_motivo}</small>
            </button>
            <div class="arq-folha-bts">
              <button class="arq-acao arq-folha-rest" onclick={() => onRestaurar(d.id)}>Restaurar</button>
            </div>
          </div>
        {/each}
      </div>
    {/if}
  {/if}
{/if}
