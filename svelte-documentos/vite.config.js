import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'
import path from 'path'

const dirname = import.meta.dirname

/* Tela à parte (fora do app): o build vai para svelte-documentos/dist, NUNCA para rda-rdm-app. */
export default defineConfig({
  plugins: [
    svelte({
      compilerOptions: { css: 'injected' },
    }),
  ],
  build: {
    outDir: path.resolve(dirname, 'dist'),
    emptyOutDir: true,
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
})
