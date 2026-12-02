<script>
  import { onMount } from 'svelte';
  import { docs, mascararEmail } from './api.js';
  import { copiarArquivo } from './arquivo.js';
  import QuadroAssinatura from './QuadroAssinatura.svelte';

  let { id, usuario, onfeito } = $props();

  let doc = $state(null);
  let nome = $state('');
  let desenho = $state(null);
  let selfie = $state(null);
  let selfieUrl = $state('');
  let codigo = $state('');
  let codigoEnviado = $state(false);
  let enviandoCodigo = $state(false);
  let enviando = $state(false);
  let erro = $state('');
  let foco = $state(false);
  /* a pessoa DIGITA o CPF (o servidor compara com o cadastro) e marca que leu e concorda com o texto de aceite */
  let cpf = $state('');
  let aceito = $state(false);

  const cpfDigitos = $derived(cpf.replace(/\D/g, ''));
  const aceite = $derived(doc?.aceite_app ?? null);
  const email = $derived(mascararEmail(usuario?.email));
  const semCpf = $derived(!!usuario && String(usuario.cpf ?? '').replace(/\D/g, '').length !== 11);

  onMount(async () => {
    try {
      doc = await docs.ver(id);
    } catch (e) {
      erro = e.message;
    }
  });
  $effect(() => {
    if (usuario?.nome && !nome) nome = usuario.nome;
  });

  async function pedirCodigo() {
    enviandoCodigo = true;
    erro = '';
    try {
      await docs.codigo(id);
      codigoEnviado = true;
      codigo = '';
    } catch (e) {
      erro = e.message;
    } finally {
      enviandoCodigo = false;
    }
  }

  async function escolherSelfie(ev) {
    const campo = ev.currentTarget; // depois do await o evento perde o currentTarget
    const r = await copiarArquivo(campo.files?.[0]);
    campo.value = '';
    if (r.erro) {
      erro = r.erro;
      return;
    }
    const f = r.arquivo;
    if (!f) return;
    if (selfieUrl) URL.revokeObjectURL(selfieUrl);
    selfie = f;
    selfieUrl = URL.createObjectURL(f);
    erro = '';
  }

  /* 12345678909 → 123.456.789-09, enquanto digita */
  function formatarCpf(d) {
    const p = [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join('.');
    return d.length > 9 ? p + '-' + d.slice(9) : p;
  }

  function digitarCpf(ev) {
    cpf = formatarCpf(ev.currentTarget.value.replace(/\D/g, '').slice(0, 11));
    ev.currentTarget.value = cpf;
  }

  function digitos(ev) {
    codigo = ev.currentTarget.value.replace(/\D/g, '').slice(0, 6);
    ev.currentTarget.value = codigo;
  }

  async function assinar() {
    erro = '';
    if (semCpf) erro = 'Seu cadastro não tem CPF.';
    else if (!nome.trim()) erro = 'Confirme seu nome completo.';
    else if (cpfDigitos.length !== 11) erro = 'Digite seu CPF (11 números).';
    else if (!desenho) erro = 'Desenhe a assinatura e toque em Pronto.';
    else if (!selfie) erro = 'Tire a selfie.';
    else if (!codigoEnviado) erro = 'Peça o código por e-mail.';
    else if (codigo.length !== 6) erro = 'Digite o código de 6 dígitos que chegou por e-mail.';
    else if (!aceite) erro = 'Não foi possível carregar o texto de aceite. Volte e abra de novo.';
    else if (!aceito) erro = 'Marque "Li e concordo" para assinar.';
    if (erro) return;
    enviando = true;
    try {
      const f = new FormData();
      f.append('codigo', codigo);
      f.append('nome', nome.trim());
      f.append('cpf', cpfDigitos);
      f.append('aceite_versao', aceite.versao);
      f.append('desenho', desenho, 'assinatura.png');
      f.append('selfie', selfie, selfie.name || 'selfie.jpg');
      await docs.assinarApp(id, f);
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
  <div class="meta">Confirme seus dados, assine e tire a selfie.</div>
</div>

{#if semCpf}
  <div class="erro" role="alert">
    Seu cadastro não tem CPF. Preencha o CPF em Perfil (menu ☰ → Perfil) e volte aqui para assinar.
  </div>
{/if}

<div class="campo">
  <label for="nome">Nome completo</label>
  <input id="nome" class="in" bind:value={nome} autocomplete="name" />
</div>
<div class="campo">
  <label for="cpf">Seu CPF</label>
  <input
    id="cpf"
    class="in"
    inputmode="numeric"
    autocomplete="off"
    placeholder="000.000.000-00"
    maxlength="14"
    value={cpf}
    oninput={digitarCpf}
  />
</div>

<div class="campo">
  <span class="lbl" style="font-size:14px;font-weight:700;color:var(--text2)">Sua assinatura</span>
  <QuadroAssinatura onpronto={(b) => (desenho = b)} onlimpar={() => (desenho = null)} />
</div>

<div class="campo">
  <span class="lbl" style="font-size:14px;font-weight:700;color:var(--text2)">Selfie</span>
  <label class="selfie">
    <span class="circ">
      {#if selfieUrl}
        <img src={selfieUrl} alt="Sua selfie" />
      {:else}
        <svg
          width="38"
          height="38"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#2D6A4F"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
          ><path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle
            cx="12"
            cy="13"
            r="3.6"
          /></svg
        >
      {/if}
    </span>
    <span class="tx"><b>{selfie ? 'Tirar outra' : 'Tirar selfie'}</b>câmera da frente</span>
    <input type="file" accept="image/jpeg,image/png" capture="user" onchange={escolherSelfie} style="display:none" />
  </label>
</div>

<div class="campo">
  {#if codigoEnviado}
    <label for="cod">Código enviado para {email || 'o seu e-mail'}</label>
    <div class="dig">
      <span class:f={codigo.length > 0} class:foco={foco && codigo.length === 0}>{codigo[0] ?? ''}</span>
      <span class:f={codigo.length > 1} class:foco={foco && codigo.length === 1}>{codigo[1] ?? ''}</span>
      <span class:f={codigo.length > 2} class:foco={foco && codigo.length === 2}>{codigo[2] ?? ''}</span>
      <span class:f={codigo.length > 3} class:foco={foco && codigo.length === 3}>{codigo[3] ?? ''}</span>
      <span class:f={codigo.length > 4} class:foco={foco && codigo.length === 4}>{codigo[4] ?? ''}</span>
      <span class:f={codigo.length > 5} class:foco={foco && codigo.length === 5}>{codigo[5] ?? ''}</span>
      <input
        id="cod"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="6"
        value={codigo}
        oninput={digitos}
        onfocus={() => (foco = true)}
        onblur={() => (foco = false)}
        aria-label="Código de 6 dígitos"
      />
    </div>
    <button class="link verde" disabled={enviandoCodigo} onclick={pedirCodigo}
      >{enviandoCodigo ? 'Enviando…' : 'Reenviar código'}</button
    >
  {:else}
    <span class="lbl" style="font-size:14px;font-weight:700;color:var(--text2)">Código por e-mail</span>
    <button class="btn sec peq" disabled={enviandoCodigo} onclick={pedirCodigo}
      >{enviandoCodigo ? 'Enviando…' : 'Enviar código para ' + (email || 'o meu e-mail')}</button
    >
  {/if}
</div>

{#if aceite}
  <div class="cartao aceite">
    <p>{aceite.texto}</p>
    <label class="concordo">
      <input type="checkbox" bind:checked={aceito} />
      <span>Li e concordo</span>
    </label>
  </div>
{/if}

{#if erro}<div class="erro" role="alert">{erro}</div>{/if}

<button class="btn pri" disabled={enviando || semCpf || !aceite || !aceito} onclick={assinar}
  >{enviando ? 'Assinando…' : 'Assinar documento'}</button
>
