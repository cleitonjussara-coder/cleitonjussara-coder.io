import globals from 'globals';
import js from '@eslint/js';

/* 04/11/2026: os js/*.js são scripts comuns que dividem o mesmo escopo global (index.html carrega todos).
   Sem declarar o que um arquivo usa do outro, o no-undef dava mais de 600 erros falsos e escondia os reais.
   Nome novo só entra aqui se existir de verdade em outro arquivo; o que faltar aqui é bug, não ruído. */

// Definidos no topo do app.js e usados nos outros arquivos.
const doApp = [
  '$',
  'MESES',
  '_scriptCdn',
  'PAPEL_NOME',
  '_at',
  '_selNotas',
  'brl',
  'esc',
  'fmtData',
  '_carregarMiniaturas',
  '_comprimirImagem',
  'carregarModulo', // 04/12/2026: arquivos que saíram da abertura do app
  '_excel',
  '_ehGestorOuAdmin',
  '_registraCampo',
  '_imagemParaIa',
  '_normalizarOrientacao',
  '_repasseEhRecebido',
  '_selNotasAtualizar',
  '_voltarRodape',
  'abrirCameraNota',
  'cardNotaHTML',
  'excluirRepassesDeOutro',
  'fmtDataBR',
  'garantirNotasNaLista',
  'irParaMesAtualEquipe',
  'irParaMesEquipe',
  'mostrarAviso',
  'mudarMesEquipe',
  'pedirCampos',
  'pedirConfirmacao',
  'pedirPalavra',
  'renderInicio',
  'selNotasBarraHTML',
  'setLoading',
  'switchView',
  'toast',
  // 09/11/2026 (auditoria): usados por busca.js, campo.js, gestor.js e repasses-equipe.js e que faltavam aqui (55 no-undef falsos)
  'CATEGORIAS_TODAS',
  '_acompanhaCampo',
  '_armarNav',
  '_categoriaCV',
  '_chaveCategoriaDetalhe',
  '_dataNoFuturo',
  '_ehCV',
  '_ehContabilidade',
  '_grupoDoRepasse',
  '_gruposDoRepasse',
  '_itensMenu',
  '_mesAnoDaData',
  '_notaDoCartao',
  '_notasComPendencia',
  '_repasseNoGrupo',
  '_veEquipe',
  'abrirAjuda',
  'chipDelta',
  'editarNota',
  'fecharMenu',
  'irParaNotas',
  'mudarAnoEquipe',
  'salvarCorrecaoRepasse',
  'verCartaoDoColaborador',
  'verFoto',
  // 20/11/2026: lote-notas.js (lançar várias notas) usa a leitura e o formulário da nota do app.js
  'CATEGORIAS_SO_FATURAMENTO',
  '_cortadoBarra',
  '_ehImagemExt',
  '_endireitarNota',
  '_extDoArquivo',
  '_lerNota',
  '_renderPdfPagina1',
  '_setFotoRender',
  'abrirFormNota',
  'atualizarPreviewFoto',
  'extrairDadosDaFoto',
  'extrairDadosDoXML',
  'fecharFormNota',
  'abrirCameraNota',
  'salvarNota',
  '_at',
  '_lerQRdaImagem',
  '_girarImagem',
  '_blobToImg',
  '_anguloDoQR',
  // 30/11/2026: revisao.js (revisar na foto) e o resumo clicável de fechamento.js
  '_corrigeNotaDeOutro',
  '_ehNotaDeOutroUsuario',
  '_enviarFilaAntesDaFicha',
  '_janelaApp',
  '_motivosDaNota',
  '_notaPorId',
  '_notasDesenhadas',
  '_podeAvisarCorrecao',
  '_recalcularDuplicatas',
  '_rotuloProprietario',
  'abrirNotificacoes',
  'fecharFotoViewer',
  'pedirCorrecaoNota',
  // 01/12/2026: dominio.js usa o modo demonstração do app.js
  'DEMO_MODE',
];
// Também do app.js, mas são `let`: os outros arquivos podem reatribuir.
const estadoDoApp = [
  'fotoBlob',
  'fotoExt',
  'fotoOriginal',
  'fotoURL',
  'equipePorId',
  'filAno',
  'filMes',
  'notas',
  'notasEquipe',
  '_fotoSeq',
  'repassesEquipe',
  'sb',
  'user',
  'viewAtual',
];

const nomes = (lista, modo) => Object.fromEntries(lista.map((n) => [n, modo]));

export default [
  // Bundles gerados pelo Vite a partir de svelte-*/ na raiz: não são código escrito à mão.
  { ignores: ['js/svelte-*.js'] },
  js.configs.recommended,
  {
    files: ['js/*.js', 'sw.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        ...globals.es2022,
        jsQR: 'readonly',
        Tesseract: 'readonly',
        Quagga: 'readonly',
        XLSX: 'readonly',
        google: 'readonly',
        gapi: 'readonly',
        SEFAZ: 'readonly',
        NFCe: 'readonly',
        NFCE: 'readonly',
        OCR: 'readonly',
        Recorte: 'readonly',
        EditorFoto: 'readonly',
        FotoBranca: 'readonly',
        BrasilAPI: 'readonly',
        GDrive: 'readonly',
        DB: 'readonly',
        Excel: 'readonly',
        Gestor: 'readonly',
        BarcodeDetector: 'readonly',
        pdfjsLib: 'readonly',
        // window.X publicados por api.js, frota.js e scanner.js
        API: 'readonly',
        FusoBR: 'readonly',
        Frota: 'readonly',
        Scanner: 'readonly',
        Fechamento: 'readonly', // window.Fechamento de fechamento.js
        LoteNotas: 'readonly', // window.LoteNotas de lote-notas.js (20/11/2026)
        Revisao: 'readonly', // window.Revisao de revisao.js (30/11/2026)
        ...nomes(doApp, 'readonly'),
        ...nomes(estadoDoApp, 'writable'),
      },
    },
    rules: {
      // Função de topo é chamada por onclick no HTML ou por outro arquivo: só vale olhar variável local.
      'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none' }],
      'no-undef': 'error',
      /* 09/11/2026 (auditoria): sobra de variável e barra escapada sem necessidade são estilo, não defeito. Ficam como
         aviso para o lint fechar com ZERO erro: assim um no-undef de verdade (o _acompanhaCampo perdido no merge do
         build 588) aparece sozinho em vez de se perder entre dezenas de alarmes. */
      'no-useless-assignment': 'warn',
      'no-useless-escape': 'warn',
      // builtinGlobals desligado: a declaração de verdade no app.js não pode acusar a lista acima.
      'no-redeclare': ['error', { builtinGlobals: false }],
      'no-inner-declarations': 'warn',
      // Função sobe (hoisting) e variável de topo é lida depois da carga: só acusa o uso antes da hora no mesmo escopo.
      'no-use-before-define': ['warn', { functions: false, classes: true, variables: false }],
      'no-extra-semi': 'warn',
      'no-unreachable': 'error',
      // catch vazio é escolha do app (best-effort em cache, IndexedDB etc.).
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },
  {
    // O service worker roda sem window: importScripts, clients e cia. vêm do escopo dele.
    files: ['sw.js'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
];
