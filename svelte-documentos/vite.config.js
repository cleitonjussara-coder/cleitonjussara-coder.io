import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import path from 'path';

const dirname = import.meta.dirname;

/* O build vai para rda-rdm-app/js/svelte-documentos.js (como o svelte-arquivos). emptyOutDir fica false: true apagaria os outros bundles do app. */
export default defineConfig({
  plugins: [
    svelte({
      compilerOptions: { css: 'injected' },
    }),
  ],
  build: {
    outDir: path.resolve(dirname, '../rda-rdm-app/js'),
    emptyOutDir: false,
    lib: {
      entry: path.resolve(dirname, 'src/main.js'),
      name: 'SvelteDocumentos',
      formats: ['iife'],
      fileName: () => 'svelte-documentos.js',
    },
    rollupOptions: {
      output: { assetFileNames: 'svelte-documentos.[ext]' },
    },
  },
});
