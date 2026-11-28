import { mount, unmount } from 'svelte';
import App from './App.svelte';
import estilo from './estilo.css?inline';
import { configurar } from './api.js';

/* Tela do módulo Documentos e Avisos, montada dentro do app (rda-rdm-app/js/svelte-documentos.js). Uso:
   SvelteDocumentos.montar(elemento, { token, papel, base, aoSair, carregarPdf }) / SvelteDocumentos.desmontar()
   base: URL da API (ex.: 'https://host/api'); sem ela vale VITE_API_URL ou o padrão local.
   papel: 'colaborador' | 'contabilidade' | 'gestor' | 'admin' (a tela confere de novo em /me). */
let instancia = null;
let tagEstilo = null;

export function montar(el, { token, papel = 'colaborador', base, aoSair, carregarPdf } = {}) {
  desmontar();
  configurar({ token, aoVencer: aoSair, base });
  if (!tagEstilo) {
    tagEstilo = document.createElement('style');
    tagEstilo.dataset.documentos = '1';
    tagEstilo.textContent = estilo;
    document.head.appendChild(tagEstilo);
  }
  instancia = mount(App, { target: el, props: { papel, aoSair, carregarPdf } });
}

export function desmontar() {
  if (instancia) {
    unmount(instancia);
    instancia = null;
  }
}
