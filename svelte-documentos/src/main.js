import { mount, unmount } from 'svelte';
import App from './App.svelte';
import estilo from './estilo.css?inline';
import { configurar } from './api.js';

/* Tela à parte do módulo Documentos e Avisos (fora do app). Uso:
   SvelteDocumentos.montar(elemento, { token, papel }) / SvelteDocumentos.desmontar()
   papel: 'colaborador' | 'contabilidade' | 'gestor' | 'admin' (a tela confere de novo em /me). */
let instancia = null;
let tagEstilo = null;

export function montar(el, { token, papel = 'colaborador', aoSair } = {}) {
  desmontar();
  configurar({ token, aoVencer: aoSair });
  if (!tagEstilo) {
    tagEstilo = document.createElement('style');
    tagEstilo.dataset.documentos = '1';
    tagEstilo.textContent = estilo;
    document.head.appendChild(tagEstilo);
  }
  instancia = mount(App, { target: el, props: { papel, aoSair } });
}

export function desmontar() {
  if (instancia) {
    unmount(instancia);
    instancia = null;
  }
}
