'use strict';
/* ─────────────────────────────────────────────────────────────
   app.js — Core Petermann PWA
   Servidor: Petermann API (Laravel + MySQL na Locaweb) — ver js/api.js.
   O endereço da API está lá; aqui não há credencial nenhuma.
───────────────────────────────────────────────────────────── */
/* Rede de segurança do fuso de Brasília (16/10/2026). FusoBR mora no api.js; se um aparelho ficar com um api.js de versão
   anterior em cache (sem ele), `FusoBR.partes()` aqui embaixo derrubava o app inteiro já no carregamento — o mesmo tipo de
   descompasso que fez a tela de recorte ser pulada. Esta cópia mínima só entra quando o api.js não trouxe o dele. */
globalThis.FusoBR ||= (() => {
  const TZ = 'America/Sao_Paulo';
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const partes = (d = new Date()) => {
    const o = {};
    f.formatToParts(new Date(d)).forEach((p) => {
      o[p.type] = p.value;
    });
    return { ano: +o.year, mes: +o.month, dia: +o.day, hora: +o.hour % 24, min: +o.minute, seg: +o.second };
  };
  const hojeISO = (d) => {
    const p = partes(d);
    return p.ano + '-' + String(p.mes).padStart(2, '0') + '-' + String(p.dia).padStart(2, '0');
  };
  return {
    TZ,
    partes,
    hojeISO,
    dataHora: (d, o) => new Date(d).toLocaleString('pt-BR', { timeZone: TZ, ...o }),
    data: (d, o) => new Date(d).toLocaleDateString('pt-BR', { timeZone: TZ, ...o }),
    hora: (d, o) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: TZ, ...o }),
  };
})();

const DEMO_MODE = false; // modo demo antigo (sem servidor); "Usar sem conta" continua existindo

/* Login social. Só o Google está ligado: o backend faz o OAuth
   (api/auth/google/redirect) com o cliente do projeto CLEITON-PM. Os
   outros ficam `ativo:false` até existirem no backend. Ordem = ordem na tela. */
const PROVEDORES_SOCIAIS = [
  {
    id: 'google',
    nome: 'Google',
    ativo: true,
    icone:
      '<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  },
  {
    id: 'azure',
    nome: 'Microsoft',
    ativo: false,
    opcoes: { scopes: 'email' },
    icone:
      '<svg viewBox="0 0 23 23"><rect x="1" y="1" width="10" height="10" fill="#F25022"/><rect x="12" y="1" width="10" height="10" fill="#7FBA00"/><rect x="1" y="12" width="10" height="10" fill="#00A4EF"/><rect x="12" y="12" width="10" height="10" fill="#FFB900"/></svg>',
  },
  {
    id: 'facebook',
    nome: 'Facebook',
    ativo: false,
    icone:
      '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#1877F2"/><path fill="#fff" d="M15.5 12.7h-2.3V21h-3.3v-8.3H8.3V9.9h1.6V8.2c0-2.3 1-3.7 3.7-3.7h2v2.8h-1.3c-1 0-1.1.4-1.1 1.1v1.5h2.5l-.2 2.8z"/></svg>',
  },
  {
    id: 'apple',
    nome: 'Apple',
    ativo: false,
    icone:
      '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>',
  },
];

/* ── Estado global ───────────────────────────────────────── */
let sb = null;
let user = null; // { id, email, nome, role, nucleo }
let notas = []; // SÓ as minhas (20/09/2026): Minhas notas, Painel, Saldo, Início, exportações
let notasEquipe = []; // gestor/admin: notas dos outros, para editar/ver pelo detalhe da Equipe
/* Uma nota pelo id, seja minha, da equipe ou desenhada num cartão avulso. */
function _notaPorId(id) {
  if (!id) return null;
  return (
    notas.find((x) => x.id === id) ||
    notasEquipe.find((x) => x.id === id) ||
    (typeof _notasDesenhadas !== 'undefined' ? _notasDesenhadas.get(id) : null) ||
    null
  );
}
let repasses = [];
let driveOk = false;
let viewAtual = 'home';
let filMes = FusoBR.partes().mes;
let filAno = FusoBR.partes().ano; // mês e ano de Brasília
let _drivePullInterval = null;
let filtroPeriodo = 'mensal';
let equipePorId = {};

/* câmera */
let qrStream = null;
let qrFrame = null;

/* arquivo (foto / PDF / XML) selecionado na edição */
let fotoBlob = null;
/* A foto como veio da câmera, antes do enquadramento. O QR costuma ficar
   no rodapé do cupom, fora do recorte que a pessoa faz para ler o valor —
   o botão "Ler QR da foto" precisa procurar na foto inteira. */
let fotoOriginal = null;
let fotoURL = null;
let fotoExt = null; // 'jpg' | 'png' | 'pdf' | 'xml' | …
let fotoRender = null; // imagem renderizada da 1ª página do PDF (preview + QR/OCR)
let fotoRenderURL = null;

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
/* Versão do PRODUTO — é o que o colaborador vê. Sobe quando o app ganha
   algo que muda o uso dele, não a cada publicação. */
const APP_VERSION = 'v4';

/* Número da PUBLICAÇÃO — contador interno, sobe a cada deploy. Vive nas
   query strings `?v=` do index.html e no CACHE do sw.js, e é ele que
   permite verificar o que está no ar de verdade (com "v1" fixo não daria
   para distinguir uma publicação da outra). Aparece só no diagnóstico e
   nas telas técnicas, para suporte. */
const APP_BUILD = 707;
/* Ponto: visível SÓ para gestor/admin (decisão de 19/09/2026). Frota/KM: todos menos o Contador (21/10/2026,
   ver _veFrota). false = os dois somem para todos. */
const MODULOS_EXTRAS = true;
const _driveDiag = { googleTokenNoRetorno: '—', setToken: '—', init: '—', automatico: '—' }; // diagnóstico do Drive (Perfil)

/* Dados fixos da aba CABEÇALHO da planilha padrão da empresa */
const EMPRESA = {
  razao: 'PETERMANN & MORAIS LTDA ME',
  cnpj: '17.117.768/0001-42',
  endereco: 'Rua Natal Vasconcelos Montes, 185 - Sala 01. Centro.',
  cep: '75.503-340',
  cidade: 'Itumbiara, Goiás',
  titulo: 'DESPESAS CORPORATIVAS',
  subtitulo: 'Relatório de Despesas Mensais (RDM) e Relatório de Despesas com Alimentações (RDA)',
};

/* Safra e exercício são a mesma coisa aqui: o ano civil. O "25/26" que aparece
   na planilha modelo é rótulo daquele documento, não uma regra do app. */

/* Trimestres da aba BANCO DE DADOS: T1 = Jan-Mar, T2 = Abr-Jun, T3 = Jul-Set, T4 = Out-Dez */
const TRIMESTRES = [
  { id: 'T1', meses: [1, 2, 3], rotulo: 'Jan–Mar' },
  { id: 'T2', meses: [4, 5, 6], rotulo: 'Abr–Jun' },
  { id: 'T3', meses: [7, 8, 9], rotulo: 'Jul–Set' },
  { id: 'T4', meses: [10, 11, 12], rotulo: 'Out–Dez' },
];

/* ── Helpers ─────────────────────────────────────────────── */
const brl = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
const hoje = () => FusoBR.hojeISO(); // o dia de BRASÍLIA (antes: o dia em UTC, que virava "amanhã" depois das 21h)
const esc = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
/* esc() não escapa aspas: dentro de atributo (data-*="...") use esc + aspas escapadas */
const _at = (s) => esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const $ = (id) => document.getElementById(id);
const fmtData = (d) => {
  try {
    return new Date(d + 'T00:00:00').toLocaleDateString('pt-BR');
  } catch (_) {
    return d;
  }
};
const _digitos = (s) => String(s || '').replace(/\D/g, '');

/* ── Tipo de arquivo anexado (foto / PDF / XML) ───────────── */
const _EXTS_OK = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'gif', 'pdf', 'xml'];
function _extDoArquivo(file) {
  const nome = (file?.name || '').toLowerCase();
  const m = nome.match(/\.([a-z0-9]+)$/);
  if (m && _EXTS_OK.includes(m[1])) return m[1] === 'jpeg' ? 'jpg' : m[1];
  const t = (file?.type || '').toLowerCase();
  if (t === 'application/pdf') return 'pdf';
  if (t === 'text/xml' || t === 'application/xml') return 'xml';
  if (t === 'image/png') return 'png';
  if (t === 'image/webp') return 'webp';
  if (t === 'image/heic' || t === 'image/heif') return 'heic';
  if (t === 'image/gif') return 'gif';
  if (t.startsWith('image/')) return 'jpg';
  return 'jpg';
}
/* 'image' | 'pdf' | 'xml' a partir da extensão */
function _kindDoExt(ext) {
  ext = String(ext || '').toLowerCase();
  if (!ext) return null;
  if (ext === 'pdf') return 'pdf';
  if (ext === 'xml') return 'xml';
  return 'image';
}
const _ehImagemExt = (ext) => _kindDoExt(ext) === 'image';
const _extDeUrl = (url) => {
  const m = String(url).match(/\.([a-z0-9]+)(?:[?#]|$)/i);
  return m ? m[1].toLowerCase() : null;
};

function _setFotoRender(blob) {
  fotoRender = blob || null;
  fotoRenderURL = blob ? URL.createObjectURL(blob) : null;
}

/* ── PDF → imagem (pdf.js sob demanda, como o Tesseract) ──── */
const _PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build';
async function _ensurePdfJs() {
  if (window.pdfjsLib) return;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    _scriptCdn(s, `${_PDFJS_BASE}/pdf.min.js`);
    s.onload = res;
    s.onerror = () => rej(new Error('Falha ao carregar o leitor de PDF'));
    document.head.appendChild(s);
  });
  // worker via blob (CDN é cross-origin); se falhar, o pdf.js usa o fallback na thread principal
  try {
    const wurl = `${_PDFJS_BASE}/pdf.worker.min.js`;
    const t = await (await fetch(wurl, { integrity: SRI_CDN[wurl] })).text();
    pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([t], { type: 'text/javascript' }));
  } catch (_) {}
}

/* Renderiza a 1ª página do PDF como JPEG e extrai o texto embutido (se houver) */
async function _renderPdfPagina1(file) {
  await _ensurePdfJs();
  const doc = await pdfjsLib.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false, // 04/11/2026: CVE-2024-4367, PDF malicioso rodava script na sessão de quem abre (gestor corrigindo nota)
    // fontes padrão (Helvetica etc.) e cmaps vêm do CDN — sem isso o render trava
    standardFontDataUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/standard_fonts/',
    cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
    cMapPacked: true,
  }).promise;
  const page = await doc.getPage(1);
  const vp1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(3, 1600 / vp1.width) });
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width);
  c.height = Math.ceil(vp.height);
  // intent 'print' usa setTimeout em vez de requestAnimationFrame —
  // não trava se o app for para segundo plano durante a leitura
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp, intent: 'print' }).promise;
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));

  let texto = '';
  try {
    const tc = await page.getTextContent();
    const porY = {};
    for (const it of tc.items) {
      const y = Math.round(it.transform[5]);
      (porY[y] = porY[y] || []).push(it.str);
    }
    // PDF tem origem no canto inferior → ordena do topo para a base
    texto = Object.keys(porY)
      .map(Number)
      .sort((a, b) => b - a)
      .map((y) => porY[y].join(' '))
      .join('\n');
  } catch (_) {}
  return { blob, texto };
}

/* ── Link de consulta da nota (SEFAZ) ───────────────────────
   Só a URL lida do QR abre a nota exata — ela carrega o hash assinado com
   o CSC do emitente, que não dá para recalcular a partir da chave (ver o
   cabeçalho do sefaz.js). Sem ela sobra o portal nacional com a chave
   preenchida, que é palpite com captcha: por isso devolvemos {exato}, para
   a UI avisar em vez de prometer o que não entrega. */
/* O QR da BA vem em http:// e o Chrome abre com "Não seguro" (e implica com
   os redirecionamentos do site). O mesmo endereço em https mostra o DANFE
   igual (conferido em 16/09/2026). Só troca em host que sabidamente aceita —
   SEFAZ sem https daria erro de certificado no lugar da nota. */
const _QR_HOSTS_HTTPS = ['nfe.sefaz.ba.gov.br'];
function _qrUrlSegura(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' && _QR_HOSTS_HTTPS.includes(u.hostname)) {
      u.protocol = 'https:';
      return u.toString();
    }
  } catch (_) {}
  return url;
}

async function resolverLinkConsulta(chaveRaw, qrUrlDaNota) {
  const chave = _digitos(chaveRaw);
  if (chave.length !== 44) return null;

  if (/^https?:\/\//i.test(qrUrlDaNota || '')) return { url: _qrUrlSegura(qrUrlDaNota), exato: true };

  // notas escaneadas antes da v59 têm a URL só em meta, neste aparelho
  let raw = null;
  try {
    raw = await DB.getMeta('qr_' + chave);
  } catch (_) {}
  if (raw) return { url: _qrUrlSegura(raw), exato: true };

  // sem QR: página de NFC-e da UF (chave colada pelo usuário) ou portal nacional
  const d = window.SEFAZ?.destinoConsulta ? SEFAZ.destinoConsulta(chave) : null;
  if (d?.url)
    return { url: d.url, exato: false, colarChave: d.colarChave, preenchida: d.preenchida, login: d.login, uf: d.uf };
  const fallback = window.SEFAZ?.linkConsulta ? SEFAZ.linkConsulta(chave) : null;
  return fallback ? { url: fallback, exato: false } : null;
}

function abrirConsultaChave(chaveRaw, qrUrlDaNota) {
  // NFS-e: não tem chave de 44, mas o QR dela é um link direto para a nota
  if (_digitos(chaveRaw).length !== 44 && /^https?:\/\//i.test(qrUrlDaNota || '')) {
    window.open(qrUrlDaNota, '_blank');
    return;
  }
  if (_digitos(chaveRaw).length !== 44) {
    toast('Esta nota não tem chave nem QR para consulta', 'err');
    return;
  }
  // Sem QR e com página da UF que pede a chave num campo: copia a chave já,
  // ainda dentro do toque (o navegador só libera a área de transferência aqui).
  const semQr = !/^https?:\/\//i.test(qrUrlDaNota || '');
  const destUf = semQr && window.SEFAZ?.destinoConsulta ? SEFAZ.destinoConsulta(chaveRaw) : null;
  let copiou = Promise.resolve(false);
  if (destUf?.colarChave && navigator.clipboard?.writeText) {
    copiou = navigator.clipboard.writeText(_digitos(chaveRaw)).then(
      () => true,
      () => false
    );
  }
  const w = window.open('', '_blank'); // abre já, evita bloqueio de popup
  resolverLinkConsulta(chaveRaw, qrUrlDaNota).then(async (r) => {
    if (!r) {
      if (w) w.close();
      toast('Não foi possível montar o link de consulta', 'err');
      return;
    }
    if (w) w.location.href = r.url;
    else window.open(r.url, '_blank');
    if (r.exato) return;
    if (r.colarChave) {
      const ok = await copiou;
      if (r.login) {
        // o login apaga a chave (testado em 27/11/2026): o 🔗 de novo copia outra vez
        toast(
          `SEFAZ-${r.uf}: o login gov.br apaga a chave. Depois de entrar, ${ok ? 'toque no 🔗 de novo e cole a chave.' : 'digite os 44 dígitos.'}`,
          'ok',
          10000
        );
        return;
      }
      toast(
        r.preenchida
          ? `Abrindo a consulta da SEFAZ-${r.uf} com a chave preenchida — é só pesquisar`
          : ok
            ? `Chave copiada — cole no campo "Chave de acesso" da SEFAZ-${r.uf} e resolva o captcha`
            : `Abrindo a consulta da SEFAZ-${r.uf} — digite a chave e resolva o captcha`
      );
    } else {
      toast('Nota não foi lida por QR — abrindo o portal nacional com a chave (pede captcha)');
    }
  });
}

/* ── Aba/categoria automática pelo fornecedor ────────────────────────────
   Pedido em 16/09/2026 ("automatizar as informações"). Ordem de confiança:
   1. histórico — esse CNPJ já foi lançado: repete a aba/categoria mais usada;
   2. CNAE principal do CNPJ (BrasilAPI, guardado no cache de CNPJ);
   3. palavras no nome (posto, hotel, restaurante, peças…).
   Só SUGERE: a pessoa vê a aba escolhida e troca com um toque. */
/* 09/11/2026 (pedido do Cleiton, "no RDM reconhecimento de categoria automática"): as regras passam a conhecer
   Pedágio, Manutenção de Veículos e Exames (antes caíam em Outros) e, no Faturamento, Locação de Veículos e
   Contabilidade. Dentro do RDM a categoria reconhecida entra sozinha enquanto a pessoa não escolheu uma à mão
   (_sugerirAbaNoFormulario); trocar RDA↔RDM continua sendo só sugestão (reunião de 21/09/2026). */
const _CNAE_ABA = [
  [/^4731/, { tipo: 'RDM', subtipo: 'Abastecimento', rotulo: 'posto de combustível' }],
  [/^(5510|5590)/, { tipo: 'RDM', subtipo: 'Hospedagem', rotulo: 'hotel/pousada' }],
  [/^5221/, { tipo: 'RDM', subtipo: 'Pedágio', rotulo: 'concessionária de rodovia' }],
  [/^(4520|4530|4541|4543|2212)/, { tipo: 'RDM', subtipo: 'Manutenção de Veículos', rotulo: 'oficina/autopeças' }],
  [/^(8610|8630|8640)/, { tipo: 'RDM', subtipo: 'Exames', rotulo: 'clínica/laboratório' }],
  [/^7711/, { tipo: 'RDM', subtipo: 'Locação de Veículos', rotulo: 'locadora de veículos' }],
  [/^6920/, { tipo: 'RDM', subtipo: 'Contabilidade', rotulo: 'contabilidade' }],
  [/^(5611|5612|5620|4721|4722|4723|4729|1091|1092|4711|4712)/, { tipo: 'RDA', subtipo: null, rotulo: 'alimentação' }],
  [
    /^(4744|2219|4763|4789|4751|4752|4753|4754|4755|4759|4771|4772|4773|4774|4781|4782|4783|4784|4785|3314|9529)/,
    { tipo: 'RDM', subtipo: 'Outros', rotulo: 'loja/serviços' },
  ],
];
const _NOME_ABA = [
  [
    /(ped[áa]gio|\brodovias?\b|autoban|ecovias|ecorodovias|arteris|\bccr\b|rota dos gr[ãa]os|entrevias|viapar|econorte|rodonorte|ecosul|concebra|\bepr\b|via brasil)/i,
    { tipo: 'RDM', subtipo: 'Pedágio', rotulo: 'pedágio' },
  ],
  [/\b(auto\s*posto|posto|combust[íi]ve)/i, { tipo: 'RDM', subtipo: 'Abastecimento', rotulo: 'posto' }],
  [/\b(hotel|pousada|hospedagem|motel|hostel)/i, { tipo: 'RDM', subtipo: 'Hospedagem', rotulo: 'hospedagem' }],
  [
    /\b(cl[íi]nica|laborat[óo]rio|medicina\s+(do\s+trabalho|ocupacional)|sa[úu]de\s+ocupacional|exames|hospital)/i,
    { tipo: 'RDM', subtipo: 'Exames', rotulo: 'clínica/laboratório' },
  ],
  [
    /\b(locadora|loca[çc][ãa]o\s+de\s+ve[íi]culos|rent\s*a\s*car|localiza|movida|unidas\s+(rent|loca))/i,
    { tipo: 'RDM', subtipo: 'Locação de Veículos', rotulo: 'locadora' },
  ],
  [
    /\b(contabilidade|cont[áa]bil|contadores|escrit[óo]rio\s+cont)/i,
    { tipo: 'RDM', subtipo: 'Contabilidade', rotulo: 'contabilidade' },
  ],
  [
    /\b(auto\s*pe[çc]as|pe[çc]as|oficina|borracharia|pneus?|auto\s*center|centro\s+automotivo|mec[âa]nica|funilaria|ret[íi]fica|auto\s*el[ée]trica|lava\s*(jato|car|r[áa]pido)|troca\s+de\s+[óo]leo|lubrificantes|recapagem)/i,
    { tipo: 'RDM', subtipo: 'Manutenção de Veículos', rotulo: 'oficina/autopeças' },
  ],
  [
    /\b(restaurante|lanchonete|churrascaria|panificadora|padaria|pizzaria|bar\b|espetinho|marmita|sorveteria|supermercado|mercado|alimentos|refei[çc])/i,
    { tipo: 'RDA', subtipo: null, rotulo: 'alimentação' },
  ],
  [/\b(ferragens|el[ée]trica|materiais\s+de\s+constru)/i, { tipo: 'RDM', subtipo: 'Outros', rotulo: 'loja/serviços' }],
];
/* Locação e Contabilidade só existem no Faturamento: fora dele a sugestão vira Outros, para não oferecer uma categoria
   que a pessoa não pode usar. */
function _ajustarSugestaoAoRegime(s, faturamento) {
  if (!s || faturamento || !(s.tipo === 'RDM' && _ehSoFaturamento(s.subtipo))) return s;
  return { ...s, subtipo: 'Outros' };
}
function _sugestaoPorHistorico(cnpj) {
  const c = _digitos(cnpj);
  if (c.length !== 14 || /^0+$/.test(c)) return null;
  const cont = new Map();
  for (const n of notas) {
    if (n.deleted || _digitos(n.cnpj || '') !== c || !n.tipo) continue;
    const k = n.tipo + '|' + (n.tipo === 'RDM' ? n.subtipo || 'Outros' : '');
    cont.set(k, (cont.get(k) || 0) + 1);
  }
  if (!cont.size) return null;
  const [k, q] = [...cont.entries()].sort((a, b) => b[1] - a[1])[0];
  const [tipo, subtipo] = k.split('|');
  return { tipo, subtipo: subtipo || null, rotulo: `histórico (${q} nota${q > 1 ? 's' : ''})`, fonte: 'historico' };
}
function _sugestaoPorCnae(cnae) {
  const c = _digitos(cnae);
  if (!c) return null;
  for (const [re, s] of _CNAE_ABA) if (re.test(c)) return { ...s, fonte: 'cnae' };
  return null;
}
function _sugestaoPorNome(nome) {
  const t = String(nome || '');
  if (!t) return null;
  for (const [re, s] of _NOME_ABA) if (re.test(t)) return { ...s, fonte: 'nome' };
  return null;
}
/* Assíncrona só quando precisa do CNAE (BrasilAPI); histórico e nome são
   instantâneos. Devolve {tipo, subtipo, rotulo, fonte} ou null. */
async function sugerirAba({ cnpj, razao_social, chave, placa, faturamento = false } = {}) {
  const c = _digitos(cnpj) || (_digitos(chave).length === 44 ? _digitos(chave).slice(6, 20) : '');
  /* histórico que diz "Outros" é fraco: até 05/11/2026 pedágio, oficina e exames não tinham categoria própria e
     entravam em Outros — aí o nome/CNAE do fornecedor decide, e o histórico só vale se nada mais reconhecer. */
  const hist = _sugestaoPorHistorico(c);
  const histFraco = hist && hist.tipo === 'RDM' && hist.subtipo === 'Outros';
  let s = (!histFraco && hist) || _sugestaoPorNome(razao_social);
  if (s) return _ajustarSugestaoAoRegime(s, faturamento);
  if (c.length === 14 && navigator.onLine) {
    try {
      const info = await Promise.race([
        BrasilAPI.consultar(c, sb),
        new Promise((r) => setTimeout(() => r(null), 5000)),
      ]);
      s = _sugestaoPorCnae(info?.cnae) || _sugestaoPorNome(info?.razao_social) || _sugestaoPorNome(info?.nome_fantasia);
      if (s && info?.cnae_descricao && s.fonte === 'cnae') s.rotulo = info.cnae_descricao.toLowerCase().slice(0, 40);
    } catch (_) {}
  }
  /* recibo com placa lida e nada mais reconhecido: é recibo de pedágio (a placa só sai impressa no da praça) */
  if (!s && (!hist || histFraco) && _placaLimpa(placa))
    s = { tipo: 'RDM', subtipo: 'Pedágio', rotulo: 'recibo com placa', fonte: 'placa' };
  return _ajustarSugestaoAoRegime(s || hist || null, faturamento);
}
function _aplicarSugestaoNoForm(s) {
  if (!s) return;
  $('nf-tipo').value = s.tipo;
  if (s.tipo === 'RDM' && s.subtipo) $('nf-subtipo').value = s.subtipo;
  toggleSubtipo();
}
/* Depois que o OCR/QR revelou o fornecedor com o formulário já aberto.
   09/11/2026: dentro do RDM a categoria reconhecida entra SOZINHA enquanto a pessoa não escolheu uma à mão
   (_categoriaManual) — a faixa mostra o que mudou e oferece "Desfazer". Aba diferente (RDA↔RDM) ou categoria já
   escolhida à mão (nota em edição, cartão do C.V., select mexido): só a faixa com "Aplicar", como antes. */
let _sugestaoPendente = null;
let _categoriaManual = false; // a pessoa escolheu a categoria (select, cartão do C.V. ou nota já salva)
let _categoriaAntesDaAuto = null; // para o "Desfazer" da troca automática
function _subtipoDisponivel(sub) {
  return [...($('nf-subtipo')?.options || [])].some((o) => (o.value || o.text) === sub);
}
function _marcarCategoriaManual() {
  _categoriaManual = true;
  _categoriaAntesDaAuto = null;
  const box = $('nota-aba-sugestao');
  if (box && !_sugestaoPendente) box.style.display = 'none';
}
function _mostrarFaixaSugestao(texto, botao) {
  const box = $('nota-aba-sugestao');
  if (!box) return;
  box.style.display = 'flex';
  $('nota-aba-sugestao-txt').textContent = texto;
  const b = $('nota-aba-sugestao-btn');
  if (b) b.textContent = botao;
}
async function _sugerirAbaNoFormulario() {
  const s = await sugerirAba({
    cnpj: $('nf-cnpj').value,
    razao_social: $('nf-razao').value,
    chave: $('nf-chave').value,
    placa: $('nf-placa').value,
    faturamento: _pagamentoForcado === 'empresa',
  });
  const box = $('nota-aba-sugestao');
  if (!box || ($('nota-form-overlay')?.style.display === 'none' && !_formEsperandoLeitura)) return; // formulário fechado no meio
  const atualTipo = $('nf-tipo').value,
    atualSub = $('nf-subtipo').value;
  const igual = s && s.tipo === atualTipo && (s.tipo !== 'RDM' || !s.subtipo || s.subtipo === atualSub);
  if (!s || igual) {
    if (!_categoriaAntesDaAuto) box.style.display = 'none';
    _sugestaoPendente = null;
    return;
  }
  if (s.tipo === 'RDM' && atualTipo === 'RDM' && s.subtipo && !_categoriaManual && _subtipoDisponivel(s.subtipo)) {
    _categoriaAntesDaAuto = atualSub;
    _sugestaoPendente = null;
    $('nf-subtipo').value = s.subtipo;
    toggleSubtipo(); // regime C.V.: a Categoria na tela acompanha; placa/link só no Pedágio
    _mostrarFaixaSugestao(
      `✨ Categoria reconhecida: ${s.subtipo} (${s.fonte === 'nome' ? 'pelo nome do fornecedor' : s.rotulo})`,
      'Desfazer'
    );
    return;
  }
  _sugestaoPendente = s;
  _categoriaAntesDaAuto = null;
  _mostrarFaixaSugestao(
    `Sugestão: ${s.tipo}${s.tipo === 'RDM' && s.subtipo ? ' · ' + s.subtipo : ''} (${s.rotulo})`,
    'Aplicar'
  );
}
function aplicarSugestaoAba() {
  if (_sugestaoPendente) _aplicarSugestaoNoForm(_sugestaoPendente);
  else if (_categoriaAntesDaAuto) {
    // "Desfazer": volta a categoria de antes e não troca mais sozinho nesta nota
    $('nf-subtipo').value = _categoriaAntesDaAuto;
    toggleSubtipo();
  }
  _marcarCategoriaManual();
  const box = $('nota-aba-sugestao');
  if (box) box.style.display = 'none';
  _sugestaoPendente = null;
}

/* ── Valor oficial pela URL do QR (servidor abre o portal do SEFAZ) ──────
   O QR não traz o valor; a página do SEFAZ que ele aponta traz. A API lê a
   página (BA e GO verificados em 16/09/2026) e devolve valor/data/emitente.
   Roda em segundo plano assim que o QR é lido; quando responde, preenche o
   formulário se a chave ainda for a mesma e a pessoa não tiver digitado o
   valor à mão. Falhou? Fica o OCR, como sempre. */
const _sefazQrCache = new Map(); // chave → resultado (ou null)
let _valorEditadoManual = false;
async function _sefazPorQr(qrUrl, chave) {
  const c = _digitos(chave);
  if (!/^https?:\/\//i.test(qrUrl || '') || !sb || !navigator.onLine) return null;
  const k = c || qrUrl;
  if (_sefazQrCache.has(k)) return _sefazQrCache.get(k);
  const p = sb.notas.consultarQr(qrUrl, c || null).catch(() => null);
  _sefazQrCache.set(k, p);
  const r = await p;
  _sefazQrCache.set(k, r);
  if (r) _aplicarSefazNoForm(r, c);
  return r;
}
function _aplicarSefazNoForm(r, chave) {
  const ov = $('nota-form-overlay');
  if (!ov || !r) return;
  if (chave && _digitos($('nf-chave').value) !== chave) return; // já é outra nota
  const mudou = [];
  if (typeof r.valor === 'number' && r.valor > 0 && !_valorEditadoManual) {
    const atual = parseFloat($('nf-valor').value);
    if (!(Math.abs(atual - r.valor) < 0.005)) {
      $('nf-valor').value = r.valor.toFixed(2);
      mudou.push('valor');
    }
  }
  if (r.data && /^\d{4}-\d{2}-\d{2}$/.test(r.data) && $('nf-data').value !== r.data) {
    $('nf-data').value = r.data;
    mudou.push('data');
    const d = new Date(r.data + 'T00:00:00');
    $('nf-mes').value = d.getMonth() + 1;
    $('nf-ano').value = d.getFullYear();
  }
  if (r.razao_social && !$('nf-razao').value) {
    $('nf-razao').value = r.razao_social;
    mudou.push('empresa');
  }
  if (r.cnpj && !_digitos($('nf-cnpj').value)) {
    $('nf-cnpj').value = BrasilAPI.formatar(r.cnpj);
    mudou.push('CNPJ');
  }
  const b = $('captura-badge');
  if (b) b.textContent = '🌐 Valor conferido no SEFAZ';
  if (mudou.length && ov.style.display !== 'none') toast(`SEFAZ confirmou: ${mudou.join(', ')} ✔`);
}

/* ── Documento fiscal: NFC-e / NF-e / DANFE / NFS-e / outro ─────────────
   Pedido em 16/09/2026. A chave de 44 dígitos já diz o modelo (posições
   21–22): 65 = NFC-e, 55 = NF-e. Um 55 fotografado em papel é DANFE; vindo
   de XML/PDF é NF-e. NFS-e (serviço, municipal) não tem chave de 44 — o
   que a identifica é o QR/URL com "nfse". Sem nada disso, a pessoa escolhe. */
const DOC_LABEL = { nfce: '🧾 NFC-e', nfe: '📄 NF-e', danfe: '🖨️ DANFE', nfse: '🧰 NFS-e', outro: '🗒️ Outro' };
let _docEscolhidoManual = false; // a pessoa mexeu no select → não sobrescrever

function _docPelaChave(chave, ext) {
  const c = _digitos(chave);
  if (c.length !== 44) return null;
  const modelo = c.slice(20, 22);
  if (modelo === '65') return 'nfce';
  if (modelo === '55') return /^(xml|pdf)$/i.test(ext || '') ? 'nfe' : 'danfe';
  return null;
}
function _ehUrlNfse(txt) {
  return /^https?:\/\/\S+/i.test(txt || '') && /nfse/i.test(txt);
}
function docDaNota(n) {
  if (!n) return null;
  if (n.documento && DOC_LABEL[n.documento]) return n.documento;
  const ext = n.foto_path ? String(n.foto_path).split('.').pop() : n.foto_local || '';
  return (
    _docPelaChave(n.chave_nfce, ext) ||
    (_ehUrlNfse(n.qr_url) ? 'nfse' : null) ||
    (_semChaveNemQr(n.chave_nfce, n.qr_url) ? 'outro' : null)
  );
}
/* 27/10/2026 (pedido do Cleiton): sem chave e sem QR Code não há como ser NFC-e/NF-e/NFS-e
   — é recibo ou comprovante, então vira 'outro' em vez de ficar em "documento?". */
function _semChaveNemQr(chave, qrUrl) {
  return !_digitos(chave) && !String(qrUrl || '').trim();
}
function _numeroSerieHTML(n) {
  const ns = n?.numero ? { numero: n.numero, serie: n.serie } : _numeroSerieDaChave(n?.chave_nfce);
  if (!ns?.numero) return '';
  return `<div class="nota-cnpj">nº ${esc(String(ns.numero))}${ns.serie != null && ns.serie !== '' ? ` · série ${esc(String(ns.serie))}` : ''}</div>`;
}
function docBadgeHTML(n) {
  const d = docDaNota(n);
  return d
    ? `<span class="doc-tag ${d}">${DOC_LABEL[d]}</span>`
    : `<span class="doc-tag vazio" title="Documento não informado — edite a nota para escolher">documento?</span>`;
}
/* Número e série vêm da própria chave (série = 23–25, número = 26–34).
   Só preenche campo vazio: o que a pessoa digitou fica. */
function _numeroSerieDaChave(chave) {
  const c = _digitos(chave);
  if (c.length !== 44) return null;
  return { numero: c.slice(25, 34).replace(/^0+/, '') || '0', serie: c.slice(22, 25).replace(/^0+/, '') || '0' };
}
function _preencherNumeroSerie(numero, serie, sobrescrever = false) {
  const n = $('nf-numero'),
    s = $('nf-serie');
  if (n && numero && (sobrescrever || !n.value)) n.value = String(numero);
  if (s && serie != null && serie !== '' && (sobrescrever || !s.value)) s.value = String(serie);
  _ajustarBlocoDocumento();
}
/* 08/10/2026 (pedido do Cleiton): Documento, Número e Série somem da tela
   quando o app já sabe os três pela chave/QR — não há o que a pessoa
   conferir ali, e a tela fica mais curta. Os valores continuam nos campos
   escondidos e são gravados (aviso de nota repetida, cartão, relatórios).
   Sem chave (recibo, NFS-e municipal, DANFE sem chave lida) o bloco
   aparece, porque aí só a pessoa sabe o tipo e o número. */
function _ajustarBlocoDocumento() {
  const bloco = $('nf-doc-bloco');
  if (!bloco) return;
  const ext = fotoExt || (fotoBlob ? _extDoArquivo(fotoBlob) : '');
  const identificado = !!(_docPelaChave($('nf-chave')?.value, ext) || _ehUrlNfse($('nf-qr-url')?.value));
  const temNumero = !!String($('nf-numero')?.value || '').trim();
  bloco.style.display = identificado && temNumero ? 'none' : '';
}
function _atualizarNumeroSerieAuto() {
  const ns = _numeroSerieDaChave($('nf-chave').value);
  if (ns) _preencherNumeroSerie(ns.numero, ns.serie, true); // a chave é autoritativa
}

/* Preenche o select pelo que já se sabe (chave/anexo/QR), sem passar por
   cima de escolha manual. */
/* Recibo não tem número nem série: os rótulos dizem isso, em vez de a pessoa
   ficar procurando o que preencher (24/09/2026). */
/* 09/11/2026: placa e link da NFS-e só no recibo da categoria Pedágio (antes apareciam em todo Documento = Outro). */
function _ehPedagioNoForm() {
  return $('nf-tipo')?.value === 'RDM' && $('nf-subtipo')?.value === CATEGORIA_PEDAGIO.subtipo;
}
function _ajustarRotulosDoDocumento() {
  const ehRecibo = String($('nf-documento')?.value || '') === 'outro';
  const pedagio = ehRecibo && _ehPedagioNoForm();
  const num = $('nf-numero-lbl'),
    ser = $('nf-serie-lbl'),
    campoNum = $('nf-numero');
  const opc = (txt) => `Número do recibo <span style="font-weight:400;color:var(--text2)">— ${txt}</span>`;
  if (num)
    num.innerHTML = !ehRecibo
      ? 'Número da nota'
      : pedagio
        ? opc('opcional; o SEQ No, DFE ou COMPR do recibo, se houver')
        : opc('opcional, se o recibo tiver');
  if (ser) ser.textContent = 'Série';
  if (campoNum)
    campoNum.placeholder = !ehRecibo
      ? 'Automático pela chave'
      : pedagio
        ? 'SEQ, DFE ou COMPR do recibo (deixe em branco se não houver)'
        : 'Opcional — deixe em branco se não houver';
  const campoPlaca = $('nf-placa-campo'); // placa só no recibo de pedágio; o valor é gravado só nesse caso
  if (campoPlaca) campoPlaca.style.display = pedagio ? '' : 'none';
  const campoPortal = $('nf-portal-campo'); // mesma regra da placa
  if (campoPortal) campoPortal.style.display = pedagio ? '' : 'none';
}
/* Placa do veículo: só letras e números, maiúscula; vazia vira null. */
/* Hora do recibo: "09:44:18" ou "09:44"; o resto vira null (mesma regra de LeitorNota::hora). */
function _horaLimpa(v) {
  const m = String(v || '')
    .trim()
    .match(/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
  return m ? m[0] : null;
}
function _placaLimpa(v) {
  return (
    String(v || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || null
  );
}
/* Link da NFS-e do pedágio: a mesma regra de Nota::portalNormalizado. Só site .br que não seja do governo; o resto vira null. */
function _portalLimpo(v) {
  const m = String(v || '')
    .trim()
    .match(/^(?:https?:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.br)(\/[a-z0-9._~\/-]*)?$/i);
  if (!m) return null;
  const host = m[1].toLowerCase();
  const url = 'https://' + host + (m[2] || '').replace(/\/+$/, '');
  return host === 'gov.br' || host.endsWith('.gov.br') || url.length > 120 ? null : url;
}
/* Último link já lido dessa concessionária (mesmo CNPJ), para quando a foto do recibo não deixou ler. */
function _portalDoCnpj(cnpj, semId = null) {
  const c = _digitos(cnpj);
  if (c.length !== 14 || /^0+$/.test(c)) return null;
  const achada = notas.find(
    (x) => x.id !== semId && !x.deleted && _digitos(x.cnpj) === c && _portalLimpo(x.portal_nfse)
  );
  return achada ? _portalLimpo(achada.portal_nfse) : null;
}
function _portalDaNota(n) {
  return _portalLimpo(n?.portal_nfse) || _portalDoCnpj(n?.cnpj, n?.id);
}

function _atualizarDocumentoAuto() {
  _ajustarBlocoDocumento();
  const sel = $('nf-documento');
  if (!sel || _docEscolhidoManual) return;
  const salva = _notaPorId($('nf-id').value);
  const ext =
    fotoExt ||
    (fotoBlob ? _extDoArquivo(fotoBlob) : '') ||
    (salva?.foto_path ? String(salva.foto_path).split('.').pop() : '');
  const auto = _docPelaChave($('nf-chave').value, ext) || (_ehUrlNfse($('nf-qr-url').value) ? 'nfse' : null);
  if (auto) {
    sel.value = auto;
    _ajustarRotulosDoDocumento();
  } // a chave/QR lida depois tira o campo da placa de cena
  else if (_semChaveNemQr($('nf-chave').value, $('nf-qr-url').value)) {
    sel.value = 'outro';
    _ajustarRotulosDoDocumento();
  }
  const dica = $('nf-documento-dica');
  if (dica) {
    const c = _digitos($('nf-chave').value);
    dica.style.display = auto ? 'block' : 'none';
    dica.textContent =
      auto === 'nfse'
        ? 'Identificado pelo QR da NFS-e'
        : auto
          ? `Identificado pela chave (modelo ${c.slice(20, 22)})${auto === 'danfe' ? ' — anexo em foto: DANFE; se for o XML/PDF, escolha NF-e' : ''}`
          : '';
  }
}

/* Cartões de nota de OUTRAS pessoas (Equipe → colaborador) não estão em
   `notas` (só as minhas). cardNotaHTML registra cada nota que desenha aqui,
   senão o 🔗 dessas notas dizia "não tem chave" — parecia problema do SEFAZ
   de outro estado, mas era só a busca na lista errada. */
const _notasDesenhadas = new Map();
/* 27/10/2026: recibo de pedágio não traz chave nem QR; a NFS-e sai no portal da
   EcoRodovias (login CPF/CNPJ + reCAPTCHA, não dá para abrir direto). O botão copia
   data, valor e a observação (placa/SEQ) e abre o portal. */
const PORTAL_NFSE_PEDAGIO = 'https://cupomfiscal.ecorodovias.com.br/EmitirCupom.aspx?pagamento=manual';
const PRAZO_NFSE_PEDAGIO_DIAS = 7; // o portal só emite até 7 dias depois da passagem
const _SEQ_UUID = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
/* Prazo para emitir a NFS-e do pedágio: só a DATA da passagem é conhecida (não a hora), então o limite é aproximado.
   Devolve { falta (dias; negativo = vencido), limite ('dd/mm') } ou null se não é recibo de pedágio / sem data. */
function _prazoNfsePedagio(n) {
  if (!n || !n.data || !_ehReciboPedagio(n)) return null;
  const [a, m, d] = String(n.data).slice(0, 10).split('-').map(Number);
  const [ha, hm, hd] = String(hoje()).split('-').map(Number);
  if (![a, m, d, ha, hm, hd].every(Number.isFinite)) return null;
  const dias = Math.round((Date.UTC(ha, hm - 1, hd) - Date.UTC(a, m - 1, d)) / 86400000);
  const lim = new Date(Date.UTC(a, m - 1, d + PRAZO_NFSE_PEDAGIO_DIAS));
  return {
    falta: PRAZO_NFSE_PEDAGIO_DIAS - dias,
    limite: `${String(lim.getUTCDate()).padStart(2, '0')}/${String(lim.getUTCMonth() + 1).padStart(2, '0')}`,
  };
}
function _prazoNfsePedagioHTML(n) {
  const p = _prazoNfsePedagio(n);
  if (!p || p.falta < -30) return ''; // recibo antigo: não fica reclamando para sempre
  const estilo = 'style="color:#b45309;background:#fff7e6;border-radius:8px;padding:5px 8px;margin:6px 0 2px"';
  if (p.falta < 0)
    return `<div class="nota-obs" ${estilo}>⚠️ Prazo da NFS-e do pedágio venceu em ${p.limite} (7 dias após a passagem) — o portal pode recusar.</div>`;
  const quando = p.falta === 0 ? 'hoje é o último dia' : p.falta === 1 ? 'falta 1 dia' : `faltam ${p.falta} dias`;
  return `<div class="nota-obs" ${p.falta <= 2 ? estilo : ''}>⏳ Emitir a NFS-e do pedágio até ~${p.limite} (${quando}).</div>`;
}
function _ehReciboPedagio(n) {
  return (
    docDaNota(n) === 'outro' &&
    (!!n.placa ||
      !!n.portal_nfse ||
      n.subtipo === 'Pedágio' ||
      /ped[áa]gio|ecorodovias|ecovias|eco\s?minas|concession|rodovia|nfsevia/i.test(
        `${n.razao_social || ''} ${n.observacao || ''}`
      ))
  );
}
function emitirNfsePedagio(id) {
  const n = _notaPorId(id);
  if (!n) return;
  const seq = String(n.numero || '').trim();
  const texto = [
    n.placa ? `Placa ${n.placa}` : '',
    seq ? `${_SEQ_UUID.test(seq) ? 'SEQ' : 'DFE'} ${seq}` : '',
    `Data ${fmtDataBR(n.data)}`,
    Number(n.valor) > 0 ? `Valor ${brl(n.valor)}` : '',
    n.observacao || '',
  ]
    .filter(Boolean)
    .join(' · ');
  navigator.clipboard?.writeText(texto).catch(() => {});
  /* 05/11/2026: cada concessionária tem o seu link, impresso no recibo. A EcoRodovias segue na página que o favorito conhece. */
  const portal = _portalDaNota(n);
  const eco = portal
    ? /(^|[./])ecorodovias\.com\.br/.test(portal)
    : /ecorodovias|ecovias|eco\s?minas|nfsevia/i.test(`${n.razao_social || ''} ${n.observacao || ''}`);
  if (!portal && !eco) {
    toast('Dados copiados. Falta o link impresso no recibo: edite a nota e preencha Link da NFS-e', 'err', 6000);
    return;
  }
  /* o favorito "Preencher DFE" (preencher-dfe.html) lê o SEQ e a data do endereço; se o login apagar o #, lê da área de transferência */
  const dia = String(n.data || '').slice(0, 10);
  const alvo = !eco
    ? portal
    : _SEQ_UUID.test(seq)
      ? `${PORTAL_NFSE_PEDAGIO}#dfe=${encodeURIComponent(seq)}${/^\d{4}-\d{2}-\d{2}$/.test(dia) ? `&data=${dia}` : ''}`
      : PORTAL_NFSE_PEDAGIO;
  window.open(alvo, '_blank', 'noopener'); // o link pode ter sido digitado por outra pessoa: o site aberto não mexe na aba do app
  const p = _prazoNfsePedagio(n);
  toast(
    p && p.falta < 0
      ? 'Dados copiados, mas o prazo de 7 dias venceu — o portal pode recusar ⚠️'
      : eco
        ? 'Dados copiados 🧾 — entre no portal e use o favorito Preencher DFE'
        : 'Dados copiados 🧾 — cole no site da concessionária'
  );
}
function consultarNota(id) {
  const n = _notaPorId(id);
  abrirConsultaChave(n?.chave_nfce || '', n?.qr_url || null);
}

/* guarda a URL real lida de um QR, indexada pela chave.
   Só salva se for mesmo uma URL (QR) — código de barras traz a chave pura,
   que não serve como link e deixaria a montagem por modelo (NF-e/NFC-e) acontecer. */
function _salvarUrlQR(chave, url) {
  const c = _digitos(chave);
  if (c.length === 44 && /^https?:\/\//i.test(url)) DB.setMeta('qr_' + c, url).catch(() => {});
}

let _toastTimer;
function toast(msg, tipo = 'ok', ms = 3000) {
  const el = $('toast');
  el.textContent = msg;
  el.className = `toast toast-${tipo} show`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ── Janelas do próprio app (no lugar de prompt/confirm/alert) ───────────
   prompt(), confirm() e alert() são do NAVEGADOR, e em navegador embutido
   (link aberto dentro do WhatsApp/LinkedIn, MIUI…) aparecem SEM o texto e SEM
   o campo — só Cancelar/OK. Foi assim que "Digitar a chave de 44 dígitos"
   ficou impossível de usar (vídeo de 01/10/2026), e o mesmo vale para
   confirmar uma exclusão às cegas. Estas janelas são HTML do app e se
   comportam igual em qualquer navegador. NUNCA escreva prompt/confirm/alert
   (nem window.prompt…) em código novo.

   • pedirCampos({ titulo, dica, confirmar, perigo, campos })  → Promise<{id:texto}|null>
   • pedirTexto({ titulo, dica, rotulo, … })                   → Promise<texto|null>
   • pedirPalavra({ titulo, mensagem, palavra })               → Promise<boolean>   (digitar EXCLUIR)
   • pedirConfirmacao('Título' + quebra de linha + 'detalhes') → Promise<boolean>
       (ou { titulo, mensagem, confirmar, cancelar, perigo })
   • mostrarAviso('Título' + quebra de linha + 'detalhes')     → Promise<void>   ({ mono:true } p/ diagnóstico)

   Quando a mensagem é uma string só, a PRIMEIRA LINHA vira o título. O erro de
   validação dos campos aparece DENTRO da janela, que continua aberta (a pessoa
   não redigita os 44 dígitos). A janela segue o teclado (visualViewport) e leva
   a classe modal-overlay para o verificador de versão não recarregar a página
   com ela aberta. Chame direto do toque: o foco só abre o teclado dentro do
   gesto. Abrir uma janela cancela a anterior (a Promise dela resolve vazia). */
const _NL = String.fromCharCode(10);

function _janelaApp(resolve, vazio) {
  const antigo = document.getElementById('modal-pedir');
  if (antigo && antigo._cancelar) antigo._cancelar();
  else if (antigo) antigo.remove();
  const el = document.createElement('div');
  el.id = 'modal-pedir';
  el.className = 'modal-overlay';
  el.style.cssText = 'z-index:99999;align-items:flex-end;padding:0;background:rgba(0,0,0,.6)';
  const caixa = document.createElement('div');
  caixa.style.cssText =
    'background:linear-gradient(160deg,#0f6b34,#083d1e);color:#eef9f0;width:100%;max-width:480px;' +
    'border-radius:18px 18px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom));' +
    'max-height:100%;overflow-y:auto;-webkit-overflow-scrolling:touch;box-sizing:border-box;-webkit-user-select:text;user-select:text';
  const vv = window.visualViewport;
  const ajustar = () => {
    if (!vv) return;
    el.style.top = vv.offsetTop + 'px';
    el.style.bottom = 'auto';
    el.style.height = vv.height + 'px';
  };
  let fechado = false;
  const fechar = (valor) => {
    if (fechado) return;
    fechado = true;
    vv?.removeEventListener('resize', ajustar);
    vv?.removeEventListener('scroll', ajustar);
    el.remove();
    resolve(valor);
  };
  el._cancelar = () => fechar(vazio);
  const abrir = () => {
    el.appendChild(caixa);
    document.body.appendChild(el);
    vv?.addEventListener('resize', ajustar);
    vv?.addEventListener('scroll', ajustar);
    ajustar();
  };
  return { el, caixa, fechar, abrir };
}

/* string única → primeira linha é o título, o resto é o corpo */
function _partirMensagem(mensagem) {
  const linhas = String(mensagem == null ? '' : mensagem).split(_NL);
  const titulo = (linhas.shift() || '').trim();
  return { titulo, corpo: linhas.join(_NL).trim() };
}

function _cabecalhoJanela(caixa, titulo, corpo, mono) {
  const h = document.createElement('div');
  h.textContent = titulo || '';
  h.style.cssText =
    'font-size:19px;font-weight:700;line-height:1.3;overflow-wrap:anywhere;margin:0 0 ' + (corpo ? '6px' : '14px');
  caixa.appendChild(h);
  if (corpo) {
    const p = document.createElement('div');
    p.textContent = corpo;
    p.style.cssText =
      'color:#b8d9c2;margin:0 0 14px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;font-size:' +
      (mono ? '13px;font-family:ui-monospace,Menlo,Consolas,monospace' : '15px');
    caixa.appendChild(p);
  }
}

function _botaoJanela(texto, primario, perigo) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = texto;
  b.style.cssText = primario
    ? 'flex:1;border:0;border-radius:8px;padding:12px;font-size:16px;font-weight:700;' +
      (perigo ? 'background:#ffb4a8;color:#4a0f06' : 'background:#b9e24a;color:#083d1e')
    : 'flex:1;background:transparent;color:#eef9f0;border:1px solid #3d7a52;border-radius:8px;padding:12px;font-size:16px';
  return b;
}

/* "Título" + quebra de linha + detalhes, ou { titulo, mensagem } */
function _textoDaJanela(arg, opts) {
  const o = typeof arg === 'string' ? { mensagem: arg, ...opts } : { ...arg };
  const partes = o.titulo ? { titulo: o.titulo, corpo: String(o.mensagem || '').trim() } : _partirMensagem(o.mensagem);
  return { o, ...partes };
}

function pedirCampos({ titulo, dica = '', confirmar = 'OK', perigo = false, campos = [] }) {
  return new Promise((resolve) => {
    const { el, caixa, fechar, abrir } = _janelaApp(resolve, null);
    _cabecalhoJanela(caixa, titulo, dica, false);
    const inputs = [];
    campos.forEach((c) => {
      if (c.rotulo) {
        const lab = document.createElement('div');
        lab.textContent = c.rotulo;
        lab.style.cssText = 'font-size:13px;color:#b8d9c2;margin:0 0 4px';
        caixa.appendChild(lab);
      }
      /* c.linhas (19/10/2026): campo de texto de várias linhas (justificativa). Enter vira quebra de linha em vez de enviar. */
      /* c.opcoes (03/11/2026): lista de escolha [{ valor, rotulo }] */
      const inp = document.createElement(c.opcoes ? 'select' : c.linhas ? 'textarea' : 'input');
      if (c.opcoes) {
        c.opcoes.forEach((o) => inp.add(new Option(o.rotulo, o.valor)));
      } else if (c.linhas) {
        inp.rows = c.linhas;
      } else {
        inp.type = 'text';
        inp.inputMode = c.inputmode || 'text';
      }
      if (c.maxlength) inp.maxLength = c.maxlength;
      inp.placeholder = c.placeholder || '';
      inp.value = c.valor == null ? '' : String(c.valor);
      inp.autocomplete = 'off';
      inp.spellcheck = !!c.linhas;
      inp.setAttribute('autocapitalize', c.linhas ? 'sentences' : 'off');
      inp.style.cssText =
        'width:100%;box-sizing:border-box;background:#062d16;color:#eef9f0;border:1px solid #b9e24a;' +
        'border-radius:8px;padding:11px 12px;font-size:16px;margin:0 0 10px' +
        (c.linhas ? ';font-family:inherit;resize:vertical;line-height:1.4' : '');
      inputs.push(inp);
      caixa.appendChild(inp);
      /* c.sugestoes (18/11/2026): botões de texto pronto que preenchem o campo (motivo da recusa do pedido) */
      if (c.sugestoes?.length) {
        const linha = document.createElement('div');
        linha.className = 'jan-sugestoes';
        linha.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:-4px 0 10px';
        c.sugestoes.forEach((s) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = s;
          b.style.cssText =
            'background:transparent;color:#eef9f0;border:1px solid #4d7a5a;border-radius:99px;padding:6px 12px;font-size:14px';
          b.onclick = () => {
            inp.value = s;
            inp.focus();
          };
          linha.appendChild(b);
        });
        caixa.appendChild(linha);
      }
    });
    const erro = document.createElement('div');
    erro.setAttribute('role', 'alert');
    erro.style.cssText = 'color:#ffb4a8;font-size:14px;min-height:18px;margin:0 0 8px';
    caixa.appendChild(erro);

    const enviar = () => {
      const saida = {};
      for (let i = 0; i < campos.length; i++) {
        const texto = inputs[i].value.trim();
        const msg = campos[i].validar ? campos[i].validar(texto) : '';
        if (msg) {
          erro.textContent = msg;
          inputs[i].focus();
          return;
        }
        saida[campos[i].id] = texto;
      }
      fechar(saida);
    };
    /* campo de várias linhas já com texto (reaberto depois de uma falha de envio) conta como digitado: tocar fora não o descarta */
    const alterado = () =>
      inputs.some(
        (inp, i) =>
          inp.value !== (campos[i].valor == null ? '' : String(campos[i].valor)) ||
          (campos[i].linhas && inp.value.trim())
      );

    const linha = document.createElement('div');
    linha.style.cssText = 'display:flex;gap:8px';
    const bCancelar = _botaoJanela('Cancelar', false, false);
    bCancelar.onclick = () => fechar(null);
    const bOk = _botaoJanela(confirmar, true, perigo);
    bOk.onclick = enviar;
    linha.append(bCancelar, bOk);
    caixa.appendChild(linha);

    caixa.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar(null);
        return;
      }
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      e.preventDefault();
      const i = inputs.indexOf(e.target);
      if (i >= 0 && i < inputs.length - 1) inputs[i + 1].focus();
      else enviar();
    });
    inputs.forEach((inp) =>
      inp.addEventListener('input', () => {
        erro.textContent = '';
      })
    );
    /* tocar no fundo cancela, mas só se a pessoa ainda não digitou nada */
    el.onclick = (e) => {
      if (e.target === el && !alterado()) fechar(null);
    };

    abrir();
    if (inputs[0]) {
      inputs[0].focus();
      /* textarea com texto mantido: cursor no fim (selecionar tudo faria a primeira tecla apagar o que a pessoa escreveu) */
      try {
        if (campos[0].linhas) {
          const f = inputs[0].value.length;
          inputs[0].setSelectionRange(f, f);
        } else inputs[0].select();
      } catch (_) {}
    }
  });
}

/* um campo só — devolve o texto ou null se cancelou */
async function pedirTexto({
  titulo,
  dica,
  confirmar,
  perigo,
  rotulo,
  valor,
  placeholder,
  inputmode,
  maxlength,
  validar,
}) {
  const r = await pedirCampos({
    titulo,
    dica,
    confirmar,
    perigo,
    campos: [{ id: 't', rotulo, valor, placeholder, inputmode, maxlength, validar }],
  });
  return r ? r.t : null;
}

/* chave de acesso de 44 dígitos (NF-e/NFC-e): confere tamanho e dígito
   verificador antes de fechar, igual ao SEFAZ.consultarChave. Devolve só os
   dígitos ou null. */
function _pedirChave44({ nfse = false } = {}) {
  return pedirTexto({
    titulo: 'Chave de acesso',
    dica: nfse
      ? 'Digite ou cole os 44 dígitos da NF-e/NFC-e ou os 50 da NFS-e. Pode colar com espaços.'
      : 'Digite ou cole os 44 dígitos da NF-e ou NFC-e. Pode colar com espaços.',
    confirmar: 'Usar chave',
    placeholder: '0000 0000 0000 0000 0000 …',
    inputmode: 'numeric',
    validar: (t) => {
      const c = _digitos(t);
      if (!c.length) return 'Cole ou digite a chave.';
      if (nfse && c.length === 50) return _chaveNfseValida(c) ? '' : 'Chave de NFS-e inválida. Confira os números.';
      if (c.length !== 44)
        return `Chave com ${c.length} dígitos — precisa ter ${nfse ? '44 (NF-e/NFC-e) ou 50 (NFS-e)' : 44}.`;
      if (window.SEFAZ?.dvValido && !SEFAZ.dvValido(c))
        return 'Chave inválida (o dígito verificador não confere). Confira os números.';
      return '';
    },
  }).then((t) => (t == null ? null : _digitos(t)));
}

/* NFS-e nacional (DANFSe v2), 50 dígitos: o parser é o NFCE.parseChaveNfse50 (estrutura, sem dígito verificador).
   A chave não cabe em chave_nfce (44): a nota guarda o link da consulta pública (qr_url), que a carrega. */
const _chaveNfseValida = (c) => !!NFCE.parseChaveNfse50(c);

/* exclusão sem volta: a pessoa digita a palavra (EXCLUIR) para confirmar.
   true = digitou certo; false = cancelou. */
function pedirPalavra({ titulo, mensagem, palavra = 'EXCLUIR', confirmar = 'Excluir' }) {
  return pedirCampos({
    titulo,
    dica: mensagem,
    confirmar,
    perigo: true,
    campos: [
      {
        id: 'p',
        rotulo: `Digite ${palavra} para confirmar`,
        placeholder: palavra,
        validar: (t) => (t.toUpperCase() === palavra ? '' : `Digite a palavra ${palavra} para confirmar.`),
      },
    ],
  }).then((r) => !!r);
}

/* Sim/Não no lugar do confirm(). true = confirmou; false = cancelou, tocou
   no fundo ou apertou Esc. Em ação destrutiva (perigo) o foco começa no Cancelar. */
function pedirConfirmacao(arg, opts = {}) {
  const { o, titulo, corpo } = _textoDaJanela(arg, opts);
  return new Promise((resolve) => {
    const { el, caixa, fechar, abrir } = _janelaApp(resolve, false);
    _cabecalhoJanela(caixa, titulo, corpo, false);
    const linha = document.createElement('div');
    linha.style.cssText = 'display:flex;gap:8px';
    const bNao = _botaoJanela(o.cancelar || 'Cancelar', false, false);
    const bSim = _botaoJanela(o.confirmar || 'OK', true, !!o.perigo);
    bNao.onclick = () => fechar(false);
    bSim.onclick = () => fechar(true);
    linha.append(bNao, bSim);
    caixa.appendChild(linha);
    caixa.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar(false);
      }
    });
    el.onclick = (e) => {
      if (e.target === el) fechar(false);
    };
    abrir();
    (o.perigo ? bNao : bSim).focus();
  });
}

/* Aviso no lugar do alert(); resolve quando a pessoa toca em OK. */
function mostrarAviso(arg, opts = {}) {
  const { o, titulo, corpo } = _textoDaJanela(arg, opts);
  return new Promise((resolve) => {
    const { el, caixa, fechar, abrir } = _janelaApp(resolve, undefined);
    _cabecalhoJanela(caixa, titulo, corpo, !!o.mono);
    const linha = document.createElement('div');
    linha.style.cssText = 'display:flex;gap:8px';
    const bOk = _botaoJanela(o.botao || 'OK', true, false);
    bOk.onclick = () => fechar();
    linha.appendChild(bOk);
    caixa.appendChild(linha);
    caixa.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar();
      }
    });
    el.onclick = (e) => {
      if (e.target === el) fechar();
    };
    abrir();
    bOk.focus();
  });
}

let _telaAtual = 'auth';

/* `msg` é opcional: operações longas (ex.: migração de pastas do Drive)
   reexibem o overlay a cada passo com o progresso, o que também rearma o
   timeout de segurança — sem isso ele se esconderia no meio do trabalho. */
function setLoading(on, msg = '') {
  const el = $('loading-overlay');
  const tx = $('loading-msg');
  if (tx) tx.textContent = on ? msg : '';
  if (on) {
    el.style.display = 'flex';
    setTimeout(() => {
      if (el.style.display === 'flex') el.style.display = 'none';
    }, 15000);
  } else {
    el.style.display = 'none';
  }
}

/* "Enviar agora" (11/10/2026): zera a espera de tudo que está pendente neste aparelho e envia já, esperando terminar.
   O que ficou pendente por falta de sinal continua salvo e tenta sozinho quando a rede voltar. */
let _enviandoAgora = false;
async function enviarAgora() {
  if (_enviandoAgora || !sb || !user) return;
  if (!navigator.onLine) {
    toast('Sem internet — fica salvo no celular e envia quando a rede voltar', 'err');
    return;
  }
  _enviandoAgora = true;
  const btn = $('offline-banner-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Enviando…';
  }
  const txt = $('offline-banner-text');
  if (txt) txt.textContent = '⏳ Enviando as pendências…';
  try {
    await window.Campo?.subirFila(); // campo primeiro (24/11/2026)
    const preso = await DB.campo.resumo(user.id).catch(() => ({ recusados: 0 }));
    if (preso.recusados && _registraCampo()) switchView('campo'); // recusado: a tela do campo mostra o motivo
    const r = await DB.forcarEnvio(sb, user.id);
    await carregarDadosLocais();
    if (viewAtual === 'inicio') renderInicio(); // 04/12/2026: o "falhou" do Início some depois do envio
    if (viewAtual === 'notas') renderNotas();
    if (viewAtual === 'home') renderHome();
    if (!r.restam) toast(r.tinha ? '✅ Tudo enviado' : 'Nada pendente para enviar', 'ok');
    else if (r.ocupado)
      toast(
        `${Math.max(0, r.tinha - r.restam)} enviado(s) · ${r.restam} em envio. O aparelho ainda está enviando em segundo plano — as notas seguem sendo enviadas.`,
        'ok',
        5000
      );
    else
      toast(
        `${Math.max(0, r.tinha - r.restam)} enviado(s) · ${r.restam} ainda pendente(s). Ficam salvas no celular e o app tenta de novo sozinho; se continuar, a nota mostra "falhou" com o motivo.`,
        'err',
        6000
      );
  } catch (e) {
    toast('Não enviou: ' + (e?.message || 'erro'), 'err');
  } finally {
    _enviandoAgora = false;
    await syncBadge(false);
  }
}

async function syncBadge(syncing) {
  const dot = $('sync-dot');
  const txt = $('sync-txt');
  const banner = $('offline-banner');
  const bannerText = $('offline-banner-text');
  const bannerBtn = $('offline-banner-btn');
  if (!dot || !txt) return;

  if (syncing) {
    dot.className = 'sync-dot syncing';
    txt.textContent = 'sincronizando';
    return;
  }

  let summary = { count: 0, failedCount: 0, scheduledCount: 0 };
  if (DB?.getSyncQueueSummary) {
    try {
      summary = await DB.getSyncQueueSummary();
    } catch (_) {}
  }
  /* registro de campo preso (24/11/2026): vem antes das notas e diz a hora do toque, para a pessoa saber que NÃO foi */
  let campo = { n: 0, recusados: 0, saida: null };
  if (user && DB?.campo) {
    try {
      campo = await DB.campo.resumo(user.id);
    } catch (_) {}
  }
  const campoTxt = !campo.n
    ? ''
    : campo.recusados
      ? '⚠️ Registro de campo não aceito pelo servidor. Toque para ver'
      : `📍 ${campo.saida ? `Saída de campo das ${FusoBR.hora(new Date(campo.saida), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}` : 'Entrada em campo'} ainda NÃO foi enviada`;

  if (!navigator.onLine) {
    dot.className = 'sync-dot offline';
    txt.textContent = 'offline';
    if (banner && bannerText) {
      bannerText.textContent = campoTxt
        ? `📡 ${campoTxt.replace(/^📍 /, '')}. Envia sozinha quando a internet voltar.`
        : summary.count
          ? `📡 Offline — ${summary.count} item${summary.count === 1 ? '' : 's'} aguardando sincronização`
          : '📡 Você está offline. As alterações ficam salvas no celular e sincronizam quando a rede voltar.';
      banner.style.display = 'flex';
      document.body.classList.add('tem-banner-sync');
    }
    if (bannerBtn) bannerBtn.style.display = 'none'; // sem internet não há o que forçar
    return;
  }

  dot.className = 'sync-dot online';
  txt.textContent = 'online';
  if (banner && bannerText) {
    if (campoTxt) {
      bannerText.textContent =
        campoTxt + (summary.count ? ` · mais ${summary.count} pendente${summary.count === 1 ? '' : 's'}` : '');
      banner.style.display = 'flex';
      document.body.classList.add('tem-banner-sync');
      if (bannerBtn && !_enviandoAgora) {
        bannerBtn.style.display = 'inline-block';
        bannerBtn.disabled = false;
        bannerBtn.textContent = campo.recusados ? 'Ver' : 'Enviar agora';
      }
    } else if (summary.count) {
      const suffix = summary.failedCount ? ` · ${summary.failedCount} com falha` : '';
      const seg = summary.nextAttemptAt ? Math.round((summary.nextAttemptAt - Date.now()) / 1000) : 0;
      const retryText = !summary.scheduledCount
        ? ''
        : seg <= 90
          ? ' · tentando de novo em instantes'
          : ' · toque em Enviar agora para tentar já';
      bannerText.textContent = `🔄 ${summary.count} ${summary.count === 1 ? 'item pendente' : 'itens pendentes'} de envio${suffix}${retryText}`;
      banner.style.display = 'flex';
      document.body.classList.add('tem-banner-sync');
      if (bannerBtn && !_enviandoAgora) {
        bannerBtn.style.display = 'inline-block';
        bannerBtn.disabled = false;
        bannerBtn.textContent = 'Enviar agora';
      }
    } else {
      banner.style.display = 'none';
      document.body.classList.remove('tem-banner-sync');
      if (bannerBtn) bannerBtn.style.display = 'none';
    }
  }
}

/* ── Loaders sob demanda (lazy) ──────────────────────────── */
/* 11/11/2026 (auditoria, item 10): biblioteca de CDN entra com o hash (SRI). Se a CDN entregar outro arquivo, o
   navegador recusa e cai no onerror, em vez de rodar código estranho com o token do usuário na página.
   Trocou a versão de uma biblioteca? Troque o hash junto: curl -sL URL | openssl dgst -sha384 -binary | openssl base64 -A */
const SRI_CDN = {
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js':
    'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js':
    'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js':
    'sha384-SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2',
  'https://cdn.jsdelivr.net/npm/@ericblade/quagga2@1.8.2/dist/quagga.min.js':
    'sha384-psn2zgwBrLFynK3nbWMPGpOea/KaEQgRUaP8IleAHOlOBjY1TURA69h05H2pmHNH',
  'https://cdn.sheetjs.com/xlsx-0.20.1/package/dist/xlsx.full.min.js':
    'sha384-QCIdq2UMVEoSRhR3ZWZwdz2/pivLowr+eokFMdYyukq7qI26VYRxFa4Nl6FKetmL',
  'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js':
    'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F',
};
function _scriptCdn(s, src) {
  s.src = src;
  if (SRI_CDN[src]) {
    s.integrity = SRI_CDN[src];
    s.crossOrigin = 'anonymous';
  }
  return s;
}

function _loadScript(src, erro) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    _scriptCdn(s, src);
    s.onload = () => res();
    s.onerror = () => rej(new Error(erro));
    document.head.appendChild(s);
  });
}

/* Cliente da API — `sb` continua sendo o nome da variável (é "o servidor"
   em todo o código), mas agora aponta para window.API (js/api.js), que
   fala com a Petermann API na Locaweb. UMA promessa, UM listener. */
let _sbPromise = null;
function _ensureSb() {
  if (_sbPromise) return _sbPromise;
  _sbPromise = (async () => {
    if (!window.API) throw new Error('Falha ao carregar autenticação');
    sb = window.API;
    sb.auth.onChange((ev) => {
      /* Token revogado/expirado (401) ou logout: volta para a tela de
         entrada. Durante a troca de senha pelo link não há sessão mesmo. */
      if (ev === 'SIGNED_OUT' && !_recuperandoSenha && _telaAtual !== 'auth') {
        user = null;
        avisosCorrecaoSino = [];
        _avisosPend.clear();
        _avisosCartaoVistos.clear(); // sessão derrubada (401): os avisos dessa conta não ficam para a próxima
        try {
          window.FrotaPlanilha?.esquecer();
        } catch (_) {}
        try {
          window.FrotaPainel?.esquecer();
        } catch (_) {} // sessão derrubada (401): o histórico/painel de KM dessa conta não fica para a próxima
        _telaAtual = 'auth';
        showTela('auth');
        renderAuth('login');
      }
    });
    return sb;
  })();
  return _sbPromise;
}

let _jsqrPromise = null;
function _ensureJsQR() {
  if (typeof jsQR !== 'undefined') return Promise.resolve();
  if (!_jsqrPromise) {
    _jsqrPromise = _loadScript(
      'js/vendor/jsQR-1.4.0.js', // 27/11/2026: cópia local (mesmo arquivo da CDN, mesmo sha384)
      'Falha ao carregar leitor QR'
    );
  }
  return _jsqrPromise;
}

/* Abertura mais rápida (04/12/2026, simulações em 3G): Ajuda, Documentos, Excel e Painel/Planilha da Frota (e o jsQR,
   que já vinha por _ensureJsQR) saíram da abertura e carregam quando a pessoa abre a tela ou baixa a planilha. O
   service worker continua guardando todos eles, então funcionam sem internet como antes. Uma tentativa por vez; se
   falhar (sem rede e sem cópia guardada), a próxima chamada tenta de novo. */
const _modulosCarregando = {};
function carregarModulo(arquivo, nome) {
  if (window[nome]) return Promise.resolve(window[nome]);
  if (!_modulosCarregando[arquivo]) {
    _modulosCarregando[arquivo] = _loadScript(`js/${arquivo}.js?v=${APP_BUILD}`, `Falha ao carregar ${arquivo}`)
      .then(() => {
        if (!window[nome]) throw new Error(`${arquivo} carregou sem ${nome}`);
        return window[nome];
      })
      .catch((e) => {
        delete _modulosCarregando[arquivo];
        throw e;
      });
  }
  return _modulosCarregando[arquivo];
}
/* 05/12/2026 (abertura em 3G): a "segunda leva" — arquivos que a tela de login não usa. Saíram do index.html e baixam
   logo depois de ela aparecer, enquanto a pessoa digita; quem entra no app (onLogin, modo local, demonstração) espera
   carregarSegundaLeva() primeiro, então nenhum trecho do app roda sem eles (o Gestor tem ~130 usos espalhados, e câmera,
   recorte e foto em branco são pulados em silêncio quando o módulo falta). 10 aberturas em 3G simulado: login pronto
   em ~3,7 s em vez de ~5,0 s (−25%). Na ordem em que estavam no index.html: executam nessa ordem (async = false).
   O sw.js continua guardando todos (sem internet, vêm do cache). */
const _SEGUNDA_LEVA = [
  'ocr',
  'scanner',
  'foto-branca',
  'recorte',
  'editor-foto',
  'lote-notas',
  'custo-folha',
  'fat-ajuste',
  'gestor',
  'rastreio',
  'repasses-equipe',
  'fechamento',
  'revisao',
  'svelte-historico',
  'svelte-arquivos',
  'svelte-perfil',
];
let _segundaLeva = null;
function carregarSegundaLeva() {
  if (!_segundaLeva) {
    _segundaLeva = Promise.all(
      _SEGUNDA_LEVA.map(
        (arq) =>
          new Promise((res, rej) => {
            const s = document.createElement('script');
            s.async = false; // baixam juntos, executam na ordem da lista
            s.src = `js/${arq}.js?v=${APP_BUILD}`;
            s.onload = () => res();
            s.onerror = () => rej(new Error(`Falha ao carregar ${arq}`));
            document.head.appendChild(s);
          })
      )
    ).catch((e) => {
      _segundaLeva = null; // tenta de novo na próxima vez (o que já carregou não baixa outra vez: vem do cache)
      throw e;
    });
  }
  return _segundaLeva;
}
/* Quem entra no app espera a segunda leva. Se ela falhar (sem rede e sem cache), entra mesmo assim e avisa: travar a
   entrada seria pior, e o que faltar o app pula como antes (ou o botão tenta de novo). */
async function _esperarSegundaLeva() {
  try {
    await carregarSegundaLeva();
  } catch (_) {
    toast('Parte do app não carregou (conexão fraca). Se algo não abrir, feche e abra o app de novo.', 'err');
  }
}

/* Excel: só na hora de gerar a planilha (era carregado na abertura para todo mundo) */
function _excel() {
  return carregarModulo('excel', 'Excel');
}

/* ZXing em WebAssembly (05/11/2026): o iPhone não tem BarcodeDetector e ficava só com o jsQR, que gasta ~300 ms por quadro
   em 1080p e erra com qualquer desfoque, então a câmera abria e o QR não era lido. Medido com NFC-e simulada: ZXing ~17 ms
   por quadro e 12/12 leituras onde o jsQR fez 3/12. Só é carregado onde não há leitor nativo; se falhar, segue o jsQR.
   Os arquivos ficam em js/vendor (funciona offline pelo service worker). Trocou a versão? Troque o nome dos arquivos. */
const _ZXING_JS = 'js/vendor/zxing-reader-2.2.4.js';
const _ZXING_WASM = 'js/vendor/zxing_reader-2.2.4.wasm';
let _zxing = null,
  _zxingPromise = null,
  _zxingFalhas = 0;
function _ensureZXing() {
  if (_zxing) return Promise.resolve(_zxing);
  if (!_zxingPromise) {
    _zxingPromise = (async () => {
      await _loadScript(_ZXING_JS, 'Falha ao carregar leitor ZXing');
      /* o .wasm vai em bytes, e não pela URL: não depende do tipo que o servidor declara para o arquivo */
      const r = await fetch(_ZXING_WASM);
      if (!r.ok) throw new Error('Falha ao baixar leitor ZXing');
      await window.ZXingWASM.prepareZXingModule({
        overrides: { wasmBinary: await r.arrayBuffer() },
        fireImmediately: true,
      });
      _zxing = window.ZXingWASM;
      return _zxing;
    })().catch((e) => {
      _zxingPromise = null;
      throw e;
    }); // sem rede agora: a próxima abertura do leitor tenta de novo
  }
  return _zxingPromise;
}
/* Devolve os textos lidos na imagem. Sem o ZXing pronto, devolve lista vazia. */
async function _zxingLer(imageData, formatos = ['QRCode'], limite = 1) {
  if (!_zxing) return [];
  const lidos = await _zxing.readBarcodes(imageData, {
    formats: formatos,
    tryHarder: true,
    maxNumberOfSymbols: limite,
  });
  return (lidos || []).map((b) => b.text).filter(Boolean);
}
/* Deixa os arquivos no cache para o primeiro QR funcionar sem sinal. Só baixa: não monta o leitor, que gasta memória. */
if (!('BarcodeDetector' in window)) {
  window.addEventListener('load', () =>
    setTimeout(() => {
      if (navigator.onLine === false) return;
      [_ZXING_JS, _ZXING_WASM].forEach((u) => fetch(u).catch(() => {}));
    }, 5000)
  );
}

/* Homologação (21/09/2026): em teste.pmservicosagronomicos.com.br o app fala
   com a API de teste. Faixa laranja fixa + título + manifest próprio, para
   ninguém confundir com a produção nem instalar o ícone errado. */
function _marcarHomologacao() {
  if (!window.API?.HOMOLOG) return;
  document.body.classList.add('homolog');
  document.title = '🧪 TESTE — ' + document.title;
  const m = document.querySelector('link[rel="manifest"]');
  if (m) m.href = 'manifest-teste.json?v=' + APP_BUILD;
  const f = document.createElement('div');
  f.className = 'homolog-faixa';
  f.textContent = '🧪 AMBIENTE DE TESTE — nada daqui vale para a empresa';
  document.body.appendChild(f);
}

/* Faixa do usuário na moldura do app (23/09/2026): foto, saudação e papel.
   Vale para todas as abas; some na tela de login.
   26/09/2026: os botões Perfil e Sair saíram daqui — foram pro menu ☰
   lateral, junto com Notas/Painel/Saldo/Equipe/Arquivos/Frota/Ponto. */
function _pintarBarraUsuario() {
  const el = $('barra-usuario');
  const avEl = $('hdr-avatar-slot');
  const conteudo = $('barra-usuario-conteudo');
  if (!el || !conteudo) return;
  if (!user || _telaAtual !== 'app') {
    el.style.display = 'none';
    if (avEl) avEl.innerHTML = '';
    return;
  }
  _pintarBotaoAjuda();
  const hora = FusoBR.partes().hora;
  const saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const nome = (user?.nome || user?.email || '').split(' ')[0] || '';
  const hojeTxt = new Date().toLocaleDateString('pt-BR', {
    timeZone: FusoBR.TZ,
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
  /* versão curta para o celular: "23 set" cabe ao lado da etiqueta do papel
     sem empurrar a saudação para a segunda linha (23/09/2026) */
  const hojeCurto = new Date()
    .toLocaleDateString('pt-BR', { timeZone: FusoBR.TZ, day: '2-digit', month: 'short' })
    .replace('.', '');
  const papel = user?.role || 'colaborador';
  el.style.display = '';
  if (avEl)
    avEl.innerHTML = `
    <div class="avatar ${user?.foto_path ? 'clicavel' : ''}" ${user?.foto_path ? `data-foto="${_at(user.foto_path)}" data-nome="${_at(user?.nome || '')}" data-sub="${_at(PAPEL_NOME[papel] || papel)}" onclick="Gestor.verFoto(this)"` : 'onclick="switchView(\'perfil\')" title="Adicionar foto no Perfil"'}>${esc((user?.nome || user?.email || '?')[0].toUpperCase())}</div>`;
  conteudo.innerHTML = `
    <div class="ini-ola-txt">
      <h2>${saud}${nome ? ', ' + esc(nome) : ''} 👋</h2>
      <span><span class="role-pill role-${_at(papel)}">${esc(PAPEL_NOME[papel] || papel)}</span><span class="ini-ola-data"> · <span class="data-longa">${esc(hojeTxt)}</span><span class="data-curta">${esc(hojeCurto)}</span></span></span>
    </div>`;
  _mostrarAvatar();
}

/* ═══════════════════════════════════════════════════════════
   MENU LATERAL (26/09/2026) — gaveta que reúne Perfil, Sair e tudo que
   era "Ir para" espalhado em Início e Despesas. Cada item só aparece pra
   quem já tinha acesso a ele hoje — mesmas checagens de sempre, só que
   num lugar só em vez de duplicadas em duas telas.
═══════════════════════════════════════════════════════════ */
function _itensMenu() {
  const itens = [
    {
      g: 'dia',
      view: 'inicio',
      ico: '🏠',
      lbl: 'Início',
      sub: _ehContabilidade() ? 'equipe e arquivos' : 'lançar nota e repasse',
    },
  ];
  if (!_ehContabilidade()) {
    itens.push({ g: 'dia', acao: 'irParaNotas()', ico: '🧾', lbl: 'Minhas notas', sub: 'lista completa' });
    itens.push({ g: 'dia', view: 'home', ico: '📊', lbl: 'Painel', sub: 'gráficos e pendências' });
    itens.push({
      g: 'dia',
      view: 'saldo',
      ico: _usaCartao() ? '💳' : '💰',
      lbl: _ehCV() ? 'C.V. e Planilha' : 'RDM/RDA e Planilhas',
      sub: _usaCartao() ? 'cartão, repasses e planilha' : 'saldo e relatórios',
    });
  }
  if (_veEquipe()) {
    itens.push({
      g: 'equipe',
      view: 'equipe',
      ico: '👥',
      lbl: 'Equipe',
      sub: 'gastos, pessoas e relatórios',
      fixaSub: true,
    });
    itens.push({
      g: 'equipe',
      acao: 'abrirCustoFolhaPeloMenu()',
      ico: '💼',
      lbl: 'Custo da folha',
      sub: 'folhas de pagamento do ano (13º, férias)',
    });
  }
  if (_ehGestorOuAdmin()) {
    itens.push({
      g: 'equipe',
      acao: 'abrirDecisoes()',
      ico: '📋',
      lbl: 'Fila de decisões',
      sub: 'tudo o que espera por você, do mais antigo ao mais novo',
    });
    itens.push({
      g: 'equipe',
      view: 'repasses',
      ico: '💸',
      lbl: 'Repasses e recargas',
      sub: 'corrigir, vendo saldo e lançamentos',
    });
  }
  if (_veEquipe())
    itens.push({ g: 'equipe', view: 'arquivos', ico: '📁', lbl: 'Arquivos', sub: 'pastas e ZIP do mês' });
  if (_ehGestorOuAdmin()) {
    itens.push({
      g: 'equipe',
      view: 'rastreio',
      ico: '🛰️',
      lbl: 'Rastreio da equipe',
      sub: 'quem lançou e usou o app, e quando',
    });
    itens.push({ g: 'controle', view: 'historico', ico: '🕓', lbl: 'Histórico', sub: 'quem editou ou apagou o quê' });
    /* 20/11/2026: o Cleiton não achou onde reabrir o mês (o quadro fica no fim de Equipe → Relatórios). Atalho aqui, e a busca do menu passa a achar "reabrir". */
    itens.push({
      g: 'controle',
      acao: 'abrirFechamentoPeloMenu()',
      ico: '🔒',
      lbl: 'Fechamento de mês',
      sub: 'fechar e reabrir meses',
    });
  }
  if (_veDocumentos())
    itens.push({
      g: _ehGestorOuAdmin() || _ehContabilidade() ? 'equipe' : 'dia',
      view: 'documentos',
      ico: '📄',
      lbl: 'Documentos',
      sub: 'contratos, holerites e avisos',
    });
  if (!_ehContabilidade())
    itens.push({
      g: _ehGestorOuAdmin() ? 'controle' : 'dia',
      view: 'lixeira',
      ico: '🗑',
      lbl: 'Apagados',
      sub: 'restaurar o que foi excluído',
    });
  if (_veFrota()) itens.push({ g: 'dia', view: 'frota', ico: '🚗', lbl: 'Frota / KM', sub: 'odômetro dos veículos' });
  if (_veCampo())
    itens.push({
      g: _registraCampo() ? 'dia' : 'equipe',
      view: 'campo',
      ico: '📍',
      lbl: 'Atividade em campo / Acompanhamento de trabalho solitário',
      sub: _registraCampo() ? 'início e fim no campo' : 'quem está em campo e onde',
    });
  if (MODULOS_EXTRAS && _ehGestorOuAdmin()) {
    itens.push({ g: 'controle', view: 'ponto', ico: '⏱️', lbl: 'Ponto', sub: 'entrada, saída, extras' });
  }
  itens.push({ g: 'conta', view: 'perfil', ico: '👤', lbl: 'Perfil', sub: 'conta, backup, ajuda' });
  return itens;
}

const _GRUPOS_MENU = [
  ['dia', 'Meu dia a dia'],
  ['equipe', 'Gestão da equipe'],
  ['controle', 'Controle'],
];

/* "Precisa de você" (06/11/2026): as mesmas contas do sino e do quadro "O que falta corrigir". Cada caixa abre o lugar de resolver. */
function _pendenciasMenu() {
  const conta = (t) => _notificacoes().filter((i) => i.tipo === t).length;
  const lista = [
    {
      n: _notasComPendencia().length,
      um: 'nota para corrigir',
      varios: 'notas para corrigir',
      acao: 'abrirPendencias()',
    },
  ];
  if (_ehGestorOuAdmin()) {
    lista.unshift({
      n: conta('pedido'),
      um: 'pedido de repasse',
      varios: 'pedidos de repasse',
      acao: "abrirNotificacoes('pedido')",
    });
    lista.push({
      n: conta('novo'),
      um: 'cadastro para liberar',
      varios: 'cadastros para liberar',
      acao: 'abrirNotificacoes()',
    });
  }
  if (_ehGestorOuAdmin()) {
    const rot = `com RDM acima de ${brl(LIMITE_DEVEDOR)}`;
    lista.unshift({
      n: _equipeDevedora().filter((c) => c.id !== user?.id).length,
      um: `colaborador ${rot}`,
      varios: `colaboradores ${rot}`,
      acao: 'abrirAvisoDevedores()',
    });
  }
  lista.push({
    n: conta('justificativa'),
    um: 'justificativa pedida',
    varios: 'justificativas pedidas',
    acao: 'abrirNotificacoes()',
  });
  return lista.filter((p) => p.n > 0);
}

function _pendMenuHTML(lista) {
  if (!lista.length) return '<li id="menu-pend" hidden></li>';
  return `<li class="menu-pend" id="menu-pend"><div class="menu-grupo-tit">Precisa de você</div>${lista
    .map(
      (p) => `
    <button onclick="fecharMenu();${p.acao}"><b>${p.n}</b>${esc(p.n === 1 ? p.um : p.varios)}</button>`
    )
    .join('')}${
    _ehGestorOuAdmin()
      ? `
    <button class="pend-fila" onclick="fecharMenu();abrirDecisoes()">📋 Ver tudo em uma fila ›</button>`
      : ''
  }</li>`;
}

function _pendInicioHTML(lista) {
  if (!lista.length) return '<div id="ini-pend" hidden></div>';
  return `<div class="ih-pend" id="ini-pend"><b>⚠️ Precisa de você</b><div>${lista
    .map(
      (p) => `
    <button onclick="${p.acao}"><strong>${p.n}</strong>${esc(p.n === 1 ? p.um : p.varios)}</button>`
    )
    .join('')}${
    _ehGestorOuAdmin()
      ? `
    <button class="pend-fila" onclick="abrirDecisoes()">📋 Ver tudo em uma fila ›</button>`
      : ''
  }</div></div>`;
}

function _repintarPendInicio() {
  const alvo = $('ini-pend');
  if (!alvo) return;
  const lista = _pendenciasMenu();
  alvo.outerHTML = _pendInicioHTML(lista);
  _pendFechamentoInicio(lista).catch(() => {});
}

/* ── Fila de decisões (27/11/2026, verificação de 26/11, fase 3 item 1; aprovada pelo Cleiton pela imagem) ──────────
   Tudo o que espera o gestor numa lista só, da mais antiga para a mais nova, com valor e idade. Nada é decidido aqui: cada
   botão abre o lugar que já resolve (o sino filtrado, as pendências ou a ficha com "Falta conferir"). As notas a conferir vêm
   do servidor (GET /conferencias/faltam), por pessoa e mês; o resto sai das mesmas contas do sino. */
let _decFiltro = 'tudo',
  _decFaltam = null,
  _decLista = [];
const _DEC_SINO = ['pedido', 'justresp', 'duplicada', 'fotobranca', 'cartao', 'devedor', 'novo'];
const _DEC_BOTAO = {
  pedido: 'Pagar',
  justresp: 'Ler e dar OK',
  duplicada: 'Ver as duas',
  fotobranca: 'Ver a nota',
  cartao: 'Recarregar',
  devedor: 'Ver colaborador',
  novo: 'Liberar',
  corrigir: 'Ver o que falta',
  conferir: 'Abrir ficha',
};
const _DEC_ICO = {
  pedido: '💸',
  justresp: '💬',
  duplicada: '⚠️',
  fotobranca: '📄',
  cartao: '💳',
  devedor: '💰',
  novo: '🙋',
  corrigir: '✏️',
  conferir: '☐',
};
const _DEC_GRUPOS = [
  ['tudo', 'Tudo'],
  ['pedidos', 'Pedidos'],
  ['conferir', 'Conferir'],
  ['duplicatas', 'Duplicatas'],
  ['outros', 'Outros'],
];
const _decGrupo = (t) =>
  t === 'pedido' ? 'pedidos' : t === 'conferir' ? 'conferir' : t === 'duplicada' ? 'duplicatas' : 'outros';
function _decDias(iso) {
  const t = Date.parse(String(iso || '').replace(' ', 'T'));
  if (!t) return null;
  return Math.max(
    0,
    Math.round((Date.parse(FusoBR.hojeISO(new Date())) - Date.parse(FusoBR.hojeISO(new Date(t)))) / 86400_000)
  );
}
function _decIdadeHTML(d) {
  if (d === null) return '<span class="dec-idade">agora</span>';
  const txt = d === 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`;
  return `<span class="dec-idade ${d >= 5 ? 'velho' : d >= 2 ? 'medio' : ''}">${txt}</span>`;
}
function _decItens() {
  const out = [];
  _notificacoes()
    .filter((it) => _DEC_SINO.includes(it.tipo))
    .forEach((it) => {
      const n = it.notaId ? _notaPorId(it.notaId) : null;
      const quando =
        it.tipo === 'pedido'
          ? it.rep.created_at || it.rep.data
          : it.tipo === 'justresp'
            ? it.just.respondido_em || it.just.pedido_em
            : n
              ? n.created_at || n.data
              : it.tipo === 'novo'
                ? equipePorId[it.userId]?.created_at
                : null;
      out.push({
        tipo: it.tipo,
        titulo: it.titulo,
        sub: it.sub,
        quando,
        valor: it.tipo === 'pedido' ? Number(it.rep.valor) || 0 : n ? Number(n.valor) || 0 : null,
      });
    });
  /* notas com o que corrigir, uma linha por pessoa (a lista "O que falta corrigir" mostra nota por nota) */
  const porPessoa = new Map();
  _notasComPendencia().forEach(({ nota: n }) => {
    const k = n.user_id || '';
    const g = porPessoa.get(k) || { n: 0, valor: 0, quando: null };
    g.n++;
    g.valor += Number(n.valor) || 0;
    const q = n.created_at || n.data;
    if (q && (!g.quando || String(q) < String(g.quando))) g.quando = q;
    porPessoa.set(k, g);
  });
  porPessoa.forEach((g, k) =>
    out.push({
      tipo: 'corrigir',
      dono: k,
      quando: g.quando,
      valor: g.valor,
      titulo: `${k === user?.id ? 'Você' : k ? equipePorId[k]?.nome || 'Colaborador' : 'Faturamento'}: ${g.n} ${g.n === 1 ? 'nota para corrigir' : 'notas para corrigir'}`,
      sub: 'Sem foto, sem valor ou com outro dado faltando',
    })
  );
  (_decFaltam || []).forEach((f) =>
    out.push({
      tipo: 'conferir',
      quando: f.mais_antiga,
      valor: Number(f.valor) || 0,
      conf: f,
      titulo: `${f.nome || equipePorId[f.dono_id]?.nome || 'Colaborador'}: ${f.notas} ${f.notas === 1 ? 'nota a conferir' : 'notas a conferir'}`,
      sub: `${MESES[f.mes - 1]}/${f.ano}${f.sem_pendencia ? ` · ${f.sem_pendencia} sem pendência` : ''}`,
    })
  );
  const t = (x) => Date.parse(String(x.quando || '').replace(' ', 'T')) || Date.now();
  return out.sort((a, b) => t(a) - t(b));
}
function _decPintar() {
  const ov = $('dec-overlay');
  if (!ov) return;
  const todos = _decItens();
  _decLista = _decFiltro === 'tudo' ? todos : todos.filter((x) => _decGrupo(x.tipo) === _decFiltro);
  const conta = (g) => (g === 'tudo' ? todos.length : todos.filter((x) => _decGrupo(x.tipo) === g).length);
  ov.querySelector('.dec-tit').textContent =
    `📋 Fila de decisões · ${todos.length} ${todos.length === 1 ? 'item' : 'itens'}`;
  ov.querySelector('.dec-chips').innerHTML = _DEC_GRUPOS
    .filter(([g]) => g === 'tudo' || conta(g))
    .map(
      ([g, rot]) =>
        `<button type="button" class="chip ${_decFiltro === g ? 'active' : ''}" onclick="_decFiltro='${g}';_decPintar()">${rot} ${conta(g)}</button>`
    )
    .join('');
  const aviso =
    _decFaltam === null && sb?.conferencias
      ? `<div class="dec-aviso">${navigator.onLine ? 'Buscando as notas a conferir…' : 'Sem internet: as notas a conferir aparecem quando a conexão voltar.'}</div>`
      : '';
  ov.querySelector('.dec-lista').innerHTML =
    aviso +
    (_decLista.length
      ? _decLista
          .map(
            (x, i) => `
    <div class="dec-item">
      <div class="dec-ico" aria-hidden="true">${_DEC_ICO[x.tipo] || '•'}</div>
      <div class="dec-txt">
        <div class="dec-linha"><b>${esc(x.titulo)}</b>${_decIdadeHTML(_decDias(x.quando))}</div>
        <div class="dec-sub">${x.valor !== null && x.valor > 0 ? `<span class="dec-val">${brl(x.valor)}</span> · ` : ''}${esc(_resumirTexto(x.sub, 160))}</div>
        <button type="button" class="btn btn-sm ${x.tipo === 'pedido' ? 'btn-primary' : 'btn-outline'}" onclick="agirDecisao(${i})">${_DEC_BOTAO[x.tipo] || 'Abrir'} ›</button>
      </div>
    </div>`
          )
          .join('')
      : '<div class="empty-state" style="padding:24px 8px">Nada esperando por você aqui. 🎉</div>');
}
async function abrirDecisoes() {
  if (!_ehGestorOuAdmin()) return;
  $('dec-overlay')?.remove();
  _decFiltro = 'tudo';
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'dec-overlay';
  ov.innerHTML = `<div class="modal-card" onclick="event.stopPropagation()">
      <div class="modal-hd"><h3 class="dec-tit">📋 Fila de decisões</h3><button class="btn-close-modal" aria-label="Fechar" onclick="this.closest('.modal-overlay').remove()">✕</button></div>
      <div class="modal-bd" style="max-height:74vh;overflow:auto">
        <div class="dec-dica">Da mais antiga para a mais nova. Cada botão abre o lugar de resolver.</div>
        <div class="dec-chips"></div>
        <div class="dec-lista"></div>
      </div></div>`;
  ov.addEventListener('click', (e) => {
    if (e.target === ov) ov.remove();
  });
  document.body.appendChild(ov);
  _decPintar();
  if (sb?.conferencias?.faltam && navigator.onLine) {
    try {
      _decFaltam = (await sb.conferencias.faltam()) || [];
    } catch (_) {
      _decFaltam = _decFaltam || [];
    }
  } else if (_decFaltam === null && !navigator.onLine) {
    /* fica o aviso de sem internet */
  }
  _decPintar();
}
function agirDecisao(i) {
  const x = _decLista[i];
  if (!x) return;
  $('dec-overlay')?.remove();
  if (x.tipo === 'corrigir') {
    abrirPendencias(x.dono);
    return;
  }
  if (x.tipo === 'conferir') {
    abrirConferirDaFila(x.conf.dono_id, x.conf.ano, x.conf.mes);
    return;
  }
  abrirNotificacoes(x.tipo);
}
/* abre a ficha da pessoa no mês das notas, já com "☐ Falta conferir" ligado e rolada até a lista */
function abrirConferirDaFila(uid, ano, mes) {
  if (!uid || !window.Gestor?.abrirParaConferir) return;
  Gestor.abrirParaConferir(uid, Number(ano), Number(mes));
  filMes = Number(mes);
  filAno = Number(ano);
  if (viewAtual === 'equipe') renderEquipe();
  else switchView('equipe');
  _garantirAnoEmFoco();
}

/* O aviso de RDM acima do limite saiu do Início (06/11/2026, pedido do Cleiton): lá fica o número, e o toque abre esta janela. */
function abrirAvisoDevedores() {
  const conteudo = _avisoEquipeDevedoraHTML();
  if (!conteudo) {
    toast('Nenhum colaborador acima do limite agora');
    return;
  }
  document.getElementById('aviso-devedores-overlay')?.remove();
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'aviso-devedores-overlay';
  ov.innerHTML = `<div class="modal-card" style="max-width:640px">
    <div class="modal-hd"><h3>🔔 RDM acima de ${brl(LIMITE_DEVEDOR)}</h3><button class="btn-icon-sm" aria-label="Fechar">✕</button></div>
    <div class="modal-bd">${conteudo}</div>
  </div>`;
  /* cada botão da janela abre outra tela: a janela sai junto */
  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('button')) ov.remove();
  });
  document.body.appendChild(ov);
}

const _PEND_FECHAMENTO = (n) => ({
  n,
  um: 'nota no fechamento',
  varios: 'notas no fechamento',
  acao: 'abrirFechamentoPeloMenu()',
});

async function _pendFechamentoInicio(base) {
  if (!_ehGestorOuAdmin() || !window.Fechamento) return;
  const n = (await window.Fechamento.aguardando().catch(() => [])).length;
  const alvo = $('ini-pend');
  if (n && alvo) alvo.outerHTML = _pendInicioHTML([...base, _PEND_FECHAMENTO(n)]);
}

function abrirFechamentoPeloMenu() {
  window.Fechamento?.abrirQuadro(true);
  window.Gestor?.definirAba('rel');
  switchView('equipe');
}

/* Atalho do menu (29/11/2026): cai direto na folha do ano que a Equipe está mostrando (por linhas desde o build 687). O
   pedido vai antes do switchView, que já desenha a Equipe. */
function abrirCustoFolhaPeloMenu() {
  window.Gestor?.pedirCustoFolha();
  switchView('equipe');
}

/* Notas do Fechamento vêm do servidor: a caixa entra depois de o menu abrir, para ele nunca esperar a rede. */
async function _pendFechamentoMenu(base) {
  if (!_ehGestorOuAdmin() || !window.Fechamento) return;
  const n = (await window.Fechamento.aguardando().catch(() => [])).length;
  const alvo = $('menu-pend');
  if (!n || !alvo || !$('menu-drawer-overlay')?.classList.contains('open')) return;
  alvo.outerHTML = _pendMenuHTML([...base, _PEND_FECHAMENTO(n)]);
}

function abrirMenu() {
  const nome = (user?.nome || user?.email || '').split(' ')[0] || '';
  const papel = user?.role || 'colaborador';
  const av = $('menu-avatar');
  if (av) av.textContent = (user?.nome || user?.email || '?')[0].toUpperCase();
  const nm = $('menu-nome');
  if (nm) nm.textContent = nome || 'Usuário';
  const rp = $('menu-role-pill');
  if (rp) rp.innerHTML = `<span class="role-pill role-${_at(papel)}">${esc(PAPEL_NOME[papel] || papel)}</span>`;
  const lista = $('menu-lista');
  /* gestor e admin têm muitas telas: só o item principal mantém a descrição, para o menu caber com menos rolagem */
  const compacto = _ehGestorOuAdmin();
  const itens = _itensMenu();
  const pend = _pendenciasMenu();
  const pedidos = pend.find((p) => p.um === 'pedido de repasse')?.n || 0;
  const linha = (it) => `
      <li>
        <button class="menu-item" onclick="fecharMenu();${it.acao || `switchView('${it.view}')`}">
          <span class="menu-item-ico">${it.ico}</span>
          <span class="menu-item-txt"><span>${esc(it.lbl)}</span>${!compacto || it.fixaSub ? `<span class="menu-item-sub">${esc(it.sub)}</span>` : ''}</span>
          ${it.view === 'repasses' && pedidos ? `<span class="menu-item-num">${pedidos}</span>` : ''}
        </button>
      </li>`;
  if (lista)
    lista.innerHTML =
      _pendMenuHTML(pend) +
      _GRUPOS_MENU
        .map(([g, titulo]) => {
          const doGrupo = itens.filter((it) => it.g === g);
          return doGrupo.length ? `<li class="menu-grupo-tit">${titulo}</li>${doGrupo.map(linha).join('')}` : '';
        })
        .join('');
  const busca = $('menu-busca-txt');
  if (busca) busca.textContent = _veEquipe() ? 'Buscar nota, pessoa ou tela…' : 'Buscar nota ou tela…';
  $('menu-drawer-overlay')?.classList.add('open');
  _pendFechamentoMenu(pend).catch(() => {});
}
function fecharMenu() {
  $('menu-drawer-overlay')?.classList.remove('open');
}

/* Mostra (ou esconde) a pílula "voltar" do rodapé. `acao` é o código que o
   botão executa — o mesmo que ficava no botão de dentro da tela. */
function _voltarRodape(acao, rotulo) {
  const b = $('btn-voltar-rodape');
  if (!b) return;
  if (!acao) {
    b.style.display = 'none';
    document.body.classList.remove('tem-voltar-rodape');
    return;
  }
  b.textContent = rotulo || '‹ Voltar';
  b.onclick = () => {
    try {
      new Function(acao)();
    } catch (e) {
      console.warn('voltar:', e);
    }
  };
  b.style.display = '';
  document.body.classList.add('tem-voltar-rodape');
}

/* ── Inicialização ───────────────────────────────────────── */
async function init() {
  syncBadge(false);
  if (!DEMO_MODE) {
    try {
      await _ensureSb();
      _marcarHomologacao();
      /* Lê a URL (retorno do Google, link de senha) e valida o token guardado */
      const boot = await sb.auth.init();
      if (boot.authError) {
        toast(
          boot.authError === 'cancelado'
            ? 'Login com Google cancelado'
            : boot.authError === 'desativada'
              ? 'Conta desativada. Fale com o gestor ou o administrador.'
              : boot.authError === 'indisponivel'
                ? 'Login com Google ainda não está liberado'
                : 'Não foi possível entrar com o Google',
          'err'
        );
      }
      if (boot.driveBackup) {
        /* voltou da autorização do Drive para o backup: avisa e abre o Perfil */
        _abrirPerfilAoEntrar = true;
        toast(
          boot.driveBackup === 'ok'
            ? 'Google Drive conectado ao backup ✅'
            : boot.driveBackup === 'cancelado'
              ? 'Autorização do Drive cancelada'
              : boot.driveBackup === 'sem_permissao'
                ? 'O Google não liberou o Drive: conecte de novo e, na tela do Google, MARQUE a caixa de permissão do Drive'
                : 'Não consegui conectar o Drive — tente de novo',
          boot.driveBackup === 'ok' ? 'ok' : 'err'
        );
      }
      /* Login Google com escopo do Drive devolve o token do Google junto.
         Entrega ao GDrive antes de abrir o app: é assim que gestor/admin
         entram já conectados, sem botão. ~55 min de vida. */
      _driveDiag.googleTokenNoRetorno = boot.googleToken ? 'sim' : 'não';
      if (boot.googleToken && window.GDrive?.setToken) {
        if (GDrive.setToken(boot.googleToken.token, boot.googleToken.exp || Date.now() + 55 * 60_000)) {
          driveOk = true;
          updateDriveBadge();
          _driveDiag.setToken = 'ok';
        }
      }
      if (boot.recovery) {
        /* veio do link do e-mail: pede a nova senha antes de qualquer coisa */
        _recuperacao = boot.recovery;
        _recuperandoSenha = true;
        showTela('auth');
        renderAuth('nova-senha');
      } else if (boot.convite && !(sb.auth.isLogged() && boot.user)) {
        /* veio do link de convite do gestor: cadastro já com o papel */
        showTela('auth');
        try {
          const c = await sb.convites.ver(boot.convite);
          if (c.valido) {
            _convite = { token: boot.convite, ...c };
            renderAuth('reg');
          } else {
            renderAuth('reg');
            toast(c.motivo || 'Convite inválido', 'err');
          }
        } catch (_) {
          renderAuth('reg');
          toast('Não consegui conferir o convite — tente de novo com internet', 'err');
        }
        try {
          const q = new URLSearchParams(location.search);
          q.delete('convite');
          history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
        } catch (_) {}
      } else if (sb.auth.isLogged() && boot.user) {
        await onLogin(boot.user);
      } else {
        showTela('auth');
        renderAuth();
      }
    } catch (_) {
      // sem rede no boot — mostra login mesmo assim
      showTela('auth');
      renderAuth();
    }
  } else {
    // modo demo sem servidor
    $('demo-banner').style.display = 'flex';
    await _esperarSegundaLeva();
    await DB.open();
    user = { id: 'demo-user', email: 'demo@petermann.app', nome: 'Demo', role: 'admin', nucleo: 'Cristalina' };
    await carregarDadosLocais();
    showTela('app');
    switchView('inicio');
  }

  initDrive();
  _drivePullInterval = setInterval(async () => {
    if (driveOk && user && navigator.onLine) await pullFromDrive();
  }, 5 * 60_000);
  window.addEventListener('online', async () => {
    syncBadge(false);
    if (sb && user) {
      /* o db.js (setupAutoSync) já envia quando a rede volta — duas rodadas em dobro eram desperdício */
      if (driveOk) await pullFromDrive();
    }
  });
  window.addEventListener('offline', () => syncBadge(false));
  _instalarPuxarParaAtualizar();
  window.addEventListener('db-synced', async (e) => {
    syncBadge(false);
    if (!_pedidoEquipeTimer) _acompanharPedidoEquipe(); // pedido feito antes de fechar o app
    if (driveOk) await pullFromDrive().catch(() => {});
    await carregarDadosLocais();
    /* 04/12/2026 (verificação): o Início é a tela principal desde o build 194 e ficava de fora — no primeiro login
       aparecia "R$ 0,00 / Ainda não há lançamentos" com as notas já recebidas. Ele não tem campo de digitação. */
    if (viewAtual === 'inicio') renderInicio();
    if (viewAtual === 'home') renderHome();
    if (viewAtual === 'notas') renderNotas();
    if (viewAtual === 'lixeira') renderNotasApagadas();
    if (viewAtual === 'saldo') renderSaldo();
    const { ok, pulled, fotosFail, erroFoto } = e.detail || {};
    if (!_enviandoAgora && (ok || 0) + (pulled || 0) > 0)
      toast(`Sincronizado: ${ok || 0} enviados, ${pulled || 0} recebidos`);
    if (fotosFail) _avisarFalhaAnexo(fotosFail, erroFoto);
  });
  window.addEventListener('ocr-progress', (e) => {
    const el = $('ocr-progress');
    if (el) el.textContent = `Processando… ${e.detail}%`;
  });
}

/* 05/12/2026 (verificação de 04/12, item 10): notas e fotos ainda não enviadas ficam no banco do aparelho.
   Sem "armazenamento persistente", o Android pode apagá-las com o celular cheio e o Safari do iPhone apaga
   dados de site não instalado após 7 dias sem uso. Pede a proteção no login; se já foi concedida, não pede
   de novo (no Firefox do computador o pedido abre uma pergunta). Navegador sem suporte: segue como antes. */
async function _protegerDadosDoAparelho() {
  const st = navigator.storage;
  if (!st?.persist || !st?.persisted) return null;
  if (await st.persisted()) return true;
  return !!(await st.persist());
}

/* Perfil: diz se o aparelho protege o que ainda não foi enviado (some quando o navegador não sabe dizer) */
async function _mostrarProtecaoDados() {
  const st = navigator.storage;
  if (!st?.persisted) return;
  const ok = await st.persisted();
  const el = $('perfil-protecao');
  if (!el) return;
  el.textContent = ok
    ? '🔒 Notas e fotos ainda não enviadas estão protegidas neste aparelho.'
    : '⚠️ Este aparelho pode apagar notas e fotos ainda não enviadas se ficar sem espaço. No iPhone, instale o app (Compartilhar → Adicionar à Tela de Início) e envie as notas sempre que tiver sinal.';
  el.style.display = '';
}

async function onLogin(authUser) {
  _histViews = [];
  /* Entrada ainda não confirmada pelo gestor (22/09/2026): não abre o app —
     a API recusaria tudo de qualquer jeito (403 pendente). */
  if (authUser && 'confirmado_em' in authUser && !authUser.confirmado_em) {
    user = authUser;
    setLoading(false);
    showTela('auth');
    renderAuth('espera');
    return;
  }
  setLoading(true);
  try {
    await _esperarSegundaLeva(); // 05/12/2026: os módulos que saíram da abertura (normalmente já chegaram)
    await DB.open();
    // perfil em cache → app abre na hora; sem cache, usa padrão
    let perfil = null;
    try {
      perfil = JSON.parse(localStorage.getItem('perfil_' + authUser.id) || 'null');
    } catch (_) {}
    /* sem cache: aproveita o que o login/cadastro já devolveu (papel incluso —
       o Início e o hub Despesas mudam conforme o papel, 21/09/2026) */
    user = perfil || {
      id: authUser.id,
      email: authUser.email,
      nome: authUser.nome || '',
      role: authUser.role || 'colaborador',
      nucleo: authUser.nucleo || 'Cristalina',
      foto_path: authUser.foto_path || null,
    };
    DB.setupAutoSync(sb, () => user?.id);
    _driveAutomatico(); // perfil em cache já diz se é gestor/admin
    await carregarDadosLocais();
    showTela('app');
    switchView(_abrirPerfilAoEntrar ? 'perfil' : 'inicio'); // voltou da autorização do Drive → direto no Perfil
    _abrirPerfilAoEntrar = false;
    setLoading(false);
    /* a página recarregou no meio de um registro de KM: volta ao formulário em vez de ficar no Início */
    if (_veFrota()) window.Frota?.restaurarRascunho?.().catch(() => {});
    /* 07/11/2026: avisos no celular e câmera para todos os papéis — reinscreve calado ou oferece liberar */
    setTimeout(() => _permissoesAoEntrar().catch(() => {}), 1500);
    _protegerDadosDoAparelho().catch(() => {});

    // perfil oficial em background (não bloqueia a tela)
    if (!DEMO_MODE && sb) {
      sb.auth
        .me()
        .then((data) => {
          if (!data) return;
          const mudou = JSON.stringify(data) !== JSON.stringify(perfil);
          user = data;
          try {
            localStorage.setItem('perfil_' + authUser.id, JSON.stringify(data));
          } catch (_) {}
          if (mudou) {
            showTela('app'); // atualiza menu Equipe conforme o cargo
            if (['perfil', 'inicio', 'despesas'].includes(viewAtual)) switchView(viewAtual); // telas que dependem do papel/foto
          }
          _maybeAutoConsolidarFotos(); // papel de gestor confirmado → tenta organizar (se Drive já conectado)
          _driveAutomatico(); // ...e conecta o Drive se ainda não estiver
        })
        .catch(() => {});
    }

    // sync de dados em background
    DB.sync(sb, user.id).catch(() => {});
    if (driveOk) pullFromDrive().catch(() => {});
  } catch (_) {
    setLoading(false);
  }
}

/* Falha ao subir anexo era engolida em silêncio: a foto ficava tentando de
   novo a cada 60s e a nota aparecia como "sem anexo" sem explicação nenhuma.
   Agora avisa — no máximo 1 vez a cada 5 min, p/ não virar spam de toast. */
let _ultimoAvisoAnexo = 0;
function _avisarFalhaAnexo(qtd, motivo) {
  console.warn('[anexo] não subiu:', motivo);
  if (Date.now() - _ultimoAvisoAnexo < 5 * 60_000) return;
  _ultimoAvisoAnexo = Date.now();
  toast(`⚠️ ${qtd} anexo${qtd > 1 ? 's' : ''} não subiu — tentando de novo`, 'err');
}

function _ehGestorOuAdmin() {
  return user?.role === 'gestor' || user?.role === 'admin';
}
/* Petermann Documentos (13/11/2026): piloto só da gestão. user.documentos vem do /me (ativo + liberado_para);
   sem a chave (login/cadastro ainda não passaram pelo /me) é false. */
/* Pasta Folha de pagamento em Arquivos (28/11/2026): gestor e admin; o contador quando Documentos está liberado para todos. */
function _veFolha() {
  return !!(
    user?.documentos?.ativo &&
    (_ehGestorOuAdmin() || (_ehContabilidade() && user.documentos.liberado_para === 'todos'))
  );
}
function _veDocumentos() {
  return !!(user?.documentos?.ativo && (user.documentos.liberado_para === 'todos' || _ehGestorOuAdmin()));
}
/* Papel Contabilidade (reunião de 21/09/2026): só VÊ e BAIXA — Equipe,
   cartões, relatórios, Arquivos. Não lança, não edita, não exclui. */
function _ehContabilidade() {
  return user?.role === 'contabilidade';
}
/* Regime (fase 3, 21/09/2026): cv = cartão corporativo; rdm_rda = dinheiro em conta (padrão) */
function _ehCV(u = user) {
  return u?.role !== 'contabilidade' && (u?.regime || 'rdm_rda') === 'cv';
} // Contador não tem cartão nem Frota
/* Frota/KM: TODOS os papéis, menos o Contador (pedido do Cleiton, 21/10/2026). Antes era gestor/admin e colaborador
   do regime CV (09/10/2026); colaborador RDM/RDA ficava de fora. O servidor também fecha o módulo ao Contador
   (middleware SomenteLeitura). Ponto segue só do gestor/admin. */
function _veFrota() {
  return MODULOS_EXTRAS && !_ehContabilidade();
}
/* Atividade em campo (08/11/2026): o gestor liga por pessoa (colaboradores.atividade_campo). Quem não tem não vê nada.
   Gestor/admin sempre veem a tela, para acompanhar a equipe; registram só se a própria conta estiver ligada. */
function _veCampo() {
  return !_ehContabilidade() && (!!user?.atividade_campo || _acompanhaCampo());
}
/* Focal (09/11/2026): colaborador que o gestor liga para acompanhar a equipe em campo com os poderes do gestor/admin,
   só nessa função (colaboradores.focal_campo). Fora dela segue colaborador.
   Build 596: o merge do build 588 (8f39163) tinha perdido esta função e a tela travava em "Carregando" para gestor/admin. */
function _acompanhaCampo() {
  return !_ehContabilidade() && (_ehGestorOuAdmin() || !!user?.focal_campo);
}
function _registraCampo() {
  return !_ehContabilidade() && !!user?.atividade_campo;
}
/* "Usa cartão" é hoje a mesma coisa que ser do regime CV. O nome fica
   separado de propósito: é por ele que passam saldo do cartão, repasse e
   resumo por categoria, que são do cartão e não do nome do regime. */
function _usaCartao(u = user) {
  return _ehCV(u);
}
/* Regime de quem a nota é (25/09/2026): Faturamento lança em nome de outro
   colaborador, então o seletor de categoria/aba precisa olhar o regime DELE,
   não o de quem está lançando (gestor/admin). Sem dono definido ou dono = eu,
   cai no regime de quem está usando o app, como sempre. */
function _usaCartaoDe(donoId) {
  return donoId && donoId !== user?.id ? _usaCartao(equipePorId[donoId]) : _usaCartao();
}
/* quem enxerga a equipe inteira (leitura): gestor, admin e contabilidade */
function _veEquipe() {
  return _ehGestorOuAdmin() || _ehContabilidade();
}
/* Corrigir a nota de QUALQUER colaborador: gestor, admin e contabilidade.
   Em 24/09/2026 a contabilidade ficou só consultando; em 14/10/2026 o Cleiton
   voltou atrás: o Contador corrige a nota incorreta (editar, trocar anexo e
   grupo). Continua sem lançar nota nova, sem excluir e sem repasse. A edição
   entra no Histórico com o nome dele. */
function _corrigeNotaDeOutro() {
  return _ehGestorOuAdmin() || _ehContabilidade();
}

function _ehNotaDeOutroUsuario(n) {
  return !!n?.user_id && !!user?.id && n.user_id !== user.id;
}

function _rotuloProprietario(n) {
  if (!n) return 'Você';
  /* Faturamento sem colaborador (28/09/2026): só nota de pagamento='empresa'
     nasce com user_id null — nunca é "não sei de quem é", é "de propósito
     sem ninguém". */
  if (!n.user_id) return 'Faturamento geral (sem colaborador)';
  if (n.user_id === user?.id) return user?.nome || 'Você';
  return equipePorId[n.user_id]?.nome || n.user_nome || 'Colaborador';
}

let _reparoAnexosFeito = false;
async function carregarDadosLocais() {
  if (!user) return;
  const notasLocais = await DB.getNotasUser(user.id);
  const repassesLocais = await DB.getRepassesUser(user.id);
  notas = notasLocais;
  repasses = repassesLocais;

  if (_veEquipe() && sb && !DEMO_MODE) {
    try {
      /* Sem recorte por núcleo: gestor e admin veem TODOS os colaboradores.
         É o que a policy `notas_sel` já permite, o que o comentário do
         supabase_setup.sql declara e o que a aba Equipe (gestor.js) sempre
         fez com `select('*')`. Só esta consulta filtrava por núcleo, e o
         efeito era o gestor não enxergar quem estivesse cadastrado em
         outro núcleo — mesmo tendo permissão para isso no banco. */
      const collabs = navigator.onLine ? await sb.colaboradores.listTodos() : Object.values(equipePorId); // inclui desativados: o nome deles continua nas notas antigas
      equipePorId = {};
      (collabs || []).forEach((c) => {
        equipePorId[c.id] = c;
      });
      /* 20/09/2026: as notas da equipe já chegam neste aparelho pelo mesmo
         pull do sync (a API devolve ao gestor as de todos). Antes havia aqui
         um GET /notas de TUDO a cada carregamento — com centenas de notas por
         dia ficava pesado, e era um dos caminhos que ressuscitavam nota
         apagada. Agora lê o store local: sem rede, e a exclusão feita aqui
         já vale (a linha local tem deleted=true). */
      /* 20/09/2026: as notas da equipe NÃO entram mais em `notas` — o admin
         e o gestor viam as notas de todo mundo em "Minhas notas", no Painel,
         no Saldo e no Início. Ficam em `notasEquipe`, só para o detalhe da
         Equipe (editar/ver anexo/excluir pelo id). */
      notasEquipe = (await DB.getNotasEquipe(user.id)).map((n) => ({
        ...n,
        user_nome: equipePorId[n.user_id]?.nome || null,
      }));
    } catch (err) {
      /* 25/10/2026: NÃO zera mais equipePorId. Uma falha de rede (ou 429 do servidor) esvaziava o mapa, e sem ele o
         aviso de devedores tratava todo C.V. como RDM/RDA e a lista mudava de repente. Fica o último mapa bom. */
      console.warn('carregarDadosLocais equipe:', err.message);
      notasEquipe = [];
    }
  }

  atualizarNotificacoes({ esperarJust: true })
    .then(() => _abrirSinoPelaUrl())
    .catch(() => {});

  // uma vez por aparelho: libera o espaço dos anexos duplicados no IndexedDB
  if (!_reparoAnexosFeito) {
    _reparoAnexosFeito = true;
    DB.repararFotosLocais()
      .then((r) => {
        if (r?.trocados)
          console.info(`[anexo] ${r.trocados} cópia(s) local(is) liberada(s), ${r.recuperados} recuperada(s) p/ envio`);
      })
      .catch(() => {});
  }
}

/* ── Telas ───────────────────────────────────────────────── */
function showTela(t) {
  _telaAtual = t;
  const authEl = $('auth-screen');
  const appEl = $('app-screen');
  if (authEl) authEl.style.display = t === 'auth' ? 'flex' : 'none';
  {
    const sino = $('hdr-sino');
    if (sino && t !== 'app') sino.style.display = 'none';
  }
  if (appEl) appEl.style.display = t === 'app' ? 'flex' : 'none';
  if (t === 'app') {
    const navEq = $('nav-equipe');
    if (navEq) navEq.style.display = _veEquipe() ? 'flex' : 'none';
    syncBadge(false);
  }
}

/* ── Instalar como app (PWA) ─────────────────────────────────
   O app atendia todos os requisitos de instalação mas nunca OFERECIA:
   só explicava o caminho do menu na tela de ajuda, e quem não achava o
   menu ficava sem. Agora o próprio app pede.

   Android/Chrome dispara beforeinstallprompt quando considera o site
   instalável; guardamos o evento porque ele só pode ser disparado de
   dentro de um clique do usuário, e vale uma vez só.

   iPhone é outro mundo: o Safari não tem esse evento e nunca mostra
   prompt. O único caminho é Compartilhar → Adicionar à Tela de Início, e
   só pelo Safari (pelo Chrome no iOS a opção nem aparece). Lá o botão
   vira instrução. */
let _promptInstalar = null;

/* iPadOS 13+ se apresenta como Macintosh; o que o denuncia é a tela de toque. */
const _ehIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const _ehAndroid = () => /android/i.test(navigator.userAgent);
const _ehMac = () => /macintosh/i.test(navigator.userAgent) && !_ehIOS();
const _ehFirefox = () => /firefox|fxios/i.test(navigator.userAgent);
const _ehEdge = () => /edg\//i.test(navigator.userAgent);
const _ehSafariMac = () =>
  _ehMac() &&
  /safari/i.test(navigator.userAgent) &&
  !/chrome|chromium|crios|edg\/|firefox|opr\//i.test(navigator.userAgent);
const _ehCelular = () => (_ehIOS() ? /iphone|ipod/i.test(navigator.userAgent) : _ehAndroid());
const _jaInstalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // sem isto o Chrome mostra a barra dele e o evento se perde
  _promptInstalar = e;
  _pintarBotaoInstalar();
});
window.addEventListener('appinstalled', () => {
  _promptInstalar = null;
  _pintarBotaoInstalar();
  toast('App instalado! Procure o ícone na tela inicial.');
});

/* Preenche todos os pontos que oferecem a instalação (login e perfil).
   Chamado a cada render e quando o navegador avisa que dá para instalar. */
function _pintarBotaoInstalar() {
  const slots = document.querySelectorAll('.install-slot');
  if (!slots.length) return;
  let html = '';
  if (!_jaInstalado()) {
    const acao = _promptInstalar ? 'instalarApp()' : 'comoInstalar()';
    html = `<button class="btn btn-outline btn-full" style="margin-bottom:8px"
              onclick="${acao}">Instalar app</button>`;
  }
  slots.forEach((s) => {
    s.innerHTML = html;
  });
}

async function instalarApp() {
  if (!_promptInstalar) {
    comoInstalar();
    return;
  }
  const evt = _promptInstalar;
  _promptInstalar = null; // o evento vale uma vez só
  try {
    evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome !== 'accepted') toast('Instalação cancelada — dá para instalar depois pelo menu do navegador');
  } catch (e) {
    toast('Não consegui abrir a instalação: ' + e.message, 'err');
  } finally {
    _pintarBotaoInstalar(); // sem o evento, o botão vira instrução
  }
}

/* iPhone/iPad: o Safari nunca oferece a instalação sozinho, então o app avisa
   no topo do login/cadastro (o botão do rodapé ficava abaixo da dobra) e abre
   um passo a passo em modal em vez de um alert() de texto. */
const _SVG_COMPARTILHAR =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-5px">' +
  '<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';

function _bannerInstalarIOS() {
  if (!_ehIOS() || _jaInstalado()) return '';
  try {
    if (localStorage.getItem('pm_dica_ios') === '1') return '';
  } catch (_) {}
  return `<div class="ini-dica" id="dica-ios" style="margin-bottom:12px;position:relative;padding-right:34px">
    <a onclick="comoInstalar()" style="color:inherit;text-decoration:none;display:block">
      📲 <b>Instale o app no seu ${_ehCelular() ? 'iPhone' : 'iPad'}</b><br>
      Toque em ${_SVG_COMPARTILHAR} Compartilhar e depois em <b>Adicionar à Tela de Início</b>.
      <u>Ver passo a passo</u>
    </a>
    <button type="button" aria-label="Dispensar" onclick="dispensarDicaIOS()"
      style="position:absolute;top:4px;right:6px;background:none;border:0;color:inherit;font-size:20px;line-height:1;padding:6px;opacity:.8">×</button>
  </div>`;
}

function dispensarDicaIOS() {
  try {
    localStorage.setItem('pm_dica_ios', '1');
  } catch (_) {}
  document.getElementById('dica-ios')?.remove();
}

function _modalInstalarIOS() {
  document.getElementById('modal-ios')?.remove();
  const passo = (n, t) => `<li style="display:flex;gap:10px;align-items:flex-start;margin:0 0 12px">
      <span style="flex:none;width:26px;height:26px;border-radius:50%;background:#b9e24a;color:#083d1e;font-weight:700;display:flex;align-items:center;justify-content:center">${n}</span>
      <span>${t}</span></li>`;
  const el = document.createElement('div');
  el.id = 'modal-ios';
  el.style.cssText =
    'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center';
  el.onclick = (e) => {
    if (e.target === el) el.remove();
  };
  el.innerHTML = `<div style="background:linear-gradient(160deg,#0f6b34,#083d1e);color:#eef9f0;width:100%;max-width:480px;
      border-radius:18px 18px 0 0;padding:20px 18px calc(20px + env(safe-area-inset-bottom));max-height:85vh;overflow-y:auto;-webkit-overflow-scrolling:touch">
    <h3 style="margin:0 0 4px;font-size:19px">📲 Instalar no ${_ehCelular() ? 'iPhone' : 'iPad'}</h3>
    <p style="margin:0 0 14px;opacity:.85;font-size:14px">Leva 10 segundos. O ícone fica junto dos outros apps.</p>
    <ol style="list-style:none;padding:0;margin:0;font-size:15px;line-height:1.4">
      ${passo(1, 'Abra este endereço no <b>Safari</b> (no Chrome, Instagram ou WhatsApp a opção pode não aparecer).')}
      ${passo(2, `Toque em <b>Compartilhar</b> ${_SVG_COMPARTILHAR} — o quadrado com a seta para cima, na barra de baixo. Se não estiver à vista, toque antes nos <b>três pontinhos (⋯)</b>.`)}
      ${passo(3, 'Role a lista e toque em <b>Adicionar à Tela de Início</b>.')}
      ${passo(4, 'Toque em <b>Adicionar</b>, no canto superior direito.')}
    </ol>
    <button class="btn btn-primary btn-full" style="margin-top:6px" onclick="document.getElementById('modal-ios').remove()">Entendi</button>
  </div>`;
  document.body.appendChild(el);
}

function comoInstalar() {
  const aviso =
    '\n\nSe a opção não aparecer: o app já pode estar instalado (procure o ícone) ' +
    'ou a aba é anônima (abra numa aba normal). Se nenhum for o caso, use ' +
    '"Diagnóstico de instalação" no Perfil.';
  let msg;
  if (_ehIOS()) {
    _modalInstalarIOS();
    return;
  } else if (_ehAndroid()) {
    msg = _ehFirefox()
      ? 'Para instalar no Android (Firefox):\n\n' +
        '1. Abra o menu — os três pontinhos (⋮)\n' +
        '2. Toque em "Instalar"\n' +
        '3. Confirme' +
        aviso
      : 'Para instalar no Android:\n\n' +
        '1. Abra o menu do navegador — os três pontinhos (⋮)\n' +
        '2. Toque em "Adicionar à tela inicial" ou "Instalar app"\n' +
        '3. Confirme\n\n' +
        'A opção NÃO APARECE no menu quando "Site para computador" está marcado ' +
        '— desmarque e recarregue.' +
        aviso;
  } else if (_ehSafariMac()) {
    msg =
      'Para instalar no Mac (Safari 17 ou mais novo):\n\n' +
      '1. No menu de cima, clique em Arquivo\n' +
      '2. Clique em "Adicionar ao Dock"\n' +
      '3. Confirme\n\n' +
      'No Chrome ou Edge o botão instala direto.';
  } else if (_ehFirefox()) {
    msg =
      'O Firefox no computador não instala aplicativos.\n\n' +
      'Abra este endereço no Chrome ou no Edge e use o botão "Instalar app" — ' +
      'ou continue usando pelo navegador, funciona igual.';
  } else if (_ehEdge()) {
    msg =
      'Para instalar no computador (Edge):\n\n' +
      '1. Clique nos três pontinhos (⋯) no canto superior direito\n' +
      '2. Aplicativos → "Instalar este site como um aplicativo"\n' +
      '3. Confirme\n\n' +
      'Também vale o ícone de instalar na barra de endereço.' +
      aviso;
  } else {
    msg =
      'Para instalar no computador (Chrome):\n\n' +
      '1. Clique no ícone de instalar na barra de endereço (à direita), ou nos três pontinhos (⋮)\n' +
      '2. "Transmitir, salvar e compartilhar" → "Instalar página como app"\n' +
      '3. Confirme' +
      aviso;
  }
  mostrarAviso(msg);
}

/* Mostra o que o NAVEGADOR DESTE APARELHO pensa da instalação. Existe
   porque o manifesto e o servidor podem estar perfeitos (e estão) e ainda
   assim o Chrome não oferecer instalar — o motivo só aparece no aparelho.
   Sem isto vira adivinhação por foto de tela. */
async function diagnosticoInstalacao() {
  const L = [];
  const sn = (b) => (b ? 'SIM' : 'não');

  L.push('COMO O NAVEGADOR VÊ O APP');
  L.push('');
  L.push(`Endereço seguro (https): ${sn(location.protocol === 'https:')}`);
  L.push(`Já rodando como app instalado: ${sn(_jaInstalado())}`);
  L.push(`Navegador ofereceu instalar: ${sn(!!_promptInstalar)}`);
  L.push(`Aparelho iPhone/iPad: ${sn(_ehIOS())}`);
  L.push('');

  const link = document.querySelector('link[rel="manifest"]');
  L.push(`Manifesto declarado na página: ${sn(!!link)}`);
  if (link) {
    try {
      const r = await fetch(link.href, { cache: 'no-store' });
      const m = await r.json();
      L.push(`  carregou: SIM (HTTP ${r.status})`);
      L.push(`  display: ${m.display} | ícones: ${(m.icons || []).map((i) => i.sizes).join(', ')}`);
    } catch (e) {
      L.push(`  FALHOU: ${e.message}`);
    }
  }
  L.push('');

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      L.push(`Service worker registrado: ${sn(!!reg)}`);
      if (reg) {
        L.push(`  escopo: ${reg.scope}`);
        L.push(`  controlando esta página: ${sn(!!navigator.serviceWorker.controller)}`);
      }
    } catch (e) {
      L.push(`Service worker: erro — ${e.message}`);
    }
  } else {
    L.push('Service worker: não suportado neste navegador');
  }
  L.push(
    `Envio em segundo plano (Android/Chrome): ${'SyncManager' in window ? 'disponível' : 'indisponível neste aparelho (iPhone/Firefox) — o envio é com o app aberto'}`
  );
  try {
    const esp = await DB.getMeta('sessao_fundo');
    L.push(`  conta espelhada para o envio em segundo plano: ${sn(!!(esp && esp.token))}`);
    /* o service worker carregou o código de envio? (pergunta a ele; sem resposta em 2 s = ainda não está controlando) */
    const st = await new Promise((res) => {
      const c = navigator.serviceWorker?.controller;
      if (!c) {
        res(null);
        return;
      }
      const h = (e) => {
        if (e.data && e.data.tipo === 'envio-fundo-status') {
          navigator.serviceWorker.removeEventListener('message', h);
          res(e.data);
        }
      };
      navigator.serviceWorker.addEventListener('message', h);
      setTimeout(() => {
        navigator.serviceWorker.removeEventListener('message', h);
        res(null);
      }, 2000);
      c.postMessage({ tipo: 'envio-fundo-status' });
    });
    L.push(
      `  código de envio carregado no service worker: ${st ? sn(st.db && st.api) : 'sem resposta (worker ainda não controla esta página)'}`
    );
  } catch (_) {}
  L.push('');

  /* A pergunta que mais importa quando a opção some do menu do Chrome:
     ele esconde "Instalar app" quando o app JÁ ESTÁ instalado.
     Atenção: getInstalledRelatedApps só enxerga o que o manifesto declara
     em related_applications. Sem essa declaração ele devolve lista vazia
     SEMPRE — instalado ou não —, e a resposta nao significa nada. Por isso
     o manifesto passou a se auto-declarar; se ainda vier vazio aqui, ai sim
     e sinal de que nao esta instalado. */
  if (navigator.getInstalledRelatedApps) {
    try {
      const apps = await navigator.getInstalledRelatedApps();
      L.push(`Já instalado neste aparelho: ${apps.length ? 'SIM' : 'não'}`);
    } catch (e) {
      L.push(`Checagem de instalado: falhou (${e.message})`);
    }
  } else {
    L.push('Checagem de instalado: navegador não suporta');
  }
  L.push('');
  L.push(`Versão do app: ${APP_VERSION} (publicação ${APP_BUILD})`);
  L.push(`Navegador: ${navigator.userAgent.slice(0, 110)}`);

  mostrarAviso(L.join(_NL), { mono: true });
}

/* ── Auth ────────────────────────────────────────────────── */

/* RECUPERAÇÃO DE SENHA.
   O link do e-mail volta para o app com ?reset=<token>&email=<e-mail>. O
   token NÃO é sessão: só serve para POST /auth/reset, junto da senha nova.
   Enquanto _recuperandoSenha estiver ligado, a tela de nova senha tem
   prioridade sobre qualquer outra (init() e o listener da API respeitam). */
let _recuperandoSenha = false;
let _recuperacao = null; // { token, email } lidos da URL por API.auth.init()
let _abrirPerfilAoEntrar = false; // retorno da autorização do Drive p/ backup (21/09/2026)
/* Convite por link (21/09/2026): token lido da URL (?convite=…) e os dados
   que o servidor devolveu (papel, nome sugerido, quem convidou). */
let _convite = null; // { token, role, nome, gestor }
const PAPEL_NOME = { colaborador: 'Colaborador', gestor: 'Gestor', admin: 'Administrador', contabilidade: 'Contador' };
function _limparUrlRecuperacao() {
  _recuperandoSenha = false;
  _recuperacao = null;
  try {
    const q = new URLSearchParams(location.search);
    q.delete('reset');
    q.delete('email');
    const qs = q.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
  } catch (_) {}
}

let authMode = 'login';
/* Campo de senha com o olho de mostrar/ocultar. O botão fica por cima da
   borda direita do input, e o `padding-right` do .pass-wrap abre espaço para
   ele não cobrir o que a pessoa digita. */
function _campoSenha(id, placeholder, autocomplete, grande = true) {
  // 19/09: grande em todas as telas
  /* grande = botão com texto ("Mostrar"), pedido em 19/09/2026 para a tela de
     nova senha: o olho pequeno passava despercebido. */
  return `
    <div class="pass-wrap ${grande ? 'pass-wrap-grande' : ''}">
      <input class="inp" id="${id}" type="password" placeholder="${placeholder}" autocomplete="${autocomplete}">
      <button type="button" class="pass-toggle ${grande ? 'pass-toggle-grande' : ''}" aria-label="Mostrar senha"
              title="Mostrar senha" onclick="alternarSenha('${id}', this)">${grande ? '👁️ Mostrar' : '👁️'}</button>
    </div>`;
}

/* Alterna entre texto e senha. Devolve o foco ao campo porque clicar no botão
   o tira, e quem está conferindo o que digitou quer continuar digitando. */
function alternarSenha(id, btn) {
  const inp = $(id);
  if (!inp) return;
  const estavaVisivel = inp.type === 'text';
  inp.type = estavaVisivel ? 'password' : 'text';
  const grande = btn.classList.contains('pass-toggle-grande');
  btn.textContent = estavaVisivel ? (grande ? '👁️ Mostrar' : '👁️') : grande ? '🙈 Ocultar' : '🙈';
  const rotulo = estavaVisivel ? 'Mostrar senha' : 'Ocultar senha';
  btn.setAttribute('aria-label', rotulo);
  btn.setAttribute('title', rotulo);
  inp.focus();
}

/* Botões "Continuar com …" + o divisor "ou". Vazio se nenhum provedor
   estiver ativo, e o formulário fica igual ao de sempre. */
function _botoesSociais(comOu = true) {
  const ativos = PROVEDORES_SOCIAIS.filter((p) => p.ativo);
  if (!ativos.length) return '';
  return `
    <div class="auth-social">
      ${ativos
        .map(
          (p) => `
      <button type="button" class="btn auth-social-btn" onclick="loginSocial('${p.id}')">
        <span class="auth-social-ico">${p.icone}</span>Continuar com ${p.nome}
      </button>`
        )
        .join('')}
    </div>
    ${comOu ? '<div class="auth-ou"><span>ou</span></div>' : ''}`;
}

/* Vai para o Google (pela API) e volta para o app já logado: a API troca o
   código pelo perfil, emite o token e devolve para FRONT_URL#token=…, que
   API.auth.init() lê no boot. Só o Google existe no backend por enquanto. */
async function loginSocial(id) {
  const p = PROVEDORES_SOCIAIS.find((x) => x.id === id);
  if (!p) return;
  if (p.id !== 'google') {
    toast(`Login com ${p.nome} ainda não está liberado`, 'err');
    return;
  }
  if (!navigator.onLine) {
    toast('Sem conexão para entrar', 'err');
    return;
  }
  setLoading(true);
  try {
    await _ensureSb();
  } catch (_) {
    setLoading(false);
    toast('Sem conexão para entrar', 'err');
    return;
  }
  if (!(await sb.auth.googleDisponivel())) {
    setLoading(false);
    toast('Login com Google ainda não está liberado', 'err');
    return;
  }
  location.href = sb.auth.googleUrl();
  /* o navegador está saindo para o Google — o loading fica */
}

/* "Usar sem conta" é ferramenta de teste (injetar dado fake sem precisar de
   login de verdade) — não faz sentido pro colaborador real. Fica visível em
   teste.pmservicosagronomicos.com.br e localhost; some em produção
   (28/09/2026, pedido do Cleiton). */
function _mostrarModoLocal() {
  return !!window.API?.HOMOLOG || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
}

function renderAuth(mode = 'login') {
  authMode = mode;
  /* 05/12/2026: logo depois de montar a tela, baixa a segunda leva enquanto a pessoa digita. setTimeout e não
     requestAnimationFrame: com o app em segundo plano (trocou de tela no celular) não há quadro e o download nem começava */
  setTimeout(() => carregarSegundaLeva().catch(() => {}), 0);
  const rodape = `
    <div style="margin-top:8px;text-align:center">
      <hr class="auth-hr">
      <div class="install-slot"></div>
      ${
        _mostrarModoLocal()
          ? `<button class="btn btn-outline btn-full auth-local"
              onclick="usarSemConta()">Usar sem conta (modo local)</button>`
          : ''
      }
      <p class="auth-versao">Versão ${APP_VERSION} · ${APP_BUILD}</p>
    </div>`;

  /* Login e cadastro: "Instalar app" ocupa o lugar do Google no topo e o
     Google desceu para o rodapé (pedido 01/10/2026). */
  const rodapeGoogle = `
    <div style="margin-top:8px;text-align:center">
      <hr class="auth-hr">
      ${_botoesSociais(false)}
      ${
        _mostrarModoLocal()
          ? `<button class="btn btn-outline btn-full auth-local"
              onclick="usarSemConta()">Usar sem conta (modo local)</button>`
          : ''
      }
      ${mode === 'login' ? `<p class="auth-versao">Versão ${APP_VERSION} · ${APP_BUILD}</p>` : ''}
    </div>`;

  if (mode === 'reset') {
    $('auth-body').innerHTML = `
      <h2 class="auth-title">Recuperar senha</h2>
      <p class="auth-texto">
        Informe o e-mail da sua conta. Você receberá um link para definir uma senha nova.
      </p>
      <input class="inp" id="a-email" type="email" placeholder="E-mail" autocomplete="email">
      <button class="btn btn-primary btn-full" id="a-btn-reset" onclick="pedirRecuperacao()">Enviar link</button>
      <p class="auth-switch"><a onclick="renderAuth('login')">Voltar para o login</a></p>
      ${rodape}`;
    _pintarBotaoInstalar();
    return;
  }

  /* Cadastro novo aguardando o gestor (22/09/2026): a conta existe e o token
     é válido, mas a API só responde /me até alguém confirmar a entrada. */
  if (mode === 'espera') {
    const nome = (user?.nome || sb?.auth?.user?.nome || '').split(' ')[0];
    $('auth-body').innerHTML = `
      <h2 class="auth-title">⏳ Aguardando liberação</h2>
      <p class="auth-texto">
        ${nome ? esc(nome) + ', s' : 'S'}eu cadastro foi criado e já chegou para o gestor.
        Assim que ele confirmar a sua entrada, o app libera sozinho — normalmente no mesmo dia.
      </p>
      <p class="auth-texto" style="opacity:.85">
        Se precisar, avise o gestor de que você se cadastrou como
        <b>${esc(user?.email || sb?.auth?.user?.email || '')}</b>.
      </p>
      <button class="btn btn-primary btn-full" id="a-btn-espera" onclick="conferirLiberacao()">🔄 Já fui liberado, conferir</button>
      <p class="auth-switch"><a onclick="logout()">Sair desta conta</a></p>
      ${rodape}`;
    return;
  }

  if (mode === 'nova-senha') {
    $('auth-body').innerHTML = `
      <h2 class="auth-title">Nova senha</h2>
      <p class="auth-texto">
        Escolha a senha que você vai usar a partir de agora.
      </p>
      ${_campoSenha('a-pass', 'Nova senha (min. 8 caracteres)', 'new-password', true)}
      ${_campoSenha('a-pass2', 'Repita a nova senha', 'new-password', true)}
      <button class="btn btn-primary btn-full" id="a-btn-nova" onclick="definirNovaSenha()">Salvar senha</button>
      <p class="auth-switch"><a onclick="cancelarRecuperacao()">Cancelar</a></p>`;
    return;
  }

  $('auth-body').innerHTML =
    mode === 'login'
      ? `
    ${_bannerInstalarIOS()}
    <div class="install-slot"></div>
    <h2 class="auth-title">Entrar</h2>
    <input class="inp" id="a-email" type="email" placeholder="E-mail" autocomplete="email">
    ${_campoSenha('a-pass', 'Senha', 'current-password')}
    <button class="btn btn-primary btn-full" onclick="login()">Entrar</button>
    <button class="btn btn-outline btn-full" style="margin-top:10px" onclick="renderAuth('reg')">Criar conta</button>
    <p class="auth-switch"><a onclick="renderAuth('reset')">Esqueci minha senha</a></p>
    ${rodapeGoogle}
  `
      : `
    ${_bannerInstalarIOS()}
    <h2 class="auth-title">${_convite ? 'Aceitar convite' : 'Criar conta'}</h2>
    ${_convite ? `<div class="ini-dica" style="margin-bottom:10px">✉️ <b>${esc(_convite.gestor || 'O gestor')}</b> convidou você para entrar como <b>${esc(PAPEL_NOME[_convite.role] || _convite.role)}</b>. Crie sua conta abaixo — o papel já vem definido.</div>` : `<div class="install-slot"></div>`}
    <input class="inp" id="a-nome"  type="text"     placeholder="Seu nome" autocomplete="name" autocapitalize="words" value="${_at(_convite?.nome || '')}">
    <input class="inp" id="a-email" type="email"    placeholder="E-mail" autocomplete="email">
    ${_campoSenha('a-pass', 'Senha (min. 8 caracteres)', 'new-password', true)}
    <button class="btn btn-primary btn-full" onclick="register()">${_convite ? 'Aceitar e criar conta' : 'Criar conta'}</button>
    <p class="auth-switch">Já tem conta? <a onclick="renderAuth('login')">Entrar</a></p>
    ${_convite ? '' : rodapeGoogle}
  `;
  _pintarBotaoInstalar();
}

/* Modo local sem autenticação — acessa QR/OCR sem depender do Supabase */
/* "Já fui liberado, conferir": relê o próprio perfil no servidor e entra se
   o gestor já tiver confirmado (22/09/2026). */
async function conferirLiberacao() {
  if (!navigator.onLine) {
    toast('Sem conexão — tente de novo com internet', 'err');
    return;
  }
  const b = $('a-btn-espera');
  if (b) {
    b.disabled = true;
    b.textContent = 'Conferindo…';
  }
  try {
    const u = await sb.auth.me();
    if (u?.confirmado_em) {
      toast('Entrada liberada! Bem-vindo 🎉');
      await onLogin(u);
      return;
    }
    toast('Ainda não foi liberado. O gestor já foi avisado.', 'err');
  } catch (e) {
    toast(
      e.status === 401 ? 'Sua conta foi desativada. Fale com o gestor.' : e.message || 'Não consegui conferir agora',
      'err'
    );
  }
  if (b) {
    b.disabled = false;
    b.textContent = '🔄 Já fui liberado, conferir';
  }
}

async function usarSemConta() {
  $('demo-banner').style.display = 'flex';
  await _esperarSegundaLeva();
  await DB.open();
  user = { id: 'local-user', email: 'local@petermann.app', nome: 'Usuário Local', role: 'admin', nucleo: 'Cristalina' };
  await carregarDadosLocais();
  showTela('app');
  switchView('inicio');
}

/* Dispara o e-mail de redefinição. O link do e-mail aponta para FRONT_URL
   (config da API) com ?reset=…&email=… — precisa ser o endereço do app. */
let _pedindoRecuperacao = false;
async function pedirRecuperacao() {
  if (_pedindoRecuperacao) return;
  const email = $('a-email').value.trim();
  if (!email) {
    toast('Informe o e-mail da conta', 'err');
    return;
  }

  _pedindoRecuperacao = true;
  const btn = $('a-btn-reset');
  if (btn) btn.disabled = true;
  setLoading(true);
  try {
    await _ensureSb();
    await sb.auth.forgot(email);
    /* Resposta genérica de propósito: dizer "e-mail não cadastrado" revelaria
       quem tem conta para qualquer um que digite endereços na tela. */
    toast('Se este e-mail tiver conta, o link chega em instantes. Verifique também o spam.');
    renderAuth('login');
  } catch (e) {
    toast('Não consegui enviar: ' + e.message, 'err');
  } finally {
    _pedindoRecuperacao = false;
    if (btn) btn.disabled = false;
    setLoading(false);
  }
}

/* Grava a senha nova com o token que veio no link (vale 1 h, uma vez). */
let _definindoSenha = false;
async function definirNovaSenha() {
  if (_definindoSenha) return;
  const nova = $('a-pass').value;
  const nova2 = $('a-pass2').value;
  if (!nova || nova.length < 8) {
    toast('A senha precisa de pelo menos 8 caracteres', 'err');
    return;
  }
  if (nova !== nova2) {
    toast('As duas senhas não são iguais', 'err');
    return;
  }

  _definindoSenha = true;
  const btn = $('a-btn-nova');
  if (btn) btn.disabled = true;
  setLoading(true);
  try {
    await _ensureSb();
    if (!_recuperacao) throw new Error('link inválido');
    await sb.auth.reset({ email: _recuperacao.email, token: _recuperacao.token, password: nova });
    /* Manda para o login: a pessoa estreia a senha nova (o servidor já
       derrubou as sessões antigas). */
    _limparUrlRecuperacao();
    sb.auth.clearLocal();
    toast('Senha alterada! Entre com ela agora.');
    showTela('auth');
    renderAuth('login');
  } catch (e) {
    /* O link vale uma hora e uma vez só — é o erro mais provável aqui. */
    toast('Não consegui alterar: ' + e.message + ' — se o link expirou, peça outro.', 'err');
  } finally {
    _definindoSenha = false;
    if (btn) btn.disabled = false;
    setLoading(false);
  }
}

async function cancelarRecuperacao() {
  _limparUrlRecuperacao();
  try {
    sb?.auth?.clearLocal();
  } catch (_) {}
  showTela('auth');
  renderAuth('login');
}

async function login() {
  const email = $('a-email').value.trim();
  const pass = $('a-pass').value;
  if (!email || !pass) {
    toast('Preencha e-mail e senha', 'err');
    return;
  }
  setLoading(true);
  try {
    await _ensureSb();
  } catch (_) {
    setLoading(false);
    toast('Sem conexão para entrar', 'err');
    return;
  }
  let logado;
  try {
    logado = await sb.auth.login({ email, password: pass });
  } catch (e) {
    setLoading(false);
    toast(e.message, 'err');
    return;
  }
  if (logado && _telaAtual !== 'app') await onLogin(logado);
  setLoading(false);
}

async function register() {
  const nome = $('a-nome')?.value.trim() || '';
  const email = $('a-email').value.trim();
  const pass = $('a-pass').value;
  if (!email || !pass) {
    toast('Preencha os campos', 'err');
    return;
  }
  if (pass.length < 8) {
    toast('Senha deve ter ao menos 8 caracteres', 'err');
    return;
  }
  setLoading(true);
  try {
    await _ensureSb();
  } catch (_) {
    setLoading(false);
    toast('Sem conexão para cadastrar', 'err');
    return;
  }
  /* A API cria o perfil e já devolve o token: entra direto, sem e-mail de
     confirmação (era exigência do Supabase, não do app). */
  let criado;
  try {
    criado = await sb.auth.register({ nome, email, password: pass, convite: _convite?.token });
  } catch (e) {
    setLoading(false);
    toast(e.message, 'err');
    return;
  }
  toast(
    _convite
      ? `Conta criada como ${PAPEL_NOME[_convite.role] || _convite.role}! Bem-vindo(a).`
      : 'Conta criada! Bem-vindo(a).'
  );
  _convite = null;
  if (criado && _telaAtual !== 'app') await onLogin(criado);
  setLoading(false);
}

async function logout() {
  try {
    if (sb) await sb.auth.logout();
  } catch (_) {}
  user = null;
  notas = [];
  repasses = [];
  equipePorId = {};
  /* Aparelho compartilhado: o que era da conta que saiu não pode sobrar na
     aba. Notas/repasses da equipe só eram refeitos no login de gestor/admin
     (colaborador herdava a lista) e o Drive seguia conectado com o token do
     anterior. O token não é revogado — só esquecido aqui. */
  notasEquipe = [];
  repassesEquipe = [];
  justificativasSino = [];
  avisosCorrecaoSino = [];
  _avisosPend.clear();
  _avisosCartaoVistos.clear();
  _histEq.dados = null;
  _histEq.em = 0;
  _devedoraUltima = [];
  try {
    localStorage.removeItem(K_DEVEDORA);
  } catch (_) {}
  driveOk = false;
  try {
    window.GDrive?.esquecer();
  } catch (_) {}
  try {
    window.FrotaPlanilha?.esquecer();
  } catch (_) {}
  try {
    window.FrotaPainel?.esquecer();
  } catch (_) {} // histórico/painel de KM da conta que saiu
  try {
    sessionStorage.removeItem('drive_auto_tentado');
  } catch (_) {}
  document.getElementById('demo-banner').style.display = 'none';
  showTela('auth');
  renderAuth('login');
}

/* ── Google Drive ────────────────────────────────────────── */
async function initDrive() {
  if (!window.GDrive?.isConfigured()) return;
  try {
    // init() restaura token do sessionStorage sem abrir nenhum popup
    driveOk = await GDrive.init();
    _driveDiag.init = driveOk ? 'ok' : 'sem token salvo / falhou';
    updateDriveBadge();
    if (driveOk && user) {
      await pullFromDrive();
      _maybeAutoConsolidarFotos(); // gestor abriu o app com Drive → organiza fotos da equipe
    }
  } catch (e) {
    console.warn('Drive init:', e.message);
  }
}

/* ── Drive sem botão (build 123) ──────────────────────────────
   Popup do Google só abre com clique, então "conectar sozinho" nunca deu
   pelo caminho antigo. O caminho novo é o login Google do Supabase com o
   escopo do Drive: gestor/admin que abre o app sem Drive é levado ao
   Google (consentimento só na primeira vez, depois é uma passagem de 2 s)
   e volta logado na MESMA conta — quem entrou por senha também, porque o
   e-mail é o mesmo — com o token do Drive na sessão.
   Uma tentativa por aba: se o usuário negar, não fica em loop; na próxima
   abertura tenta de novo. Colaborador nunca passa por aqui. */
async function _driveAutomatico() {
  if (!_ehGestorOuAdmin() || DEMO_MODE || !sb || !navigator.onLine) {
    _driveDiag.automatico = 'não é gestor/admin ou offline';
    return;
  }
  if (!window.GDrive?.isConfigured()) return;
  if (driveOk && GDrive.isConnected()) {
    _driveDiag.automatico = 'já conectado';
    return;
  }
  const K = 'drive_auto_tentado';
  try {
    if (sessionStorage.getItem(K)) {
      _driveDiag.automatico = 'já tentou nesta sessão';
      return;
    }
    sessionStorage.setItem(K, '1');
  } catch (_) {
    _driveDiag.automatico = 'sem sessionStorage';
    return;
  }
  _driveDiag.automatico = 'redirecionou ao Google';
  /* A API pede o escopo do Drive ao Google e devolve o token no retorno
     (#google_token=…); init() entrega ao GDrive. Volta logado na MESMA
     conta porque o e-mail é o mesmo. Sem Google no servidor, não sai daqui. */
  if (!(await sb.auth.googleDisponivel())) return;
  location.href = sb.auth.googleUrl({ drive: true, hint: user?.email || '' });
}

/* Ação explícita que precisa do Drive (planilha, fotos da equipe) com o
   token vencido: renova pelo popup silencioso — o clique da própria ação é
   o que permite o popup abrir, e com consentimento já dado ele fecha só. */
async function _garantirDrive() {
  if (driveOk && GDrive.isConnected()) return true;
  if (!window.GDrive?.isConfigured() || !navigator.onLine) {
    toast('Sem conexão com o Google Drive', 'err');
    return false;
  }
  try {
    await GDrive.requestAccess(true);
    driveOk = true;
    updateDriveBadge();
    return true;
  } catch (e) {
    toast('Drive: ' + (e.message || 'não conectou'), 'err');
    return false;
  }
}

function _driveDiagTexto() {
  const g = window.GDrive?.diagnostico?.() || {};
  return [
    `token do Google no retorno do login: ${_driveDiag.googleTokenNoRetorno}`,
    `setToken: ${_driveDiag.setToken}`,
    `init (restaurar da sessão): ${_driveDiag.init}`,
    `conexão automática: ${_driveDiag.automatico}`,
    `token em memória: ${g.token} (expira em ${g.expiraEm})`,
    `Google Identity: ${g.gis} · salvo na sessão: ${g.salvoNaSessao}`,
    `erro do init: ${g.erroInit}`,
    `papel: ${user?.role || '—'} · online: ${navigator.onLine} · instalado: ${matchMedia('(display-mode: standalone)').matches}`,
    `build ${APP_BUILD}`,
  ].join('\n');
}
/* Popup do Google (precisa do toque) — o caminho quando o automático falhou. */
async function conectarDriveAgora() {
  if (await _garantirDrive()) {
    toast('Drive conectado ✅');
    renderPerfil();
  } else renderPerfil();
}
/* Refaz o login pelo Google pedindo o Drive junto (token vem no retorno). */
async function reconectarDrivePeloGoogle() {
  if (!sb || !(await sb.auth.googleDisponivel())) {
    toast('Login com Google indisponível', 'err');
    return;
  }
  try {
    sessionStorage.removeItem('drive_auto_tentado');
  } catch (_) {}
  location.href = sb.auth.googleUrl({ drive: true, hint: user?.email || '' });
}

async function testarDrive() {
  setLoading(true);
  try {
    const r = await GDrive.testarConexao();
    toast(`✅ Drive OK — pasta "${r.nome}" acessível!`);
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    setLoading(false);
  }
}

/* Reorganiza o que já está no Drive no layout da pasta modelo da empresa
   ({Colaborador}/{Ano}/RDM DESPESAS CORPORATIVAS/{CATEGORIA}/{01 jan}).
   Só move arquivo — não apaga nada, e rodar de novo é inofensivo. */
async function migrarPastasDrive() {
  if (!(await _garantirDrive())) return;
  if (
    !(await pedirConfirmacao(
      'Reorganizar as fotos já enviadas no padrão de pastas da empresa?\n\n' +
        'Os arquivos são movidos, nunca apagados. As pastas antigas ficam onde estão, vazias.'
    ))
  )
    return;

  setLoading(true);
  try {
    /* mapa id → nome oficial: é ele que funde as pastas antigas de um mesmo
       colaborador (ex.: "cleitonjussara", do tempo em que o nome não estava
       preenchido, e "cleiton"). O gestor enxerga todos; quem não enxerga fica
       só com o próprio, e as pastas dos outros seguem intactas. */
    const nomePorUserId = {};
    if (sb && !DEMO_MODE) {
      const collabs = await sb.colaboradores.list().catch(() => []);
      (collabs || []).forEach((c) => {
        if (c.nome) nomePorUserId[c.id] = c.nome;
      });
    }
    if (user.nome) nomePorUserId[user.id] = user.nome; // o próprio perfil manda

    /* As notas de verdade: a migração usa elas em vez do appProperties, que
       pode ter sido gravado incompleto por um envio antigo. Locais primeiro,
       servidor por cima (o gestor enxerga a equipe toda). */
    const notaPorId = {};
    notas.forEach((n) => {
      notaPorId[n.id] = n;
    });
    if (sb && !DEMO_MODE) {
      const data = await sb.notas.list({ fields: 'id,user_id,tipo,subtipo,mes,ano,data' }).catch(() => []);
      (data || []).forEach((n) => {
        notaPorId[n.id] = n;
      });
    }

    const r = await GDrive.migrarParaModeloPadrao({
      nomePorUserId,
      notaPorId,
      onProgress: (feitos, total) => setLoading(true, `Movendo ${feitos}/${total}…`),
    });
    const extra = r.metaCorrigidos ? `, ${r.metaCorrigidos} com dados corrigidos` : '';
    if (!r.total) toast('Nenhuma foto encontrada no Drive');
    else if (r.falhas) toast(`${r.movidos} movidas, ${r.falhas} falharam — veja o console`, 'err');
    else toast(`✅ ${r.movidos} movidas${extra}, ${r.jaOk} já no lugar`);
    if (r.erros.length) console.warn('Migração Drive — falhas:', r.erros);
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    setLoading(false);
  }
}

async function pullFromDrive() {
  if (!driveOk || !user) return;
  /* Com Supabase no ar, o Drive é só cópia de segurança: aparelho novo
     recebe tudo pelo pullIncremental (last_sync começa em 1970). Repor a
     partir do Drive aqui só serviria para ressuscitar o que foi apagado
     definitivamente — o Storage e o banco não têm mais, o Drive ainda tem. */
  if (sb && !DEMO_MODE) return;
  try {
    const remote = await GDrive.loadNotas(user.id);
    if (!remote) return;
    await DB.upsertFromDrive('notas', remote.notas);
    await DB.upsertFromDrive('repasses', remote.repasses);
    await carregarDadosLocais();
    if (viewAtual === 'inicio') renderInicio(); // 04/12/2026: o Início também (ver o ouvinte de 'db-synced')
    if (viewAtual === 'home') renderHome();
    if (viewAtual === 'notas') renderNotas();
    if (viewAtual === 'lixeira') renderNotasApagadas();
    if (viewAtual === 'saldo') renderSaldo();
  } catch (e) {
    console.warn('Drive pull:', e.message);
  }
}

async function syncToDrive() {
  if (!driveOk || !user || !GDrive.isConnected()) return;
  syncBadge(true);
  try {
    const [notasParaDrive, repassesParaDrive] = await Promise.all([
      DB.getNotasUser(user.id, true),
      DB.getRepassesUser(user.id, true),
    ]);
    await GDrive.syncNotas(user.id, notasParaDrive, repassesParaDrive);
  } catch (e) {
    console.error('Drive sync:', e.message);
    toast('Drive: ' + e.message, 'err');
    if (!GDrive.isConnected()) {
      driveOk = false;
      updateDriveBadge();
    }
  } finally {
    syncBadge(false);
  }
}

function updateDriveBadge() {
  const badge = $('drive-badge');
  if (!badge) return;
  if (!window.GDrive?.isConfigured() || !_ehGestorOuAdmin()) {
    badge.style.display = 'none';
    return;
  }
  badge.style.display = 'flex';
  const ok = driveOk && GDrive.isConnected();
  const min = ok ? GDrive.minutosRestantes() : 0;
  $('drive-dot').style.background = ok ? '#74C69D' : '#94A3B8';
  $('drive-txt').textContent = ok ? `Drive (${min}min)` : 'Drive';
  badge.title = ok ? `Drive conectado — sessão expira em ${min} min` : 'Drive desconectado — clique para conectar';
}

/* ── Navegação ───────────────────────────────────────────── */
/* ── Puxar para atualizar (21/09/2026, reunião) ─────────────────
   Com a tela no topo, arrastar o dedo para baixo mostra "solte para
   atualizar"; soltando, sincroniza com o servidor, recarrega os dados
   locais, procura versão nova do app e redesenha a tela atual. */
function _instalarPuxarParaAtualizar() {
  const el = $('app-content');
  if (!el || el.dataset.ptr) return;
  el.dataset.ptr = '1';
  const ind = document.createElement('div');
  ind.id = 'ptr-indicador';
  ind.innerHTML = '<span class="ptr-seta">↓</span><span class="ptr-txt">Puxe para atualizar</span>';
  el.parentNode.insertBefore(ind, el);
  const LIMIAR = 72;
  let y0 = null,
    dy = 0,
    ocupado = false;
  el.addEventListener(
    'touchstart',
    (e) => {
      /* 04/12/2026 (verificação de 30/11, defeito 14): a mesma regra da atualização automática — em Documentos (assinatura,
         selfie, código), no rascunho do custo da folha, na revisão ou com formulário aberto o gesto redesenhava a tela e
         apagava o que estava sendo feito */
      if (
        ocupado ||
        el.scrollTop > 0 ||
        document.querySelector('.modal-overlay.open, .modal-overlay[style*="flex"]') ||
        !_momentoBomParaRecarregar()
      ) {
        y0 = null;
        return;
      }
      y0 = e.touches[0].clientY;
      dy = 0;
    },
    { passive: true }
  );
  el.addEventListener(
    'touchmove',
    (e) => {
      if (y0 === null) return;
      dy = e.touches[0].clientY - y0;
      if (dy <= 0 || el.scrollTop > 0) {
        ind.style.height = '0px';
        return;
      }
      const h = Math.min(dy * 0.55, 90);
      ind.style.height = h + 'px';
      ind.classList.toggle('pronto', dy > LIMIAR);
      ind.querySelector('.ptr-txt').textContent = dy > LIMIAR ? 'Solte para atualizar' : 'Puxe para atualizar';
    },
    { passive: true }
  );
  const soltar = async () => {
    if (y0 === null) return;
    const puxou = dy > LIMIAR;
    y0 = null;
    if (!puxou) {
      ind.style.height = '0px';
      ind.classList.remove('pronto');
      return;
    }
    ocupado = true;
    ind.classList.add('girando');
    ind.style.height = '54px';
    ind.querySelector('.ptr-txt').textContent = 'Atualizando…';
    try {
      if (sb && user && navigator.onLine) {
        await DB.sync(sb, user.id);
      }
      await carregarDadosLocais();
      navigator.serviceWorker
        ?.getRegistration?.()
        .then((r) => r?.update())
        .catch(() => {});
      verificarVersao().catch(() => {});
      switchView(viewAtual);
      toast(
        navigator.onLine ? 'Atualizado ✅' : 'Sem internet — mostrando o que está no aparelho',
        navigator.onLine ? 'ok' : 'err'
      );
    } catch (e) {
      toast('Não atualizou: ' + (e.message || 'erro'), 'err');
    } finally {
      ind.classList.remove('girando', 'pronto');
      ind.style.height = '0px';
      ind.querySelector('.ptr-txt').textContent = 'Puxe para atualizar';
      ocupado = false;
    }
  };
  el.addEventListener('touchend', soltar, { passive: true });
  el.addEventListener('touchcancel', soltar, { passive: true });
}

/* ═══════════════════════════════════════════════════════════
   NOTIFICAÇÕES NO APP (reunião de 21/09/2026)
   • gestor/admin: pedidos de repasse PENDENTES (kind=requested, sem
     atendido_em) de toda a equipe — botão "Marcar como pago" chama
     PATCH /repasses/{id}/atendido; o servidor cria o repasse recebido.
   • colaborador: os SEUS pedidos que o gestor marcou como pagos e você
     ainda não viu (ids "vistos" ficam no aparelho).
   O número aparece no sininho do topo e no ícone do app (Badging API:
   Android direto; iOS só com o app instalado na tela inicial).
═══════════════════════════════════════════════════════════ */
let repassesRecusados = []; // 18/11/2026: pedidos PRÓPRIOS recusados pela gestão (do store local), para o sino
let repassesEquipe = []; // gestor/admin/contabilidade: repasses de todos (do store local)
const K_NOTIF_VISTOS = 'notif_vistos_v1';
function _notifVistos() {
  try {
    return new Set(JSON.parse(localStorage.getItem(K_NOTIF_VISTOS) || '[]'));
  } catch (_) {
    return new Set();
  }
}
function _notifMarcarVistos(ids) {
  try {
    const s = _notifVistos();
    ids.forEach((i) => s.add(i));
    localStorage.setItem(K_NOTIF_VISTOS, JSON.stringify([...s].slice(-300)));
  } catch (_) {}
}
function _repassePendente(r) {
  return _repasseEhPedido(r) && !r.atendido_em && !r.deleted;
}

/* Pedido de justificativa (19/10/2026, pedido do Paulo). Diferente do resto do sino, isto NÃO sai do banco local: vem
   do servidor (GET /justificativas/sino), pronto para quem está logado — colaborador: pedidos abertos para ele;
   gestor/admin: respostas dos pedidos que ele fez e ainda não deu "OK, vi". Sem rede, fica o que já veio. */
let justificativasSino = [];
const _just = (id) => justificativasSino.find((j) => j.id === id);
/* Aviso para corrigir nota (24/10/2026): vem do servidor, como a justificativa. Colaborador: avisos abertos dele
   (GET /avisos-correcao/sino). Gestor/admin: o último aviso de cada nota do quadro "O que falta corrigir" (_avisosPend). */
let avisosCorrecaoSino = [];
const _avisosPend = new Map(); // nota_id → último aviso (só enquanto o quadro de pendências está aberto)

/* lista de notificações do usuário atual */
function _notificacoes() {
  if (!user) return [];
  const out = [];
  const vistos = _notifVistos();
  /* o pedido do gestor vem primeiro: é o que o colaborador precisa responder */
  justificativasSino.forEach((j) => {
    if (j.status === 'pendente' && j.colaborador_id === user.id) {
      out.push({
        id: 'just:' + j.id,
        tipo: 'justificativa',
        just: j,
        titulo: `${j.pedido_por_nome || 'A gestão'} pediu uma justificativa`,
        sub: `${j.motivo}${j.mensagem ? ' — ' + j.mensagem : ''} · pedido ${_quandoJust(j.pedido_em)}`,
      });
    } else if (j.status === 'respondida' && !j.visto_em && _ehGestorOuAdmin()) {
      // o servidor já separou o que é seu (ou da gestão, se quem pediu saiu)
      out.push({
        id: 'just:' + j.id,
        tipo: 'justresp',
        just: j,
        titulo: `${j.colaborador_nome || 'O colaborador'} respondeu a justificativa`,
        sub: `${j.motivo} — “${_resumirTexto(j.resposta, 140)}”`,
      });
    }
  });
  /* Aviso para corrigir nota (24/10/2026): o gestor pediu pelo quadro "O que falta corrigir". Some sozinho quando a nota
     deixa de ter pendência (o app confere com a cópia local — só ESCONDE, nada é gravado) ou com "OK, vi". */
  const avisoPorNota = new Map(); // só os da conta de agora (sessão que caiu por 401 não vaza para a próxima) e UM por nota: o mais novo
  avisosCorrecaoSino
    .filter((a) => a.colaborador_id === user.id && !a.visto_em)
    .forEach((a) => {
      const atual = avisoPorNota.get(a.nota_id);
      if (!atual || String(a.avisado_em) > String(atual.avisado_em)) avisoPorNota.set(a.nota_id, a);
    });
  avisoPorNota.forEach((a) => {
    const n = _notaPorId(a.nota_id);
    /* motivo de foto (📸, 07/11/2026) o app não detecta: vale até a nota ser alterada depois do aviso */
    const deFoto = (a.motivos || []).filter(_ehMotivoManual); // 📸 e, desde 07/11/2026, os do botão 📣 (💲 📅 🔀 📝)
    const fotoAberta = deFoto.length && !(n && _notaAlteradaDepois(n, a.avisado_em));
    const faltam = [
      ...(fotoAberta ? deFoto : []),
      ...(n ? _motivosDaNota(n) : (a.motivos || []).filter((m) => !_ehMotivoManual(m))),
    ];
    if (n && (n.deleted || !faltam.length)) return;
    out.push({
      id: 'corr:' + a.id,
      tipo: 'correcao',
      aviso: a,
      notaId: a.nota_id,
      titulo: `${a.pedido_por_nome || 'A gestão'} pede para corrigir uma nota`,
      sub: `${a.nota_titulo || 'Nota'}${a.nota_data ? ' · ' + fmtDataBR(a.nota_data) : ''}${Number(a.nota_valor) > 0 ? ' · ' + brl(a.nota_valor) : ''} — falta: ${faltam.join(', ')}${a.mensagem ? ' · “' + _resumirTexto(a.mensagem, 160) + '”' : ''} · avisado ${_quandoJust(a.avisado_em)}`,
    });
  });
  if (_ehGestorOuAdmin()) {
    repassesEquipe
      .filter(_repassePendente)
      .sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')))
      .forEach((r) =>
        out.push({
          id: r.id,
          tipo: 'pedido',
          rep: r,
          titulo: `${equipePorId[r.user_id]?.nome || 'Colaborador'} pediu ${brl(r.valor)} (${r.tipo})`,
          sub: `${fmtDataBR(r.data)}${r.descricao ? ' · ' + r.descricao : ''}`,
        })
      );
  }
  /* 07/10/2026: colaborador registrou o recebimento de repasse/recarga —
     o gestor é avisado (dispensável com "OK, vi"). */
  if (_ehGestorOuAdmin()) {
    const lim14 = Date.now() - 14 * 86400_000;
    repassesEquipe
      .filter(
        (r) =>
          !r.deleted &&
          !_repasseEhPedido(r) &&
          !r.pedido_id &&
          r.user_id !== user.id &&
          r.created_by === r.user_id &&
          !vistos.has(r.id) &&
          new Date(r.created_at || r.data).getTime() > lim14
      )
      .forEach((r) =>
        out.push({
          id: r.id,
          tipo: 'recebido',
          rep: r,
          titulo: `${equipePorId[r.user_id]?.nome || 'Colaborador'} registrou ${r.destino === 'recarga' ? 'recarga do cartão' : 'repasse'} recebido de ${brl(r.valor)} (${r.tipo})`,
          sub: `${fmtDataBR(r.data)}${r.descricao ? ' · ' + r.descricao : ''}`,
        })
      );
  }
  /* Cadastro novo aguardando liberação (22/09/2026). Não é dispensável: some
     quando o gestor confirma ou recusa. */
  if (_ehGestorOuAdmin()) {
    const VIA = { convite: 'pelo link de convite', google: 'entrando com o Google', livre: 'pelo cadastro do app' };
    Object.values(equipePorId)
      .filter((c) => c && c.ativo !== false && 'confirmado_em' in c && !c.confirmado_em)
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
      .forEach((c) =>
        out.push({
          id: 'novo:' + c.id,
          tipo: 'novo',
          userId: c.id,
          titulo: `${c.nome || c.email} se cadastrou e aguarda liberação`,
          sub: `${c.email || ''} · ${VIA[c.criado_via] || 'pelo app'}${c.created_at ? ' em ' + fmtDataBR(String(c.created_at).slice(0, 10)) : ''} · papel: ${PAPEL_NOME[c.role] || c.role || 'colaborador'}`,
        })
      );
  }
  /* Foto em branco (21/10/2026): o colaborador enviou uma nota cujo anexo é papel liso, sem nenhum dado. O servidor
     marca e manda push; aqui o aviso fica no sino até o "OK, vi" (a pendência "foto em branco" na faixa do Início
     continua até a foto ser trocada). Só notas de OUTRAS pessoas dos últimos 30 dias — a nota própria já foi barrada
     na tela, e as mais antigas ficam só na faixa. Marcadas pelo mutirão (artisan fotos:em-branco) entram igual. */
  if (_ehGestorOuAdmin()) {
    const limBr = Date.now() - 30 * 86400_000;
    const jaVista = new Set();
    notasEquipe.concat(notas).forEach((n) => {
      if (!n || n.deleted || !_fotoMarcadaEmBranco(n) || jaVista.has(n.id)) return;
      jaVista.add(n.id);
      const id = 'branco:' + n.id;
      if (n.user_id === user.id || vistos.has(id) || new Date(n.data).getTime() < limBr) return;
      out.push({
        id,
        tipo: 'fotobranca',
        notaId: n.id,
        titulo: `${n.user_nome || _rotuloProprietario(n)} enviou uma nota com a foto em branco`,
        sub: `${n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa')} · ${n.tipo}${n.subtipo ? ' · ' + n.subtipo : ''} · ${fmtDataBR(n.data)} · ${Number(n.valor) > 0 ? brl(n.valor) : 'sem valor'} — a foto não mostra nenhum dado de nota.`,
      });
    });
  }
  /* Nota duplicada (08/11/2026, pedido do Cleiton): o app só pergunta "Lançar assim mesmo?" e a nota entra; o servidor
     manda push à gestão (DuplicataNota). Aqui o aviso fica no sino até o "OK, vi" — mesma regra das listas
     (_mapaDuplicatas), sobre as notas da equipe e as próprias. Aparece a nota MAIS NOVA do par, lançada nos últimos 30 dias
     por outra pessoa (a que o próprio gestor lançou ele já viu na tela). Nada é apagado nem marcado. */
  if (_ehGestorOuAdmin()) {
    const limDup = Date.now() - 30 * 86400_000;
    const quando = (n) => new Date(n.created_at || n.data).getTime() || 0;
    const todas = notasEquipe.concat(notas);
    _mapaDuplicatas(todas).forEach(({ nota: outra, motivo }, id) => {
      const n = _notaPorId(id);
      if (!n || !outra) return;
      if (quando(n) < quando(outra) || (quando(n) === quando(outra) && String(n.id) < String(outra.id))) return; // só a mais nova
      const nid = 'dup:' + n.id;
      if ((n.created_by || n.user_id) === user.id || vistos.has(nid) || quando(n) < limDup) return;
      const quemOutra = outra.user_id
        ? outra.user_id === n.user_id
          ? 'a mesma pessoa'
          : outra.user_nome || equipePorId[outra.user_id]?.nome || 'outro colaborador'
        : 'Faturamento';
      out.push({
        id: nid,
        tipo: 'duplicada',
        notaId: n.id,
        outraId: outra.id,
        titulo: `${n.user_nome || _rotuloProprietario(n)} lançou uma nota que já existe`,
        sub: `${n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa')} · ${n.tipo} · ${fmtDataBR(n.data)} · ${Number(n.valor) > 0 ? brl(n.valor) : 'sem valor'} — ${_MOTIVO_DUP[motivo] || 'parece repetida'}; já lançada por ${quemOutra}.`,
      });
    });
  }
  /* Cartão corporativo acabando (24/09/2026): quem recarrega é o gestor, e
     sem saldo o colaborador passa a pagar do bolso. O id carrega a faixa de
     centenas, então o aviso volta se o saldo cair mais (ou for dispensado e
     cair de novo). 26/09/2026: também é dispensável — "Fechar" some com ela
     até o saldo mudar de faixa. */
  if (_ehGestorOuAdmin()) {
    _equipeCartaoBaixo().forEach((c) => {
      const id = `cartao:${c.id}:${Math.floor(c.saldo / 100)}`;
      if (vistos.has(id)) return;
      out.push({
        id,
        tipo: 'cartao',
        userId: c.id,
        nome: c.nome,
        titulo: `💳 Cartão de ${c.nome} com ${brl(c.saldo)}`,
        sub: `Abaixo de ${brl(CARTAO_SALDO_MINIMO)} — faça a recarga antes que ele passe a pagar do bolso.`,
      });
    });
  }
  /* Saldo devedor acima do limite (22/09/2026): a empresa deve mais de
     R$ 1.500 a alguém. O id carrega a faixa do valor (centenas), então o
     aviso volta se a dívida crescer depois de dispensado. */
  if (_ehGestorOuAdmin()) {
    _equipeDevedora().forEach((c) => {
      /* 25/10/2026 (Cleiton): enquanto estiver acima do limite a notificação TEM que aparecer — não some mais com "OK, vi". */
      const id = `devedor:${c.id}:${Math.floor(c.valor / 100)}`;
      out.push({
        id,
        tipo: 'devedor',
        userId: c.id,
        titulo: `${c.nome}: RDM a receber de ${brl(c.valor)}`,
        sub: `Acima do limite de ${brl(LIMITE_DEVEDOR)} em RDM — gastos sem repasse acumulados até ${MESES[filMes - 1]}/${filAno}${Math.abs(c.total - c.valor) >= 1 ? ` (com RDA, ${brl(c.total)} no total)` : ''}.`,
      });
    });
  }
  const lim = Date.now() - 30 * 86400_000;
  /* 18/11/2026: pedido recusado pela gestão. O push só chega a quem ligou o aviso no celular; aqui fica no sino até o
     "OK, vi" ou 30 dias. A recusa vem na sincronização normal (deleted + recusado_em), então funciona sem internet. */
  repassesRecusados
    .filter(
      (r) =>
        r.user_id === user.id &&
        r.recusado_em &&
        !vistos.has('recusa:' + r.id) &&
        new Date(String(r.recusado_em).replace(' ', 'T')).getTime() > lim
    )
    .sort((a, b) => String(b.recusado_em).localeCompare(String(a.recusado_em)))
    .forEach((r) => {
      out.push({
        id: 'recusa:' + r.id,
        tipo: 'recusado',
        rep: r,
        titulo: `Seu pedido de ${brl(r.valor)} (${r.tipo}) foi recusado`,
        sub: `Pedido de ${fmtDataBR(r.data)}${r.descricao ? ' · ' + r.descricao : ''} · recusado ${r.recusado_por_nome ? 'por ' + r.recusado_por_nome : 'pela gestão'} ${_quandoJust(String(r.recusado_em).replace(' ', 'T'))}`,
        motivo: r.motivo_recusa || '',
      });
    });
  repasses
    .filter((r) => _repasseEhPedido(r) && r.atendido_em && !vistos.has(r.id) && new Date(r.atendido_em).getTime() > lim)
    .forEach((r) =>
      out.push({
        id: r.id,
        tipo: 'atendido',
        rep: r,
        titulo: `Seu pedido de ${brl(r.valor)} (${r.tipo}) foi pago ✅`,
        sub: `Pedido de ${fmtDataBR(r.data)} · pago em ${fmtDataBR(String(r.atendido_em).slice(0, 10))}. O repasse recebido já foi registrado para você.`,
      })
    );
  /* 01/12/2026: domínio do app perto de vencer (js/dominio.js) — vem primeiro, porque sem ele ninguém entra. */
  const dom = globalThis.DominioApp?.itemSino(vistos);
  if (dom) out.unshift(dom);
  return out;
}
function fmtDataBR(d) {
  const s = String(d || '').slice(0, 10);
  const [a, m, dd] = s.split('-');
  return dd ? `${dd}/${m}/${a}` : s;
}

/* "hoje 14:30" / "ontem 09:10" / "17/10 08:00" — sempre no horário de Brasília */
function _quandoJust(iso) {
  if (!iso) return '';
  const hora = FusoBR.hora(iso, { hour: '2-digit', minute: '2-digit' });
  const dia = FusoBR.hojeISO(iso),
    hoje = FusoBR.hojeISO(new Date()),
    ontem = FusoBR.hojeISO(new Date(Date.now() - 86400_000));
  if (dia === hoje) return `hoje ${hora}`;
  if (dia === ontem) return `ontem ${hora}`;
  return `${FusoBR.data(iso, { day: '2-digit', month: '2-digit' })} ${hora}`;
}
function _resumirTexto(t, max) {
  const s = String(t || '')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/* Busca as justificativas do sino no servidor. Nunca rejeita e nunca é esperada por quem só quer repintar o sino:
   atualizarNotificacoes() roda no fim do registro de repasse/recarga, que é local e não pode ficar presa à rede
   (campo, sinal ruim — a revisão de 19/10/2026 pegou isso). Uma busca por vez; resposta de outra conta é descartada. */
let _justBuscando = null;
function _buscarJustificativas() {
  if (!(sb?.justificativas && user && !DEMO_MODE && navigator.onLine) || _ehContabilidade())
    return Promise.resolve(false);
  if (_justBuscando) return _justBuscando;
  const uid = user.id;
  _justBuscando = sb.justificativas
    .sino()
    .then((l) => {
      if (user?.id !== uid) return false;
      justificativasSino = l || [];
      return true;
    })
    .catch(() => false) // offline, API ainda sem a rota: fica a lista anterior
    .finally(() => {
      _justBuscando = null;
    });
  return _justBuscando;
}

/* Avisos de correção do colaborador (24/10/2026): mesma regra da busca acima — nunca rejeita, uma por vez, resposta de
   outra conta é descartada. Gestor/admin não recebem aviso (o servidor devolve vazio), então nem pergunta. */
let _corrBuscando = null;
function _buscarAvisosCorrecao() {
  if (!user || _ehContabilidade() || _ehGestorOuAdmin()) {
    avisosCorrecaoSino = [];
    return Promise.resolve(false);
  } // não é de quem está aqui: nada fica na memória
  if (!(sb?.avisosCorrecao && !DEMO_MODE && navigator.onLine)) return Promise.resolve(false);
  if (_corrBuscando) return _corrBuscando;
  const uid = user.id;
  _corrBuscando = sb.avisosCorrecao
    .sino()
    .then((l) => {
      if (user?.id !== uid) return false;
      avisosCorrecaoSino = l || [];
      return true;
    })
    .catch(() => false) // offline, API ainda sem a rota: fica a lista anterior
    .finally(() => {
      _corrBuscando = null;
    });
  return _corrBuscando;
}

async function _pintarSino() {
  const n = _notificacoes().length;
  const sino = $('hdr-sino'),
    num = $('hdr-sino-num');
  if (sino) {
    sino.style.display = user ? '' : 'none';
    sino.classList.toggle('tem', n > 0);
  }
  if (num) {
    num.textContent = n > 99 ? '99+' : String(n);
    num.style.display = n ? '' : 'none';
  }
  try {
    // número no ícone do app (só com o app instalado)
    if (n > 0 && navigator.setAppBadge) await navigator.setAppBadge(n);
    else if (navigator.clearAppBadge) await navigator.clearAppBadge();
  } catch (_) {}
  return n;
}

/* esperarJust: só quem precisa da lista de justificativas ATUAL logo em seguida (abrir o sino, depois de responder) espera a rede. */
async function atualizarNotificacoes({ esperarJust = false } = {}) {
  /* o sino só traz pedido de repasse, cadastro novo e cartão baixo: nada disso é do Contador */
  if (_ehContabilidade()) {
    const s = $('hdr-sino');
    if (s) s.style.display = 'none';
    return 0;
  }
  if (_veEquipe() && !DEMO_MODE) {
    try {
      repassesEquipe = await DB.getRepassesTodos();
    } catch (_) {
      repassesEquipe = [];
    }
  }
  if (user && !DEMO_MODE) {
    try {
      repassesRecusados = (await DB.getRepassesUser(user.id, true)).filter(
        (r) => r.deleted && r.recusado_em && _repasseEhPedido(r)
      );
    } catch (_) {
      repassesRecusados = [];
    }
  }
  /* Justificativas (19/10/2026): vêm do servidor. Em segundo plano; quando chegam, o número do sino é repintado. */
  const busca = Promise.all([_buscarJustificativas(), _buscarAvisosCorrecao(), globalThis.DominioApp?.buscar()]).then(
    (r) => r.some(Boolean)
  );
  if (esperarJust) await busca;
  else
    busca.then((mudou) => {
      if (mudou) _pintarSino();
    });
  return _pintarSino();
}

/* filtro = 'pedido' (Lote 1, 17/11/2026): o atalho "N pedidos de repasse" do menu, a faixa da tela Repasses e recargas
   abrem só os pedidos, com o total — sem cartão baixo, duplicadas etc. Depois de pagar, o sino volta no mesmo filtro. */
let _sinoFiltro = null;
function abrirNotificacoes(filtro) {
  _sinoFiltro = typeof filtro === 'string' ? filtro : null;
  const todos = _notificacoes();
  const itens = _sinoFiltro ? todos.filter((it) => it.tipo === _sinoFiltro) : todos;
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'notif-overlay';
  const html = itens.length
    ? itens
        .map(
          (it) => `
    <div class="notif-item ${it.tipo}">
      <div class="notif-ico">${it.tipo === 'recusado' ? '🚫' : it.tipo === 'justificativa' ? '📝' : it.tipo === 'correcao' ? '✏️' : it.tipo === 'justresp' ? '💬' : it.tipo === 'pedido' || it.tipo === 'recebido' ? '💸' : it.tipo === 'devedor' ? '⚠️' : it.tipo === 'novo' ? '🙋' : it.tipo === 'cartao' ? '💳' : it.tipo === 'fotobranca' ? '📷' : it.tipo === 'duplicada' ? '🔁' : it.tipo === 'dominio' ? '🌐' : '✅'}</div>
      <div class="notif-txt">
        <div class="notif-tit">${esc(it.titulo)}</div>
        <div class="notif-sub">${esc(it.sub)}</div>
        ${
          it.tipo === 'recusado'
            ? `${it.motivo ? `<div class="notif-sub notif-motivo">Motivo: “${esc(it.motivo)}”</div>` : ''}<div class="notif-acoes">
          <button class="btn btn-sm btn-outline" onclick="document.getElementById('notif-overlay')?.remove(); abrirFormRepasse('requested', null, null, _usaCartao() ? 'carteira' : null)">💸 Pedir de novo</button>
          <button class="btn btn-sm btn-outline" data-notif="${_at(it.id)}" onclick="dispensarNotificacao(this.dataset.notif)">OK, vi</button>
        </div>`
            : it.tipo === 'correcao'
              ? `<div class="notif-acoes">
          <button class="btn btn-sm btn-primary" data-nota="${_at(it.notaId)}" onclick="corrigirPeloAviso(this.dataset.nota)">✏️ Corrigir a nota</button>
          ${(() => {
            const nn = _notaPorId(it.notaId);
            return nn && (nn.foto_path || nn.foto_local)
              ? `<button class="btn btn-sm btn-outline" data-nota="${_at(it.notaId)}" onclick="document.getElementById('notif-overlay')?.remove(); verFoto(this.dataset.nota)">📎 Ver anexo</button>`
              : '';
          })()}
          <button class="btn btn-sm btn-outline" data-aviso="${_at(it.aviso.id)}" onclick="dispensarAvisoCorrecao(this.dataset.aviso, this)">OK, vi</button>
        </div>`
              : it.tipo === 'justificativa'
                ? `<div class="notif-acoes">
          <button class="btn btn-sm btn-primary" data-just="${_at(it.just.id)}" onclick="responderJustificativa(this.dataset.just)">✍️ Responder</button>
        </div>`
                : it.tipo === 'justresp'
                  ? `<div class="notif-acoes">
          <button class="btn btn-sm btn-primary" data-just="${_at(it.just.id)}" onclick="verRespostaJustificativa(this.dataset.just)">💬 Ler resposta</button>
          <button class="btn btn-sm btn-outline" data-just="${_at(it.just.id)}" onclick="dispensarJustificativa(this.dataset.just, this)">OK, vi</button>
        </div>`
                  : it.tipo === 'fotobranca'
                    ? `<div class="notif-acoes">
          <button class="btn btn-sm btn-primary" data-nota="${_at(it.notaId)}" onclick="document.getElementById('notif-overlay')?.remove(); verFoto(this.dataset.nota)">📎 Ver foto</button>
          <button class="btn btn-sm btn-outline" data-nota="${_at(it.notaId)}" onclick="document.getElementById('notif-overlay')?.remove(); editarNota(this.dataset.nota)">✏️ Corrigir a nota</button>
          <button class="btn btn-sm btn-outline" data-notif="${_at(it.id)}" onclick="dispensarNotificacao(this.dataset.notif)">OK, vi</button>
        </div>`
                    : it.tipo === 'duplicada'
                      ? `<div class="notif-acoes">
          <button class="btn btn-sm btn-primary" data-nota="${_at(it.notaId)}" onclick="document.getElementById('notif-overlay')?.remove(); editarNota(this.dataset.nota)">📄 Abrir a nota nova</button>
          <button class="btn btn-sm btn-outline" data-nota="${_at(it.outraId)}" onclick="document.getElementById('notif-overlay')?.remove(); editarNota(this.dataset.nota)">📄 Ver a que já existia</button>
          <button class="btn btn-sm btn-outline" data-notif="${_at(it.id)}" onclick="dispensarNotificacao(this.dataset.notif)">OK, vi</button>
        </div>`
                      : it.tipo === 'dominio'
                        ? `<div class="notif-acoes">
          <button class="btn btn-sm btn-primary" onclick="DominioApp.copiar()">📋 Copiar mensagem para o TI</button>
          <button class="btn btn-sm btn-outline" data-notif="${_at(it.id)}" onclick="dispensarNotificacao(this.dataset.notif)">OK, vi</button>
        </div>`
                        : it.tipo === 'cartao'
                          ? `<div class="notif-acoes">
          <button class="btn btn-sm btn-primary" data-uid="${_at(it.userId)}" data-nome="${_at((it.nome || '').replace(/'/g, ''))}" onclick="const d=this.dataset; document.getElementById('notif-overlay')?.remove(); abrirFormRepasse('received', null, { id: d.uid, nome: d.nome }, 'recarga')">💳 Registrar recarga</button>
          ${_veEquipe() ? `<button class="btn btn-sm btn-outline" data-uid="${_at(it.userId)}" onclick="const u=this.dataset.uid; document.getElementById('notif-overlay')?.remove(); switchView('equipe'); setTimeout(() => Gestor.abrir(u), 400)">👤 Ver colaborador</button>` : ''}
          <button class="btn btn-sm btn-outline" data-notif="${_at(it.id)}" onclick="dispensarNotificacao(this.dataset.notif)">Fechar</button>
        </div>`
                          : it.tipo === 'novo'
                            ? `<div class="notif-acoes">
          <button class="btn btn-sm btn-primary" data-uid="${_at(it.userId)}" onclick="confirmarEntrada(this.dataset.uid, true, this)">✅ Confirmar entrada</button>
          <button class="btn btn-sm btn-danger-outline" data-uid="${_at(it.userId)}" onclick="confirmarEntrada(this.dataset.uid, false, this)">🚫 Recusar</button>
        </div>`
                            : it.tipo === 'devedor'
                              ? `<div class="notif-acoes">
          ${_veEquipe() ? `<button class="btn btn-sm btn-primary" data-uid="${_at(it.userId)}" onclick="const u=this.dataset.uid; document.getElementById('notif-overlay')?.remove(); switchView('equipe'); setTimeout(() => Gestor.abrir(u), 400)">👤 Ver colaborador</button>` : ''}
        </div>`
                              : it.tipo === 'pedido'
                                ? `<div class="notif-acoes">
          <div class="notif-sub notif-pedido-dica">Ao marcar como pago, o valor já entra no saldo — não precisa lançar de novo.</div>
          <button class="btn btn-sm btn-primary" data-pedido="${_at(it.id)}" onclick="abrirModalAtenderPedido(this.dataset.pedido, true)">✔ Paguei — já lança ${esc(brl(it.rep.valor))}</button>
          ${_veEquipe() ? `<button class="btn btn-sm btn-outline" data-uid="${_at(it.rep.user_id)}" onclick="const u=this.dataset.uid; document.getElementById('notif-overlay')?.remove(); switchView('equipe'); setTimeout(() => Gestor.abrir(u), 400)">👤 Ver colaborador</button>` : ''}
        </div>`
                                : `<div class="notif-acoes"><button class="btn btn-sm btn-outline" data-notif="${_at(it.id)}" onclick="dispensarNotificacao(this.dataset.notif, this)">OK, vi</button></div>`
        }
      </div>
    </div>`
        )
        .join('')
    : '<div class="empty-state" style="padding:24px 8px">Nenhuma notificação. 🎉</div>';
  ov.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()">
      <div class="modal-hd"><h3>${
        _sinoFiltro === 'pedido'
          ? `💸 Pedidos de repasse (${itens.length})${itens.length ? ' · ' + esc(brl(itens.reduce((t, it) => t + (Number(it.rep?.valor) || 0), 0))) : ''}`
          : `🔔 Notificações${itens.length ? ` (${itens.length})` : ''}`
      }</h3><button class="btn-close-modal" onclick="this.closest('.modal-overlay').remove()">✕</button></div>
      <div class="modal-bd" style="max-height:72vh;overflow:auto">${
        _sinoFiltro
          ? todos.length > itens.length
            ? `<button type="button" class="btn btn-sm btn-outline" style="margin:0 0 10px" onclick="document.getElementById('notif-overlay')?.remove(); abrirNotificacoes()">🔔 Ver todas as notificações (${todos.length})</button>`
            : ''
          : `<div id="sino-push"></div>${_ehGestorOuAdmin() ? '<div id="sino-push-equipe"></div>' : ''}`
      }${html}</div>
      ${itens.some((i) => i.tipo === 'atendido') ? `<div class="modal-ft"><button class="btn btn-outline" onclick="dispensarTodasNotificacoes()">Marcar todas como vistas</button></div>` : ''}
    </div>`;
  ov.addEventListener('click', (e) => {
    if (e.target === ov) ov.remove();
  });
  document.body.appendChild(ov);
  if (_sinoFiltro) return;
  _pintarSinoPush();
  if (_ehGestorOuAdmin()) _pintarSinoEquipe();
}

/* ═══════════════════════════════════════════════════════════
   AVISOS NO CELULAR DENTRO DO SINO (12/11/2026, pedido do Cleiton)
   O lugar natural para ligar os avisos é o próprio sino. Desligado → cartão verde grande com o botão; bloqueado →
   cartão laranja ensinando a liberar; iPhone fora da Tela de Início → ensina a instalar; ligado → só uma faixa fina.
   "Agora não" encolhe o cartão para uma faixa por 7 dias (no aparelho). Gestor/admin veem ainda "Avisos da equipe":
   quem tem aviso ligado e o botão que manda e-mail pedindo para ligar (push não adianta: essas pessoas não recebem).
═══════════════════════════════════════════════════════════ */
const _SP_ADIA_MS = 7 * 24 * 60 * 60 * 1000;
const _spChave = () => 'pm_sino_push_adiado_' + (user?.id || '');

function _spAdiado() {
  try {
    return Date.now() - Number(localStorage.getItem(_spChave()) || 0) < _SP_ADIA_MS;
  } catch (_) {
    return false;
  }
}

function _spListaPapel() {
  const itens = _ehGestorOuAdmin()
    ? [
        ['💸', 'Pedido de repasse e recarga'],
        ['💬', 'Justificativa respondida'],
        ['🙋', 'Cadastro novo para liberar'],
        ['📷', 'Foto em branco e cartão acabando'],
      ]
    : [
        ['📝', 'Justificativa pedida pelo gestor'],
        ['✏️', 'Nota para corrigir'],
        ['💸', 'Repasse e recarga do cartão'],
      ];
  if (_acompanhaCampo()) itens.push(['📍', 'Colega há muitas horas em campo']);
  return `<ul class="sp-lista">${itens.map(([i, t]) => `<li><span>${i}</span>${t}</li>`).join('')}</ul>`;
}

async function _pintarSinoPush() {
  const el = document.getElementById('sino-push');
  if (!el || !user || DEMO_MODE) return;
  if (!_pushDisponivel()) {
    el.innerHTML =
      _ehIOS() && !_jaInstalado()
        ? `<div class="sp-hero sp-bloq"><div class="sp-top"><div class="sp-sino">📲</div>
          <div><h4>Instale o app para receber avisos</h4><p class="sp-sub">No iPhone, os avisos só chegam com o app na Tela de Início.</p></div></div>
          <ol class="sp-passos"><li>Toque em <b>Compartilhar</b> ${typeof _SVG_COMPARTILHAR !== 'undefined' ? _SVG_COMPARTILHAR : ''}</li><li><b>Adicionar à Tela de Início</b></li><li>Abra o app pelo ícone novo e volte ao sino</li></ol>
          <button class="sp-btn" onclick="_modalInstalarIOS()">📲 Ver como instalar</button></div>`
        : '';
    return;
  }
  const inscrito = !!(await _inscricaoAtual());
  if (!document.getElementById('sino-push')) return; // sino fechou enquanto conferia
  if (inscrito) {
    el.innerHTML = `<div class="sp-faixa sp-ok"><span class="sp-dot"></span><span class="sp-txt">Avisos ligados neste celular</span>
      <button onclick="this.disabled=true; sb?.push.testar().then(()=>toast('Aviso de teste enviado')).catch(()=>toast('Não deu','err')).finally(()=>this.disabled=false)">Testar</button></div>`;
    return;
  }
  if (Notification.permission === 'denied') {
    el.innerHTML = `<div class="sp-hero sp-bloq"><div class="sp-top"><div class="sp-sino">🔕</div>
        <div><h4>Avisos bloqueados</h4><p class="sp-sub">Este celular está recusando os avisos do app.</p></div></div>
        <ol class="sp-passos">${
          _jaInstalado()
            ? '<li>Abra as <b>Configurações</b> do celular → <b>Apps</b> (ou Notificações)</li><li>Escolha o app <b>Petermann</b> e ligue as <b>Notificações</b></li>'
            : '<li>Toque no <b>cadeado 🔒</b> ao lado do endereço</li><li>Em <b>Notificações</b>, escolha <b>Permitir</b></li>'
        }
          <li>Volte aqui e toque em <b>Já liberei</b></li></ol>
        <button class="sp-btn" onclick="_spJaLiberei(this)">✅ Já liberei</button></div>`;
    return;
  }
  if (_spAdiado()) {
    el.innerHTML = `<div class="sp-faixa sp-off"><span class="sp-dot"></span><span class="sp-txt">Avisos desligados neste celular</span>
      <button onclick="ativarNotificacoes(this)">Ligar</button></div>`;
    return;
  }
  el.innerHTML = `<div class="sp-hero"><div class="sp-top"><div class="sp-sino">🔔</div>
      <div><h4>Receba os avisos no celular</h4><p class="sp-sub">Toca e aparece na tela, mesmo com o app fechado.</p></div></div>
      ${_spListaPapel()}
      <button class="sp-btn" onclick="ativarNotificacoes(this)">🔔 Ligar avisos neste celular</button>
      <button class="sp-depois" onclick="_spAgoraNao()">Agora não</button></div>`;
}

function _spAgoraNao() {
  try {
    localStorage.setItem(_spChave(), String(Date.now()));
  } catch (_) {}
  _pintarSinoPush();
}

async function _spJaLiberei(btn) {
  if (Notification.permission === 'denied') {
    toast('Ainda está bloqueado — libere nas configurações e tente de novo', 'err');
    return;
  }
  await ativarNotificacoes(btn);
}

async function _pintarSinoEquipe() {
  const el = document.getElementById('sino-push-equipe');
  if (!el || !sb || DEMO_MODE) return;
  el.innerHTML = '<div class="sp-eq"><div class="sp-eq-sub">Conferindo os avisos da equipe…</div></div>';
  let d;
  try {
    d = await sb.push.equipe();
  } catch (_) {
    el.innerHTML = '<div class="sp-eq"><div class="sp-eq-sub">Sem internet para ver os avisos da equipe.</div></div>';
    return;
  }
  if (!document.getElementById('sino-push-equipe')) return;
  const equipe = (d.equipe || []).filter((p) => p.id !== user?.id);
  const ligados = equipe.filter((p) => p.aparelhos > 0).length;
  const total = equipe.length;
  const desl = equipe.filter((p) => !p.aparelhos);
  const pct = total ? Math.round((ligados / total) * 100) : 0;
  const ini = (n) =>
    (n || '?')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0])
      .join('')
      .toUpperCase();
  const hojeBR = FusoBR.hojeISO();
  const linha = (p) => {
    const on = p.aparelhos > 0;
    const lembrado = p.lembrado_em
      ? String(p.lembrado_em).slice(0, 10) === hojeBR
        ? 'e-mail pedido hoje'
        : 'e-mail pedido'
      : '';
    return `<div class="sp-pes"><div class="sp-av ${on ? 'on' : 'off'}">${esc(ini(p.nome))}</div>
      <div class="sp-nome">${esc(p.nome)}${lembrado && !on ? `<small>📧 ${lembrado}</small>` : ''}</div>
      <span class="sp-tag ${on ? 'on' : 'off'}">${on ? (p.aparelhos > 1 ? p.aparelhos + ' aparelhos' : 'Ligado') : 'Desligado'}</span></div>`;
  };
  const ordem = [...desl, ...equipe.filter((p) => p.aparelhos > 0)];
  const aberto = el.dataset.aberto === '1';
  const mostra = aberto ? ordem : ordem.slice(0, 4);
  el.innerHTML = `<div class="sp-eq">
    <div class="sp-eq-hd"><span>📣 Avisos da equipe</span><b>${ligados} de ${total}</b></div>
    <div class="sp-barra"><i style="width:${pct}%"></i></div>
    <div class="sp-eq-sub">${desl.length ? `${desl.length} ${desl.length === 1 ? 'pessoa ainda não recebe' : 'pessoas ainda não recebem'} no celular` : 'Toda a equipe recebe os avisos no celular 🎉'}</div>
    ${mostra.map(linha).join('')}
    <div class="sp-eq-acoes">
      ${ordem.length > 4 ? `<button class="btn btn-sm btn-outline" onclick="const e=document.getElementById('sino-push-equipe'); e.dataset.aberto='${aberto ? '0' : '1'}'; _pintarSinoEquipe()">${aberto ? 'Mostrar menos' : `Ver todos (${total})`}</button>` : ''}
      ${desl.length ? `<button class="btn btn-sm btn-primary" onclick="_spLembrarEquipe(this, ${desl.length})">📧 Pedir para ligar</button>` : ''}
    </div></div>`;
}

async function _spLembrarEquipe(btn, n) {
  if (
    !(await pedirConfirmacao({
      mensagem: `Mandar e-mail para ${n === 1 ? 'a pessoa' : 'as ' + n + ' pessoas'} sem aviso ligado, explicando como ligar?\n\nQuem já recebeu hoje não recebe de novo.`,
      confirmar: 'Mandar e-mail',
    }))
  )
    return;
  if (btn) btn.disabled = true;
  try {
    const r = await sb.push.lembrar();
    const partes = [];
    if (r.enviados) partes.push(`e-mail enviado para ${r.enviados}`);
    if (r.pulados) partes.push(`${r.pulados} já ${r.pulados === 1 ? 'tinha' : 'tinham'} recebido hoje ou sem e-mail`);
    if (r.falhas?.length) partes.push(`${r.falhas.length} não foi`);
    toast(partes.length ? partes.join(' · ') : 'Ninguém para avisar', r.falhas?.length ? 'err' : undefined);
    _pintarSinoEquipe();
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
    if (btn) btn.disabled = false;
  }
}
/* Gestor confirma (ou recusa) a entrada de um cadastro novo (22/09/2026).
   Recusar desativa a conta e derruba as sessões abertas no aparelho dela. */
async function confirmarEntrada(id, aceita, btn) {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para confirmar', 'err');
    return;
  }
  const quem = equipePorId[id]?.nome || 'o colaborador';
  if (
    !(await pedirConfirmacao(
      aceita
        ? { mensagem: `Liberar ${quem} para usar o app?`, confirmar: 'Liberar' }
        : {
            mensagem: `Recusar a entrada de ${quem}?\n\nA conta é desativada na hora. Dá para reativar depois na Equipe.`,
            confirmar: 'Recusar',
            perigo: true,
          }
    ))
  )
    return;
  if (btn) btn.disabled = true;
  try {
    const c = await sb.colaboradores.confirmar(id, aceita);
    if (c?.id) equipePorId[c.id] = c;
    toast(aceita ? `${quem} liberado ✅` : `Entrada de ${quem} recusada`);
    document.getElementById('notif-overlay')?.remove();
    await atualizarNotificacoes();
    abrirNotificacoes();
    if (viewAtual === 'equipe') renderEquipe();
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
    if (btn) btn.disabled = false;
  }
}

/* ═══════════════════════════════════════════════════════════
   PEDIDO DE JUSTIFICATIVA (19/10/2026, pedido do Paulo, gestor)
   O gestor pede pelo Rastreio (rastreio.js); aqui é o lado de quem recebe e a volta:
   • colaborador: "Responder" no sino → texto de várias linhas → POST /justificativas/{id}/responder;
   • gestor: "Ler resposta" / "OK, vi" no sino (o "visto" é gravado no servidor, vale em todos os aparelhos).
   Tudo direto no servidor, sem fila offline — é conversa, não lançamento. Se a janela fechar com erro de
   rede, ela reabre com o texto que a pessoa já tinha escrito (nunca perde o que digitou).
═══════════════════════════════════════════════════════════ */
async function _atualizarSinoDepoisDeJustificativa() {
  document.getElementById('notif-overlay')?.remove();
  const n = await atualizarNotificacoes({ esperarJust: true });
  if (n > 0) abrirNotificacoes();
}

/* O item sumiu da lista (outro aparelho respondeu, o gestor cancelou, a lista foi atualizada com o sino aberto):
   em vez de botão morto, avisa e mostra o sino como está agora. */
async function _justSumiu() {
  toast('Esse pedido não está mais na lista — o sino foi atualizado', 'err', 3500);
  await _atualizarSinoDepoisDeJustificativa();
}

async function responderJustificativa(id) {
  const j = _just(id);
  if (!j) {
    await _justSumiu();
    return;
  }
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para responder', 'err');
    return;
  }
  const quem = j.pedido_por_nome || 'A gestão';
  let texto = '';
  for (;;) {
    const r = await pedirCampos({
      titulo: 'Justificar',
      dica: `${quem} pediu: ${j.motivo}${j.mensagem ? _NL + j.mensagem : ''}${_NL}${_NL}Sua resposta chega direto para ${quem}.`,
      confirmar: 'Enviar resposta',
      campos: [
        {
          id: 'resposta',
          rotulo: 'Sua justificativa',
          linhas: 5,
          maxlength: 2000,
          valor: texto,
          placeholder: 'Conte o que aconteceu',
          validar: (t) => (t.length < 3 ? 'Escreva a justificativa (pelo menos 3 letras).' : ''),
        },
      ],
    });
    if (!r) return;
    texto = r.resposta;
    setLoading(true);
    try {
      await sb.justificativas.responder(id, texto);
      setLoading(false);
      toast('Justificativa enviada ✅');
      await _atualizarSinoDepoisDeJustificativa();
      return;
    } catch (e) {
      setLoading(false);
      if (e.status === 404 || e.status === 422) {
        // cancelado, já respondido ou não é seu: não adianta tentar de novo
        await mostrarAviso(`Não deu para enviar${_NL}${e.message || 'O pedido não existe mais.'}`);
        await _atualizarSinoDepoisDeJustificativa();
        return;
      }
      /* rede: aviso EM JANELA (o toast ficava atrás da janela que reabre na hora) e volta com o texto mantido */
      await mostrarAviso(
        `Não enviou${_NL}${e.message || 'erro de conexão'}${_NL}${_NL}O que você escreveu foi mantido — toque em OK e envie de novo.`
      );
    }
  }
}

async function verRespostaJustificativa(id) {
  const j = _just(id);
  if (!j) {
    await _justSumiu();
    return;
  }
  mostrarAviso(
    `Justificativa de ${j.colaborador_nome || 'colaborador'}${_NL}Pedido (${_quandoJust(j.pedido_em)}): ${j.motivo}${j.mensagem ? _NL + j.mensagem : ''}${_NL}${_NL}Resposta (${_quandoJust(j.respondido_em)}):${_NL}${j.resposta}`
  );
}

async function dispensarJustificativa(id, btn) {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet', 'err');
    return;
  }
  if (!_just(id)) {
    await _justSumiu();
    return;
  }
  if (btn) btn.disabled = true;
  try {
    await sb.justificativas.visto(id);
    justificativasSino = justificativasSino.filter((j) => j.id !== id);
    await _atualizarSinoDepoisDeJustificativa();
    if (viewAtual === 'rastreio') window.Rastreio?.atualizar?.();
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
    if (btn) btn.disabled = false;
  }
}

/* ═══════════════════════════════════════════════════════════
   AVISO PARA CORRIGIR NOTA — lado do colaborador (24/10/2026, pedido do Cleiton)
   O gestor avisa pelo quadro "O que falta corrigir" (abrirPendencias); aqui é quem recebe: "Corrigir a nota" abre o
   formulário da própria nota e "OK, vi" tira o aviso (gravado no servidor). Corrigir a nota também faz o aviso sumir
   do sino — o app confere com a cópia local, sem gravar nada.
═══════════════════════════════════════════════════════════ */
function corrigirPeloAviso(notaId) {
  document.getElementById('notif-overlay')?.remove();
  if (!_notaPorId(notaId)) {
    toast('Essa nota ainda não chegou neste aparelho — abra de novo daqui a pouco, com internet', 'err', 4500);
    return;
  }
  editarNota(notaId);
}

async function dispensarAvisoCorrecao(id, btn) {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet', 'err');
    return;
  }
  if (btn) btn.disabled = true;
  try {
    await sb.avisosCorrecao.visto(id);
  } catch (e) {
    if (e.status !== 404) {
      toast('Não deu: ' + (e.message || 'erro'), 'err');
      if (btn) btn.disabled = false;
      return;
    } // 404: já não existe, só some da lista
  }
  avisosCorrecaoSino = avisosCorrecaoSino.filter((a) => a.id !== id);
  await _atualizarSinoDepoisDeJustificativa();
}

/* Tocar na notificação do celular com o app FECHADO abre ./?abrir=sino: abre o sino direto, uma vez só.
   ./?abrir=fechamento (06/11/2026): nota chegou em mês fechado; abre a Equipe com o quadro aberto.
   ./?abrir=nota&id=... (08/11/2026): nota duplicada; a gestão cai direto na nota. Se ela ainda não chegou ao aparelho
   (a sincronização vem logo depois), abre o sino, onde o aviso aparece quando ela chegar.
   Com o app JÁ aberto, o service worker manda o link por mensagem ('notif-abrir') e a mesma rotina roda. */
function _abrirSinoPelaUrl(urlDoAviso) {
  try {
    const daMensagem = !!urlDoAviso;
    const q = daMensagem ? new URL(urlDoAviso, location.href).searchParams : new URLSearchParams(location.search);
    const alvo = q.get('abrir');
    if (alvo !== 'sino' && alvo !== 'fechamento' && alvo !== 'nota' && alvo !== 'campo') return;
    const notaId = q.get('id');
    if (!daMensagem) {
      q.delete('abrir');
      q.delete('id');
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    }
    /* ./?abrir=campo (11/11/2026): alguém está em campo há muitas horas sem finalizar (campo:verificar no servidor) */
    if (alvo === 'campo') {
      if (user && _veCampo()) {
        document.getElementById('notif-overlay')?.remove();
        switchView('campo');
      } // 24/11/2026: também quem está em campo (lembrete)
      return;
    }
    if (alvo === 'fechamento') {
      if (user && _ehGestorOuAdmin()) {
        window.Fechamento?.abrirQuadro();
        window.Gestor?.definirAba('rel');
        switchView('equipe');
      }
      return;
    }
    if (alvo === 'nota' && user && _ehGestorOuAdmin() && notaId && _notaPorId(notaId)) {
      document.getElementById('notif-overlay')?.remove();
      editarNota(notaId);
      return;
    }
    if (user && !_ehContabilidade()) {
      document.getElementById('notif-overlay')?.remove();
      abrirNotificacoes();
    }
  } catch (_) {}
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.tipo === 'notif-abrir' && e.data.url) {
      atualizarNotificacoes({ esperarJust: true })
        .catch(() => {})
        .then(() => _abrirSinoPelaUrl(e.data.url));
    }
  });
}

/* Voltou ao app (aba/janela em primeiro plano): confere se chegou pedido ou resposta nova — a notificação do
   celular só traz o app para a frente, e o sino não se atualizava sozinho. No máximo uma vez a cada 20 s. */
let _sinoConferidoEm = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !user || Date.now() - _sinoConferidoEm < 20_000) return;
  _sinoConferidoEm = Date.now();
  atualizarNotificacoes().catch(() => {});
});

/* ═══════════════════════════════════════════════════════════
   REPASSE DE OUTRO COLABORADOR (24/09/2026)
   Pedido do Cleiton: o gestor precisa corrigir e apagar repasse da equipe. O registro é de outra pessoa, então NÃO passa pelo IndexedDB
   daqui — vai direto ao servidor, como o lançamento do gestor (34ba623) e a
   correção de categoria da nota.
═══════════════════════════════════════════════════════════ */
/* Mês e ano a partir da data digitada (24/09/2026). Antes cada tela tinha o
   seu jeito — o filtro do mês, a chave da nota — e bastava um deles estar
   desencontrado para o lançamento ficar guardado num período onde ninguém o
   procurava. */
/* Data no futuro não existe em prestação de contas: a nota é de um gasto que
   JÁ aconteceu (pedido do Cleiton em 24/09/2026, depois da nota que foi
   gravada em 2045). Devolve null quando está tudo bem, ou o texto do aviso. */
function _dataNoFuturo(data) {
  const d = new Date(String(data) + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  /* 24/09/2026: "hoje" vem do SERVIDOR quando ele já respondeu alguma coisa.
     Com o relógio do aparelho adiantado, o app achava que amanhã era hoje e
     deixava passar — e o lançamento nascia no futuro. */
  const hoje = new Date((sb?.hojeDoServidor?.() || FusoBR.hojeISO()) + 'T00:00:00');
  hoje.setHours(23, 59, 59, 999);
  if (d <= hoje) return null;
  const dias = Math.round((d - hoje) / 86400000);
  return dias > 400
    ? 'A data está em ' + d.getFullYear() + ', muito à frente de hoje.'
    : 'A data é de ' + fmtDataBR(data) + ', ainda no futuro.';
}

function _mesAnoDaData(data) {
  const d = new Date(String(data) + 'T00:00:00');
  if (isNaN(d.getTime())) return [filMes, filAno];
  return [d.getMonth() + 1, d.getFullYear()];
}

/* "dd/mm/aaaa" → { iso, mes, ano } ou null (data que não existe, como 31/02, é recusada) */
function _parseDataBR(t) {
  const p = String(t || '')
    .trim()
    .split('/');
  if (p.length !== 3) return null;
  const [dd, mm, aaaa] = p;
  if ([dd, mm, aaaa].some((x) => !x || _digitos(x) !== x)) return null;
  if (dd.length > 2 || mm.length > 2 || aaaa.length !== 4) return null;
  const d = new Date(Number(aaaa), Number(mm) - 1, Number(dd));
  if (d.getFullYear() !== Number(aaaa) || d.getMonth() !== Number(mm) - 1 || d.getDate() !== Number(dd)) return null;
  return { iso: `${aaaa}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`, mes: Number(mm), ano: Number(aaaa) };
}

function _repasseDaEquipe(id) {
  const fontes = [window._repassesDaFicha, repassesEquipe, window._equipeCache?.repasses, repasses];
  for (const lista of fontes) {
    const achou = (lista || []).find((r) => r && r.id === id);
    if (achou) return achou;
  }

  return null;
}

/* Grupos em que este repasse pode ficar (03/11/2026): cartão só para quem usa cartão; recarga antiga de quem mudou de regime
   continua podendo ser corrigida. Usado pela janela da ficha e pela aba Repasses e recargas. */
function _gruposDoRepasse(r, dono) {
  const comCartao = r.destino === 'recarga' || (!!dono && _usaCartao(dono)); // sem o dono, _usaCartao() olharia o regime de quem está usando
  return [
    { valor: 'RDM', rotulo: 'RDM' },
    { valor: 'RDA', rotulo: 'RDA' },
    ...(comCartao
      ? [
          { valor: 'CARTAO_RDM', rotulo: '💳 Cartão RDM' },
          { valor: 'CARTAO_RDA', rotulo: '💳 Cartão RDA' },
        ]
      : []),
  ];
}
const _grupoDoRepasse = (r) => (r.destino === 'recarga' ? 'CARTAO_' : '') + (r.tipo === 'RDA' ? 'RDA' : 'RDM');

/* tipo e destino que o grupo escolhido dá ao repasse. Saiu do cartão: no C.V. vira carteira; quem é RDM/RDA não tem destino. */
function _repasseNoGrupo(r, grupo, dono) {
  const usaCartaoDono = !!dono && _usaCartao(dono);
  const destino = grupo.startsWith('CARTAO_')
    ? 'recarga'
    : r.destino === 'recarga'
      ? usaCartaoDono
        ? 'carteira'
        : null
      : r.destino;
  return { tipo: grupo.endsWith('RDA') ? 'RDA' : 'RDM', destino };
}

/* Grava a correção. c = { grupo, valor, data (ISO), mes, ano, descricao, dono }. Devolve true se salvou. */
async function salvarCorrecaoRepasse(r, c) {
  setLoading(true);
  try {
    const salvo = await sb.repasses.upsert({
      ...r,
      ..._repasseNoGrupo(r, c.grupo, c.dono),
      valor: c.valor,
      data: c.data,
      mes: c.mes,
      ano: c.ano,
      descricao: c.descricao,
    });
    try {
      if (salvo?.id) await DB.mesclarRepassesRemotos(salvo);
    } catch (_) {}
    _histEq.em = 0; // o aviso do Início refaz a conta com o valor novo
    /* a data manda no mês: dizer para onde foi, senão parece que sumiu da lista */
    toast(c.mes !== r.mes || c.ano !== r.ano ? `Corrigido ✅ — agora em ${MESES[c.mes - 1]}/${c.ano}` : 'Corrigido ✅');
    await _recarregarEquipe();
    return true;
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
    return false;
  } finally {
    setLoading(false);
  }
}

async function editarRepasseDeOutro(id) {
  if (!_ehGestorOuAdmin()) {
    toast('Só gestor ou admin corrige o repasse de outra pessoa', 'err');
    return;
  }
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para corrigir', 'err');
    return;
  }
  const r = _repasseDaEquipe(id);
  if (!r) {
    toast('Repasse não encontrado', 'err');
    return;
  }
  const quem = equipePorId[r.user_id]?.nome || 'o colaborador';
  const ehRecarga = r.destino === 'recarga';
  const dono = r.user_id === user?.id ? user : equipePorId[r.user_id];
  const grupos = _gruposDoRepasse(r, dono);

  const campos = await pedirCampos({
    titulo: ehRecarga ? 'Corrigir recarga' : 'Corrigir repasse',
    dica: equipePorId[r.user_id]?.nome
      ? `${ehRecarga ? 'Recarga' : 'Repasse'} de ${quem}.`
      : 'Corrija os dados deste lançamento.',
    confirmar: 'Salvar',
    campos: [
      { id: 'grupo', rotulo: 'Grupo', opcoes: grupos, valor: _grupoDoRepasse(r) },
      {
        id: 'valor',
        rotulo: 'Valor (R$)',
        valor: String(Number(r.valor) || 0),
        inputmode: 'decimal',
        validar: (t) => (parseFloat(t.replace(',', '.')) > 0 ? '' : 'Valor inválido.'),
      },
      {
        id: 'data',
        rotulo: 'Data (dd/mm/aaaa)',
        valor: fmtDataBR(r.data),
        validar: (t) => {
          const d = _parseDataBR(t);
          return !d ? 'Data inválida — use dd/mm/aaaa.' : _dataNoFuturo(d.iso) || '';
        },
      },
      { id: 'desc', rotulo: 'Descrição', valor: r.descricao || '', placeholder: 'Opcional' },
    ],
  });
  if (!campos) return;
  const v = parseFloat(campos.valor.replace(',', '.'));
  const dt = _parseDataBR(campos.data);
  await salvarCorrecaoRepasse(r, {
    grupo: campos.grupo,
    valor: v,
    data: dt.iso,
    mes: dt.mes,
    ano: dt.ano,
    descricao: campos.desc.trim() || null,
    dono,
  });
}

async function excluirRepasseDeOutro(id) {
  if (!_ehGestorOuAdmin()) {
    toast('Só gestor ou admin exclui o repasse de outra pessoa', 'err');
    return;
  }
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para excluir', 'err');
    return;
  }
  const r = _repasseDaEquipe(id);
  if (!r) {
    toast('Repasse não encontrado', 'err');
    return;
  }
  const quem = equipePorId[r.user_id]?.nome || 'o colaborador';
  const nl = String.fromCharCode(10);
  if (
    !(await pedirConfirmacao({
      confirmar: 'Excluir',
      perigo: true,
      mensagem: [
        'Excluir este repasse de ' + quem + '?',
        '',
        brl(r.valor) + ' · ' + fmtDataBR(r.data) + (r.descricao ? ' · ' + r.descricao : ''),
        '',
        'O valor sai do saldo dele e some das planilhas.',
      ].join(nl),
    }))
  )
    return;

  setLoading(true);
  try {
    await sb.repasses.upsert({ ...r, deleted: true });
    toast('Repasse excluído');
    await _recarregarEquipe();
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
  } finally {
    setLoading(false);
  }
}

/* Exclusão em lote (05/10/2026): uma confirmação para todos, depois um upsert
   deleted:true por repasse (o mesmo caminho da exclusão individual). Devolve
   true se excluiu algo — quem chamou limpa a seleção. */
async function excluirRepassesDeOutro(ids) {
  if (!_ehGestorOuAdmin()) {
    toast('Só gestor ou admin exclui o repasse de outra pessoa', 'err');
    return false;
  }
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para excluir', 'err');
    return false;
  }
  const lista = (ids || []).map(_repasseDaEquipe).filter(Boolean);
  if (!lista.length) {
    toast('Repasses não encontrados', 'err');
    return false;
  }
  const total = lista.reduce((s, r) => s + (Number(r.valor) || 0), 0);
  const nomes = [...new Set(lista.map((r) => equipePorId[r.user_id]?.nome || 'o colaborador'))];
  const nl = String.fromCharCode(10);
  if (
    !(await pedirConfirmacao({
      confirmar: 'Excluir ' + lista.length,
      perigo: true,
      mensagem: [
        'Excluir ' + lista.length + ' repasse' + (lista.length > 1 ? 's' : '') + ' de ' + nomes.join(', ') + '?',
        '',
        'Soma: ' + brl(total),
        '',
        'Os valores saem do saldo e somem das planilhas.',
      ].join(nl),
    }))
  )
    return false;

  setLoading(true);
  let ok = 0,
    falhou = 0;
  try {
    for (const r of lista) {
      try {
        await sb.repasses.upsert({ ...r, deleted: true });
        ok++;
      } catch (_) {
        falhou++;
      }
    }
    toast(
      falhou
        ? ok + ' excluído' + (ok === 1 ? '' : 's') + ', ' + falhou + ' não deu'
        : ok === 1
          ? 'Repasse excluído'
          : ok + ' repasses excluídos',
      falhou ? 'err' : undefined
    );
    await _recarregarEquipe();
  } finally {
    setLoading(false);
  }
  return ok > 0;
}

/* A ficha do colaborador lê do SERVIDOR; correção ou exclusão de nota é gravada primeiro neste aparelho e vai na fila. Antes de
   redesenhar a ficha, manda a fila — senão ela voltaria com o valor antigo, como se a correção não tivesse pegado. */
async function _enviarFilaAntesDaFicha() {
  if (!sb || !user || !navigator.onLine) return;
  let r = await DB.sync(sb, user.id).catch(() => undefined);
  if (r === null) {
    await DB.aguardarSync().catch(() => {}); // já havia uma sincronização rodando (e a que este pedido enfileirou)
    r = await DB.sync(sb, user.id).catch(() => undefined); // garante uma rodada completa depois
  }
  /* o envio em segundo plano (service worker) ainda segurava a vez: tenta mais uma ou duas vezes */
  for (let k = 0; r && r.ocupado && k < 2; k++) r = await DB.sync(sb, user.id).catch(() => undefined);
}

/* redesenha a ficha do colaborador com os dados novos do servidor */
async function _recarregarEquipe() {
  try {
    if (user) await DB.sync(sb, user.id).catch(() => {});
    await carregarDadosLocais();
  } catch (_) {}
  if (viewAtual === 'equipe') renderEquipe();
  else if (viewAtual === 'repasses') window.RepassesEquipe?.atualizar();
}

/* Seletor de colaborador único (25/09/2026) — usado pelo Gestor pra escolher
   de quem é a nota de Faturamento e pelo Admin pra escolher quem vai editar.
   Diferente do seletor de exportação (gestor.js), que é de marcar vários. */
function abrirSeletorColaborador(titulo, aoEscolher, opts = {}) {
  const lista = Object.values(equipePorId)
    .filter((c) => c && c.ativo !== false)
    .filter((c) => (opts.filtro ? opts.filtro(c) : true))
    .sort((a, b) => (a.nome || a.email || '').localeCompare(b.nome || b.email || ''));
  if (!lista.length && !opts.semColaborador) {
    toast('Nenhum colaborador encontrado — abra a Equipe com internet primeiro', 'err');
    return;
  }
  window._seletorColabCallback = aoEscolher;
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'seletor-colab-overlay';
  ov.innerHTML = `
    <div class="modal-card" style="max-width:420px" onclick="event.stopPropagation()">
      <div class="modal-hd"><h3>${esc(titulo)}</h3>
        <button class="btn-icon-sm" onclick="document.getElementById('seletor-colab-overlay')?.remove()">✕</button></div>
      <div class="modal-bd">
        <button class="btn btn-outline btn-full" style="margin-bottom:12px;min-height:46px;font-weight:700"
                onclick="document.getElementById('seletor-colab-overlay')?.remove()">‹ Cancelar</button>
        ${
          lista.length > 6
            ? `
          <input class="inp" id="seletor-colab-busca" type="text" placeholder="🔎 Buscar colaborador..."
                 style="margin-bottom:12px" oninput="_filtrarSeletorColab(this.value)">
        `
            : ''
        }
        ${
          opts.semColaborador
            ? `
          <button class="btn btn-outline btn-full" style="justify-content:flex-start;margin-bottom:12px;text-align:left;border-style:dashed"
                  onclick="document.getElementById('seletor-colab-overlay')?.remove(); window._seletorColabCallback(null)">
            🏢 ${esc(opts.semColaborador)}
          </button>
          ${lista.length ? '<div style="border-top:1px solid var(--border);margin-bottom:10px"></div>' : ''}
        `
            : ''
        }
        ${lista
          .map(
            (c) => `
          <button class="btn btn-outline btn-full" data-busca="${_at(`${c.nome || ''} ${c.email || ''}`)}" data-uid="${_at(c.id)}" style="justify-content:flex-start;margin-bottom:8px;text-align:left;height:auto;min-height:48px;padding:8px 14px;line-height:1.25;white-space:normal;flex-wrap:wrap;gap:0 8px"
                  onclick="const u=this.dataset.uid; document.getElementById('seletor-colab-overlay')?.remove(); window._seletorColabCallback(u)">
            ${esc(c.nome || c.email)} <span style="opacity:.7;font-size:13px;font-weight:600;overflow-wrap:anywhere">${esc(c.email || '')}</span>
          </button>`
          )
          .join('')}
        <p id="seletor-colab-vazio" style="display:none;opacity:.7;font-size:14px;text-align:center;margin:10px 0 0">Nenhum colaborador encontrado.</p>
      </div>
    </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => {
    if (e.target === ov) ov.remove();
  });
  document.getElementById('seletor-colab-busca')?.focus();
}

/* Filtro em tempo real do seletor de colaborador (28/09/2026, pedido do
   Cleiton — a lista já passa de 20 nomes e rolar pra achar alguém era
   ruim). Ignora acento pra "jose"/"José" acharem a mesma pessoa. */
function _filtrarSeletorColab(termo) {
  const norm = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const t = norm(termo);
  const botoes = document.querySelectorAll('#seletor-colab-overlay [data-busca]');
  let algumVisivel = false;
  botoes.forEach((btn) => {
    const bate = !t || norm(btn.dataset.busca).includes(t);
    btn.style.display = bate ? '' : 'none';
    if (bate) algumVisivel = true;
  });
  const vazio = document.getElementById('seletor-colab-vazio');
  if (vazio) vazio.style.display = botoes.length && !algumVisivel ? '' : 'none';
}

/* Faturamento (25/09/2026): nota paga direto pela empresa, sem passar pelo
   colaborador — Gestor escolhe de quem é (pra registro) e lança pelo mesmo
   formulário de sempre, só que com pagamento='empresa': essa marca exclui a
   nota do saldo/cartão da pessoa e soma só no painel geral da equipe.
   28/09/2026: "muitas vezes vai ter Faturamento que não terá como
   especificar" — o gestor pode pular a escolha, e a nota nasce sem dono
   nenhum (user_id null no banco), só possível pra pagamento='empresa'. */
/* 30/10/2026 (pedido do Paulo, áudio): "Lançar Faturamento" abre primeiro três caminhos separados — ver as notas, lançar por
   colaborador ou lançar uma nota independente — e sempre dá para cancelar. */
function _janelaOpcoes(titulo, corpo, opcoes) {
  return new Promise((resolve) => {
    const { el, caixa, fechar, abrir } = _janelaApp(resolve, null);
    _cabecalhoJanela(caixa, titulo, corpo, false);
    opcoes.forEach(([chave, rotulo]) => {
      const b = _botaoJanela(rotulo, true, false);
      b.style.cssText += ';width:100%;display:block;margin-bottom:8px;text-align:left';
      b.onclick = () => fechar(chave);
      caixa.appendChild(b);
    });
    const c = _botaoJanela('Cancelar', false, false);
    c.style.cssText += ';width:100%;display:block';
    c.onclick = () => fechar(null);
    caixa.appendChild(c);
    el.onclick = (e) => {
      if (e.target === el) fechar(null);
    };
    abrir();
  });
}

/* Lançar nota de Faturamento (06/11/2026, pedido do Cleiton): mesmo recurso do lançamento comum, QR Code ou sem QR.
   Ver as notas já lançadas ficou no atalho Notas faturadas. */
const _escolherModoFaturamento = () =>
  _janelaOpcoes('🏢 Lançar nota de Faturamento', 'Como quer lançar?', [
    ['qr', '📷 Nota pelo QR Code'],
    ['manual', '📝 Nota sem QR'],
    ['lote', '📚 Várias notas de uma vez'],
  ]);

/* Lançar nota extra (03/12/2026, pedido do Cleiton): entrada própria no Início, já com a marca. É o mesmo lançamento de
   Faturamento. "Buscar documento" saiu no mesmo dia (pedido do Cleiton): "Nota sem QR" já anexa PDF, XML ou imagem. */
const _escolherModoNotaExtra = () =>
  _janelaOpcoes('⭐ Lançar nota extra', 'Como quer lançar?', [
    ['qr', '📷 Ler QR Code'],
    ['manual', '📝 Nota sem QR (foto, PDF, XML ou imagem)'],
    ['lote', '📚 Várias notas de uma vez'],
  ]);

function _lancarFaturamento(alvo, modo) {
  if (modo === 'lote') {
    LoteNotas.abrir(alvo);
    return;
  } // 20/11/2026 (pedido do Paulo)
  if (modo === 'qr') {
    _faturamentoPreEscolhido = alvo;
    iniciarQR();
  } else abrirSeletorTipoLancamento({ ...alvo, _manual: true });
}

async function iniciarNotaExtra() {
  if (!_ehGestorOuAdmin()) return;
  _limparPreEscolhas(); // aba ou pagamento esquecidos pulariam a escolha da categoria
  const modo = await _escolherModoNotaExtra();
  if (!modo) return;
  const escolha = await _janelaOpcoes('⭐ Lançar nota extra', 'De quem é esta nota?', [
    ['colab', '👤 Lançar por colaborador'],
    ['indep', '🏢 Lançar nota independente (sem colaborador)'],
  ]);
  const base = { pagamento: 'empresa', nota_extra: true };
  if (escolha === 'indep') _lancarFaturamento({ ...base, user_id: null, semColaborador: true }, modo);
  else if (escolha === 'colab') {
    abrirSeletorColaborador('⭐ Nota extra — de qual colaborador?', (id) => {
      _lancarFaturamento({ ...base, user_id: id, semColaborador: false }, modo);
    });
  }
}

async function iniciarFaturamento() {
  const modo = await _escolherModoFaturamento();
  if (!modo) return;
  const escolha = await _janelaOpcoes('🏢 Lançar nota de Faturamento', 'De quem é esta nota?', [
    ['colab', '👤 Lançar por colaborador'],
    ['indep', '🏢 Lançar nota independente (sem colaborador)'],
  ]);
  if (escolha === 'indep') _lancarFaturamento({ user_id: null, pagamento: 'empresa', semColaborador: true }, modo);
  else if (escolha === 'colab') {
    abrirSeletorColaborador('🏢 Faturamento — de qual colaborador?', (id) => {
      _lancarFaturamento({ user_id: id, pagamento: 'empresa', semColaborador: false }, modo);
    });
  }
}

/* Atalhos da Início pro gestor/admin lançar repasse/recarga direto num
   colaborador, sem passar por Equipe → abrir o colaborador → achar o
   botão (28/09/2026, pedido do Cleiton). Mesma ação que já existe no
   card do colaborador em gestor.js — só o caminho até ela que é mais
   curto. Recarga só faz sentido pra quem usa cartão pré-pago (CV). */
function iniciarRepasseColaborador() {
  abrirSeletorColaborador('💵 Repasse — para qual colaborador?', (id) => {
    const c = equipePorId[id];
    if (!c) return;
    abrirFormRepasse(
      'received',
      null,
      { id: c.id, nome: c.nome || c.email || 'colaborador' },
      _ehCV(c) ? 'carteira' : null
    );
  });
}
function iniciarRecargaColaborador() {
  abrirSeletorColaborador(
    '💳 Recarga — para qual colaborador?',
    (id) => {
      const c = equipePorId[id];
      if (!c) return;
      abrirFormRepasse('received', null, { id: c.id, nome: c.nome || c.email || 'colaborador' }, 'recarga');
    },
    { filtro: (c) => _ehCV(c) }
  );
}

/* Atender pedido (25/09/2026): antes ia direto por um confirm() com o valor
   pedido fixo. Agora abre um passo com o valor editável (o acerto pode ser
   diferente do pedido) e a opção de recusar — pedido do Cleiton. */
/* 13/11/2026, pedido do Cleiton: o gestor marcava o pedido como pago e depois lançava o mesmo dinheiro em "Lançar
   repasse", achando que faltava registrar — repasse em dobro. O botão agora diz que já lança, a resposta diz "nada
   mais a fazer" e o lançamento à mão avisa (só avisa: nada é apagado sozinho) quando há pedido aberto ou pago há pouco. */
const _DIAS_PAGO_RECENTE = 7;
const _pagosNestaSessao = []; // o que o gestor acabou de pagar pelo sino, antes de a cópia local da equipe ser refeita
function _mesmaConta(a, b) {
  return (a === 'recarga') === (b === 'recarga');
}
function _repassesConhecidosDe(uid) {
  const vistos = new Set(),
    out = [];
  [window._repassesDaFicha, repassesEquipe, window._equipeCache?.repasses, _pagosNestaSessao].forEach((l) =>
    (l || []).forEach((r) => {
      if (r && r.user_id === uid && !vistos.has(r.id)) {
        vistos.add(r.id);
        out.push(r);
      }
    })
  );
  return out;
}
function _pedidoAbertoDe(uid, destino) {
  return (
    _repassesConhecidosDe(uid)
      .filter((r) => _repassePendente(r) && _mesmaConta(r.destino, destino))
      .sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')))[0] || null
  );
}
function _pedidoPagoRecente(uid, destino, valor) {
  const lim = Date.now() - _DIAS_PAGO_RECENTE * 86400_000;
  return (
    _repassesConhecidosDe(uid).find(
      (r) =>
        !r.deleted &&
        r.pedido_id &&
        !_repasseEhPedido(r) &&
        _mesmaConta(r.destino, destino) &&
        Math.abs(Number(r.valor) - valor) < 0.005 &&
        new Date(r.created_at || r.data).getTime() > lim
    ) || null
  );
}
function _abrirPedidoDoForm(id) {
  fecharFormRepasse();
  abrirModalAtenderPedido(id);
}
function _rotuloPagar(v) {
  return `✔ Paguei — lançar ${brl(v > 0 ? v : 0)}`;
}

function abrirModalAtenderPedido(id, doSino = false) {
  const r = _repasseDaEquipe(id);
  if (!r) {
    toast('Pedido não encontrado', 'err');
    return;
  }
  const quem = equipePorId[r.user_id]?.nome || 'o colaborador';
  const oque = r.destino === 'recarga' ? 'a recarga' : 'o repasse';
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'pedido-overlay';
  ov.innerHTML = `
    <div class="modal-card" style="max-width:420px">
      <div class="modal-hd"><h3>💸 Pedido de ${esc(quem)}</h3>
        <button class="btn-icon-sm" onclick="document.getElementById('pedido-overlay')?.remove()">✕</button></div>
      <div class="modal-bd">
        <p style="margin:0 0 12px;opacity:.75;font-size:14.5px">${esc(r.tipo)} · ${fmtDataBR(r.data)}${r.descricao ? ' · ' + esc(r.descricao) : ''}</p>
        <div class="field">
          <label class="lbl">Valor a pagar (R$) *</label>
          <input class="inp" id="pedido-valor" type="number" inputmode="decimal" step="0.01" min="0.01" value="${Number(r.valor || 0).toFixed(2)}"
                 oninput="const b=document.getElementById('pedido-btn-pagar'); if (b) b.textContent=_rotuloPagar(Number(this.value))">
        </div>
        <p style="opacity:.7;font-size:13px;margin:6px 0 0">Pedido original: ${brl(r.valor)}. Mude o valor se o acerto for diferente do que foi pedido.</p>
        <div class="pedido-dica">ℹ️ Isto já registra ${oque} no saldo de ${esc(quem)}. Depois não use “Lançar repasse” para o mesmo dinheiro.</div>
      </div>
      <div class="modal-ft" style="flex-wrap:wrap;gap:8px">
        <button class="btn btn-danger-outline" data-pedido="${_at(id)}" onclick="_recusarPedido(this.dataset.pedido, this)">🚫 Recusar</button>
        <button class="btn btn-primary" id="pedido-btn-pagar" data-pedido="${_at(id)}" onclick="_confirmarAtenderPedido(this.dataset.pedido, this)">${esc(_rotuloPagar(Number(r.valor)))}</button>
      </div>
    </div>`;
  ov.dataset.doSino = doSino ? '1' : '';
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => {
    if (e.target === ov) ov.remove();
  });
}

async function _confirmarAtenderPedido(id, btn) {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para marcar como pago', 'err');
    return;
  }
  const r = _repasseDaEquipe(id);
  const quem = equipePorId[r?.user_id]?.nome || 'o colaborador';
  const valor = Number(document.getElementById('pedido-valor')?.value);
  if (!valor || valor <= 0) {
    toast('Informe um valor válido', 'err');
    return;
  }
  if (
    !(await pedirConfirmacao({
      mensagem: `Lançar ${brl(valor)} como pago para ${quem}?\n\nJá entra no saldo — não precisa lançar de novo.`,
      confirmar: 'Sim, lançar',
    }))
  )
    return;
  if (btn) btn.disabled = true;
  let resp;
  try {
    resp = await sb.repasses.atendido(id, valor);
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
    if (btn) btn.disabled = false;
    return;
  }
  const rec = resp?.recebido;
  if (rec?.id) {
    _pagosNestaSessao.push({ ...rec, created_at: rec.created_at || new Date().toISOString() });
    try {
      await DB.mesclarRepassesRemotos(rec);
    } catch (_) {}
  }
  const pago = Number(rec?.valor ?? valor);
  const ov = document.getElementById('pedido-overlay');
  const doSino = ov?.dataset.doSino === '1';
  document.getElementById('notif-overlay')?.remove();
  if (ov) {
    const card = ov.querySelector('.modal-card');
    if (card)
      card.innerHTML = `
      <div class="modal-bd">
        <div class="pedido-registrado">
          <div class="pedido-registrado-tit">${resp?.ja_estava ? 'Este pedido já estava pago ✔' : 'Registrado ✔'}</div>
          <div>${brl(pago)} para <b>${esc(quem)}</b>${r?.tipo ? ' (' + esc(r.tipo) + ')' : ''} — já está no saldo ${r?.destino === 'recarga' ? 'do cartão' : 'dele'}.</div>
          <div class="pedido-registrado-fim">Nada mais a fazer.</div>
        </div>
      </div>
      <div class="modal-ft"><button class="btn btn-primary" id="pedido-btn-ok" onclick="_fecharPedidoRegistrado(${doSino})">OK</button></div>`;
    ov.dataset.registrado = '1';
  }
  await _recarregarEquipe();
  await atualizarNotificacoes();
}
function _fecharPedidoRegistrado(doSino) {
  document.getElementById('pedido-overlay')?.remove();
  if (typeof viewAtual !== 'undefined' && viewAtual === 'repasses') window.RepassesEquipe?.atualizar?.(); // a faixa de pedidos abertos acompanha
  if (doSino) abrirNotificacoes(_sinoFiltro);
}

async function _recusarPedido(id, btn) {
  if (!_ehGestorOuAdmin()) {
    toast('Só gestor ou admin recusa um pedido', 'err');
    return;
  }
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para recusar', 'err');
    return;
  }
  const r = _repasseDaEquipe(id);
  const quem = equipePorId[r?.user_id]?.nome || 'o colaborador';
  /* 18/11/2026 (Lote 3): recusa com motivo — o colaborador recebe o aviso com ele, e o Histórico e os Apagados mostram quem recusou */
  const resp = await pedirCampos({
    titulo: `Recusar o pedido de ${brl(r?.valor || 0)} de ${quem}?`,
    dica: `O pedido sai das pendências e ${quem} recebe um aviso com o motivo.`,
    confirmar: 'Recusar',
    perigo: true,
    campos: [
      {
        id: 'motivo',
        rotulo: `Motivo (vai para ${quem})`,
        placeholder: 'Opcional',
        maxlength: 200,
        sugestoes: ['Já foi pago', 'Pedido em dobro', 'Valor errado'],
      },
    ],
  });
  if (!resp) return;
  if (btn) btn.disabled = true;
  try {
    if (sb.repasses.recusar) await sb.repasses.recusar(id, resp.motivo || '');
    else await sb.repasses.upsert({ ...r, deleted: true });
    toast(`Pedido de ${quem} recusado`);
    document.getElementById('pedido-overlay')?.remove();
    document.getElementById('notif-overlay')?.remove();
    await _recarregarEquipe();
    await atualizarNotificacoes();
    abrirNotificacoes(_sinoFiltro);
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
    if (btn) btn.disabled = false;
  }
}
function dispensarNotificacao(id) {
  _notifMarcarVistos([id]);
  document.getElementById('notif-overlay')?.remove();
  atualizarNotificacoes();
  abrirNotificacoes();
}
function dispensarTodasNotificacoes() {
  _notifMarcarVistos(
    _notificacoes()
      .filter((i) => i.tipo === 'atendido')
      .map((i) => i.id)
  );
  document.getElementById('notif-overlay')?.remove();
  atualizarNotificacoes();
}

/* ─── Voltar para a tela anterior (23/09/2026) ───────────────────
   O rodapé voltava sempre um nível fixo ("‹ Despesas"), então quem
   entrava no Painel vindo da Equipe era jogado para Despesas. Agora o
   app guarda por onde a pessoa passou e o botão volta para a tela de
   onde ela veio, com o nome dela. */
const NOME_VIEW = {
  inicio: 'Início',
  despesas: 'Despesas',
  home: 'Painel',
  notas: 'Minhas notas',
  lixeira: 'Apagados',
  saldo: 'RDM/RDA',
  equipe: 'Equipe',
  arquivos: 'Arquivos',
  perfil: 'Perfil',
  frota: 'Frota / KM',
  ponto: 'Ponto',
  historico: 'Histórico',
  rastreio: 'Rastreio da equipe',
  repasses: 'Repasses e recargas',
  documentos: 'Documentos',
  campo: 'Atividade em campo / Acompanhamento de trabalho solitário',
};
let _histViews = [];

let _fwdViews = []; // telas de onde a pessoa voltou — o botão "Avançar ›" leva de volta

function voltarView() {
  const anterior = _histViews.pop();
  if (viewAtual && viewAtual !== (anterior || 'inicio')) _fwdViews.push(viewAtual);
  switchView(anterior || 'inicio', true);
}
function avancarView() {
  const prox = _fwdViews.pop();
  if (prox) switchView(prox, false, true);
}
/* Trilha (07/11/2026): tocar numa tela do caminho VOLTA até ela (com o que estava aberto), como vários "voltar" seguidos,
   e o "Avançar ›" refaz o caminho. Antes abria a tela do zero. */
function voltarPara(v) {
  const i = _histViews.lastIndexOf(v);
  if (v === 'inicio' || i < 0) {
    switchView(v);
    return;
  }
  const pulados = _histViews.splice(i).slice(1); // telas entre o destino e a atual
  if (viewAtual && viewAtual !== v) _fwdViews.push(viewAtual, ...pulados.reverse());
  switchView(v, true);
}

/* ─── Cada tela volta como a pessoa deixou (07/11/2026) ──────────
   Pedido do Cleiton: "algumas não têm como voltar para a aba anterior, voltando para o início da aba". O app lembrava
   QUAL era a tela anterior, mas a redesenhava do começo: a ficha aberta na Equipe, a pasta e o mês em Arquivos, a aba
   RDA/RDM de Despesas e a rolagem se perdiam. Agora, ao sair, a tela guarda isso; ao VOLTAR (ou Avançar) para ela, é
   devolvido. Entrar de novo pelo menu ou por um atalho continua abrindo a tela do começo. */
const _estadoViews = {};
function _guardarEstadoView(v) {
  const el = $('app-content');
  const interno =
    v === 'equipe'
      ? window.Gestor?.estado?.()
      : v === 'arquivos'
        ? window.Arquivos?.estado?.()
        : v === 'despesas'
          ? { pagamentoCV: _pagamentoCV, aba: _abaDespesa }
          : null;
  _estadoViews[v] = { scroll: el ? el.scrollTop : 0, interno };
}
/* a tela se desenha aos poucos (vem do servidor): tenta a rolagem até a altura permitir, por no máximo 2,5 s */
function _restaurarScroll(v, y) {
  if (!y) return;
  const fim = Date.now() + 2500;
  const tenta = () => {
    const el = $('app-content');
    if (!el || viewAtual !== v) return;
    if (el.scrollHeight - el.clientHeight >= y - 4) {
      el.scrollTop = y;
      _atualizarBotaoTopo();
      return;
    }
    if (Date.now() < fim) setTimeout(tenta, 60);
    else el.scrollTop = y;
  };
  setTimeout(tenta, 0);
}

/* ─── Navegação em todas as telas (29/10/2026) ───────────────────
   Pedido do Paulo/Cleiton: "muitas páginas não voltam". Três ajudas juntas:
   1) trilha clicável no topo (Início › Equipe › Paulo);
   2) o botão Voltar do aparelho/navegador volta UM passo dentro do app
      (janela aberta > nível interno da tela > tela anterior) em vez de sair;
   3) seta ↑ que volta ao topo quando a tela está rolada. */
let _navArmada = false;

function _fecharJanelaAberta() {
  if ($('menu-drawer-overlay')?.classList.contains('open')) {
    fecharMenu();
    return true;
  }
  if (!$('modal-pedir') && $('cam-nota-overlay')?.style.display === 'flex') {
    fecharCameraNota(true);
    return true;
  } // "voltar" do celular com a câmera do app aberta
  const visiveis = [...document.querySelectorAll('.modal-overlay, [id$="-overlay"]')].filter(
    (o) =>
      o.id !== 'menu-drawer-overlay' &&
      getComputedStyle(o).display !== 'none' &&
      getComputedStyle(o).visibility !== 'hidden' &&
      o.offsetWidth > 0
  );
  const topo = visiveis[visiveis.length - 1];
  if (!topo) return false;
  topo.dispatchEvent(new MouseEvent('click', { bubbles: true })); // os overlays fecham ao tocar no fundo
  return !(topo.isConnected && getComputedStyle(topo).display !== 'none');
}

/* um passo atrás: janela > nível interno (pílula do rodapé) > tela anterior */
function _voltarNivel() {
  if (_fecharJanelaAberta()) return true;
  const b = $('btn-voltar-rodape');
  if (b && b.style.display !== 'none') {
    b.click();
    return true;
  }
  if (viewAtual && viewAtual !== 'inicio') {
    voltarView();
    return true;
  }
  return false;
}

function _armarNav() {
  if (_navArmada) return;
  try {
    history.pushState({ nav: 1 }, '', location.href);
    _navArmada = true;
  } catch (_) {}
}

window.addEventListener('popstate', () => {
  if (!_navArmada) return;
  _navArmada = false;
  if (_voltarNivel() && viewAtual && viewAtual !== 'inicio') _armarNav(); // no Início o próximo "voltar" sai do app
});

function _pintarTrilha() {
  const el = $('trilha-nav');
  if (!el) return;
  if (!viewAtual || viewAtual === 'inicio') {
    el.style.display = 'none';
    return;
  }
  /* o caminho de verdade, até 3 telas antes da atual (07/11/2026; antes mostrava só a última) */
  const caminho = [
    'inicio',
    ...[...new Set(_histViews.filter((x) => x !== 'inicio' && x !== viewAtual))].slice(-3),
    viewAtual,
  ];
  el.innerHTML = caminho
    .map((v, i) => {
      const nome = esc(NOME_VIEW[v] || v);
      const ultimo = i === caminho.length - 1;
      return (
        (i ? '<span class="trilha-sep" aria-hidden="true">›</span>' : '') +
        (ultimo
          ? `<span class="trilha-atual" aria-current="page">${nome}</span>`
          : `<button type="button" class="trilha-item" title="Voltar para ${nome}" onclick="voltarPara('${v}')">${i ? '' : '🏠 '}${nome}</button>`)
      );
    })
    .join('');
  el.style.display = '';
  el.scrollLeft = el.scrollWidth; // caminho longo no celular: a tela atual fica à vista, o começo rola de lado
}

function _atualizarBotaoTopo() {
  const c = $('app-content'),
    b = $('btn-topo');
  if (b && c) b.classList.toggle('visivel', c.scrollTop > 400);
}
function subirAoTopo() {
  const c = $('app-content');
  try {
    c.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (_) {
    c.scrollTop = 0;
  }
}
document.addEventListener('DOMContentLoaded', () => {
  $('app-content')?.addEventListener('scroll', _atualizarBotaoTopo, { passive: true });
});

function switchView(v, voltando = false, avancando = false) {
  _limparPreEscolhas();
  /* Contador só consulta e baixa (14/10/2026): nada de Painel, Notas, Saldo, lixeira, Frota… */
  if (_ehContabilidade() && !['inicio', 'equipe', 'arquivos', 'documentos', 'perfil'].includes(v)) v = 'inicio'; // 13/11/2026: 'documentos' confere _veDocumentos() em renderDocumentos
  /* a tela que sai guarda o que estava aberto; só Voltar/Avançar devolve (07/11/2026) */
  if (viewAtual && viewAtual !== v) _guardarEstadoView(viewAtual);
  const guardado = (voltando || avancando) && v !== viewAtual ? _estadoViews[v] : null;
  /* histórico: não empilha repetição nem o próprio destino (evita laço) */
  if (!voltando && viewAtual && viewAtual !== v) {
    _histViews = _histViews.filter((x) => x !== v);
    _histViews.push(viewAtual);
    if (_histViews.length > 20) _histViews.shift();
  }
  if (!voltando && !avancando) _fwdViews = []; // caminho novo: o "Avançar" antigo não vale mais
  if (v === 'inicio') {
    _histViews = [];
    if (!voltando) _fwdViews = [];
  } // Início é a raiz: zera o caminho
  _pintarBarraUsuario();
  _voltarRodape(null); // cada tela declara o seu, se tiver
  viewAtual = v;
  /* página unificada: fora do Início, o cabeçalho mostra "‹ Início" */
  {
    const b = $('hdr-inicio');
    if (b) b.style.display = v === 'inicio' ? 'none' : '';
  }
  {
    const r = $('btn-inicio-rodape');
    if (r) {
      r.style.display = v === 'inicio' ? 'none' : '';
      /* 21/09/2026: Painel, Notas, Saldo, Equipe e Arquivos vivem dentro de
         "Petermann – Despesas" — o rodapé volta um nível; o "‹ Início" do
         cabeçalho continua levando direto ao Início. */
      const anterior = _histViews[_histViews.length - 1];
      const destino = anterior ? NOME_VIEW[anterior] || 'tela anterior' : 'Início';
      r.innerHTML = `<span class="vlt-seta" aria-hidden="true">←</span><span class="vlt-txt"><small>Voltar para</small><b>${esc(destino)}</b></span>`;
      r.classList.remove('vlt-entra');
      void r.offsetWidth;
      r.classList.add('vlt-entra');
      r.setAttribute(
        'aria-label',
        anterior ? 'Voltar para ' + (NOME_VIEW[anterior] || 'a tela anterior') : 'Voltar ao Início'
      );
      r.onclick = () => {
        try {
          navigator.vibrate?.(12);
        } catch (_) {}
        anterior ? voltarView() : switchView('inicio', true);
      };
    }
    $('app-content')?.classList.toggle('com-rodape', v !== 'inicio');
  }
  if (v !== 'equipe') window.Gestor?.reset?.(); // sair da Equipe fecha o detalhe aberto
  if (v !== 'arquivos') {
    window.Arquivos?.reset?.();
    window.Arquivos?.desmontar?.();
  }
  if (v !== 'documentos') window.SvelteDocumentos?.desmontar?.();
  if (v !== 'historico') window.SvelteHistorico?.desmontar?.(); // desmonta o componente Svelte ao sair
  if (v !== 'perfil') window.SveltePerfil?.desmontar?.();
  document.querySelectorAll('.nav-btn[data-view]').forEach((b) => {
    const ativo = b.dataset.view === v;
    if (ativo && !b.classList.contains('active')) {
      // pulinho só ao ENTRAR na aba
      b.classList.remove('bump');
      void b.offsetWidth;
      b.classList.add('bump');
      b.addEventListener('animationend', () => b.classList.remove('bump'), { once: true });
    }
    b.classList.toggle('active', ativo);
  });
  const el = $('app-content');
  el.scrollTop = 0;
  _pintarTrilha();
  _atualizarBotaoTopo();
  {
    const f = $('btn-avancar'),
      prox = _fwdViews[_fwdViews.length - 1];
    if (f) {
      f.style.display = prox ? '' : 'none';
      if (prox) {
        f.textContent = (NOME_VIEW[prox] || 'Avançar') + ' ›';
        f.setAttribute('aria-label', 'Avançar para ' + (NOME_VIEW[prox] || 'a próxima tela'));
      }
    }
  }
  if (v !== 'inicio') _armarNav();
  if (guardado) {
    if (v === 'equipe')
      window.Gestor?.restaurar?.(guardado.interno, guardado.scroll); // a Equipe devolve a rolagem sozinha
    else if (v === 'arquivos') window.Arquivos?.restaurar?.(guardado.interno);
    if (v !== 'equipe') _restaurarScroll(v, guardado.scroll);
  }
  if (v === 'home') renderHome();
  else if (v === 'inicio') renderInicio();
  else if (v === 'despesas') {
    _pagamentoCV = guardado?.interno?.pagamentoCV ?? null;
    _abaDespesa = guardado?.interno?.aba ?? null;
    renderDespesas();
  } else if (v === 'frota') {
    if (_veFrota()) window.Frota?.render();
    else switchView('inicio');
  } else if (v === 'ponto') {
    if (MODULOS_EXTRAS && _ehGestorOuAdmin()) window.Ponto?.render();
    else switchView('inicio');
  } else if (v === 'campo') {
    if (_veCampo()) window.Campo?.render();
    else switchView('inicio');
  } else if (v === 'arquivos') _montarArquivos();
  else if (v === 'notas') renderNotas();
  else if (v === 'lixeira') renderNotasApagadas();
  else if (v === 'saldo') renderSaldo();
  else if (v === 'equipe') renderEquipe();
  else if (v === 'perfil') renderPerfil();
  else if (v === 'historico') renderHistorico();
  else if (v === 'documentos') renderDocumentos();
  else if (v === 'rastreio') {
    if (_ehGestorOuAdmin()) window.Rastreio?.render();
    else switchView('inicio');
  } else if (v === 'repasses') {
    if (_ehGestorOuAdmin()) window.RepassesEquipe?.render();
    else switchView('inicio');
  }
}

/* ═══════════════════════════════════════════════════════════
   VIEW: DESPESAS CORPORATIVAS PETERMANN (20/09/2026)
   Os três lançamentos (QR, sem QR, repasse) num só lugar, com os painéis
   grandes que estavam no Início. O Início ficou com um botão só.
═══════════════════════════════════════════════════════════ */
/* ─── Abas RDA e RDM do hub (22/09/2026) ─────────────────────────
   Pedido do Cleiton: duas abas grandes dentro de "Petermann – Despesas",
   e o lançamento (QR e sem QR) DENTRO de cada uma. A aba aberta fica
   guardada em _abaDespesa; quem já escolheu não precisa escolher de novo
   no modal — o tipo vai junto e o app pula direto para o comprovante. */
const ABAS_DESPESA = {
  RDA: { ico: '🍽️', nome: 'Relatório de Despesa de Alimentação', sub: 'Refeição, lanche, café e água.' },
  RDM: {
    ico: '💼',
    nome: 'Relatório de Despesas Mensais',
    sub: 'Todas as outras despesas: abastecimento, hospedagem, pedágio e mais.',
  },
};
let _abaDespesa = null; // 'RDA' | 'RDM' | null
let _abaPreEscolhida = null; // tipo já escolhido na aba, consumido pelo seletor
let _pagamentoCV = null; // 'cv' | 'carteira' — escolhido na página nova

/* 24/09/2026 — pedido do Cleiton: no regime de cartão, antes de escolher a
   categoria a pessoa diz COM QUE DINHEIRO pagou. Era um campo no meio do
   formulário, fácil de passar batido; virou a primeira tela do lançamento,
   e é ela que decide para qual aba da planilha a nota vai. */
const PAGAMENTOS_CV = [
  { chave: 'cv', ico: '💳', nome: 'Nota no cartão', sub: 'Pagou com o cartão corporativo.' },
  { chave: 'carteira', ico: '💵', nome: 'Nota de repasse', sub: 'Pagamento de carteira.' },
];

function _pagamentoCVInfo(chave) {
  return PAGAMENTOS_CV.find((p) => p.chave === chave) || null;
}

function escolherPagamentoCV(chave) {
  _pagamentoCV = chave;
  _abaDespesa = null;
  renderDespesas();
}

function trocarPagamentoCV() {
  _pagamentoCV = null;
  _abaDespesa = null;
  renderDespesas();
}

/* 24/09/2026 — regime de cartão corporativo: não existe RDA x RDM. O gasto
   é dividido nas MESMAS quatro categorias da planilha (as quatro colunas de
   CARTÃO CORPORATIVO), todas juntas. O banco continua guardando tipo/subtipo, que é o
   que o relatório lê; para quem é CV o app só deixa de PERGUNTAR a aba. */
const CATEGORIAS_CV = [
  {
    chave: 'alimentacao',
    ico: '🍽️',
    nome: 'Alimentação',
    tipo: 'RDA',
    subtipo: null,
    sub: 'Refeição, lanche, café e água.',
  },
  {
    chave: 'abastecimento',
    ico: '⛽',
    nome: 'Abastecimento',
    tipo: 'RDM',
    subtipo: 'Abastecimento',
    sub: 'Combustível e o que sai no posto.',
  },
  {
    chave: 'hospedagem',
    ico: '🏨',
    nome: 'Hospedagem',
    tipo: 'RDM',
    subtipo: 'Hospedagem',
    sub: 'Pousada, hotel e diárias.',
  },
  { chave: 'outros', ico: '📦', nome: 'Outros', tipo: 'RDM', subtipo: 'Outros', sub: 'EPIs e demais gastos.' },
];

/* Locação de Veículos: só em nota de Faturamento. Fica fora de CATEGORIAS_CV porque aquela lista também monta os cartões e
   filtros de gasto do colaborador, onde a locação não entra (nos painéis ela segue contando como Outros). */
const CATEGORIA_LOCACAO = {
  chave: 'locacao',
  ico: '🚗',
  nome: 'Locação de Veículos',
  tipo: 'RDM',
  subtipo: 'Locação de Veículos',
  sub: 'Aluguel de carro, pago pela empresa.',
};
const _ehLocacao = (subtipo) =>
  String(subtipo || '')
    .toLowerCase()
    .startsWith('loca');
/* Contabilidade (05/11/2026): também só do Faturamento, pelo mesmo caminho da locação. */
const CATEGORIA_CONTABILIDADE = {
  chave: 'contabilidade',
  ico: '🧮',
  nome: 'Contabilidade',
  tipo: 'RDM',
  subtipo: 'Contabilidade',
  sub: 'Serviços de contabilidade, pagos pela empresa.',
};
/* Impostos (13/11/2026, pedido do gestor): só do Faturamento, uma pasta IMPOSTOS com seis impostos dentro. Cada imposto é um
   subtipo "Imposto - X" (cabe nos 20 caracteres da coluna); a pasta, a coluna da planilha e os painéis juntam os seis em
   CATEGORIA_IMPOSTOS. No lançamento o cartão Impostos abre a escolha do imposto, e nas listas eles vêm agrupados. */
const IMPOSTOS = ['FGTS', 'DARF', 'IRPJ', 'PIS/COFINS', 'CSLL', 'ISSQN'];
const _ehImposto = (subtipo) =>
  String(subtipo || '')
    .toLowerCase()
    .startsWith('imposto');
const CATEGORIA_IMPOSTOS = {
  chave: 'impostos',
  ico: '🏛️',
  nome: 'Impostos',
  tipo: 'RDM',
  subtipo: null,
  sub: 'FGTS, DARF, IRPJ, PIS/COFINS, CSLL e ISSQN.',
};
const CATEGORIAS_IMPOSTO = IMPOSTOS.map((i) => ({
  chave: 'imposto-' + i.toLowerCase().replace(/\W+/g, '-'),
  ico: '🏛️',
  nome: 'Imposto - ' + i,
  curto: i,
  tipo: 'RDM',
  subtipo: 'Imposto - ' + i,
  grupo: 'Impostos',
  sub: 'Pago pela empresa.',
}));
const CATEGORIAS_SO_FATURAMENTO = [CATEGORIA_LOCACAO, CATEGORIA_CONTABILIDADE, ...CATEGORIAS_IMPOSTO];
const _ehSoFaturamento = (subtipo) =>
  _ehLocacao(subtipo) || subtipo === CATEGORIA_CONTABILIDADE.subtipo || _ehImposto(subtipo);

/* Pedágio (05/11/2026): entra no lançamento de todos, mas fica fora de CATEGORIAS_CV pelo mesmo motivo da locação: as planilhas
   da empresa não têm coluna de pedágio, então nos painéis ele soma em Outros. Só o Faturamento o mostra separado. */
const CATEGORIA_PEDAGIO = {
  chave: 'pedagio',
  ico: '🛣️',
  nome: 'Pedágio',
  tipo: 'RDM',
  subtipo: 'Pedágio',
  sub: 'Praças e recibos de pedágio.',
};
/* Manutenção de Veículos (05/11/2026): mesmo caminho do Pedágio. Tira a oficina e a revisão de Outros, onde se perdiam na gestão. */
const CATEGORIA_MANUTENCAO = {
  chave: 'manutencao',
  ico: '🔧',
  nome: 'Manutenção de Veículos',
  tipo: 'RDM',
  subtipo: 'Manutenção de Veículos',
  sub: 'Oficina, borracharia, peças e revisão.',
};
/* Exames (05/11/2026): mesmo caminho do Pedágio e da Manutenção. */
const CATEGORIA_EXAMES = {
  chave: 'exames',
  ico: '🩺',
  nome: 'Exames',
  tipo: 'RDM',
  subtipo: 'Exames',
  sub: 'Exames médicos: admissional, periódico e demissional.',
};
const CATEGORIAS_LANCAMENTO = [
  ...CATEGORIAS_CV.slice(0, -1),
  CATEGORIA_PEDAGIO,
  CATEGORIA_MANUTENCAO,
  CATEGORIA_EXAMES,
  CATEGORIAS_CV.at(-1),
];

/* painéis e filtros: os seis impostos aparecem juntos, como Impostos */
const CATEGORIAS_TODAS = [...CATEGORIAS_LANCAMENTO, CATEGORIA_LOCACAO, CATEGORIA_CONTABILIDADE, CATEGORIA_IMPOSTOS];

function _categoriaCV(chave) {
  return [...CATEGORIAS_TODAS, ...CATEGORIAS_IMPOSTO].find((c) => c.chave === chave) || null;
}

/* De uma nota para a categoria do CV (a mesma conta que o relatório faz). */
function _chaveCategoriaDaNota(n) {
  if (!n) return 'outros';
  if (n.tipo === 'RDA') return 'alimentacao';
  const s = String(n.subtipo || '').toLowerCase();
  if (s.startsWith('abast')) return 'abastecimento';
  if (s.startsWith('hosp')) return 'hospedagem';
  return 'outros';
}

/* A mesma nota na categoria que foi lançada (06/11/2026): é o que a Equipe mostra. As planilhas e os painéis pessoais seguem com
   _chaveCategoriaDaNota, onde Pedágio, Manutenção e as demais somam em Outros. Categoria nova entra sozinha pela lista. */
function _chaveCategoriaDetalhe(n) {
  const chave = _chaveCategoriaDaNota(n);
  if (chave !== 'outros' || !n) return chave;
  if (_ehLocacao(n.subtipo)) return 'locacao';
  if (n.tipo === 'RDM' && _ehImposto(n.subtipo)) return 'impostos';
  const s = String(n.subtipo || '').toLowerCase();
  return CATEGORIAS_TODAS.find((c) => c.subtipo && c.subtipo.toLowerCase() === s)?.chave || 'outros';
}

/* ─── Resumo de gastos e saldo devedor (22/09/2026) ──────────────
   Pedido do Cleiton: dentro de Despesas, um resumo de RDA e RDM "para ter
   ideia do que tem para receber e ter um controle"; e, quando a empresa
   estiver devendo mais de R$ 1.500 a alguém, um alerta para o gestor.

   Saldo devedor = o que a EMPRESA deve ao colaborador, acumulado até o mês:
     • regime RDM/RDA → gastos − repasses recebidos;
     • regime CV      → repasses registrados − repasses recebidos
       (as notas do cartão não entram: quem pagou foi a empresa).
   Positivo = a empresa deve; negativo = o colaborador está com dinheiro
   da empresa para gastar. */
const LIMITE_DEVEDOR = 1500;

function _devedorDe(ns, rs, mes, ano, ehCv, tipo = null) {
  const k = ano * 12 + mes;
  /* Faturamento (pagamento='empresa') não é dívida da empresa COM o
     colaborador — quem pagou foi a empresa, direto. _naoEhFaturamento não
     mexe com repasse (que não tem campo pagamento, só destino). */
  const ate = (o) =>
    !o.deleted && Number(o.ano) * 12 + Number(o.mes) <= k && (!tipo || o.tipo === tipo) && _naoEhFaturamento(o);
  if (ehCv) {
    /* 24/09/2026: no cartão corporativo a dívida NÃO vem de pedidos — vem
       das notas que a pessoa pagou do próprio bolso, que é o que a aba CV
       REEMBOLSO soma na planilha. Dela se abate o que a empresa já
       transferiu (coluna "REEMBOLSO DE:"). A recarga do cartão fica fora:
       aquele dinheiro foi para o cartão, não para a conta da pessoa.
       04/11/2026: o filtro por tipo vale aqui também (reembolso RDM e RDA, como a ficha e a planilha);
       antes ignorava e o aviso "RDM a receber" do C.V. mostrava a soma dos dois. */
    const ateData = (o) => !o.deleted && Number(o.ano) * 12 + Number(o.mes) <= k && (!tipo || o.tipo === tipo);
    const doBolso = _soma(ns.filter((n) => ateData(n) && n.pagamento === 'carteira'));
    const repassado = _soma(rs.filter((r) => ateData(r) && _repasseEhRecebido(r) && _repasseEhCarteira(r)));

    return doBolso - repassado;
  }

  /* 04/11/2026: recarga de quem saiu do C.V. é do cartão, fica fora como em _saldoAcumuladoAte e nas planilhas */
  return _soma(ns.filter(ate)) - _soma(rs.filter((r) => ate(r) && _repasseEhRecebido(r) && _repasseEhCarteira(r)));
}

/* C.V.: a dívida é uma só, mas o que a compõe são as notas pagas do bolso
   (pagamento='carteira') até o mês — aqui separadas em RDM e RDA para o
   gestor controlar o gasto por categoria (19/10/2026, pedido do Cleiton). */
function _gastoBolsoPorTipo(ns, mes, ano) {
  const k = ano * 12 + mes,
    r = { RDM: 0, RDA: 0 };
  ns.forEach((n) => {
    if (n.deleted || n.pagamento !== 'carteira' || Number(n.ano) * 12 + Number(n.mes) > k) return;
    if (n.tipo === 'RDM' || n.tipo === 'RDA') r[n.tipo] += _n(n.valor);
  });
  return r;
}

/* C.V.: cartão corporativo no ANO do filtro — é o que a planilha mostra
   (TOTAL DE GASTO ACUMULADO | TOTAL RECEBIDO | SALDO = anterior + recebido − gasto).
   Gasto = notas pagas no cartão (nem do bolso, nem Faturamento), separado em
   RDM/RDA só para controle; recebido = recargas, um saldo só (19/10/2026).
   04/11/2026: o saldo parte do que veio dos anos anteriores (r.anterior). */
function _cartaoPorTipo(ns, rs, mes, ano) {
  const r = {
    gasto: { RDM: 0, RDA: 0 },
    total: 0,
    recarga: 0,
    anterior: Gestor.saldoAnoAnterior(ns, rs, ano).cartao,
    saldo: 0,
  };
  ns.forEach((n) => {
    if (n.deleted || Number(n.ano) !== ano || !_notaDoCartao(n)) return;
    r.total += _n(n.valor);
    if (r.gasto[n.tipo] != null) r.gasto[n.tipo] += _n(n.valor);
  });
  rs.forEach((x) => {
    if (!x.deleted && Number(x.ano) === ano && x.destino === 'recarga' && _repasseEhRecebido(x))
      r.recarga += _n(x.valor);
  });
  r.saldo = r.anterior + r.recarga - r.total;
  return r;
}

const _histEq = { dados: null, em: 0, buscando: false }; // histórico de TODOS no servidor; cache de 60 s
function _histEquipeServidor() {
  if (!_veEquipe() || !sb || DEMO_MODE || !navigator.onLine) return _histEq.dados;
  if (!_histEq.buscando && Date.now() - _histEq.em > 60000) {
    _histEq.buscando = true;
    /* 04/12/2026 (simulações): uma chamada só, com as notas já somadas por pessoa, tipo, ano, mês e pagamento — os
       únicos campos que as contas deste histórico leem. Antes vinham todas as notas de todos os anos a cada 60 s.
       Servidor antigo (sem /gestao/historico): as duas listas de antes. */
    const listas = () =>
      Promise.all([
        sb.notas.list({ deleted: '0', fields: 'user_id,tipo,valor,mes,ano,deleted,pagamento' }),
        sb.repasses.list({ deleted: '0' }),
      ]);
    (sb.gestao?.historico
      ? sb.gestao
          .historico()
          .then((h) => (h && Array.isArray(h.notas) && Array.isArray(h.repasses) ? [h.notas, h.repasses] : listas()))
          .catch(() => listas())
      : listas()
    )
      .then(([n, r]) => {
        if (Array.isArray(n) && Array.isArray(r)) _histEq.dados = { notas: n, repasses: r };
      })
      .catch(() => {})
      .finally(() => {
        _histEq.buscando = false;
        _histEq.em = Date.now();
        atualizarNotificacoes().catch(() => {}); // o sino também sai do número do servidor
        const el = document.getElementById('aviso-equipe-topo'); // a janela do aviso aberta troca "carregando" pelos números
        if (el) el.outerHTML = _avisoEquipeDevedoraHTML();
        if (viewAtual === 'inicio') _repintarPendInicio();
      });
  }
  return _histEq.dados;
}

/* Colaboradores da equipe acima do limite (gestor/admin; usa o que já está
   no aparelho — notasEquipe/repassesEquipe — sem pedir nada ao servidor). */
const K_DEVEDORA = 'devedora_ultima_v1';
let _devedoraUltima = [];
function _equipeDevedora(mes = filMes, ano = filAno) {
  if (!_ehGestorOuAdmin()) return [];
  const porUser = {};
  const junta = (arr, campo) =>
    arr.forEach((o) => {
      if (o.deleted || !o.user_id) return;
      (porUser[o.user_id] = porUser[o.user_id] || { ns: [], rs: [] })[campo].push(o);
    });
  /* 20/10/2026 (Cleiton: "entra numa ficha, volta, e os outros somem"): a lista do aviso vem do histórico do SERVIDOR
     (o mesmo que a Equipe usa), não da cópia local do aparelho, que muda de conteúdo e fazia colaboradores sumirem e
     recargas ficarem de fora. Sem rede/antes de chegar, cai na cópia local. */
  const srv = _histEquipeServidor();
  if (srv) {
    junta(srv.notas, 'ns');
    junta(srv.repasses, 'rs');
  }
  /* 24/10/2026 ("aparece e some", produção): a cópia local da equipe é só para quem está SEM rede. Com rede, o aviso
     espera o servidor responder — antes ele nascia da cópia local (que não bate com o servidor), aparecia e sumia
     quando o número certo chegava. Na produção ninguém passava de R$ 1.500 e o aviso piscava mesmo assim. */
  else if (_veEquipe() && sb && !DEMO_MODE && navigator.onLine) {
    if (!_devedoraUltima.length) {
      // reabriu o app: usa a última lista guardada desta conta até o servidor responder
      try {
        const o = JSON.parse(localStorage.getItem(K_DEVEDORA) || 'null');
        if (o && o.uid === user?.id && Array.isArray(o.lista)) _devedoraUltima = o.lista;
      } catch (_) {}
    }
    return _devedoraUltima;
  } else {
    junta(notasEquipe, 'ns');
    junta(repassesEquipe, 'rs');
  }
  if (user?.id) {
    porUser[user.id] = { ns: notas.filter((n) => !n.deleted), rs: repasses.filter((r) => !r.deleted) };
  }
  const lista = Object.entries(porUser)
    .filter(([id]) => id === user?.id || equipePorId[id]) // sem o perfil não dá para saber o regime: não chuta com o do admin
    .map(([id, d]) => {
      const quem = id === user?.id ? user : equipePorId[id];
      return {
        id,
        nome: (id === user?.id ? user?.nome : equipePorId[id]?.nome) || 'Colaborador',
        valor: _devedorDe(d.ns, d.rs, mes, ano, _usaCartao(quem), 'RDM'), // só RDM (22/09/2026)
        rda: _devedorDe(d.ns, d.rs, mes, ano, _usaCartao(quem), 'RDA'),
        cv: _usaCartao(quem),
        bolso: _usaCartao(quem) ? _gastoBolsoPorTipo(d.ns, mes, ano) : null,
        cartao: _usaCartao(quem) ? _cartaoPorTipo(d.ns, d.rs, mes, ano) : null,
        total: _devedorDe(d.ns, d.rs, mes, ano, _usaCartao(quem)),
      };
    })
    .filter((c) => c.valor > LIMITE_DEVEDOR)
    .sort((a, b) => b.valor - a.valor);
  if (srv) {
    _devedoraUltima = lista;
    try {
      localStorage.setItem(K_DEVEDORA, JSON.stringify({ uid: user?.id, lista }));
    } catch (_) {}
  }
  return lista;
}

/* Bloco "Resumo do mês" do hub: RDA, RDM e o que há para receber. */
function _resumoHub() {
  const doMes = (t) =>
    notas.filter((n) => !n.deleted && n.tipo === t && n.mes === filMes && n.ano === filAno && _naoEhFaturamento(n));
  const rda = doMes('RDA'),
    rdm = doMes('RDM');
  const cv = _usaCartao();
  const ns = notas.filter((n) => !n.deleted),
    rs = repasses.filter((r) => !r.deleted);
  const devedor = _devedorDe(ns, rs, filMes, filAno, cv);
  const devedorRdm = _devedorDe(ns, rs, filMes, filAno, cv, 'RDM');
  /* 22/09/2026: o aviso é SÓ pelo devedor de RDM e SÓ para gestor/admin —
     o colaborador vê os números, mas não é cobrado pelo app. */
  const acima = _ehGestorOuAdmin() && devedorRdm > LIMITE_DEVEDOR;

  /* 25/09/2026: no regime de cartão não existe RDA x RDM — o gasto se divide
     nas quatro categorias da planilha. O resumo segue a mesma divisão. */
  const ehCartao = _usaCartao();
  const doMesTodas = notas.filter((n) => !n.deleted && n.mes === filMes && n.ano === filAno && _naoEhFaturamento(n));
  const porCategoria = CATEGORIAS_CV.map((c) => ({
    c,
    arr: doMesTodas.filter((n) => _chaveCategoriaDaNota(n) === c.chave),
  }));

  const linha = (ico, sigla, arr) => `
    <div class="res-col">
      <span class="res-ico">${ico}</span>
      <span class="res-sigla">${sigla}</span>
      <span class="res-val">${brl(_soma(arr))}</span>
      <span class="res-sub">${arr.length} nota${arr.length === 1 ? '' : 's'}</span>
    </div>`;

  const rotulo = cv ? 'Repasse a receber' : 'A receber da empresa';

  /* 22/09/2026: "especificar os gastos no resumo a receber e apontar os
     gastos RDM/RDA e os valores por mês" — o que forma o valor a receber,
     separado por aba e mês a mês. No regime CV, "gasto" aqui é o repasse
     registrado (nota do cartão não é dívida da empresa com a pessoa). */
  const devedorRda = _devedorDe(ns, rs, filMes, filAno, cv, 'RDA');
  const gastoDe = (t, mes) =>
    cv
      ? _soma(rs.filter((r) => r.tipo === t && r.mes === mes && r.ano === filAno && _repasseEhPedido(r)))
      : _soma(ns.filter((n) => n.tipo === t && n.mes === mes && n.ano === filAno));
  const recebidoDe = (t, mes) =>
    _soma(
      rs.filter(
        (r) => r.tipo === t && r.mes === mes && r.ano === filAno && _repasseEhRecebido(r) && _repasseEhCarteira(r)
      )
    );

  /* 23/09/2026: no regime de dinheiro em conta o RDA e o RDM são contas
     separadas — o valor a receber sai por aba, não somado. Cada caixa diz
     também o estado: a receber, adiantado (recebeu mais do que gastou) ou
     em dia. */
  const caixaRec = (ico, sigla, v) => {
    const estado = v > 0 ? 'receber' : v < 0 ? 'adiantado' : 'zerado';
    const legenda = v > 0 ? 'a receber' : v < 0 ? 'adiantado com você' : 'em dia';
    return `
      <div class="res-rec ${estado}">
        <span class="res-rec-top">${ico} ${sigla}</span>
        <span class="res-rec-val">${brl(Math.abs(v))}</span>
        <span class="res-rec-sub">${legenda}</span>
      </div>`;
  };
  const tabelaAba = (ico, tipo) => {
    const linhas = [];
    for (let m = 12; m >= 1; m--) {
      const g = gastoDe(tipo, m),
        rec = recebidoDe(tipo, m);
      if (g || rec) linhas.push({ m, g, rec, falta: g - rec });
    }
    if (!linhas.length) return '';
    const mostra = linhas.slice(0, 6);
    return `
      <div class="res-tab-tit">${ico} ${tipo} — mês a mês</div>
      <table class="res-tab">
        <tr><th>Mês</th><th>${cv ? 'Repasse' : 'Gasto'}</th><th>Recebido</th><th>A receber</th></tr>
        ${mostra
          .map(
            (l) => `
        <tr>
          <td>${MESES[l.m - 1]}</td>
          <td>${brl(l.g)}</td>
          <td>${brl(l.rec)}</td>
          <td class="${l.falta > 0 ? 'pos' : l.falta < 0 ? 'neg' : ''}">${brl(l.falta)}</td>
        </tr>`
          )
          .join('')}
      </table>
      ${linhas.length > mostra.length ? `<div class="res-tab-mais">+ ${linhas.length - mostra.length} mês(es) em ${filAno} — veja tudo em RDM/RDA e Planilhas.</div>` : ''}`;
  };

  /* No cartão o quadro mostra o reembolso numa caixa só (RDM + RDA); aberto por tipo fica no Painel e em C.V. e Planilha. */
  const tabelaCarteira = () => {
    const linhas = [];
    for (let m = 12; m >= 1; m--) {
      const g = _soma(ns.filter((n) => n.pagamento === 'carteira' && n.mes === m && n.ano === filAno));
      const rec = _soma(
        rs.filter((r) => r.mes === m && r.ano === filAno && _repasseEhRecebido(r) && _repasseEhCarteira(r))
      );
      if (g || rec) linhas.push({ m, g, rec, falta: g - rec });
    }
    if (!linhas.length) return '';
    const mostra = linhas.slice(0, 6);
    return `
      <div class="res-tab-tit">💵 Repasse — mês a mês</div>
      <table class="res-tab">
        <tr><th>Mês</th><th>Do bolso</th><th>Recebido</th><th>A receber</th></tr>
        ${mostra
          .map(
            (l) => `
        <tr>
          <td>${MESES[l.m - 1]}</td>
          <td>${brl(l.g)}</td>
          <td>${brl(l.rec)}</td>
          <td class="${l.falta > 0 ? 'pos' : l.falta < 0 ? 'neg' : ''}">${brl(l.falta)}</td>
        </tr>`
          )
          .join('')}
      </table>
      ${linhas.length > mostra.length ? `<div class="res-tab-mais">+ ${linhas.length - mostra.length} mês(es) em ${filAno} — veja tudo em C.V. e Planilha.</div>` : ''}`;
  };

  const detalhe = ehCartao
    ? `
    <div class="res-rec-tit">${rotulo}</div>
    <div class="res-recs">
      ${caixaRec('💵', 'Repasse', devedor)}
    </div>
    ${tabelaCarteira()}`
    : `
    <div class="res-rec-tit">${rotulo} — por aba</div>
    <div class="res-recs">
      ${caixaRec('🍽️', 'RDA', devedorRda)}
      ${caixaRec('💼', 'RDM', devedorRdm)}
    </div>
    ${tabelaAba('🍽️', 'RDA')}
    ${tabelaAba('💼', 'RDM')}`;

  /* 19/10/2026, pedido do Cleiton (print com seta: "recolher para resumir
     informação"): o quadro todo recolhe. Recolhido, sobra só o que importa —
     quanto há para receber, por aba (ou o repasse, no cartão) — e o aviso de
     limite, que não pode sumir junto. O cabeçalho é o botão (alvo ≥ 44 px). */
  const recolhido = _resumoHubRecolhido;
  const cab = `
    <button type="button" class="res-cab" aria-expanded="${!recolhido}" aria-controls="resumo-corpo" onclick="alternarResumoHub()">
      <span class="res-cab-tit">Resumo de ${MESES[filMes - 1]} ${filAno}</span>
      <span class="res-cab-acao"><span>${recolhido ? 'Expandir' : 'Recolher'}</span><span class="res-cab-seta" aria-hidden="true">${recolhido ? '▸' : '▾'}</span></span>
    </button>`;
  const avisoLimite = acima
    ? `<div class="res-alerta">⚠️ <b>RDM ${brl(devedorRdm)}</b> — acima do limite de ${brl(LIMITE_DEVEDOR)}. Veja o detalhe em <b>RDM/RDA e Planilhas</b>.</div>`
    : '';
  const corpo = recolhido
    ? `
    <div class="res-card res-card-mini ${acima ? 'alerta' : ''}" id="resumo-corpo" onclick="alternarResumoHub()">
      <div class="res-recs">
        ${
          ehCartao
            ? caixaRec('💵', 'Repasse', devedor)
            : caixaRec('🍽️', 'RDA', devedorRda) + caixaRec('💼', 'RDM', devedorRdm)
        }
      </div>
      ${avisoLimite}
    </div>`
    : `
    <div class="res-card ${acima ? 'alerta' : ''}" id="resumo-corpo" onclick="switchView('saldo')">
      <div class="res-linha ${ehCartao ? 'res-linha-4' : ''}">
        ${
          ehCartao
            ? porCategoria.map(({ c, arr }) => linha(c.ico, c.nome, arr)).join('')
            : linha('🍽️', 'RDA', rda) + linha('💼', 'RDM', rdm)
        }
      </div>
      ${detalhe}
      ${avisoLimite}
    </div>`;

  return `
    <div id="resumo-hub">
    ${cab}
    ${corpo}
    </div>`;
}

/* 19/10/2026, pedido do Cleiton (print com seta: "essa notificação pode ir
   para a página inicial"): o aviso de colaboradores acima do limite de RDM
   saiu do Resumo da tela Despesas e sobe para o TOPO do Início do gestor/admin,
   onde ele vê assim que abre o app. Só aparece se houver alguém acima. */
function _avisoEquipeDevedoraHTML() {
  const outros = _equipeDevedora().filter((c) => c.id !== user?.id);
  if (!outros.length) return '';
  /* Cartão interativo (19/10/2026, pedido do Cleiton): uma linha por
     colaborador. Quem usa a carteira/RDA-RDM vê o a receber de RDM e de RDA
     separados, com um botão de repasse para cada aba (já com aba e valor
     preenchidos; o valor continua editável). No cartão corporativo (C.V.) é
     igual, e há também a recarga. 04/11/2026: o C.V. tinha um botão só com o total,
     mas o formulário pede um tipo e o reembolso é por tipo: pagar a sugestão nunca zerava os dois. */
  const linhas = outros
    .map((c) => {
      const id = _at(c.id);
      const btn = (rot, fn, extra = '') =>
        `<button type="button" class="res-eq-btn" data-uid="${id}" onclick="${fn}(this.dataset.uid${extra})">${rot}</button>`;
      /* RDA negativo não é "a receber": com sinais diferentes a frase diz quem deve (04/11/2026) */
      const aReceberCv =
        c.rda < -0.004
          ? `RDM <b>${brl(c.valor)}</b>${_comSentido(c.valor, true)} · RDA <b>${Gestor.brlInteiro(c.rda)}</b>${_comSentido(c.rda, true)}`
          : `RDM <b>${brl(c.valor)}</b> · RDA <b>${brl(c.rda)}</b> a receber`;
      const info =
        c.cv && !_histEq.dados
          ? `<span>C.V. · carregando os valores do servidor…</span>`
          : c.cv
            ? `<span>C.V. · ${aReceberCv}</span><span>Gasto do bolso: RDM <b>${brl(c.bolso.RDM)}</b> · RDA <b>${brl(c.bolso.RDA)}</b></span><span>Cartão ${filAno}: gasto <b>${brl(c.cartao.total)}</b> (RDM ${brl(c.cartao.gasto.RDM)} · RDA ${brl(c.cartao.gasto.RDA)}) − recargas <b>${brl(c.cartao.recarga)}</b></span><span>Saldo do ano anterior: <b>${Gestor.brlInteiro(c.cartao.anterior || 0)}</b>${_comSentido(c.cartao.anterior)}</span><span>Saldo do cartão: <b>${brl(c.cartao.saldo)}</b>${c.cartao.saldo < 0 ? ' (a empresa deve)' : ''}</span>`
            : `<span>RDM <b>${brl(c.valor)}</b> · RDA <b>${brl(c.rda)}</b> a receber</span>`;
      /* Lote 1 (17/11/2026): se a pessoa já pediu, o botão paga O PEDIDO ("✔ Pagar o pedido de R$ X") — lançar outro repasse
       por cima do pedido aberto era o caminho do pagamento em dobro. Recarga segue a mesma regra. */
      const abertos =
        typeof repassesEquipe !== 'undefined' && typeof _repassePendente === 'function'
          ? (repassesEquipe || []).filter((r) => _repassePendente(r) && r.user_id === c.id)
          : [];
      const pedidoDe = (tipo, recarga) =>
        abertos.find((r) => (r.destino === 'recarga') === recarga && (recarga || r.tipo === tipo));
      const pagar = (r) =>
        `<button type="button" class="res-eq-btn res-eq-pagar" data-pedido="${_at(r.id)}" onclick="abrirModalAtenderPedido(this.dataset.pedido)">✔ Pagar o pedido de ${esc(brl(r.valor))}${r.destino === 'recarga' ? ' (recarga)' : ' (' + esc(r.tipo) + ')'}</button>`;
      const ouPedido = (r, botao) => (r ? pagar(r) : botao);
      const acoes =
        ouPedido(pedidoDe('RDM', false), btn('💵 Repasse RDM', 'lancarRepasseDoAviso', ",'RDM'")) +
        (c.rda > 0.004 || pedidoDe('RDA', false)
          ? ouPedido(pedidoDe('RDA', false), btn('💵 Repasse RDA', 'lancarRepasseDoAviso', ",'RDA'"))
          : '') +
        (c.cv || pedidoDe(null, true)
          ? ouPedido(pedidoDe(null, true), c.cv ? btn('💳 Recarga', 'lancarRecargaDoAviso') : '')
          : '');
      return `
      <div class="res-eq-linha">
        <div class="res-eq-quem"><b>${esc(c.nome)}</b>${info}</div>
        <div class="res-eq-acoes">${acoes}${btn('🔎 Ver cartão', 'verCartaoDoColaborador')}</div>
      </div>`;
    })
    .join('');
  return `
    <div class="res-card alerta res-equipe res-equipe-topo" id="aviso-equipe-topo">
      <div class="res-alerta" style="margin:0 0 6px">🔔 <b>${outros.length} ${outros.length === 1 ? 'colaborador' : 'colaboradores'}</b> com <b>RDM</b> a receber acima de ${brl(LIMITE_DEVEDOR)}</div>
      ${linhas}
      <button type="button" class="res-eq-ver" onclick="abrirNotificacoes()">Ver notificações ›</button>
    </div>`;
}
function lancarRepasseDoAviso(id, tipo) {
  const c = equipePorId[id];
  if (!c) return;
  const dev = _equipeDevedora().find((x) => x.id === id);
  const v = dev ? (tipo === 'RDA' ? dev.rda : dev.valor) : 0;
  const pre = {};
  if (tipo) pre.tipo = tipo;
  if (v > 0.004) pre.valor = v.toFixed(2);
  abrirFormRepasse(
    'received',
    Object.keys(pre).length ? pre : null,
    { id: c.id, nome: c.nome || c.email || 'colaborador' },
    _ehCV(c) ? 'carteira' : null
  );
}
/* Abre o cartão (ficha) do colaborador na Equipe — o mesmo caminho do
   "Editar nota de colaborador" do Início (20/10/2026, pedido do Cleiton). */
function verCartaoDoColaborador(id) {
  Gestor.abrirDireto(id);
  switchView('equipe');
}
function lancarRecargaDoAviso(id) {
  const c = equipePorId[id];
  if (!c) return;
  abrirFormRepasse('received', null, { id: c.id, nome: c.nome || c.email || 'colaborador' }, 'recarga');
}

/* Recolher/expandir o Resumo do mês (19/10/2026). A escolha fica no aparelho
   (localStorage dentro de try/catch — o app funciona sem ele). Redesenha só
   o bloco, para não perder a posição da rolagem, e devolve o foco ao botão
   (quem navega por teclado/leitor de tela não fica perdido). */
let _resumoHubRecolhido = false;
try {
  _resumoHubRecolhido = localStorage.getItem('pm_resumo_recolhido') === '1';
} catch (_) {}

function alternarResumoHub() {
  _resumoHubRecolhido = !_resumoHubRecolhido;
  try {
    localStorage.setItem('pm_resumo_recolhido', _resumoHubRecolhido ? '1' : '0');
  } catch (_) {}
  const el = $('resumo-hub');
  if (!el) {
    renderDespesas();
    return;
  }
  el.outerHTML = _resumoHub();
  document.querySelector('#resumo-hub .res-cab')?.focus({ preventScroll: true });
}

/* O QR abre a câmera e só depois monta os dados: a escolha fica guardada
   aqui até o formulário nascer. */
let _pagamentoPreEscolhido = null;
let _faturamentoPreEscolhido = null; // QR de Faturamento: dono e pagamento esperam a leitura terminar

/* Quem desistiu da câmera não pode deixar escolha guardada: a próxima nota comum nasceria como Faturamento. */
function _limparPreEscolhas() {
  _abaPreEscolhida = null;
  _pagamentoPreEscolhido = null;
  _faturamentoPreEscolhido = null;
}
/* Faturamento (25/09/2026): pagamento='empresa' definido de fora do campo
   Pagamento (que só existe pra CV) — ver abrirFormNota/_salvarNotaInterno. */
let _pagamentoForcado = null;
/* Faturamento sem colaborador (28/09/2026): true quando o gestor pulou a
   escolha de colaborador, ou está editando uma nota que já nasceu assim —
   força user_id=null no payload final, ignorando os vários "|| user?.id"
   que existem pra nota normal (ver _salvarNotaInterno, _cpfDoDono). */
let _semColaboradorForcado = false;

function _abaCard(tipo) {
  const a = ABAS_DESPESA[tipo];
  const aberta = _abaDespesa === tipo;
  /* no C.V. a aba conta só a forma de pagamento escolhida antes: cartão ou repasse */
  const doPag = (n) => !_pagamentoCV || (_pagamentoCV === 'carteira' ? n.pagamento === 'carteira' : _notaDoCartao(n));
  const doMes = notas.filter((n) => !n.deleted && n.tipo === tipo && n.mes === filMes && n.ano === filAno && doPag(n));
  const total = doMes.reduce((s, n) => s + _n(n.valor), 0);
  const mesTxt = doMes.length
    ? `${MESES[filMes - 1]}: ${brlCurto(total)} · ${doMes.length} nota${doMes.length === 1 ? '' : 's'}`
    : `${MESES[filMes - 1]}: nenhuma nota`;
  return `
    <div class="aba-hero aba-hero-${tipo.toLowerCase()} ${aberta ? 'aberta' : ''}" id="aba-${tipo}">
      <span class="aba-hero-mes">${esc(mesTxt)}</span>
      <button class="aba-hero-cab" aria-expanded="${aberta}" onclick="abrirAbaDespesa('${tipo}')">
        <span class="aba-hero-ico">${a.ico}</span>
        <span class="aba-hero-txt">
          <span class="aba-hero-sigla">${tipo}</span>
          <span class="aba-hero-nome">${esc(a.nome)}</span>
          <span class="aba-hero-sub">${aberta ? 'Escolha como quer lançar 👇' : esc(a.sub)}</span>
        </span>
        <span class="aba-hero-seta">${aberta ? '▲' : '▼'}</span>
      </button>
      ${
        aberta
          ? `
      <div class="aba-hero-acoes">
        <button class="aba-acao aba-acao-destaque" onclick="lancarNaAba('${tipo}','qr')">
          <span class="aba-acao-ico">📷</span>
          <span class="aba-acao-txt">
            <span class="aba-acao-tit">Nota pelo QR Code</span>
            <span class="aba-acao-sub">Aponte a câmera: empresa, valor e data entram sozinhos.</span>
          </span>
        </button>
        <button class="aba-acao" onclick="lancarNaAba('${tipo}','manual')">
          <span class="aba-acao-ico">📝</span>
          <span class="aba-acao-txt">
            <span class="aba-acao-tit">Nota sem QR</span>
            <span class="aba-acao-sub">Recibo, DANFE ou NFS-e: foto ou arquivo.</span>
          </span>
        </button>
        <button class="aba-acao" onclick="lancarNaAba('${tipo}','lote')">
          <span class="aba-acao-ico">📚</span>
          <span class="aba-acao-txt">
            <span class="aba-acao-tit">Várias notas de uma vez</span>
            <span class="aba-acao-sub">Fotografe uma nota atrás da outra (com o QR na foto), confira e envie todas.</span>
          </span>
        </button>
      </div>`
          : ''
      }
    </div>`;
}

function abrirAbaDespesa(tipo) {
  _abaDespesa = _abaDespesa === tipo ? null : tipo; // tocar de novo fecha
  renderDespesas();
  if (_abaDespesa) {
    const el = $('aba-' + _abaDespesa);
    if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 40);
  }
}

/* Lança já na aba escolhida: o modal não pergunta RDA/RDM de novo (o botão
   "Trocar" continua lá, para o caso de a pessoa ter aberto a aba errada). */
function lancarNaAba(tipo, modo) {
  _limparPreEscolhas();
  _abaPreEscolhida = tipo;
  if (_pagamentoCV) _pagamentoPreEscolhido = _pagamentoCV; // C.V.: a forma de pagamento já foi escolhida antes da aba
  if (modo === 'qr') iniciarQR();
  else if (modo === 'lote') {
    // 20/11/2026: várias notas direto da aba, câmera em sequência já aberta
    const base = { tipo, ...(_pagamentoPreEscolhido ? { pagamento: _pagamentoPreEscolhido } : {}) };
    _limparPreEscolhas();
    LoteNotas.abrirComCamera(base);
  } else abrirSeletorTipoLancamento({ _manual: true, tipo });
}

function renderDespesas() {
  _voltarRodape(null);
  if (_ehCV() && _pagamentoCV) _voltarRodape('trocarPagamentoCV()', '‹ Forma de pagamento'); // nível interno: volta à escolha cartão/repasse
  $('app-content').innerHTML = `
  <div class="db-container">
    <div class="ini-ola">
      <h2>🧾 Petermann – Despesas</h2>
      <span>${_usaCartao() ? 'Notas do cartão, painel e saldo' : 'Notas RDA / RDM, painel e saldo'}</span>
    </div>

    ${
      _ehContabilidade()
        ? `
    <div class="ini-dica">👀 Perfil <b>Contador</b>: consulta e relatórios. Lançamentos são feitos pelos colaboradores.</div>`
        : `
    ${
      _ehCV() && !_pagamentoCV
        ? `
    <div class="ini-titulo">Como esta nota foi paga?</div>
    ${PAGAMENTOS_CV.map(
      (p) => `
      <button class="pnl pnl-atalho pag-cv-card" style="margin-bottom:10px" onclick="escolherPagamentoCV('${p.chave}')">
        <span class="pnl-conteudo">
          <span class="pnl-ico">${p.ico}</span>
          <span class="pnl-tit">${esc(p.nome)}</span>
          <span class="pnl-sub">${esc(p.sub)}</span>
        </span>
      </button>`
    ).join('')}
    `
        : `
    ${
      _ehCV()
        ? `
    <div class="pag-cv-escolhido">
      <span>${_pagamentoCVInfo(_pagamentoCV)?.ico || ''} <b>${esc(_pagamentoCVInfo(_pagamentoCV)?.nome || '')}</b></span>
      <button class="btn btn-sm btn-outline" onclick="trocarPagamentoCV()">Trocar</button>
    </div>`
        : ''
    }
    <div class="ini-titulo">Escolha a aba e lance a nota</div>
    ${_abaCard('RDA') + _abaCard('RDM')}`
    }
    ${_resumoHub()}`
    }
  </div>`;
}

/* ═══════════════════════════════════════════════════════════
   VIEW: INÍCIO — tela de entrada (pedido em 16/09/2026)
   Quem entra no sistema quer LANÇAR. Três ações grandes, em linguagem
   de quem está no campo, um resumo do mês e atalhos para o resto.
   Nada aqui é novo: só chama o que já existe (QR, Manual, Repasse).
═══════════════════════════════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════
   LANÇAMENTO DIÁRIO (13/10/2026, pedido do Cleiton: "criar alerta para o
   colaborador para não acumular notas mais de uma semana, lançamento
   diário"). Duas lembranças, só para a própria pessoa:
   1) faixa na Início contando os dias desde a última nota que ELA lançou
      (o mesmo carimbo created_at que o Rastreio da equipe usa para o
      gestor): 1 a 3 dias lembra, 4 a 6 avisa, 7 ou mais alerta;
   2) ao salvar uma nota NOVA com data de 7 dias atrás ou mais, avisa que
      ela ficou guardada tempo demais.
═══════════════════════════════════════════════════════════ */
const LANC_DIAS_AVISO = 4; // a partir daqui a faixa fica amarela
const LANC_DIAS_LIMITE = 7; // uma semana: faixa vermelha / nota atrasada
function _diaLocalMs(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  const d = new Date(v);
  if (isNaN(d)) return null;
  const p = FusoBR.partes(d); // um instante (agora, updated_at…) vale pelo DIA de Brasília
  return new Date(p.ano, p.mes - 1, p.dia).getTime();
}
function _diasAtras(v) {
  const dia = _diaLocalMs(v);
  return dia == null ? null : Math.round((_diaLocalMs(new Date()) - dia) / 86400000);
}
function _diasSemLancar() {
  let ultima = null;
  for (const n of notas) {
    if (n.deleted || (n.user_id && user?.id && n.user_id !== user.id) || !n.created_at) continue;
    if (!ultima || String(n.created_at) > String(ultima)) ultima = n.created_at;
  }
  return ultima ? _diasAtras(ultima) : null;
}
function _faixaLancamentoDiarioHTML() {
  if (_ehContabilidade()) return '';
  const dias = _diasSemLancar();
  if (dias == null || dias <= 0) return '';
  const quando = dias === 1 ? 'ontem' : `há <b>${dias} dias</b>`;
  if (dias >= LANC_DIAS_LIMITE)
    return `
    <div class="ini-dica ini-lanc ini-lanc-alerta" onclick="switchView('despesas')">🚨 Sua última nota foi lançada ${quando}: <b>já faz uma semana ou mais</b>. Lance hoje as notas que estão guardadas e, daqui pra frente, lance no dia do gasto.</div>`;
  if (dias >= LANC_DIAS_AVISO)
    return `
    <div class="ini-dica ini-lanc ini-lanc-aviso" onclick="switchView('despesas')">⏰ Sua última nota foi lançada ${quando}. <b>Não deixe as notas passarem de uma semana</b>: se teve gasto, lance hoje.</div>`;
  return `
    <div class="ini-dica ini-lanc" onclick="switchView('despesas')">📅 Lançamento é diário: sua última nota foi lançada ${quando}. Se teve gasto, lance hoje.</div>`;
}

/* Início compacto (06/11/2026, pedido do Cleiton): um botão principal e atalhos no lugar dos painéis empilhados, para o resumo, a
   semana e os lançamentos caberem perto do topo. As contas do resumo são as de sempre; "Lançar nota" é o mesmo texto em todo regime. */
function _iniAtalhos() {
  const a = (ico, rot, acao) => ({ ico, rot, acao });
  if (_ehContabilidade()) {
    return [
      a('👥', 'Equipe', "switchView('equipe')"),
      a('📁', 'Arquivos', "switchView('arquivos')"),
      a('🏢', 'Notas faturadas', 'abrirNotasFaturadas()'),
      a('🔎', 'Buscar', 'Busca.abrir()'),
    ];
  }
  const lista = _usaCartao()
    ? [
        a('💵', 'Repasse', "abrirFormRepasse(null, null, null, 'carteira')"),
        a('💳', 'Recarga', "abrirFormRepasse(null, null, null, 'recarga')"),
      ]
    : [a('💸', 'Pedir repasse', 'abrirFormRepasse()')];
  if (_ehGestorOuAdmin()) {
    lista.push(
      a('🗂️', 'Notas faturadas', 'abrirNotasFaturadas()'),
      a('🤝', 'Lançar repasse', 'iniciarRepasseColaborador()'),
      a('💳', 'Lançar recarga', 'iniciarRecargaColaborador()')
    );
    lista.push(a('📁', 'Arquivos', "switchView('arquivos')"));
    lista.push(a('👥', 'Equipe', "switchView('equipe')"));
    return lista;
  }
  lista.push(a('🧾', 'Minhas notas', 'irParaNotas()'), a('📊', 'Painel', "switchView('home')"));
  return lista;
}

/* Semana de domingo a sábado no fuso de Brasília. O dia conta pela data da nota, não pelo momento em que ela foi lançada. */
function _iniDiasDaSemana() {
  const hoje = FusoBR.hojeISO();
  const base = new Date(hoje + 'T12:00:00Z');
  const dow = base.getUTCDay();
  return ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((letra, i) => {
    const iso = new Date(base.getTime() + (i - dow) * 86400000).toISOString().slice(0, 10);
    const doDia = notas.filter((n) => !n.deleted && String(n.data || '').slice(0, 10) === iso);
    return { letra, iso, qtd: doDia.length, valor: _soma(doDia), hoje: iso === hoje, futuro: iso > hoje };
  });
}

let _iniDiaSel = null;
function iniTocarDia(iso) {
  const c = $('app-content'),
    y = c?.scrollTop || 0;
  _iniDiaSel = _iniDiaSel === iso ? null : iso;
  renderInicio();
  if (c) c.scrollTop = y;
}

function _iniSemanaHTML() {
  const dias = _iniDiasDaSemana();
  const comNota = dias.filter((d) => d.qtd > 0).length;
  const sel = dias.find((d) => d.iso === _iniDiaSel);
  return `<div class="ih-card">
    <div class="ih-linha"><b>📅 Esta semana</b><span class="ih-sub">lançou em ${comNota} de 7 dias</span></div>
    <div class="ih-dias">${dias.map((d) => `<button class="${d.qtd ? 'ok' : ''} ${d.hoje ? 'hoje' : ''} ${d.iso === _iniDiaSel ? 'sel' : ''}" ${d.futuro ? 'disabled' : ''} aria-label="${fmtDataBR(d.iso)}: ${d.qtd} nota${d.qtd === 1 ? '' : 's'}" onclick="iniTocarDia('${d.iso}')"><small>${d.letra}</small><i>${d.qtd || '·'}</i></button>`).join('')}</div>
    ${
      sel
        ? `<div class="ih-dia-info">${
            sel.qtd
              ? `<span>${fmtDataBR(sel.iso)} · ${sel.qtd} nota${sel.qtd === 1 ? '' : 's'} · ${brl(sel.valor)}</span><button class="ih-link" onclick="irParaNotas('dia:${sel.iso}')">ver ›</button>`
              : `<span>${fmtDataBR(sel.iso)} · nenhuma nota</span><button class="ih-link" onclick="switchView('despesas')">lançar ›</button>`
          }</div>`
        : ''
    }
  </div>`;
}

function _iniUltimosHTML(ultimas) {
  if (!ultimas.length)
    return `<div class="ini-dica">👆 Ainda não há lançamentos. Toque em <b>Lançar nota</b>, lá em cima, para começar.</div>`;
  return `<div class="ih-card">
    <div class="ih-linha"><b>Últimos lançamentos</b><button class="ih-link" onclick="irParaNotas()">ver todas ›</button></div>
    ${ultimas
      .map((n) => {
        const cat = _categoriaCV(_chaveCategoriaDetalhe(n));
        return `<div class="ih-nota" role="button" tabindex="0" data-nota="${_at(n.id)}" onclick="editarNota(this.dataset.nota)">
        <span class="ih-nota-i" aria-hidden="true">${cat?.ico || '🧾'}</span>
        <span class="ih-nota-t"><b>${esc(n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa'))}</b><small>${esc(cat?.nome || n.tipo)} · ${fmtDataBR(String(n.data || '').slice(0, 10))}</small>${n.sync_status === 'failed' || n.synced === false ? _statusNota(n) : ''}</span>
        <em>${Number(n.valor) > 0 ? brl(n.valor) : '⚠️ sem valor'}</em>
      </div>`;
      })
      .join('')}
  </div>`;
}

/* Hoje na equipe: vem do servidor, que tem as notas de todos. Sem internet o cartão fica oculto. */
const _INI_EQUIPE_CACHE_MS = 60000;
let _iniEquipe = { dono: null, em: 0, dia: null, notas: null };
async function _pintarEquipeHoje() {
  const alvo = $('ini-equipe-hoje');
  if (!alvo || !sb || !navigator.onLine || !_veEquipe()) return;
  const hoje = FusoBR.hojeISO();
  try {
    if (_iniEquipe.dono !== user?.id || _iniEquipe.dia !== hoje || Date.now() - _iniEquipe.em > _INI_EQUIPE_CACHE_MS) {
      const p = FusoBR.partes();
      const lista = await sb.notas.list({ ano: p.ano, mes: p.mes, deleted: '0', fields: 'user_id,valor,data,deleted' });
      _iniEquipe = {
        dono: user?.id,
        em: Date.now(),
        dia: hoje,
        notas: (lista || []).filter((n) => !n.deleted && String(n.data || '').slice(0, 10) === hoje),
      };
    }
  } catch (_) {
    return;
  }
  const ns = _iniEquipe.notas || [];
  const pessoas = new Set(ns.map((n) => n.user_id).filter(Boolean)).size;
  const fim = $('ini-equipe-hoje');
  if (!fim) return;
  /* 07/11/2026 (pedido do Cleiton sobre o print): tocar abre, logo abaixo, as notas de hoje da equipe com o cartão de nota
     de sempre (✏️ editar, 🗑 excluir, histórico, anexo) e um filtro por pessoa. Antes levava só para a Equipe. */
  fim.innerHTML = `<button class="ih-card ih-eq ${_iniEqAberto ? 'on' : ''}" aria-expanded="${_iniEqAberto}" onclick="alternarEquipeHoje()">
    <span class="ih-eq-i" aria-hidden="true">👥</span>
    <span class="ih-eq-t"><b>Hoje na equipe</b><small>${
      ns.length
        ? `${ns.length} nota${ns.length === 1 ? '' : 's'} · ${brl(_soma(ns))} · ${pessoas} ${pessoas === 1 ? 'pessoa lançou' : 'pessoas lançaram'}`
        : 'Nenhuma nota com a data de hoje'
    }</small>${ns.length ? `<span class="ih-eq-ver">${_iniEqAberto ? 'Esconder as notas ▲' : 'Ver e editar as notas ▼'}</span>` : ''}</span>
    <em aria-hidden="true">${_iniEqAberto ? '▲' : '›'}</em>
  </button><div id="ini-equipe-hoje-lista"></div>`;
  if (_iniEqAberto) _pintarListaEquipeHoje();
}

let _iniEqAberto = false; // lista das notas de hoje aberta no Início (fica aberta ao corrigir uma nota)
let _iniEqPessoa = null; // filtro por pessoa dessa lista
let _iniEqCompletas = { dia: null, em: 0, notas: null }; // as mesmas notas, com todos os campos para o cartão
function alternarEquipeHoje() {
  const ns = _iniEquipe.notas || [];
  if (!ns.length) {
    switchView('equipe');
    return;
  } // sem nota hoje: o toque leva à Equipe, como antes
  _iniEqAberto = !_iniEqAberto;
  if (!_iniEqAberto) _iniEqPessoa = null;
  _pintarEquipeHoje();
}
function _invalidarEquipeHoje() {
  _iniEquipe.em = 0;
  _iniEqCompletas.em = 0;
} // depois de corrigir/excluir: relê do servidor
function filtrarEquipeHoje(uid) {
  _iniEqPessoa = uid === null || _iniEqPessoa === uid ? null : String(uid);
  _pintarListaEquipeHoje();
}
async function _pintarListaEquipeHoje() {
  const alvo = $('ini-equipe-hoje-lista');
  if (!alvo) return;
  const hoje = FusoBR.hojeISO();
  if (
    _iniEqCompletas.dia !== hoje ||
    Date.now() - _iniEqCompletas.em > _INI_EQUIPE_CACHE_MS ||
    !_iniEqCompletas.notas
  ) {
    alvo.innerHTML =
      '<div class="ih-eq-lista"><div class="loading-state" style="padding:16px"><div class="spin"></div><p>Carregando as notas de hoje…</p></div></div>';
    try {
      const p = FusoBR.partes();
      const lista = await sb.notas.list({ ano: p.ano, mes: p.mes, deleted: '0' });
      _iniEqCompletas = {
        dia: hoje,
        em: Date.now(),
        notas: (lista || []).filter((n) => !n.deleted && String(n.data || '').slice(0, 10) === hoje),
      };
    } catch (e) {
      alvo.innerHTML = `<div class="ih-eq-lista"><div class="empty-state" style="padding:14px">Não deu para carregar as notas de hoje (${esc(e.message || 'sem conexão')}).</div></div>`;
      return;
    }
  }
  if (!$('ini-equipe-hoje-lista')) return; // a pessoa saiu do Início enquanto carregava
  garantirNotasNaLista(_iniEqCompletas.notas);
  /* a nota corrigida ou apagada aqui muda no objeto da lista do app (notasEquipe); a lista do dia usa esse, não a cópia */
  const todas = _iniEqCompletas.notas
    .map((n) => _notaPorId(n.id) || n)
    .filter((n) => !n.deleted && String(n.data || '').slice(0, 10) === hoje)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const nomeDe = (uid) => (uid ? equipePorId[uid]?.nome || 'Colaborador' : 'Faturamento geral');
  const porPessoa = new Map();
  todas.forEach((n) => {
    const k = n.user_id || '';
    const g = porPessoa.get(k) || { n: 0, v: 0 };
    g.n++;
    g.v += Number(n.valor) || 0;
    porPessoa.set(k, g);
  });
  if (_iniEqPessoa !== null && !porPessoa.has(_iniEqPessoa)) _iniEqPessoa = null;
  const vis = _iniEqPessoa === null ? todas : todas.filter((n) => (n.user_id || '') === _iniEqPessoa);
  const chip = (uid, rot, g) =>
    `<button type="button" class="btn btn-sm ${(_iniEqPessoa ?? null) === uid ? 'btn-primary' : 'btn-outline'}" data-uid="${_at(uid ?? '')}" onclick="filtrarEquipeHoje(${uid === null ? 'null' : 'this.dataset.uid'})">${rot} · ${g.n} · ${brl(g.v)}</button>`;
  alvo.innerHTML = `<div class="ih-eq-lista">
    <div class="ih-eq-filtro">${chip(null, 'Todos', { n: todas.length, v: _soma(todas) })}${[...porPessoa.entries()]
      .sort((a, b) => b[1].v - a[1].v)
      .map(([uid, g]) => chip(uid, esc(nomeDe(uid).split(' ')[0]), g))
      .join('')}</div>
    <div class="notas-list">${vis.map((n) => cardNotaHTML(n, 'ihthumb-')).join('') || '<div class="empty-state" style="padding:14px">Nenhuma nota.</div>'}</div>
    <button type="button" class="btn btn-outline btn-full" style="margin-top:8px" onclick="switchView('equipe')">👥 Abrir a Equipe ›</button>
  </div>`;
  _carregarMiniaturas(vis, 'ihthumb-').catch(() => {});
}

function renderInicio() {
  const A = _agregaPeriodo(filMes, filAno, 'mensal');
  _recalcularDuplicatas(notas);
  const contador = _ehContabilidade();

  const ultimas = [...notas]
    .filter((n) => !n.deleted)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .slice(0, 3);

  /* Resumo do mês (26/09/2026, pedido do Cleiton): RDM e RDA, ou Cartão e Carteira no C.V., cada um com o gasto do mês e o saldo.
     São as mesmas contas do Saldo. O saldo do ano anterior segue no Painel e em RDM/RDA e Planilhas. */
  let _tipos = [];
  if (!contador) {
    if (_usaCartao()) {
      const _sc = _saldosCvDoAno(
        notas.filter((n) => !n.deleted),
        repasses.filter((r) => !r.deleted),
        filAno
      );
      /* "acabando" fala de hoje: não acende em ano passado nem para quem nunca teve recarga */
      const _acabando = _sc.temRecarga && _sc.cartao < CARTAO_SALDO_MINIMO && filAno >= FusoBR.partes().ano;
      const _aReemb = -_sc.reemb.saldo;
      _tipos = [
        {
          k: 'cartao',
          sigla: '💳 Cartão',
          gasto: A.gastoCartao,
          txt: 'saldo ' + brl(_sc.cartao) + (_acabando ? ' · acabando' : ''),
          cls: _acabando ? 'receber' : 'adiantado',
        },
        {
          k: 'carteira',
          sigla: '💵 Carteira',
          gasto: A.gastoBolso,
          txt:
            _aReemb > 0.004
              ? brl(_aReemb) + ' a receber'
              : _aReemb < -0.004
                ? brl(-_aReemb) + ' reembolsado a mais'
                : 'reembolso em dia',
          cls: _aReemb > 0.004 ? 'receber' : 'adiantado',
        },
      ];
    } else {
      const _nsAll = notas.filter((n) => !n.deleted),
        _rsAll = repasses.filter((r) => !r.deleted);
      const lado = (k, gasto) => {
        const saldo = _devedorDe(_nsAll, _rsAll, filMes, filAno, false, k);
        return {
          k,
          sigla: k,
          gasto,
          txt: saldo > 0 ? brl(saldo) + ' a receber' : saldo < 0 ? brl(-saldo) + ' adiantado' : 'em dia',
          cls: saldo > 0 ? 'receber' : 'adiantado',
        };
      };
      _tipos = [lado('RDM', A.rdmG), lado('RDA', A.rdaG)];
    }
  }
  const resumo = contador
    ? ''
    : `<div class="ih-card">
    <div class="ih-linha">
      <span class="ih-mes"><button onclick="mudarMes(-1)" aria-label="Mês anterior">‹</button><b>${MESES_LONGO_ARQUIVOS[filMes]} ${filAno}</b><button onclick="mudarMes(1)" aria-label="Próximo mês">›</button></span>
      <button class="ih-link" onclick="switchView('home')">Painel ›</button>
    </div>
    <div class="ih-duo">${_tipos.map((t) => `<button class="ih-lado" onclick="irParaNotas('grupo:${t.k}')"><small>${t.sigla}</small><strong>${brl(t.gasto)}</strong><span class="ih-tag ${t.cls}">${esc(t.txt).replace(/(-?R\$\s?[\d.,]+)/, '<span class="ih-num">$1</span>')}</span></button>`).join('')}</div>
  </div>`;

  const pend = _pendenciasMenu();
  const atalhos = _iniAtalhos();
  $('app-content').innerHTML = `
  <div class="ih"><div class="ih-col">
    <button class="ih-busca" onclick="Busca.abrir()"><span aria-hidden="true">🔎</span> ${_veEquipe() ? 'Buscar nota, pessoa ou tela…' : 'Buscar nota ou tela…'}</button>
    ${
      contador
        ? ''
        : `<button class="ih-cta" onclick="switchView('despesas')">
      <span class="ih-cta-mais" aria-hidden="true">＋</span>
      <span class="ih-cta-t"><b>Lançar nota</b><small>QR, foto ou digitando</small></span>
      <em aria-hidden="true">›</em>
    </button>
    ${
      _veFrota()
        ? `<button class="ih-cta ih-cta-km" onclick="Frota.lancar()">
      <span class="ih-cta-mais" aria-hidden="true">🛣️</span>
      <span class="ih-cta-t"><b>Lançar KM</b><small>Odômetro do veículo</small></span>
      <em aria-hidden="true">›</em>
    </button>`
        : ''
    }
    ${
      _registraCampo()
        ? `<button class="ih-cta ih-cta-campo" onclick="switchView('campo')">
      <span class="ih-cta-mais" aria-hidden="true">📍</span>
      <span class="ih-cta-t"><b>Em campo</b><small>Acompanhamento de trabalho solitário</small></span>
      <em aria-hidden="true">›</em>
    </button>`
        : ''
    }
    ${
      _ehGestorOuAdmin()
        ? `<button class="ih-cta ih-cta-fat" onclick="iniciarFaturamento()">
      <span class="ih-cta-mais" aria-hidden="true">🏢</span>
      <span class="ih-cta-t"><b>Lançar nota de Faturamento</b><small>QR Code ou sem QR</small></span>
      <em aria-hidden="true">›</em>
    </button>
    <button class="ih-cta ih-cta-fat ih-cta-extra" onclick="iniciarNotaExtra()">
      <span class="ih-cta-mais" aria-hidden="true">⭐</span>
      <span class="ih-cta-t"><b>Lançar nota extra</b><small>QR Code, sem QR ou várias de uma vez</small></span>
      <em aria-hidden="true">›</em>
    </button>`
        : ''
    }`
    }
    <div class="ih-grid ${atalhos.length % 3 === 0 ? 'ih-grid-3' : ''}">${atalhos.map((x) => `<button onclick="${x.acao}"><span aria-hidden="true">${x.ico}</span>${esc(x.rot)}</button>`).join('')}</div>
    ${_pendInicioHTML(pend)}
    <div id="ini-aviso-cel" hidden></div>
    ${_cartaoPedidoAbertoHTML()}
    ${_faixaLancamentoDiarioHTML()}
    </div><div class="ih-col">
    ${resumo}
    ${contador ? '' : _iniSemanaHTML()}
    <div id="ini-equipe-hoje"></div>
    ${contador ? '' : _iniUltimosHTML(ultimas)}
  </div></div>`;

  _pintarEquipeHoje().catch(() => {});
  _pendFechamentoInicio(pend).catch(() => {});
  _pintarFaixaAvisoCelular().catch(() => {});
}

/* ── Faixa "avisos desligados" no Início (09/11/2026, pedido do Cleiton) ─────────────────────────────────────────
   16 de 27 colaboradores ativos estavam sem aviso no celular: pedido de correção e de justificativa só chegavam pelo
   sino e pelo e-mail. A janela "Deixe o app pronto" aparece uma vez por dia e some para sempre se a pessoa bloqueou;
   esta faixa fica no Início enquanto o aviso estiver desligado NESTE aparelho e ensina o caminho de cada caso.
   "✕" esconde por 3 dias. Contador não recebe esses avisos: não vê a faixa. */
const _AVISO_CEL_ADIA_MS = 3 * 24 * 60 * 60 * 1000;
const _avisoCelChave = () => 'pm_aviso_cel_adiado_' + (user?.id || '');

async function _estadoAvisoCelular() {
  if (DEMO_MODE || !user || _ehContabilidade()) return 'ok';
  if (!_pushDisponivel()) return _ehIOS() && !_jaInstalado() ? 'instalar' : 'ok'; // navegador sem push: não há o que pedir
  if (Notification.permission === 'denied') return 'bloqueado';
  if (Notification.permission === 'default') return 'desligado';
  return (await _inscricaoAtual()) ? 'ok' : 'desligado'; // autorizado mas sem inscrição: liga sem perguntar de novo
}

async function _pintarFaixaAvisoCelular() {
  const el = document.getElementById('ini-aviso-cel');
  if (!el) return;
  const estado = await _estadoAvisoCelular();
  let adiado = false;
  try {
    adiado = Date.now() - Number(localStorage.getItem(_avisoCelChave()) || 0) < _AVISO_CEL_ADIA_MS;
  } catch (_) {}
  if (estado === 'ok' || adiado) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const txt = {
    desligado: [
      'Você pode não ver na hora um pedido de correção, de justificativa ou o repasse que caiu.',
      '🔔 Ligar',
      'ligarAvisoCelularDoInicio(this)',
    ],
    bloqueado: [
      'O celular está bloqueando os avisos do app. Dá para liberar nas configurações.',
      'Como liberar',
      'explicarDesbloqueioAviso()',
    ],
    instalar: [
      'No iPhone, os avisos só chegam com o app instalado na Tela de Início.',
      'Como instalar',
      '_modalInstalarIOS()',
    ],
  }[estado];
  el.className = 'ih-avisocel';
  el.hidden = false;
  el.innerHTML = `<span class="ih-avisocel-ico" aria-hidden="true">🔕</span>
    <div class="ih-avisocel-t"><b>Seus avisos no celular estão desligados</b><small>${txt[0]}</small></div>
    <button class="ih-avisocel-bt" onclick="${txt[2]}">${txt[1]}</button>
    <button class="ih-avisocel-x" onclick="adiarFaixaAvisoCelular()" aria-label="Esconder por 3 dias" title="Esconder por 3 dias">✕</button>`;
}

/* liberou nas configurações do celular e voltou ao app: a faixa se reavalia sozinha */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && viewAtual === 'inicio') _pintarFaixaAvisoCelular().catch(() => {});
});

async function ligarAvisoCelularDoInicio(btn) {
  await ativarNotificacoes(btn);
  _pintarFaixaAvisoCelular().catch(() => {});
}

function adiarFaixaAvisoCelular() {
  try {
    localStorage.setItem(_avisoCelChave(), String(Date.now()));
  } catch (_) {}
  _pintarFaixaAvisoCelular().catch(() => {});
  toast('Tudo bem — a faixa volta em 3 dias. Dá para ligar a qualquer hora em Perfil.');
}

function explicarDesbloqueioAviso() {
  const ios = _ehIOS();
  mostrarAviso(
    ios
      ? `Liberar os avisos no iPhone\n\n1. Abra os Ajustes do iPhone.\n2. Toque em Notificações e procure o app (Petermann).\n3. Ligue "Permitir Notificações".\n\nDepois abra o app pelo ícone da Tela de Início.`
      : `Liberar os avisos no Android\n\n1. Segure o dedo no ícone do app e toque em "Informações do app" (ou abra Configurações → Apps e procure o app ou o Chrome).\n2. Toque em Notificações e ligue "Permitir".\n3. Volte ao app: a faixa some sozinha e o aviso já chega.\n\nUsando pelo navegador? Toque no cadeado ao lado do endereço → Permissões → Notificações → Permitir.`
  );
}

/* ═══════════════════════════════════════════════════════════
   VIEW: HOME — dashboard interativo
   Estado da interação vive fora do render p/ sobreviver ao
   innerHTML (toque numa barra, série ligada/desligada, etc.)
═══════════════════════════════════════════════════════════ */
let dashSerie = { RDM: true, RDA: true }; // séries visíveis no gráfico
let dashTendencia = false; // linha do total sobre as barras
let dashBarraSel = null; // índice da coluna tocada
let dashFatiaSel = null; // chave da fatia do donut tocada
let _dashEvo = []; // dados do gráfico (p/ o drill-down)

const _n = (v) => Number(v) || 0;
const _soma = (arr) => arr.reduce((a, x) => a + _n(x.valor), 0);
const _dataDe = (o) => String(o?.data || o?.created_at || ''); // nunca undefined

function _repasseEhPedido(rep) {
  const kind = String(rep?.kind || '').toLowerCase();
  return ['requested', 'request', 'pedido', 'solicitado'].includes(kind);
}

/* ─── Pedido aberto, qualquer regime (24/10/2026) ─────────────────────────
   Quem não é gestor tem UM pedido aberto por vez: o cartão "Pedido aguardando"
   mostra o que foi pedido e, enquanto ele existir, o botão de pedir outro fica
   bloqueado (o servidor também recusa). Desde 05/11/2026 quem encerra é o
   pagamento lançado pelo gestor; o colaborador só pode cancelar. */
function _pedidoAbertoCV() {
  if (!user || _ehGestorOuAdmin() || _ehContabilidade()) return null;
  return (
    repasses
      .filter((r) => r.user_id === user?.id && _repassePendente(r))
      .sort((a, b) => String(b.created_at || b.data).localeCompare(String(a.created_at || a.data)))[0] || null
  );
}

function _cartaoPedidoAbertoHTML(noForm = false) {
  const p = _pedidoAbertoCV();
  if (!p) return '';
  const fecha = noForm ? 'fecharFormRepasse(); ' : '';
  const recarga = p.destino === 'recarga';
  return `
    <div class="aviso-gestor" style="border:2px solid var(--accent-d);border-radius:14px;padding:14px;margin:12px 0;background:var(--card,rgba(255,255,255,.06))">
      <div style="font-weight:700;font-size:16px">⏳ ${recarga ? 'Recarga do cartão' : 'Repasse'} pedido — aguardando</div>
      <div style="font-size:22px;font-weight:800;margin:6px 0">${brl(p.valor)} <span class="tipo-badge tipo-${_at(p.tipo)}">${esc(p.tipo)}</span></div>
      <div style="opacity:.75;font-size:13.5px">Pedido de ${fmtDataBR(p.data)}${p.descricao ? ' · ' + esc(p.descricao) : ''}</div>
      <div style="opacity:.75;font-size:13.5px;margin-top:6px">Quando o gestor lançar o pagamento, o valor entra no seu saldo e este pedido se encerra. Enquanto ele estiver aberto, não dá para fazer outro.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="btn btn-outline" data-rep="${_at(p.id)}" onclick="const r=this.dataset.rep; ${fecha}cancelarPedidoAberto(r)">Cancelar pedido</button>
      </div>
    </div>`;
}

async function cancelarPedidoAberto(id) {
  if (
    !(await pedirConfirmacao({
      mensagem: 'Cancelar este pedido? Depois disso você poderá fazer outro.',
      confirmar: 'Cancelar pedido',
      perigo: true,
    }))
  )
    return;
  await excluirRepasse(id);
  if (viewAtual === 'inicio') renderInicio();
}

/* Abaixo do "Voltar" do formulário de repasse/recarga: o pedido pendente (se houver) e o histórico do mesmo tipo
   (recarga com recarga, repasse com repasse), de todos os meses (24/10/2026). */
function _historicoRepasseFormHTML(destino) {
  if (!user || _ehGestorOuAdmin()) return '';
  const recarga = destino === 'recarga';
  const lista = repasses
    .filter((r) => r.user_id === user.id && !r.deleted && (r.destino === 'recarga') === recarga)
    .sort(
      (a, b) =>
        String(b.data).localeCompare(String(a.data)) ||
        String(b.created_at || '').localeCompare(String(a.created_at || ''))
    )
    .slice(0, 12);
  const linhas = lista
    .map((r) => {
      const pedido = _repasseEhPedido(r);
      const ico = pedido ? (r.atendido_em ? '✅' : '⏳') : '✅';
      const st = pedido ? (r.atendido_em ? 'pedido encerrado' : 'pedido pendente') : 'recebido';
      return `<div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--border)">
      <span style="font-size:20px">${ico}</span>
      <span class="tipo-badge tipo-${_at(r.tipo)}">${esc(r.tipo)}</span>
      <div style="flex:1;min-width:0"><div style="font-size:15px;overflow:hidden;text-overflow:ellipsis">${esc(r.descricao || (pedido ? 'Pedido' : 'Recebimento'))}</div>
        <div style="font-size:13px;color:var(--text2)">${fmtDataBR(r.data)} · ${st}</div></div>
      <b style="white-space:nowrap">${brl(r.valor)}</b></div>`;
    })
    .join('');
  return `${_cartaoPedidoAbertoHTML(true)}
    <div style="margin-top:16px"><div class="lbl" style="margin-bottom:4px">Histórico de ${recarga ? 'recargas' : 'repasses'}</div>
    ${linhas || `<div style="color:var(--text2);padding:10px 0">Nenhum lançamento ainda.</div>`}</div>`;
}

/* barra o 2º pedido enquanto há um aberto; devolve true se barrou */
function _barrarPedidoDuplicado() {
  const p = _pedidoAbertoCV();
  if (!p) return false;
  toast(
    `Você já tem um pedido de ${brl(p.valor)} pendente. Aguarde o gestor lançar o pagamento (ou cancele) antes de pedir outro.`,
    'err'
  );
  return true;
}

/* 23/09/2026: o repasse que o gestor registra JÁ VALE — entra em saldo,
   gráfico e planilha na hora. A confirmação do colaborador, que existiu por
   algumas horas hoje, saiu do fluxo: quem paga é quem registra. */
function _repasseEhRecebido(rep) {
  return !_repasseEhPedido(rep);
}

/* Rótulo curto p/ eixo: R$ 350 · R$ 1,2 mil · R$ 1,4 mi */
function brlCurto(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return 'R$ ' + (v / 1e6).toFixed(1).replace('.', ',') + ' mi';
  if (a >= 1000) return 'R$ ' + (v / 1000).toFixed(a >= 10000 ? 0 : 1).replace('.', ',') + ' mil';
  return 'R$ ' + Math.round(v);
}

/* Topo "redondo" da escala do gráfico (1, 2, 2,5 ou 5 × potência de 10) */
function _escalaTopo(pico) {
  if (!(pico > 0)) return 100;
  const mag = Math.pow(10, Math.floor(Math.log10(pico)));
  for (const m of [1, 2, 2.5, 5]) if (mag * m >= pico) return mag * m;
  return mag * 10;
}

/* Agrega notas e repasses de um período (mês ou ano inteiro) */
function _agregaPeriodo(mes, ano, modo) {
  const doPeriodo = (o) => !o.deleted && o.ano === ano && (modo === 'anual' || o.mes === mes);
  /* ns fica com TODAS as notas do período (Faturamento incluído) — pendências,
     ranking de fornecedor e listas continuam enxergando a nota, é só o
     GASTO (rdmG/rdaG/gasto) que não conta Faturamento como despesa da
     pessoa (25/09/2026). */
  const ns = notas.filter(doPeriodo);
  /* recarga do cartão (CV) não é "recebido" da pessoa — vai pro cartão, não
     pra conta dela (28/09/2026, mesmo ajuste do _saldoAcumuladoAte). */
  const rs = repasses.filter(doPeriodo).filter(_repasseEhRecebido).filter(_repasseEhCarteira);
  const porTipo = (arr, t) => _soma(arr.filter((x) => x.tipo === t && _naoEhFaturamento(x)));
  const rdmG = porTipo(ns, 'RDM'),
    rdaG = porTipo(ns, 'RDA');
  const rdmR = porTipo(rs, 'RDM'),
    rdaR = porTipo(rs, 'RDA');
  /* 28/09/2026: quanto do gasto foi no cartão corporativo x do bolso — só
     diferencia pra quem é CV, mesma ideia do _saldoAcumuladoAte. */
  const gastoCartao = _soma(ns.filter((x) => _naoEhFaturamento(x) && _notaDoCartao(x)));
  const gasto = rdmG + rdaG;
  /* recarga do cartão à parte (16/10/2026): só leitura, continua fora do "recebido" e do saldo */
  const recargaCartao = _soma(
    repasses
      .filter(doPeriodo)
      .filter(_repasseEhRecebido)
      .filter((x) => x.destino === 'recarga')
  );
  return {
    ns,
    rs,
    rdmG,
    rdaG,
    rdmR,
    rdaR,
    gasto,
    recebido: rdmR + rdaR,
    recargaCartao,
    gastoCartao,
    gastoBolso: gasto - gastoCartao,
  };
}

/* Resumo por trimestre do exercício, como o quadro da aba BANCO DE DADOS.
   Soma GASTOS (não repasses) — é o que as fórmulas M6/M8 da planilha apontam. */
function _resumoTrimestral(ano) {
  const porMes = Array.from({ length: 13 }, () => ({ rdm: 0, rda: 0 }));
  notas.forEach((n) => {
    if (n.deleted || n.ano !== ano || !_naoEhFaturamento(n)) return;
    const m = porMes[n.mes];
    if (!m) return;
    if (n.tipo === 'RDM') m.rdm += _n(n.valor);
    else if (n.tipo === 'RDA') m.rda += _n(n.valor);
  });
  const trims = TRIMESTRES.map((t) => {
    const rdm = t.meses.reduce((a, m) => a + porMes[m].rdm, 0);
    const rda = t.meses.reduce((a, m) => a + porMes[m].rda, 0);
    return { ...t, rdm, rda, total: rdm + rda };
  });
  return {
    trims,
    totalRdm: trims.reduce((a, t) => a + t.rdm, 0),
    totalRda: trims.reduce((a, t) => a + t.rda, 0),
    totalGeral: trims.reduce((a, t) => a + t.total, 0),
  };
}

/* Saldo acumulado mês a mês para RDM/RDA (independentes).
   Pendência negativa de meses anteriores é abatida do repasse do mês atual.
   Ex.: Mês 1 Gasto 500 Repasse 300 → Pendência -200
        Mês 2 Gasto 100 Repasse 400 → Saldo Líquido = (400-100) + (-200) = 100 */
function _saldoAcumuladoAte(targetMes, targetAno, tipo) {
  const targetKey = targetAno * 12 + targetMes;
  const ePassado = (o) => !o.deleted && (tipo ? o.tipo === tipo : true) && o.ano * 12 + o.mes < targetKey;
  const eAtual = (o) => !o.deleted && (tipo ? o.tipo === tipo : true) && o.ano * 12 + o.mes === targetKey;
  /* notas: Faturamento (pagamento='empresa') não é gasto do colaborador.
     repasses não tem campo pagamento, então o filtro não afeta eles.
     28/09/2026: recarga do cartão (CV) não é dinheiro que a pessoa recebeu
     — vai direto pro cartão, não pra conta dela — então não entra como
     "Recebido" aqui. Pra quem é RDM/RDA (destino sempre null) isso não
     muda nada, _repasseEhCarteira já deixa passar. */
  const gastosPassados = _soma(notas.filter((o) => ePassado(o) && _naoEhFaturamento(o)));
  const repassesPassados = _soma(repasses.filter((o) => ePassado(o) && _repasseEhRecebido(o) && _repasseEhCarteira(o)));
  const pendenciaAnterior = repassesPassados - gastosPassados;
  const gastoMes = _soma(notas.filter((o) => eAtual(o) && _naoEhFaturamento(o)));
  const repasseMes = _soma(repasses.filter((o) => eAtual(o) && _repasseEhRecebido(o) && _repasseEhCarteira(o)));
  const saldoMes = repasseMes - gastoMes;
  const saldoLiquido = pendenciaAnterior + saldoMes;
  /* 28/09/2026, pedido do Cleiton: quanto do gasto do mês foi no cartão
     corporativo x do bolso — só faz diferença pra quem é CV (RDM/RDA não
     usa cartão, _notaDoCartao dá sempre true e os dois somam pro mesmo). */
  const gastoCartaoMes = _soma(notas.filter((o) => eAtual(o) && _naoEhFaturamento(o) && _notaDoCartao(o)));
  const gastoBolsoMes = gastoMes - gastoCartaoMes;
  return { pendenciaAnterior, gastoMes, repasseMes, saldoMes, saldoLiquido, gastoCartaoMes, gastoBolsoMes };
}

/* 04/11/2026 ("com especificação de saldo de ano anterior"): a pendência anterior do saldo acumulado, separada no que
   veio de anos passados e no que veio dos meses deste ano. Painel e aba Saldo mostram as mesmas duas parcelas. */
function _parcelasAnteriores(ns, rs, tipo, ano, pendenciaAnterior) {
  const anoAnt = Gestor.saldoAnoAnterior(ns, rs, ano)[tipo] || 0;
  return { anoAnt, mesesAno: Math.round((pendenciaAnterior - anoAnt) * 100) / 100 || 0 };
}

/* " (a empresa deve)" depois do valor; vazio quando zerado (ver Gestor.sentidoSaldo) */
function _comSentido(v, devePositivo = false) {
  const s = Gestor.sentidoSaldo(v, devePositivo);
  return s ? ` (${s})` : '';
}

/* Painel, cartões RDM e RDA: a linha aparece sempre, mesmo zerada; antes era um selo que sumia no zero e misturava anos e meses. */
function _kpiAnteriorHTML(p, mes, ano) {
  return (
    `<span class="db-kpi-sub">Saldo do ano anterior ${Gestor.brlInteiro(p.anoAnt)}</span>` +
    (mes > 1 ? `<span class="db-kpi-sub">Meses anteriores de ${ano} ${Gestor.brlInteiro(p.mesesAno)}</span>` : '')
  );
}

/* Painel, topo: soma RDM e RDA porque o total logo acima também soma; cada um aberto fica nos cartões de baixo. */
function _heroAnteriorHTML(pRdm, pRda, mes, ano) {
  const ant = Math.round((pRdm.anoAnt + pRda.anoAnt) * 100) / 100 || 0;
  const meses = Math.round((pRdm.mesesAno + pRda.mesesAno) * 100) / 100 || 0;
  return (
    `<span>Saldo do ano anterior <b>${Gestor.brlInteiro(ant)}</b></span>` +
    (mes > 1 ? `<span>Meses anteriores de ${ano} <b>${Gestor.brlInteiro(meses)}</b></span>` : '')
  );
}

/* Painel do C.V. (04/11/2026, decisão do dono: todo quadro de saldo igual à planilha): cartão e reembolso separados e
   sem soma entre os dois, com os números do ano, como a ficha. Negativo = a empresa deve. */
function _heroSaldoCvHTML(sc, ano) {
  const neg = (v) => (v < -0.004 ? 'neg' : '');
  return `<div class="db-hero-top"><div>
      <div class="db-hero-lbl">💳 Saldo do cartão · ${ano}</div>
      <div class="db-hero-val ${neg(sc.cartao)}">${_valorInteiroHTML(sc.cartao, 1, 72)}</div>
      <div class="db-hero-lbl" style="margin-top:8px">💵 Reembolso · ${ano}</div>
      <div class="db-hero-val ${neg(sc.reemb.saldo)}">${_valorInteiroHTML(sc.reemb.saldo, 1, 72)}</div>
    </div></div>
    <div class="db-hero-split">
      <div class="db-hero-tipo"><span class="db-hero-tipo-lbl">RDM</span><b class="${neg(sc.RDM.saldo)}">${Gestor.brlInteiro(sc.RDM.saldo)}</b></div>
      <div class="db-hero-tipo"><span class="db-hero-tipo-lbl">RDA</span><b class="${neg(sc.RDA.saldo)}">${Gestor.brlInteiro(sc.RDA.saldo)}</b></div>
    </div>`;
}
/* Valor grande do C.V. numa linha só (04/11/2026). Quebrar parte o valor: visto "-R$ 3.05" numa linha e "0,00" na outra, que se lê
   R$ 3,05. Em vez de quebrar, a letra encolhe até caber. colunas e folga = como o quadro divide a tela e o que sobra fora do texto;
   .58 em = largura média do caractere com folga. Em tela larga o min() fica no tamanho normal do quadro. */
function _valorInteiroHTML(v, colunas, folga) {
  const t = Gestor.brlInteiro(v);
  const largura = (t.replace('⁠', '').length * 0.58).toFixed(2);
  return `<span style="white-space:nowrap;font-size:min(1em,calc((${100 / colunas}vw - ${folga}px) / ${largura}))">${t}</span>`;
}
function _heroAnteriorCvHTML(sc) {
  return (
    `<span>Saldo do ano anterior do cartão <b>${Gestor.brlInteiro(sc.cartaoAnterior)}</b>${_comSentido(sc.cartaoAnterior)}</span>` +
    `<span>Saldo do ano anterior do reembolso <b>${Gestor.brlInteiro(sc.reemb.ant)}</b>${_comSentido(sc.reemb.ant)}</span>`
  );
}
function _kpiReembCvHTML(c, ano) {
  return `<span class="db-kpi-val ${c.saldo < -0.004 ? 'neg' : ''}">${_valorInteiroHTML(c.saldo, 2, 48)}</span>
        <span class="db-kpi-sub">Saldo do ano anterior ${Gestor.brlInteiro(c.ant)}${_comSentido(c.ant)}</span>
        <span class="db-kpi-sub">Em ${ano}: carteira ${brl(c.gasto)} · recebido ${brl(c.rec)}</span>`;
}
/* Aba Saldo do C.V.: cartão "Saldo de RDM/RDA Recebido", o reembolso daquele tipo como na ficha */
function _cardReembCvHTML(rotulo, c, ano, recebidoMes, rodape = '') {
  const deve = c.saldo < -0.004;
  return `
    <div class="saldo-card ${deve ? 'neg' : ''}">
      <div class="saldo-label">${rotulo} · ${ano} <span class="dl ${deve ? 'dl-ruim' : 'dl-bom'}">${deve ? 'A receber' : 'Em dia'}</span></div>
      <div class="saldo-val">${_valorInteiroHTML(c.saldo, 2, 48)}</div>
      <div class="saldo-detail"><span>Saldo do ano anterior <b>${_valorInteiroHTML(c.ant, 2, 48)}</b>${_comSentido(c.ant)}</span><span>Notas Carteira <b>${_valorInteiroHTML(c.gasto, 2, 48)}</b></span><span>Já repassado <b>${_valorInteiroHTML(c.rec, 2, 48)}</b></span><span>Repassado no mês <b>${_valorInteiroHTML(recebidoMes, 2, 48)}</b></span></div>
      ${rodape}
    </div>`;
}

/* ── Nota com data implausível ───────────────────────────────
   O ano da nota sai dos dígitos 3-4 da chave de acesso, então um QR borrado
   ou um OCR que troca um dígito joga a nota para um mês qualquer do passado.
   Ela some de todas as telas — que são todas por mês — e mesmo assim entra
   na pendência anterior do saldo acumulado, contaminando todos os meses
   seguintes sem deixar rastro. Foi assim que apareceu -R$ 900,00 num mês
   sem nada lançado.

   Por isso esta checagem é feita sobre TODAS as notas, não só as do período
   em foco: uma nota fora da janela é, por definição, invisível no período. */
const JANELA_PASSADO_MESES = 24;
function _dataImplausivel(n) {
  const _ag = FusoBR.partes();
  const kAgora = _ag.ano * 12 + _ag.mes;
  const k = Number(n.ano) * 12 + Number(n.mes);
  if (!Number.isFinite(k)) return true; // mes/ano ausente ou corrompido
  return k > kAgora || k < kAgora - JANELA_PASSADO_MESES;
}
const _notasDataSuspeita = () => notas.filter((n) => !n.deleted && _dataImplausivel(n));

function _periodoAnterior(mes, ano, modo) {
  if (modo === 'anual') return { mes, ano: ano - 1 };
  return mes > 1 ? { mes: mes - 1, ano } : { mes: 12, ano: ano - 1 };
}

/* Chip de variação vs. período anterior. subirEhBom=false p/ gastos. */
function chipDelta(atual, anterior, subirEhBom = true) {
  if (!anterior) return atual ? '<span class="dl dl-new">novo</span>' : '';
  const pct = ((atual - anterior) / Math.abs(anterior)) * 100;
  if (Math.abs(pct) < 0.5) return '<span class="dl dl-flat">estável</span>';
  const subiu = pct > 0;
  const bom = subirEhBom ? subiu : !subiu;
  return `<span class="dl ${bom ? 'dl-bom' : 'dl-ruim'}" title="vs. período anterior">${
    subiu ? '▲' : '▼'
  } ${Math.abs(pct) >= 999 ? '999+' : Math.abs(pct).toFixed(0)}%</span>`;
}

/* ── Interações ─────────────────────────────────────────── */
function alternarPeriodoDashboard(periodo) {
  filtroPeriodo = periodo;
  dashBarraSel = null;
  renderHome();
}

function alternarSerieDash(k) {
  // nunca deixa as duas séries apagadas — o gráfico ficaria vazio
  if (dashSerie[k] && !dashSerie[k === 'RDM' ? 'RDA' : 'RDM']) return;
  dashSerie[k] = !dashSerie[k];
  renderHome();
}

function alternarTendenciaDash() {
  dashTendencia = !dashTendencia;
  renderHome();
}

function selecionarBarraDash(i) {
  dashBarraSel = dashBarraSel === i ? null : i;
  renderHome();
}

function selecionarFatiaDash(chave) {
  dashFatiaSel = dashFatiaSel === chave ? null : chave;
  renderHome();
}

/* Toque numa coluna → "Abrir" pula o dashboard para aquele mês/ano */
function abrirBarraDash() {
  const d = _dashEvo[dashBarraSel];
  if (!d) return;
  filMes = d.mes;
  filAno = d.ano;
  dashBarraSel = null;
  renderHome();
  _garantirAnoEmFoco();
}

/* ── Gráfico de evolução (SVG, interativo) ──────────────── */
function gerarGraficoEvolucao(dados) {
  const W = 340,
    H = 172;
  const pl = 48,
    pr = 12,
    pt = 18,
    pb = 28;
  const gw = W - pl - pr,
    gh = H - pt - pb;
  const base = pt + gh;

  const totalDe = (d) => (dashSerie.RDM ? d.rdm : 0) + (dashSerie.RDA ? d.rda : 0);
  const visiveis = dados.flatMap((d) => [
    dashSerie.RDM ? d.rdm : 0,
    dashSerie.RDA ? d.rda : 0,
    dashTendencia ? totalDe(d) : 0,
  ]);
  const topo = _escalaTopo(Math.max(...visiveis, 0));
  const cw = gw / Math.max(1, dados.length);
  const y = (v) => base - (Math.min(v, topo) / topo) * gh;

  /* grade: só 0 / metade / topo recebem rótulo — _escalaTopo garante
     que a metade também caia num número redondo. 1/4 e 3/4 ficam
     como linhas de apoio sem texto. */
  let svg = '';
  [0, 0.25, 0.5, 0.75, 1].forEach((f) => {
    const yy = base - f * gh;
    const rotulado = f === 0 || f === 0.5 || f === 1;
    svg += `<line x1="${pl}" y1="${yy.toFixed(1)}" x2="${W - pr}" y2="${yy.toFixed(1)}"
             stroke="var(--border)" stroke-width="${f === 0 ? 1.2 : 0.8}"
             ${f === 0 ? '' : `stroke-dasharray="2 3" opacity="${rotulado ? 0.7 : 0.35}"`}/>`;
    if (rotulado)
      svg += `<text x="${pl - 6}" y="${(yy + 2.6).toFixed(1)}" text-anchor="end"
               style="font-size:9.5px;fill:var(--text2);font-weight:600">${brlCurto(topo * f)}</text>`;
  });

  /* barras agrupadas */
  const nSeries = (dashSerie.RDM ? 1 : 0) + (dashSerie.RDA ? 1 : 0);
  const bw = Math.max(4, Math.min(13, (cw - 8) / Math.max(1, nSeries)));
  dados.forEach((d, i) => {
    const cx = pl + i * cw + cw / 2;
    const sel = dashBarraSel === i;

    if (sel)
      svg += `<rect x="${(pl + i * cw).toFixed(1)}" y="${pt}" width="${cw.toFixed(1)}"
                      height="${gh}" fill="var(--primary)" opacity=".07" rx="4"/>`;

    let slot = 0;
    const barra = (val, cor) => {
      const x = nSeries === 1 ? cx - bw / 2 : cx - bw - 1.5 + slot * (bw + 3);
      slot++;
      if (!(val > 0)) return '';
      const h = Math.max(2, base - y(val));
      return `<rect x="${x.toFixed(1)}" y="${(base - h).toFixed(1)}" width="${bw.toFixed(1)}"
               height="${h.toFixed(1)}" rx="2.5" fill="${cor}"
               opacity="${dashBarraSel === null || sel ? 1 : 0.38}"/>`;
    };
    if (dashSerie.RDM) svg += barra(d.rdm, 'var(--accent)');
    if (dashSerie.RDA) svg += barra(d.rda, 'var(--primary)');

    svg += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle"
             style="font-size:10.5px;font-weight:${sel ? 800 : 500};
             fill:${sel ? 'var(--primary)' : 'var(--text2)'}">${d.label}</text>`;
  });

  /* linha de tendência do total */
  if (dashTendencia && dados.length > 1) {
    const pts = dados.map((d, i) => `${(pl + i * cw + cw / 2).toFixed(1)},${y(totalDe(d)).toFixed(1)}`).join(' ');
    svg += `<polyline points="${pts}" fill="none" stroke="#3b82f6" stroke-width="1.8"
             stroke-linejoin="round" stroke-linecap="round" opacity=".9"/>`;
    dados.forEach((d, i) => {
      svg += `<circle cx="${(pl + i * cw + cw / 2).toFixed(1)}" cy="${y(totalDe(d)).toFixed(1)}"
               r="2.6" fill="#fff" stroke="#3b82f6" stroke-width="1.6"/>`;
    });
  }

  /* áreas de toque por coluna (sempre por último = ficam no topo) */
  dados.forEach((_, i) => {
    svg += `<rect x="${(pl + i * cw).toFixed(1)}" y="${pt}" width="${cw.toFixed(1)}" height="${gh + pb - 8}"
             fill="transparent" style="cursor:pointer" onclick="selecionarBarraDash(${i})"/>`;
  });

  return `<svg class="db-chart" viewBox="0 0 ${W} ${H}" role="img"
            aria-label="Evolução de gastos por período">${svg}</svg>`;
}

/* Composição dos gastos do período (26/09/2026): saiu de dentro de
   renderHome pra virar função à parte — o resumo compacto da Início chama
   a mesma conta, em vez de duplicar a lógica.
   25/09/2026: quem usa cartão corporativo não divide o gasto em RDM/RDA —
   divide por QUEM PAGOU: o cartão da empresa ou a carteira do próprio
   colaborador (a ser repassada). É a mesma divisão que já existia na tela
   Saldo (_notaDoCartao / pagamento==='carteira'). */
function _composicaoGastos(A) {
  if (_usaCartao()) {
    return [
      {
        key: 'cartao',
        name: 'Cartão Corporativo',
        curto: 'Cartão',
        cor: 'var(--accent-d)',
        val: _soma(A.ns.filter(_notaDoCartao)),
      },
      {
        key: 'carteira',
        name: 'Carteira (do bolso)',
        curto: 'Carteira',
        cor: 'var(--primary)',
        val: _soma(A.ns.filter((n) => n.pagamento === 'carteira')),
      },
    ]
      .filter((c) => c.val > 0)
      .sort((a, b) => b.val - a.val);
  }
  const SUBS_RDM = ['Abastecimento', 'Hospedagem', 'Outros'];
  const somaRDM = (f) => _soma(A.ns.filter((n) => n.tipo === 'RDM' && _naoEhFaturamento(n) && f(n)));
  /* nomes conforme a planilha padrao da empresa (abas R.D.M. / R.D.A);
     o subtipo gravado no banco continua 'Hospedagem'/'Outros' — só o rótulo muda */
  return [
    {
      key: 'abast',
      name: 'RDM · Abastecimento',
      curto: 'Abastec.',
      cor: 'var(--accent-d)',
      val: somaRDM((n) => n.subtipo === 'Abastecimento'),
    },
    {
      key: 'hosp',
      name: 'RDM · Hospedagens',
      curto: 'Hosped.',
      cor: 'var(--accent)',
      val: somaRDM((n) => n.subtipo === 'Hospedagem'),
    },
    // "Outros" absorve também RDM sem categoria — o donut sempre fecha no gasto total
    {
      key: 'outros',
      name: 'RDM · Outros (Borracharia/Oficina/EPIs)',
      curto: 'Outros',
      cor: '#94a3b8',
      val: somaRDM((n) => !SUBS_RDM.includes(n.subtipo) || n.subtipo === 'Outros'),
    },
    { key: 'rda', name: 'RDA · Alimentação', curto: 'RDA', cor: 'var(--primary)', val: A.rdaG },
  ]
    .filter((c) => c.val > 0)
    .sort((a, b) => b.val - a.val);
}

/* ── Donut de composição (SVG, fatias tocáveis) ─────────── */
function gerarDonut(cats, total) {
  const CX = 66,
    CY = 66,
    R = 50,
    C = 2 * Math.PI * R;
  if (!(total > 0)) {
    return `<svg viewBox="0 0 132 132" class="db-chart" style="height:132px">
      <circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="var(--bg)" stroke-width="16"/>
      <text x="${CX}" y="${CY + 4}" text-anchor="middle"
        style="font-size:13px;fill:var(--text2);font-weight:700">sem gastos</text></svg>`;
  }

  let acc = 0,
    segs = '';
  cats.forEach((c) => {
    const len = (c.val / total) * C;
    const sel = dashFatiaSel === c.key;
    segs += `<circle cx="${CX}" cy="${CY}" r="${R}" fill="none" stroke="${c.cor}"
              stroke-width="${sel ? 22 : 16}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}"
              stroke-dashoffset="${(-acc).toFixed(2)}" transform="rotate(-90 ${CX} ${CY})"
              opacity="${dashFatiaSel === null || sel ? 1 : 0.35}"
              style="cursor:pointer;transition:stroke-width .18s,opacity .18s"
              onclick="selecionarFatiaDash('${c.key}')"/>`;
    acc += len;
  });

  const foco = cats.find((c) => c.key === dashFatiaSel);
  const centro = foco
    ? `<text x="${CX}" y="${CY - 3}" text-anchor="middle"
         style="font-size:15.5px;font-weight:800;fill:var(--primary-d)">${Math.round((foco.val / total) * 100)}%</text>
       <text x="${CX}" y="${CY + 11}" text-anchor="middle"
         style="font-size:10px;font-weight:700;fill:var(--text2)">${esc(foco.curto)}</text>`
    : `<text x="${CX}" y="${CY - 2}" text-anchor="middle"
         style="font-size:15px;font-weight:800;fill:var(--primary-d)">${brlCurto(total)}</text>
       <text x="${CX}" y="${CY + 11}" text-anchor="middle"
         style="font-size:10px;font-weight:700;fill:var(--text2)">TOTAL</text>`;

  return `<svg viewBox="0 0 132 132" class="db-chart" style="height:132px">${segs}${centro}</svg>`;
}

function renderHome() {
  const modo = filtroPeriodo; // 'mensal' | 'anual'
  const A = _agregaPeriodo(filMes, filAno, modo); // período em foco
  const pAnt = _periodoAnterior(filMes, filAno, modo);
  const B = _agregaPeriodo(pAnt.mes, pAnt.ano, modo);

  const rotulo = modo === 'mensal' ? `${MESES[filMes - 1]} ${filAno}` : String(filAno);
  /* Rótulo do "Saldo Acumulado": esse número é o saldo corrido (desde
     sempre até o mês em foco) e NÃO muda com o toggle Mês/Ano — só a
     Evolução/Recebido/Gasto mudam. Rótulo fixo evita a impressão de que
     o valor do ano é diferente do valor do mês quando não é (27/09/2026). */
  const rotuloAcumulado = `até ${MESES[filMes - 1]}/${filAno}`;

  /* ── Primeiro acesso: convite em vez de painel vazio ────── */
  if (!notas.length && !repasses.some((r) => _repasseEhRecebido(r))) {
    $('app-content').innerHTML = `
    <div class="db-container">
      <div class="db-card" style="align-items:center;text-align:center;gap:12px;padding:28px 20px">
        <div style="font-size:46px">📊</div>
        <div style="font-size:19px;font-weight:800;color:var(--primary-d)">Seu painel começa aqui</div>
        <p style="font-size:16px;color:var(--text2);line-height:1.5">
          Lance a primeira nota e o dashboard passa a mostrar saldo, evolução,
          composição dos gastos e pendências automaticamente.</p>
        <button class="btn btn-primary btn-full" onclick="abrirCaptura()">+ Lançar primeira nota</button>
        <button class="btn btn-outline btn-full" onclick="abrirAjuda()">Como usar o app</button>
      </div>
    </div>`;
    return;
  }

  /* ── Números do período ─────────────────────────────────── */
  const saldo = A.recebido - A.gasto;
  const saldoAnt = B.recebido - B.gasto;
  const totalNotas = A.ns.length;
  const mediaNota = totalNotas ? A.gasto / totalNotas : 0;
  const mediaAnt = B.ns.length ? B.gasto / B.ns.length : 0;
  const maior = [...A.ns].sort((a, b) => _n(b.valor) - _n(a.valor))[0] || null;
  /* C.V. (04/11/2026): o gasto do cartão sai da recarga, então ela entra na base; senão a barra acusava estouro que não existe */
  const entrouPeriodo = A.recebido + (_usaCartao() ? A.recargaCartao : 0);
  const consumoPct = entrouPeriodo > 0 ? (A.gasto / entrouPeriodo) * 100 : A.gasto > 0 ? 100 : 0;

  /* Saldo acumulado (histórico) p/ KPIs — RDM e RDA separados */
  const rdmAcc = _saldoAcumuladoAte(filMes, filAno, 'RDM');
  const rdaAcc = _saldoAcumuladoAte(filMes, filAno, 'RDA');
  const totalAcumulado = rdmAcc.saldoLiquido + rdaAcc.saldoLiquido;
  const rdmParc = _parcelasAnteriores(notas, repasses, 'RDM', filAno, rdmAcc.pendenciaAnterior);
  const rdaParc = _parcelasAnteriores(notas, repasses, 'RDA', filAno, rdaAcc.pendenciaAnterior);
  const scPainel = _usaCartao() ? _saldosCvDoAno(notas, repasses, filAno) : null; // C.V.: os saldos acima não valem, mostra cartão e reembolso

  /* ── Série do gráfico: 6 meses ou 5 anos ────────────────── */
  _dashEvo = [];
  if (modo === 'mensal') {
    for (let i = 5; i >= 0; i--) {
      let m = filMes - i,
        a = filAno;
      while (m < 1) {
        m += 12;
        a--;
      }
      const g = _agregaPeriodo(m, a, 'mensal');
      _dashEvo.push({ label: MESES[m - 1], mes: m, ano: a, rdm: g.rdmG, rda: g.rdaG });
    }
  } else {
    for (let i = 4; i >= 0; i--) {
      const a = filAno - i;
      const g = _agregaPeriodo(filMes, a, 'anual');
      _dashEvo.push({ label: String(a), mes: filMes, ano: a, rdm: g.rdmG, rda: g.rdaG });
    }
  }
  if (dashBarraSel !== null && !_dashEvo[dashBarraSel]) dashBarraSel = null;

  /* ── Composição dos gastos (donut) ──────────────────────── */
  const cats = _composicaoGastos(A);
  if (dashFatiaSel && !cats.some((c) => c.key === dashFatiaSel)) dashFatiaSel = null;

  /* ── Ranking de fornecedores ────────────────────────────── */
  const mapaForn = new Map();
  A.ns.forEach((n) => {
    if (_n(n.valor) <= 0) return;
    const nome =
      String(n.razao_social || '').trim() || (n.cnpj ? window.BrasilAPI?.formatar?.(n.cnpj) || n.cnpj : 'Sem empresa');
    const cur = mapaForn.get(nome) || { val: 0, qtd: 0 };
    cur.val += _n(n.valor);
    cur.qtd++;
    mapaForn.set(nome, cur);
  });
  const forn = [...mapaForn.entries()]
    .map(([nome, v]) => ({ nome, ...v }))
    .sort((a, b) => b.val - a.val)
    .slice(0, 5);
  const maxForn = forn.length ? forn[0].val : 1;

  /* ── Pendências (lista interativa com transferência) ───── */
  const escopo = modo === 'anual';
  _recalcularDuplicatas(notas); // sobre TODAS as notas: a repetida pode estar em outro mês
  const pendentes = A.ns
    .filter(
      (n) =>
        n.sync_status === 'failed' ||
        n.synced === false ||
        _n(n.valor) <= 0 ||
        (!n.foto_path && !n.foto_local) ||
        _dupMapa.has(n.id)
    )
    .sort((a, b) => _dataDe(b).localeCompare(_dataDe(a)));

  /* Pendências da equipe (26/09/2026, pedido do Cleiton: "aparecer
     pendências de toda equipe especificando cada colaborador"). Mesmo
     período em foco, mesmos critérios — só que em notasEquipe, e só pra
     gestor/admin. Fica numa lista à parte porque "Ver todas"/os contadores
     acima levam pra Minhas notas, que não mostra nota de outra pessoa. */
  const _doPeriodoPend = (o) => !o.deleted && o.ano === filAno && (modo === 'anual' || o.mes === filMes);
  const pendentesEquipe = _ehGestorOuAdmin()
    ? notasEquipe
        .filter(_doPeriodoPend)
        .filter(
          (n) =>
            n.sync_status === 'failed' ||
            n.synced === false ||
            _n(n.valor) <= 0 ||
            (!n.foto_path && !n.foto_local) ||
            _dupMapa.has(n.id)
        )
        .sort((a, b) => _dataDe(b).localeCompare(_dataDe(a)))
    : [];

  const resumoPend = [
    { ico: '⚠️', txt: 'Sem valor', n: pendentes.filter((n) => _n(n.valor) <= 0).length, flag: 'sem-valor' },
    {
      ico: '📎',
      txt: 'Sem anexo',
      n: pendentes.filter((n) => !n.foto_path && !n.foto_local).length,
      flag: 'sem-anexo',
    },
    {
      ico: '⏳',
      txt: 'Aguardando envio',
      n: pendentes.filter((n) => n.sync_status === 'failed' || n.synced === false).length,
      flag: 'pendente',
    },
    {
      ico: '🔁',
      txt: 'Possíveis duplicatas',
      n: pendentes.filter((n) => _dupMapa.has(n.id)).length,
      flag: 'duplicata',
    },
  ];

  const linhaResumo = (r) =>
    r.n
      ? `
    <button class="db-pend-item" onclick="irParaNotas('${r.flag}',${escopo})">
      <span class="db-pend-ico">${r.ico}</span>
      <span class="db-pend-txt">${r.txt}</span>
      <span class="db-pend-n">${r.n}</span>
      <span class="db-pend-seta">›</span>
    </button>`
      : '';

  const motivosDe = (n) => {
    const m = [];
    if (_n(n.valor) <= 0) m.push('sem valor');
    if (!n.foto_path && !n.foto_local) m.push('sem anexo');
    if (n.sync_status === 'failed') m.push('falha na sincronização');
    else if (n.synced === false) m.push('não enviada');
    if (_dataImplausivel(n)) m.push('data fora do período');
    const d = _dupMapa.get(n.id);
    if (d) m.push(`possível duplicata (${_MOTIVO_DUP[d.motivo]})`);
    return m.join(' · ');
  };

  /* Data suspeita é a única pendência que NÃO respeita o período em foco:
     a nota está escondida justamente por estar fora dele. */
  const suspeitas = _notasDataSuspeita();
  const linhaSuspeita = suspeitas.length
    ? `
    <button class="db-pend-item alerta" onclick="irParaNotas('data-suspeita',false)">
      <span class="db-pend-ico">📅</span>
      <span class="db-pend-txt">Data suspeita <b>(fora do período)</b></span>
      <span class="db-pend-n">${suspeitas.length}</span>
      <span class="db-pend-seta">›</span>
    </button>`
    : '';

  const itensPend = pendentes
    .slice(0, 10)
    .map(
      (n) => `
    <div class="db-pend-item" style="gap:10px">
      <span class="tipo-badge tipo-${_at(n.tipo)}" style="flex-shrink:0">${esc(n.tipo)}</span>
      <div style="flex:1;min-width:0">
        <div class="db-pend-txt" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
          ${esc(n.razao_social || (n.cnpj ? window.BrasilAPI?.formatar?.(n.cnpj) || n.cnpj : 'Sem empresa'))}</div>
        <div style="font-size:13px;color:var(--text2);margin-top:1px">
          ${esc(fmtData(n.data))} · ${motivosDe(n)}</div>
      </div>
      <span class="db-pend-n" style="margin-right:4px">${_n(n.valor) > 0 ? brl(n.valor) : '⚠️'}</span>
      <button class="btn btn-sm btn-outline" data-nota="${_at(n.id)}" onclick="corrigirGrupoNota(this.dataset.nota)" style="flex-shrink:0">Mover</button>
    </div>`
    )
    .join('');

  const itemEquipePendHtml = (n) => `
    <div class="db-pend-item" style="gap:10px">
      <span class="tipo-badge tipo-${_at(n.tipo)}" style="flex-shrink:0">${esc(n.tipo)}</span>
      <div style="flex:1;min-width:0">
        <div class="db-pend-txt" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
          👤 ${esc(n.user_nome || _rotuloProprietario(n))} · ${esc(n.razao_social || (n.cnpj ? window.BrasilAPI?.formatar?.(n.cnpj) || n.cnpj : 'Sem empresa'))}</div>
        <div style="font-size:13px;color:var(--text2);margin-top:1px">
          ${esc(fmtData(n.data))} · ${motivosDe(n)}</div>
      </div>
      <span class="db-pend-n" style="margin-right:4px">${_n(n.valor) > 0 ? brl(n.valor) : '⚠️'}</span>
      <button class="btn btn-sm btn-outline" data-nota="${_at(n.id)}" onclick="corrigirGrupoNota(this.dataset.nota)" style="flex-shrink:0">Mover</button>
    </div>`;
  const pendEquipeHtml = pendentesEquipe.length
    ? `
    <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
      <div style="font-size:13px;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.4px;margin-bottom:8px">
        Pendências da equipe (${pendentesEquipe.length})</div>
      <div class="db-pend">${pendentesEquipe.slice(0, 10).map(itemEquipePendHtml).join('')}</div>
      ${pendentesEquipe.length > 10 ? `<div style="font-size:13px;color:var(--text2);margin-top:6px">+ ${pendentesEquipe.length - 10} outras — toque no sino ou em Equipe para ver todas.</div>` : ''}
    </div>`
    : '';

  const pendHtml =
    (pendentes.length
      ? linhaSuspeita +
        resumoPend.map(linhaResumo).join('') +
        `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
           <div style="font-size:13px;font-weight:700;color:var(--text2);text-transform:uppercase;letter-spacing:.4px;margin-bottom:8px">
             Notas pendentes</div>
           <div class="db-pend">${itensPend}</div>
           ${
             pendentes.length > 10
               ? `<button class="btn btn-sm btn-outline btn-full" style="margin-top:8px" onclick="irParaNotas(null,${escopo})">
                  Ver todas (${pendentes.length})</button>`
               : ''
           }
         </div>`
      : linhaSuspeita +
        `<div class="db-pend-item ok">
         <span class="db-pend-ico">✅</span>
         <span class="db-pend-txt">Nada pendente em ${esc(rotulo)}</span>
         <span class="db-pend-n">0</span>
       </div>`) + pendEquipeHtml;

  const pendingHint = pendentes.length
    ? `<div class="db-pend-item alerta" style="margin-bottom:8px">
    <span class="db-pend-ico">📡</span>
    <span class="db-pend-txt">Itens ainda não sincronizados ficam salvos no aparelho e tentam de novo quando a rede voltar.</span>
  </div>`
    : '';

  /* ── Ritmo de gasto e projeção (só no modo mês) ──────────── */
  let ritmoHtml = '';
  if (modo === 'mensal') {
    const agora = FusoBR.partes();
    const ehAtual = filMes === agora.mes && filAno === agora.ano;
    const diasMes = new Date(filAno, filMes, 0).getDate();
    const corridos = ehAtual ? agora.dia : diasMes;
    const mediaDia = corridos ? A.gasto / corridos : 0;
    const projecao = mediaDia * diasMes;
    const diasComNota = new Set(A.ns.map((n) => _dataDe(n).slice(0, 10)).filter(Boolean)).size;
    ritmoHtml = `
    <div class="db-card">
      <div class="db-card-title">
        <span>Ritmo de gasto</span>
        <span style="font-size:12.5px;color:var(--text2);font-weight:600">
          ${ehAtual ? `dia ${corridos} de ${diasMes}` : `${diasMes} dias`}</span>
      </div>
      <div class="db-ritmo">
        <div class="db-ritmo-cel">
          <div class="db-ritmo-val">${brlCurto(mediaDia)}</div>
          <div class="db-ritmo-lbl">por dia</div>
        </div>
        <div class="db-ritmo-cel">
          <div class="db-ritmo-val">${brlCurto(ehAtual ? projecao : A.gasto)}</div>
          <div class="db-ritmo-lbl">${ehAtual ? 'projeção' : 'fechado'}</div>
        </div>
        <div class="db-ritmo-cel">
          <div class="db-ritmo-val">${diasComNota}</div>
          <div class="db-ritmo-lbl">dias c/ nota</div>
        </div>
      </div>
    </div>`;
  }

  /* ── Últimas notas ──────────────────────────────────────── */
  const recentes = [...A.ns]
    .sort(
      (a, b) =>
        _dataDe(b).localeCompare(_dataDe(a)) || String(b.created_at || '').localeCompare(String(a.created_at || ''))
    )
    .slice(0, 5);
  const recHtml = recentes.length
    ? recentes
        .map(
          (n) => `
    <div class="recent-item" data-nota="${_at(n.id)}" onclick="editarNota(this.dataset.nota)" style="cursor:pointer">
      ${
        n.foto_path || n.foto_local
          ? `
      <button class="recent-thumb" id="dbthumb-${_at(n.id)}" data-nota="${_at(n.id)}" title="Ver anexo da nota"
              onclick="event.stopPropagation();verFoto(this.dataset.nota)"><span class="nota-thumb-ph">📎</span></button>`
          : ''
      }
      <span class="tipo-badge tipo-${_at(n.tipo)}">${esc(n.tipo)}</span>
      <div class="recent-info">
        <div class="recent-tit">${esc(
          n.razao_social || (n.cnpj ? window.BrasilAPI?.formatar?.(n.cnpj) || n.cnpj : 'Sem empresa')
        )}</div>
        <div class="recent-sub">${esc(fmtData(n.data))}${n.subtipo ? ' · ' + esc(n.subtipo) : ''}</div>
      </div>
      <span class="recent-val ${_at(String(n.tipo || '').toLowerCase())}">${
        _n(n.valor) > 0 ? brl(n.valor) : '⚠️'
      }</span>
    </div>`
        )
        .join('')
    : '<p class="muted-p">Nenhuma nota lançada no período.</p>';

  /* ── Faixa de detalhe do gráfico (drill-down) ───────────── */
  const barra = dashBarraSel !== null ? _dashEvo[dashBarraSel] : null;
  const drillHtml = barra
    ? `
    <div class="db-drill">
      <span><b>${esc(barra.label)}</b></span>
      <span>RDM <b>${brl(barra.rdm)}</b></span>
      <span>RDA <b>${brl(barra.rda)}</b></span>
      <span>Total <b>${brl(barra.rdm + barra.rda)}</b></span>
      <span class="sp">
        ${
          barra.mes !== filMes || barra.ano !== filAno
            ? `<button class="btn btn-sm btn-primary" onclick="abrirBarraDash()">Abrir</button>`
            : ''
        }
        <button class="btn btn-sm btn-outline" onclick="selecionarBarraDash(${dashBarraSel})">Fechar</button>
      </span>
    </div>`
    : `<div class="db-hint">Toque numa coluna para ver os valores do período</div>`;

  /* ── Cabeçalho institucional (aba CABEÇALHO da planilha) ── */
  const cabecalhoHtml = `
    <div class="db-emp">
      <div class="db-emp-razao">${esc(EMPRESA.razao)}</div>
      <div class="db-emp-linha">CNPJ ${esc(EMPRESA.cnpj)}</div>
      <div class="db-emp-linha">${esc(EMPRESA.endereco)} CEP ${esc(EMPRESA.cep)} — ${esc(EMPRESA.cidade)}</div>
      <div class="db-emp-tit">${esc(EMPRESA.titulo)}</div>
      <div class="db-emp-sub">${esc(EMPRESA.subtitulo)}</div>
      <div class="db-emp-campos">
        <div class="db-emp-campo">
          <span class="db-emp-lbl">Funcionário</span>
          <span class="db-emp-val">${esc(user?.nome || user?.email || '—')}</span>
        </div>
        <div class="db-emp-campo">
          <span class="db-emp-lbl">Safra / Ano do Exercício</span>
          <span class="db-emp-val">${filAno}</span>
        </div>
      </div>
    </div>`;

  /* ── Quadro trimestral (aba BANCO DE DADOS) ─────────────── */
  const T = _resumoTrimestral(filAno);
  /* valor cheio (sem "R$", que vai no título) — o quadro é conferido contra a planilha */
  const numBR = (v) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const celTrim = (v, cls = '') => `<td class="${cls}${v > 0 ? '' : ' zero'}">${v > 0 ? numBR(v) : '—'}</td>`;
  const trimestralHtml = `
    <div class="db-card">
      <div class="db-card-title">
        <span>Resumo trimestral · ${filAno}</span>
        <span style="font-size:12.5px;color:var(--text2);font-weight:600">gastos em R$</span>
      </div>
      <div class="db-trim-wrap">
        <table class="db-trim">
          <thead>
            <tr>
              <th></th>
              ${T.trims.map((t) => `<th>${t.id}<span>${esc(t.rotulo)}</span></th>`).join('')}
              <th class="tot">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>RDM</th>
              ${T.trims.map((t) => celTrim(t.rdm)).join('')}
              ${celTrim(T.totalRdm, 'tot')}
            </tr>
            <tr>
              <th>RDA</th>
              ${T.trims.map((t) => celTrim(t.rda)).join('')}
              ${celTrim(T.totalRda, 'tot')}
            </tr>
            <tr class="soma">
              <th>Total/Trim</th>
              ${T.trims.map((t) => celTrim(t.total)).join('')}
              ${celTrim(T.totalGeral, 'tot')}
            </tr>
          </tbody>
        </table>
      </div>
      <div class="db-trim-geral">
        <span>Total Geral do Exercício</span>
        <b>${brl(T.totalGeral)}</b>
      </div>
    </div>`;

  /* ── Montagem ───────────────────────────────────────────── */
  $('app-content').innerHTML = `
  <div class="db-container">

    <!-- 21/09/2026 (reunião): atalho direto do Painel para a Despesa Corporativa -->
    <button class="pnl pnl-mini pnl-atalho" onclick="switchView('despesas')">
      <span class="pnl-conteudo"><span class="pnl-ico">🧾</span><span class="pnl-tit">Petermann – Despesas</span><span class="pnl-sub">Lançar nota ou repasse agora.</span></span>
    </button>

    ${cabecalhoHtml}

    <div class="db-header">
      <div class="mes-nav">
        <button class="btn-mes-nav" onclick="mudarMes(-1)" aria-label="Período anterior">‹</button>
        <span class="mes-label">${esc(rotulo)}</span>
        <button class="btn-mes-nav" onclick="mudarMes(1)" aria-label="Próximo período">›</button>
      </div>
      <div class="seg">
        <button class="seg-btn ${modo === 'mensal' ? 'active' : ''}"
                onclick="alternarPeriodoDashboard('mensal')">Mês</button>
        <button class="seg-btn ${modo === 'anual' ? 'active' : ''}"
                onclick="alternarPeriodoDashboard('anual')">Ano</button>
      </div>
    </div>

    <div class="db-hero">
      ${
        scPainel
          ? _heroSaldoCvHTML(scPainel, filAno)
          : `<div class="db-hero-top">
        <div>
          <div class="db-hero-lbl">Saldo Acumulado · ${esc(rotuloAcumulado)}</div>
          <div class="db-hero-val ${totalAcumulado < 0 ? 'neg' : ''}">${brl(totalAcumulado)}</div>
        </div>
      </div>
      <!-- 05/10/2026 (pedido do Cleiton): o total vem aberto em RDM e RDA — a mesma conta dos dois quadros de baixo -->
      <div class="db-hero-split">
        <div class="db-hero-tipo"><span class="db-hero-tipo-lbl">RDM</span><b class="${rdmAcc.saldoLiquido < 0 ? 'neg' : ''}">${brl(rdmAcc.saldoLiquido)}</b></div>
        <div class="db-hero-tipo"><span class="db-hero-tipo-lbl">RDA</span><b class="${rdaAcc.saldoLiquido < 0 ? 'neg' : ''}">${brl(rdaAcc.saldoLiquido)}</b></div>
      </div>`
      }
      <div class="db-hero-meta">
        <span>Recebido <b>${brl(A.recebido)}</b></span>
        <span>Gasto <b>${brl(A.gasto)}</b></span>
        ${scPainel ? _heroAnteriorCvHTML(scPainel) : _heroAnteriorHTML(rdmParc, rdaParc, filMes, filAno)}
        ${_usaCartao() ? `<span>💳 C.V. <b>${brl(A.gastoCartao)}</b></span><span>💵 Carteira <b>${brl(A.gastoBolso)}</b></span>` : ''}
      </div>
      <!-- 16/10/2026 (pedido do Cleiton): o recebido aberto em RDM, RDA e recarga do cartão (a recarga não entra no saldo) -->
      <div class="db-hero-meta" style="margin-top:4px">
        <span style="white-space:nowrap">Recebido RDM <b>${brl(A.rdmR)}</b></span>
        <span style="white-space:nowrap">Recebido RDA <b>${brl(A.rdaR)}</b></span>
        ${_usaCartao() ? `<span style="white-space:nowrap">💳 Recarga do cartão <b>${brl(A.recargaCartao)}</b></span>` : ''}
      </div>
      <div class="db-consumo">
        <div class="db-consumo-fill ${consumoPct > 100 ? 'over' : ''}"
             style="width:${Math.min(100, Math.round(consumoPct))}%"></div>
      </div>
      <div class="db-consumo-txt">${
        entrouPeriodo > 0
          ? `${Math.round(consumoPct)}% do ${scPainel ? 'recebido e recarregado' : 'repasse'} utilizado`
          : A.gasto > 0
            ? scPainel
              ? 'Gasto sem repasse ou recarga no período'
              : 'Gasto sem repasse lançado no período'
            : 'Nada lançado no período'
      }</div>
    </div>

    <div class="db-grid">
      <button class="db-kpi rdm" onclick="switchView('saldo')">
        <div class="db-kpi-top">
          <span class="db-kpi-title">Saldo de RDM Recebido</span>
        </div>
        ${
          scPainel
            ? _kpiReembCvHTML(scPainel.RDM, filAno)
            : `<span class="db-kpi-val ${rdmAcc.saldoLiquido < 0 ? 'neg' : ''}">${brl(rdmAcc.saldoLiquido)}</span>
        ${_kpiAnteriorHTML(rdmParc, filMes, filAno)}
        <span class="db-kpi-sub">Gasto ${brl(rdmAcc.gastoMes)} · Recebido ${brl(rdmAcc.repasseMes)}</span>`
        }
        ${_usaCartao() ? `<span class="db-kpi-sub">💳 C.V. ${brl(rdmAcc.gastoCartaoMes)} · 💵 Carteira ${brl(rdmAcc.gastoBolsoMes)}</span>` : ''}
      </button>
      <button class="db-kpi rda" onclick="switchView('saldo')">
        <div class="db-kpi-top">
          <span class="db-kpi-title">Saldo de RDA Recebido</span>
        </div>
        ${
          scPainel
            ? _kpiReembCvHTML(scPainel.RDA, filAno)
            : `<span class="db-kpi-val ${rdaAcc.saldoLiquido < 0 ? 'neg' : ''}">${brl(rdaAcc.saldoLiquido)}</span>
        ${_kpiAnteriorHTML(rdaParc, filMes, filAno)}
        <span class="db-kpi-sub">Gasto ${brl(rdaAcc.gastoMes)} · Recebido ${brl(rdaAcc.repasseMes)}</span>`
        }
        ${_usaCartao() ? `<span class="db-kpi-sub">💳 C.V. ${brl(rdaAcc.gastoCartaoMes)} · 💵 Carteira ${brl(rdaAcc.gastoBolsoMes)}</span>` : ''}
      </button>
      <button class="db-kpi media" onclick="irParaNotas(null,${escopo})">
        <div class="db-kpi-top">
          <span class="db-kpi-title">Média/Nota</span>
          ${chipDelta(mediaNota, mediaAnt, false)}
        </div>
        <span class="db-kpi-val">${brl(mediaNota)}</span>
        <span class="db-kpi-sub">${totalNotas} nota${totalNotas === 1 ? '' : 's'} no período</span>
      </button>
      <button class="db-kpi maior" ${maior ? `data-nota="${_at(maior.id)}" ` : ''}onclick="${maior ? 'editarNota(this.dataset.nota)' : 'abrirCaptura()'}">
        <div class="db-kpi-top"><span class="db-kpi-title">Maior nota</span></div>
        <span class="db-kpi-val">${maior ? brl(maior.valor) : brl(0)}</span>
        <span class="db-kpi-sub">${maior ? esc(maior.razao_social || 'Sem empresa') : 'Nenhuma nota'}</span>
      </button>
    </div>

    <div class="db-card">
      <div class="db-card-title">
        <span>Evolução ${modo === 'mensal' ? '· 6 meses' : '· 5 anos'}</span>
        <div class="db-legend">
          <button class="lg-btn rdm ${dashSerie.RDM ? 'on' : 'off'}"
                  onclick="alternarSerieDash('RDM')"><span class="lg-dot"></span>RDM</button>
          <button class="lg-btn rda ${dashSerie.RDA ? 'on' : 'off'}"
                  onclick="alternarSerieDash('RDA')"><span class="lg-dot"></span>RDA</button>
          <button class="lg-btn trend ${dashTendencia ? 'on' : 'off'}"
                  onclick="alternarTendenciaDash()"><span class="lg-dot"></span>Total</button>
        </div>
      </div>
      ${gerarGraficoEvolucao(_dashEvo)}
      ${drillHtml}
    </div>

    ${trimestralHtml}

    <div class="db-card">
      <div class="db-card-title">
        <span>Composição dos gastos</span>
        ${dashFatiaSel ? `<a class="link" onclick="selecionarFatiaDash('${dashFatiaSel}')">limpar</a>` : ''}
      </div>
      <div class="db-donut-wrap">
        <div class="db-donut">${gerarDonut(cats, A.gasto)}</div>
        <div class="db-donut-legend">
          ${
            cats.length
              ? cats
                  .map(
                    (c) => `
            <button class="db-dl-item ${dashFatiaSel && dashFatiaSel !== c.key ? 'dim' : ''}"
                    onclick="selecionarFatiaDash('${c.key}')">
              <span class="db-dl-dot" style="background:${c.cor}"></span>
              <span class="db-dl-name">${esc(c.name)}</span>
              <span class="db-dl-val">${brl(c.val)}</span>
            </button>`
                  )
                  .join('')
              : '<p class="muted-p">Nenhuma despesa no período.</p>'
          }
        </div>
      </div>
    </div>

    <div class="db-card">
      <div class="db-card-title">
        <span>Onde mais se gasta</span>
        <span style="font-size:12.5px;color:var(--text2);font-weight:600">top ${forn.length}</span>
      </div>
      <div class="db-rank">
        ${
          forn.length
            ? forn
                .map(
                  (f, i) => `
          <div class="db-rank-item">
            <div class="db-rank-meta">
              <span class="db-rank-pos">${i + 1}º</span>
              <span class="db-rank-name">${esc(f.nome)}</span>
              <span class="db-rank-val">${brl(f.val)}</span>
            </div>
            <div class="db-rank-track">
              <div class="db-rank-fill" style="width:${Math.max(4, Math.round((f.val / maxForn) * 100))}%"></div>
            </div>
            <div style="font-size:12.5px;color:var(--text2)">${f.qtd} nota${f.qtd === 1 ? '' : 's'}
              · ${brl(f.val / f.qtd)} em média</div>
          </div>`
                )
                .join('')
            : '<p class="muted-p">Sem fornecedores identificados no período.</p>'
        }
      </div>
    </div>

    <div class="db-card">
      <div class="db-card-title">
        <span>Pendências</span>
        <a class="link" onclick="irParaNotas(null,${escopo})">Ver notas →</a>
      </div>
      <div class="db-pend">${pendingHint}${pendHtml}</div>
    </div>

    ${ritmoHtml}

    <div class="db-card">
      <div class="db-card-title">
        <span>Últimas notas</span>
        <a class="link" onclick="irParaNotas(null,${escopo})">Ver todas →</a>
      </div>
      <div style="display:flex;flex-direction:column;gap:2px">${recHtml}</div>
    </div>

  </div>`;

  _carregarMiniaturas(recentes, 'dbthumb-').catch(() => {});
}

/* ── VIEW: NOTAS ─────────────────────────────────────────── */
/* Filtro vindo do dashboard (toque numa pendência) */
let filtroNotasFlag = null; // 'sem-valor' | 'sem-anexo' | 'pendente' | null
let filtroNotasAno = false; // true = ano inteiro em vez de um mês

const _ROTULO_FLAG = {
  'sem-valor': '⚠️ Só notas sem valor',
  'sem-anexo': '📎 Só notas sem anexo',
  pendente: '⏳ Só notas aguardando envio',
  'data-suspeita': '📅 Notas com data fora do período',
  duplicata: '🔁 Possíveis registros duplicados',
};

/* Este filtro ignora mês/ano: a nota está escondida por estar fora deles. */
const _FLAG_SEM_PERIODO = 'data-suspeita';

function irParaNotas(flag = null, anoInteiro = false) {
  filtroNotasFlag = flag;
  filtroNotasAno = !!anoInteiro;
  switchView('notas');
}

function limparFiltroNotas() {
  filtroNotasFlag = null;
  filtroNotasAno = false;
  renderNotas();
}

function _passaFiltroNota(n) {
  if (filtroNotasFlag === 'sem-valor') return _n(n.valor) <= 0;
  if (filtroNotasFlag === 'sem-anexo') return !n.foto_path && !n.foto_local;
  if (filtroNotasFlag === 'pendente') return n.sync_status === 'failed' || n.synced === false;
  if (filtroNotasFlag === 'data-suspeita') return _dataImplausivel(n);
  if (filtroNotasFlag === 'duplicata') return _dupMapa.has(n.id);
  const f = String(filtroNotasFlag || '');
  if (f.startsWith('dia:')) return String(n.data || '').slice(0, 10) === f.slice(4);
  /* grupo do resumo do Início: mesmo recorte do valor mostrado lá, sem o Faturamento */
  if (f === 'grupo:cartao') return _naoEhFaturamento(n) && _notaDoCartao(n);
  if (f === 'grupo:carteira') return n.pagamento === 'carteira';
  if (f.startsWith('grupo:')) return _naoEhFaturamento(n) && n.tipo === f.slice(6);
  return true;
}

function _rotuloFiltroNota() {
  const f = String(filtroNotasFlag || '');
  if (f.startsWith('dia:')) return '📅 ' + fmtDataBR(f.slice(4));
  if (f.startsWith('grupo:')) return { cartao: '💳 Cartão', carteira: '💵 Carteira' }[f.slice(6)] || f.slice(6);
  return _ROTULO_FLAG[f] || '📅 Ano inteiro';
}

/* "⚠️ falhou ›": mostra o MOTIVO (antes o app só dizia que falhou) e o que fazer. A nota continua guardada no
   aparelho; nada aqui apaga nada. */
function _explicarFalhaSync(d) {
  const erros = [d?.nota_erro, ...(d?.itens || []).map((i) => i.last_error)].filter(Boolean);
  const bruto = [...new Set(erros)].join(' · ');
  const t = bruto.toLowerCase();
  const tentativas = Math.max(0, ...(d?.itens || []).map((i) => i.attempts || 0));
  let corpo,
    acao = 'fechar';
  if (d?.anexo_bytes === 0 || /vazio|\(0 kb\)/.test(t)) {
    corpo =
      'O anexo desta nota está vazio (0 KB) e o servidor não aceita nota sem anexo.\n\n' +
      'O celular costuma entregar o arquivo assim quando ele está só na nuvem (iCloud, Google Drive, WhatsApp) e ainda não baixou. ' +
      'Abra a nota, anexe o arquivo de novo — antes, abra-o no celular até ele aparecer inteiro, ou tire uma foto — e salve.';
    acao = 'editar';
  } else if (/no m[aá]ximo \d+ kb|erro 413|too large|muito grande/.test(t)) {
    corpo =
      'O arquivo é grande demais: o limite é 20 MB.\n\nAbra a nota e anexe um arquivo menor (uma foto da DANFE costuma bastar).';
    acao = 'editar';
  } else if (/contabilidade|só consulta/.test(t)) {
    corpo =
      'Esta conta é de Contador, que só consulta e baixa relatórios — não lança nem altera notas.\n\nEntre com a conta que lançou esta nota; ela sobe sozinha.';
  } else if (/sem permiss/.test(t)) {
    corpo = 'Esta nota pertence a outra conta deste celular.\n\nEntre com a conta que a lançou; ela sobe sozinha.';
  } else if (/s[oó] gestor ou admin/.test(t)) {
    corpo =
      'Esta nota é de Faturamento, e só gestor ou admin lança.\n\nEntre com uma conta de gestor ou admin; ela sobe sozinha.';
  } else if (/unauthenticated|sess[ãa]o|expirou/.test(t)) {
    corpo = 'Sua sessão expirou.\n\nSaia e entre de novo; a nota continua guardada e sobe sozinha.';
  } else if (
    /demorou|timeout|failed to fetch|load failed|network|sem conex|server error|service unavailable|gateway|erro 5\d\d/.test(
      t
    )
  ) {
    corpo =
      'O servidor ou o sinal ficou instável e o envio não conseguiu terminar. O app tenta de novo sozinho; se quiser, toque em "Tentar de novo".';
    acao = 'tentar';
  } else if (/anexo obrigat/.test(t)) {
    corpo =
      'O anexo desta nota ainda não chegou ao servidor (sinal fraco ou arquivo com problema).\n\nO app tenta de novo. Se continuar assim, abra a nota e anexe o arquivo de novo.';
    acao = 'tentar';
  } else if (bruto) {
    corpo = 'O servidor recusou esta nota: ' + bruto + '\n\nConfira os dados e salve de novo.';
    acao = 'editar';
  } else {
    corpo = 'O app ainda não registrou o motivo. Toque em "Tentar de novo".';
    acao = 'tentar';
  }
  corpo +=
    '\n\nA nota continua guardada neste celular.\nTentativas: ' +
    tentativas +
    (bruto ? '\nDetalhe técnico: ' + bruto : '');
  return { titulo: 'Esta nota ainda não foi enviada', corpo, acao };
}

async function detalharFalhaSync(id) {
  let d = null;
  try {
    d = await DB.getFalhaSync(id);
  } catch (_) {}
  const f = _explicarFalhaSync(d);
  if (f.acao === 'fechar') {
    await mostrarAviso({ titulo: f.titulo, mensagem: f.corpo });
    return;
  }
  const ok = await pedirConfirmacao({
    titulo: f.titulo,
    mensagem: f.corpo,
    confirmar: f.acao === 'editar' ? 'Abrir a nota' : 'Tentar de novo',
    cancelar: 'Fechar',
  });
  if (!ok) return;
  if (f.acao === 'editar') {
    editarNota(id);
    return;
  }
  await DB.tentarDeNovo(id);
  toast('Tentando enviar de novo…');
  if (sb && user && navigator.onLine) {
    await DB.sync(sb, user.id).catch(() => {});
    await carregarDadosLocais();
    if (viewAtual === 'notas') renderNotas();
  }
}

function _statusNota(n) {
  if (n?.sync_status === 'failed')
    return `<button type="button" class="sync-pill failed" title="Toque para ver o motivo" data-nota="${_at(n.id)}" onclick="event.stopPropagation();detalharFalhaSync(this.dataset.nota)">⚠️ falhou ›</button>`;
  if (n?.sync_status === 'pending' || n?.synced === false)
    return '<span class="sync-pill pending" title="Pendente de sincronização">⏳ pendente</span>';
  /* 30/11/2026: "✓ ok" queria dizer só "enviada", e quem conferia entendia que a nota estava certa */
  if (!n?.foto_path && !n?.foto_local)
    return '<span class="sync-pill pending" title="Enviada, mas sem a foto ou o arquivo">📎 sem anexo</span>';
  if (_fotoMarcadaEmBranco(n))
    return '<span class="sync-pill pending" title="O anexo não mostra dados de nota">📷 foto em branco</span>';
  if (!(Number(n.valor) > 0) || _dataNoFuturo(n.data) || _dupMapa.has(n.id)) return ''; // o cartão já mostra o problema
  return '<span class="sync-pill synced" title="Sincronizado">✓ ok</span>';
}

/* Nota igual ATIVA do mesmo dono (para avisar antes de restaurar) */
function _dupNaLixeira(n) {
  for (const v of notas) {
    if (v.id === n.id || v.deleted || (n.user_id && v.user_id && v.user_id !== n.user_id)) continue;
    const m = _motivoDuplicata(n, v);
    if (m) return { nota: v, motivo: m };
  }
  return null;
}

async function restaurarNota(id) {
  const arq = (await DB.getDeletedNotasUser(user.id).catch(() => [])).find((x) => x.id === id);
  if (await window.Fechamento?.barrarNotas([arq])) return;
  const d = arq ? _dupNaLixeira(arq) : null;
  if (
    d &&
    !(await pedirConfirmacao({
      mensagem: `Já existe uma nota igual ativa:\n${_resumoNota(d.nota)}\n\nRestaurar mesmo assim? Vai ficar duplicada.`,
      confirmar: 'Restaurar',
    }))
  )
    return;
  /* 21/10/2026: enquanto esta ficou na lixeira, o Faturamento (ou outra pessoa) pode ter lançado a mesma nota — o aparelho não vê isso */
  if (!d && arq) {
    const r = await _duplicadaNaEquipe(_candidataDeNota(arq), arq.id);
    if (
      r &&
      !(await pedirConfirmacao({
        mensagem: `${_textoDuplicataEquipe(r)}\n\nRestaurar mesmo assim? Vai ficar duplicada.`,
        confirmar: 'Restaurar',
      }))
    )
      return;
  }
  const n = await DB.restoreNota(id);
  if (!n) {
    toast('Lançamento não encontrado na lixeira', 'err');
    return;
  }
  await carregarDadosLocais();
  if (viewAtual === 'lixeira') renderNotasApagadas();
  else renderNotas();
  syncToDrive().catch(() => {});
  if (sb && navigator.onLine) DB.sync(sb, user.id).catch(() => {});
  toast('Lançamento restaurado');
}

/* Definitivo é definitivo: a linha sai do banco e o anexo sai do Storage,
   sem lixeira para voltar. Pode o DONO da nota e a gestão (gestor ou admin);
   o servidor confere a mesma regra (NotaController::destroy).
   Até 22/10/2026 o gestor ficava de fora e não limpava nem a nota de
   Faturamento sem colaborador (sem user_id), que só ele lança — pedido do
   Paulo em 23/10/2026. */
function _podeApagarDefinitivo(n) {
  if (!user || !n) return false;
  return (n.user_id && n.user_id === user.id) || _ehGestorOuAdmin();
}

async function apagarDefinitivo(id) {
  const n = (await DB.getDeletedNotasUser(user.id).catch(() => [])).find((x) => x.id === id) || _notaPorId(id);
  if (!n) {
    toast('Lançamento não encontrado', 'err');
    return;
  }
  if (!_podeApagarDefinitivo(n)) {
    toast('Só o dono da nota, o gestor ou o admin pode apagar em definitivo', 'err');
    return;
  }
  if (await window.Fechamento?.barrarNotas([n])) return;

  /* Sem internet não dá: apagaria só aqui, a linha continuaria no Supabase e
     a sincronização seguinte traria a nota de volta. */
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para apagar em definitivo', 'err');
    return;
  }

  const resumo = [
    n.tipo,
    n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : null),
    n.data ? fmtData(n.data) : null,
    brl(n.valor),
  ]
    .filter(Boolean)
    .join(' · ');
  const confirmouApagar = await pedirPalavra({
    titulo: 'Apagar em definitivo',
    mensagem:
      resumo + '\n\nA nota e o anexo saem do sistema para sempre. Não vão para a lixeira e não há como restaurar.',
    confirmar: 'Apagar',
  });
  if (!confirmouApagar) return;

  setLoading(true);
  try {
    // 1) linha + anexo no servidor (a API apaga o arquivo do disco junto) —
    //    se falhar, para tudo: apagar só aqui traria de volta
    await sb.notas.delete(id);
    // 2) só então some daqui
    await DB.purgeNotaLocal(id);

    await carregarDadosLocais();
    if (viewAtual === 'lixeira') renderNotasApagadas();
    else renderNotas();
    toast('Lançamento apagado em definitivo');
  } catch (e) {
    if (e?.status === 404) {
      /* já não existe no servidor (apagada por outro aparelho): o que sobrou
         é a cópia local — some daqui e pronto */
      await DB.purgeNotaLocal(id);
      await carregarDadosLocais();
      if (viewAtual === 'lixeira') renderNotasApagadas();
      else renderNotas();
      toast('Já não existia no servidor — removida deste aparelho');
      return;
    }
    toast('Não foi possível apagar: ' + (e.message || e), 'err');
  } finally {
    setLoading(false);
  }
}

/* Cópia órfã da lixeira (não existe no servidor): só limpa o aparelho. */
async function limparDaLixeira(id) {
  if (
    !(await pedirConfirmacao({
      mensagem: 'Remover este item da lixeira deste aparelho?\n\nEle já não existe no servidor.',
      confirmar: 'Remover',
      perigo: true,
    }))
  )
    return;
  await DB.limparDaLixeira(id, true);
  await carregarDadosLocais();
  renderNotasApagadas();
  toast('Removido da lixeira');
}

async function renderNotasApagadas() {
  const el = $('app-content');
  if (!user) {
    el.innerHTML =
      '<div class="empty-state"><div class="empty-icon">🗑️</div><p>Faça login para ver os lançamentos apagados.</p></div>';
    return;
  }
  let items = await DB.getDeletedNotasUser(user.id).catch(() => []);

  /* 20/09/2026: a lixeira guardava cópias que já não existem no servidor
     (apagadas em definitivo por outro aparelho, ou da época do Supabase) —
     "Apagar definitivo" falhava com 404 e "Restaurar" criava uma nota
     repetida. Com internet, pergunta ao servidor o que ainda existe:
       • não existe lá → "só neste aparelho": só dá para limpar daqui;
       • existe e NÃO está apagada → foi restaurada em outro lugar: sai da
         lixeira sozinha (o sync já trouxe a viva). */
  const noServidor = new Map();
  if (sb && navigator.onLine && items.length) {
    try {
      (await sb.notas.existem(items.map((n) => n.id))).forEach((x) => noServidor.set(x.id, x.deleted));
      const limpar = items.filter((n) => noServidor.has(n.id) && noServidor.get(n.id) === false);
      for (const n of limpar) await DB.limparDaLixeira(n.id, false).catch(() => {});
      if (limpar.length) items = items.filter((n) => !limpar.includes(n));
      items.forEach((n) => {
        n._orfa = !noServidor.has(n.id);
      });
    } catch (_) {
      /* offline ou erro: mostra como sempre */
    }
  }
  /* 06/11/2026 (pedido do Cleiton): o apagado do Faturamento fica em seção própria. Quem gerencia recebe do servidor; só fica
     na lista de cima o que ainda não subiu, para não sumir de nenhuma das duas. */
  const vaiProFaturamento = (n) => n.pagamento === 'empresa' && noServidor.get(n.id) === true && _ehGestorOuAdmin();
  const ns = (items || [])
    .filter((n) => !vaiProFaturamento(n))
    .sort((a, b) => String(b.deleted_at || '').localeCompare(String(a.deleted_at || '')));
  /* 30/10/2026 (pedido do Paulo): gestor/admin também veem o que a EQUIPE apagou — de quem era e quem apagou. Vem direto do
     servidor (a lixeira do aparelho só guarda o que passou por ele); o que já está na lista de cima não repete. */
  let daEquipe = [];
  if (_ehGestorOuAdmin() && sb && navigator.onLine) {
    try {
      const jaTem = new Set(ns.map((n) => n.id));
      daEquipe = ((await sb.notas.list({ deleted: '1' })) || [])
        .filter((n) => n && n.deleted && !jaTem.has(n.id))
        .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
    } catch (_) {
      daEquipe = [];
    }
  }
  /* 18/11/2026 (Lote 3): pedidos de repasse/recarga recusados nos últimos 60 dias, com quem recusou e o motivo. O gestor vê
     os da equipe; o colaborador, os dele (o servidor filtra). Só leitura: pedido recusado não se restaura — faz-se outro. */
  let recusados = [];
  if (sb && navigator.onLine && !_ehContabilidade()) {
    try {
      const desde = Date.now() - 60 * 864e5;
      recusados = ((await sb.repasses.list({ deleted: '1' })) || [])
        .filter((x) => x && x.recusado_em && Date.parse(x.recusado_em) >= desde)
        .sort((a, b) => String(b.recusado_em).localeCompare(String(a.recusado_em)));
    } catch (_) {
      recusados = [];
    }
  }
  const fmtHora = (d) => {
    try {
      return new Date(d).toLocaleString('pt-BR', {
        timeZone: FusoBR.TZ,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (_) {
      return '—';
    }
  };

  let html = `
  <div class="page-hd">
    <div class="mes-nav">
      <button class="btn-mes-nav" aria-label="Voltar" onclick="voltarView()">‹</button>
      <span class="mes-label">Lançamentos apagados</span>
      <button class="btn btn-sm btn-outline" onclick="voltarView()">Voltar</button>
    </div>
  </div>`;
  /* Lote 2 (17/11/2026): "Voltar" leva à tela de onde veio (o gestor entra pelo menu Controle, não por Notas); cada seção
     mostra quantidade e soma; a busca acha por empresa, pessoa ou valor nas duas listas. */
  const somaApag = (arr) => arr.reduce((t, n) => t + (Number(n.valor) || 0), 0);
  const tituloApag = (rotulo, arr) =>
    `<div class="lix-tit">${rotulo} <span>(${arr.length} · ${brl(somaApag(arr))})</span></div>`;
  const buscaDe = (n, ...extra) =>
    _at(
      [n.razao_social, n.cnpj, n.subtipo, n.tipo, brl(Number(n.valor) || 0), ...extra]
        .filter(Boolean)
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
    );
  if (ns.length + daEquipe.length > 3)
    html += `<div class="lix-busca"><input class="inp" type="search" placeholder="🔍 Buscar empresa, pessoa ou valor" autocomplete="off" aria-label="Buscar nos apagados" oninput="filtrarApagados(this.value)"></div>`;

  if (!ns.length && !daEquipe.length && !recusados.length) {
    html += `<div class="empty-state">
      <div class="empty-icon">🗑️</div>
      <p>Nenhum lançamento apagado por aqui.</p>
      <button class="btn btn-primary" onclick="switchView('notas')">Voltar para as notas</button>
    </div>`;
  } else if (ns.length) {
    html += `${daEquipe.length ? tituloApag('📱 Apagadas por você', ns) : `<div class="lix-tit"><span>${ns.length} · ${brl(somaApag(ns))}</span></div>`}<div style="display:flex;justify-content:flex-end;padding:0 14px 8px">
      <button class="btn btn-sm btn-outline" id="nota-selbtn" onclick="selecionarNotas(!this.classList.contains('on'))">☑️ Selecionar</button>
    </div>${selNotasBarraHTML('lixeira')}`;
    html += `<div class="notas-list" id="notas-list">`;
    ns.forEach((n) => {
      html += `
      <div class="nota-card" data-tipo="${_at(n.tipo)}" data-busca="${buscaDe(n, n.user_id && n.user_id !== user.id ? equipePorId[n.user_id]?.nome || '' : '')}">
        ${n._orfa ? '' : `<input type="checkbox" class="nota-chk" value="${_at(n.id)}" onchange="marcarNota(this.value,this.checked)" aria-label="Selecionar este lançamento">`}
        <div class="nota-head">
          <span class="tipo-badge tipo-${_at(n.tipo)}">${esc(n.tipo)}</span>
          ${n.subtipo ? `<span class="subtipo-tag">${esc(n.subtipo)}</span>` : ''}
          ${n.pagamento === 'empresa' ? '<span class="subtipo-tag">🏢 Faturamento</span>' : ''}
          <span class="nota-data">${fmtHora(n.deleted_at || n.updated_at || n.created_at)}</span>
        </div>
        <div class="nota-body">
          <div class="nota-empresa">${esc(n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa'))}</div>
          ${n.observacao ? `<div class="nota-obs">${esc(n.observacao)}</div>` : ''}
          ${n.user_id && n.user_id !== user.id ? `<div class="nota-obs">👤 Nota de <b>${esc(equipePorId[n.user_id]?.nome || 'colaborador')}</b></div>` : ''}
        </div>
        ${(() => {
          const d = _dupNaLixeira(n);
          const avisos = [];
          if (d)
            avisos.push(
              `⚠️ <b>Já existe uma nota igual ativa</b> (${esc(_resumoNota(d.nota))}). Restaurar vai duplicar.`
            );
          if (n._orfa) avisos.push('📱 <b>Só neste aparelho</b> — não existe mais no servidor. Pode limpar daqui.');
          return avisos.length
            ? `<div class="nota-obs" style="color:#b45309;background:#fff7e6;border-radius:8px;padding:6px 8px;margin:6px 0 2px">${avisos.join('<br>')}</div>`
            : '';
        })()}
        <div class="nota-foot">
          <span class="nota-valor">${Number(n.valor) > 0 ? brl(n.valor) : '<span style="color:var(--danger)">⚠️ sem valor</span>'}</span>
          <div class="nota-actions">
            ${
              n._orfa
                ? `<button class="btn btn-sm btn-danger-outline" data-nota="${_at(n.id)}" onclick="limparDaLixeira(this.dataset.nota)">Limpar daqui</button>`
                : `<button class="btn-icon-sm" data-nota="${_at(n.id)}" onclick="abrirHistoricoNota(this.dataset.nota)" title="Histórico" aria-label="Histórico da nota">🕘</button>
            <button class="btn btn-sm ${_dupNaLixeira(n) ? 'btn-outline' : 'btn-primary'}" data-nota="${_at(n.id)}" onclick="restaurarNota(this.dataset.nota)">Restaurar</button>
            ${
              _podeApagarDefinitivo(n)
                ? `<button class="btn btn-sm btn-danger-outline" data-nota="${_at(n.id)}"
              onclick="apagarDefinitivo(this.dataset.nota)" title="Apagar em definitivo">Apagar definitivo</button>`
                : ''
            }`
            }
          </div>
        </div>
      </div>`;
    });
    html += `</div>`;
  }

  if (daEquipe.length) {
    const nomeDe = (uid) =>
      uid
        ? equipePorId[uid]?.nome ||
          equipePorId[uid]?.email ||
          (uid === user.id ? user.nome || user.email : 'colaborador removido')
        : 'Faturamento geral (sem colaborador)';
    const doFaturamento = daEquipe.filter((n) => n.pagamento === 'empresa');
    const dosColaboradores = daEquipe.filter((n) => n.pagamento !== 'empresa');
    const tituloSecao = (rotulo, arr) => tituloApag(rotulo, arr);
    html += `<div style="display:flex;justify-content:flex-end;padding:14px 14px 0">
      <button class="btn btn-sm btn-outline" id="eq-selbtn" onclick="selecionarEquipe(!this.classList.contains('on'))">☑️ Selecionar</button>
    </div>
    <div id="eq-selbar" class="cdet-selbar" style="display:none">
      <span class="sel-qtd"></span>
      <a href="#" onclick="event.preventDefault();marcarTodasEquipe(true)">marcar todas</a>
      <a href="#" onclick="event.preventDefault();marcarTodasEquipe(false)">limpar</a>
      <button class="btn btn-sm btn-primary sel-acao" data-rotulo="♻️ Restaurar" onclick="restaurarEquipeSelecionadas()" disabled>♻️ Restaurar</button>
      <button class="btn btn-sm btn-danger-outline sel-acao" data-rotulo="🗑 Apagar definitivo" onclick="apagarEquipeSelecionadas()" disabled>🗑 Apagar definitivo</button>
      <button class="btn btn-sm btn-outline" onclick="selecionarEquipe(false)">Cancelar</button>
    </div>`;
    const cartaoEquipe = (n) => {
      const quem = n.updated_by ? nomeDe(n.updated_by) : 'não registrado';
      return `
      <div class="nota-card" data-tipo="${_at(n.tipo)}" data-busca="${buscaDe(n, nomeDe(n.user_id), quem)}">
        <input type="checkbox" class="nota-chk" value="${_at(n.id)}" onchange="marcarEquipe(this.value,this.checked)" aria-label="Selecionar este lançamento">
        <div class="nota-head">
          <span class="tipo-badge tipo-${_at(n.tipo)}">${esc(n.tipo)}</span>
          ${n.subtipo ? `<span class="subtipo-tag">${esc(n.subtipo)}</span>` : ''}
          ${n.pagamento === 'empresa' ? '<span class="subtipo-tag">🏢 Faturamento</span>' : ''}
          <span class="nota-data">${fmtHora(n.updated_at)}</span>
        </div>
        <div class="nota-body">
          <div class="nota-empresa">${esc(n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa'))}</div>
          <div class="nota-obs">👤 Nota de <b>${esc(nomeDe(n.user_id))}</b><br>🗑 Apagada por <b>${esc(quem)}</b> · ${fmtHora(n.updated_at)}${n.data ? `<br>📅 Data da nota: ${esc(fmtData(n.data))}` : ''}</div>
        </div>
        <div class="nota-foot">
          <span class="nota-valor">${Number(n.valor) > 0 ? brl(n.valor) : '<span style="color:var(--danger)">⚠️ sem valor</span>'}</span>
          <div class="nota-actions">
            <button class="btn-icon-sm" data-nota="${_at(n.id)}" onclick="abrirHistoricoNota(this.dataset.nota)" title="Histórico" aria-label="Histórico da nota">🕘</button>
            <button class="btn btn-sm btn-primary" data-nota="${_at(n.id)}" onclick="lixeiraEquipeRestaurar(this.dataset.nota)">Restaurar</button>
            <button class="btn btn-sm btn-danger-outline" data-nota="${_at(n.id)}" onclick="lixeiraEquipeApagar(this.dataset.nota)" title="Apagar em definitivo">Apagar definitivo</button>
          </div>
        </div>
      </div>`;
    };
    if (doFaturamento.length)
      html += `${tituloSecao('🏢 Apagadas do Faturamento', doFaturamento)}
      <div class="notas-list notas-eq-lista" id="notas-faturamento-apagadas">${doFaturamento.map(cartaoEquipe).join('')}</div>`;
    if (dosColaboradores.length)
      html += `${tituloSecao('👥 Apagadas pela equipe', dosColaboradores)}
      <div class="notas-list notas-eq-lista" id="notas-equipe-apagadas">${dosColaboradores.map(cartaoEquipe).join('')}</div>`;
  }

  if (recusados.length) {
    const nomeR = (uid) => equipePorId[uid]?.nome || (uid === user.id ? user.nome || 'você' : 'gestão');
    html += `${tituloApag('🚫 Pedidos recusados', recusados)}
      <div class="notas-list" id="pedidos-recusados">${recusados
        .map(
          (x) => `
      <div class="nota-card" data-tipo="${_at(x.tipo)}" data-busca="${_at(
        [nomeR(x.user_id), nomeR(x.recusado_por), x.motivo_recusa, x.tipo, brl(Number(x.valor) || 0)]
          .filter(Boolean)
          .join(' ')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
      )}">
        <div class="nota-head">
          <span class="tipo-badge tipo-${_at(x.tipo)}">${esc(x.tipo)}</span>
          <span class="subtipo-tag">${x.destino === 'recarga' ? '💳 Pedido de recarga' : '💰 Pedido de repasse'}</span>
          <span class="nota-data">${fmtHora(x.recusado_em)}</span>
        </div>
        <div class="nota-body">
          <div class="nota-obs">${x.user_id !== user.id ? `👤 Pedido de <b>${esc(nomeR(x.user_id))}</b><br>` : ''}🚫 Recusado por <b>${esc(nomeR(x.recusado_por))}</b>${x.motivo_recusa ? `<br>💬 ${esc(x.motivo_recusa)}` : ''}</div>
        </div>
        <div class="nota-foot"><span class="nota-valor">${brl(x.valor)}</span></div>
      </div>`
        )
        .join('')}</div>`;
  }

  _selNotas.clear();
  _selEq.clear();
  _equipeApagadasCache = daEquipe;
  el.innerHTML = html;
}

/* Busca dos Apagados (Lote 2, 17/11/2026): esconde o cartão que não tem o texto; sem acento e sem caixa. */
function filtrarApagados(txt) {
  const t = String(txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  document.querySelectorAll('#app-content .nota-card[data-busca]').forEach((c) => {
    c.style.display = !t || c.dataset.busca.includes(t) ? '' : 'none';
  });
}

/* Seleção em lote das apagadas pela equipe (01/11/2026, pedido do Cleiton): mesma ideia da lixeira própria, mas com conjunto
   e barra próprios — a nota é de outra pessoa, então tudo vai direto ao servidor (sem fila local). */
const _selEq = new Set();
let _equipeApagadasCache = [];

function _eqChks() {
  return [...document.querySelectorAll('.notas-eq-lista .nota-chk')];
}

function _eqAtualizar() {
  const barra = $('eq-selbar');
  if (!barra) return;
  const n = _selEq.size;
  barra.querySelector('.sel-qtd').textContent = n ? `${n} selecionada${n > 1 ? 's' : ''}` : 'Nenhuma selecionada';
  barra.querySelectorAll('.sel-acao').forEach((b) => {
    b.disabled = !n;
    b.textContent = n ? `${b.dataset.rotulo} ${n}` : b.dataset.rotulo;
  });
  _eqChks().forEach((c) => {
    c.checked = _selEq.has(c.value);
    c.closest('.nota-card').classList.toggle('sel', c.checked);
  });
}

function selecionarEquipe(ligar) {
  const listas = [...document.querySelectorAll('.notas-eq-lista')],
    barra = $('eq-selbar');
  if (!listas.length || !barra) return;
  _selEq.clear();
  barra.style.display = ligar ? 'flex' : 'none';
  $('eq-selbtn')?.classList.toggle('on', !!ligar);
  listas.forEach((lista) => {
    lista.classList.toggle('nota-sel-on', !!ligar);
    lista.onclick = ligar
      ? (e) => {
          if (e.target.closest('button,a,input')) return;
          const c = e.target.closest('.nota-card')?.querySelector('.nota-chk');
          if (c) marcarEquipe(c.value, !c.checked);
        }
      : null;
  });
  _eqAtualizar();
}

function marcarEquipe(id, on) {
  on ? _selEq.add(id) : _selEq.delete(id);
  _eqAtualizar();
}

function marcarTodasEquipe(on) {
  _selEq.clear();
  if (on) _eqChks().forEach((c) => _selEq.add(c.value));
  _eqAtualizar();
}

function _eqSelecionadas() {
  const porId = new Map(_equipeApagadasCache.map((n) => [n.id, n]));
  return [..._selEq].map((id) => porId.get(id)).filter(Boolean);
}

async function _eqEmLote(lista, acao) {
  let feitas = 0,
    falhou = 0;
  setLoading(true, acao === 'apagar' ? 'Apagando…' : 'Restaurando…');
  try {
    for (const n of lista) {
      try {
        if (acao === 'apagar') await sb.notas.delete(n.id);
        else await sb.notas.lixeira(n.id, false);
        feitas++;
      } catch (e) {
        if (acao === 'apagar' && e?.status === 404)
          feitas++; // já não existia no servidor
        else falhou++;
      }
    }
  } finally {
    setLoading(false);
  }
  if (viewAtual === 'lixeira') await renderNotasApagadas();
  return { feitas, falhou };
}

async function restaurarEquipeSelecionadas() {
  if (!_ehGestorOuAdmin() || !sb || !navigator.onLine) {
    toast('Precisa de internet e de conta de gestor ou admin', 'err');
    return false;
  }
  const lista = _eqSelecionadas();
  if (!lista.length) {
    toast('Nenhum lançamento selecionado', 'err');
    return false;
  }
  const ok = await pedirConfirmacao({
    titulo: `Restaurar ${lista.length} lançamento${lista.length > 1 ? 's' : ''}?`,
    mensagem: `Soma: ${brl(_somaNotas(lista))}

Eles voltam para as notas de quem os lançou, no saldo e nas planilhas.`,
    confirmar: `Restaurar ${lista.length}`,
  });
  if (!ok) return false;
  const { feitas, falhou } = await _eqEmLote(lista, 'restaurar');
  toast(
    falhou
      ? `${feitas} restaurado${feitas === 1 ? '' : 's'}, ${falhou} não deu`
      : feitas === 1
        ? 'Lançamento restaurado'
        : `${feitas} lançamentos restaurados`,
    falhou ? 'err' : undefined
  );
  return feitas > 0;
}

async function apagarEquipeSelecionadas() {
  if (!_ehGestorOuAdmin() || !sb || !navigator.onLine) {
    toast('Precisa de internet e de conta de gestor ou admin', 'err');
    return false;
  }
  const lista = _eqSelecionadas();
  if (!lista.length) {
    toast('Nenhum lançamento selecionado', 'err');
    return false;
  }
  const ok = await pedirPalavra({
    titulo: `Apagar ${lista.length} em definitivo`,
    mensagem: `Soma: ${brl(_somaNotas(lista))}

As notas e os anexos saem do sistema para sempre. Não vão para a lixeira e não há como restaurar.`,
    confirmar: `Apagar ${lista.length}`,
  });
  if (!ok) return false;
  const { feitas, falhou } = await _eqEmLote(lista, 'apagar');
  toast(
    falhou
      ? `${feitas} apagado${feitas === 1 ? '' : 's'} em definitivo, ${falhou} não deu`
      : feitas === 1
        ? 'Lançamento apagado em definitivo'
        : `${feitas} lançamentos apagados em definitivo`,
    falhou ? 'err' : undefined
  );
  return feitas > 0;
}

/* Apagadas pela equipe (30/10/2026): a nota não está no aparelho de quem restaura, então vai direto ao servidor. */
async function lixeiraEquipeRestaurar(id) {
  if (!_ehGestorOuAdmin() || !sb || !navigator.onLine) {
    toast('Precisa de internet e de conta de gestor ou admin', 'err');
    return;
  }
  setLoading(true, 'Restaurando…');
  try {
    await sb.notas.lixeira(id, false);
    toast('Lançamento restaurado');
    if (viewAtual === 'lixeira') renderNotasApagadas();
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
  } finally {
    setLoading(false);
  }
}

async function lixeiraEquipeApagar(id) {
  if (!_ehGestorOuAdmin() || !sb || !navigator.onLine) {
    toast('Precisa de internet e de conta de gestor ou admin', 'err');
    return;
  }
  const ok = await pedirPalavra({
    titulo: 'Apagar em definitivo?',
    mensagem: 'A nota e o anexo saem do sistema para sempre. Não vão para a lixeira e não há como restaurar.',
    confirmar: 'Apagar',
  });
  if (!ok) return;
  setLoading(true, 'Apagando…');
  try {
    await sb.notas.delete(id);
    toast('Apagada em definitivo');
    if (viewAtual === 'lixeira') renderNotasApagadas();
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
  } finally {
    setLoading(false);
  }
}

/* ═══════════════════════════════════════════════════════════
   HISTÓRICO (26/09/2026, pedido do Cleiton) — "criar rastro de qualquer
   modificação (edição, arquivos apagados), especificar quem realizou".
   Só gestor/admin. Junta, dos últimos 60 dias: notas criadas/editadas/
   apagadas (updated_by já existia) e apagadas em definitivo (lápide em
   notas_apagadas), mais repasses/recargas criados/editados/apagados
   (created_by/updated_by novos, build 287 — repasse antigo aparece sem
   "quem", só a partir de agora fica completo). Sempre busca no servidor:
   é auditoria, não pode confiar só na cópia local. */
/* 27/09/2026: segunda tela migrada pra componente (Svelte) — Histórico é só
   leitura (nenhum botão de ação), mesmo mostrando valores em R$; a lógica
   de buscar/juntar as 4 fontes e montar a lista mora inteira em
   svelte-historico/src/App.svelte agora. */
function renderHistorico() {
  const el = $('app-content');
  if (!_ehGestorOuAdmin()) {
    switchView('inicio');
    return;
  }
  el.innerHTML = ''; // Svelte.mount() só ANEXA no alvo — precisa esvaziar antes, como todo renderX()
  window.SvelteHistorico?.montar(el, {
    sb,
    user,
    equipePorId,
    brl,
    esc,
    formatarCnpj: (cnpj) => window.BrasilAPI?.formatar?.(cnpj) || cnpj,
    abrirHistoricoNota, // Lote 2 (17/11/2026): tocar numa nota do Histórico mostra o que mudou nela
  });
}

/* 13/11/2026: Petermann Documentos (módulo Svelte próprio). Sem aoSair: o app já tem o seu logout. */
function renderDocumentos() {
  const el = $('app-content');
  if (!_veDocumentos()) {
    switchView('inicio');
    return;
  }
  /* 04/12/2026: Documentos carrega na primeira vez que a tela abre (não mais na abertura do app) */
  if (!window.SvelteDocumentos && renderDocumentos._estado !== 'falhou') {
    if (renderDocumentos._estado !== 'carregando') {
      renderDocumentos._estado = 'carregando';
      carregarModulo('svelte-documentos', 'SvelteDocumentos')
        .then(
          () => (renderDocumentos._estado = null),
          () => (renderDocumentos._estado = 'falhou')
        )
        .then(() => {
          if (viewAtual === 'documentos') renderDocumentos();
        });
    }
    el.innerHTML = '<div class="loading-state"><div class="spin"></div><p>Carregando documentos…</p></div>';
    return;
  }
  el.innerHTML = '';
  /* script do módulo não carregou (rede ruim, cache velho): avisa em vez de deixar a tela em branco */
  if (!window.SvelteDocumentos) {
    el.innerHTML = `<div class="empty-state">
      <div class="empty-icon">📄</div>
      <p>Não foi possível abrir Documentos. Tente de novo.</p>
      <button class="btn btn-primary" onclick="renderDocumentos._estado = null; renderDocumentos()">Tentar de novo</button>
    </div>`;
    return;
  }
  window.SvelteDocumentos.montar(el, {
    token: window.API?.auth?.token,
    papel: user.role,
    base: window.API?.BASE,
    carregarPdf: async () => {
      await _ensurePdfJs();
      return window.pdfjsLib;
    },
  });
}

/* 27/09/2026: terceira tela migrada pra componente (Svelte) — Arquivos.
   Diferente de Ajuda/Histórico, tem estado de navegação (colaborador/ano/
   mês) e é chamado de fora (gestor.js: Arquivos.abrirColab(id)) — por
   isso o módulo continua se chamando window.Arquivos, só substitui o
   antigo arquivos.js por dentro. montar() é chamado toda vez que a view
   'arquivos' é escolhida; a lógica de qual nível mostrar mora no bridge. */
const MESES_LONGO_ARQUIVOS = [
  '',
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];
/* Atalho "Notas faturadas" (30/10/2026, pedido do Paulo): cai direto na pasta Faturamento de Arquivos. */
function abrirNotasFaturadas() {
  switchView('arquivos');
  setTimeout(() => window.Arquivos?.abrirFaturamento?.(), 50);
}

function _montarArquivos() {
  const el = $('app-content');
  el.innerHTML = ''; // Svelte.mount() só ANEXA no alvo
  window.Arquivos?.montar(el, {
    sb,
    user,
    esc,
    brl,
    fmtData,
    filAno,
    MESES,
    MESES_LONGO: MESES_LONGO_ARQUIVOS,
    veEquipe: _veEquipe,
    veFolha: _veFolha,
    toast,
    setLoading,
    voltarRodape: _voltarRodape,
    carregarAvatares: () => window.Gestor?.carregarAvatares?.(),
    verFotoCompartilhado: _verArquivoCompartilhado,
    podeExcluir: _ehGestorOuAdmin,
    moverNotaFat: faturadaMoverNota,
    excluirNotaFat: faturadaExcluirNota,
    editarNotaFat: arquivosEditarNota,
    verNotaSemAnexo: _verNotaSemAnexo,
    abrirCustoFolha: abrirCustoFolhaPeloMenu, // cartão "Folha de pagamento (valores)" da pasta Faturamento (build 687)
  });
}

/* Lote 2 (17/11/2026): em Arquivos, a nota sem anexo também abre. Mostra os dados que a lista tem, o histórico da nota e,
   para quem vê a equipe, o atalho para a ficha da pessoa (pasta de colaborador; o Faturamento não tem ficha). */
function _verNotaSemAnexo(n, pasta) {
  document.getElementById('nota-sem-anexo-overlay')?.remove();
  const uid = pasta && !pasta.faturamento ? pasta.user_id : null;
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'nota-sem-anexo-overlay';
  ov.innerHTML = `
    <div class="modal-card" style="max-width:440px" onclick="event.stopPropagation()">
      <div class="modal-hd"><h3>🧾 ${esc(n.razao_social || 'Sem fornecedor')}</h3>
        <button class="btn-close-modal" aria-label="Fechar" onclick="this.closest('.modal-overlay').remove()">✕</button></div>
      <div class="modal-bd">
        <p style="font-size:22px;font-weight:800;margin:0 0 6px">${Number(n.valor) > 0 ? brl(n.valor) : '<span style="color:var(--danger)">⚠️ sem valor</span>'}</p>
        <p style="margin:0 0 4px">${esc(fmtData(n.data))}${n.grupo ? ' · ' + esc(n.grupo) : ''}</p>
        <p style="margin:0 0 10px;color:var(--text2)">${pasta?.faturamento ? '🏢 Faturamento' : '👤 ' + esc(pasta?.nome || pasta?.email || 'Colaborador')}</p>
        <p style="margin:0 0 14px;padding:8px 10px;border-radius:10px;background:rgba(251,191,36,.14);color:#fde68a">📎 Esta nota está sem anexo no servidor.</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn btn-outline" data-nota="${_at(n.id)}" onclick="abrirHistoricoNota(this.dataset.nota)">🕘 Histórico</button>
          ${uid && _veEquipe() ? `<button class="btn btn-primary" data-uid="${_at(uid)}" onclick="const u=this.dataset.uid; document.getElementById('nota-sem-anexo-overlay')?.remove(); switchView('equipe'); setTimeout(() => Gestor.abrir(u), 400)">👤 Abrir a ficha</button>` : ''}
        </div>
      </div>
    </div>`;
  ov.addEventListener('click', (e) => {
    if (e.target === ov) ov.remove();
  });
  document.body.appendChild(ov);
}

/* Abre a foto/PDF/XML de uma nota (antes vivia dentro do arquivos.js
   original, como Arquivos.ver()) — usa o mesmo visualizador de foto
   compartilhado com o resto do app (#foto-viewer-overlay). */
async function _verArquivoCompartilhado(n) {
  setLoading(true);
  try {
    const url = await sb.fotos.url(n.foto_path);
    if (!url) {
      toast('Anexo não encontrado', 'err');
      return;
    }
    const ext = n.ext || _extDeUrl(n.foto_path);
    _mostrarViewer({
      url,
      ext,
      nome: _nomeDoAnexo(n.arquivo || n.razao_social || n.grupo, ext),
      html: `<b style="font-size:18px;color:#fff">${esc(n.razao_social || 'Sem fornecedor')}</b><br>${esc(n.grupo)} · ${fmtData(n.data)} · ${brl(n.valor)}<br><small style="opacity:.7">${esc(n.pasta)}/${esc(n.arquivo || '')}</small>`,
    });
  } catch (e) {
    toast('Não abriu: ' + (e.message || 'erro'), 'err');
  } finally {
    setLoading(false);
  }
}

function renderNotas() {
  _recalcularDuplicatas(notas);
  const el = $('app-content');
  _selNotas.clear(); // lista nova: volta ao modo normal, sem seleção
  const soDoDia = String(filtroNotasFlag || '').startsWith('dia:'); // a semana do Início pode cruzar a virada do mês
  const semPeriodo = filtroNotasFlag === _FLAG_SEM_PERIODO || soDoDia;
  const noPeriodo = (n) => semPeriodo || (n.ano === filAno && (filtroNotasAno || n.mes === filMes));
  const ns = notas
    .filter((n) => !n.deleted && noPeriodo(n) && _passaFiltroNota(n))
    .sort((a, b) => _dataDe(b).localeCompare(_dataDe(a)));

  const periodo = soDoDia
    ? fmtDataBR(filtroNotasFlag.slice(4))
    : semPeriodo
      ? 'Todos os períodos'
      : filtroNotasAno
        ? String(filAno)
        : `${MESES[filMes - 1]} ${filAno}`;

  let html = `
  <div class="page-hd">
    <div class="mes-nav">
      <button class="btn-mes-nav" onclick="mudarMes(-1)">‹</button>
      <span class="mes-label">${periodo}</span>
      <button class="btn-mes-nav" onclick="mudarMes(1)">›</button>
    </div>
    <div class="fil-tipo">
      <button class="chip active" data-fil="all"  onclick="filtrarTipo(this)">Todas</button>
      ${
        _usaCartao()
          ? `<button class="chip" data-fil="cartao"   onclick="filtrarTipo(this)">💳 Cartão</button>
      <button class="chip" data-fil="carteira" onclick="filtrarTipo(this)">💵 Carteira</button>`
          : ''
      }
      <button class="chip"        data-fil="RDA"  onclick="filtrarTipo(this)">RDA</button>
      <button class="chip"        data-fil="RDM"  onclick="filtrarTipo(this)">RDM</button>
      <button class="chip" onclick="switchView('lixeira')">🗑 Apagados</button>
      ${_ehGestorOuAdmin() ? `<button class="chip" onclick="abrirNotasFaturadas()">🏢 Notas faturadas</button>` : ''}
    </div>
  </div>`;

  if (filtroNotasFlag || filtroNotasAno) {
    html += `<div class="fil-ativo">
      <span>${_rotuloFiltroNota()}${filtroNotasFlag && filtroNotasAno ? ' · ano inteiro' : ''} — ${ns.length} nota${
        ns.length === 1 ? '' : 's'
      }</span>
      <button onclick="limparFiltroNotas()" title="Limpar filtro">✕</button>
    </div>`;
  }

  if (!ns.length) {
    html += `<div class="empty-state">
      <div class="empty-icon">📋</div>
      <p>${filtroNotasFlag ? 'Nenhuma nota com esse filtro em' : 'Nenhuma nota em'} ${periodo}</p>
      ${!filtroNotasFlag && !filtroNotasAno ? '<p style="font-size:14px;color:var(--text2);margin-top:6px">Se ficou offline, as notas novas ficam salvas no aparelho e sincronizam depois.</p>' : ''}
      <button class="btn btn-primary" onclick="${
        filtroNotasFlag || filtroNotasAno ? 'limparFiltroNotas()' : 'abrirCaptura()'
      }">${filtroNotasFlag || filtroNotasAno ? 'Limpar filtro' : '+ Lançar'}</button>
    </div>`;
  } else {
    html += `<div style="display:flex;justify-content:flex-end;padding:0 14px 8px">
      <button class="btn btn-sm btn-outline" id="nota-selbtn" onclick="selecionarNotas(!this.classList.contains('on'))">☑️ Selecionar</button>
    </div>${selNotasBarraHTML()}`;
    html += `<div class="notas-list" id="notas-list">`;
    ns.forEach((n) => {
      html += cardNotaHTML(n);
    });
    html += `</div>`;
  }
  el.innerHTML = html;
  _carregarMiniaturas(ns).catch(() => {});
}

/* Cartão de uma nota na lista — o mesmo em "Notas" e no detalhe do
   colaborador da aba Equipe (gestor.js chama daqui). Os botões procuram a
   nota pelo id na lista global `notas`; para gestor/admin ela já inclui as
   notas da equipe, e o detalhe garante isso antes de desenhar. */
/* Falta algo que a planilha da empresa pede? Ela tem, em cada categoria,
   DATA · CNPJ DA NOTA · Nº DA NOTA · R$. Sem CNPJ o servidor escreve a razão
   social no lugar, e sem número a célula fica vazia (24/09/2026). */
/* ═══════════════════════════════════════════════════════════
   PENDÊNCIAS — o que falta em cada lançamento (24/09/2026)
   Antes o Início dizia só "1 sem CNPJ ou nº da nota" e mandava para o
   Painel. Pedido do Cleiton: dizer QUAL nota e o que falta NELA, e abrir a
   nota para corrigir ali mesmo.
═══════════════════════════════════════════════════════════ */
/* Recibo/comprovante (documento "outro") não tem número nem série — cobrar
   isso dele é ruído. Pedido do Cleiton em 24/09/2026. O CNPJ continua sendo
   pedido: no recibo ele é o do estabelecimento, e a empresa quer. */
function _ehRecibo(n) {
  return String(n?.documento || '') === 'outro';
}

/* O servidor marcou o anexo desta nota como foto em branco? (a coluna vem como true/1; null/ausente = não medida) */
function _fotoMarcadaEmBranco(n) {
  return n?.foto_em_branco === true || n?.foto_em_branco === 1;
}

function _motivosDaNota(n) {
  const motivos = [];
  if (n.sync_status === 'failed' || n.synced === false) motivos.push('aguardando envio');
  if (!n.foto_path && !n.foto_local) motivos.push('sem anexo');
  /* 21/10/2026: o servidor mede o anexo no envio (api/app/Services/FotoEmBranco) e marca foto sem nenhum dado de nota.
     Só marca: a nota continua valendo até alguém trocar a foto (Corrigir). */
  if (_fotoMarcadaEmBranco(n)) motivos.push('foto em branco');
  if (!(Number(n.valor) > 0)) motivos.push('sem valor');
  /* 30/10/2026: nº da nota e CNPJ NÃO são obrigatórios (pedido do Cleiton) — não viram pendência nem aviso. */
  if (_dataNoFuturo(n.data)) motivos.push('data no futuro');
  if (_dupMapa.has(n.id)) motivos.push('possível duplicata');

  return motivos;
}

/* Notas com alguma pendência, da mais recente para a mais antiga.
   24/09/2026: gestor e admin veem também as da equipe — é deles a tarefa de
   corrigir, e notasEquipe já está carregada aqui, sem pedir nada ao
   servidor. Cada linha diz de quem é. */
function _notasComPendencia() {
  _recalcularDuplicatas();
  const minhas = notas;
  const daEquipe = _ehGestorOuAdmin() ? notasEquipe || [] : [];

  return minhas
    .concat(daEquipe)
    .filter((n) => !n.deleted)
    .map((n) => ({ nota: n, motivos: _motivosDaNota(n) }))
    .filter((x) => x.motivos.length)
    .sort((a, b) => String(b.nota.data || '').localeCompare(String(a.nota.data || '')));
}

/* dd/mm/aaaa hh:mm do updated_at — no gestor/admin é a referência de
   "quando foi enviada pela última vez para o servidor" (pedido do
   Cleiton, 26/09/2026): é o próprio servidor quem grava esse carimbo a
   cada envio (upsert, correção de categoria ou anexo). */
function _fmtEnvioServidor(n) {
  if (!n.updated_at) return null;
  try {
    return new Date(n.updated_at).toLocaleString('pt-BR', {
      timeZone: FusoBR.TZ,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (_) {
    return null;
  }
}

/* `dono`: id da pessoa ('' = Faturamento sem colaborador); sem ele, todas as notas */
function abrirPendencias(dono) {
  const todas = _notasComPendencia();
  const filtrada = typeof dono === 'string';
  const lista = filtrada ? todas.filter((x) => (x.nota.user_id || '') === dono) : todas;
  if (!lista.length) {
    toast('Nenhuma pendência 🎉');
    return;
  }
  const deQuem = !filtrada ? '' : dono ? equipePorId[dono]?.nome || _rotuloProprietario(lista[0].nota) : 'Faturamento';
  _avisosPend.clear();
  _avisosCartaoVistos.clear();
  const vejoEquipe = _ehGestorOuAdmin();
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'pend-overlay';
  ov.innerHTML = `
    <div class="modal-card" style="max-width:520px">
      <div class="modal-hd"><h3>⚠️ O que falta corrigir${deQuem ? ' — ' + esc(deQuem) : ''}</h3>
        <button class="btn-icon-sm" onclick="document.getElementById('pend-overlay')?.remove()">✕</button></div>
      <div class="modal-bd">
        ${filtrada && todas.length > lista.length ? `<button class="btn btn-sm btn-outline btn-full" onclick="document.getElementById('pend-overlay')?.remove(); abrirPendencias()">Ver de todos (${todas.length})</button>` : ''}
        ${lista
          .map(
            ({ nota: n, motivos }) => `
          <div class="pend-item">
            <div style="flex:1;min-width:0">
              <div style="font-weight:800">${esc(n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa'))}</div>
              <div style="font-size:13.5px;opacity:.8">${_ehNotaDeOutroUsuario(n) ? '👤 ' + esc(n.user_nome || _rotuloProprietario(n)) + ' · ' : ''}${esc(n.tipo)}${n.subtipo ? ' · ' + esc(n.subtipo) : ''} · ${fmtDataBR(n.data)} · ${Number(n.valor) > 0 ? brl(n.valor) : 'sem valor'}</div>
              ${vejoEquipe && _fmtEnvioServidor(n) ? `<div style="font-size:12.5px;opacity:.65;margin-top:2px">📡 enviada ao servidor em ${_fmtEnvioServidor(n)}</div>` : ''}
              <div class="pend-motivos">${motivos.map((m) => `<span class="pend-tag">${esc(m)}</span>`).join('')}</div>
              ${_podeAvisarCorrecao(n) ? `<div class="pend-avisado" data-aviso-linha="${_at(n.id)}"></div>` : ''}
            </div>
            <div style="display:flex;flex-direction:column;gap:6px">
              ${
                n.foto_path || n.foto_local
                  ? `<button class="btn btn-sm btn-outline" data-nota="${_at(n.id)}" onclick="verFoto(this.dataset.nota)" title="Ver o anexo">📎 Ver</button>`
                  : '<span class="pend-tag" style="text-align:center">sem anexo</span>'
              }
              <span data-acao-pend="${_at(n.id)}"><button class="btn btn-sm btn-primary" data-nota="${_at(n.id)}" onclick="document.getElementById('pend-overlay')?.remove(); editarNota(this.dataset.nota)">Corrigir</button></span>
              ${_podeAvisarCorrecao(n) ? `<span data-aviso-pend="${_at(n.id)}">${_botaoAvisarHTML(n.id, null)}</span>` : ''}
            </div>
          </div>`
          )
          .join('')}
      </div>
    </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => {
    if (e.target === ov) ov.remove();
  });
  _marcarPendenciasFantasma(lista.map((x) => x.nota)).catch(() => {});
  _carregarAvisosPend(
    lista
      .map((x) => x.nota)
      .filter(_podeAvisarCorrecao)
      .map((n) => n.id)
  ).catch(() => {});
}

/* ═══════════════════════════════════════════════════════════
   AVISO PARA CORRIGIR NOTA — lado do gestor/admin (24/10/2026, pedido do Cleiton)
   No quadro "O que falta corrigir", a nota de COLABORADOR ganha "🔔 Avisar": o dono recebe um aviso (celular + sino +
   e-mail) com o que falta e uma mensagem opcional, e corrige pelo próprio app (corrigirPeloAviso, mais acima). Só vale
   para nota de outra pessoa com papel de colaborador, ativa e já liberada; o servidor confere tudo de novo e segura o
   intervalo entre avisos da MESMA nota. Não há fila offline: é aviso, não lançamento.
═══════════════════════════════════════════════════════════ */
const AVISO_CORRECAO_INTERVALO_H = 12; // espelho de petermann.aviso_correcao.intervalo_horas — quem manda é o servidor

function _podeAvisarCorrecao(n) {
  if (!_ehGestorOuAdmin() || !n || n.deleted || !n.user_id || n.user_id === user?.id || !sb?.avisosCorrecao)
    return false;
  const c = equipePorId[n.user_id];
  return !!c && c.role === 'colaborador' && c.ativo !== false && !('confirmado_em' in c && !c.confirmado_em);
}

function _botaoAvisarHTML(notaId, aviso) {
  /* relógio do SERVIDOR (o do celular pode estar errado): é ele que decide as 12 h */
  const agora = sb?.horaServidorMs?.() ?? Date.now();
  const recente = aviso && agora < new Date(aviso.avisado_em).getTime() + AVISO_CORRECAO_INTERVALO_H * 3600_000;
  return recente
    ? `<span class="btn btn-sm pend-ja" title="Avisado por ${_at(aviso.pedido_por_nome || 'gestão')}">✓ Avisado</span>` // a hora e quem avisou ficam na linha de baixo (cabe melhor no celular)
    : `<button class="btn btn-sm btn-outline" data-nota="${_at(notaId)}" onclick="avisarCorrecao(this.dataset.nota)">🔔 Avisar</button>`; // depois das 12 h volta o mesmo botão; a linha de baixo mostra o aviso anterior
}

/* guarda o aviso mais NOVO da nota: uma resposta velha da rede não pode sobrescrever o que acabou de ser enviado */
function _guardarAvisoPend(a) {
  const atual = _avisosPend.get(a.nota_id);
  if (!atual || String(a.avisado_em) >= String(atual.avisado_em)) _avisosPend.set(a.nota_id, a);
}

/* repinta o botão e a linha "Avisado hoje 09:12 por Paulo" de UMA nota do quadro aberto */
function _pintarAvisoPend(notaId) {
  const a = _avisosPend.get(notaId) || null;
  const bt = [...document.querySelectorAll('[data-aviso-pend]')].find((el) => el.dataset.avisoPend === notaId);
  if (bt) bt.innerHTML = _botaoAvisarHTML(notaId, a);
  const linha = [...document.querySelectorAll('[data-aviso-linha]')].find((el) => el.dataset.avisoLinha === notaId);
  if (linha)
    linha.textContent = a
      ? `🔔 Avisado ${_quandoJust(a.avisado_em)} por ${a.pedido_por_nome || 'gestão'}${a.visto_em ? ' · já viu' : ''}`
      : '';
}

async function _carregarAvisosPend(ids) {
  if (!ids.length || !sb?.avisosCorrecao || !navigator.onLine) return;
  /* em lotes de 100 (a URL leva os ids): o quadro lista toda pendência da equipe e pode passar disso */
  for (let i = 0; i < ids.length; i += 100) {
    const lote = ids.slice(i, i + 100);
    const lista = await sb.avisosCorrecao.list(lote);
    if (!document.getElementById('pend-overlay')) return; // fechou o quadro enquanto a rede respondia
    (lista || []).forEach(_guardarAvisoPend);
    lote.forEach(_pintarAvisoPend);
  }
}

async function avisarCorrecao(notaId) {
  const n = _notaPorId(notaId);
  if (!n || !_podeAvisarCorrecao(n)) return;
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para avisar', 'err');
    return;
  }
  const dono = equipePorId[n.user_id]?.nome || n.user_nome || 'o colaborador';
  const titulo = n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa');
  const motivos = _motivosDaNota(n)
    .slice(0, 8)
    .map((m) => String(m).slice(0, 60));
  if (!motivos.length) {
    toast('Essa nota não tem mais pendência', 'err');
    return;
  }
  let mensagem = '';
  for (;;) {
    const r = await pedirCampos({
      titulo: `Avisar ${dono}`,
      dica: `${titulo} · ${fmtDataBR(n.data)}${Number(n.valor) > 0 ? ' · ' + brl(n.valor) : ''}${_NL}Falta: ${motivos.join(', ')}${_NL}${_NL}${dono} recebe um aviso no celular, no sino do app e por e-mail, com o botão para corrigir a nota.`,
      confirmar: 'Enviar aviso',
      campos: [
        {
          id: 'mensagem',
          rotulo: 'Mensagem (opcional)',
          valor: mensagem,
          linhas: 3,
          maxlength: 500,
          placeholder: 'Ex.: falta o CNPJ — confere no cupom?',
        },
      ],
    });
    if (!r) return;
    mensagem = r.mensagem;
    setLoading(true);
    try {
      const a = await sb.avisosCorrecao.avisar({ nota_id: notaId, motivos, mensagem });
      setLoading(false);
      _guardarAvisoPend(a);
      _pintarAvisoPend(notaId);
      toast(
        a?.agrupado
          ? `Aviso enviado a ${dono} — entrou no sino; o celular e o e-mail já tinham sido avisados há pouco 🔔`
          : a?.email_enviado === false
            ? `Aviso enviado a ${dono} — aparece no sino e no celular (o e-mail não saiu) 🔔`
            : `Aviso enviado a ${dono} 🔔`,
        'ok',
        4500
      );
      return;
    } catch (e) {
      setLoading(false);
      if ([403, 404, 422, 503].includes(e.status)) {
        // regra do servidor (já avisado há pouco, nota na lixeira…): explicar
        await mostrarAviso(`Não foi possível avisar${_NL}${e.message || 'O servidor recusou o aviso.'}`);
        _carregarAvisosPend([notaId]).catch(() => {});
        return;
      }
      await mostrarAviso(
        `Não enviou${_NL}${e.message || 'erro de conexão'}${_NL}${_NL}O que você escreveu foi mantido — toque em OK e envie de novo.`
      );
    }
  }
}

/* ─── Pedir correção da FOTO pela edição da nota (07/11/2026, pedido do Cleiton sobre o print do DANFE cortado) ───
   O app não enxerga texto cortado nem dado ilegível em toda foto, então o gestor/admin que abre a nota de um colaborador
   escolhe o motivo e o aviso sai pelo mesmo caminho do "🔔 Avisar" (sino, celular, e-mail). Motivo de foto começa com 📸:
   ele não é pendência que o app detecta, então fica no sino até a nota ser alterada DEPOIS do aviso (ou "OK, vi"). */
const MOTIVOS_FOTO = [
  '📸 Texto cortado na foto',
  '📸 Dados sem visualização (ilegível)',
  '📸 Foto sem a nota inteira',
  '📸 Foto tremida ou desfocada',
  '📸 Foto de outro documento',
];
const _ehMotivoFoto = (m) => String(m || '').startsWith('📸');
/* 07/11/2026 (botão 📣 do cartão): motivos escolhidos à mão que o app não detecta — valem como os de foto, até a nota
   ser alterada depois do pedido. "📝 Outro" exige mensagem (o servidor confere de novo). */
const MOTIVOS_DADOS = ['💲 Valor errado', '📅 Data errada', '🔀 Categoria ou grupo errado'];
const MOTIVO_OUTRO = '📝 Outro (explico na mensagem)';
const _ehMotivoManual = (m) => _ehMotivoFoto(m) || MOTIVOS_DADOS.includes(m) || String(m || '').startsWith('📝');
function _notaAlteradaDepois(n, quando) {
  const t = Date.parse(n?.updated_at || ''),
    q = Date.parse(quando || '');
  return Number.isFinite(t) && Number.isFinite(q) && t > q;
}
/* origem 'form' = botão 📸 dentro da edição (começa nos motivos de foto); 'cartao' = botão 📣 do cartão da nota (07/11/2026) */
async function pedirCorrecaoNota(notaId, origem = 'form') {
  const n = _notaPorId(notaId);
  if (!n || !_podeAvisarCorrecao(n)) {
    toast('Só dá para pedir correção da nota de um colaborador ativo', 'err');
    return;
  }
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para pedir a correção', 'err');
    return;
  }
  const dono = equipePorId[n.user_id]?.nome || n.user_nome || 'o colaborador';
  const titulo = n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa');
  const automaticos = _motivosDaNota(n)
    .slice(0, 6)
    .map((m) => String(m).slice(0, 60));
  /* ordem da lista: o que o app viu → dados → foto → Outro (no formulário a foto vem primeiro, como antes) */
  const manuais = origem === 'cartao' ? [...MOTIVOS_DADOS, ...MOTIVOS_FOTO] : [...MOTIVOS_FOTO, ...MOTIVOS_DADOS];
  const opcoes = [...automaticos, ...manuais, MOTIVO_OUTRO];
  let motivo = origem === 'cartao' ? automaticos[0] || MOTIVOS_DADOS[0] : MOTIVOS_FOTO[0],
    mensagem = '';
  for (;;) {
    const r = await pedirCampos({
      titulo: `Pedir correção a ${dono}`,
      dica: `${titulo} · ${fmtDataBR(n.data)}${Number(n.valor) > 0 ? ' · ' + brl(n.valor) : ''}${automaticos.length ? _NL + 'O app viu: ' + automaticos.join(', ') : ''}${_NL}${_NL}${dono} recebe o aviso no celular, no sino do app e por e-mail, com o botão para abrir e corrigir a nota. O aviso fica até a nota ser corrigida.`,
      confirmar: 'Enviar pedido',
      campos: [
        { id: 'motivo', rotulo: 'O que corrigir', valor: motivo, opcoes: opcoes.map((m) => ({ valor: m, rotulo: m })) },
        {
          id: 'mensagem',
          rotulo: 'Mensagem (obrigatória em “Outro”)',
          valor: mensagem,
          linhas: 3,
          maxlength: 500,
          placeholder: 'Ex.: o cupom é de R$ 205,90, não 250,90 — confere e corrige?',
        },
      ],
    });
    if (!r) return;
    motivo = r.motivo;
    mensagem = r.mensagem;
    if (motivo === MOTIVO_OUTRO && !String(mensagem || '').trim()) {
      await mostrarAviso(`Escreva o motivo${_NL}Escolheu “Outro”: diga na mensagem o que ${dono} precisa corrigir.`);
      continue;
    }
    setLoading(true);
    try {
      const a = await sb.avisosCorrecao.avisar({
        nota_id: notaId,
        motivos: [motivo, ...automaticos.filter((m) => m !== motivo)].slice(0, 8),
        mensagem,
      });
      setLoading(false);
      _guardarAvisoPend(a);
      _pintarBotaoPedirCorrecao(n);
      _pintarPedirCartao(notaId);
      const ic = _ehMotivoFoto(motivo) ? '📸' : '📣';
      toast(
        a?.agrupado
          ? `Pedido enviado a ${dono} — entrou no sino; o celular e o e-mail já tinham sido avisados há pouco ${ic}`
          : a?.email_enviado === false
            ? `Pedido enviado a ${dono} — aparece no sino e no celular (o e-mail não saiu) ${ic}`
            : `Pedido de correção enviado a ${dono} ${ic}`,
        'ok',
        4500
      );
      return;
    } catch (e) {
      setLoading(false);
      if ([403, 404, 422, 503].includes(e.status)) {
        await mostrarAviso(`Não foi possível pedir a correção${_NL}${e.message || 'O servidor recusou o pedido.'}`);
        _carregarAvisosCartao([notaId], true); // já avisada há pouco? o 📣 vira 📣✓
        return;
      }
      await mostrarAviso(
        `Não enviou${_NL}${e.message || 'erro de conexão'}${_NL}${_NL}O que você escolheu foi mantido — toque em OK e envie de novo.`
      );
    }
  }
}
/* botão no aviso "Correção de gestor" do formulário; mostra também se o pedido já foi feito */
function _pintarBotaoPedirCorrecao(n) {
  const alvo = $('nf-pedir-correcao');
  if (!alvo) return;
  if (!n || !_podeAvisarCorrecao(n)) {
    alvo.innerHTML = '';
    return;
  }
  const a = _avisosPend.get(n.id);
  alvo.innerHTML = `<button type="button" class="btn btn-sm btn-outline nf-pedir-btn" data-nota="${_at(n.id)}" onclick="pedirCorrecaoNota(this.dataset.nota)">📸 Pedir correção ao colaborador</button>${
    a
      ? `<div class="nf-pedir-info">Pedido ${_quandoJust(a.avisado_em)} por ${esc(a.pedido_por_nome || 'gestão')}${a.visto_em ? ' · já viu' : ''}: ${esc((a.motivos || []).join(', '))}</div>`
      : ''
  }`;
  if (!a && sb?.avisosCorrecao && navigator.onLine) {
    sb.avisosCorrecao
      .list([n.id])
      .then((l) => {
        (l || []).forEach(_guardarAvisoPend);
        if (_avisosPend.has(n.id) && $('nf-id')?.value === n.id) _pintarBotaoPedirCorrecao(n);
      })
      .catch(() => {});
  }
}
/* ─── Botão 📣 no cartão da nota (07/11/2026, print do Cleiton no "Hoje na equipe") ───
   Mesmo pedido do 📸 da edição, sem precisar abrir a nota. Só gestor/admin, só nota de colaborador ativo e liberado
   (_podeAvisarCorrecao). Por 12 h depois do pedido vira 📣✓ (o servidor é quem segura o intervalo). O estado vem do
   GET /avisos-correcao em UM pedido por lista desenhada (lotes de 100), não um por cartão. */
function _botaoPedirCartaoHTML(notaId) {
  const a = _avisosPend.get(notaId);
  const agora = sb?.horaServidorMs?.() ?? Date.now();
  const recente = a && agora < new Date(a.avisado_em).getTime() + AVISO_CORRECAO_INTERVALO_H * 3600_000;
  const dica = recente
    ? `Correção pedida ${_quandoJust(a.avisado_em)} por ${a.pedido_por_nome || 'gestão'}${a.visto_em ? ' · já viu' : ''} — toque para ver`
    : 'Pedir correção ao colaborador';
  return `<button class="btn-icon-sm${recente ? ' pedir-ok' : ''}" data-nota="${_at(notaId)}" onclick="pedirCorrecaoNota(this.dataset.nota,'cartao')" title="${_at(dica)}" aria-label="${_at(dica)}">📣${recente ? '<small>✓</small>' : ''}</button>`;
}
function _pintarPedirCartao(notaId) {
  document.querySelectorAll('[data-pedir-cartao]').forEach((el) => {
    if (el.dataset.pedirCartao === notaId) el.innerHTML = _botaoPedirCartaoHTML(notaId);
  });
}
const _pedirCartaoFila = new Set();
let _pedirCartaoTimer = 0;
function _agendarAvisosCartao(id) {
  _pedirCartaoFila.add(id);
  clearTimeout(_pedirCartaoTimer);
  _pedirCartaoTimer = setTimeout(() => {
    const ids = [..._pedirCartaoFila];
    _pedirCartaoFila.clear();
    _carregarAvisosCartao(ids);
  }, 300);
}
const _avisosCartaoVistos = new Set(); // já perguntados nesta sessão: redesenhar a lista não refaz o pedido
async function _carregarAvisosCartao(ids, forcar = false) {
  if (!sb?.avisosCorrecao || !navigator.onLine) return;
  const faltam = ids.filter((id) => forcar || !_avisosCartaoVistos.has(id));
  for (let i = 0; i < faltam.length; i += 100) {
    const lote = faltam.slice(i, i + 100);
    lote.forEach((id) => _avisosCartaoVistos.add(id));
    try {
      ((await sb.avisosCorrecao.list(lote)) || []).forEach(_guardarAvisoPend);
    } catch (_) {
      lote.forEach((id) => _avisosCartaoVistos.delete(id));
      continue;
    }
    lote.forEach(_pintarPedirCartao);
  }
}
/* lado do colaborador: o formulário da nota diz o que a gestão pediu */
function _avisoAbertoDaNota(id) {
  return (
    (avisosCorrecaoSino || [])
      .filter((a) => a.nota_id === id && a.colaborador_id === user?.id && !a.visto_em)
      .sort((a, b) => String(b.avisado_em).localeCompare(String(a.avisado_em)))[0] || null
  );
}

/* 25/09/2026 — a nota que o servidor não tem mais.
   O "apagar em definitivo" antigo tirava a linha sem deixar rastro, e a
   cópia deste aparelho ficava para sempre na faixa de pendências. A lápide
   resolve daí para a frente; as que já ficaram para trás só se descobrem
   perguntando. Aqui a gente pergunta e AVISA — quem remove é a pessoa, no
   botão. Nada some sozinho. */
async function _marcarPendenciasFantasma(lista) {
  if (!sb || !navigator.onLine) return;
  const naFila = (await DB.idsNaFila?.()) || new Set();
  const ids = lista.map((n) => n.id).filter((id) => typeof id === 'string' && id.length === 36 && !naFila.has(id));
  if (!ids.length) return;

  const achadas = new Set((await sb.notas.existem(ids)).map((x) => x.id));
  for (const id of ids) {
    if (achadas.has(id)) continue;
    const alvo = document.querySelector('[data-acao-pend="' + id + '"]');
    if (!alvo) continue;
    const btn = document.createElement('button');
    btn.className = 'btn btn-sm btn-outline';
    btn.title = 'Some só deste aparelho';
    btn.textContent = '🧹 Remover daqui';
    btn.addEventListener('click', () => removerNotaFantasma(id));
    alvo.replaceChildren(btn);
    alvo
      .closest('.pend-item')
      ?.querySelector('.pend-motivos')
      ?.insertAdjacentHTML('beforeend', '<span class="pend-tag">já não existe no servidor</span>');
  }
}

async function removerNotaFantasma(id) {
  const n = _notaPorId(id);
  const quem = n
    ? [n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa'), n.data ? fmtDataBR(n.data) : null]
        .filter(Boolean)
        .join(' · ')
    : id;
  const nl = String.fromCharCode(10);
  const aviso = [
    'Esta nota já foi apagada do sistema — o que sobrou é a cópia guardada neste aparelho.',
    '',
    quem,
    '',
    'Remover daqui?',
  ].join(nl);
  if (!(await pedirConfirmacao({ mensagem: aviso, confirmar: 'Remover', perigo: true }))) return;
  await DB.purgeNotaLocal(id);
  await carregarDadosLocais();
  document.getElementById('pend-overlay')?.remove();
  if (viewAtual === 'inicio') renderInicio();
  else if (viewAtual === 'notas') renderNotas();
  toast('Cópia local removida');
}

function _notaIncompletaParaPlanilha(n) {
  if (!n || n.deleted) return false;
  /* recibo não tem número: só o CNPJ é cobrado dele (24/09/2026) */
  if (_ehRecibo(n)) {
    return String(n.cnpj || '').replace(new RegExp(String.fromCharCode(92) + 'D', 'g'), '').length !== 14;
  }
  const digitos = String(n.cnpj || '').replace(new RegExp('\\D', 'g'), '');
  const temCnpj = digitos.length === 14;
  const temNumero = String(n.numero || '').trim() !== '';
  return !temCnpj || !temNumero;
}

/* Etiqueta de QUEM PAGOU (16/10/2026, pedido do Cleiton): no regime CV a nota é do cartão da empresa ou da
   carteira do colaborador (a reembolsar). Quem não é CV não tem essa distinção, então não ganha etiqueta.
   Faturamento (pagamento='empresa') já é outra coisa e fica sem. `opts.cv` força o regime (a ficha da Equipe
   já sabe de quem é); sem ele, olha o dono da nota. */
function _pagamentoBadgeHTML(n, opts = {}) {
  if (n.pagamento === 'empresa') return '';
  if (n.pagamento === 'carteira')
    return `<span class="doc-tag pag-carteira" title="Pago do bolso — a empresa reembolsa">💵 Carteira</span>`;
  const dono = n.user_id && n.user_id !== user?.id ? equipePorId[n.user_id] : user;
  const cv = opts.cv != null ? opts.cv : _ehCV(dono);
  return cv
    ? `<span class="doc-tag pag-cartao" title="Pago no cartão corporativo — a empresa já pagou">💳 Cartão</span>`
    : '';
}

function cardNotaHTML(n, pref = 'thumb-', opts = {}) {
  _notasDesenhadas.set(n.id, n);
  const pendSync = _statusNota(n);
  return `
      <div class="nota-card ${n.foto_path || n.foto_local ? 'com-thumb' : ''}" data-tipo="${_at(n.tipo)}" data-pag="${n.pagamento === 'carteira' ? 'carteira' : n.pagamento === 'empresa' ? 'empresa' : 'cartao'}">
        ${_ehContabilidade() ? '' : `<input type="checkbox" class="nota-chk" value="${_at(n.id)}" onchange="marcarNota(this.value,this.checked)" aria-label="Selecionar esta nota">`}
        ${
          n.foto_path || n.foto_local
            ? `
        <button class="nota-thumb" id="${pref}${_at(n.id)}" data-nota="${_at(n.id)}" onclick="verFoto(this.dataset.nota)"
                title="Ver anexo da nota"><span class="nota-thumb-ph">📎</span></button>`
            : ''
        }
        <div class="nota-head">
          <span class="tipo-badge tipo-${_at(n.tipo)}">${esc(n.tipo)}</span>
          ${docBadgeHTML(n)}
          ${_pagamentoBadgeHTML(n, opts)}
          ${_dupMapa.has(n.id) ? `<span class="doc-tag dup" title="Possível duplicata: ${_MOTIVO_DUP[_dupMapa.get(n.id).motivo]} — ${_at(_resumoNota(_dupMapa.get(n.id).nota))}">🔁 duplicada?</span>` : ''}
          ${n.subtipo ? `<span class="subtipo-tag">${esc(n.subtipo)}</span>` : ''}
          ${
            !opts.semDono && _ehGestorOuAdmin() && (_ehNotaDeOutroUsuario(n) || !n.user_id)
              ? `<span class="subtipo-tag" title="${n.user_id ? 'Nota de outro colaborador' : 'Faturamento sem colaborador específico'}">${n.user_id ? '👤' : '🏢'} ${esc(_rotuloProprietario(n))}</span>`
              : ''
          }
          <span class="nota-data">${fmtData(n.data)}</span>
          ${pendSync}
        </div>
        <div class="nota-body">
          <div class="nota-empresa">${esc(n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : 'Sem empresa'))}</div>
          ${n.cnpj && !n.razao_social ? `<div class="nota-cnpj">${BrasilAPI.formatar(n.cnpj)}</div>` : ''}
          ${_numeroSerieHTML(n)}
          ${n.placa ? `<div class="nota-cnpj">placa ${esc(n.placa)}</div>` : ''}
          ${_ehReciboPedagio(n) && _portalDaNota(n) ? `<div class="nota-cnpj" style="overflow-wrap:anywhere">NFS-e em ${esc(_portalDaNota(n).replace('https://', ''))}</div>` : ''}
          ${_prazoNfsePedagioHTML(n)}
          ${n.observacao ? `<div class="nota-obs">${esc(n.observacao)}</div>` : ''}
        </div>
        <div class="nota-foot">
          <span class="nota-valor">${Number(n.valor) > 0 ? brl(n.valor) : '<span style="color:var(--danger)">⚠️ sem valor</span>'}</span>
          <div class="nota-actions">
            ${!_ehContabilidade() && _podeAvisarCorrecao(n) ? `<span data-pedir-cartao="${_at(n.id)}">${(_agendarAvisosCartao(n.id), _botaoPedirCartaoHTML(n.id))}</span>` : ''}
            ${n.chave_nfce || /^https?:/i.test(n.qr_url || '') ? `<button class="btn-icon-sm" data-nota="${_at(n.id)}" onclick="consultarNota(this.dataset.nota)" title="Consultar a nota no portal">🔗</button>` : ''}
            ${_ehReciboPedagio(n) ? `<button class="btn-icon-sm" data-nota="${_at(n.id)}" onclick="emitirNfsePedagio(this.dataset.nota)" title="Emitir a NFS-e do pedágio no site da concessionária">🧾</button>` : ''}
            ${
              _corrigeNotaDeOutro() && _ehNotaDeOutroUsuario(n)
                ? `<button class="btn-icon-sm" data-nota="${_at(n.id)}" onclick="corrigirGrupoNota(this.dataset.nota)" title="Corrigir a categoria">🔀</button>`
                : ''
            }
            <button class="btn-icon-sm" data-nota="${_at(n.id)}" onclick="abrirHistoricoNota(this.dataset.nota)" title="Histórico" aria-label="Histórico da nota">🕘</button>
            <button class="btn-icon-sm" data-nota="${_at(n.id)}" onclick="editarNota(this.dataset.nota)" title="${_ehContabilidade() ? 'Corrigir esta nota' : 'Editar'}">✏️</button>
            ${_ehContabilidade() ? '' : `<button class="btn-icon-sm danger" data-nota="${_at(n.id)}" onclick="excluirNota(this.dataset.nota)" title="Excluir">🗑</button>`}
          </div>
        </div>
      </div>`;
}

/* ── Miniaturas do anexo na lista de notas ───────────────── */
/* URLs de objeto criadas aqui; revogadas antes de cada novo render */
let _thumbURLs = [];
function _limparMiniaturas() {
  _thumbURLs.forEach((u) => {
    try {
      URL.revokeObjectURL(u);
    } catch (_) {}
  });
  _thumbURLs = [];
}

/* Preenche as miniaturas depois que a lista já está na tela, na mesma ordem
   de fallback do verFoto: blob local (offline) → Drive → Supabase.
   As notas que só existem no Supabase saem numa única chamada assinada. */
async function _carregarMiniaturas(ns, pref = 'thumb-') {
  _limparMiniaturas();
  const comAnexo = (ns || []).filter((n) => n.foto_path || n.foto_local);
  if (!comAnexo.length) return;

  const pendentes = [];
  for (const n of comAnexo) {
    const slot = $(pref + n.id);
    if (!slot) continue;

    const local = await DB.getFotoLocal(n.id).catch(() => null);
    if (local?.blob) {
      const ext = local.ext || _extDoArquivo(local.blob);
      /* só imagem vira object URL; PDF/XML mostram ícone e não precisam de blob */
      const url = _ehImagemExt(ext) ? URL.createObjectURL(local.blob) : 'icone';
      if (url !== 'icone') _thumbURLs.push(url);
      _pintarMiniatura(slot, url, ext);
      continue;
    }
    /* Supabase ANTES do Drive. A URL do Drive leva o token na query
       (?alt=media&access_token=…), formato que a API do Google não aceita
       mais para autorizar: o <img> falha calado, cai no onerror e a nota
       fica sem imagem — mesmo com o arquivo íntegro no Supabase. Como o
       Drive vinha primeiro, o caminho que funciona nunca era tentado. */
    if (n.foto_path) {
      pendentes.push(n);
      continue;
    }

    const driveUrl = GDrive.getFotoUrl?.(n.id);
    if (driveUrl) {
      _pintarMiniatura(slot, driveUrl, GDrive.getFotoExt?.(n.id) || _extDeUrl(n.foto_path || ''));
    }
  }
  if (!pendentes.length) return;

  /* offline ou sem sessão: fica o 📎, que ainda abre o visualizador */
  if (!sb || !navigator.onLine) return;

  const urls = await sb.fotos.urls(pendentes.map((n) => n.foto_path)).catch(() => ({}));
  pendentes.forEach((n) => {
    const url = urls[n.foto_path];
    if (url) _pintarMiniatura($(pref + n.id), url, _extDeUrl(n.foto_path));
  });
}

/* PDF/XML não têm o que renderizar: mostra o ícone do tipo em vez da imagem */
function _pintarMiniatura(slot, url, ext) {
  if (!slot || !url) return;
  if (!_ehImagemExt(ext || 'jpg')) {
    slot.innerHTML = `<span class="nota-thumb-ph">${ext === 'pdf' ? '📄' : '🧾'}</span>`;
    return;
  }
  const img = new Image();
  img.alt = 'Anexo da nota';
  img.onload = () => {
    slot.innerHTML = '';
    slot.appendChild(img);
  };
  img.onerror = () => {}; // mantém o 📎 do placeholder
  img.src = url;
}

function mudarMes(delta) {
  // no modo anual (dashboard ou lista filtrada por ano) as setas andam de ano
  const porAno = (viewAtual === 'home' && filtroPeriodo === 'anual') || (viewAtual === 'notas' && filtroNotasAno);
  if (porAno) {
    filAno += delta;
  } else {
    filMes += delta;
    if (filMes > 12) {
      filMes = 1;
      filAno++;
    }
    if (filMes < 1) {
      filMes = 12;
      filAno--;
    }
  }
  dashBarraSel = null;
  if (viewAtual === 'home') renderHome();
  if (viewAtual === 'notas') renderNotas();
  if (viewAtual === 'saldo') renderSaldo();
  if (viewAtual === 'inicio') renderInicio();
  _garantirAnoEmFoco();
}

function filtrarTipo(btn) {
  document.querySelectorAll('.fil-tipo .chip').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  const f = btn.dataset.fil;
  /* 16/10/2026: Cartão/Carteira (regime CV) olham quem pagou (data-pag); RDA/RDM olham a aba (data-tipo) */
  const porPagamento = f === 'cartao' || f === 'carteira';
  document
    .querySelectorAll('.nota-card')
    .forEach(
      (c) =>
        (c.style.display = f === 'all' || (porPagamento ? c.dataset.pag === f : c.dataset.tipo === f) ? '' : 'none')
    );
  _selNotasAtualizar(); // o que o filtro escondeu sai da seleção — nunca se exclui o que não se vê
}

/* ── VIEW: SALDO ─────────────────────────────────────────── */
function renderSaldo() {
  const rdm = _saldoAcumuladoAte(filMes, filAno, 'RDM');
  const rda = _saldoAcumuladoAte(filMes, filAno, 'RDA');

  const ns = notas.filter((n) => n.mes === filMes && n.ano === filAno && _naoEhFaturamento(n));
  const rs = repasses.filter((r) => !r.deleted && r.mes === filMes && r.ano === filAno);

  // breakdown RDM por subtipo — rotulo conforme a planilha padrao, chave inalterada
  const subs = [
    { key: 'Abastecimento', lbl: 'Abastecimento' },
    { key: 'Hospedagem', lbl: 'Hospedagens' },
    { key: 'Outros', lbl: 'Outros (Borracharia/Oficina/EPIs)' },
  ];
  const subHtml = subs
    .map((s) => {
      /* Outros fecha a conta como a planilha: leva também Pedágio e o que não tem coluna própria */
      const v = ns
        .filter(
          (n) =>
            n.tipo === 'RDM' &&
            (s.key === 'Outros' ? !['Abastecimento', 'Hospedagem'].includes(n.subtipo) : n.subtipo === s.key)
        )
        .reduce((a, n) => a + Number(n.valor || 0), 0);
      return v > 0 ? `<div class="sub-row"><span>${s.lbl}</span><span>${brl(v)}</span></div>` : '';
    })
    .join('');

  /* 28/09/2026, pedido do Cleiton: a lista misturava RDA e RDM em ordem
     cronológica só — os cards de saldo já são separados por aba, a lista
     ficou separada também, pra não precisar catar pelo selinho colorido. */
  const itemHtml = (r) => {
    const pedido = _repasseEhPedido(r);
    const cvR = _ehCV();
    const recarga = r.destino === 'recarga'; // 16/10/2026: a recarga vai para o cartão — antes aparecia como "Recebido · Abate dos repasses"
    const label = pedido ? 'Pedido' : recarga ? '💳 Recarga do cartão' : 'Recebido';
    const desc = esc(
      r.descricao || (pedido ? 'Pedido de repasse' : recarga ? 'Recarga do cartão' : 'Repasse recebido')
    );
    const detail = pedido
      ? r.atendido_em
        ? `Pago pelo gestor em ${fmtDataBR(String(r.atendido_em).slice(0, 10))} ✅`
        : cvR
          ? 'Aguardando o gestor pagar'
          : 'Solicitação pendente para o gestor'
      : recarga
        ? 'Vai para o cartão — não abate os repasses'
        : cvR
          ? 'Abate dos repasses registrados'
          : 'Registrado como repasse recebido';
    return `
      <div class="rep-item">
        <span class="tipo-badge tipo-${_at(r.tipo)}">${esc(r.tipo)}</span>
        <div style="flex:1;min-width:0">
          <div class="rep-desc">${desc}</div>
          <div style="font-size:13px;color:var(--text2);margin-top:2px">${fmtDataBR(r.data)} · ${label} · ${detail}</div>
        </div>
        <span class="rep-val">${brl(r.valor)}</span>
        ${_podeExcluirRepasse(r) ? `<button class="btn-icon-sm danger" data-rep="${_at(r.id)}" onclick="excluirRepasse(this.dataset.rep)">🗑</button>` : ''}
      </div>`;
  };
  const secaoTipo = (tipo, lbl) => {
    const doTipo = rs.filter((r) => r.tipo === tipo);
    return `
    <div style="font-weight:800;font-size:14px;color:var(--text2);margin:14px 0 6px;text-transform:uppercase;letter-spacing:.3px">${lbl} · ${doTipo.length}</div>
    ${doTipo.length ? doTipo.map(itemHtml).join('') : `<p class="muted-p">Nenhum repasse ${tipo} neste mês.</p>`}`;
  };
  /* Recebido do mês aberto em RDM, RDA e recarga do cartão (16/10/2026, pedido do Cleiton) — mesma leitura da ficha da Equipe */
  const recebidosMes = rs.filter(_repasseEhRecebido);
  const somaRecebido = (f) => recebidosMes.filter(f).reduce((a, x) => a + Number(x.valor || 0), 0);
  const recargaMes = somaRecebido((x) => x.destino === 'recarga');
  const resumoRecebido = recebidosMes.length
    ? `<div class="rep-resumo-mes" style="display:flex;flex-wrap:wrap;gap:6px 16px;font-size:14px;margin:0 0 10px;padding:0 6px;color:#cfe8d6">
      <span>Recebido em ${MESES_LONGO_ARQUIVOS[filMes]}:</span>
      <span><b>RDM</b> ${brl(somaRecebido((x) => x.tipo === 'RDM' && _repasseEhCarteira(x)))}</span>
      <span><b>RDA</b> ${brl(somaRecebido((x) => x.tipo === 'RDA' && _repasseEhCarteira(x)))}</span>
      ${recargaMes ? `<span>💳 <b>Recarga do cartão</b> ${brl(recargaMes)}</span>` : ''}
    </div>`
    : '';
  const repHtml = rs.length
    ? resumoRecebido + secaoTipo('RDM', '💼 RDM') + secaoTipo('RDA', '🍽️ RDA')
    : '<p class="muted-p">Nenhum repasse registrado.</p>';

  /* card independente do tipo */
  const cardTipo = (lbl, d) => {
    const quitado = d.pendenciaAnterior < 0 && d.saldoLiquido >= 0;
    /* 04/11/2026: a linha do ano anterior aparece sempre, mesmo zerada; "meses anteriores" é só o que veio deste ano */
    const { anoAnt: antAno, mesesAno: mesesAnt } = _parcelasAnteriores(
      notas,
      repasses,
      lbl,
      filAno,
      d.pendenciaAnterior
    );
    const statusTag = quitado
      ? '<span class="dl dl-bom" style="margin-left:6px">Quitado</span>'
      : d.saldoLiquido < 0
        ? '<span class="dl dl-ruim" style="margin-left:6px">Pendência</span>'
        : '';
    return `
    <div class="saldo-card ${d.saldoLiquido < 0 ? 'neg' : ''}">
      <div class="saldo-label">${lbl} ${statusTag}</div>
      <div class="saldo-val">${brl(d.saldoLiquido)}</div>
      <div class="saldo-detail">
        <span>Saldo do ano anterior <b style="color:${antAno < 0 ? 'var(--danger)' : 'inherit'}">${Gestor.brlInteiro(antAno)}</b>${_comSentido(antAno)}</span>
        ${
          filMes > 1
            ? `<span>Meses anteriores de ${filAno} <b style="color:${mesesAnt < 0 ? 'var(--danger)' : 'inherit'}">${Gestor.brlInteiro(mesesAnt)}</b></span>`
            : ''
        }
        <span>Gasto <b>${brl(d.gastoMes)}</b></span>
        <span>Recebido <b>${brl(d.repasseMes)}</b></span>
      </div>
      ${lbl === 'RDM' && subHtml ? `<div class="sub-breakdown">${subHtml}</div>` : ''}
    </div>`;
  };

  /* 21/09/2026 (reunião): a aba "Saldo" virou "RDM/RDA e Planilhas", com a
     seção "Baixar relatório" em destaque. Na fase 3 (enquadramento CV) os
     botões passam a depender do regime do colaborador. */
  /* Fase 3 (21/09/2026) — regime CV: o cartão corporativo paga; o que circula
     é repasse. Cards: gasto no cartão (mês), do bolso, repasses. Só a
     Planilha CV para baixar. RDM/RDA: os cards de sempre e só o Excel/CSV. */
  const cv = _usaCartao();
  let cardsCV = '';
  if (cv) {
    const nsAno = notas.filter((n) => !n.deleted && n.ano === filAno);
    const soma = (arr) => arr.reduce((a, x) => a + Number(x.valor || 0), 0);
    const semCarteira = (n) => _notaDoCartao(n);
    const cartaoMes = soma(ns.filter(semCarteira));
    const bolsoMes = soma(ns.filter((n) => n.pagamento === 'carteira'));
    const cartaoAno = soma(nsAno.filter(semCarteira));
    const rsAno = repasses.filter((r) => !r.deleted && r.ano === filAno);
    /* 24/09/2026: recarga do cartão não é repasse de carteira — sem separar,
       o quadro de repasses dizia que a pessoa já tinha recebido o que na
       verdade foi para o cartão.
       28/09/2026: repasse de carteira agora pode ser RDM ou RDA (pedido do
       Cleiton — tem colaborador CV que recebe o RDA à parte, em dinheiro,
       enquanto o RDM fica todo no cartão).
       04/11/2026: cada card é o reembolso do seu tipo, como a ficha e a planilha (CV REEMBOLSO menos
       "REEMBOLSO DE:"); antes o de RDM somava a carteira RDM + RDA e descontava só o repasse RDM. */
    const soCarteira = (r) => _repasseEhCarteira(r) && r.tipo !== 'RDA';
    /* 04/11/2026: o saldo agora é do ANO do filtro, partindo dos anos anteriores. No ano corrente dá o mesmo que
       _saldoCartao(); o aviso "Acabando" é sobre hoje, então não acende olhando um ano que já passou nem para quem nunca teve recarga. */
    const sc = _saldosCvDoAno(notas, repasses, filAno);
    const saldoCartao = sc.cartao;
    const acabando = sc.temRecarga && saldoCartao < CARTAO_SALDO_MINIMO && filAno >= FusoBR.partes().ano;
    const cat = (f) => soma(ns.filter((n) => semCarteira(n) && f(n)));
    const repMes = (t) => soma(rs.filter((r) => _repasseEhRecebido(r) && _repasseEhCarteira(r) && r.tipo === t));
    cardsCV = `
  <div class="saldo-grid">
    <div class="saldo-card ${acabando ? 'neg' : ''}">
      <div class="saldo-label">💳 Saldo do cartão · ${filAno} ${acabando ? '<span class="dl dl-ruim" style="margin-left:6px">Acabando</span>' : ''}</div>
      <div class="saldo-val">${_valorInteiroHTML(saldoCartao, 2, 48)}</div>
      <div class="saldo-detail"><span>Saldo do ano anterior <b>${_valorInteiroHTML(sc.cartaoAnterior, 2, 48)}</b>${_comSentido(sc.cartaoAnterior)}</span><span>Recarga em ${MESES[filMes - 1]} <b>${brl(recargaMes)}</b></span><span>Recargas no ano <b>${brl(soma(rsAno.filter((r) => r.destino === 'recarga' && _repasseEhRecebido(r))))}</b></span><span>Gasto no cartão <b>${brl(cartaoAno)}</b></span></div>
      ${acabando ? `<div class="sub-breakdown"><div class="sub-row"><span>Quando a recarga cair, registre pelo Início → 💳 Recarga do cartão</span><span></span></div></div>` : ''}
    </div>
    <div class="saldo-card">
      <div class="saldo-label">💳 Gasto no cartão · ${MESES[filMes - 1]}</div>
      <div class="saldo-val">${brl(cartaoMes)}</div>
      <div class="saldo-detail"><span>No ano <b>${brl(cartaoAno)}</b></span><span>Carteira no mês <b>${brl(bolsoMes)}</b></span></div>
      <div class="sub-breakdown">
        <div class="sub-row"><span>Alimentação (RDA)</span><span>${brl(cat((n) => n.tipo === 'RDA'))}</span></div>
        <div class="sub-row"><span>Abastecimento</span><span>${brl(cat((n) => n.subtipo === 'Abastecimento'))}</span></div>
        <div class="sub-row"><span>Hospedagens</span><span>${brl(cat((n) => n.subtipo === 'Hospedagem'))}</span></div>
        <div class="sub-row"><span>Outros</span><span>${brl(cat((n) => n.tipo === 'RDM' && !['Abastecimento', 'Hospedagem'].includes(n.subtipo)))}</span></div>
      </div>
    </div>
    ${_cardReembCvHTML('💵 Saldo de RDM Recebido', sc.RDM, filAno, repMes('RDM'), `<div class="sub-breakdown"><div class="sub-row"><span>Pedidos registrados no ano</span><span>${brl(soma(rsAno.filter((r) => _repasseEhPedido(r) && soCarteira(r))))}</span></div></div>`)}
    ${_cardReembCvHTML('🍽️ Saldo de RDA Recebido', sc.RDA, filAno, repMes('RDA'))}
  </div>`;
  }
  $('app-content').innerHTML = `
  <div class="ini-ola" style="padding:4px 2px 6px"><h2>${cv ? '💳 C.V. e Planilha' : '📊 RDM/RDA e Planilhas'}</h2><span>${cv ? 'cartão corporativo e repasses' : 'gasto, repasse e saldo por aba'}</span></div>
  <div class="page-hd">
    <div class="mes-nav">
      <button class="btn-mes-nav" onclick="mudarMes(-1)">‹</button>
      <span class="mes-label">${MESES[filMes - 1]} ${filAno}</span>
      <button class="btn-mes-nav" onclick="mudarMes(1)">›</button>
    </div>
  </div>
  <div class="db-card" style="gap:8px;padding:12px 14px">
    <div class="dash-card-title" style="margin:0">⬇️ Baixar relatório</div>
    ${
      cv
        ? `<div class="export-btns">
      <span style="font-size:15px;font-weight:700;color:var(--text2);align-self:center">Planilha de C.V. (modelo da empresa) · ${filAno}:</span>
      <button class="btn btn-sm btn-primary" onclick="baixarRelatorioCv('xlsx')">📗 Excel</button>
      <button class="btn btn-sm btn-outline" onclick="baixarRelatorioCv('pdf')">📕 PDF</button>
      <button class="btn btn-sm btn-outline" onclick="exportCSV()">CSV ${MESES[filMes - 1]}</button>
    </div>`
        : `<div class="export-btns">
      <span style="font-size:15px;font-weight:700;color:var(--text2);align-self:center">Planilha de RDM e RDA (modelo da empresa) · ${filAno}:</span>
      <button class="btn btn-sm btn-primary" onclick="baixarRelatorioRdmRda()">📗 Excel</button>
      <button class="btn btn-sm btn-outline" onclick="baixarRelatorioRdmRda(null, null, 'pdf')">📕 PDF</button>
    </div>
    <div class="export-btns">
      <span style="font-size:15px;font-weight:700;color:var(--text2);align-self:center">Resumo do app:</span>
      <button class="btn btn-sm btn-outline" onclick="exportExcel()">Excel anual</button>
      <button class="btn btn-sm btn-outline" onclick="exportCSV()">CSV ${MESES[filMes - 1]}</button>
    </div>`
    }
  </div>

  ${
    cv
      ? cardsCV
      : `<div class="saldo-grid">
    ${cardTipo('RDM', rdm)}
    ${cardTipo('RDA', rda)}
  </div>`
  }

  ${_cartaoPedidoAbertoHTML()}
  <div class="section-hd">
    <span>Repasses</span>
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
      <button class="btn btn-sm btn-primary" ${_pedidoAbertoCV() ? 'disabled title="Há um pedido pendente"' : ''} onclick="abrirFormRepasse('requested', null, null, ${_usaCartao() ? "'carteira'" : 'null'})">${_pedidoAbertoCV() ? '⏳ Pedido pendente' : 'Solicitar repasse'}</button>
    </div>
  </div>
  <div class="rep-list">${repHtml}</div>`;
}

/* ── VIEW: EQUIPE ────────────────────────────────────────── */
async function renderEquipe() {
  if (!sb || DEMO_MODE) {
    $('app-content').innerHTML = '<div class="empty-state">Equipe disponível com o servidor configurado.</div>';
    return;
  }
  const el = $('app-content');
  await Gestor.renderDashboard(el, sb, user, () => renderEquipe(), { mes: filMes, ano: filAno });
}

/* O detalhe do colaborador (gestor.js) desenha notas que vieram direto do
   servidor; os botões do cartão procuram pelo id em `notas`. */
function garantirNotasNaLista(lista) {
  const ids = new Set([...notas.map((n) => n.id), ...notasEquipe.map((n) => n.id)]);
  (lista || []).forEach((n) => {
    if (ids.has(n.id)) return;
    notasEquipe.push({ ...n, user_nome: equipePorId[n.user_id]?.nome || null });
  });
}

function irParaMesAtualEquipe() {
  const h = FusoBR.partes();
  filMes = h.mes;
  filAno = h.ano;
  renderEquipe();
  _garantirAnoEmFoco();
}

function mudarMesEquipe(delta) {
  filMes += delta;
  if (filMes > 12) {
    filMes = 1;
    filAno++;
  }
  if (filMes < 1) {
    filMes = 12;
    filAno--;
  }
  renderEquipe();
  _garantirAnoEmFoco();
}

function mudarAnoEquipe(delta) {
  filAno += delta;
  renderEquipe();
  _garantirAnoEmFoco();
}

function irParaMesEquipe(mes, ano) {
  filMes = mes;
  filAno = ano;
  renderEquipe();
  _garantirAnoEmFoco();
}

/* Janela por ano (20/09/2026): o aparelho só guarda os anos que já pediu.
   Ao navegar para um ano ainda não baixado, busca no servidor e redesenha. */
let _garantindoAno = null;
async function _garantirAnoEmFoco() {
  if (!sb || !user || DEMO_MODE || !navigator.onLine) return;
  const ano = filAno;
  if (_garantindoAno === ano) return;
  _garantindoAno = ano;
  try {
    const n = await DB.garantirAno(sb, user.id, ano);
    if (n && filAno === ano) {
      await carregarDadosLocais();
      toast(`${n} lançamento${n > 1 ? 's' : ''} de ${ano} baixado${n > 1 ? 's' : ''}`);
      switchView(viewAtual);
    }
  } catch (_) {
  } finally {
    if (_garantindoAno === ano) _garantindoAno = null;
  }
}

function exportExcelEquipe(ids = []) {
  // ids = marcados no seletor da Equipe (21/09/2026)
  Gestor.exportEquipeExcel(sb, user, filMes, filAno, ids);
}

/* Diagnóstico de anexos — percorre a MESMA cascata que a miniatura e o
   verFoto usam (blob local → Drive → Supabase) e reporta o erro exato de
   cada etapa. Existe porque "a foto não aparece" tem pelo menos quatro
   causas com conserto oposto: arquivo nunca subiu, referência perdida,
   permissão de leitura negada, ou falha só na exibição. Sem isso, achar
   qual delas é depende de rodar SQL no Supabase. */
/* Uma URL só serve se o <img> conseguir carregá-la. Erro de autorização
   não vira exceção: vem como onerror mudo. */
const _urlCarrega = (url) =>
  new Promise((res) => {
    const i = new Image();
    const t = setTimeout(() => {
      i.onload = i.onerror = null;
      res(false);
    }, 6000);
    i.onload = () => {
      clearTimeout(t);
      res(true);
    };
    i.onerror = () => {
      clearTimeout(t);
      res(false);
    };
    i.src = url;
  });

async function diagnosticoFotos() {
  if (!sb || DEMO_MODE) {
    await mostrarAviso('Disponível apenas com o servidor configurado.');
    return;
  }
  const ov = $('ocr-overlay');
  ov.style.display = 'flex';
  $('ocr-progress').textContent = 'Verificando anexos…';
  try {
    const minhas = notas.filter((n) => !n.deleted && n.user_id === user.id);
    const comPath = minhas.filter((n) => n.foto_path);
    const semPath = minhas.filter((n) => !n.foto_path);

    // amostra: até 5 das mais recentes que deveriam ter arquivo no servidor
    const amostra = [...comPath]
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, 5);

    const linhas = [];
    for (const n of amostra) {
      const passos = [];
      const local = await DB.getFotoLocal(n.id).catch(() => null);
      passos.push(local?.blob ? 'local:ok' : 'local:não');

      /* Testa se a URL do Drive CARREGA, não só se foi montada. Marcar
         "drive:ok" só por existir foi o que escondeu a causa real: a URL
         existia, era escolhida na frente do Supabase, e não renderizava. */
      const driveUrl = GDrive.getFotoUrl?.(n.id);
      passos.push(!driveUrl ? 'drive:não' : (await _urlCarrega(driveUrl)) ? 'drive:carrega' : 'drive:NÃO CARREGA');
      try {
        const b = await sb.fotos.download(n.foto_path);
        passos.push(b ? `servidor:ok ${Math.round(b.size / 1024)}kB` : 'servidor:vazio');
      } catch (e) {
        passos.push('servidor:ERRO ' + e.message);
      }
      linhas.push(`${fmtData(n.data)} ${n.tipo} ${brl(n.valor)}\n  ${n.foto_path}\n  ${passos.join(' | ')}`);
    }

    // blobs locais ainda não enviados
    let pendentesLocais = 0;
    for (const n of semPath) if ((await DB.getFotoLocal(n.id).catch(() => null))?.blob) pendentesLocais++;

    ov.style.display = 'none';
    await mostrarAviso(
      `DIAGNÓSTICO DE ANEXOS\n\n` +
        `Minhas notas: ${minhas.length}\n` +
        `Com foto_path (deveriam ter arquivo no servidor): ${comPath.length}\n` +
        `Sem foto_path: ${semPath.length}\n` +
        `  destas, com arquivo ainda só no aparelho: ${pendentesLocais}\n\n` +
        (amostra.length
          ? `AMOSTRA (${amostra.length} mais recentes):\n\n` + linhas.join('\n\n')
          : 'Nenhuma nota com foto_path para testar.') +
        `\n\nComo ler:\n` +
        `• servidor:ok → arquivo existe e você consegue baixar\n` +
        `• servidor:ERRO → arquivo não está lá OU a leitura foi negada\n` +
        `• local:não e servidor:ERRO → é este caso que deixa a nota sem imagem`,
      { mono: true }
    );
  } catch (e) {
    ov.style.display = 'none';
    await mostrarAviso('Diagnóstico falhou: ' + e.message);
  }
}

/* Gestor: envia ao Drive as fotos de TODOS os colaboradores (todos os
   meses), organizadas em Colaborador/Mês-Ano/Tipo. Baixa cada foto do
   Supabase Storage e reúsa o upload que já cria as subpastas. Se a foto
   já estiver no Drive, só atualiza (não duplica).
   Mostra um resumo FIXO (popup) com o diagnóstico de cada etapa. */
async function enviarFotosEquipeDrive() {
  if (!sb || DEMO_MODE) {
    await mostrarAviso('Disponível apenas com o servidor configurado.');
    return;
  }
  if (!(await _garantirDrive())) return;
  if (
    !(await pedirConfirmacao(
      'Enviar ao Drive as fotos de TODOS os colaboradores (todos os meses)?\nPode levar um tempo conforme a quantidade.'
    ))
  )
    return;

  const ov = $('ocr-overlay');
  const setProg = (txt) => {
    if (ov) ov.style.display = 'flex';
    const p = $('ocr-progress');
    if (p) p.textContent = txt;
  };
  setProg('Preparando envio…');

  try {
    // 1) mapa user_id -> {nome,email} p/ nomear a pasta do colaborador
    let collabs;
    try {
      collabs = await sb.colaboradores.list();
    } catch (e) {
      throw new Error('colaboradores: ' + e.message, { cause: e });
    }
    const mapa = {};
    (collabs || []).forEach((c) => {
      mapa[c.id] = c;
    });

    // 2) TODAS as notas com foto (todos os meses / todos os colaboradores)
    let notas;
    try {
      notas = await sb.notas.list({ fields: 'id,user_id,tipo,subtipo,valor,mes,ano,data,foto_path,deleted' });
    } catch (e) {
      throw new Error('notas: ' + e.message, { cause: e });
    }
    const totalNotas = (notas || []).length;
    const comFoto = (notas || []).filter((n) => n.foto_path && !n.deleted);

    if (!comFoto.length) {
      if (ov) ov.style.display = 'none';
      await mostrarAviso(
        `Nenhuma foto para enviar.\n\nNotas que este perfil consegue ler: ${totalNotas}\nCom foto no servidor: 0\n\n` +
          `Se você sabe que há fotos: ou elas ainda não foram sincronizadas ao servidor, ` +
          `ou as permissões não deixam este perfil ver as notas dos outros colaboradores.`
      );
      return;
    }

    // 3) atualiza índice do Drive p/ NÃO duplicar o que já está lá
    setProg('Lendo o que já existe no Drive…');
    let idxAviso = '';
    try {
      await GDrive.atualizarIndice();
    } catch (e) {
      idxAviso = `Aviso: não li o Drive antes (${e.message}).\n\n`;
    }

    // 4) baixa do servidor e sobe pro Drive, contando cada etapa
    let ok = 0,
      falhaBaixar = 0,
      falhaSubir = 0,
      erroBaixar = '',
      erroSubir = '',
      i = 0;
    /* Rede de campo cai no meio (Wi-Fi com portal, troca para 4G): numa
       rodada de 31 fotos, 20 downloads falharam em sequência e um upload
       recebeu uma página HTML no lugar do JSON. Cada etapa tenta duas
       vezes, com pausa, antes de contar como falha — e a lista de quem
       ficou de fora vai para o relatório, para rodar de novo depois. */
    const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
    const comRetentativa = async (fn) => {
      try {
        return await fn();
      } catch (e1) {
        await pausa(1500);
        return fn();
      }
    };
    const baixar = async (path) => {
      const b = await sb.fotos.download(path);
      if (!b) throw new Error('sem dados');
      return b;
    };
    const ficaram = [];

    for (const n of comFoto) {
      i++;
      setProg(`Enviando fotos ${i}/${comFoto.length}…`);
      let blob = null;
      try {
        blob = await comRetentativa(() => baixar(n.foto_path));
      } catch (e) {
        falhaBaixar++;
        ficaram.push(n);
        if (!erroBaixar) erroBaixar = `${e.message} (${n.foto_path})`;
        continue;
      }

      try {
        const ext = (String(n.foto_path).split('.').pop() || 'jpg').toLowerCase();
        const c = mapa[n.user_id] || {};
        await comRetentativa(() =>
          GDrive.uploadFotoComDados(
            blob,
            {
              /* subtipo e data PRECISAM vir: sem subtipo toda nota RDM cai na
             pasta OUTROS, mesmo sendo Abastecimento — e o appProperties
             gravado errado ainda contamina a migração, que confia nele. */
              id: n.id,
              tipo: n.tipo,
              subtipo: n.subtipo,
              mes: n.mes,
              ano: n.ano,
              data: n.data,
              user_id: n.user_id,
              user_email: c.email,
              user_nome: c.nome,
            },
            ext
          )
        );
        ok++;
      } catch (e) {
        falhaSubir++;
        ficaram.push(n);
        if (!erroSubir) erroSubir = e.message;
      }
    }

    if (ov) ov.style.display = 'none';
    await mostrarAviso(
      idxAviso +
        `Consolidação concluída.\n\n` +
        `Notas com foto: ${comFoto.length}\n` +
        `✅ Enviadas ao Drive: ${ok}\n` +
        `⬇️ Falha ao BAIXAR do servidor: ${falhaBaixar}\n` +
        `☁️ Falha ao SUBIR no Drive: ${falhaSubir}\n` +
        (erroBaixar ? `\nErro ao baixar: ${erroBaixar}` : '') +
        (erroSubir ? `\nErro ao subir: ${erroSubir}` : '') +
        (ficaram.length
          ? `\n\nFicaram de fora (rode de novo com sinal melhor):\n` +
            ficaram
              .slice(0, 8)
              .map((n) => `• ${fmtData(n.data)} ${n.tipo} ${brl(n.valor)} — ${mapa[n.user_id]?.nome || '?'}`)
              .join('\n') +
            (ficaram.length > 8 ? `\n… e mais ${ficaram.length - 8}` : '')
          : '')
    );
  } catch (e) {
    if (ov) ov.style.display = 'none';
    await mostrarAviso('Envio ao Drive falhou: ' + e.message);
  }
}

/* ── Consolidação AUTOMÁTICA (silenciosa) ────────────────────
   Roda sozinha quando o GESTOR/ADMIN abre o app com Drive conectado.
   Sobe ao Drive só as fotos da equipe que AINDA NÃO estão lá (barato:
   pula download+upload do que já existe). Sem popups; toast só se fez algo. */
let _autoConsolidaFeito = false,
  _autoConsolidaRodando = false;

function _maybeAutoConsolidarFotos() {
  if (_autoConsolidaFeito || _autoConsolidaRodando) return;
  if (!sb || DEMO_MODE || !user) return;
  if (user.role !== 'gestor' && user.role !== 'admin') return;
  if (!navigator.onLine || !GDrive.isConnected()) return;
  _autoConsolidaRodando = true;
  _autoConsolidarFotosDrive()
    .then(() => {
      _autoConsolidaFeito = true;
    })
    .catch(() => {})
    .finally(() => {
      _autoConsolidaRodando = false;
    });
}

async function _autoConsolidarFotosDrive() {
  // 1) atualiza índice p/ saber o que já está no Drive
  await GDrive.atualizarIndice();

  // 2) mapa de colaboradores + todas as notas com foto
  const [collabs, notas] = await Promise.all([
    sb.colaboradores.list(),
    sb.notas.list({ fields: 'id,user_id,tipo,subtipo,mes,ano,data,foto_path,deleted' }),
  ]);
  const mapa = {};
  (collabs || []).forEach((c) => {
    mapa[c.id] = c;
  });

  // 3) só as que têm foto, não deletadas, e que AINDA NÃO estão no Drive
  const pendentes = (notas || []).filter((n) => n.foto_path && !n.deleted && !GDrive.getFotoExt(n.id));
  if (!pendentes.length) return;

  // 4) baixa do servidor e sobe pro Drive (para suave se a conexão cair)
  let ok = 0;
  for (const n of pendentes) {
    if (!navigator.onLine || !GDrive.isConnected()) break;
    try {
      let blob = null;
      try {
        blob = await sb.fotos.download(n.foto_path);
      } catch (_) {
        blob = null;
      }
      if (!blob) continue;
      const ext = (String(n.foto_path).split('.').pop() || 'jpg').toLowerCase();
      const c = mapa[n.user_id] || {};
      await GDrive.uploadFotoComDados(
        blob,
        {
          // subtipo/data obrigatórios — ver o comentário no envio da equipe
          id: n.id,
          tipo: n.tipo,
          subtipo: n.subtipo,
          mes: n.mes,
          ano: n.ano,
          data: n.data,
          user_id: n.user_id,
          user_email: c.email,
          user_nome: c.nome,
        },
        ext
      );
      ok++;
    } catch (_) {
      /* segue p/ a próxima */
    }
  }
  if (ok) toast(`Drive atualizado: ${ok} foto(s) da equipe organizada(s) ☁️`);
}

/* Foto do perfil (19/09/2026): arquivo em <user_id>/perfil.jpg no servidor,
   caminho em colaboradores.foto_path. Reduzida no aparelho antes de subir. */
async function _mostrarAvatar() {
  const el = $('perfil-avatar');
  if (!el || !user?.foto_path || !sb) return;
  try {
    const url = await sb.fotos.url(user.foto_path);
    if (url && $('perfil-avatar')) {
      el.innerHTML = `<img src="${url}" alt="">`;
      el.classList.add('com-foto');
    }
  } catch (_) {}
}
async function enviarFotoPerfil(e) {
  let file = e.target.files?.[0];
  if (!file) return;
  if (!navigator.onLine) {
    toast('Precisa de internet para enviar a foto', 'err');
    return;
  }
  try {
    file = await _normalizarOrientacao(file);
  } catch (_) {} // 23/09/2026: rosto em pé
  /* enquadramento (19/09/2026): a mesma tela de recorte das notas, agora
     para o rosto — quem tirar a foto escolhe o pedaço que vira o avatar */
  let escolhida = file;
  if (window.Recorte) {
    const tit = $('crop-overlay')?.querySelector('.crop-tit');
    if (tit) tit.textContent = 'Enquadre o rosto';
    let rec = null;
    try {
      rec = await Recorte.abrir(file, { semTexto: true });
    } catch (_) {
      rec = null;
    }
    if (tit) tit.textContent = 'Enquadre a nota';
    if (rec === false) {
      e.target.value = '';
      return;
    } // X: desistiu da foto, nada é enviado
    escolhida = rec || file;
  }
  setLoading(true);
  try {
    let blob = escolhida,
      ext = 'jpg';
    try {
      ({ blob, ext } = await _comprimirImagem(escolhida, 'jpg'));
    } catch (_) {}
    user = await sb.auth.fotoPerfil(blob, ext);
    toast('Foto do perfil salva ✅');
    renderPerfil();
  } catch (err) {
    toast('Foto: ' + (err.message || 'não subiu'), 'err');
  } finally {
    setLoading(false);
    e.target.value = '';
  }
}
async function removerFotoPerfil() {
  if (!(await pedirConfirmacao({ mensagem: 'Remover a foto do perfil?', confirmar: 'Remover', perigo: true }))) return;
  setLoading(true);
  try {
    user = await sb.auth.removerFotoPerfil();
    renderPerfil();
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    setLoading(false);
  }
}

/* ── VIEW: PERFIL ────────────────────────────────────────── */
/* Cartão "Notificações neste aparelho" (24/09/2026). O estado é do APARELHO,
   não da conta: cada celular autoriza o seu. */
/* CPF do perfil (24/09/2026). Grava ao sair do campo; vazio limpa. */
async function salvarCpfDoPerfil(campo) {
  const digitos = _soDigitos(campo.value);
  if (digitos && digitos.length !== 11) {
    toast('CPF precisa ter 11 dígitos', 'err');
    return;
  }
  if (digitos === _soDigitos(user?.cpf)) return; // não mudou
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para salvar o CPF', 'err');
    return;
  }
  try {
    const atualizado = await sb.colaboradores.update(user.id, { cpf: digitos || null });
    user.cpf = atualizado?.cpf ?? (digitos || null);
    campo.value = _formatarDoc(user.cpf || '');
    toast(user.cpf ? 'CPF salvo ✅' : 'CPF removido');
  } catch (e) {
    toast('Não deu para salvar: ' + (e.message || 'erro'), 'err');
  }
}

/* O que chega para cada papel (07/11/2026) — gestor/admin também recebem os do colaborador quando a nota/repasse é deles. */
function _textoAvisosDoPapel() {
  return _ehGestorOuAdmin()
    ? 'Pedido de repasse e recarga, justificativa respondida, cadastro novo, foto em branco e cartão acabando'
    : 'Justificativa pedida, correção de nota, repasse e recarga do cartão';
}

async function _pintarCartaoPush() {
  const el = $('perfil-push');
  if (!el) return;
  if (!_pushDisponivel()) {
    el.innerHTML =
      _ehIOS() && !_jaInstalado()
        ? `<div style="background:#FFF7ED;border:1.5px solid #FDBA74;border-radius:10px;padding:10px 12px;color:#7C2D12">
          <b style="color:#9A3412">🔕 Avisos no celular desligados</b>
          <p style="margin-top:4px;line-height:1.5;color:inherit;font-size:14.5px">No iPhone, os avisos só chegam com o app instalado na Tela de Início.</p>
          <button class="btn btn-primary btn-full" style="margin-top:8px" onclick="_modalInstalarIOS()">📲 Como instalar</button></div>`
        : '<p style="font-size:14px;color:var(--text2)">Este navegador não trabalha com notificação.</p>';
    return;
  }
  const inscrito = !!(await _inscricaoAtual());
  const bloqueado = Notification.permission === 'denied';
  if (inscrito) {
    el.innerHTML = `
      <div style="background:#F0FBF4;border:1.5px solid #74C69D;border-radius:10px;padding:10px 12px;color:#1B4332">
        <b style="color:#1B4332">🔔 Notificações ligadas neste aparelho</b>
        <p style="margin-top:4px;line-height:1.5;font-size:14.5px;color:#1B4332">${_textoAvisosDoPapel()} chegam aqui com toque e no painel do celular — e o número aparece no ícone do app.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          <button class="btn btn-sm btn-outline" onclick="sb?.push.testar().then(()=>toast('Aviso de teste enviado')).catch(()=>toast('Não deu','err'))">Enviar um teste</button>
          <button class="btn btn-sm btn-danger-outline" onclick="desligarNotificacoes(this)">Desligar aqui</button>
        </div>
      </div>`;
    return;
  }
  el.innerHTML = `
    <div style="background:#FFF7ED;border:1.5px solid #FDBA74;border-radius:10px;padding:10px 12px;color:#7C2D12">
      <b style="color:#9A3412">🔕 Notificações desligadas neste aparelho</b>
      <p style="margin-top:4px;line-height:1.5;color:inherit;font-size:14.5px">${
        bloqueado
          ? 'Você bloqueou as notificações para este site. Libere nas configurações do navegador e volte aqui.'
          : 'Ligue para receber no celular, com toque: ' +
            _textoAvisosDoPapel().toLowerCase() +
            '. É o que faz o número aparecer no ícone do app.'
      }</p>
      ${bloqueado ? '' : '<button class="btn btn-primary btn-full" style="margin-top:8px" onclick="ativarNotificacoes(this)">🔔 Ligar notificações neste aparelho</button>'}
    </div>`;
}

/* 27/09/2026: quarta tela migrada pra componente (Svelte) — só o TOPO do
   Perfil (foto + nome). A parte de baixo (Drive, armazenamento, backup,
   CPF, atualizar banco) mexe com infraestrutura de verdade e continua
   vanilla JS de propósito — ver svelte-perfil/README.md. O componente
   monta DIRETO em #app-content (não num mount-point aninhado): existe
   uma regra de CSS que exige .perfil-card como FILHO DIRETO de
   #app-content pro centro de 1040px no desktop funcionar. */
function renderPerfil() {
  const el = $('app-content');
  el.innerHTML = '<div class="page-hd"><h2>Perfil</h2></div>';
  window.SveltePerfil?.montar(el, {
    user,
    onEnviarFoto: enviarFotoPerfil,
    onRemoverFoto: removerFotoPerfil,
    onSalvarPerfil: salvarPerfil,
    /* CPF (27/09/2026): estava preso no bloco só-gestor/admin do backup —
       era pra qualquer colaborador cadastrar o próprio, pra exceção de
       nota no seu CPF (ver Como usar o app). Corrigido: qualquer um com
       internet (sb) vê o campo agora, não só quem gerencia a equipe. */
    temSb: !!sb,
    cpfFormatado: _formatarDoc(user?.cpf || ''),
    onSalvarCpf: (e) => salvarCpfDoPerfil(e.target),
  });
  el.insertAdjacentHTML(
    'beforeend',
    `
  <div class="perfil-actions">
    <div class="install-slot"></div>
    <button class="btn btn-outline" onclick="abrirAjuda()">❓ Como usar o app</button>
    ${sb && !DEMO_MODE ? '<div id="perfil-push"></div>' : ''}
    ${
      _ehGestorOuAdmin() && window.GDrive?.isConfigured()
        ? `
    <div style="border-top:1px solid var(--border);padding-top:16px;margin-top:4px">
      <p class="lbl" style="margin-bottom:12px">☁️ Google Drive</p>
      ${
        driveOk && GDrive.isConnected()
          ? `
        <div style="background:#F0FBF4;border:1.5px solid #74C69D;border-radius:10px;padding:12px 14px;margin-bottom:12px">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">
            <span style="width:9px;height:9px;border-radius:50%;background:#40916C;flex-shrink:0;display:inline-block"></span>
            <span style="font-size:15.5px;font-weight:700;color:#1B4332">Conectado</span>
            <span style="margin-left:auto;font-size:13px;color:#5A6E60">Expira em ${GDrive.minutosRestantes()} min</span>
          </div>
          <p style="font-size:14px;color:#5A6E60">Notas e fotos sincronizando automaticamente</p>
        </div>
        <button class="btn btn-outline btn-full" style="margin-bottom:8px" onclick="testarDrive()">🔍 Testar acesso à pasta</button>
        <button class="btn btn-outline btn-full" onclick="migrarPastasDrive()">🗂️ Reorganizar pastas no padrão</button>
      `
          : `
        <div style="background:#F8FAF9;border:1.5px dashed var(--border);border-radius:10px;padding:14px;text-align:center">
          <div style="font-size:29px;margin-bottom:8px">☁️</div>
          <p style="font-size:15.5px;color:var(--text2);line-height:1.6">
            O Drive conecta sozinho quando você abre o app.<br>
            Se não conectou, use o botão abaixo.
          </p>
        </div>
        <button class="btn btn-primary btn-full" style="margin-top:10px" onclick="conectarDriveAgora()">🔗 Conectar Drive agora</button>
        <button class="btn btn-outline btn-full" style="margin-top:8px" onclick="reconectarDrivePeloGoogle()">🔁 Entrar de novo pelo Google (com Drive)</button>
        <details style="margin-top:10px;font-size:13.5px;color:var(--text2)">
          <summary style="cursor:pointer">🩺 Diagnóstico do Drive</summary>
          <pre style="white-space:pre-wrap;font-size:13px;line-height:1.5;margin-top:6px">${esc(_driveDiagTexto())}</pre>
        </details>
      `
      }
    </div>
    `
        : ''
    }
    ${
      _ehGestorOuAdmin() && sb && !DEMO_MODE
        ? `
    <div style="border-top:1px solid var(--border);padding-top:16px;margin-top:4px">
      <details id="saude-card" ontoggle="abrirSaude(this)">
        <summary class="lbl" style="display:list-item;cursor:pointer;padding:4px 0">🩺 Saúde do sistema</summary>
        <div id="saude-conteudo" style="font-size:15px;color:var(--text2);margin-top:8px"></div>
      </details>
    </div>
    <div style="border-top:1px solid var(--border);padding-top:16px;margin-top:4px">
      <p class="lbl" style="margin-bottom:8px">🌐 Domínio do app</p>
      <div id="dominio-card" style="font-size:15px;color:var(--text2)">Conferindo o domínio…</div>
    </div>
    <div style="border-top:1px solid var(--border);padding-top:16px;margin-top:4px">
      <p class="lbl" style="margin-bottom:8px">💾 Armazenamento do servidor</p>
      <div id="armazenamento-card" style="font-size:15px;color:var(--text2)">Medindo o espaço em disco…</div>
    </div>
    <div style="border-top:1px solid var(--border);padding-top:16px;margin-top:4px">
      <p class="lbl" style="margin-bottom:8px">🗄️ Backup</p>
      <p style="font-size:14px;color:var(--text2);line-height:1.6;margin-bottom:10px">
        Banco + todas as fotos num ZIP. O servidor gera um sozinho toda semana (lista abaixo);
        baixe uma cópia de vez em quando e guarde fora da Locaweb.
      </p>
      <button class="btn btn-primary btn-full" id="btn-backup-completo" onclick="baixarBackupCompleto()">⬇️ Baixar backup completo (banco + fotos)</button>
      <div id="backups-auto" style="margin-top:10px;font-size:15px;color:var(--text2)">Carregando backups automáticos…</div>
      <div id="backup-drive" style="margin-top:12px;font-size:15px;color:var(--text2)">Conferindo a cópia no Google Drive…</div>
      <button class="btn btn-outline btn-full" id="btn-backup" style="margin-top:8px" onclick="baixarBackupBanco()">⬇️ Só o banco (.sqlite)</button>
      <button class="btn btn-outline btn-full" id="btn-migrar" style="margin-top:8px" onclick="atualizarBanco()">🛠️ Atualizar estrutura do banco</button>
      <p style="font-size:13px;color:var(--text2);margin-top:6px">
        Use "Atualizar" só quando uma nova versão da API pedir (ele aplica as migrações pendentes no servidor).
      </p>
    </div>
    `
        : ''
    }
    <p id="perfil-protecao" style="display:none;font-size:14px;color:var(--text2);margin-top:14px;text-align:center"></p>
    <p id="perfil-versao" style="text-align:center;font-size:13px;color:var(--text2);margin-top:14px">Versão do app: ${APP_VERSION} · publicação ${APP_BUILD}</p>
  </div>`
  );
  _mostrarProtecaoDados().catch(() => {});
  _pintarBotaoInstalar();
  _mostrarAvatar();
  _pintarCartaoPush().catch(() => {}); // 07/11/2026: para todos os papéis, não só no bloco de backup do gestor
  _listarBackupsAuto();
  _mostrarArmazenamento();
  _mostrarBackupDrive();
  globalThis.DominioApp?.pintar();
}

/* Cópia do backup no Google Drive (21/09/2026). Gestor ou admin autoriza uma vez
   (só "arquivos criados por este app"); depois o cron semanal sobe o zip
   sozinho para a pasta "Backups Petermann App" e mantém lá a mesma rotação.
   Se a Locaweb perder o disco, o backup mais novo está no Drive. */
async function _mostrarBackupDrive() {
  const el0 = $('backup-drive');
  if (!el0 || !_ehGestorOuAdmin() || !sb || !navigator.onLine) {
    if (el0) el0.textContent = '';
    return;
  }
  try {
    const s = await sb.backup.drive();
    const el = $('backup-drive');
    if (!el) return;
    const q = (d) =>
      d
        ? new Date(d).toLocaleString('pt-BR', {
            timeZone: FusoBR.TZ,
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : '—';
    if (!s.conectado) {
      el.innerHTML = `
        <div style="background:#FFF7ED;border:1.5px solid #FDBA74;border-radius:10px;padding:10px 12px;color:#7C2D12">
          <b style="color:#9A3412">☁️ Cópia fora da Locaweb: desligada</b>
          <p style="margin-top:4px;line-height:1.5;color:inherit">Conecte o Google Drive para o backup semanal subir sozinho para a pasta <b>${esc(s.pasta)}</b> do seu Drive. O app só ganha acesso aos arquivos que ele mesmo criar. Na tela do Google, <b>marque a caixa de permissão do Drive</b> antes de continuar.</p>
          ${s.ultimo_erro ? `<p style="margin-top:4px;color:#b91c1c">⚠️ ${esc(s.ultimo_erro)}</p>` : ''}
          <button class="btn btn-primary btn-full" style="margin-top:8px" onclick="conectarDriveBackup()">🔗 Conectar Google Drive ao backup</button>
        </div>`;
      return;
    }
    const dias = s.ultimo_envio ? Math.floor((Date.now() - new Date(s.ultimo_envio).getTime()) / 86_400_000) : null;
    const atraso =
      dias === null
        ? '<span style="color:#b45309;font-weight:700">ainda nenhum envio — toque em "Enviar agora" para testar</span>'
        : dias > 8
          ? `<span style="color:#b45309;font-weight:700">há ${dias} dias — confira o Crontab</span>`
          : `há ${dias} dia${dias === 1 ? '' : 's'}`;
    el.innerHTML = `
      <div style="background:#F0FBF4;border:1.5px solid #74C69D;border-radius:10px;padding:10px 12px;color:#1B4332">
        <b style="color:#1B4332">☁️ Cópia no Google Drive: ligada</b>
        <div style="margin-top:4px;line-height:1.6;color:inherit">
          Conta: <b>${esc(s.email || '')}</b> · pasta <b>${esc(s.pasta)}</b><br>
          Último envio: ${atraso}${s.ultimo_arquivo ? ` <span style="opacity:.75">(${esc(s.ultimo_arquivo)})</span>` : ''}
          ${s.ultimo_erro ? `<br><span style="color:#b91c1c">⚠️ Último erro: ${esc(s.ultimo_erro)}</span>` : ''}
        </div>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
          <button class="btn btn-sm btn-outline" id="btn-drive-enviar" onclick="enviarBackupDriveAgora()">⬆️ Enviar agora</button>
          <button class="btn btn-sm btn-outline" onclick="desconectarDriveBackup()">Desconectar</button>
        </div>
      </div>`;
  } catch (e) {
    const el = $('backup-drive');
    if (el) el.textContent = 'Não consegui conferir o Drive do backup: ' + (e.message || 'erro');
  }
}
async function conectarDriveBackup() {
  if (!navigator.onLine) {
    toast('Sem conexão', 'err');
    return;
  }
  try {
    const { url } = await sb.backup.driveUrl();
    location.href = url; // Google → callback da API → volta ao app com #drive_backup=ok
  } catch (e) {
    toast(e.message || 'Não consegui abrir a autorização do Google', 'err');
  }
}
async function enviarBackupDriveAgora() {
  if (!navigator.onLine) {
    toast('Sem conexão', 'err');
    return;
  }
  const b = $('btn-drive-enviar');
  if (b) {
    b.disabled = true;
    b.textContent = 'Enviando…';
  }
  setLoading(true, 'Enviando o backup mais novo ao Drive… (pode levar 1 min)');
  try {
    const r = await sb.backup.driveEnviar();
    toast(`Enviado ao Drive: ${r.nome} ✅`);
  } catch (e) {
    toast(e.message || 'Falha ao enviar ao Drive', 'err');
  } finally {
    setLoading(false);
    _mostrarBackupDrive();
  }
}
async function desconectarDriveBackup() {
  if (
    !(await pedirConfirmacao({
      mensagem: 'Desligar a cópia do backup no Google Drive?\n\nOs arquivos já enviados continuam lá.',
      confirmar: 'Desligar',
      perigo: true,
    }))
  )
    return;
  try {
    await sb.backup.driveDesconectar();
    toast('Drive desconectado do backup');
  } catch (e) {
    toast(e.message || 'erro', 'err');
  }
  _mostrarBackupDrive();
}

/* Saúde do sistema (06/11/2026): responde "está tudo funcionando?" sem abrir o painel
   da Locaweb. Só pergunta ao servidor quando o cartão é aberto, porque ler log e backups
   a cada visita ao Perfil seria trabalho à toa. O contador descarta a resposta velha
   quando a pessoa fecha, abre ou toca em "Conferir de novo" antes de ela chegar. */
let _saudePedido = 0;
function abrirSaude(d) {
  if (d.open) _carregarSaude();
}
async function _carregarSaude() {
  const el0 = $('saude-conteudo');
  if (!el0 || !_ehGestorOuAdmin() || !sb) return;
  if (!navigator.onLine) {
    el0.textContent = 'Sem conexão — abra de novo quando estiver online.';
    return;
  }
  const pedido = ++_saudePedido;
  el0.textContent = 'Conferindo o servidor…';
  try {
    const s = await sb.admin.saude();
    const el = $('saude-conteudo');
    if (el && pedido === _saudePedido) el.innerHTML = _saudeHtml(s);
  } catch (e) {
    const el = $('saude-conteudo');
    if (el && pedido === _saudePedido)
      el.textContent = 'Não consegui conferir a saúde do sistema: ' + (e.message || 'erro');
  }
}

/* Separada da busca para o mesmo desenho servir ao exemplo de 360 px. O painel não usa o
   fundo #F8FAF9 dos outros quadros: o tema da tela troca esse fundo e força texto claro com
   !important, e "atrasado" sairia da mesma cor de "em dia". Por isso as cores são as claras
   do próprio tema. Cada parte pode vir { disponivel: false } e isso não quebra as outras. */
function _saudeHtml(s) {
  const q = (d) =>
    new Date(d).toLocaleString('pt-BR', {
      timeZone: FusoBR.TZ,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  const MB = (b) => (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
  const OK = '#b9e24a',
    ALERTA = '#FDBA74',
    ERRO = '#ffb4a8',
    NEUTRO = '#eef9f0',
    APAGADO = 'rgba(234,247,238,.8)',
    LINHA = 'rgba(234,247,238,.2)';
  const linha = (titulo, valor, cor, detalhe) => `
    <div style="padding:9px 0;border-bottom:1px solid ${LINHA}">
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
        <span style="min-width:0">${titulo}</span><b style="flex-shrink:0;color:${cor}">${valor}</b>
      </div>
      ${detalhe ? `<div style="font-size:13.5px;line-height:1.5;color:${APAGADO};margin-top:2px;overflow-wrap:anywhere">${detalhe}</div>` : ''}
    </div>`;
  const semLeitura = (titulo) => linha(titulo, 'indisponível', ALERTA, 'Não consegui ler esta parte agora.');

  const backup = (titulo, b) => {
    if (!b.disponivel) return semLeitura(titulo);
    const ok = b.estado === 'ok';
    const vazio = ok ? 'Nenhum zip ainda, e nenhum atraso.' : 'Nenhum arquivo na pasta.';
    const arquivo = b.arquivo ? `${q(b.em)} · ${MB(b.bytes)}<br>${esc(b.arquivo)}` : vazio;
    /* 06/11/2026: zip antigo com "em dia" precisa dizer o porquê, senão parece contradição */
    const fotos = b.sem_foto_nova
      ? '<br>Sem foto nova para guardar.'
      : b.aguardando_rodada
        ? '<br>Foto nova entra na próxima madrugada.'
        : '';
    return linha(titulo, ok ? 'em dia' : 'atrasado', ok ? OK : ALERTA, arquivo + fotos);
  };

  const drive = (d) => {
    if (!d.disponivel) return semLeitura('☁️ Google Drive');
    const envio = (nome, em) => `${nome}: ${em ? q(em) : 'nenhum envio'}`;
    const u = d.ultimo_envio;
    const envios = [envio('Banco', u.banco), envio('Fotos', u.fotos), envio('Completo', u.completo)].join('<br>');
    const erro = d.ultimo_erro ? `<br><span style="color:${ERRO}">⚠️ ${esc(d.ultimo_erro)}</span>` : '';
    return linha('☁️ Google Drive', d.conectado ? 'conectado' : 'desligado', d.conectado ? OK : ALERTA, envios + erro);
  };

  const erros = (e) =>
    !e.disponivel
      ? semLeitura('📜 Erros no log hoje')
      : linha(
          '📜 Erros no log hoje',
          e.quantidade,
          e.quantidade ? ERRO : OK,
          e.quantidade ? 'O texto fica só no log do servidor, fora do app.' : ''
        );

  const migracoes = (m) => {
    if (!m.disponivel) return semLeitura('🛠️ Migrações pendentes');
    const n = m.pendentes.length;
    return linha(
      '🛠️ Migrações pendentes',
      n,
      n ? ALERTA : OK,
      n ? 'Use "Atualizar estrutura do banco" no quadro Backup.' : ''
    );
  };

  const movimento = (m) =>
    !m.disponivel
      ? semLeitura('📥 Notas nas últimas 24 h')
      : linha(
          '📥 Notas nas últimas 24 h',
          m.ultimas_24h,
          NEUTRO,
          `Última: ${m.ultima_em ? q(m.ultima_em) : 'nenhuma ainda'}<br>Conta nota nova ou corrigida que já chegou ao servidor. Nota presa na fila de um aparelho não aparece aqui.`
        );

  const ok = s.resumo.estado === 'ok';
  const topo = ok
    ? `<div style="background:#F0FBF4;border:1.5px solid #74C69D;border-radius:10px;padding:10px 12px;color:#1B4332"><b>✅ Tudo certo</b></div>`
    : `<div style="background:#FFF7ED;border:1.5px solid #FDBA74;border-radius:10px;padding:10px 12px;color:#7C2D12">
        <b style="color:#9A3412">⚠️ Atenção</b>
        <ul style="margin:6px 0 0 18px;line-height:1.5">${s.resumo.olhar.map((t) => `<li style="overflow-wrap:anywhere">${esc(t)}</li>`).join('')}</ul>
      </div>`;

  return `${topo}
    <div style="background:rgba(255,255,255,.06);border:1.5px solid ${LINHA};border-radius:10px;padding:2px 12px 10px;margin-top:8px;color:${NEUTRO}">
      ${backup('🧮 Backup do banco', s.backups.banco)}
      ${backup('📷 Backup das fotos', s.backups.fotos)}
      ${backup('🗄️ Backup completo', s.backups.completo)}
      ${drive(s.drive)}
      ${erros(s.erros_hoje)}
      ${migracoes(s.migracoes)}
      ${movimento(s.movimento)}
      <p style="font-size:13.5px;line-height:1.5;color:${APAGADO};padding-top:9px">⏰ O servidor não consegue ler o Agendador de tarefas: se ele parar, quem mostra é o atraso dos backups.</p>
      <p style="font-size:13px;color:${APAGADO};margin-top:6px">Conferido em ${q(s.gerado_em)}.</p>
    </div>
    <button class="btn btn-sm btn-outline" style="margin-top:8px" onclick="_carregarSaude()">🔄 Conferir de novo</button>`;
}

/* Armazenamento do servidor (21/09/2026): quanto o app ocupa na Locaweb
   (banco, fotos, backups, logs), % do plano, tendência e último backup.
   O mesmo número que o cron `armazenamento:verificar` usa para avisar
   por e-mail — aqui é a versão "olhar quando quiser". Gestor e admin (22/09/2026). */
async function _mostrarArmazenamento() {
  const el0 = $('armazenamento-card');
  if (!el0 || !_ehGestorOuAdmin() || !sb || !navigator.onLine) {
    if (el0) el0.textContent = 'Sem conexão — abra de novo quando estiver online.';
    return;
  }
  try {
    const m = await sb.admin.armazenamento();
    const el = $('armazenamento-card');
    if (!el) return;
    const MB = (b) => (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
    const cor = { ok: '#2D6A4F', aviso: '#b45309', critico: '#b91c1c' }[m.nivel] || 'var(--text2)';
    const rotulo = { ok: '✅ Tudo bem', aviso: '⚠️ Atenção', critico: '🔴 Crítico' }[m.nivel] || '';
    const p = m.partes;
    const partes = [
      ['📷 Fotos', p.fotos.bytes, `${p.fotos.n} arquivo${p.fotos.n === 1 ? '' : 's'}`],
      ['🗄️ Backups', p.backups.bytes, `${p.backups.n} cópia${p.backups.n === 1 ? '' : 's'}`],
      ['🧮 Banco de dados', p.banco.bytes, `${p.banco.n} lançamentos`],
      ['🖼️ Miniaturas', p.miniaturas.bytes, 'regeradas sozinhas'],
      ['📜 Logs', p.logs.bytes, ''],
    ];
    const total = Math.max(1, m.total);
    const barras = partes
      .map(
        ([nome, bytes, extra]) => `
      <div style="display:flex;justify-content:space-between;gap:8px;margin-top:6px">
        <span>${nome}${extra ? ` <span style="opacity:.7">· ${esc(extra)}</span>` : ''}</span><b>${MB(bytes)}</b>
      </div>
      <div style="height:6px;border-radius:4px;background:var(--border);overflow:hidden">
        <div style="height:100%;width:${Math.max(1, Math.round((bytes / total) * 100))}%;background:var(--primary,#2D6A4F)"></div>
      </div>`
      )
      .join('');

    let plano;
    if (m.pct !== null && m.limite_mb) {
      const corBarra =
        m.nivel === 'critico'
          ? '#b91c1c'
          : m.nivel === 'aviso' && m.pct >= (m.limites?.aviso_pct ?? 80)
            ? '#b45309'
            : '#2D6A4F';
      plano = `
        <div style="display:flex;justify-content:space-between;margin-top:8px"><span>Uso do teto de alerta</span><b>${m.pct.toLocaleString('pt-BR')} % de ${(m.limite_mb / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB</b></div>
        <div style="height:10px;border-radius:5px;background:var(--border);overflow:hidden;margin-top:4px">
          <div style="height:100%;width:${Math.min(100, m.pct)}%;background:${corBarra}"></div>
        </div>`;
    } else {
      plano = `<p style="margin-top:8px;opacity:.8">Teto de alerta não definido — grave <code>ARMAZENAMENTO_LIMITE_MB</code> no servidor para ver a porcentagem e receber aviso por e-mail.</p>`;
    }

    const t = m.tendencia || {};
    let tend = '';
    if (t.por_mes !== null && t.por_mes !== undefined && t.amostras >= 2) {
      tend =
        `📈 Crescimento: <b>${t.por_mes >= 0 ? '+' : '−'}${MB(Math.abs(t.por_mes))}/mês</b>` +
        (t.dias_ate_limite !== null && t.dias_ate_limite !== undefined
          ? ` · no ritmo atual o espaço acaba em <b>~${t.dias_ate_limite} dias</b>`
          : '') +
        ` <span style="opacity:.7">(${t.amostras} medições)</span>`;
    } else {
      tend = '📈 Tendência: aparece depois de alguns dias de medição.';
    }

    const ub = m.ultimo_backup;
    const backup = ub
      ? `🗄️ Último backup automático: <b>há ${ub.dias} dia${ub.dias === 1 ? '' : 's'}</b> (${MB(ub.bytes)})${ub.dias > 8 ? ' <span style="color:#b45309;font-weight:700">— atrasado, confira o Crontab</span>' : ''}`
      : '<span style="color:#b45309;font-weight:700">🗄️ Nenhum backup automático ainda.</span>';

    const vol = m.volume
      ? `<p style="margin-top:8px;opacity:.7;font-size:13.5px">Disco da Locaweb (compartilhado com outros clientes): ${m.volume.pct_usado.toLocaleString('pt-BR')} % usado, ${(m.volume.livre / 1073741824).toFixed(0)} GB livres.</p>`
      : '';

    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center">
        <span>Total usado pelo app</span>
        <b style="font-size:18px;color:${cor}">${MB(m.total)}</b>
      </div>
      <div style="color:${cor};font-weight:700;margin-top:2px">${rotulo}</div>
      ${plano}
      ${barras}
      <p style="margin-top:10px">${tend}</p>
      <p style="margin-top:4px">${backup}</p>
      ${vol}
      <p style="margin-top:6px;opacity:.7;font-size:13.5px">Medido agora (${new Date(m.em).toLocaleString('pt-BR', { timeZone: FusoBR.TZ })}). O servidor mede sozinho todo dia às 04:10 e avisa por e-mail se passar de ${m.limites?.aviso_pct ?? 80} % ou o backup atrasar.</p>`;
  } catch (e) {
    const el = $('armazenamento-card');
    if (el) el.textContent = 'Não consegui medir o armazenamento: ' + (e.message || 'erro');
  }
}

/* Backups automáticos (artisan backup:gerar no agendador da Locaweb):
   lista com link para baixar cada um. Gestor e admin (22/09/2026). */
async function _listarBackupsAuto() {
  const el0 = $('backups-auto');
  if (!el0 || !_ehGestorOuAdmin() || !sb || !navigator.onLine) {
    if (el0) el0.textContent = '';
    return;
  }
  try {
    const { backups = [] } = await sb.backup.lista();
    const el = $('backups-auto'); // o Perfil pode ter sido redesenhado enquanto esperava
    if (!el) return;
    if (!backups.length) {
      el.innerHTML =
        '⚠️ Nenhum backup automático ainda. Cadastre no painel da Locaweb (Agendador de tarefas) o comando <code>backup:gerar</code> — está no guia.';
      return;
    }
    /* crontab parado é silencioso: se o mais novo tem mais de 8 dias, avisa */
    const dias = Math.floor((Date.now() - new Date(backups[0].em).getTime()) / 86_400_000);
    const alerta =
      dias > 8
        ? `<div style="color:#b45309;font-weight:700;margin-bottom:4px">⚠️ Último backup automático há ${dias} dias — confira o Crontab no painel da Locaweb.</div>`
        : '';
    el.innerHTML =
      alerta +
      '<b>Automáticos no servidor:</b><br>' +
      backups
        .slice(0, 8)
        .map(
          (b) =>
            `<a class="link" data-arquivo="${_at(b.nome)}" onclick="baixarBackupAuto(this.dataset.arquivo)">${esc(b.nome)}</a> · ${(b.bytes / 1048576).toFixed(1)} MB`
        )
        .join('<br>');
  } catch (e) {
    const el = $('backups-auto');
    if (el) el.textContent = 'Não consegui listar os backups: ' + (e.message || 'erro');
  }
}
async function _baixarBlob(promessa, nomeArquivo, msg) {
  if (!navigator.onLine) {
    toast('Sem conexão', 'err');
    return;
  }
  setLoading(true, msg || 'Gerando…');
  try {
    const blob = await promessa;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nomeArquivo;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast(`Baixado (${(blob.size / 1048576).toFixed(1)} MB) ✅`);
  } catch (e) {
    toast('Não foi possível baixar: ' + (e.message || 'erro'), 'err');
  } finally {
    setLoading(false);
  }
}
function baixarBackupCompleto() {
  return _baixarBlob(
    sb.backup.completo(),
    `petermann-completo-${hoje()}.zip`,
    'Montando o backup (banco + fotos)… pode levar 1 min'
  );
}
function baixarBackupAuto(nome) {
  return _baixarBlob(sb.backup.arquivo(nome), nome, 'Baixando ' + nome + '…');
}

/* Planilha de C.V. no modelo oficial (PLANILHA DE CV), preenchida pelo
   servidor com as notas/repasses do ano — sem depender do Drive. Gestor e
   admin passam o user_id do colaborador; o colaborador baixa a própria. */
async function baixarRelatorioCv(formato = 'xlsx', userId = null, nome = null) {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para gerar a planilha', 'err');
    return;
  }
  setLoading(true, formato === 'pdf' ? 'Gerando o PDF… (até 1 min)' : 'Gerando a planilha…');
  try {
    const blob = await sb.relatorio.cv(filAno, userId, formato);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Planilha_CV_${(nome || user?.nome || 'colaborador').replace(/\s+/g, '_')}_${filAno}.${formato}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast(`${formato === 'pdf' ? 'PDF' : 'Planilha'} gerado ✅`);
  } catch (e) {
    toast('Não foi possível gerar: ' + (e.message || 'erro'), 'err');
  } finally {
    setLoading(false);
  }
}

/* Planilha de RDM e RDA no modelo oficial (21/09/2026), para quem está no
   regime RDM/RDA. xlsx = o modelo preenchido pelo servidor (limpa o exemplo
   antes); pdf = montado dos dados no padrão do modelo. */
function baixarRelatorioRdmRda(userId = null, nome = null, formato = 'xlsx') {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para gerar a planilha', 'err');
    return;
  }
  const arq = `Planilha_RDM_RDA_${(nome || user?.nome || 'colaborador').replace(/\s+/g, '_')}_${filAno}.${formato}`;
  return _baixarBlob(
    sb.relatorio.rdmrda(filAno, userId, formato),
    arq,
    formato === 'pdf' ? 'Gerando o PDF de RDM e RDA…' : 'Gerando a Planilha de RDM e RDA (modelo da empresa)… uns 20 s'
  );
}

/* Relatório da equipe do mês em PDF (20/09/2026): resumo, quadro por
   colaborador e as notas/repasses de cada um. Gestor/admin. */
function baixarRelatorioEquipe(ids = []) {
  // ids = marcados no seletor da Equipe (21/09/2026)
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para gerar o relatório', 'err');
    return;
  }
  return _baixarBlob(
    sb.relatorio.equipe(filAno, filMes, ids),
    `Relatorio_Equipe_${filAno}-${String(filMes).padStart(2, '0')}.pdf`,
    'Gerando o PDF da equipe…'
  );
}

/* Relatório de Faturamento em PDF (26/09/2026): notas pagas direto pela
   empresa no mês, fora das planilhas-modelo de propósito — lista simples
   pra contabilidade, com quem lançou. Gestor/admin/contabilidade. */
function baixarRelatorioFaturamento() {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para gerar o relatório', 'err');
    return;
  }
  return _baixarBlob(
    sb.relatorio.faturamento(filAno, filMes),
    `Relatorio_Faturamento_${filAno}-${String(filMes).padStart(2, '0')}.pdf`,
    'Gerando o PDF de Faturamento…'
  );
}

/* Planilha própria de Faturamento (22/10/2026): o ano inteiro, RESUMO + uma aba por mês. */
function baixarPlanilhaFaturamento() {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para gerar a planilha', 'err');
    return;
  }
  return _baixarBlob(
    sb.relatorio.faturamento(filAno, null, 'xlsx'),
    `Planilha_Faturamento_${filAno}.xlsx`,
    `Gerando a Planilha de Faturamento de ${filAno}…`
  );
}

/* Planilha de C.V. de vários colaboradores (21/09/2026), escolhidos no modal
   da Equipe (Gestor.abrirCvEquipe). modo 'unico' = um Excel com as abas de
   cada um; 'zip' = um arquivo completo por pessoa. */
async function baixarCvEquipe(ids = [], modo = 'unico') {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para gerar as planilhas', 'err');
    return;
  }
  const n = ids.length || 'todos os';
  const nome = modo === 'zip' ? `Planilhas_Equipe_${filAno}.zip` : `Planilhas_Equipe_${filAno}.xlsx`;
  const direto = () =>
    _baixarBlob(
      sb.relatorio.cvEquipe(filAno, ids, modo),
      nome,
      `Gerando as planilhas de ${n} colaborador(es) · ${filAno}… CV uns 5 s, RDM/RDA uns 20 s por pessoa`
    );
  /* 06/11/2026: com muita gente, a geração passa do tempo de uma requisição. Até duas pessoas segue direto, sem espera de fila. */
  if (ids.length > 0 && ids.length <= 2) return direto();
  try {
    const p = await sb.relatorio.pedirCvEquipe(filAno, ids, modo);
    _guardarPedidoEquipe({ id: p.id, em: Date.now(), uid: user?.id });
    toast(
      `Preparando as planilhas de ${p.pessoas} pessoa(s). Pode continuar usando o app: avisamos quando ficar pronto.`
    );
    _acompanharPedidoEquipe();
  } catch (e) {
    /* API ainda sem a fila */
    if (e?.status === 503 || e?.status === 405) return direto();
    toast('Não foi possível pedir as planilhas: ' + (e?.message || 'erro'), 'err');
  }
}

/* O pedido sobrevive a fechar o app: fica guardado e o acompanhamento volta no próximo sync. */
const _CHAVE_PEDIDO_EQUIPE = 'pedido_planilhas_equipe';
let _pedidoEquipeTimer = null;
let _pedidoEquipeAvisado = false;
function _lerPedidoEquipe() {
  try {
    return JSON.parse(localStorage.getItem(_CHAVE_PEDIDO_EQUIPE) || 'null');
  } catch (_) {
    return null;
  }
}
function _guardarPedidoEquipe(p) {
  _pedidoEquipeAvisado = false;
  try {
    p ? localStorage.setItem(_CHAVE_PEDIDO_EQUIPE, JSON.stringify(p)) : localStorage.removeItem(_CHAVE_PEDIDO_EQUIPE);
  } catch (_) {}
}
async function _acompanharPedidoEquipe() {
  clearTimeout(_pedidoEquipeTimer);
  _pedidoEquipeTimer = null;
  const guardado = _lerPedidoEquipe();
  if (!guardado || !sb || !user || guardado.uid !== user.id) return;
  const denovo = (ms) => {
    _pedidoEquipeTimer = setTimeout(_acompanharPedidoEquipe, ms);
  };
  if (!navigator.onLine) return denovo(30_000);
  let p;
  try {
    p = await sb.relatorio.pedido(guardado.id);
  } catch (e) {
    if (e?.status === 404 || e?.status === 403) {
      _guardarPedidoEquipe(null);
      return;
    }
    return denovo(30_000);
  }
  if (p.estado === 'pronto') {
    _guardarPedidoEquipe(null);
    const baixar = await pedirConfirmacao({ mensagem: 'As planilhas da equipe estão prontas.', confirmar: 'Baixar' });
    if (baixar) _baixarBlob(sb.relatorio.pedidoArquivo(p.id), p.nome, 'Baixando as planilhas…');
    return;
  }
  if (p.estado === 'erro') {
    _guardarPedidoEquipe(null);
    mostrarAviso(p.erro || 'Não foi possível gerar as planilhas. Tente de novo.');
    return;
  }
  /* nada começou em 3 minutos: o agendamento do servidor pode estar parado, e é melhor dizer do que deixar esperando */
  if (p.estado === 'fila' && !_pedidoEquipeAvisado && Date.now() - guardado.em > 180_000) {
    _pedidoEquipeAvisado = true;
    toast('As planilhas ainda não começaram. Se demorar, confira a Saúde do sistema no Perfil.', 'err');
  }
  denovo(10_000);
}

/* Cópia íntegra do SQLite de produção (GET /backup/banco, só admin). O
   arquivo desce pelo navegador como petermann-AAAA-MM-DD.sqlite. */
async function baixarBackupBanco() {
  if (!navigator.onLine) {
    toast('Sem conexão', 'err');
    return;
  }
  const btn = $('btn-backup');
  if (btn) btn.disabled = true;
  setLoading(true, 'Gerando backup…');
  try {
    const blob = await sb.backup.banco();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `petermann-${hoje()}.sqlite`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast(`Backup baixado (${Math.round(blob.size / 1024)} kB)`);
  } catch (e) {
    toast('Não foi possível gerar o backup: ' + e.message, 'err');
  } finally {
    if (btn) btn.disabled = false;
    setLoading(false);
  }
}

async function salvarPerfil() {
  const nome = $('p-nome').value.trim();
  if (!nome) {
    toast('Informe seu nome', 'err');
    return;
  }
  user.nome = nome;
  if (sb && !DEMO_MODE) {
    try {
      await sb.auth.updateMe(nome);
    } catch (e) {
      toast('Não salvou no servidor: ' + e.message, 'err');
      return;
    }
  }
  toast('Perfil salvo!');
  renderPerfil();
}

/* Roda as migrações pendentes NO SERVIDOR (POST /admin/migrar, só admin).
   É o "php artisan migrate" de quem não tem terminal na hospedagem. */
async function atualizarBanco() {
  if (!navigator.onLine) {
    toast('Sem conexão', 'err');
    return;
  }
  const btn = $('btn-migrar');
  if (btn) btn.disabled = true;
  setLoading(true, 'Conferindo o banco…');
  try {
    const st = await sb.admin.status();
    const pend = st?.migracoes_pendentes || [];
    if (!pend.length) {
      toast('Banco já está atualizado');
      return;
    }
    setLoading(false); // a janela de confirmação não pode ficar atrás da tela de carregando
    if (
      !(await pedirConfirmacao({
        mensagem: `${pend.length} atualização(ões) pendente(s):\n\n${pend.join('\n')}\n\nAplicar agora? O servidor faz um backup do banco antes de aplicar.`,
        confirmar: 'Aplicar',
      }))
    )
      return;
    setLoading(true, 'Fazendo backup e atualizando…');
    const r = await sb.admin.migrar();
    if (!r?.ok) throw new Error(r?.saida || 'falha');
    toast(r.backup ? `Banco atualizado (backup: ${r.backup})` : 'Banco atualizado');
    console.info('[migrar]', r.saida);
  } catch (e) {
    toast('Não foi possível atualizar: ' + e.message, 'err');
  } finally {
    if (btn) btn.disabled = false;
    setLoading(false);
  }
}

/* ── CAPTURA: sheet seleção ──────────────────────────────── */
/* Sem o botão + (16/09/2026): "lançar" de qualquer tela leva ao Início,
   onde estão as três ações. A folha antiga fica só como reserva. */
function abrirCaptura() {
  _limparPreEscolhas();
  switchView('inicio');
}
function fecharCaptura() {
  $('capture-sheet').classList.remove('open');
}

/* ── QR Code ─────────────────────────────────────────────── */
/* Dica (05/11/2026): de perto a câmera perde o foco, mais nos modelos Pro. Afastar e deixar o zoom aproximar lê melhor. */
const _DICA_QR = 'Mantenha uns 20 cm, o zoom aproxima';
const _ROTULO_RETRY_QR = '🔄 Já liberei — tentar de novo';
const _QR_SEM_IMAGEM_CICLOS = 10; // ciclos de 400 ms do medidor: 4 s sem imagem da câmera
let _qrSeq = 0; // cada abrir/fechar do leitor: câmera que chega atrasada de uma abertura antiga é solta
let _qrCameraPreta = false; // a câmera abriu e não mandou imagem: "Ler por foto" no iPhone vai à câmera do sistema
async function iniciarQR() {
  if (qrStream) fecharQR(); // "Tentar de novo" com a câmera aberta e preta: solta a anterior antes de pedir outra
  const seq = ++_qrSeq;
  _qrCameraPreta = false;
  fecharCaptura();
  setLoading(true);
  try {
    await _ensureJsQR();
  } catch (e) {
    setLoading(false);
    toast(e.message, 'err');
    return;
  }
  setLoading(false);
  const ov = $('qr-overlay');
  ov.style.display = 'flex';
  const _h = $('qr-hint');
  if (_h) _h.textContent = _DICA_QR + '  ·  ' + APP_VERSION;
  const _s = $('qr-status-txt');
  if (_s) _s.textContent = '';
  _qrSeen = 0;
  const video = $('qr-video');
  const canvas = $('qr-canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // ── Banner de diagnóstico GRANDE no topo (impossível não ver) ──
  let diag = document.getElementById('qr-diag');
  if (!diag) {
    diag = document.createElement('div');
    diag.id = 'qr-diag';
    diag.style.cssText =
      'position:absolute;top:0;left:0;right:0;z-index:5;' +
      'background:rgba(0,0,0,.78);color:#7CFC00;font-size:15.5px;font-weight:700;' +
      'padding:10px 64px 10px 12px;text-align:center;font-family:monospace;line-height:1.45;' +
      'padding-top:calc(10px + env(safe-area-inset-top,0px));';
    $('qr-overlay').appendChild(diag);
  }
  /* O banner cobria o X que fecha o leitor (30/09/2026, pedido do Cleiton):
     agora só aparece quando há ERRO. O medidor ao vivo segue rodando, mas
     escondido — use setDiag(t, true) para mostrar. */
  const setDiag = (t, visivel = true) => {
    diag.textContent = `[${APP_VERSION}·${APP_BUILD}] ` + t;
    diag.style.display = visivel ? 'block' : 'none';
  };
  setDiag('Abrindo câmera…', false);
  /* Atalhos de "Foto OCR" e "Tentar de novo" somem enquanto a câmera
     funciona e só aparecem se ela falhar — antes só dava pra chegar no
     OCR fechando o leitor com o X primeiro (pedido do Cleiton,
     28/09/2026, depois de ver o erro NotAllowedError no iPhone dele). */
  const btnOcr = $('qr-btn-ocr');
  const btnRetry = $('qr-btn-retry');
  if (btnOcr) btnOcr.style.display = ''; // "Tirar foto" sempre visível (30/09/2026)
  if (btnRetry) {
    btnRetry.textContent = _ROTULO_RETRY_QR;
    btnRetry.style.display = 'none';
  }

  // checa suporte do navegador
  if (!navigator.mediaDevices?.getUserMedia) {
    setDiag('SEM SUPORTE a câmera neste navegador. Use "Chave" ou "Foto OCR".');
    if (btnOcr) btnOcr.style.display = '';
    return;
  }

  const onStream = (stream) => {
    /* fechou enquanto a câmera abria: sem isto ela ficava ligada e o laço lia QR com o leitor escondido */
    if (seq !== _qrSeq) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    qrStream = stream;
    /* Linha do leitor (05/11/2026): resolução, zoom e foco mínimo reais. Um print de cada iPhone mostra o que a câmera
       entrega de verdade, e o que o aparelho não informa não aparece. Onde o leitor é o nativo, a linha fica vazia. */
    let semNativo = false;
    const _mostrarMotor = () => {
      const st = $('qr-motor');
      if (!st) return;
      if (!semNativo) {
        st.textContent = '';
        return;
      }
      const tr = stream.getVideoTracks()[0];
      const s = tr?.getSettings ? tr.getSettings() : {};
      const foco = _capsDaCamera(tr).focusDistance?.min;
      const partes = ['Leitor: ' + (_zxing ? 'ZXing' : 'jsQR')];
      if (video.videoWidth) partes.push(`${video.videoWidth}x${video.videoHeight}`);
      if (typeof s.zoom === 'number') partes.push('zoom ' + s.zoom.toFixed(1));
      if (typeof foco === 'number' && foco > 0) partes.push('foco ' + foco.toFixed(2) + ' m');
      const texto = partes.join(' · ');
      if (st.textContent !== texto) st.textContent = texto;
    };
    // atributos ANTES do srcObject (exigência do iOS p/ não ficar preto)
    video.setAttribute('playsinline', '');
    video.setAttribute('autoplay', '');
    video.setAttribute('muted', '');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;

    // tenta dar play; em alguns celulares o autoplay é bloqueado
    const tentarPlay = () => video.play().catch(() => {});
    tentarPlay();

    // foco contínuo quando o aparelho suporta
    try {
      const track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities ? track.getCapabilities() : {};
      _aplicarCamera(track, { semResolucao: true }).catch(() => {}); // foco/exposição contínuos (14/10/2026); a resolução do leitor fica como estava
      const btnLant = $('qr-lanterna');
      if (btnLant) {
        btnLant.style.display = caps.torch ? '' : 'none';
        btnLant.style.background = 'rgba(255,255,255,.92)';
        btnLant.setAttribute('aria-pressed', 'false');
        btnLant.onclick = async () => {
          const ligar = !_camEstado.get(track)?.torch;
          if (await _aplicarCamera(track, { torch: ligar })) {
            // só muda o botão se a lanterna obedeceu
            btnLant.style.background = ligar ? '#ffe066' : 'rgba(255,255,255,.92)';
            btnLant.setAttribute('aria-pressed', ligar ? 'true' : 'false');
          }
        };
      }
      /* zoom da câmera (19/09/2026): QR pequeno lê melhor aproximando pela
         lente do que chegando o celular — o foco não perde. Slider só aparece
         onde a câmera tem zoom (Android Chrome). */
      const zoomEl = $('qr-zoom');
      if (zoomEl && caps.zoom && caps.zoom.max > caps.zoom.min) {
        zoomEl.min = caps.zoom.min;
        zoomEl.max = Math.min(caps.zoom.max, 5);
        zoomEl.step = caps.zoom.step || 0.1;
        zoomEl.value = Math.min(zoomEl.max, Math.max(caps.zoom.min, 1.5));
        _aplicarCamera(track, { zoom: Number(zoomEl.value) }).catch(() => {});
        zoomEl.oninput = () => _aplicarCamera(track, { zoom: Number(zoomEl.value) }).catch(() => {});
        zoomEl.parentElement.style.display = 'flex';
      } else if (zoomEl) {
        zoomEl.parentElement.style.display = 'none';
      }
      /* 30/09/2026: só o texto "Leitor nativo do Android ativo" saiu (aparecia até no iOS); "Leitor: jsQR" continua. */
      _detectorNativo().then((d) => {
        semNativo = !d;
        _mostrarMotor();
        if (!d)
          _ensureZXing()
            .then(_mostrarMotor)
            .catch((e) => console.warn('ZXing:', e));
      });
    } catch (_) {}

    const start = () => {
      if (qrStream !== stream) return; // "Tentar de novo" trocou a câmera: sem isto, dois laços de leitura ao mesmo tempo
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      loopQR(ctx, video, canvas);
    };
    if (video.readyState >= 2) {
      tentarPlay();
      start();
    } else
      video.addEventListener(
        'loadedmetadata',
        () => {
          tentarPlay();
          start();
        },
        { once: true }
      );

    // toque na tela sempre re-tenta o play (contorna bloqueio de autoplay)
    const ov2 = $('qr-overlay');
    ov2.onclick = () => tentarPlay(); // onclick, e não addEventListener: cada abertura somava mais um

    // MEDIDOR AO VIVO (diagnóstico) — mostra o estado real do vídeo/câmera
    clearInterval(window._qrDiag);
    let ciclosSemImagem = 0;
    window._qrDiag = setInterval(() => {
      if (!qrStream) {
        clearInterval(window._qrDiag);
        return;
      }
      const tr = stream.getVideoTracks()[0] || {};
      const preto = !video.videoWidth;
      _mostrarMotor();
      /* Câmera preta (05/11/2026): bug intermitente do iOS no app instalado, a luz da câmera acende e não vem imagem. A
         pessoa ficava olhando a tela preta sem aviso. Não pega vídeo que chega preto com tamanho: só câmera sem imagem. */
      ciclosSemImagem = preto ? ciclosSemImagem + 1 : 0;
      if (ciclosSemImagem >= _QR_SEM_IMAGEM_CICLOS) {
        if (!_qrCameraPreta) {
          _qrCameraPreta = true;
          setDiag('A câmera não mandou imagem. Toque em Tentar de novo ou use a foto da nota.');
          if (btnRetry) {
            btnRetry.textContent = '🔄 Tentar de novo';
            btnRetry.style.display = '';
          }
        }
        return;
      }
      if (_qrCameraPreta) {
        // a imagem voltou sozinha
        _qrCameraPreta = false;
        if (btnRetry) {
          btnRetry.textContent = _ROTULO_RETRY_QR;
          btnRetry.style.display = 'none';
        }
      }
      setDiag(
        `${video.videoWidth || 0}x${video.videoHeight || 0} · play=${!video.paused} · rs=${video.readyState} · cam=${tr.readyState || '?'}/${tr.enabled ? 'on' : 'off'}${tr.muted ? '/MUTED' : ''}` +
          (preto ? '  ⟵ sem imagem (toque na tela)' : ''),
        false
      );
    }, 400);
  };

  const onErro = (e) => {
    if (seq !== _qrSeq) return;
    const nome = e?.name || e?.message || 'erro';
    /* NotAllowedError = permissão de câmera negada no iOS/Safari. Nenhum
       site consegue abrir os Ajustes do iPhone sozinho (bloqueio de
       segurança da Apple) — o melhor que dá pra fazer é apontar o
       caminho certo. No app instalado (ícone na tela) o iOS às vezes
       trava a permissão e só libera abrindo o site direto pelo Safari,
       não pelo ícone — por isso o aviso muda nesse caso (28/09/2026). */
    if (nome === 'NotAllowedError' && _ehIOS()) {
      const viaIcone = _jaInstalado();
      setDiag(
        'Câmera bloqueada. Ajustes → Safari → Câmera → Permitir.' +
          (viaIcone ? ' Se não aparecer a opção, abra petermann pelo Safari (não pelo ícone).' : '') +
          ' Ou use "Chave"/"Foto OCR" abaixo.'
      );
    } else if (nome === 'NotAllowedError') {
      setDiag(
        'Câmera bloqueada. Toque no cadeado/ícone ao lado do endereço → Permissões → Câmera → Permitir. Ou use "Chave"/"Foto OCR" abaixo.'
      );
    } else {
      setDiag('ERRO ao abrir câmera: ' + nome + '. Use "Chave" ou "Foto OCR" abaixo.');
    }
    if (btnOcr) btnOcr.style.display = '';
    if (btnRetry) btnRetry.style.display = '';
  };

  // 1ª tentativa: câmera traseira em HD. Se falhar (constraint), cai p/ câmera simples.
  navigator.mediaDevices
    .getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    })
    .then(onStream)
    .catch((err) => {
      if (err?.name === 'OverconstrainedError' || err?.name === 'NotReadableError' || err?.name === 'TypeError') {
        // fallback: qualquer câmera, sem exigências
        navigator.mediaDevices.getUserMedia({ video: true }).then(onStream).catch(onErro);
      } else {
        onErro(err);
      }
    });
}

let _qrSkip = 0;
let _qrSeen = 0;
async function loopQR(ctx, video, canvas) {
  if (!qrStream) return;
  /* Qualquer erro aqui dentro (biblioteca que não carregou, frame
     inválido…) matava o laço em silêncio: a câmera ficava aberta e nada
     era lido, sem nenhuma pista. Agora o erro vai para o banner e o laço
     continua tentando. */
  try {
    await _lerFrameQR(ctx, video, canvas);
  } catch (e) {
    const d = document.getElementById('qr-diag');
    if (d) {
      d.textContent = `[${APP_VERSION}·${APP_BUILD}] ERRO na leitura: ${e?.message || e}`;
      d.style.display = 'block';
    }
    console.error('loopQR:', e);
  }
  if (qrStream) qrFrame = requestAnimationFrame(() => loopQR(ctx, video, canvas));
}

/* Leitor nativo do Android/Chrome (BarcodeDetector = o mesmo motor do leitor
   de QR do sistema/Google Lens). Pedido em 19/09/2026: lê muito melhor que o
   jsQR em cupom amassado/desbotado. Onde não existe (iPhone, PC), entra o
   ZXing (ver _ensureZXing), com o jsQR de reserva. */
let _qrNativo = null,
  _qrNativoTentado = false;
async function _detectorNativo() {
  if (_qrNativoTentado) return _qrNativo;
  _qrNativoTentado = true;
  try {
    if ('BarcodeDetector' in window) {
      let fmts = [];
      try {
        fmts = await window.BarcodeDetector.getSupportedFormats();
      } catch (_) {}
      if (!fmts.length || fmts.includes('qr_code')) _qrNativo = new window.BarcodeDetector({ formats: ['qr_code'] });
    }
  } catch (_) {
    _qrNativo = null;
  }
  return _qrNativo;
}

async function _lerFrameQR(ctx, video, canvas) {
  // decodifica a cada 2 frames — equilíbrio entre CPU e velocidade de leitura
  _qrSkip = (_qrSkip + 1) % 2;
  if (_qrSkip === 0 && video.videoWidth) {
    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    let code = null;
    const det = await _detectorNativo();
    if (det) {
      try {
        const codes = await det.detect(video); // direto no vídeo, sem copiar pixels
        if (codes?.length && codes[0].rawValue) code = { data: codes[0].rawValue };
      } catch (_) {
        /* frame ruim: cai no jsQR abaixo */
      }
    }
    if (!code) {
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      if (!det && _zxing) {
        /* sem jsQR depois: ele travaria a tela ~300 ms em todo quadro sem QR, e é isso que faz perder o quadro nítido */
        try {
          const [texto] = await _zxingLer(img);
          if (texto) code = { data: texto };
          _zxingFalhas = 0;
        } catch (e) {
          /* erro repetido: o jsQR assume, em vez de o mesmo erro se repetir em todo quadro. Abrir o leitor de novo recarrega. */
          console.warn('ZXing:', e);
          if (++_zxingFalhas >= 3) {
            _zxing = null;
            _zxingPromise = null;
            _zxingFalhas = 0;
          }
        }
      } else {
        // attemptBoth = lê QR normal E invertido (cupons desbotados/claros)
        code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
      }
    }
    if (code?.data) {
      // aceita pela chave/cnpj OU por qualquer sequência de 44 dígitos no conteúdo
      let parsed = NFCE.fromScan(code.data);
      if (!(parsed?.chave || parsed?.cnpj)) {
        const m = _ehUrlNfse(code.data) ? null : code.data.replace(/\D/g, '').match(/\d{44}/);
        if (m) parsed = NFCE.parseChave44(m[0]);
      }
      if (parsed?.chave || parsed?.cnpj) {
        // captura ESTE frame (que tem o QR) antes de fechar — servirá p/ OCR e foto
        let frameBlob = null;
        try {
          frameBlob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
        } catch (_) {}
        if (parsed.chave) {
          _salvarUrlQR(parsed.chave, code.data); // guarda o link real da consulta
          navigator.clipboard?.writeText(parsed.chave).catch(() => {});
          if (/^https?:\/\//i.test(code.data)) parsed.qr_url = code.data;
        }
        fecharQR();
        await _finalizarCapturaQR(parsed, frameBlob);
        return;
      }
      // QR de NFS-e (nota de serviço): não tem chave de 44, mas o link abre a nota
      if (_ehUrlNfse(code.data)) {
        let frameBlob = null;
        try {
          frameBlob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.92));
        } catch (_) {}
        fecharQR();
        await _finalizarCapturaQR({ qr_url: code.data, documento: 'nfse' }, frameBlob);
        return;
      }
      // QR foi lido mas não parece ser de NFC-e — avisa em vez de ficar mudo
      _qrSeen++;
      if (_qrSeen >= 3) {
        const st = $('qr-status-txt');
        if (st) st.textContent = 'QR lido, mas não é de NFC-e. Use a foto (OCR) ou a chave de 44 dígitos.';
      }
    }
  }
}

function fecharQR() {
  _qrSeq++;
  cancelAnimationFrame(qrFrame);
  clearInterval(window._qrDiag);
  document.getElementById('qr-diag')?.remove();
  qrStream?.getTracks().forEach((t) => t.stop()); // parar a câmera apaga a lanterna
  qrStream = null;
  $('qr-overlay').style.display = 'none';
}

/* Depois de ler o QR (chave), abre a nota com a chave preenchida e
   PEDE a foto da nota inteira (conferência + OCR do valor). */
async function _finalizarCapturaQR(parsed, frameBlob) {
  const dados = { ...parsed, metodo_captura: 'qrcode' };
  if (!dados.data) dados.data = hoje();

  // TRAVA na leitura: se a chave já foi registrada, avisa e abre a nota existente
  const dup = _notaDuplicadaChave(parsed.chave, null);
  if (dup) {
    toast('⚠️ Nota já registrada — abrindo a existente.', 'err');
    editarNota(dup.id);
    return;
  }

  /* Pedido em 16/09/2026: depois da chave, a FOTO vem antes do formulário.
     A câmera só abre em gesto do usuário, então passa pelo seletor RDA/RDM
     e pela tela "Comprovante da nota" (um toque = abre a câmera); o
     formulário só aparece quando o OCR terminar, já com o máximo preenchido. */
  if (dados.qr_url && dados.chave) _sefazPorQr(dados.qr_url, dados.chave); // valor oficial, em paralelo
  const aba = _abaPreEscolhida; // veio de uma aba do hub (22/09/2026)
  /* 14/10/2026 (pedido do campo, para ganhar tempo): o anexo é obrigatório, então depois do QR a câmera abre SOZINHA —
     sem a tela "Comprovante da nota" no meio. Com a aba já escolhida não há pergunta nenhuma; sem aba, a pessoa
     escolhe RDA/RDM e a câmera abre em seguida. */
  abrirSeletorTipoLancamento({ ...dados, _manual: true, _direitoParaFoto: true });
  const lido = dados.documento === 'nfse' ? 'QR da NFS-e lido! 🧰' : 'Chave lida! 🔑';
  toast(aba ? `${lido} Fotografe a nota (aba ${aba}).` : `${lido} Escolha a aba e fotografe a nota.`);
}

/* Passo 2 do fluxo "QR → foto": destaca o botão de foto como chamada de ação.
   A câmera abre no TOQUE do usuário (gesto real) — não depende de auto-abrir,
   que o celular bloqueia. O destaque some quando a foto é anexada. */
function _pedirFotoPasso2() {
  const wrap = document.querySelector('.foto-btn-wrap');
  const lbl = $('btn-foto-label');
  if (lbl) lbl.textContent = '📷 PASSO 2 — Toque para fotografar a nota';
  if (wrap) {
    wrap.classList.add('pedir-foto');
    try {
      wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (_) {}
  }
}
function _limparPedirFoto() {
  document.querySelector('.foto-btn-wrap')?.classList.remove('pedir-foto');
}

/* Destaca a área de anexo quando tentam salvar sem ele (mesmo destaque
   visual do Passo 2, mas sem trocar o texto do botão). */
function _pedirAnexoObrigatorio() {
  const wrap = document.querySelector('.foto-btn-wrap');
  if (!wrap) return;
  wrap.classList.add('pedir-foto');
  try {
    wrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (_) {}
}

/* ── Código de Barras (Quagga2) ───────────────────────── */
let _barcodeRunning = false;
let _quaggaLoaded = false;

async function _ensureQuagga() {
  if (typeof Quagga !== 'undefined') {
    _quaggaLoaded = true;
    return;
  }
  if (_quaggaLoaded) return;
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    _scriptCdn(s, 'https://cdn.jsdelivr.net/npm/@ericblade/quagga2@1.8.2/dist/quagga.min.js');
    s.onload = () => {
      _quaggaLoaded = true;
      res();
    };
    s.onerror = () => rej(new Error('Falha ao carregar Quagga2'));
    document.head.appendChild(s);
  });
}

async function iniciarBarcode() {
  fecharCaptura();
  setLoading(true);
  try {
    await _ensureQuagga();
    setLoading(false);
    iniciarBarcodeScanner();
  } catch (e) {
    setLoading(false);
    toast('Erro ao carregar scanner: ' + e.message, 'err');
  }
}

function iniciarBarcodeScanner() {
  const ov = $('qr-overlay');
  ov.style.display = 'flex';
  {
    const h = $('qr-hint');
    if (h) h.textContent = 'Aponte para o código de barras';
  }
  {
    const s = $('qr-status-txt');
    if (s) s.textContent = '';
  }

  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
    .then((stream) => {
      qrStream = stream;
      const video = $('qr-video');
      video.srcObject = stream;
      video.play();
      video.addEventListener('loadedmetadata', () => {
        Quagga.init(
          {
            inputStream: {
              name: 'Live',
              type: 'LiveStream',
              target: video,
              constraints: { facingMode: 'environment' },
            },
            decoder: {
              readers: [
                'code_128_reader',
                'ean_reader',
                'ean_8_reader',
                'code_39_reader',
                'code_39_vin_reader',
                'i2of5_reader',
              ],
            },
            locate: true,
          },
          (err) => {
            if (err) {
              fecharBarcode();
              toast('Erro no scanner: ' + err, 'err');
              return;
            }
            _barcodeRunning = true;
            Quagga.start();
          }
        );

        Quagga.onDetected((result) => {
          if (!_barcodeRunning) return;
          const code = result?.codeResult?.code;
          if (code) {
            fecharBarcode();
            const parsed = NFCE.fromScan(code);
            if (parsed?.chave || parsed?.cnpj || parsed?.valor) {
              const isNFe = parsed.modelo === '55';
              if (parsed.chave) {
                _salvarUrlQR(parsed.chave, code); // só salva se for URL (QR); barcode = chave pura
                navigator.clipboard?.writeText(parsed.chave).catch(() => {});
                toast(isNFe ? 'Chave NF-e lida!' : 'Chave NFC-e lida!');
              }
              abrirFormNota({ ...parsed, metodo_captura: 'barcode' });
            } else {
              toast('Código de barras não reconhecido (use a chave de 44 dígitos da NF-e/NFC-e)', 'err');
            }
          }
        });
      });
    })
    .catch((e) => {
      fecharBarcode();
      toast('Câmera indisponível: ' + e.message, 'err');
    });
}

function fecharBarcode() {
  _barcodeRunning = false;
  try {
    Quagga?.stop();
  } catch (_) {}
  qrStream?.getTracks().forEach((t) => t.stop());
  qrStream = null;
  $('qr-overlay').style.display = 'none';
  {
    const h = $('qr-hint');
    if (h) h.textContent = _DICA_QR;
  }
}

/* ── Chave NFCe (digitar 44 dígitos) ──────────────────── */
async function iniciarChaveNFCe() {
  const chave = await _pedirChave44({ nfse: true });
  if (!chave) return;
  if (chave.length === 50) {
    // NFS-e nacional: sem SEFAZ, a chave só dá CNPJ/UF/número e o link do portal
    const p = NFCE.parseChaveNfse50(chave);
    abrirSeletorTipoLancamento({
      cnpj: p.cnpj,
      uf: p.uf,
      numero: p.numero,
      mes: p.mes,
      ano: p.ano,
      data: hoje(),
      qr_url: p.qr_url,
      documento: 'nfse',
      metodo_captura: 'chave_nfse',
      _manual: true,
      _direitoParaFoto: true,
    });
    toast('NFS-e identificada pela chave — agora o arquivo da nota');
    return;
  }
  onChaveNFCe(chave);
}

async function onChaveNFCe(raw) {
  setLoading(true);
  try {
    const result = await SEFAZ.consultarChave(raw);
    const isNFe = result.modelo === '55';
    // igual ao QR lido: aba → comprovante (foto/arquivo) → OCR → formulário
    abrirSeletorTipoLancamento({
      cnpj: result.cnpj || '',
      valor: result.valor || '',
      data: result.data || hoje(),
      razao_social: result.razao_social || '',
      chave: result.chave || '',
      uf: result.uf || '',
      modelo: result.modelo,
      metodo_captura: isNFe ? `nfe_${result.fonte}` : `chave_nfce_${result.fonte}`,
      mes: result.mes,
      ano: result.ano,
      _manual: true,
      _direitoParaFoto: true,
    });
    toast(isNFe ? 'NF-e identificada pela chave — agora a foto' : 'NFC-e identificada pela chave — agora a foto');
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    setLoading(false);
  }
}

/* ── FOTO DA NOTA — lê QR Code E texto da MESMA imagem ───────
   Uma foto só: tenta achar o QR (chave) com jsQR e, em paralelo,
   roda OCR p/ valor/data/CNPJ/razão. Junta tudo num formulário. */
function lerFotoNota() {
  fecharCaptura();
  /* a câmera acabou de abrir preta no iPhone: a do app ficaria preta de novo. Só no iPhone: no Android a câmera do sistema
     pode matar a página (ver km-foto). Sem câmera do app não há recorte, mas a nota sai. */
  if (_qrCameraPreta && _ehIOS()) {
    _qrCameraPreta = false;
    $('f-foto-ocr')?.click();
    return;
  }
  /* 04/11/2026: abria a câmera do sistema e anexava a foto INTEIRA, sem recorte. Quem não consegue ler o QR ao vivo (o
     iPhone, mais que o Android) caía aqui: era o "às vezes salva a imagem inteira". */
  abrirCameraNota(null, {
    aoFoto: (f) => onFotoNota({ target: { files: [f], value: '' } }),
    scanner: true,
    inputReserva: 'f-foto-ocr',
  });
}

/* carrega um blob como <img> */
function _blobToImg(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      res(im);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('img'));
    };
    im.src = url;
  });
}

/* ── Compressão do anexo antes de guardar/enviar ──────────────
   A foto crua do celular tem 3 a 5 MB e o armazenamento do Supabase é
   limitado; com o lado maior em 1800 px o cupom continua legível e o
   arquivo cai para algo entre 200 e 500 KB.
   Roda no momento de SALVAR, depois de o OCR já ter lido a imagem
   original — reduzir aqui não piora a leitura do valor.
   PDF e XML passam intactos. Qualquer falha (HEIC do iPhone, que o
   canvas não decodifica) devolve o original: comprimir é otimização,
   nunca motivo para perder o anexo. */
/* 20/09/2026: 1800 px/q0,75 dava ~1 MB por nota; 1400 px/q0,72 fica em
   ~400 KB e o cupom continua legível (QR e OCR rodam antes, no original). */
/* 04/11/2026: 1400 px/q0,72 pelo MAIOR lado amassava o cupom comprido (1400 de altura = letra ilegível) e o desfoque
   aparecia no anexo salvo. O plano de armazenamento não tem limite; a foto segue pequena o bastante para sinal fraco. */
const _FOTO_LADO_MAX = 2600;
const _FOTO_QUALIDADE = 0.82;
const _FOTO_MIN_COMPRIMIR = 900 * 1024; // abaixo disso não vale o esforço

/* Orientação gravada no EXIF (1 = já está em pé). Lê só o começo do arquivo:
   o bloco EXIF vem nos primeiros KB de um JPEG. */
async function _exifOrientacao(blob) {
  try {
    if (!/^image\/jpe?g$/i.test(blob?.type || '')) return 1;
    const buf = await blob.slice(0, 256 * 1024).arrayBuffer();
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return 1; // não é JPEG
    let i = 2;
    while (i + 4 < v.byteLength) {
      if (v.getUint8(i) !== 0xff) {
        i++;
        continue;
      } // resincroniza
      const marca = v.getUint8(i + 1),
        tam = v.getUint16(i + 2);
      if (marca === 0xe1) {
        // APP1 = EXIF
        const base = i + 10;
        if (v.getUint32(i + 4) !== 0x45786966) {
          i += 2 + tam;
          continue;
        }
        const little = v.getUint16(base) === 0x4949;
        const ifd = base + v.getUint32(base + 4, little);
        const n = v.getUint16(ifd, little);
        for (let t = 0; t < n; t++) {
          const e = ifd + 2 + t * 12;
          if (v.getUint16(e, little) === 0x0112) return v.getUint16(e + 8, little) || 1;
        }
        return 1;
      }
      if (marca === 0xda || marca === 0xd9) return 1; // começou a imagem
      i += 2 + tam;
    }
  } catch (_) {}
  return 1;
}

/* Devolve a foto JÁ EM PÉ e sem EXIF de rotação. Só reencoda quando precisa
   — foto que já está certa passa direto, sem perder qualidade. */
async function _normalizarOrientacao(blob) {
  try {
    if ((await _exifOrientacao(blob)) <= 1) return blob;
    let fonte = null,
      bmp = null;
    if (window.createImageBitmap) {
      try {
        bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
        fonte = bmp;
      } catch (_) {}
    }
    if (!fonte) fonte = await _blobToImg(blob); // <img> já vem girado nos navegadores atuais
    const w = fonte.width || fonte.naturalWidth,
      h = fonte.height || fonte.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(fonte, 0, 0, w, h);
    try {
      bmp?.close?.();
    } catch (_) {}
    const out = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
    return out && out.size ? out : blob;
  } catch (_) {
    return blob;
  }
}

/* ── Nota sempre em pé e reta (08/10/2026) ─────────────────
   Pedido do Cleiton: padronizar a foto da nota na horizontal (linhas do
   texto retas) e garantir que nunca fique de lado ou de cabeça para baixo.
   O EXIF só existe na foto da câmera do sistema; a câmera de dentro do app
   (build 354) não grava rotação nenhuma, e o app fica travado em retrato —
   celular deitado ou de ponta-cabeça virava foto de lado/invertida.
   1) QR Code da nota: os três "olhos" dizem exatamente onde é o topo do
      QR, que é impresso em pé na nota. Dá o giro certo e a inclinação.
   2) Sem QR: lê o texto nas posições possíveis e fica com a que o OCR
      entende (de cabeça para baixo o OCR não reconhece quase nada).
   Na dúvida, a foto fica como veio. */
/* `saida.texto` recebe o texto do QR que o jsQR decodificou no caminho (14/10/2026): quem endireita a foto já leu o
   QR — reaproveitar evita decodificar a mesma foto outra vez (ver _qrDaFoto). */
async function _anguloDoQR(img, saida) {
  try {
    await _ensureJsQR();
  } catch (_) {}
  if (typeof jsQR === 'undefined') return null;
  const c = document.createElement('canvas');
  const cx = c.getContext('2d', { willReadFrequently: true });
  const tentar = (sx, sy, sw, sh, maxLado) => {
    const esc = Math.min(maxLado / Math.max(sw, sh), 4);
    c.width = Math.max(1, Math.round(sw * esc));
    c.height = Math.max(1, Math.round(sh * esc));
    cx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    try {
      const d = cx.getImageData(0, 0, c.width, c.height);
      const code = jsQR(d.data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
      if (saida && code?.data && saida.texto === undefined) saida.texto = code.data;
      const L = code?.location;
      if (!L) return null;
      // topo do QR = do olho de cima-esquerda ao de cima-direita
      return (
        (Math.atan2(L.topRightCorner.y - L.topLeftCorner.y, L.topRightCorner.x - L.topLeftCorner.x) * 180) / Math.PI
      );
    } catch (_) {
      return null;
    }
  };
  const W = img.width,
    H = img.height;
  for (const m of [1400, 2000]) {
    const a = tentar(0, 0, W, H, m);
    if (a !== null) return a;
  }
  for (const n of [2, 3]) {
    // QR pequeno: procura por partes
    const tw = W / n,
      th = H / n,
      ov = 0.25;
    for (let r = 0; r < n; r++)
      for (let k = 0; k < n; k++) {
        const sx = Math.max(0, (k - ov) * tw),
          sy = Math.max(0, (r - ov) * th);
        const a = tentar(sx, sy, Math.min(W - sx, tw * (1 + 2 * ov)), Math.min(H - sy, th * (1 + 2 * ov)), 1300);
        if (a !== null) return a;
      }
  }
  return null;
}

/* Desenha a imagem girada `graus` (sentido horário), com fundo branco
   nos cantos quando o giro não é múltiplo de 90. */
function _girarImagem(img, graus, maxLado = 0) {
  const W = img.width,
    H = img.height;
  const esc = maxLado ? Math.min(1, maxLado / Math.max(W, H)) : 1;
  const rad = (graus * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad)),
    sin = Math.abs(Math.sin(rad));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round((W * cos + H * sin) * esc));
  c.height = Math.max(1, Math.round((W * sin + H * cos) * esc));
  const cx = c.getContext('2d');
  cx.fillStyle = '#fff';
  cx.fillRect(0, 0, c.width, c.height);
  cx.translate(c.width / 2, c.height / 2);
  cx.rotate(rad);
  cx.drawImage(img, (-W * esc) / 2, (-H * esc) / 2, W * esc, H * esc);
  return c;
}

/* Quanto girar (horário) para a nota ficar em pé. 0 = já está. */
async function _giroParaEmPe(img, saida, opts = {}) {
  const ang = await _anguloDoQR(img, saida);
  if (ang !== null) {
    let g = -ang; // desfaz o giro do QR
    g = (((g % 360) + 540) % 360) - 180; // -180..180
    const quarto = Math.round(g / 90) * 90;
    const resto = g - quarto;
    // inclinação pequena (2° a 20°) também é corrigida: linhas retas
    return Math.abs(resto) >= 2 && Math.abs(resto) <= 20 ? g : quarto;
  }
  /* semOcr (21/11/2026, várias notas): sem o QR, não roda o leitor de texto até 4 vezes (8 s ou mais por foto no celular);
     quem chamou gira depois pelo que a IA disser (rotacao) */
  if (opts.semOcr || !window.OCR?.pontuarLeitura) return 0;
  const deitada = img.width > img.height * 1.1; // nota é em pé; deitada = quase certo de lado
  const giros = deitada ? [0, 90, 270, 180] : [0, 180];
  let melhor = 0,
    notaMelhor = -1,
    nota0 = 0;
  for (const g of giros) {
    const c = _girarImagem(img, g, 1000);
    const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    let s;
    try {
      s = b ? await OCR.pontuarLeitura(b) : 0;
    } catch (_) {
      s = 0;
    }
    if (g === 0) nota0 = s;
    if (s > notaMelhor) {
      notaMelhor = s;
      melhor = g;
    }
    /* leitura farta = é esta a posição (no teste: em pé ~265, nas erradas
       ~40–50); poupa as outras leituras, que custam segundos no celular */
    if (s >= 150) return g;
  }
  // só gira com folga clara sobre a posição original (evita girar à toa)
  return melhor !== 0 && notaMelhor >= 15 && notaMelhor > nota0 * 1.5 ? melhor : 0;
}

async function _endireitarComAviso(blob) {
  const ov = $('ocr-overlay');
  const aberto = ov && ov.style.display === 'flex';
  if (ov) {
    ov.style.display = 'flex';
    $('ocr-progress').textContent = 'Endireitando a foto…';
  }
  try {
    return await _endireitarNota(blob);
  } finally {
    if (ov && !aberto) ov.style.display = 'none';
  }
}

/* QR já decodificado ao endireitar, por foto (WeakMap: some junto com a foto; nunca vale para outra imagem) */
const _qrDaFoto = new WeakMap();

async function _endireitarNota(blob, opts = {}) {
  try {
    if (!blob || !/^image\//i.test(blob.type || 'image/jpeg')) return blob;
    const img = await _blobToImg(blob);
    const saida = {};
    const g = await _giroParaEmPe(img, saida, opts);
    let resultado = blob;
    if (g) {
      const c = _girarImagem(img, g);
      const out = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
      if (out && out.size)
        resultado = new File([out], (blob.name || 'nota.jpg').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    }
    if (saida.texto) _qrDaFoto.set(resultado, saida.texto);
    return resultado;
  } catch (e) {
    console.warn('endireitar nota:', e);
    return blob;
  }
}

async function _comprimirImagem(blob, ext) {
  /* endireita antes de qualquer coisa: o recorte, o OCR e o arquivo salvo
     passam a ver a foto na posição certa */
  try {
    blob = await _normalizarOrientacao(blob);
  } catch (_) {}
  if (!blob || !_ehImagemExt(ext || 'jpg')) return { blob, ext };
  if (blob.size <= _FOTO_MIN_COMPRIMIR) return { blob, ext };
  try {
    const img = await _blobToImg(blob);
    const escala = Math.min(1, _FOTO_LADO_MAX / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * escala));
    c.height = Math.max(1, Math.round(img.height * escala));
    const cx = c.getContext('2d');
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(img, 0, 0, c.width, c.height);
    const menor = await new Promise((r) => c.toBlob(r, 'image/jpeg', _FOTO_QUALIDADE));
    c.width = c.height = 0; // iPhone: memória de canvas só volta assim
    if (!menor || !menor.size || menor.size >= blob.size) return { blob, ext }; // nunca piora
    return { blob: menor, ext: 'jpg' }; // reencodado
  } catch (_) {
    return { blob, ext };
  }
}

/* LEITOR DE QR ROBUSTO — extrai o texto do QR de uma imagem.
   Estratégia que resolve "QR pequeno na foto da nota inteira":
   1) BarcodeDetector nativo (Android Chrome) — muito superior p/ QR denso
   2) ZXing onde não há nativo (iPhone); jsQR como reserva, se o ZXing não carregar
   3) TILING: divide a foto em pedaços com sobreposição e AMPLIA cada um,
      procurando o QR em cada parte — um QR minúsculo vira grande o bastante. */
/* Várias leituras na mesma imagem (QR + código de barras de produto/DANFE): prefere a que carrega a nota (link ou chave de 44/50 dígitos). */
function _melhorCodigo(codes) {
  const vals = (codes || []).map((c) => c && c.rawValue).filter(Boolean);
  const ehChave = (v) => /^https?:\/\//i.test(v) || /(?<!\d)(\d{44}|\d{50})(?!\d)/.test(String(v).replace(/\s/g, ''));
  return vals.find(ehChave) || vals[0] || null;
}

async function _qrStringFromBlob(blob) {
  /* já decodificado ao endireitar esta foto: não decodifica de novo (14/10/2026). Só vale se for QR de nota (link ou
     chave de 44/50 dígitos) — a foto pode ter outro código, e aí o leitor completo escolhe o melhor. */
  const pronto = blob && typeof blob === 'object' ? _qrDaFoto.get(blob) : null;
  if (
    pronto &&
    (/^https?:\/\//i.test(pronto) || /(?<!\d)(\d{44}|\d{50})(?!\d)/.test(String(pronto).replace(/\s/g, '')))
  )
    return pronto;
  // prepara o detector nativo (se houver)
  let detector = null;
  try {
    if ('BarcodeDetector' in window) {
      let fmts = [];
      try {
        fmts = await window.BarcodeDetector.getSupportedFormats();
      } catch (_) {}
      if (!fmts.length || fmts.includes('qr_code')) {
        /* DANFE (NF-e) traz a chave de 44 dígitos também em código de barras (Code 128): lê junto com o QR quando o aparelho sabe */
        detector = new window.BarcodeDetector({
          formats: ['qr_code', ...(fmts.includes('code_128') ? ['code_128'] : [])],
        });
      }
    }
  } catch (_) {}

  let img = null;
  try {
    await _ensureJsQR();
  } catch (_) {}
  if (!detector) {
    try {
      await _ensureZXing();
    } catch (_) {}
  }
  try {
    img = await _blobToImg(blob);
  } catch (_) {}
  if (!img) {
    // sem <img> não dá p/ recortar; tenta o detector direto no blob
    if (detector) {
      try {
        const bmp = await createImageBitmap(blob);
        const codes = await detector.detect(bmp);
        bmp.close && bmp.close();
        {
          const v = _melhorCodigo(codes);
          if (v) return v;
        }
      } catch (_) {}
    }
    return null;
  }

  const c = document.createElement('canvas');
  const cx = c.getContext('2d', { willReadFrequently: true });

  // roda os dois leitores no que estiver desenhado no canvas
  const lerCanvas = async (binarizar) => {
    if (detector) {
      try {
        const codes = await detector.detect(c);
        {
          const v = _melhorCodigo(codes);
          if (v) return v;
        }
      } catch (_) {}
    }
    if (typeof jsQR !== 'undefined') {
      try {
        const d = cx.getImageData(0, 0, c.width, c.height);
        if (binarizar) {
          const a = d.data;
          for (let i = 0; i < a.length; i += 4) {
            const g = a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114;
            const v = g > 128 ? 255 : 0;
            a[i] = a[i + 1] = a[i + 2] = v;
          }
          cx.putImageData(d, 0, 0);
        }
        if (!detector && _zxing) {
          // iPhone: mesmo leitor da câmera, com o código de barras da DANFE junto
          const textos = await _zxingLer(d, ['QRCode', 'Code128'], 4);
          return _melhorCodigo(textos.map((rawValue) => ({ rawValue })));
        }
        const code = jsQR(d.data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
        if (code?.data) return code.data;
      } catch (_) {}
    }
    return null;
  };

  // desenha um recorte (sx,sy,sw,sh) ampliado p/ ~maxLado no maior lado
  const desenhar = (sx, sy, sw, sh, maxLado) => {
    const scale = Math.min(maxLado / Math.max(sw, sh), 5); // amplia até 5x
    const dw = Math.max(1, Math.round(sw * scale)),
      dh = Math.max(1, Math.round(sh * scale));
    c.width = dw;
    c.height = dh;
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
  };

  // 1) imagem inteira, algumas resoluções (+ uma binarizada)
  for (const m of [Math.min(Math.max(img.width, img.height), 3000), 2000, 1400]) {
    desenhar(0, 0, img.width, img.height, m);
    const r = await lerCanvas(false);
    if (r) return r;
  }
  desenhar(0, 0, img.width, img.height, 2000);
  {
    const r = await lerCanvas(true);
    if (r) return r;
  }

  // 2) TILING — grades 2x2, 3x3 e 4x4 com 25% de sobreposição
  for (const n of [2, 3, 4]) {
    const tw = img.width / n,
      th = img.height / n,
      ov = 0.25;
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const sx = Math.max(0, (col - ov) * tw);
        const sy = Math.max(0, (row - ov) * th);
        const sw = Math.min(img.width - sx, tw * (1 + 2 * ov));
        const sh = Math.min(img.height - sy, th * (1 + 2 * ov));
        desenhar(sx, sy, sw, sh, 1300);
        const r = await lerCanvas(false);
        if (r) return r;
      }
    }
  }
  return null;
}

/* compat: devolve o texto do QR de uma imagem (usa o leitor robusto) */
function _lerQRDeImagem(blob) {
  return _qrStringFromBlob(blob);
}

/* Anexo VAZIO (0 KB) ou que o app não consegue ler (03/10/2026): o iPhone entrega isso quando o arquivo está só na
   nuvem (iCloud, Google Drive, WhatsApp) e ainda não baixou. A nota era gravada assim mesmo e o envio falhava para
   sempre (o servidor não aceita nota sem anexo), sem a pessoa saber por quê. Agora barra na hora de anexar e de salvar. */
async function _anexoUtilizavel(file, input) {
  if (!file) return false;
  let vazio = file.size === 0;
  if (
    !vazio &&
    typeof file.slice === 'function' &&
    typeof Blob !== 'undefined' &&
    typeof Blob.prototype.arrayBuffer === 'function'
  ) {
    try {
      await file.slice(0, 16).arrayBuffer();
    } catch (err) {
      vazio = /NotReadable|NotFound/i.test(String(err?.name || ''));
    } // outro erro (iOS antigo etc.) não barra
  }
  if (!vazio) return true;
  if (input) {
    try {
      input.value = '';
    } catch (_) {}
  }
  await mostrarAviso({
    titulo: 'Esse arquivo veio vazio',
    mensagem:
      'O celular entregou o arquivo com 0 KB (ou não deixou o app lê-lo). Isso acontece quando ele está só na nuvem — iCloud, Google Drive ou WhatsApp — e ainda não foi baixado.\n\n' +
      'Abra o arquivo no celular até ele aparecer inteiro, ou tire uma foto dele, e anexe de novo.',
  });
  return false;
}

/* Foto EM BRANCO (21/10/2026): o colaborador anexou a foto de um papel liso e a nota foi lançada, com o anexo sem nenhum
   dado. Antes só barrava arquivo de 0 KB e, na câmera do app, foto borrada. Agora uma imagem sem conteúdo nenhum
   (FotoBranca, js/foto-branca.js) é barrada ao anexar e ao salvar. Só barra o CLARAMENTE vazio: PDF/XML nunca são
   medidos, e imagem que o aparelho não decodifica (HEIC no Chrome) ou erro de leitura devolvem "não sei" — que passa.
   Não apaga nada: o que já estava anexado fica como está. Devolve true se barrou (o aviso já foi mostrado). */
/* Texto cortado na foto (07/11/2026, pedido do Cleiton: "se o texto estiver cortado não deixar fazer o lançamento"). Quem julga é
   a leitura por IA (servidor, LeitorNota: campo cortado) — medir pixels não separava foto boa de cortada (300 fotos reais e as 5
   do dono). Sem exceção para ninguém (decisão do dono). Sem internet ou sem IA não dá para conferir: não barra. */
/* Barra só se faltar o que acha a nota de novo: a chave válida (do QR lido no aparelho ou da IA) com o valor e o número */
function _cortadoBarra(r, chaveQr) {
  if (!r?.cortado) return false;
  const chave = _digitos(chaveQr || '').length === 44 && (!window.SEFAZ?.dvValido || SEFAZ.dvValido(_digitos(chaveQr)));
  return !(chave && r.valor && r.numero);
}
/* Várias notas numa foto só (20/11/2026, pedido do Cleiton): cada lançamento é de UMA nota. A IA conta os documentos na
   foto (quantidade_notas); com 2 ou mais, BLOQUEIA: avisa e descarta a foto (sem "É uma nota só" desde 23/11/2026 — um
   colaborador lançou duas notas na mesma foto). Sem internet/IA não há contagem: não barra. Sempre devolve true. */
async function _variasNotasNaFoto(r) {
  if (!(r?.qtd > 1)) return false;
  await mostrarAviso({
    titulo: '⛔ Tem mais de uma nota nesta foto',
    mensagem: `A foto mostra ${r.qtd} notas. Cada lançamento é de UMA nota só — não dá para lançar duas notas juntas.

Fotografe cada nota separada, uma por lançamento. Nada foi anexado.`,
    botao: 'Tirar de novo',
  });
  return true;
}
/* 23/11/2026: foto barrada por ter mais de uma nota — NÃO abre o formulário de dados (a pessoa lançaria a nota mesmo assim).
   Lançamento novo: fecha tudo e volta. Edição de nota já existente: o formulário segue (já tem os dados da nota). */
let _fotoBloqueadaPorVarias = false;
/* QR lido numa foto que saiu cortada: fica guardado (provisório) para a foto seguinte da mesma nota não decodificar de novo.
   Zera ao usar, ao cancelar a câmera e em 10 min — nunca vale para outra nota. */
let _qrProvisorio = null;
/* 23/11/2026: texto cortado → depois do aviso a câmera abre de novo para tirar a foto outra vez (sem abrir o formulário) */
let _fotoCortadaVoltaCamera = false;
function _voltarCameraAposCorte() {
  if (!_fotoCortadaVoltaCamera) return false;
  _fotoCortadaVoltaCamera = false;
  abrirCameraNota(_mostrarFormAposLeitura, _camNotaOpts || {}); // o formulário (se escondido) segue esperando; cancelar a câmera o mostra
  return true;
}
function _fotoBarradaFechaForm() {
  if (!_fotoBloqueadaPorVarias) return false;
  _fotoBloqueadaPorVarias = false;
  if ($('nf-id')?.value) return false;
  fecharFormNota();
  return true;
}
async function _avisarTextoCortado() {
  await mostrarAviso({
    titulo: 'O texto da nota ficou cortado',
    mensagem:
      'A chave de acesso (código de barras ou QR), o valor ou o número da nota ficou cortado na borda da foto — sem eles não dá para conferir nem tirar a 2ª via.\n\nAfaste o celular até a nota inteira aparecer, com as bordas do papel, e tire a foto de novo. Nada foi anexado.',
    botao: 'Tirar de novo',
  });
}
const _MSG_FOTO_EM_BRANCO = {
  camera:
    'A foto não mostra nenhum dado de nota — só papel liso, sem texto.\n\nAponte a câmera para a nota, deixe ela inteira na tela e tire a foto de novo. Nada foi anexado.',
  arquivo:
    'A imagem não mostra nenhum dado de nota — só papel liso, sem texto.\n\nEscolha o arquivo certo ou fotografe a nota. Nada foi anexado.',
  salvar:
    'O anexo desta nota é uma foto sem nenhum dado de nota — só papel liso, sem texto.\n\nTire a foto da nota de novo (ou escolha o arquivo certo) antes de salvar.',
};
async function _fotoEmBrancoBarrada(file, input, origem = 'arquivo') {
  if (!file || !window.FotoBranca || file.__brancaConferida) return false;
  const imagem = /^image\//i.test(file.type || '') || _ehImagemExt(_extDoArquivo(file));
  if (!imagem) return false; // PDF/XML: não são foto
  let branca;
  try {
    branca = await FotoBranca.emBranco(file);
  } catch (_) {
    branca = null;
  }
  if (branca !== true) {
    try {
      file.__brancaConferida = true;
    } catch (_) {}
    return false;
  }
  if (input) {
    try {
      input.value = '';
    } catch (_) {}
  }
  await mostrarAviso({
    titulo: 'Essa foto está em branco',
    mensagem: _MSG_FOTO_EM_BRANCO[origem] || _MSG_FOTO_EM_BRANCO.arquivo,
    botao: origem === 'camera' ? 'Tirar de novo' : 'Entendi',
  });
  return true;
}

/* ── Leitura da nota: IA primeiro, Tesseract de reserva (10/10/2026) ──────────
   Com internet, a foto (reduzida) vai ao servidor, que pergunta a um modelo de
   visão e devolve os campos JÁ validados (CNPJ, chave, data, valor). Sem
   internet, sem chave/saldo no servidor, limite do dia ou IA sem valor, o
   Tesseract do aparelho lê (o que a IA trouxe tem prioridade e o Tesseract
   completa o que faltou). Devolve o mesmo formato do OCR.processar e NUNCA
   lança. `_ia: true` marca que a IA participou — a tela pede conferência. */
async function _imagemParaIa(blob, lado = 1600) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('imagem'));
      i.src = url;
    });
    const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85))) || blob;
  } catch (_) {
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* O Tesseract só é baixado quando é preciso — e com a IA lendo primeiro, quem sempre tem internet nunca
   o baixaria, e a reserva falharia justo offline. Depois da 1ª leitura por IA da sessão, ele é preparado
   em segundo plano (uma vez; fora do modo de economia de dados). */
let _ocrAquecido = false;
function _aquecerOcr() {
  if (_ocrAquecido || !window.OCR || !navigator.onLine || navigator.connection?.saveData) return;
  _ocrAquecido = true;
  (window.requestIdleCallback || ((f) => setTimeout(f, 4000)))(
    () => {
      OCR.init().catch(() => {
        _ocrAquecido = false;
      });
    },
    { timeout: 15000 }
  );
}

async function _lerNotaPorIa(blob) {
  if (!navigator.onLine || !sb?.notas?.lerFotoIa || !blob || !/^image\//i.test(blob.type || '')) return null; // PDF/XML já têm texto exato
  try {
    const r = await sb.notas.lerFotoIa(await _imagemParaIa(blob));
    const d = r?.dados;
    /* 07/11/2026: cortado vem junto dos campos — quem chamou decide (o QR lido no aparelho ainda pode salvar a nota) */
    if (!d || !(d.valor || d.cnpj || d.chave || d.cortado === true || d.quantidade_notas > 1)) return null;
    _aquecerOcr();
    return {
      cnpj: d.cnpj || '',
      valor: d.valor || null,
      data: d.data || '',
      razao_social: d.razao_social || '',
      chave: d.chave || '',
      chaveNfse: d.chave_nfse || '',
      numero: d.numero || '',
      serie: d.serie || '',
      placa: d.placa || '',
      hora: d.hora || '',
      portal_nfse: d.portal_nfse || '',
      uf: (d.chave && window.SEFAZ?.UF_MAP?.[String(d.chave).slice(0, 2)]) || '',
      cortado: d.cortado === true,
      qtd: Number.isInteger(d.quantidade_notas) ? d.quantidade_notas : null,
      rotacao: [0, 90, 180, 270].includes(d.rotacao) ? d.rotacao : null,
      _ia: true,
    };
  } catch (_) {
    return null;
  }
}

async function _lerNota(blob) {
  const ia = await _lerNotaPorIa(blob);
  if (ia?.cortado) return ia; // texto cortado: quem chamou barra a foto (07/11/2026)
  if (ia?.qtd > 1) return ia; // várias notas numa foto: quem chamou avisa (20/11/2026)
  if (ia?.valor) return ia; // IA trouxe o valor: basta
  /* 14/10/2026 (pedido do Cleiton: "com internet, IA no lugar do OCR"): a IA respondeu com parte dos dados e há
     internet — não espera o Tesseract (segundos a mais). O que faltar (o valor, em geral) o aviso da tela diz e a pessoa
     digita. O Tesseract fica para quando NÃO há IA: offline, sem chave/saldo, limite do dia ou IA que não leu nada. */
  if (ia && navigator.onLine) return ia;
  const prog = $('ocr-progress');
  if (prog) prog.textContent = 'Lendo o texto no aparelho…';
  let ocr;
  try {
    ocr = (await OCR.processar(blob)) || {};
  } catch (_) {
    ocr = {};
  }
  if (!ia) return ocr;
  const junto = { ...ocr }; // IA leu parte (sem valor): ela manda, o Tesseract completa
  for (const [k, v] of Object.entries(ia)) if (v && k !== '_ia') junto[k] = v; // sem _ia: o valor veio do Tesseract, o aviso não deve creditá-lo à IA
  return junto;
}

async function onFotoNota(e) {
  let file = e.target.files[0];
  if (!file) {
    _avisoFotoNaoChegou();
    return;
  } // 20/11/2026: voltou da câmera sem a foto
  if (!(await _anexoUtilizavel(file, e.target))) return;
  if (await _fotoEmBrancoBarrada(file, e.target)) return; // 21/10/2026
  try {
    file = await _normalizarOrientacao(file);
  } catch (_) {}
  file = await _endireitarComAviso(file); // 08/10/2026

  const ov = $('ocr-overlay');
  /* mesmo caminho da foto do formulário: endireita, recorta, e o recorte vira o anexo. O QR segue na foto inteira. */
  const inteira = file;
  let corrigida = false;
  if (_camNotaScannerOn && typeof Scanner !== 'undefined') {
    ov.style.display = 'flex';
    $('ocr-progress').textContent = 'Endireitando a nota…';
    try {
      const r = await Scanner.endireitar(file);
      if (r?.endireitou && r.blob) {
        file = new File([r.blob], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
        corrigida = true;
      }
    } catch (_) {}
    ov.style.display = 'none';
  }
  if (window.Recorte) {
    let rec = null;
    try {
      rec = await Recorte.abrir(file, { corrigida, cantos: true });
    } catch (err) {
      console.error('Recorte não abriu', err);
      toast('O recorte não abriu — a foto ficou inteira. Feche e abra o app e tente de novo.', 'err');
    }
    if (rec === false) {
      e.target.value = '';
      return;
    } // X: desistiu desta foto
    if (rec) file = new File([rec], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
    else if (corrigida) file = inteira; // "Foto inteira": a foto como a câmera tirou
  }

  ov.style.display = 'flex';
  $('ocr-progress').textContent = 'Lendo a nota…';

  const dados = { metodo_captura: 'foto' };
  let porIa = false;

  /* 14/10/2026: a IA é espera de REDE; a leitura do QR é CPU. Começam juntas (antes: QR primeiro, IA depois) */
  const leituraDaNota = _lerNota(file).catch(() => ({}));

  // 1) tenta ler o QR Code da própria foto (chave NFC-e)
  /* 23/11/2026: QR já lido na foto anterior (que saiu cortada): vem guardado de lá, sem decodificar de novo. Vale uma vez só. */
  let qrTxt = null;
  try {
    const prov = _qrProvisorio;
    _qrProvisorio = null;
    if (prov && Date.now() - prov.em < 10 * 60 * 1000) qrTxt = prov.txt;
    await _ensureJsQR().catch(() => {});
    if (!qrTxt) qrTxt = await _lerQRDeImagem(inteira);
    if (qrTxt) {
      let parsed = NFCE.fromScan(qrTxt);
      if (!parsed?.chave) {
        const m = _ehUrlNfse(qrTxt) ? null : qrTxt.replace(/\D/g, '').match(/\d{44}/);
        if (m) parsed = NFCE.parseChave44(m[0]);
      }
      if (parsed?.chave) {
        Object.assign(dados, parsed);
        _salvarUrlQR(parsed.chave, qrTxt);
      }
    }
  } catch (_) {}

  // 2) OCR do texto p/ preencher o que o QR não traz (valor, data, CNPJ, razão)
  try {
    $('ocr-progress').textContent = 'Lendo o texto da nota…';
    const r = await leituraDaNota;
    if (_cortadoBarra(r, dados.chave)) {
      ov.style.display = 'none';
      e.target.value = '';
      if (dados.chave && qrTxt) _qrProvisorio = { txt: qrTxt, em: Date.now() }; // guarda o QR já lido para a próxima foto
      await _avisarTextoCortado();
      lerFotoNota();
      return;
    } // 07/11/2026 (o QR desta foto já foi lido acima); 23/11/2026: volta para a câmera
    if (r?.qtd > 1) {
      // 20/11/2026: várias notas na mesma foto
      ov.style.display = 'none';
      if (await _variasNotasNaFoto(r)) {
        e.target.value = '';
        lerFotoNota();
        return;
      }
      ov.style.display = 'flex';
    }
    porIa = !!r._ia;
    dados.cnpj = dados.cnpj || r.cnpj || '';
    dados.valor = dados.valor || r.valor || '';
    dados.data = dados.data || r.data || hoje();
    dados.razao_social = dados.razao_social || r.razao_social || '';
    dados.chave = dados.chave || r.chave || '';
    dados.uf = dados.uf || r.uf || '';
    /* 26/11/2026: o "dia 01" que veio do QR não vence o dia que a leitura achou no mesmo mês */
    dados.data = SEFAZ.dataPelaChave(dados.chave, r.data, null, hoje()) || dados.data;
  } catch (_) {}

  ov.style.display = 'none';
  e.target.value = '';

  /* 14/10/2026: leitura PARCIAL também avisa o que faltou (cupom amassado: o valor vem, o CNPJ não). Antes só
     avisava quando NADA era lido, e a pessoa seguia sem notar o campo em branco. */
  const faltou = [];
  if (!dados.valor) faltou.push('o valor');
  if (!dados.cnpj && !dados.chave) faltou.push('o CNPJ');
  if (!dados.chave && !dados.cnpj && !dados.valor) {
    toast('Não consegui ler a nota. Tente uma foto mais nítida ou use "Manual".', 'err');
  } else if (faltou.length) {
    toast(
      `${porIa ? 'Preenchido pela IA, mas não' : 'Não'} consegui ler ${faltou.join(' nem ')}. Preencha à mão e confira o resto.`,
      'err',
      6000
    );
  } else if (porIa) {
    toast('Preenchido pela IA. Confira o valor, o CNPJ e a data.', 'ok');
  }

  // abre o formulário e ANEXA a foto (abrirFormNota zera fotoBlob, então setamos depois)
  await abrirFormNota(dados);
  fotoBlob = file;
  fotoOriginal = inteira; // "Ler QR da foto" procura na foto inteira
  fotoExt = _extDoArquivo(file);
  fotoURL = URL.createObjectURL(file);
  atualizarPreviewFoto(fotoURL);
}

/* ── Form Nota ───────────────────────────────────────────── */
let _dadosLancamentoPendentes = null;

function abrirSeletorTipoLancamento(dados = {}) {
  /* Veio de uma aba do hub (22/09/2026): o tipo já está escolhido, então o
     passo 1 é pulado. O aviso de sugestão passa a aparecer no passo 2. */
  if (!dados.tipo && _abaPreEscolhida) dados = { ...dados, tipo: _abaPreEscolhida };
  /* no CV a forma de pagamento já foi escolhida na tela anterior: pelo caminho do QR ela chega por aqui */
  if (!dados.pagamento && _pagamentoPreEscolhido) dados = { ...dados, pagamento: _pagamentoPreEscolhido };
  if (_faturamentoPreEscolhido) dados = { ...dados, ..._faturamentoPreEscolhido };
  _limparPreEscolhas();
  _dadosLancamentoPendentes = dados || {};
  const ov = $('tipo-lancamento-overlay');
  if (ov) ov.style.display = 'flex';
  _montarGradeDoSeletor();
  const dica2 = $('tipo-lancamento-dica2');
  if (dica2) dica2.textContent = '';
  /* Fornecedor conhecido (chave/CNPJ/nome): até 20/09 o app escolhia a aba
     sozinho e pulava o passo 1. Reunião de 21/09/2026: a escolha é SEMPRE
     manual — a sugestão vira só um aviso embaixo do título, e a pessoa toca
     em RDA ou RDM. (Na fase 3 entra o CV, conforme o regime do colaborador.) */
  const d = _dadosLancamentoPendentes;
  const dica = $('tipo-lancamento-dica');
  if (dica) dica.textContent = '';
  if (d.cnpj || d.chave || d.razao_social) {
    sugerirAba({ ...d, faturamento: d.pagamento === 'empresa' })
      .then((s) => {
        if (!s || _dadosLancamentoPendentes !== d) return; // já escolheu/fechou
        d._sugestao = s;
        /* aba já escolhida: só aproveita a categoria se a sugestão for da MESMA
         aba — senão um "Abastecimento" (RDM) entraria numa nota de RDA */
        if (!d._categoriaEscolhida && (!d.tipo || s.tipo === d.tipo)) d.subtipo = s.subtipo || d.subtipo; // cartão do C.V. tocado: fica o que a pessoa escolheu
        const txt = `Sugestão para este fornecedor: ${s.tipo}${s.tipo === 'RDM' && s.subtipo ? ' · ' + s.subtipo : ''} (${s.rotulo}). Você decide.`;
        if (dica) dica.textContent = txt;
        /* aba já escolhida e a sugestão aponta para a outra: avisa no passo 2 */
        const dv = $('tipo-lancamento-dica2');
        if (dv && d.tipo) dv.textContent = s.tipo === d.tipo ? '' : `⚠️ ${txt} Toque em "Trocar" se for o caso.`;
        /* sugestão da MESMA aba: completa a pílula (a categoria chegou depois) */
        const pill = $('tipo-lancamento-passo2-aba');
        if (pill && d.tipo && s.tipo === d.tipo) {
          pill.textContent = `${d.tipo} · ${s.subtipo && d.tipo === 'RDM' ? s.subtipo + ' · ' : ''}sugerido: ${s.rotulo}`;
        }
      })
      .catch(() => {});
  }
  if (d.tipo) selecionarTipoLancamento(d.tipo); // pula o passo 1
}

function fecharSeletorTipoLancamento() {
  const ov = $('tipo-lancamento-overlay');
  if (ov) ov.style.display = 'none';
  const p1 = $('tipo-lancamento-passo1'),
    p2 = $('tipo-lancamento-passo2');
  if (p1) p1.style.display = '';
  if (p2) p2.style.display = 'none';
  const t = $('tipo-lancamento-titulo');
  if (t) t.textContent = 'Selecione a aba para iniciar o lançamento';
  _dadosLancamentoPendentes = null;
}

/* Grade do passo 1: quatro categorias no regime de cartão, as duas abas nos
   demais (24/09/2026). */
function _montarGradeDoSeletor() {
  const cv = $('tipo-lancamento-grid-cv'),
    abas = $('tipo-lancamento-grid-abas');
  if (!cv || !abas) return;
  const ehCv = _usaCartaoDe(_dadosLancamentoPendentes?.user_id);
  cv.style.display = ehCv ? '' : 'none';
  abas.style.display = ehCv ? 'none' : '';
  const titulo = $('tipo-lancamento-passo1')?.querySelector('p');
  if (titulo) {
    titulo.textContent = ehCv
      ? 'Escolha a categoria da despesa. É por ela que a nota entra na planilha.'
      : 'Escolha com atenção a aba correta antes de preencher a nota. Isso evita lançar a despesa na aba errada.';
  }
  if (!ehCv) return;
  /* refeita a cada abertura: o cartão da locação depende de a nota ser de Faturamento */
  const cats = _dadosLancamentoPendentes?.pagamento === 'empresa' ? CATEGORIAS_TODAS : CATEGORIAS_LANCAMENTO;
  cv.innerHTML = cats
    .map((c) => _cartaoCategoriaHTML(c, c === CATEGORIA_IMPOSTOS ? '_gradeDeImpostos()' : null))
    .join('');
}

function _cartaoCategoriaHTML(c, acao = null, titulo = c.nome) {
  return `
    <button class="tipo-lancamento-card tipo-lancamento-card-${c.tipo.toLowerCase()}"
            onclick="${acao || `selecionarTipoLancamento('${c.tipo}', ${c.subtipo ? "'" + c.subtipo + "'" : 'null'})`}">
      <div class="tipo-lancamento-icon">${c.ico}</div>
      <div class="tipo-lancamento-title">${esc(titulo)}</div>
      <div class="tipo-lancamento-subtitle">${esc(c.sub)}</div>
    </button>`;
}

/* Cartão Impostos: a mesma grade passa a mostrar os seis impostos, com Voltar para as categorias. */
function _gradeDeImpostos() {
  const cv = $('tipo-lancamento-grid-cv');
  if (!cv) return;
  const voltar = { ico: '↩️', nome: 'Voltar', tipo: 'RDM', sub: 'Outra categoria.' };
  cv.innerHTML =
    CATEGORIAS_IMPOSTO.map((c) => _cartaoCategoriaHTML(c, null, c.curto)).join('') +
    _cartaoCategoriaHTML(voltar, '_montarGradeDoSeletor()');
  const titulo = $('tipo-lancamento-passo1')?.querySelector('p');
  if (titulo) titulo.textContent = 'Qual imposto?';
}

function selecionarTipoLancamento(tipo, subtipo = null) {
  /* MESMO objeto de _dadosLancamentoPendentes (22/09/2026): a consulta de
     sugestão do fornecedor compara por identidade para saber se ainda vale.
     Com a aba já escolhida na tela de Despesas, a escolha acontece no mesmo
     instante da abertura — uma cópia aqui descartaria a sugestão que ainda
     está a caminho, e o aviso "a sugestão é a outra aba" nunca apareceria. */
  const dados = Object.assign(_dadosLancamentoPendentes || {}, { tipo, _tipoSelecionado: true });
  if (subtipo) {
    dados.subtipo = subtipo;
    dados._categoriaEscolhida = true;
  } // regime CV: a categoria vem junto (24/09/2026) e é escolha da pessoa
  /* Lançamento MANUAL: em vez de abrir o formulário vazio, pergunta já o
     comprovante (pedido em 16/09/2026). O anexo é obrigatório de qualquer
     jeito, e a câmera só abre em gesto do usuário — por isso um toque a mais
     aqui, e não um "abrir sozinho" que o celular bloquearia. */
  if (dados._manual) {
    _dadosLancamentoPendentes = dados;
    if (dados._direitoParaFoto) {
      lancarManualComAnexo('foto', { automatico: true });
      return;
    } // QR/chave já lidos: foto direto
    const pill = $('tipo-lancamento-passo2-aba');
    const s = dados._sugestao;
    if (pill) {
      pill.textContent =
        tipo +
        (s && s.tipo === tipo ? ` · ${s.subtipo && tipo === 'RDM' ? s.subtipo + ' · ' : ''}sugerido: ${s.rotulo}` : '');
      pill.className = `nota-aba-pill ${tipo === 'RDA' ? 'rda' : 'rdm'}`;
    }
    const trocar = $('tipo-lancamento-trocar');
    if (trocar) trocar.style.display = '';
    $('tipo-lancamento-passo1').style.display = 'none';
    $('tipo-lancamento-passo2').style.display = '';
    const t = $('tipo-lancamento-titulo');
    if (t) t.textContent = 'Comprovante da nota';
    return;
  }
  fecharSeletorTipoLancamento();
  abrirFormNota(dados);
}

/* Passo 2 do manual: abre o formulário e, no MESMO gesto, a câmera ou o
   seletor de arquivo. abrirFormNota preenche os campos de forma síncrona
   antes de qualquer await, então o input já está dentro do formulário certo
   quando o onchange chegar. */
let _formEsperandoLeitura = false; // formulário montado mas escondido até o OCR acabar
function voltarEscolhaAba() {
  const d2 = $('tipo-lancamento-dica2');
  if (d2) d2.textContent = '';
  $('tipo-lancamento-passo2').style.display = 'none';
  $('tipo-lancamento-passo1').style.display = '';
  const t = $('tipo-lancamento-titulo');
  if (t) t.textContent = 'Selecione a aba para iniciar o lançamento';
  if (_dadosLancamentoPendentes) {
    delete _dadosLancamentoPendentes._sugestao;
    delete _dadosLancamentoPendentes.subtipo;
    delete _dadosLancamentoPendentes._categoriaEscolhida;
  }
}
/* 20/11/2026 (pedido do Paulo): do passo 2 do lançamento comum, várias notas de uma vez com a aba já escolhida */
function lancarVariasNotas() {
  const dados = { ...(_dadosLancamentoPendentes || {}) };
  fecharSeletorTipoLancamento();
  LoteNotas.abrir(dados);
}
function lancarManualComAnexo(modo, opts = {}) {
  const dados = { ...(_dadosLancamentoPendentes || {}) };
  delete dados._manual;
  delete dados._sugestao;
  delete dados._direitoParaFoto;
  fecharSeletorTipoLancamento();
  abrirFormNota(dados); // parte síncrona: campos preenchidos e overlay aberto
  if (modo === 'foto' || modo === 'arquivo') {
    /* Foto ANTES do formulário: a pessoa só vê a tela depois que QR/OCR
       leram o que dava (valor, CNPJ, número…) — menos digitação. Se cancelar
       a câmera, o formulário aparece do mesmo jeito (evento cancel). */
    _formEsperandoLeitura = true;
    $('nota-form-overlay').style.display = 'none';
    if (modo === 'foto') {
      abrirCameraNota(_mostrarFormAposLeitura, { automatico: !!opts.automatico });
      return;
    }
    const inp = $('f-arq-nota');
    inp?.addEventListener('cancel', _mostrarFormAposLeitura, { once: true });
    inp?.click();
  } else {
    _pedirFotoPasso2();
  }
}
/* ── Câmera: qualidade máxima, flash (lanterna) e foto nítida (14/10/2026) ──────────────────────────
   Pedido do campo: foto à noite ou em lugar escuro, e celulares que "seguram" a qualidade da câmera deixavam a nota
   borrada. Aqui, para cada câmera aberta (nota e leitor de QR):
   · foco, exposição e balanço de branco CONTÍNUOS (o que o aparelho declarar) e a MAIOR resolução da câmera;
   · lanterna (torch) quando o aparelho expõe — no Android/Chrome; o iPhone não deixa o site ligar a lanterna;
   · na hora do disparo, foto na resolução máxima do sensor (ImageCapture) e checagem de nitidez: se saiu borrada, o
     app oferece tirar de novo antes de seguir.
   Tudo é "o que o aparelho declarar": sem a capacidade, a parte some e o resto segue como antes. */
const _camEstado = new WeakMap(); // track → { torch, zoom }

function _capsDaCamera(track) {
  try {
    return track && track.getCapabilities ? track.getCapabilities() : {};
  } catch (_) {
    return {};
  }
}

/* Aplica TUDO de uma vez: foco, lanterna e zoom saem juntos, sempre com o estado completo. ATENÇÃO: no Chrome/Android
   uma propriedade OMITIDA em applyConstraints não volta ao padrão (a lanterna ligada continua ligada) — por isso a
   lanterna vai SEMPRE com torch:true ou torch:false explícito. O estado só é guardado se o aparelho aceitou. */
async function _aplicarCamera(track, mudanca = {}) {
  if (!track || track.readyState === 'ended') return false;
  const est = { ...(_camEstado.get(track) || { torch: false, zoom: undefined }), ...mudanca };
  const caps = _capsDaCamera(track);
  const tem = (k, v) => Array.isArray(caps[k]) && caps[k].includes(v);
  const adv = [];
  if (tem('focusMode', 'continuous')) adv.push({ focusMode: 'continuous' });
  if (tem('exposureMode', 'continuous')) adv.push({ exposureMode: 'continuous' });
  if (tem('whiteBalanceMode', 'continuous')) adv.push({ whiteBalanceMode: 'continuous' });
  if (caps.torch) adv.push({ torch: !!est.torch });
  if (est.zoom !== undefined && caps.zoom) adv.push({ zoom: est.zoom });
  const c = { advanced: adv };
  /* resolução: a maior que a câmera declara (alguns celulares abrem em 720p e só entregam mais se pedirem) */
  if (!est.semResolucao && caps.width?.max && caps.height?.max) {
    const v = _videoFoto();
    c.width = { ideal: Math.min(caps.width.max, v.width.ideal) };
    c.height = { ideal: Math.min(caps.height.max, v.height.ideal) };
    c.aspectRatio = v.aspectRatio;
  }
  try {
    await track.applyConstraints(c);
    _camEstado.set(track, est);
    return true;
  } catch (_) {
    /* a combinação foi recusada: tenta só o essencial (foco + lanterna), sem resolução */
    try {
      await track.applyConstraints({ advanced: adv });
      _camEstado.set(track, est);
      return true;
    } catch (_2) {
      return false;
    }
  }
}

function _temLanterna(track) {
  return !!_capsDaCamera(track).torch;
}

/* Foco num ponto da imagem (0..1), 04/11/2026: com foco só contínuo o celular escolhia sozinho, às vezes o fundo. Só no
   Android/Chrome; o Safari não deixa o site mexer no foco e devolve false. */
async function _focarCamera(track, x = 0.5, y = 0.5) {
  if (!track || track.readyState === 'ended') return false;
  const modos = _capsDaCamera(track).focusMode;
  const adv = [];
  if (navigator.mediaDevices?.getSupportedConstraints?.().pointsOfInterest) adv.push({ pointsOfInterest: [{ x, y }] });
  if (Array.isArray(modos) && modos.includes('single-shot')) adv.push({ focusMode: 'single-shot' });
  if (!adv.length) return false;
  try {
    await track.applyConstraints({ advanced: adv });
    return true;
  } catch (_) {
    return false;
  }
}

/* Brilho médio (0–255) do que a câmera está vendo agora: poucos pixels bastam. */
function _brilhoDoVideo(video) {
  try {
    if (!video?.videoWidth) return null;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(video, 0, 0, 32, 32);
    const d = cx.getImageData(0, 0, 32, 32).data;
    let soma = 0;
    for (let i = 0; i < d.length; i += 4) soma += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    return soma / (d.length / 4);
  } catch (_) {
    return null;
  }
}

/* Nitidez da foto. Até 20/11/2026 era a variância do laplaciano da foto INTEIRA, e ela mede contraste junto com foco:
   cupom térmico desbotado, nítido, dava ~45 (abaixo do limite 50) e virava "A foto saiu borrada", enquanto texto escuro
   realmente borrado passava (relato do Cleiton: "tirou a foto e voltou para a câmera sem salvar"). Agora: a foto reduzida
   é dividida em blocos de 16 px; em cada bloco com conteúdo (papel liso e mesa ficam de fora) a variância do laplaciano
   é DIVIDIDA pela variância do brilho do próprio bloco — some o contraste, fica a nitidez das bordas — e vale o percentil
   90 (o texto mais nítido da foto). Medido com cupom sintético e ruído: nítido ~6,5 a 7,3 (escuro ou desbotado), borrão
   de 1 px ~3,7, de 2 px ~1,1 a 1,6, de 3 px ~0,4 a 1,2. null = não deu para medir (nunca barra a foto). */
const _NITIDEZ_MIN = 1.0;
async function _nitidezDaFoto(blob) {
  let url;
  try {
    url = URL.createObjectURL(blob);
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('img'));
      i.src = url;
    });
    const L = 640,
      k = Math.min(1, L / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(8, Math.round(img.naturalWidth * k)),
      h = Math.max(8, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0, w, h);
    const d = cx.getImageData(0, 0, w, h).data;
    const g = new Float32Array(w * h);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    const T = 16,
      razoes = [];
    for (let ty = 1; ty + T < h; ty += T)
      for (let tx = 1; tx + T < w; tx += T) {
        let s = 0,
          s2 = 0,
          a = 0,
          a2 = 0,
          n = 0;
        for (let y = ty; y < ty + T; y++)
          for (let x = tx; x < tx + T; x++) {
            const i = y * w + x,
              v = g[i];
            const lap = 4 * v - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
            s += lap;
            s2 += lap * lap;
            a += v;
            a2 += v * v;
            n++;
          }
        const varBrilho = a2 / n - (a / n) ** 2;
        if (varBrilho < 20) continue; // bloco sem conteúdo: papel liso, mesa, fundo
        razoes.push((s2 / n - (s / n) ** 2) / varBrilho);
      }
    if (razoes.length < 4) return null;
    razoes.sort((x, y) => x - y);
    return razoes[Math.floor(razoes.length * 0.9)];
  } catch (_) {
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

/* ── Câmera da nota DENTRO do app (06/10/2026) ──────────────
   Relato do campo: na RDA, depois de ler o QR, ao tirar a foto da nota o
   app fechava e reiniciava. Era a câmera do SISTEMA (input capture): ela
   joga o app para segundo plano e o Android, sem memória, mata a página;
   ao voltar, o app recarrega e a nota em andamento se perde. Aqui a foto é
   tirada pelo próprio app (mesma câmera do leitor de QR), sem sair dele.
   Sem getUserMedia ou com erro, cai na câmera do sistema como antes. */
let _camNotaStream = null;
let _camNotaAoCancelar = null;
let _camNotaFlash = 'auto'; // 'auto' | 'ligado' | 'desligado' (lembrado entre as fotos)
let _camNotaLuzTimer = null;
let _camNotaSeq = 0; // número da abertura: fechar enquanto abre invalida a câmera que ainda está chegando
let _camNotaFlashSeq = 0; // idem para o flash (toques rápidos no botão não deixam temporizador órfão)
try {
  const f = localStorage.getItem('cam_flash');
  if (['auto', 'ligado', 'desligado'].includes(f)) _camNotaFlash = f;
} catch (_) {}
/* Scanner de documento (19/10/2026): contorno ao vivo, disparo quando a nota para de mexer e página endireitada.
   Liga/desliga num botão e lembra a escolha. Tudo em js/scanner.js; sem ele (ou com qualquer erro) a câmera é a de sempre. */
let _camNotaScanner = null; // controle devolvido por Scanner.aoVivo
let _camNotaScannerOn = true;
let _camNotaDicaScanner = false; // a dica atual é do scanner (pode ser trocada por ele; a do flash/escuro não)
try {
  if (localStorage.getItem('cam_scanner') === 'off') _camNotaScannerOn = false;
} catch (_) {}
const _DICA_CAMERA_NOTA = 'Enquadre a nota inteira e toque no botão';
let _fotoAntesDoScanner = null; // a foto como a câmera tirou, quando o scanner a endireitou (recurso do "Foto inteira")
/* Outra tela usando esta câmera (KM, 03/11/2026). Opções de cada abertura: aoFoto(file) recebe a foto no lugar do fluxo da
   nota (sem contorno de documento, sem medir papel em branco nem borrão de texto); dica; ladoMax, teto da foto em pixels
   (o odômetro não precisa de 12 MP e cada megapixel é memória num celular fraco); inputReserva, id do input da câmera do sistema. */
let _camNotaOpts = {};
/* 20/11/2026 (lançamento de várias notas): sequencia = a câmera fica aberta depois de cada foto, com "✔ Concluir (N)".
   O contorno automático só tira a próxima depois que a nota anterior saiu da tela (_camSeqEsperaTroca): sem isso ele
   fotografava de novo a mesma nota, que ainda estava parada na frente da câmera. */
let _camSeqN = 0,
  _camSeqEsperaTroca = false,
  _camSeqViuParado = false,
  _camSeqMexeuEm = 0;
function _pintarConcluirSeq() {
  const b = $('cam-nota-concluir');
  if (b) b.textContent = _camSeqN ? `✔ Concluir (${_camSeqN})` : '✔ Concluir';
}
function concluirCameraSequencia() {
  const cb = _camNotaOpts.aoConcluir;
  _camNotaAoCancelar = null;
  _pararCameraNota();
  if (typeof cb === 'function') cb(_camSeqN);
}
const _dicaCamera = () => _camNotaOpts.dica || _DICA_CAMERA_NOTA;
let _camNotaPontoFoco = null; // ponto tocado na prévia: { x, y, em }; vale por alguns segundos, depois volta ao centro
const _FOCO_TOQUE_MS = 6000;
/* toque na prévia foca ali. A prévia é contain: o ponto é medido sobre a imagem, sem as faixas pretas. */
async function focarCameraNoToque(ev) {
  const v = $('cam-nota-video'),
    track = _camNotaStream?.getVideoTracks()[0];
  if (!v?.videoWidth || !track) return;
  const r = v.getBoundingClientRect(),
    k = Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
  const iw = v.videoWidth * k,
    ih = v.videoHeight * k,
    ox = (r.width - iw) / 2,
    oy = (r.height - ih) / 2;
  const px = ev.clientX - r.left,
    py = ev.clientY - r.top;
  const x = (px - ox) / iw,
    y = (py - oy) / ih;
  if (x < 0 || y < 0 || x > 1 || y > 1) return; // tocou na faixa preta
  if (!(await _focarCamera(track, x, y))) return;
  _camNotaPontoFoco = { x, y, em: Date.now() };
  const anel = $('cam-nota-foco');
  if (anel) {
    anel.style.left = px + 'px';
    anel.style.top = py + 'px';
    anel.style.display = 'block';
    setTimeout(() => {
      anel.style.display = 'none';
    }, 900);
  }
}
/* `automatico`: aberta SEM toque da pessoa (logo depois do QR). O celular bloqueia o clique do seletor de câmera do
   sistema fora de um gesto, então aqui, se a câmera do app não abrir, o formulário aparece com o PASSO 2 destacado. */
function _semCameraNoAutomatico() {
  const cb = _camNotaAoCancelar;
  _camNotaAoCancelar = null;
  _pararCameraNota();
  if (cb) cb();
}
/* Vídeo 4:3, a proporção do sensor e da foto: em 16:9 a foto saía com mais imagem que a prévia. Sem ImageCapture (iPhone), a
   foto É o quadro do vídeo e precisa da resolução alta; com ele, a prévia não precisa pesar. */
function _videoFoto() {
  const w = typeof ImageCapture === 'undefined' ? 3840 : 2560;
  return { width: { ideal: w }, height: { ideal: (w * 3) / 4 }, aspectRatio: { ideal: 4 / 3 } };
}
async function abrirCameraNota(aoCancelar, opts = {}) {
  _camNotaAoCancelar = typeof aoCancelar === 'function' ? aoCancelar : null;
  _camNotaOpts = opts;
  _camNotaPontoFoco = null;
  const automatico = !!opts.automatico;
  if (!navigator.mediaDevices?.getUserMedia) {
    if (automatico) _semCameraNoAutomatico();
    else cameraNotaDoSistema();
    return;
  }
  const ov = $('cam-nota-overlay');
  const video = $('cam-nota-video');
  const btn = $('cam-nota-disparo');
  const seq = ++_camNotaSeq;
  ov.style.display = 'flex';
  document.body.classList.add('camera-aberta'); // as faixas "Instalar o app" e "Versão nova" cobriam o botão de tirar a foto
  _armarNav(); // o "voltar" do celular fecha a câmera mesmo aberta a partir do Início
  if (btn) btn.disabled = true;
  {
    const bf = $('cam-nota-flash');
    if (bf) bf.style.display = 'none';
  } // só reaparece quando a câmera disser que tem lanterna
  {
    const ba = $('cam-nota-anexar');
    if (ba) ba.style.display = opts.aoFoto ? 'none' : '';
  } // anexar arquivo é só da nota
  {
    const bs = $('cam-nota-auto');
    if (bs) bs.style.display = 'none';
  } // só reaparece na nota, quando a câmera abrir
  _camSeqN = 0;
  _camSeqEsperaTroca = false;
  {
    const bc = $('cam-nota-concluir');
    if (bc) bc.style.display = opts.sequencia ? '' : 'none';
    _pintarConcluirSeq();
  }
  {
    const d = $('cam-nota-dica');
    if (d) d.textContent = _dicaCamera();
  }
  try {
    const pedir = () =>
      navigator.mediaDevices
        .getUserMedia({
          video: { facingMode: { ideal: 'environment' }, ..._videoFoto() },
        })
        .catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }));
    let aberta;
    try {
      aberta = await pedir();
    } catch (e) {
      if (!automatico && !opts.aoFoto) throw e;
      await new Promise((r) => setTimeout(r, 400)); // a câmera do leitor de QR acabou de ser solta: dá um instante e tenta de novo
      if (seq !== _camNotaSeq) return; // fechou nesse meio tempo
      aberta = await pedir();
    }
    /* fechou (ou fechou e abriu de novo) enquanto esta câmera abria: ela chegou atrasada, é desta abertura que já passou — para */
    if (seq !== _camNotaSeq || ov.style.display !== 'flex') {
      aberta.getTracks().forEach((t) => t.stop());
      return;
    }
    _camNotaStream = aberta;
    video.srcObject = _camNotaStream;
    await video.play().catch(() => {});
    if (btn) btn.disabled = false;
    _iniciarFlashNota();
    _iniciarScannerNota();
  } catch (e) {
    console.warn('câmera interna da nota:', e);
    if (automatico) _semCameraNoAutomatico();
    else cameraNotaDoSistema();
  }
}
/* PDF, XML ou imagem já no aparelho, no lugar da foto (NFS-e costuma vir em PDF). Parte de um toque, então o seletor
   de arquivo abre normalmente; cancelar o seletor mostra o formulário, como em "Anexar arquivo". */
function anexarArquivoNoLugarDaFoto() {
  _camNotaAoCancelar = null;
  _pararCameraNota();
  const inp = $('f-arq-nota');
  inp?.addEventListener('cancel', _mostrarFormAposLeitura, { once: true });
  inp?.click();
}
/* Flash da câmera da nota: Automático (acende sozinho no escuro), Ligado ou Desligado. Só aparece onde o aparelho
   deixa o site ligar a lanterna (Android/Chrome). */
function _rotuloFlashNota() {
  return (
    '🔦 Flash: ' + ({ auto: 'Automático', ligado: 'Ligado', desligado: 'Desligado' }[_camNotaFlash] || 'Automático')
  );
}
async function _iniciarFlashNota() {
  const vez = ++_camNotaFlashSeq; // chamadas sobrepostas: só a última vale
  clearInterval(_camNotaLuzTimer);
  const track = _camNotaStream?.getVideoTracks()[0];
  const btn = $('cam-nota-flash');
  const dica = $('cam-nota-dica');
  if (dica) dica.textContent = _dicaCamera(); // aviso de "escuro" de uma sessão anterior não fica
  if (!track) return;
  await _aplicarCamera(track, { torch: _camNotaFlash === 'ligado' });
  if (vez !== _camNotaFlashSeq || _camNotaStream?.getVideoTracks()[0] !== track) return; // fechou/trocou durante a espera
  const temLanterna = _temLanterna(track);
  if (btn) {
    btn.style.display = temLanterna ? '' : 'none';
    btn.textContent = _rotuloFlashNota();
  }
  if (_camNotaFlash !== 'auto') return;
  /* Automático: depois de a câmera acertar a exposição, se está escuro acende (e não apaga sozinho — apagar mudaria o
     brilho medido e ficaria piscando). Sem lanterna, só avisa. */
  let medidas = 0;
  const timer = setInterval(() => {
    const t = _camNotaStream?.getVideoTracks()[0];
    if (vez !== _camNotaFlashSeq || !t || t !== track) {
      clearInterval(timer);
      return;
    }
    medidas++;
    if (medidas < 2) return; // 1ª medida: a exposição ainda está se ajustando
    const b = _brilhoDoVideo($('cam-nota-video'));
    if (b !== null && b < 55) {
      if (temLanterna) {
        _aplicarCamera(track, { torch: true });
        if (dica) dica.textContent = 'Está escuro: flash ligado. ' + _dicaCamera();
      } else if (dica)
        dica.textContent = 'Pouca luz: procure um lugar mais claro ou use a câmera do celular (com flash)';
    }
    if (temLanterna ? _camEstado.get(track)?.torch || medidas >= 8 : medidas >= 8) clearInterval(timer);
  }, 600);
  _camNotaLuzTimer = timer;
}
async function alternarFlashNota() {
  _camNotaFlash = _camNotaFlash === 'auto' ? 'ligado' : _camNotaFlash === 'ligado' ? 'desligado' : 'auto';
  try {
    localStorage.setItem('cam_flash', _camNotaFlash);
  } catch (_) {}
  const dica = $('cam-nota-dica');
  if (dica) dica.textContent = _dicaCamera();
  await _iniciarFlashNota();
}
/* Scanner de documento: contorno azul sobre a nota, verde quando firme; parada a nota, a foto é tirada sozinha. */
function _iniciarScannerNota() {
  _pararScannerNota();
  const bt = $('cam-nota-auto');
  if (typeof Scanner === 'undefined' || (_camNotaOpts.aoFoto && !_camNotaOpts.scanner)) {
    if (bt) bt.style.display = 'none';
    return;
  }
  if (bt) {
    bt.style.display = '';
    bt.textContent = '📐 Contorno automático: ' + (_camNotaScannerOn ? 'ligado' : 'desligado');
  }
  if (!_camNotaScannerOn) return;
  const video = $('cam-nota-video'),
    guia = $('cam-nota-guia'),
    stream = _camNotaStream;
  if (!video || !guia) return;
  const dica = $('cam-nota-dica');
  const texto = {
    achou: 'Nota encontrada — segure firme',
    parado: 'Segure firme… tirando a foto',
    cortada: 'Afaste um pouco: a nota passa da borda da tela',
  };
  _camNotaScanner = Scanner.aoVivo(video, guia, {
    automatico: true,
    aoEstado: (e) => {
      /* libera o automático quando a nota anterior sai da tela (procura/cortada) OU quando o contorno, que estava parado
         sobre ela, volta a se mexer (parado → achou): é a troca feita no mesmo lugar, sem a mesa aparecer vazia (21/11/2026,
         "a câmera fica travando" — esperava a mesa vazia e não tirava a próxima) */
      if (_camSeqEsperaTroca) {
        const soltar = () => {
          _camSeqEsperaTroca = false;
          _camSeqViuParado = false;
          _camSeqMexeuEm = 0;
        };
        if (e === 'procura' || e === 'cortada')
          soltar(); // a nota saiu da tela
        else if (e === 'achou') {
          if (_camSeqViuParado) _camSeqMexeuEm = Date.now();
        } // parado → mexeu
        else if (e === 'parado') {
          /* mexeu por quase 1 s e parou de novo: foi troca de nota. Tremida curta da mão não conta (não repete a mesma nota) */
          if (_camSeqMexeuEm && Date.now() - _camSeqMexeuEm >= 900) soltar();
          else {
            _camSeqViuParado = true;
            _camSeqMexeuEm = 0;
          }
        }
      }
      if (_camSeqEsperaTroca) return; // mantém "Foto N guardada — troque pela próxima nota"
      if (!dica || _camNotaStream !== stream) return;
      if (texto[e]) {
        dica.textContent = texto[e];
        _camNotaDicaScanner = true;
      } else if (_camNotaDicaScanner) {
        dica.textContent = _DICA_CAMERA_NOTA;
        _camNotaDicaScanner = false;
      }
    },
    aoEstabilizar: () => {
      if (_camSeqEsperaTroca) {
        _camNotaScanner?.rearmar?.();
        return;
      } // ainda é a mesma nota da última foto: não gasta o disparo
      const b = $('cam-nota-disparo');
      if (_camNotaStream === stream && b && !b.disabled) dispararCameraNota();
    },
  });
}
function _pararScannerNota() {
  if (_camNotaScanner) {
    try {
      _camNotaScanner.parar();
    } catch (_) {}
    _camNotaScanner = null;
  }
  _camNotaDicaScanner = false;
}
function alternarScannerNota() {
  _camNotaScannerOn = !_camNotaScannerOn;
  try {
    localStorage.setItem('cam_scanner', _camNotaScannerOn ? 'on' : 'off');
  } catch (_) {}
  const dica = $('cam-nota-dica');
  if (dica) dica.textContent = _DICA_CAMERA_NOTA;
  _iniciarScannerNota();
}
function _pararCameraNota() {
  _camNotaSeq++;
  _camNotaFlashSeq++; // invalida abertura e flash que ainda estejam a caminho
  _pararScannerNota();
  clearInterval(_camNotaLuzTimer);
  _camNotaStream?.getTracks().forEach((t) => t.stop()); // parar a câmera apaga a lanterna
  _camNotaStream = null;
  const video = $('cam-nota-video');
  if (video) video.srcObject = null;
  const ov = $('cam-nota-overlay');
  if (ov) ov.style.display = 'none';
  document.body.classList.remove('camera-aberta');
}
function fecharCameraNota(cancelou) {
  if (cancelou) _qrProvisorio = null; // desistiu: o QR guardado não vale para outra nota
  _pararCameraNota();
  const cb = _camNotaAoCancelar;
  _camNotaAoCancelar = null;
  if (cancelou && cb) cb();
}
/* Reserva: abre a câmera do sistema (o comportamento antigo).
   20/11/2026 (relato do Cleiton, Nota pelo QR Code no Android): a câmera do celular às vezes volta SEM entregar a foto ao
   app (falta de memória). O app tratava como "cancelou" e voltava a pedir a foto, calado — parecia que tirou e não salvou.
   Agora avisa. Quem cancelou de propósito vê o mesmo aviso, que serve igual. */
function _avisoFotoNaoChegou() {
  toast(
    '📷 A foto não chegou ao app — a câmera do celular às vezes não devolve a foto. Tente de novo pela câmera do app.',
    'err',
    7000
  );
}
function cameraNotaDoSistema() {
  const cb = _camNotaAoCancelar;
  _camNotaAoCancelar = null;
  _pararCameraNota();
  const inp = $(_camNotaOpts.inputReserva || 'f-foto-nota');
  if (inp) {
    const semFoto = () => {
      inp.removeEventListener('change', chegou);
      _avisoFotoNaoChegou();
      if (cb) cb();
    };
    const chegou = () => inp.removeEventListener('cancel', semFoto); // a foto veio: o aviso não vale para a próxima vez
    inp.addEventListener('cancel', semFoto, { once: true });
    inp.addEventListener('change', chegou, { once: true });
  }
  inp?.click();
}
async function dispararCameraNota() {
  const video = $('cam-nota-video');
  const btn = $('cam-nota-disparo');
  const stream = _camNotaStream;
  const track = stream?.getVideoTracks()[0];
  if (!track || !video?.videoWidth) return;
  if (btn) btn.disabled = true;
  let blob = null;
  /* Foto na resolução cheia do sensor quando o navegador deixa (Chrome no Android); senão, o quadro do vídeo.
     14/10/2026: pede a MAIOR resolução que a câmera declara e respeita o flash escolhido; uma pausa curta antes do
     disparo deixa o foco e o tremor da mão assentarem (foto mexida era o borrão mais comum). */
  try {
    if (typeof ImageCapture !== 'undefined') {
      /* foca de novo no ponto tocado (ou no centro, onde a pessoa pôs a nota) logo antes do disparo */
      const p =
        _camNotaPontoFoco && Date.now() - _camNotaPontoFoco.em < _FOCO_TOQUE_MS
          ? _camNotaPontoFoco
          : { x: 0.5, y: 0.5 };
      const focou = await _focarCamera(track, p.x, p.y);
      await new Promise((r) => setTimeout(r, focou ? 600 : 250));
      const ic = new ImageCapture(track);
      let opcoes = {};
      try {
        const pc = await Promise.race([ic.getPhotoCapabilities(), new Promise((r) => setTimeout(() => r(null), 1500))]);
        if (pc?.imageWidth?.max && pc?.imageHeight?.max) {
          const mw = pc.imageWidth.max,
            mh = pc.imageHeight.max,
            k = Math.min(1, 4096 / Math.max(mw, mh)); // texto de nota ganha pouco acima de ~12 MP
          opcoes.imageWidth = Math.round(mw * k);
          opcoes.imageHeight = Math.round(mh * k);
        }
        const luz = pc?.fillLightMode;
        if (Array.isArray(luz)) {
          const torchLigada = !!_camEstado.get(track)?.torch; // a lanterna já ilumina: não dispara outro flash
          if (_camNotaFlash === 'desligado' || torchLigada) {
            if (luz.includes('off')) opcoes.fillLightMode = 'off';
          } else if (_camNotaFlash === 'ligado' && luz.includes('flash')) opcoes.fillLightMode = 'flash';
          else if (_camNotaFlash === 'auto' && luz.includes('auto')) opcoes.fillLightMode = 'auto';
        }
      } catch (_) {
        opcoes = {};
      }
      const tirar = async (o) => Promise.race([ic.takePhoto(o), new Promise((r) => setTimeout(() => r(null), 9000))]); // celular que trava no takePhoto
      let rejeitou = false;
      try {
        blob = await tirar(opcoes);
      } catch (_) {
        blob = null;
        rejeitou = true;
      }
      /* opção recusada (rejeitou): repete sem opções. Se só demorou (travou 9 s), NÃO repete — vai direto ao quadro do vídeo */
      if (!blob && rejeitou && Object.keys(opcoes).length) {
        try {
          blob = await tirar(undefined);
        } catch (_) {
          blob = null;
        }
      }
    }
  } catch (_) {
    blob = null;
  }
  if (_camNotaStream !== stream) return; // cancelou (✕ / "câmera do celular") durante o disparo: não segue
  if (blob && blob.type !== 'image/jpeg') {
    // anexo da nota é sempre .jpg
    try {
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
    } catch (_) {
      blob = null;
    }
  }
  if (!blob) {
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
  }
  if (!blob) {
    if (btn) btn.disabled = false;
    _camNotaScanner?.liberar();
    toast('Não consegui tirar a foto. Tente de novo.', 'err');
    return;
  }
  if (_camNotaOpts.aoFoto && !_camNotaOpts.sequencia) {
    // foto de outra tela (KM): as conferências abaixo são de nota em papel
    _camNotaAoCancelar = null;
    _pararCameraNota();
    await _camNotaOpts.aoFoto(new File([blob], `foto-${Date.now()}.jpg`, { type: 'image/jpeg' }));
    return;
  }
  /* foto EM BRANCO (21/10/2026)? Papel liso, sem nenhum dado de nota: não segue (nem com "usar assim mesmo"). Vem ANTES do
     aviso de borrão — papel liso também mede "sem nitidez", e a mensagem do borrão estaria errada. Com a câmera ainda aberta. */
  if (await _fotoEmBrancoBarrada(blob, null, 'camera')) {
    if (_camNotaStream !== stream) return; // cancelou durante o aviso
    if (btn) btn.disabled = false;
    _camNotaScanner?.liberar();
    return;
  }
  if (_camNotaStream !== stream) return; // cancelou enquanto media
  /* foto borrada? oferece tirar de novo AGORA, com a câmera ainda aberta (depois de fechar, ela não volta) */
  const nit = await _nitidezDaFoto(blob);
  if (_camNotaStream !== stream) return; // cancelou enquanto media a nitidez: sem diálogo, sem anexar
  if (nit !== null && nit < _NITIDEZ_MIN) {
    const denovo = await pedirConfirmacao({
      titulo: 'A foto saiu borrada',
      mensagem:
        'O texto da nota está sem nitidez. Segure o celular firme, deixe a câmera focar e tente de novo — com pouca luz, ligue o flash.',
      confirmar: 'Tirar de novo',
      cancelar: 'Usar assim mesmo',
    });
    if (denovo) {
      if (btn) btn.disabled = false;
      _camNotaScanner?.liberar();
      return;
    }
  }
  if (_camNotaOpts.sequencia) {
    // várias notas: guarda a foto e a câmera continua aberta para a próxima
    const f = new File([blob], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
    f.__brancaConferida = true;
    _camSeqN++;
    _camSeqEsperaTroca = true;
    _camSeqViuParado = false;
    _camSeqMexeuEm = 0;
    _pintarConcluirSeq();
    try {
      _camNotaOpts.aoFoto(f, { scanner: _camNotaScannerOn });
    } catch (_) {}
    const d = $('cam-nota-dica');
    if (d) {
      d.textContent = `📚 Foto ${_camSeqN} guardada — troque pela próxima nota`;
      _camNotaDicaScanner = true;
    }
    if (btn) btn.disabled = false;
    _camNotaScanner?.liberar();
    return;
  }
  _camNotaAoCancelar = null;
  _pararCameraNota();
  const file = new File([blob], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
  file.__brancaConferida = true; // já conferida logo acima: onFotoNotaChange não mede de novo
  await onFotoNotaChange({ target: { files: [file], value: '' } });
}
function _mostrarFormAposLeitura() {
  if (!_formEsperandoLeitura) return;
  _formEsperandoLeitura = false;
  const ov = $('nota-form-overlay');
  if (ov) ov.style.display = 'flex';
  if (!fotoBlob) _pedirFotoPasso2(); // cancelou a câmera: continua pedindo o anexo
}

/* 04/11/2026: versão do servidor que a pessoa estava vendo quando o formulário abriu. Se a correção da gestão chegar pelo
   pull com o formulário aberto, é esta base que faz o servidor recusar (409) em vez de sobrescrever a correção. */
let _baseFormNota = null;
async function abrirFormNota(dados = {}) {
  if (_ehContabilidade() && !dados.id) {
    toast('Contador corrige notas existentes; não lança nota nova', 'err');
    return;
  }
  if (!dados.id && !dados._tipoSelecionado && !dados._skipTipoSelector) {
    abrirSeletorTipoLancamento(dados);
    return;
  }
  window.LoteNotas?.formAberto(dados); // 20/11/2026: lançamento de várias notas — só a nota aberta pelo lote segue para a próxima
  fotoBlob = null;
  fotoOriginal = null;
  fotoURL = null;
  fotoExt = null;
  _setFotoRender(null);
  _fotoAntesDoScanner = null;
  _fotoAjustada = false;
  _temFotoOriginal = false;
  _limparPedirFoto(); // reseta destaque do Passo 2 a cada abertura
  const ov = $('nota-form-overlay');
  ov.style.display = 'flex';

  /* Faturamento sem colaborador (28/09/2026): nova (semColaborador explícito)
     ou edição de uma nota que já nasceu assim (id presente e user_id===null,
     nunca undefined — dados aqui é o registro de verdade, já com a chave). */
  _semColaboradorForcado = dados.semColaborador === true || (!!dados.id && dados.user_id === null);
  $('nf-id').value = dados.id || '';
  $('nf-btn-historico').style.display = dados.id ? '' : 'none'; // nota nova ainda não tem o que mostrar
  _baseFormNota = dados.id ? dados.server_updated_at || null : null;
  $('nf-owner-id').value = _semColaboradorForcado ? '' : dados.user_id || user?.id || '';
  $('nf-metodo').value = dados.metodo_captura || 'manual';
  $('nf-chave').value = dados.chave || dados.chave_nfce || '';
  $('nf-qr-url').value = dados.qr_url || '';
  $('nf-consumidor').value = (dados.consumidor || '').replace(new RegExp(String.fromCharCode(92) + 'D', 'g'), '');
  _docEscolhidoManual = false;
  $('nf-documento').value =
    dados.documento && DOC_LABEL[dados.documento]
      ? dados.documento
      : _semChaveNemQr($('nf-chave').value, $('nf-qr-url').value)
        ? 'outro'
        : '';
  $('nf-placa').value = dados.placa || '';
  $('nf-hora').value = _horaLimpa(dados.hora) || '';
  $('nf-portal').value = dados.portal_nfse || '';
  _ajustarRotulosDoDocumento();
  $('nf-numero').value = dados.numero || '';
  $('nf-serie').value = dados.serie || '';
  _ajustarBlocoDocumento();
  $('nf-uf').value = dados.uf || '';
  $('nf-tipo').value = dados.tipo || 'RDA';
  $('nf-subtipo').value = dados.subtipo || 'Abastecimento';
  /* Faturamento (25/09/2026): paga direto pela empresa, não passa pelo campo
     Pagamento (que é só cartão x carteira) — fica gravado à parte e prevalece
     na hora de salvar, não importa o regime de quem é a nota. */
  _pagamentoForcado = dados.pagamento === 'empresa' ? 'empresa' : null;
  _oferecerSoFaturamento(!!_pagamentoForcado || _ehSoFaturamento(dados.subtipo)); // Locação de Veículos e Contabilidade: só Faturamento
  $('nf-subtipo').value = dados.subtipo || 'Abastecimento';
  _ajustarRotulosDoDocumento(); // de novo, agora com a categoria certa: placa e link da NFS-e só no Pedágio
  /* Pagamento: só para colaborador CV (dono da nota); RDM/RDA não vê o campo */
  {
    const donoCV = _usaCartaoDe(dados.user_id);
    const g = $('nf-pagamento-group');
    if (g) g.style.display = donoCV && !_pagamentoForcado ? '' : 'none';
    _ajustarCamposDeCategoria();
    const p = $('nf-pagamento');
    if (p) p.value = dados.pagamento || 'cv';
    _ajustarNotaExtra(!!dados.nota_extra); // vem true, 1 ou '1' conforme a origem: nunca desmarcar em silêncio
  }
  _valorEditadoManual = false;
  _sugestaoPendente = null;
  _categoriaAntesDaAuto = null;
  _categoriaManual = !!dados.id || !!dados._categoriaEscolhida; // nota salva ou cartão do C.V.: a categoria não troca sozinha
  {
    const box = $('nota-aba-sugestao');
    if (box) box.style.display = 'none';
  }
  /* nota já com URL do QR e sem valor (ex.: importada antes do 141): busca o oficial */
  if (dados.qr_url && dados.chave_nfce && !(Number(dados.valor) > 0)) _sefazPorQr(dados.qr_url, dados.chave_nfce);
  $('nf-data').value = dados.data || hoje();
  $('nf-valor').value = dados.valor || '';
  $('nf-cnpj').value = dados.cnpj ? BrasilAPI.formatar(dados.cnpj) : '';
  $('nf-razao').value = dados.razao_social || '';
  $('nf-obs').value = dados.observacao || '';

  // mês/ano vêm dos dados ou do filtro atual
  $('nf-mes').value = dados.mes || filMes;
  $('nf-ano').value = dados.ano || filAno;

  // badge de captura
  const badges = {
    foto: '📷 Foto da nota',
    qrcode: '📷 QR Code',
    ocr: '🔍 OCR',
    manual: '✏️ Manual',
    barcode: '📊 Cód. Barras',
    chave_nfce_chave: '🔑 Chave',
    chave_nfce_sefaz_json: '🌐 SEFAZ',
    chave_nfce_sefaz_proxy: '🌐 SEFAZ',
    chave_nfce_sefaz_html: '🌐 SEFAZ',
  };
  const _modelo = dados.modelo || (_digitos(dados.chave).length === 44 ? _digitos(dados.chave).slice(20, 22) : '');
  $('captura-badge').textContent =
    _modelo === '55' ? '🧾 NF-e (chave)' : badges[dados.metodo_captura || 'manual'] || '✏️ Manual';

  toggleSubtipo();

  // foto: prioriza local → Drive → Supabase
  if (dados.id) {
    const local = await DB.getFotoLocal(dados.id);
    if (local?.blob) {
      fotoBlob = local.blob;
      fotoExt = local.ext || _extDoArquivo(local.blob);
      fotoURL = URL.createObjectURL(local.blob);
      atualizarPreviewFoto(fotoURL);
      if (fotoExt === 'pdf') _renderizarPreviewPdfAsync(local.blob); // puxa a imagem em background
    } else {
      fotoExt = _extDeUrl(dados.foto_path || '') || GDrive.getFotoExt?.(dados.id) || null;
      const driveUrl = GDrive.getFotoUrl?.(dados.id);
      atualizarPreviewFoto(driveUrl || (dados.foto_path ? `supabase:${dados.foto_path}` : null));
    }
  } else {
    atualizarPreviewFoto(null);
  }
  if (dados.id) _verificarFotoOriginal(dados.id); // 13/11/2026: há foto original guardada? mostra "↩ Voltar à original"

  // se vier com CNPJ, busca razão social automaticamente
  if (dados.cnpj && !dados.razao_social) buscarRazaoSocial(dados.cnpj);

  // enriquecimento automático via SEFAZ (sempre que tiver chave NFCe)
  if (dados.chave && dados.chave.length === 44 && !dados.id) {
    enriquecerViaSefaz(dados.chave);
  }

  // link de consulta no SEFAZ (quando há chave de 44 dígitos)
  _atualizarLinkConsulta();

  // título e banner de correção por gestor/admin (ou nota de Faturamento)
  const isGestorEdit = _corrigeNotaDeOutro() && !!dados.id && _ehNotaDeOutroUsuario(dados);
  const isFaturamento = _pagamentoForcado === 'empresa';
  const banner = $('gestor-edit-banner');
  const bannerTitle = $('gestor-edit-title');
  const bannerText = $('gestor-edit-text');
  if (banner) banner.style.display = isGestorEdit || isFaturamento ? 'flex' : 'none';
  if (bannerTitle)
    bannerTitle.textContent = isFaturamento
      ? '🏢 Nota de Faturamento'
      : _ehContabilidade()
        ? 'Correção do contador'
        : 'Correção de gestor';
  if (bannerText)
    bannerText.textContent = isFaturamento
      ? _semColaboradorForcado
        ? 'Paga direto pela empresa, sem colaborador específico — não entra no saldo nem no cartão de ninguém, só no painel geral da equipe.'
        : `Paga direto pela empresa em nome de ${_rotuloProprietario(dados)} — não entra no saldo nem no cartão dela, só no painel geral da equipe.`
      : `Você está corrigindo a nota de ${_rotuloProprietario(dados)}. A alteração preserva o lançamento original do colaborador.`;
  $('nf-titulo').textContent = dados.id
    ? isGestorEdit
      ? `Editar nota · ${_rotuloProprietario(dados)}`
      : 'Editar Nota'
    : isFaturamento
      ? `Faturamento · ${_rotuloProprietario(dados)}`
      : 'Nova Nota';
  /* 07/11/2026: gestor/admin pede ao colaborador para corrigir a foto; o colaborador vê, no formulário, o que foi pedido */
  _pintarBotaoPedirCorrecao(isGestorEdit && !_ehContabilidade() ? dados : null);
  const _pedido = dados.id && !isGestorEdit && !isFaturamento ? _avisoAbertoDaNota(dados.id) : null;
  if (_pedido && banner && bannerTitle && bannerText) {
    banner.style.display = 'flex';
    bannerTitle.textContent = `${(_pedido.motivos || []).some(_ehMotivoFoto) ? '📸' : '📣'} ${_pedido.pedido_por_nome || 'A gestão'} pediu para corrigir`;
    bannerText.textContent =
      `${(_pedido.motivos || []).join(', ')}${_pedido.mensagem ? ' — “' + _pedido.mensagem + '”' : ''}. ` +
      ((_pedido.motivos || []).some(_ehMotivoFoto)
        ? 'Tire a foto de novo mostrando a nota inteira, com as bordas do papel, e salve.'
        : 'Corrija e salve.');
  }
  window.Fechamento?.abrirForm(dados); // 06/11/2026: nota de mês fechado abre sem Salvar
  _prepararLadoNota(dados);
}

/* ── Tela dividida (09/11/2026, pedido do Cleiton) ──────────────────────────
   Gestor/admin corrigindo uma nota vê o anexo ao lado dos dados, sem abrir e fechar o visualizador. A escolha fica
   lembrada no aparelho: quem ligou uma vez já abre a próxima nota dividida. O anexo vem do aparelho (fotoBlob) ou do
   servidor; PDF mostra a 1ª página (⤢ Abrir mostra o arquivo inteiro). Nada disso grava na nota. */
const _LADO_PREF = 'nf-lado-a-lado';
const _lado = { id: null, url: null, zoom: 1, giro: 0, seq: 0 };
const _ladoPrefLigada = () => {
  try {
    return localStorage.getItem(_LADO_PREF) === '1';
  } catch (_) {
    return false;
  }
};

function _prepararLadoNota(dados) {
  const pode = _ehGestorOuAdmin() && !!dados?.id;
  const btn = $('nf-btn-lado');
  if (btn) btn.style.display = pode ? '' : 'none';
  const topo = btn?.parentElement;
  if (topo) topo.style.display = [...topo.children].some((b) => b.style.display !== 'none') ? '' : 'none';
  _fecharLadoNota();
  if (pode && _ladoPrefLigada()) _abrirLadoNota(dados.id);
}

function alternarLadoNota() {
  const ligar = $('nf-lado').style.display === 'none';
  try {
    localStorage.setItem(_LADO_PREF, ligar ? '1' : '0');
  } catch (_) {}
  if (ligar) _abrirLadoNota($('nf-id').value);
  else _fecharLadoNota();
}

function _fecharLadoNota() {
  const lado = $('nf-lado');
  if (!lado) return;
  lado.style.display = 'none';
  lado.parentElement.classList.remove('dividida');
  $('nf-lado-vista').innerHTML = '';
  if (_lado.url) URL.revokeObjectURL(_lado.url);
  Object.assign(_lado, { id: null, url: null, original: null, zoom: 1, giro: 0, seq: _lado.seq + 1 });
  const btn = $('nf-btn-lado');
  if (btn) btn.textContent = '◫ Ver nota ao lado';
}

async function _abrirLadoNota(id, fresca = false) {
  const lado = $('nf-lado'),
    vista = $('nf-lado-vista');
  if (!lado || !id) return;
  lado.style.display = 'flex';
  lado.parentElement.classList.add('dividida');
  $('nf-btn-lado').textContent = '✕ Fechar nota ao lado';
  const seq = ++_lado.seq;
  _lado.id = id;
  const msg = (t) => {
    if (seq === _lado.seq) vista.innerHTML = `<div class="nf-lado-msg">${t}</div>`;
  };
  msg('Carregando o anexo…');
  const blob = await _blobDoAnexoDaNota(id, fresca);
  if (seq !== _lado.seq) return; // fechou ou trocou de nota enquanto baixava
  if (!blob) {
    msg(
      'Esta nota não tem anexo para mostrar.' + (navigator.onLine ? '' : '<br>Sem internet: o anexo fica no servidor.')
    );
    return;
  }
  await _mostrarBlobNoLado(blob, seq);
}

/* anexo da nota em blob: o que está no formulário (aparelho) primeiro, depois o servidor */
async function _blobDoAnexoDaNota(id, fresca = false) {
  if (fotoBlob && $('nf-id').value === id) return fotoBlob;
  const local = await DB.getFotoLocal(id).catch(() => null);
  if (local?.blob) return local.blob;
  const n = _notaPorId(id);
  if (!n?.foto_path || !sb || !navigator.onLine) return null;
  try {
    return await sb.fotos.download(n.foto_path, fresca);
  } catch (_) {}
  try {
    const url = await sb.fotos.url(n.foto_path);
    if (url) {
      const r = await fetch(url, { cache: 'no-store' });
      if (r.ok) return await r.blob();
    }
  } catch (_) {}
  return null;
}

async function _mostrarBlobNoLado(blob, seq) {
  const vista = $('nf-lado-vista');
  const tipo = String(blob.type || '').toLowerCase();
  const ext = _extDoArquivo(blob) || '';
  let img = blob;
  if (tipo.includes('xml') || ext === 'xml') {
    vista.innerHTML =
      '<div class="nf-lado-msg">🧾 Anexo em XML (NF-e): não tem imagem.<br>Use ⤢ Abrir para ver o arquivo.</div>';
    return;
  }
  if (tipo.includes('pdf') || ext === 'pdf') {
    vista.innerHTML = '<div class="nf-lado-msg">Abrindo o PDF…</div>';
    try {
      img = (await _renderPdfPagina1(blob)).blob;
    } catch (_) {
      if (seq === _lado.seq)
        vista.innerHTML = '<div class="nf-lado-msg">📄 Não deu para mostrar o PDF aqui.<br>Use ⤢ Abrir.</div>';
      return;
    }
  }
  if (seq !== _lado.seq) return;
  if (_lado.url) URL.revokeObjectURL(_lado.url);
  _lado.url = URL.createObjectURL(img);
  _lado.zoom = 1;
  _lado.giro = 0;
  _lado.original = img;
  _pintarImagemLado();
}

function _pintarImagemLado() {
  const vista = $('nf-lado-vista');
  vista.innerHTML = `<img id="nf-lado-img" alt="Anexo da nota" src="${_lado.url}">`;
  const el = $('nf-lado-img');
  el.onload = () => _aplicarZoomLado();
  el.onerror = () => {
    vista.innerHTML = '<div class="nf-lado-msg">Não deu para mostrar este anexo aqui.<br>Use ⤢ Abrir.</div>';
  };
}

function _aplicarZoomLado() {
  const el = $('nf-lado-img'),
    vista = $('nf-lado-vista');
  if (!el || !el.naturalWidth) return;
  /* "Ajustar" = largura da área (a nota de cupom é comprida: lê-se rolando para baixo) */
  const base = Math.min(vista.clientWidth - 8, el.naturalWidth * 2);
  el.style.width = Math.max(80, Math.round(base * _lado.zoom)) + 'px';
}

function _ladoNotaZoom(dir) {
  if (!$('nf-lado-img')) return;
  _lado.zoom = dir === 0 ? 1 : Math.min(5, Math.max(0.4, _lado.zoom * (dir > 0 ? 1.35 : 1 / 1.35)));
  _aplicarZoomLado();
}

/* gira de verdade (canvas) para a rolagem acompanhar a imagem deitada */
async function _ladoNotaGirar() {
  if (!_lado.original || !$('nf-lado-img')) return;
  const seq = _lado.seq;
  try {
    const bmp = await createImageBitmap(_lado.original);
    _lado.giro = (_lado.giro + 90) % 360;
    const deitada = _lado.giro % 180 !== 0;
    const c = document.createElement('canvas');
    c.width = deitada ? bmp.height : bmp.width;
    c.height = deitada ? bmp.width : bmp.height;
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((_lado.giro * Math.PI) / 180);
    ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    const girada = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
    if (!girada || seq !== _lado.seq) return;
    if (_lado.url) URL.revokeObjectURL(_lado.url);
    _lado.url = URL.createObjectURL(girada);
    _pintarImagemLado();
  } catch (_) {
    toast('Não deu para girar este anexo', 'err');
  }
}

/* trocou o anexo no formulário com a tela dividida aberta: mostra o novo */
function _ladoNotaAnexoTrocado() {
  if (!_lado.id || !fotoBlob || $('nf-lado')?.style.display === 'none') return;
  const seq = ++_lado.seq;
  _mostrarBlobNoLado(fotoBlob, seq);
}
window.addEventListener('resize', () => {
  if (_lado.id) _aplicarZoomLado();
});

/* edição de nota com PDF salvo: renderiza a 1ª página em background p/ preview */
async function _renderizarPreviewPdfAsync(blob) {
  try {
    const { blob: img } = await _renderPdfPagina1(blob);
    if (fotoBlob !== blob) return; // usuário trocou o anexo enquanto renderizava
    _setFotoRender(img);
    atualizarPreviewFoto(fotoURL);
  } catch (_) {}
}

/* mostra/esconde o link "Consultar no SEFAZ" conforme a chave do formulário */
function _atualizarLinkConsulta() {
  const cl = $('nf-consulta');
  _mostrarChaveNota(); // mostra/esconde a chave abaixo da foto
  if (!cl) return;
  const qrUrl = $('nf-qr-url')?.value || '';
  if (_digitos($('nf-chave').value).length === 44 || /^https?:\/\//i.test(qrUrl)) {
    cl.style.display = 'inline-block';
    cl.textContent =
      /^https?:\/\//i.test(qrUrl) && _digitos($('nf-chave').value).length !== 44
        ? '🔗 Abrir a NFS-e no portal'
        : '🔗 Consultar nota no SEFAZ';
    cl.onclick = () => abrirConsultaChave($('nf-chave').value, qrUrl || null);
  } else {
    cl.style.display = 'none';
    cl.onclick = null;
  }
}

/* enriquece formulário com dados do SEFAZ em background */
async function enriquecerViaSefaz(chave) {
  try {
    $('captura-badge').textContent = '🌐 Buscando dados oficiais…';
    const result = await SEFAZ.consultarChave(chave);
    let enriquecido = false;
    if (result.razao_social) {
      $('nf-razao').value = result.razao_social;
      enriquecido = true;
    }
    if (result.valor) {
      $('nf-valor').value = result.valor;
      enriquecido = true;
    }
    if (result.data) {
      /* 26/11/2026: a data que vem só da chave é sempre o dia 01 — apagava o dia já lido na nota */
      $('nf-data').value =
        SEFAZ.dataPelaChave(result.chave, result.fonte === 'chave' ? null : result.data, $('nf-data').value, hoje()) ||
        result.data;
      $('nf-mes').value = result.mes;
      $('nf-ano').value = result.ano;
      enriquecido = true;
    }
    if (result.cnpj && !$('nf-cnpj').value) {
      $('nf-cnpj').value = BrasilAPI.formatar(result.cnpj);
      enriquecido = true;
    }
    if (enriquecido) {
      $('captura-badge').textContent = '🌐 Dados oficiais SEFAZ';
      if (result.fonte && result.fonte !== 'chave') toast('Dados enriquecidos via SEFAZ');
    } else {
      $('captura-badge').textContent = '📷 QR Code';
    }
  } catch (_) {
    $('captura-badge').textContent = '📷 QR Code';
  }
}

/* Nota extra (03/12/2026): a chave só existe para gestor/admin e só em nota de Faturamento (pagamento 'empresa').
   Fora disso ela some e a marca é zerada. `marcada` (opcional) preenche a caixa ao abrir uma nota. */
function _ajustarNotaExtra(marcada) {
  const g = $('nf-nota-extra-group');
  const c = $('nf-nota-extra');
  if (!g || !c) return;
  const pode = _ehGestorOuAdmin() && _pagamentoForcado === 'empresa';
  g.style.display = pode ? '' : 'none';
  if (!pode) c.checked = false;
  else if (marcada !== undefined) c.checked = !!marcada;
}

function fecharFormNota() {
  _formEsperandoLeitura = false;
  _pagamentoForcado = null;
  _ajustarNotaExtra();
  _semColaboradorForcado = false;
  _fecharLadoNota();
  $('nota-form-overlay').style.display = 'none';
  window.Revisao?.formFechou();
}

function atualizarBannerTipoLancamento(tipo = $('nf-tipo')?.value || 'RDA') {
  const pill = $('nota-aba-pill');
  const btn = $('nota-aba-switch');
  if (!pill || !btn) return;
  const isRda = tipo === 'RDA';
  pill.className = `nota-aba-pill ${isRda ? 'rda' : 'rdm'}`;
  pill.textContent = `Aba selecionada: ${isRda ? 'RDA' : 'RDM'}`;
  btn.textContent = isRda ? 'Trocar para RDM' : 'Trocar para RDA';
}

function alternarTipoLancamentoFormulario() {
  const tipo = $('nf-tipo').value === 'RDA' ? 'RDM' : 'RDA';
  $('nf-tipo').value = tipo;
  toggleSubtipo();
}

/* Regime CV (24/09/2026): a pessoa escolhe UMA categoria; o app traduz para
   o par tipo/subtipo que o banco e a planilha usam. */
function aplicarCategoriaCV() {
  const c = _categoriaCV($('nf-cat-cv').value);
  if (!c) return;
  $('nf-tipo').value = c.tipo;
  $('nf-subtipo').value = c.subtipo || 'Abastecimento';
  atualizarBannerTipoLancamento(c.tipo);
  _ajustarRotulosDoDocumento(); // placa e link da NFS-e só no Pedágio
}

/* Põe ou tira as categorias só do Faturamento das duas listas. Tira de verdade: o Safari do iPhone ignora `hidden` em
   <option> e mostraria a opção para quem não pode usá-la. */
function _oferecerSoFaturamento(sim) {
  for (const cat of CATEGORIAS_SO_FATURAMENTO) {
    for (const [lista, valor] of [
      ['nf-subtipo', cat.subtipo],
      ['nf-cat-cv', cat.chave],
    ]) {
      const sel = $(lista);
      if (!sel) continue;
      const opt = [...sel.options].find((o) => o.value === valor);
      const grupo = cat.grupo ? [...sel.querySelectorAll('optgroup')].find((g) => g.dataset.grupo === cat.grupo) : null;
      if (!sim) {
        opt?.remove();
        if (grupo && !grupo.children.length) grupo.remove();
        continue;
      }
      if (opt) continue;
      const novo = new Option(lista === 'nf-cat-cv' ? `${cat.ico} ${cat.nome}` : cat.nome, valor);
      if (cat.grupo) {
        /* os seis impostos ficam juntos debaixo de "Impostos", antes de Outros */
        let g = grupo;
        if (!g) {
          g = document.createElement('optgroup');
          g.label = `${CATEGORIA_IMPOSTOS.ico} ${cat.grupo}`;
          g.dataset.grupo = cat.grupo;
          sel.insertBefore(g, [...sel.children].find((o) => o.value?.toLowerCase().startsWith('outros')) || null);
        }
        g.appendChild(novo);
        continue;
      }
      sel.add(novo, [...sel.options].find((o) => o.value.toLowerCase().startsWith('outros')) || null);
    }
  }
}

/* Mostra a escolha certa para o regime e deixa a categoria no valor da nota. */
function _ajustarCamposDeCategoria() {
  const grupo = $('nf-cat-cv-group'),
    linha = $('nf-aba-row');
  if (!grupo || !linha) return;
  const ehCv = _usaCartaoDe($('nf-owner-id')?.value);
  grupo.style.display = ehCv ? '' : 'none';
  linha.style.display = ehCv ? 'none' : '';
  if (!ehCv) return;
  const sel = $('nf-cat-cv');
  /* locação, contabilidade, pedágio, manutenção e exames têm de voltar como são: pela chave seriam "outros" e o aplicar abaixo gravaria Outros sem avisar */
  const rdm = $('nf-tipo').value === 'RDM',
    sub = $('nf-subtipo').value;
  sel.value =
    rdm && _ehLocacao(sub)
      ? CATEGORIA_LOCACAO.chave
      : rdm && sub === CATEGORIA_CONTABILIDADE.subtipo
        ? CATEGORIA_CONTABILIDADE.chave
        : rdm && CATEGORIAS_IMPOSTO.some((c) => c.subtipo === sub)
          ? CATEGORIAS_IMPOSTO.find((c) => c.subtipo === sub).chave
          : rdm && sub === CATEGORIA_PEDAGIO.subtipo
            ? CATEGORIA_PEDAGIO.chave
            : rdm && sub === CATEGORIA_MANUTENCAO.subtipo
              ? CATEGORIA_MANUTENCAO.chave
              : rdm && sub === CATEGORIA_EXAMES.subtipo
                ? CATEGORIA_EXAMES.chave
                : _chaveCategoriaDaNota({ tipo: $('nf-tipo').value, subtipo: sub });
  aplicarCategoriaCV();
}

function toggleSubtipo() {
  const tipo = $('nf-tipo').value || 'RDA';
  $('nf-subtipo-group').style.display = tipo === 'RDM' ? '' : 'none';
  if (tipo === 'RDM') {
    if (!$('nf-subtipo').value) $('nf-subtipo').value = 'Abastecimento';
  } else {
    $('nf-subtipo').value = 'Abastecimento';
    if (_categoriaAntesDaAuto) {
      // a faixa "Categoria reconhecida… Desfazer" não vale mais no RDA
      _categoriaAntesDaAuto = null;
      const box = $('nota-aba-sugestao');
      if (box && !_sugestaoPendente) box.style.display = 'none';
    }
  }
  atualizarBannerTipoLancamento(tipo);
  _ajustarCamposDeCategoria(); // regime C.V.: a Categoria na tela tem de ser a que será gravada
  _ajustarRotulosDoDocumento();
}

let _cnpjTimer;
function onCNPJChange() {
  clearTimeout(_cnpjTimer);
  /* 09/11/2026: CNPJ digitado à mão também reconhece a categoria (no RDM ela entra sozinha, se ninguém escolheu) */
  _cnpjTimer = setTimeout(async () => {
    await buscarRazaoSocial($('nf-cnpj').value);
    _sugerirAbaNoFormulario().catch(() => {});
  }, 800);
}

async function buscarRazaoSocial(raw) {
  const cnpj = BrasilAPI.limpar(raw);
  if (cnpj.length !== 14) return;
  $('cnpj-spin').style.display = 'inline-block';
  const r = await BrasilAPI.consultar(cnpj, sb);
  $('cnpj-spin').style.display = 'none';
  if (r?.razao_social) $('nf-razao').value = r.razao_social;
}

async function onFotoNotaChange(e) {
  let file = e.target.files[0];
  if (!file) {
    _avisoFotoNaoChegou();
    _mostrarFormAposLeitura();
    return;
  } // 20/11/2026: voltou da câmera sem a foto
  if (!(await _anexoUtilizavel(file, e.target))) {
    _mostrarFormAposLeitura();
    return;
  } // o formulário estava escondido esperando o arquivo
  /* 21/10/2026: foto em branco não é anexada (a da câmera do app já foi conferida com a câmera aberta: __brancaConferida) */
  if (await _fotoEmBrancoBarrada(file, e.target, 'camera')) {
    _mostrarFormAposLeitura();
    return;
  }
  /* 23/09/2026: endireita ANTES de tudo — recorte, OCR, anexo e miniatura
     passam a trabalhar com a foto na posição certa. */
  try {
    file = await _normalizarOrientacao(file);
  } catch (_) {}
  file = await _endireitarComAviso(file); // 08/10/2026: nunca de lado nem de cabeça para baixo
  /* Scanner de documento (19/10/2026): vale para a câmera do app e para a do celular (sistema) — o contorno ao vivo só
     existe na do app, mas a foto final passa pelo mesmo ajuste: nota achada, perspectiva corrigida, papel clareado.
     Roda DEPOIS da orientação, e a foto anterior fica guardada (_fotoAntesDoScanner): se o ajuste cortar algo, "Foto
     inteira" na tela de recorte devolve exatamente o que a câmera tirou. Sem nota à vista, a foto segue como veio. */
  const semScanner = file;
  _fotoAntesDoScanner = null;
  _fotoAjustada = false;
  if (_camNotaScannerOn && typeof Scanner !== 'undefined') {
    const ov = $('ocr-overlay');
    if (ov) {
      ov.style.display = 'flex';
      $('ocr-progress').textContent = 'Endireitando a nota…';
    }
    try {
      const r = await Scanner.endireitar(file);
      if (r?.endireitou && r.blob) {
        file = new File([r.blob], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
        _fotoAntesDoScanner = semScanner;
      }
    } catch (_) {}
  }
  _limparPedirFoto(); // foto anexada → tira o destaque do Passo 2
  fotoBlob = file;
  fotoOriginal = _fotoAntesDoScanner || file; // o QR é procurado na foto inteira, sem o ajuste
  fotoExt = 'jpg'; // câmera sempre devolve imagem
  fotoURL = URL.createObjectURL(file);
  atualizarPreviewFoto(fotoURL);
  // lê a própria foto anexada (OCR) e preenche os campos vazios
  _fotoBloqueadaPorVarias = false;
  _fotoCortadaVoltaCamera = false;
  try {
    await extrairDadosDaFoto(file);
  } finally {
    if (!_voltarCameraAposCorte() && !_fotoBarradaFechaForm()) _mostrarFormAposLeitura();
  }
}

/* Anexar arquivo já existente no aparelho: imagem, PDF ou XML da NF-e.
   - imagem  → OCR (lê valor/empresa) como na foto
   - XML     → faz o parse e preenche tudo (autoritativo)
   - PDF     → só anexa (sem leitura automática) */
async function onArquivoNotaChange(e) {
  let file = e.target.files[0];
  if (!file) return;
  if (!(await _anexoUtilizavel(file, e.target))) {
    _mostrarFormAposLeitura();
    return;
  }
  if (await _fotoEmBrancoBarrada(file, e.target, 'arquivo')) {
    _mostrarFormAposLeitura();
    return;
  } // 21/10/2026
  try {
    file = await _normalizarOrientacao(file);
  } catch (_) {} // 23/09/2026
  _fotoAntesDoScanner = null;
  _fotoAjustada = false;
  _fotoBloqueadaPorVarias = false;
  if (_ehImagemExt(_extDoArquivo(file))) file = await _endireitarComAviso(file); // 08/10/2026
  _limparPedirFoto(); // arquivo anexado → tira o destaque do Passo 2
  fotoBlob = file;
  fotoOriginal = file;
  fotoExt = _extDoArquivo(file);
  fotoURL = URL.createObjectURL(file);
  atualizarPreviewFoto(fotoURL);
  try {
    if (_ehImagemExt(fotoExt)) await extrairDadosDaFoto(file);
    else if (fotoExt === 'xml') await extrairDadosDoXML(file);
    else /* pdf */ await extrairDadosDoPDF(file);
  } finally {
    _fotoCortadaVoltaCamera = false;
    if (!_fotoBarradaFechaForm()) _mostrarFormAposLeitura();
  }
}

/* PDF anexado → renderiza a 1ª página como imagem (vira o preview)
   e lê os dados: texto embutido do PDF (DANFE digital) ou QR/OCR da imagem. */
async function extrairDadosDoPDF(file) {
  const ov = $('ocr-overlay');
  ov.style.display = 'flex';
  $('ocr-progress').textContent = 'Lendo o PDF…';
  try {
    const { blob, texto } = await _renderPdfPagina1(file);
    _setFotoRender(blob);
    atualizarPreviewFoto(fotoURL); // agora mostra a imagem da 1ª página
    // PDF digital (DANFE) traz o texto embutido — mais confiável que OCR
    const temTexto = texto.replace(/\s/g, '').length >= 40;
    const ocrPronto = temTexto ? OCR.parseFiscalText(texto) : null;
    await extrairDadosDaFoto(blob, ocrPronto); // QR da imagem + preenche campos
  } catch (err) {
    ov.style.display = 'none';
    toast('Não consegui ler este PDF — anexado mesmo assim.', 'err');
  }
}

/* Lê o XML da NF-e/NFC-e e preenche os campos (a chave é autoritativa). */
async function extrairDadosDoXML(file) {
  const ov = $('ocr-overlay');
  if (ov) {
    ov.style.display = 'flex';
    $('ocr-progress').textContent = 'Lendo o XML da nota…';
  }
  try {
    const txt = await file.text();
    const doc = new DOMParser().parseFromString(txt, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('XML inválido');
    const T = (sel) => doc.querySelector(sel)?.textContent?.trim() || '';

    const preencheu = [];

    // chave: do atributo Id (infNFe Id="NFe<44 dígitos>") ou de <chNFe>
    let chave = _digitos(doc.querySelector('infNFe')?.getAttribute('Id') || '');
    if (chave.length !== 44) chave = _digitos(T('chNFe'));
    const daChave = chave.length === 44 ? NFCE.parseChave44(chave) : null;
    if (chave.length === 44) {
      $('nf-chave').value = chave;
      if ($('nf-uf')) $('nf-uf').value = daChave?.uf || $('nf-uf').value;
      if ($('nf-mes')) $('nf-mes').value = daChave?.mes || $('nf-mes').value;
      if ($('nf-ano')) $('nf-ano').value = daChave?.ano || $('nf-ano').value;
      _atualizarLinkConsulta();
    }

    // número e série (<ide><nNF>, <ide><serie>)
    if (T('ide nNF')) {
      _preencherNumeroSerie(T('ide nNF').replace(/^0+/, ''), T('ide serie').replace(/^0+/, '') || '0', true);
      preencheu.push('número');
    }

    /* consumidor da nota (24/09/2026): no XML ele vem em <dest>, e é o que
       a regra da empresa olha — sem consumidor ou no CNPJ dela. */
    const dest = _digitos(T('dest CNPJ')) || _digitos(T('dest CPF'));
    if (dest.length === 11 || dest.length === 14) $('nf-consumidor').value = dest;

    // CNPJ + razão social do emitente
    const cnpj = _digitos(T('emit CNPJ'));
    if (cnpj.length === 14) {
      $('nf-cnpj').value = BrasilAPI.formatar(cnpj);
      preencheu.push('CNPJ');
      const xNome = T('emit xNome');
      if (xNome) $('nf-razao').value = xNome;
      else buscarRazaoSocial(cnpj);
    }

    // data de emissão (dhEmi = ISO; dEmi = AAAA-MM-DD)
    const dh = T('ide dhEmi') || T('ide dEmi');
    if (dh) {
      const d = dh.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        $('nf-data').value = d;
        preencheu.push('data');
        if (chave.length !== 44) {
          // sem chave autoritativa → mês/ano vêm da data
          $('nf-mes').value = parseInt(d.slice(5, 7), 10);
          $('nf-ano').value = parseInt(d.slice(0, 4), 10);
        }
      }
    }

    // valor total da nota
    const vNF = parseFloat(T('ICMSTot vNF') || T('vNF'));
    if (!isNaN(vNF) && vNF > 0) {
      $('nf-valor').value = vNF.toFixed(2);
      preencheu.push('valor');
    }

    if (ov) ov.style.display = 'none';
    toast(
      preencheu.length ? `XML lido: ${preencheu.join(', ')}.` : 'XML anexado. Confira os campos.',
      preencheu.length ? 'ok' : 'err'
    );
  } catch (err) {
    if (ov) ov.style.display = 'none';
    toast('Não consegui ler este XML: ' + err.message + ' — anexado mesmo assim.', 'err');
  }
}

/* Lê um QR Code dentro de uma imagem (foto do cupom) usando o leitor robusto
   (BarcodeDetector nativo → jsQR). Devolve os campos da chave NFC-e. */
async function _lerQRdaImagem(file) {
  const data = _qrDaFoto.get(file) || (await _qrStringFromBlob(file)); // 21/11/2026: o QR lido ao endireitar não é lido de novo
  if (!data) return null;
  let p = NFCE.fromScan(data);
  if (!p?.chave) {
    const m = _ehUrlNfse(data)
      ? null
      : String(data)
          .replace(/\D/g, '')
          .match(/\d{44}/);
    if (m) p = NFCE.parseChave44(m[0]);
  }
  if (p?.chave) {
    _salvarUrlQR(p.chave, data); // guarda o link real da consulta
    if (/^https?:\/\//i.test(data)) p.qr_url = data;
  }
  if (!p?.chave && _ehUrlNfse(data)) {
    /* QR da NFS-e nacional = link da consulta pública COM a chave de 50 dígitos (…?tpc=1&chave=3170…): dela saem CNPJ, UF e número */
    const k = NFCE.parseChaveNfse50(String(data).match(/(?<!\d)\d{50}(?!\d)/)?.[0] || ''); // sem tirar os não-dígitos antes: o "tpc=1" da URL viraria um 51º dígito
    return { qr_url: data, documento: 'nfse', ...(k ? { chaveNfse: k.chave } : {}) };
  }
  return p;
}

/* Botão "Ler QR da foto e inserir a chave" — usa a foto anexada
   (ou a imagem renderizada da 1ª página, no caso de PDF) */
async function lerChaveDaFotoAnexada() {
  // foto inteira (antes do recorte) quando houver: o QR pode ter ficado fora do enquadramento
  const alvo = _ehImagemExt(fotoExt || 'jpg') ? fotoOriginal || fotoBlob : fotoRender;
  if (!alvo) {
    toast('Anexe uma foto da nota primeiro', 'err');
    return;
  }
  const ov = $('ocr-overlay');
  if (ov) {
    ov.style.display = 'flex';
    $('ocr-progress').textContent = 'Procurando QR Code na foto…';
  }
  const qr = await _lerQRdaImagem(alvo);
  if (ov) ov.style.display = 'none';
  if (qr?.chave && qr.chave.length === 44) {
    $('nf-chave').value = qr.chave;
    if (qr.uf && !$('nf-uf').value) $('nf-uf').value = qr.uf;
    if (qr.cnpj && !$('nf-cnpj').value) $('nf-cnpj').value = BrasilAPI.formatar(qr.cnpj);
    _atualizarLinkConsulta();
    _mostrarChaveNota();
    toast('Chave inserida pelo QR! 🔑');
  } else if (qr?.documento === 'nfse') {
    $('nf-qr-url').value = qr.qr_url;
    _docEscolhidoManual = false;
    _atualizarDocumentoAuto();
    _atualizarLinkConsulta();
    if (qr.chaveNfse)
      _usarChaveNfse(qr.chaveNfse); // CNPJ, UF e número saem da chave do QR
    else toast('QR de NFS-e lido — link da nota guardado 🧰');
  } else {
    toast('Não achei QR nesta foto. Use uma foto mais nítida do QR Code.', 'err');
  }
}

/* mostra a chave de acesso (quando preenchida) abaixo da foto */
function _mostrarChaveNota() {
  const el = $('nf-chave-show');
  if (el) {
    const c = _digitos($('nf-chave').value);
    if (c.length === 44) {
      el.style.display = 'block';
      el.textContent = '🔑 Chave: ' + c;
    } else {
      el.style.display = 'none';
      el.textContent = '';
    }
  }
  _atualizarBotaoLerChave(); // chave mudou → reavalia se mostra o botão de reserva
  _atualizarDocumentoAuto(); // chave/anexo mudou → reclassifica o documento
  _atualizarNumeroSerieAuto(); // número/série saem da chave
}

/* X na tela de recorte (16/10/2026, Paulo): a foto recém-anexada é descartada e o formulário volta a pedir o anexo
   (_mostrarFormAposLeitura → _pedirFotoPasso2), sem ler nada da imagem. */
function _descartarFotoCancelada() {
  if (fotoURL) {
    try {
      URL.revokeObjectURL(fotoURL);
    } catch (_) {}
  }
  fotoBlob = null;
  fotoOriginal = null;
  fotoURL = null;
  fotoExt = null;
  _setFotoRender(null);
  atualizarPreviewFoto(null);
  ['f-foto-nota', 'f-foto-ocr'].forEach((id) => {
    const el = $(id);
    if (el) el.value = '';
  });
  toast('Foto descartada — tire outra quando quiser');
}

/* 27/11/2026 (verificação de 26/11, fase 2 item 4; aprovado pelo Cleiton pela imagem): com sinal fraco a leitura da foto
   segurava a tela "Lendo a nota…" até ~45 s, sem saída. Depois de 8 s aparece "✏️ Digitar agora": a foto fica anexada,
   o formulário abre e a pessoa digita. A leitura segue por trás e, quando terminar, preenche SÓ os campos ainda vazios
   (nunca troca o que a pessoa digitou). Devolve o resultado da leitura, ou { _digitar: true } quando a pessoa escolheu digitar. */
async function _lerNotaComDigitarAgora(alvo) {
  const leitura = _lerNota(alvo);
  const ov = $('ocr-overlay');
  let caixa = null,
    timer = null,
    escolheu;
  const digitou = new Promise((ok) => {
    escolheu = ok;
  });
  timer = setTimeout(() => {
    if (!ov || ov.style.display !== 'flex') return;
    caixa = document.createElement('div');
    caixa.id = 'ocr-digitar';
    caixa.style.cssText =
      'display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:8px;padding:0 24px;text-align:center';
    caixa.innerHTML =
      '<div style="color:rgba(255,255,255,.85);font-size:14px">Está demorando (sinal fraco?)</div>' +
      '<button type="button" class="btn" style="background:#fff;color:#1a5c3a;font-size:16px;font-weight:600;padding:12px 22px;border-radius:10px;border:0">✏️ Digitar agora</button>' +
      '<div style="color:rgba(255,255,255,.75);font-size:12.5px;line-height:1.5;max-width:300px">a foto fica anexada; o que a leitura achar depois preenche só os campos vazios</div>';
    caixa.querySelector('button').onclick = () => escolheu(true);
    ov.appendChild(caixa);
  }, 8000);
  try {
    const r = await Promise.race([leitura.then((x) => ({ x })), digitou.then(() => null)]);
    if (r) return r.x || {};
    leitura.then((tarde) => _preencherVaziosDaLeitura(tarde)).catch(() => {});
    return { _digitar: true };
  } finally {
    clearTimeout(timer);
    if (caixa) caixa.remove();
  }
}
/* leitura que terminou depois do "Digitar agora": só campos vazios; foto cortada ou com várias notas vira aviso */
function _preencherVaziosDaLeitura(o) {
  if (!o || !$('nf-valor')) return;
  if (o.cortado || o.qtd > 1) {
    toast(
      o.qtd > 1
        ? '⚠️ A leitura viu mais de uma nota na foto: confira antes de salvar'
        : '⚠️ A leitura achou a foto cortada: confira antes de salvar',
      'err',
      7000
    );
    return;
  }
  const feitos = [];
  if (o.valor && !$('nf-valor').value) {
    $('nf-valor').value = o.valor;
    feitos.push('valor');
  }
  const cnpj = _digitos(o.cnpj);
  if (cnpj.length === 14 && !_digitos($('nf-cnpj').value)) {
    $('nf-cnpj').value = BrasilAPI.formatar(cnpj);
    buscarRazaoSocial(cnpj);
    feitos.push('CNPJ');
  }
  if (o.razao_social && !$('nf-razao').value) $('nf-razao').value = o.razao_social;
  if (o.numero && !$('nf-numero').value) {
    _preencherNumeroSerie(o.numero, o.serie);
    feitos.push('número');
  }
  if (o.placa && $('nf-placa') && !$('nf-placa').value) {
    $('nf-placa').value = _placaLimpa(o.placa) || '';
  }
  if (feitos.length)
    toast(`A leitura terminou e preencheu o que estava vazio: ${feitos.join(', ')}. Confira.`, 'ok', 5000);
}

/* Foto anexada → múltiplos buscadores (QR + OCR + CNPJ + SEFAZ).
   Combina os resultados e preenche só os campos vazios.
   ocrPronto: resultado de parse já extraído (ex.: texto embutido de PDF) — pula o OCR. */
async function extrairDadosDaFoto(file, ocrPronto = null) {
  const ov = $('ocr-overlay');
  ov.style.display = 'flex';
  $('ocr-progress').textContent = 'Lendo a nota…';
  try {
    /* Busca 1: QR Code na foto INTEIRA — o QR pode cair fora do recorte.
       14/10/2026: (a) se a chave já veio do escaneamento ao vivo ("Escanear QR" → foto), NÃO lê de novo — era a leitura
       repetida; (b) quando precisa ler, começa JÁ e termina enquanto o recorte e a IA trabalham, em vez de uma espera
       à parte antes de tudo (o resultado só é usado depois da leitura da nota). */
    const chaveJaLida = _digitos($('nf-chave').value).length === 44;
    const nfseJaLida = !!$('nf-qr-url').value && _ehUrlNfse($('nf-qr-url').value);
    const lerQr = () => (chaveJaLida || nfseJaLida ? Promise.resolve(null) : _lerQRdaImagem(file).catch(() => null));
    /* sem leitor nativo (iPhone), o QR roda em JS sobre canvases grandes: junto da tela de recorte, travava o toque e
       gastava a memória que o recorte precisa. Lá ele começa depois do recorte. */
    const qrDepois = !ocrPronto && !('BarcodeDetector' in window);
    let qrEmCurso = qrDepois ? null : lerQr();

    // OCR do texto impresso — usado principalmente para o VALOR
    let ocr = ocrPronto || {};
    if (!ocrPronto) {
      /* Recorte antes do OCR: lendo a foto toda, mesa, mão e a nota do lado
         entram no texto e viram valor/CNPJ errado.
         O enquadramento confirmado vira o ANEXO, em resolução original —
         no fluxo do QR também (build 118). Entre 112 e 117 o fluxo com
         chave guardava a foto inteira, e como toda NFC-e passa por ali o
         recorte nunca era salvo. O que permite cortar sem medo é a garantia
         do Recorte de conter o papel inteiro. "Foto inteira" mantém o
         original; `fotoOriginal` segue guardado para o "Ler QR da foto". */
      let alvo = file;
      if (window.Recorte) {
        ov.style.display = 'none'; // o recorte assume a tela
        let rec = null;
        try {
          rec = await Recorte.abrir(file, { corrigida: !!_fotoAntesDoScanner, cantos: true });
        } catch (err) {
          rec = null;
          console.error('Recorte não abriu', err);
          toast('O recorte não abriu — a foto ficou inteira. Feche e abra o app e tente de novo.', 'err'); // antes pulava em silêncio
        }
        if (rec === false) {
          _descartarFotoCancelada();
          ov.style.display = 'none';
          return;
        } // X: sem leitura, sem anexo
        /* "Foto inteira" (rec null) com o scanner ativo = a foto como a câmera tirou, sem o ajuste de perspectiva */
        alvo = rec || (rec === null && _fotoAntesDoScanner) || file;
        ov.style.display = 'flex';
        if (alvo !== file) {
          fotoBlob = alvo;
          fotoExt = 'jpg';
          if (fotoURL) {
            try {
              URL.revokeObjectURL(fotoURL);
            } catch (_) {}
          }
          fotoURL = URL.createObjectURL(alvo);
          atualizarPreviewFoto(fotoURL);
        }
      }
      $('ocr-progress').textContent = 'Lendo a nota…';
      ocr = await _lerNotaComDigitarAgora(alvo); // 27/11/2026: depois de 8 s aparece "Digitar agora"
      if (
        ocr?.cortado &&
        _cortadoBarra(ocr, (await (qrEmCurso || (qrEmCurso = lerQr())))?.chave || _digitos($('nf-chave').value))
      ) {
        // 07/11/2026: chave/valor/número cortados — a foto não fica anexada
        ov.style.display = 'none';
        if (fotoURL) {
          try {
            URL.revokeObjectURL(fotoURL);
          } catch (_) {}
        }
        fotoBlob = null;
        fotoOriginal = null;
        fotoURL = null;
        fotoExt = null;
        _setFotoRender(null);
        atualizarPreviewFoto(null);
        ['f-foto-nota', 'f-foto-ocr'].forEach((id) => {
          const el = $(id);
          if (el) el.value = '';
        });
        /* QR já lido nesta foto: vai para o formulário (escondido) — a foto seguinte vê a chave pronta e não lê o QR de novo */
        try {
          const qrLido = await (qrEmCurso || (qrEmCurso = lerQr()));
          if (qrLido?.chave?.length === 44 && !$('nf-chave').value) $('nf-chave').value = qrLido.chave;
          if (qrLido?.documento === 'nfse' && qrLido.qr_url && !$('nf-qr-url').value)
            $('nf-qr-url').value = qrLido.qr_url;
          if (qrLido?.qr_url && qrLido.chave && !$('nf-qr-url').value) $('nf-qr-url').value = qrLido.qr_url;
        } catch (_) {}
        await _avisarTextoCortado();
        _fotoCortadaVoltaCamera = true;
        return;
      }
      if (ocr?.qtd > 1) {
        // 20/11/2026: várias notas na mesma foto — a foto não fica anexada
        ov.style.display = 'none';
        if (await _variasNotasNaFoto(ocr)) {
          _fotoBloqueadaPorVarias = true;
          if (fotoURL) {
            try {
              URL.revokeObjectURL(fotoURL);
            } catch (_) {}
          }
          fotoBlob = null;
          fotoOriginal = null;
          fotoURL = null;
          fotoExt = null;
          _setFotoRender(null);
          atualizarPreviewFoto(null);
          ['f-foto-nota', 'f-foto-ocr', 'f-arq-nota'].forEach((id) => {
            const el = $(id);
            if (el) el.value = '';
          });
          return;
        }
        ov.style.display = 'flex';
      }
    }
    const qr = await (qrEmCurso || (qrEmCurso = lerQr()));

    if (qr?.documento === 'nfse' && !$('nf-qr-url').value) {
      $('nf-qr-url').value = qr.qr_url;
      _atualizarDocumentoAuto();
    }
    // chave: QR desta foto → formulário (veio do "Escanear QR") → texto lido
    let chave = qr?.chave && qr.chave.length === 44 ? qr.chave : _digitos($('nf-chave').value);
    if (chave.length !== 44 && _digitos(ocr.chave).length === 44) chave = _digitos(ocr.chave);
    /* chave lida por OCR/foto com um dígito trocado inventaria CNPJ/UF/mês falsos: só vale se o dígito verificador conferir */
    if (chave.length === 44 && window.SEFAZ?.dvValido && !SEFAZ.dvValido(chave)) chave = '';
    if (chave.length !== 44) chave = '';
    const daChave = chave ? NFCE.parseChave44(chave) : null;

    const preencheu = [];

    if (daChave) {
      // ✅ A CHAVE É AUTORITATIVA: CNPJ, empresa, UF, mês/ano e data vêm dela
      if (_digitos($('nf-chave').value).length !== 44) $('nf-chave').value = chave;
      $('nf-cnpj').value = BrasilAPI.formatar(daChave.cnpj); // sobrescreve qualquer OCR errado
      if ($('nf-uf')) $('nf-uf').value = daChave.uf || $('nf-uf').value;
      if ($('nf-mes')) $('nf-mes').value = daChave.mes;
      if ($('nf-ano')) $('nf-ano').value = daChave.ano;
      _atualizarLinkConsulta();
      buscarRazaoSocial(daChave.cnpj); // razão social confiável (BrasilAPI)
      preencheu.push('CNPJ/empresa');

      // data: o dia lido (se cair no mês da chave), senão o que já está no campo; sem nenhum dos dois, dia 01
      const dataFinal = SEFAZ.dataPelaChave(chave, ocr.data, $('nf-data').value, hoje());
      if (dataFinal && dataFinal !== $('nf-data').value) {
        $('nf-data').value = dataFinal;
        preencheu.push('data');
      }
    } else {
      // NFS-e nacional (chave de 50 dígitos lida no arquivo): a chave dá CNPJ, UF, número e o link do portal
      const daNfse = NFCE.parseChaveNfse50(qr?.chaveNfse || ocr.chaveNfse || ''); // QR primeiro (não erra dígito), depois o texto
      if (daNfse) {
        if (!$('nf-qr-url').value) $('nf-qr-url').value = daNfse.qr_url;
        if (daNfse.cnpj) {
          $('nf-cnpj').value = BrasilAPI.formatar(daNfse.cnpj);
          buscarRazaoSocial(daNfse.cnpj);
        }
        if (daNfse.uf && !$('nf-uf').value) $('nf-uf').value = daNfse.uf;
        if (!$('nf-numero').value) _preencherNumeroSerie(daNfse.numero, ocr.serie);
        _docEscolhidoManual = false;
        _atualizarDocumentoAuto();
        _atualizarLinkConsulta();
        preencheu.push('chave da NFS-e');
      }
      // sem chave: tudo vem do OCR (menos confiável) — só preenche campos vazios
      if (ocr.cnpj && !$('nf-cnpj').value) {
        $('nf-cnpj').value = BrasilAPI.formatar(ocr.cnpj);
        preencheu.push('CNPJ');
        buscarRazaoSocial(ocr.cnpj);
      }
      if (ocr.chave && ocr.chave.length === 44 && !$('nf-chave').value) {
        $('nf-chave').value = ocr.chave;
        _atualizarLinkConsulta();
      }
      if (ocr.razao_social && !$('nf-razao').value) {
        $('nf-razao').value = ocr.razao_social;
      }
      if (ocr.numero && !$('nf-numero').value) {
        _preencherNumeroSerie(ocr.numero, ocr.serie);
        preencheu.push('número');
      }
      if (ocr.placa && !$('nf-placa').value) {
        $('nf-placa').value = _placaLimpa(ocr.placa) || '';
        preencheu.push('placa');
      }
      if (_horaLimpa(ocr.hora) && !$('nf-hora').value) {
        $('nf-hora').value = _horaLimpa(ocr.hora);
      } // oculto: não entra no aviso do que foi preenchido
      {
        const link =
          _portalLimpo(ocr.portal_nfse) || (ocr.placa ? _portalDoCnpj(ocr.cnpj || $('nf-cnpj').value) : null);
        if (link && !$('nf-portal').value) {
          $('nf-portal').value = link;
          preencheu.push('link da NFS-e');
        }
      }
      if (ocr.data && (!$('nf-data').value || $('nf-data').value === hoje())) {
        $('nf-data').value = ocr.data;
        preencheu.push('data');
      }
    }

    // VALOR: do OCR (ou do pipe do QR) — só se ainda estiver vazio
    const valor = qr?.valor || ocr.valor || null;
    if (valor && !$('nf-valor').value) {
      $('nf-valor').value = valor;
      preencheu.push('valor');
    }

    ov.style.display = 'none';

    // SEFAZ em background p/ tentar o valor, se ainda faltar
    if (daChave && !$('nf-valor').value) enriquecerViaSefaz(chave);

    /* 14/10/2026: com internet a IA lê no lugar do Tesseract e, quando traz só parte, o valor pode ficar em branco —
       a mensagem diz isso (a consulta oficial da SEFAZ ainda tenta o valor em segundo plano, logo acima/abaixo). */
    const semValor = !$('nf-valor').value;
    if (ocr._digitar && !preencheu.length)
      toast('Digite os dados — a leitura continua e preenche o que ficar vazio', 'ok', 5000);
    else
      toast(
        preencheu.length
          ? `Preenchido${ocr._ia ? ' pela IA' : ''}: ${preencheu.join(', ')}. ${semValor ? 'Não li o valor: digite-o (ou aguarde a consulta oficial).' : 'Confira o valor e o tipo.'}`
          : 'Confira os campos manualmente',
        preencheu.length && !semValor ? 'ok' : 'err',
        semValor ? 6000 : undefined
      );

    // valor oficial (se a consulta do QR já respondeu, aplica por cima do OCR)
    const _k = _digitos($('nf-chave').value);
    if (_k && _sefazQrCache.has(_k)) {
      const r = _sefazQrCache.get(_k);
      if (r && typeof r.then !== 'function') _aplicarSefazNoForm(r, _k);
    } else if (_k && $('nf-qr-url').value) _sefazPorQr($('nf-qr-url').value, _k);
    // aba/categoria pelo fornecedor: no RDM a categoria entra sozinha se ninguém a escolheu; a aba só é sugerida
    _sugerirAbaNoFormulario().catch(() => {});

    // já lançada? avisa agora, com o que o OCR leu (número, fornecedor, valor, dia)
    _avisarDuplicataAposLeitura();
  } catch (err) {
    ov.style.display = 'none';
    toast('Erro ao ler a foto: ' + err.message, 'err');
  }
}

function atualizarPreviewFoto(url) {
  const prev = $('foto-preview');
  if (!url) {
    prev.innerHTML = '';
    $('btn-foto-label').textContent = '📷 Tirar foto';
    _pintarBotaoEditarNoLado();
    _atualizarBotaoLerChave();
    return;
  }
  // tipo: pela extensão do anexo atual, senão pela URL/path
  let kind = _kindDoExt(fotoExt);
  if (!kind) {
    const e = url.startsWith('supabase:') ? _extDeUrl(url.slice(9)) : _extDeUrl(url);
    kind = _kindDoExt(e) || 'image';
  }
  if (kind === 'image') {
    const src = url.startsWith('supabase:') ? '#' : url; // URL real viria de signed URL
    /* a imagem num invólucro próprio: o onerror troca só ele, e os botões de ajuste ficam */
    prev.innerHTML = `<span class="foto-thumb-box"><img src="${src}" alt="Anexo" class="foto-thumb"
      onerror="this.parentElement.innerHTML='<span class=muted-p>📎 anexo da nota</span>'"></span><div id="foto-ajuste-box">${_botoesAjusteFotoHTML()}</div>`;
  } else if (kind === 'pdf' && fotoRenderURL) {
    // imagem da 1ª página puxada do PDF
    prev.innerHTML = `<img src="${fotoRenderURL}" alt="PDF (1ª página)" class="foto-thumb">
      <span class="muted-p" style="display:block;font-size:13px">📄 PDF — imagem da 1ª página</span>`;
  } else {
    const icon = kind === 'pdf' ? '📄' : '🧾';
    prev.innerHTML = `<span class="muted-p">${icon} ${kind.toUpperCase()} anexado — use “Ver anexo” na lista</span>`;
  }
  $('btn-foto-label').textContent = '📷 Trocar foto';
  _pintarBotaoEditarNoLado();
  _atualizarBotaoLerChave();
  _atualizarDocumentoAuto(); // anexo XML/PDF x foto decide NF-e x DANFE
  _ladoNotaAnexoTrocado(); // tela dividida aberta: mostra o anexo novo
}

/* ─── Ajustar a foto (13/11/2026, pedido do Cleiton) ───────────────────────────────────────────────────────────────
   "✏️ Ajustar foto" abre o EditorFoto (girar, endireitar, recortar e melhorar) e a foto salva lá vira o anexo: sobe ao salvar
   a nota, pelo mesmo caminho do "Trocar foto". fotoOriginal fica como estava (o "Ler QR da foto" procura na foto inteira).
   Depois de um ajuste aparece "🔁 Ler de novo", que lê a foto corrigida e completa os campos ainda vazios.
   Etapa 1: foto que está no aparelho (lançamento). Etapa 2: nota já enviada, com a foto só no servidor. Ajusta quem pode
   mexer na nota: gestor e admin em qualquer uma, o colaborador nas dele; o Contador não (decisão do Cleiton, 13/11/2026).
   A primeira troca guarda no servidor a foto que chegou; "↩ Voltar à original" a devolve (POST /notas/{id}/foto/original). */
let _fotoAjustada = false;
let _temFotoOriginal = false;
function _podeMexerNaFoto() {
  if (_ehContabilidade() || !window.EditorFoto) return false;
  const id = $('nf-id')?.value;
  if (!id || _ehGestorOuAdmin()) return true; // lançamento novo é de quem está lançando
  const n = _notaPorId(id);
  return !n || n.user_id === user?.id; // nota que não está na lista do aparelho só abre para o próprio dono
}
function _fotoDoServidorEhImagem() {
  const n = _notaPorId($('nf-id')?.value);
  return !!n?.foto_path && _ehImagemExt(_extDeUrl(n.foto_path) || '');
}
function _podeAjustarFoto() {
  if (!_podeMexerNaFoto()) return false;
  if (fotoBlob) return _ehImagemExt(fotoExt || _extDoArquivo(fotoBlob) || 'jpg');
  return _fotoDoServidorEhImagem();
}
function _botoesAjusteFotoHTML() {
  const ajusta = _podeAjustarFoto(),
    volta = _temFotoOriginal && !_fotoAjustada && _podeMexerNaFoto();
  if (!ajusta && !volta) return '';
  return `<div class="foto-ajuste-btns" onclick="event.stopPropagation()">
      ${ajusta ? '<button type="button" class="btn btn-outline btn-sm" onclick="ajustarFotoNota()">✏️ Ajustar foto</button>' : ''}
      ${_fotoAjustada ? '<button type="button" class="btn btn-outline btn-sm" onclick="lerFotoDeNovo()">🔁 Ler de novo</button>' : ''}
      ${volta ? '<button type="button" class="btn btn-outline btn-sm" onclick="voltarFotoOriginal()">↩ Voltar à original</button>' : ''}
    </div>`;
}
function _pintarBotoesAjusteFoto() {
  const box = $('foto-ajuste-box');
  if (box) box.innerHTML = _botoesAjusteFotoHTML();
  _pintarBotaoEditarNoLado();
}
/* tela dividida: "✏️ Editar foto" na barra do lado da foto */
function _pintarBotaoEditarNoLado() {
  const b = $('nf-lado-editar');
  if (b) b.style.display = _podeAjustarFoto() ? '' : 'none';
}
async function ajustarFotoNota() {
  if (!_podeAjustarFoto()) return;
  const id = $('nf-id').value;
  let antes = fotoBlob;
  if (!antes) {
    toast('Baixando a foto da nota…');
    antes = await _blobDoAnexoDaNota(id, true).catch(() => null); // fresca: a foto pode ter sido trocada há pouco
    if (!antes) {
      toast('Não deu para baixar a foto agora. Confira a internet e tente de novo.', 'err');
      return;
    }
    if (!antes.type) antes = new File([antes], 'nota.jpg', { type: 'image/jpeg' });
  }
  const fotoAntes = fotoBlob;
  /* a tela dividida pode estar girando a foto só na tela: o editor abre no mesmo giro, para salvar o que a pessoa está vendo */
  const giroVisto = _lado.id === id && $('nf-lado')?.style.display !== 'none' ? _lado.giro : 0;
  const novo = await EditorFoto.abrir(antes, { rot: giroVisto });
  if (!novo || fotoBlob !== fotoAntes || $('nf-id').value !== id) return; // cancelou, não mudou, ou o anexo/a nota mudou nesse meio-tempo
  fotoBlob = new File([novo], `nota-${Date.now()}.jpg`, { type: 'image/jpeg' });
  fotoExt = 'jpg';
  if (fotoURL) {
    try {
      URL.revokeObjectURL(fotoURL);
    } catch (_) {}
  }
  fotoURL = URL.createObjectURL(fotoBlob);
  _fotoAjustada = true;
  atualizarPreviewFoto(fotoURL);
  toast(id ? 'Foto ajustada ✔ — toque em Salvar para gravar na nota' : 'Foto ajustada ✔ — ela é a que vai ser salva');
}
async function lerFotoDeNovo() {
  if (!fotoBlob || !_ehImagemExt(fotoExt || 'jpg')) return;
  const ov = $('ocr-overlay');
  ov.style.display = 'flex';
  $('ocr-progress').textContent = 'Lendo a foto ajustada…';
  let ocr = {};
  try {
    ocr = (await _lerNota(fotoBlob)) || {};
  } catch (_) {
    ocr = {};
  }
  await extrairDadosDaFoto(fotoBlob, ocr); // com a leitura pronta: sem recorte, só completa os campos vazios
}
/* Nota aberta com id: pergunta ao servidor se há foto original guardada (só para quem pode mexer, e online). */
async function _verificarFotoOriginal(id) {
  _temFotoOriginal = false;
  if (!id || !sb?.notas?.fotoOriginal || !navigator.onLine || !_podeMexerNaFoto()) return;
  try {
    const r = await sb.notas.fotoOriginal(id);
    if ($('nf-id').value !== id) return;
    _temFotoOriginal = !!r?.tem_original;
    _pintarBotoesAjusteFoto();
  } catch (_) {}
}
async function voltarFotoOriginal() {
  const id = $('nf-id').value;
  if (!id || !_temFotoOriginal) return;
  if (
    !(await pedirConfirmacao(
      'Voltar à foto original?\n\nA foto que chegou primeiro volta a ser o anexo desta nota. O que você digitou no formulário e ainda não salvou continua aqui.'
    ))
  )
    return;
  try {
    const r = await sb.notas.restaurarFotoOriginal(id);
    if ($('nf-id').value !== id) return;
    if (r?.updated_at) _baseFormNota = r.updated_at; // a volta mudou a nota no servidor: o Salvar do formulário não pode virar conflito
    const n = _notaPorId(id);
    if (n && r?.foto_path) {
      n.foto_path = r.foto_path;
      if (r.updated_at) n.server_updated_at = r.updated_at;
    }
    if (fotoURL) {
      try {
        URL.revokeObjectURL(fotoURL);
      } catch (_) {}
    }
    fotoBlob = null;
    fotoURL = null;
    fotoExt = _extDeUrl(r?.foto_path || '') || 'jpg';
    _fotoAjustada = false;
    atualizarPreviewFoto(r?.foto_path ? `supabase:${r.foto_path}` : null);
    if (_lado.id === id && $('nf-lado')?.style.display !== 'none') _abrirLadoNota(id, true); // tela dividida: mostra a original
    toast('Foto original de volta ✔');
  } catch (e) {
    toast(e?.message || 'Não deu para voltar à foto original agora.', 'err');
  }
}

/* Botão manual de ler QR só aparece como RESERVA:
   há algo legível (imagem, ou PDF já renderizado) E a leitura
   automática NÃO pegou a chave. (XML não tem QR para ler.) */
function _atualizarBotaoLerChave() {
  const btn = $('btn-ler-chave');
  if (!btn) return;
  const legivel = (!!fotoBlob && (!fotoExt || _ehImagemExt(fotoExt))) || !!fotoRender;
  const temChave = _digitos($('nf-chave').value).length === 44;
  btn.style.display = legivel && !temChave ? 'block' : 'none';
  // sem chave ainda: sempre dá para digitar (a opção da folha "Lançar" saiu em 16/09/2026)
  const dig = $('btn-digitar-chave');
  if (dig) dig.style.display = temChave ? 'none' : 'block';
}

/* Chave digitada DENTRO do formulário aberto: preenche o que a chave carrega
   (CNPJ, UF, mês/ano, documento, número/série) sem abrir outra nota. */
async function digitarChaveNoFormulario() {
  const c = await _pedirChave44({ nfse: true }); // 44 já conferidos com o dígito verificador; 50 = NFS-e
  if (!c) return;
  if (c.length === 50) {
    _usarChaveNfse(c);
    return;
  }
  if (_notaDuplicadaChave(c, $('nf-id').value || null)) {
    toast('⚠️ Esta chave já está registrada em outra nota', 'err');
    return;
  }
  const p = NFCE.parseChave44(c);
  $('nf-chave').value = c;
  if (p?.uf) $('nf-uf').value = p.uf;
  if (p?.mes) $('nf-mes').value = p.mes;
  if (p?.ano) $('nf-ano').value = p.ano;
  if (p?.cnpj) {
    $('nf-cnpj').value = BrasilAPI.formatar(p.cnpj);
    if (!$('nf-razao').value) buscarRazaoSocial(p.cnpj);
  }
  _atualizarLinkConsulta(); // mostra a chave, classifica o documento, número/série
  toast('Chave inserida 🔑 — confira o valor e a data');
}

/* NFS-e: chave de 50 dígitos. Não vai para chave_nfce (44); fica no link da consulta pública (qr_url). */
function _usarChaveNfse(c) {
  const p = NFCE.parseChaveNfse50(c);
  const url = p.qr_url;
  const outra = notas.find((n) => n.id !== ($('nf-id').value || null) && !n.deleted && n.qr_url === url);
  if (outra) {
    toast('⚠️ Esta NFS-e já está registrada em outra nota', 'err');
    return;
  }
  $('nf-qr-url').value = url;
  if (p.uf && !$('nf-uf').value) $('nf-uf').value = p.uf;
  if (p.cnpj) {
    $('nf-cnpj').value = BrasilAPI.formatar(p.cnpj);
    if (!$('nf-razao').value) buscarRazaoSocial(p.cnpj);
  }
  if (p.numero && !$('nf-numero').value) $('nf-numero').value = p.numero;
  _docEscolhidoManual = false;
  _atualizarDocumentoAuto();
  _atualizarLinkConsulta();
  toast('Chave da NFS-e inserida 🧰 — confira o valor e a data');
}

/* nota (não deletada) do usuário com a MESMA chave NFC-e já registrada;
   ignora a que está sendo editada. Devolve a nota existente ou null. */
function _notaDuplicadaChave(chave, ignoreId) {
  const c = _digitos(chave);
  if (c.length !== 44) return null;
  return notas.find((n) => n.id !== ignoreId && !n.deleted && _digitos(n.chave_nfce) === c) || null;
}

/* Duplicata SEM chave NFC-e. As travas acima dependem da chave de 44
   dígitos, e cupom de restaurante, hospedagem e boa parte dos RDA não têm
   chave nenhuma — essas notas podiam ser lançadas duas vezes sem nenhum
   aviso, e era daí que vinha a maior parte dos lançamentos repetidos.
   Compara o que identifica a nota na prática: tipo, dia, valor e fornecedor
   (CNPJ quando existe, senão a razão social). */
function _notaSemelhante({ tipo, cnpj, razao, valor, data, ignoreId }) {
  return _acharDuplicata({ tipo, cnpj, razao_social: razao, valor, data }, ignoreId)?.nota || null;
}

/* ── Registros duplicados (detectar e avisar; NUNCA apagar sozinho) ──────
   Três sinais, do mais forte ao mais fraco:
   1. mesma chave de 44 dígitos;
   2. mesmo número da nota + mesmo fornecedor (CNPJ ou razão social) — vale
      para recibo, DANFE e NFS-e lidos por OCR, que não têm chave;
   3. mesmo tipo + mesmo dia + mesmo valor + mesmo fornecedor.
   Pedido em 16/09/2026 ("reconhecer recibos duplicados pelo OCR"). */
/* Mesmo fornecedor: CNPJ igual quando os dois têm; senão razão social igual
   (um recibo lido por OCR pode ter só o nome, e a nota antiga só o CNPJ). */
function _mesmoFornecedor(a, b) {
  // BrasilAPI.limpar('') devolve 14 zeros: zero não é CNPJ
  const cnpjDe = (x) => {
    const c = _digitos(x?.cnpj || '');
    return c.length === 14 && !/^0+$/.test(c) ? c : '';
  };
  const ca = cnpjDe(a),
    cb = cnpjDe(b);
  if (ca && cb) return ca === cb;
  const norm = (x) =>
    String(x || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, ' ');
  const ra = norm(a?.razao_social),
    rb = norm(b?.razao_social);
  return !!ra && ra === rb;
}
/* Número da nota; sem ele, o de dentro da chave de NF-e/NFC-e (modelo 55/65, posições 26 a 34), mesmo com a chave cortada
   na foto. Mesma conta de DuplicataNota::numeroDe no servidor. */
function _numeroDaNota(n) {
  const num = String(n.numero || '')
    .trim()
    .replace(/^0+/, '');
  if (num) return num;
  const k = _digitos(n.chave_nfce || '');
  if (k.length < 34 || k.length > 44 || !['55', '65'].includes(k.slice(20, 22))) return '';
  return k.slice(25, 34).replace(/^0+/, '');
}
function _placaDup(v) {
  return String(v || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}
function _motivoDuplicata(a, b) {
  const ka = _digitos(a.chave_nfce || ''),
    kb = _digitos(b.chave_nfce || '');
  if (ka.length === 44 && ka === kb) return 'chave';
  if (!_mesmoFornecedor(a, b)) return null;
  /* placa diferente nos dois lados = veículos diferentes (09/11/2026, EPR Triângulo R$ 14,50). Mesma regra do servidor. */
  const pla = _placaDup(a.placa),
    plb = _placaDup(b.placa);
  if (pla && plb && pla !== plb) return null;
  const na = _numeroDaNota(a),
    nb = _numeroDaNota(b);
  /* Pedágio (09/11/2026): a mesma praça cobra a mesma tarifa várias vezes no dia — quem separa os recibos é o número (SEQ)
     e a data. Número igual em outro dia não é duplicata; número diferente nunca é. Mesma regra de DuplicataNota no servidor. */
  /* recibo com placa também é pedágio (09/11/2026, caso do Pedro): os lançados antes da categoria Pedágio ficaram em Outros */
  const pedagio =
    a.subtipo === 'Pedágio' ||
    b.subtipo === 'Pedágio' ||
    !!String(a.placa || '').trim() ||
    !!String(b.placa || '').trim();
  const da = String(a.data || '').slice(0, 10),
    db = String(b.data || '').slice(0, 10);
  if (
    na &&
    na === nb &&
    (!a.serie || !b.serie || String(a.serie) === String(b.serie)) &&
    !(pedagio && da && db && da !== db)
  )
    return 'numero';
  /* número diferente nos dois lados separa em QUALQUER categoria (09/11/2026, Casa das Balanças nº 31703 e 31704 de R$ 70
     no mesmo dia, uma com a chave cortada na foto). Mesma regra de DuplicataNota no servidor. */
  if (na && nb && na !== nb) return null;
  /* hora impressa no recibo (09/11/2026): só a hora e o minuto (segundo lido errado pelo OCR não separa passagens).
     A hora só é gravada em recibo (documento Outro): vale em qualquer categoria. */
  const ha = String(a.hora || '').slice(0, 5),
    hb = String(b.hora || '').slice(0, 5);
  if (/^\d{2}:\d{2}$/.test(ha) && /^\d{2}:\d{2}$/.test(hb) && ha !== hb) return null;
  /* colaboradores diferentes (09/11/2026, pedido do Cleiton): fornecedor + dia + valor sozinho não junta notas de duas
     pessoas — a mesma praça e o mesmo restaurante cobram o mesmo valor de quem passa. Chave e número continuam valendo
     entre pessoas, e o Faturamento sem colaborador (dono nulo) continua conferido contra todos. Mesma regra do servidor. */
  if (a.user_id && b.user_id && a.user_id !== b.user_id) return null;
  const va = Math.round(Number(a.valor) * 100),
    vb = Math.round(Number(b.valor) * 100);
  if (va > 0 && va === vb && a.data && a.data === b.data && a.tipo === b.tipo && !_chavesDiferentes(a, b))
    return 'igual';
  return null;
}
/* Duas chaves diferentes são dois documentos, mesmo com fornecedor, dia e valor iguais (06/11/2026: NFS-e 214 e 215 de
   R$ 80 emitidas juntas). Só vale com chave do mesmo tipo nos DOIS lados. 'numero' não passa por aqui: chave lida do
   texto pode vir com um dígito errado. Mesma regra de chavesDiferentes em NotaController. */
function _chaveNfseDoLink(url) {
  const m = String(url || '').match(/(?:^|\D)(\d{50})(?:\D|$)/);
  return m ? m[1] : '';
}
function _chavesDiferentes(a, b) {
  const ka = _digitos(a.chave_nfce || ''),
    kb = _digitos(b.chave_nfce || '');
  if (ka.length === 44 && kb.length === 44 && ka !== kb) return true;
  const na = _chaveNfseDoLink(a.qr_url),
    nb = _chaveNfseDoLink(b.qr_url);
  return !!na && !!nb && na !== nb;
}
const _MOTIVO_DUP = {
  chave: 'mesma chave de acesso',
  nfse: 'mesma chave da NFS-e',
  numero: 'mesmo número de nota e fornecedor',
  igual: 'mesmo fornecedor, dia e valor',
};

/* ── Duplicata contra a EQUIPE inteira (21/10/2026) ─────────────────────
   _acharDuplicata só enxerga `notas`, que são as do PRÓPRIO usuário — e a
   nota de Faturamento sem colaborador (user_id nulo), ou a de outra pessoa,
   nunca está lá. Foi assim que a mesma nota lançada antes pelo Faturamento
   passou batido quando o colaborador lançou de novo: só a chave de 44
   dígitos era conferida no servidor. POST /notas/duplicada aplica as mesmas
   regras em TODAS as notas vivas e devolve ao colaborador comum só
   {existe, motivo, origem}; gestor/admin/contador recebem também a nota. */
const _ORIGEM_DUP = {
  sua: 'por você',
  faturamento: 'no Faturamento da empresa',
  colaborador: 'por outro colaborador da equipe',
};
function _candidataDoFormulario() {
  const v = parseFloat($('nf-valor').value);
  const qr = $('nf-qr-url').value || '';
  return {
    chave: _digitos($('nf-chave').value) || null,
    qr_url: qr && qr.length <= 2000 ? qr : null,
    tipo: $('nf-tipo').value || null,
    cnpj: _digitos($('nf-cnpj').value) || null,
    razao_social: $('nf-razao').value.trim() || null,
    valor: v > 0 ? v : null,
    data: $('nf-data').value || null,
    numero: ($('nf-numero').value || '').trim() || null,
    serie: ($('nf-serie').value || '').trim() || null,
    subtipo: $('nf-tipo').value === 'RDM' ? $('nf-subtipo').value || null : null,
    hora: _horaLimpa($('nf-hora').value),
    placa: _placaDup($('nf-placa').value) || null,
    user_id: _donoDoFormulario(),
  };
}
/* dono da nota no formulário, com a mesma conta de salvarNota; null = Faturamento sem colaborador */
function _donoDoFormulario() {
  if (_semColaboradorForcado) return null;
  return $('nf-owner-id')?.value || _notaPorId($('nf-id').value || null)?.user_id || user?.id || null;
}
/* o mesmo recorte, a partir de uma nota já gravada (restaurar da lixeira) */
function _candidataDeNota(n) {
  const v = Number(n.valor);
  const qr = n.qr_url || '';
  return {
    chave: _digitos(n.chave_nfce || '') || null,
    qr_url: qr && qr.length <= 2000 ? qr : null,
    tipo: n.tipo || null,
    cnpj: _digitos(n.cnpj || '') || null,
    razao_social: String(n.razao_social || '').trim() || null,
    valor: v > 0 ? v : null,
    data: String(n.data || '').slice(0, 10) || null,
    numero: String(n.numero || '').trim() || null,
    serie: String(n.serie || '').trim() || null,
    subtipo: n.subtipo || null,
    hora: _horaLimpa(n.hora),
    placa: String(n.placa || '').trim() || null,
    user_id: n.user_id || null,
  };
}
/* null = sem duplicata, ou sem como conferir agora (offline, lento, erro): a checagem local já valeu e nada é barrado às cegas */
let _dupEquipeSemResposta = false; // 27/11/2026: a última conferência na equipe não teve resposta (rede/servidor)
async function _duplicadaNaEquipe(cand, ignoreId) {
  _dupEquipeSemResposta = false;
  if (!sb || DEMO_MODE || !navigator.onLine) return null;
  try {
    const r = await sb.notas.duplicada({ ...cand, ignore_id: ignoreId || null });
    return r?.existe ? r : null;
  } catch (_) {
    _dupEquipeSemResposta = true;
    return null;
  }
}
/* chave de 44 dígitos e NFS-e identificam a nota sem dúvida: barram. Número e dia+valor podem ser coincidência: perguntam. */
const _dupEquipeBarra = (r) => r?.motivo === 'chave' || r?.motivo === 'nfse';
function _textoDuplicataEquipe(r) {
  const onde = _ORIGEM_DUP[r.origem] || 'pela equipe';
  const dono = r.nota?.dono_nome ? `\nLançada por: ${r.nota.dono_nome}` : '';
  const quem = r.nota ? `\n\n${_resumoNota(r.nota)}${dono}` : '';
  const aviso =
    r.origem === 'faturamento' ? '\n\nA empresa já pagou esta nota direto — lançar de novo conta duas vezes.' : '';
  return `Esta nota já foi lançada ${onde} (${_MOTIVO_DUP[r.motivo] || 'mesma nota'}).${quem}${aviso}`;
}
async function _barrarDuplicataEquipe(r) {
  await mostrarAviso(_textoDuplicataEquipe(r) + '\n\nNão precisa lançar de novo.');
  toast('Lançamento cancelado — a nota já existe', 'err');
}
function _acharDuplicata(candidata, ignoreId = null) {
  for (const n of notas) {
    if (n.id === ignoreId || n.deleted) continue;
    const m = _motivoDuplicata(candidata, n);
    if (m) return { nota: n, motivo: m };
  }
  return null;
}
/* Mapa id → {nota, motivo} para as listas (Home/Notas). Recalculado a cada
   render; para o volume de um ano isso é instantâneo. */
let _dupMapa = new Map();
/* 30/11/2026: gestor e admin conferem também contra a equipe — antes o selo e "O que falta corrigir" só olhavam as próprias
   notas. `daTela` são as notas que a tela acabou de buscar no servidor (a ficha): valem mais que a cópia do aparelho. */
function _recalcularDuplicatas(lista, daTela) {
  const porId = new Map();
  const daEquipe = _ehGestorOuAdmin() ? notasEquipe || [] : [];
  [daTela || [], lista || notas, daEquipe].forEach((l) =>
    l.forEach((n) => {
      if (n && !porId.has(n.id)) porId.set(n.id, n);
    })
  );
  _dupMapa = _mapaDuplicatas([...porId.values()]);
  return _dupMapa;
}
/* 08/11/2026: a conta virou função pura — o sino da gestão usa a mesma regra sobre as notas da EQUIPE sem mexer em _dupMapa
   (que é das listas de "Minhas notas"). */
function _mapaDuplicatas(lista) {
  /* 20/09/2026: era par a par (n²) — com 20 mil notas no aparelho do gestor
     eram 200 milhões de comparações a cada render. Agora agrupa em baldes
     (mesma chave; mesmo fornecedor+número; mesmo fornecedor+dia+valor+tipo)
     e só compara dentro do balde: linear. As regras são as de
     _motivoDuplicata, que continua valendo para o aviso na hora do lançamento. */
  const mapa = new Map();
  const vivas = (lista || []).filter((n) => n && !n.deleted);
  const marcar = (a, b, m) => {
    if (!mapa.has(a.id)) mapa.set(a.id, { nota: b, motivo: m });
    if (!mapa.has(b.id)) mapa.set(b.id, { nota: a, motivo: m });
  };
  const fornDe = (n) => {
    const c = _digitos(n.cnpj || '');
    if (c.length === 14 && !/^0+$/.test(c)) return 'c' + c;
    const r = String(n.razao_social || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, ' ');
    return r ? 'r' + r : null;
  };
  const baldes = new Map();
  const por = (chave, n) => {
    if (!chave) return;
    const b = baldes.get(chave);
    if (b) b.push(n);
    else baldes.set(chave, [n]);
  };
  for (const n of vivas) {
    const k = _digitos(n.chave_nfce || '');
    if (k.length === 44) por('K' + k, n);
    const f = fornDe(n);
    if (!f) continue;
    const num = _numeroDaNota(n);
    if (num) por('N' + f + '|' + num, n);
    const v = Math.round(Number(n.valor) * 100);
    if (v > 0 && n.data) por('I' + f + '|' + n.data + '|' + v + '|' + (n.tipo || ''), n);
  }
  for (const [chave, grupo] of baldes) {
    if (grupo.length < 2) continue;
    const motivo = chave[0] === 'K' ? 'chave' : chave[0] === 'N' ? 'numero' : 'igual';
    for (let i = 0; i < grupo.length; i++) {
      for (let j = i + 1; j < grupo.length; j++) {
        let m = motivo;
        if (motivo !== 'chave') {
          m = _motivoDuplicata(grupo[i], grupo[j]);
          if (!m) continue;
        } // confere a série e as chaves diferentes
        marcar(grupo[i], grupo[j], m);
      }
    }
  }
  return mapa;
}
function _resumoNota(n) {
  return [
    n.tipo,
    n.razao_social || (n.cnpj ? BrasilAPI.formatar(n.cnpj) : null),
    n.numero ? `nº ${n.numero}` : null,
    n.data ? fmtData(n.data) : null,
    brl(n.valor),
  ]
    .filter(Boolean)
    .join(' · ');
}
/* Depois da leitura (OCR/QR da foto) avisa na hora, antes de a pessoa
   preencher o resto — e oferece abrir a que já existe. */
function _avisarDuplicataAposLeitura() {
  const cand = {
    tipo: $('nf-tipo').value,
    data: $('nf-data').value,
    valor: parseFloat($('nf-valor').value),
    cnpj: _digitos($('nf-cnpj').value),
    razao_social: $('nf-razao').value,
    chave_nfce: $('nf-chave').value,
    qr_url: $('nf-qr-url').value,
    numero: $('nf-numero').value,
    serie: $('nf-serie').value,
    subtipo: $('nf-tipo').value === 'RDM' ? $('nf-subtipo').value : null,
    hora: $('nf-hora').value,
    placa: $('nf-placa').value,
    user_id: _donoDoFormulario(),
  };
  const d = _acharDuplicata(cand, $('nf-id').value || null);
  if (!d) {
    _avisarDuplicataDaEquipeAposLeitura().catch(() => {});
    return false;
  } // as do aparelho não casaram: confere a equipe/Faturamento
  /* não bloqueia mais (a janela do app é assíncrona): o aviso aparece por cima do
     formulário já preenchido; "Abrir a nota" leva à que existe, "Continuar" segue */
  pedirConfirmacao({
    mensagem: `⚠️ Parece registro duplicado (${_MOTIVO_DUP[d.motivo]}):\n\n${_resumoNota(d.nota)}\n\nAbrir a nota que já existe? Se continuar, este lançamento segue normalmente.`,
    confirmar: 'Abrir a nota',
    cancelar: 'Continuar este',
  }).then((abrir) => {
    if (abrir) {
      fecharFormNota();
      editarNota(d.nota.id);
    }
  });
  return true;
}
/* Mesma conferência, contra a EQUIPE e o Faturamento (21/10/2026), logo depois da leitura: o colaborador descobre
   antes de preencher o resto que a nota já foi lançada. Só avisa — o Salvar confere de novo e é ele que barra. */
async function _avisarDuplicataDaEquipeAposLeitura() {
  const idForm = $('nf-id').value || '';
  const r = await _duplicadaNaEquipe(_candidataDoFormulario(), idForm || null);
  /* a consulta demora um pouco: a pessoa pode ter fechado o formulário (ou aberto outra nota) nesse meio-tempo */
  if (
    !r ||
    r.origem === 'sua' ||
    $('nota-form-overlay').style.display === 'none' ||
    ($('nf-id').value || '') !== idForm
  )
    return;
  const podeAbrir = !!(r.nota?.id && _notaPorId(r.nota.id)); // gestor/admin/contador, com a nota já no aparelho
  const abrir = await pedirConfirmacao(
    podeAbrir
      ? {
          mensagem: `⚠️ ${_textoDuplicataEquipe(r)}\n\nAbrir a nota que já existe? Se continuar, este lançamento segue para conferência ao salvar.`,
          confirmar: 'Abrir a nota',
          cancelar: 'Continuar este',
        }
      : {
          mensagem: `⚠️ ${_textoDuplicataEquipe(r)}\n\nFechar este lançamento? Se continuar, o app confere de novo ao salvar.`,
          confirmar: 'Fechar este lançamento',
          cancelar: 'Continuar este',
        }
  );
  if (!abrir) return;
  fecharFormNota();
  if (podeAbrir) editarNota(r.nota.id);
}

/* Trava de reentrância do Salvar.
   Sem ela, um segundo toque durante os awaits (checagem online da chave,
   compressão do anexo, gravação) reentrava em salvarNota() com nf-id ainda
   vazio, e DB.saveNota gerava OUTRO uuid — duas notas iguais no banco.
   Aparecia mais em RDA porque a trava anti-duplicata existente depende da
   chave NFC-e, e cupom de restaurante costuma não ter chave. */
let _salvandoNota = false;
/* 30/11/2026: nota nova cuja foto o aparelho não conseguiu guardar. Salvar de novo grava na MESMA nota e ainda vale como
   lançamento novo (o lote segue, o aviso de atraso aparece). */
let _notaSemFotoId = null;
let _notaGravada = false; // a nota (e a foto) já estão no aparelho nesta tentativa?
async function salvarNota() {
  if (_salvandoNota) return;
  _salvandoNota = true;
  const btn = $('nf-btn-salvar');
  if (btn) btn.disabled = true;
  _notaGravada = false;
  try {
    await _salvarNotaInterno();
  } catch (e) {
    /* 30/11/2026: sem isto o carregamento sumia e a pessoa não sabia que nada tinha sido salvo */
    console.error('salvar nota:', e);
    if (_notaGravada) {
      toast('Nota salva no aparelho, mas a tela não atualizou — volte ao Início', 'err', 6000);
      return;
    }
    await mostrarAviso(
      '⚠️ A nota não foi salva.\n\n' +
        _motivoDeNaoSalvar(e) +
        '\n\nNão feche esta tela: libere espaço no celular, se for o caso, e toque em Salvar de novo.'
    );
  } finally {
    _salvandoNota = false;
    if (btn) btn.disabled = false;
  }
}

function _motivoDeNaoSalvar(e) {
  return /quota|space|full/i.test(String(e?.name || '') + ' ' + String(e?.message || e))
    ? 'O celular está sem espaço para guardar.'
    : 'O aparelho recusou a gravação (' + String(e?.message || e) + ').';
}

async function _salvarNotaInterno() {
  if (_ehContabilidade() && !$('nf-id').value) {
    toast('Contador corrige notas existentes; não lança nota nova', 'err');
    return;
  }
  const tipo = $('nf-tipo').value;
  let valor = parseFloat($('nf-valor').value);
  const data = $('nf-data').value;
  // sem valor ainda grava como "pendente" (0), mas sem anexo não grava
  if (!tipo || !data) {
    toast('Tipo e data são obrigatórios', 'err');
    return;
  }

  const futuro = _dataNoFuturo(data);
  if (futuro) {
    const nl = String.fromCharCode(10);
    await mostrarAviso(
      [
        futuro,
        '',
        'A nota registra um gasto que já aconteceu — não dá para lançar com data adiante de hoje.',
        '',
        'Confira a data no comprovante e corrija.',
      ].join(nl)
    );
    toast('Data no futuro — corrija antes de salvar', 'err');
    return;
  }

  if (window.Fechamento && !(await Fechamento.conferirAoSalvar())) return; // 06/11/2026: o aviso já está na tela do formulário

  /* 28/09/2026: achado corrigindo o Faturamento sem colaborador — estas duas
     linhas viviam MAIS ABAIXO (build 262), depois de já serem usadas aqui em
     cima (donoDaNota). const/let têm TDZ: toda vez que esta função rodava com
     data válida, `_notaAtual` estourava "Cannot access before initialization"
     — ou seja, NENHUMA nota vinha salvando desde o build 262. Subiu pra cá,
     antes do primeiro uso; o resto da função continua igual, só lendo o que
     já foi declarado. */
  const _idEdicao = $('nf-id').value || null;
  const _notaAtual = _notaPorId(_idEdicao);

  const donoDaNota = {
    user_id: _semColaboradorForcado ? null : $('nf-owner-id')?.value || _notaAtual?.user_id || user?.id,
  };
  const proibido = _consumidorProibido($('nf-consumidor').value, donoDaNota);
  if (proibido) {
    setLoading(false);
    const nl = String.fromCharCode(10);
    const ehCpf = _soDigitos(proibido).length === 11;
    const semCpfNoPerfil = ehCpf && !_cpfDoDono(donoDaNota);
    await mostrarAviso(
      [
        'Esta nota está no CPF/CNPJ ' + _formatarDoc(proibido) + ', que não é o da empresa.',
        '',
        'A nota precisa sair SEM consumidor identificado ou no CNPJ ' + _formatarDoc(CNPJ_EMPRESA) + '.',
        '',
        semCpfNoPerfil
          ? 'Se este CPF é o SEU — recarga de celular na sua linha, por exemplo —, cadastre-o no Perfil e o app deixa de barrar.'
          : 'Peça outra no caixa: esta não serve para a prestação de contas.',
      ].join(nl)
    );
    toast('Nota no CPF/CNPJ de outra pessoa — não dá para lançar', 'err');
    return;
  }

  /* ANEXO OBRIGATÓRIO — nota de prestação de contas sem comprovante não vale.
     Ao EDITAR, o anexo que a nota já tem no servidor conta: depois que a foto
     sobe, o blob local é apagado e `fotoBlob` fica null. Sem essa ressalva,
     nenhuma nota já sincronizada poderia mais ser corrigida.
     (_idEdicao/_notaAtual foram declarados mais acima, antes de donoDaNota) */
  const _temAnexoSalvo = !!(_notaAtual && (_notaAtual.foto_path || _notaAtual.foto_local));
  if (!fotoBlob && !_temAnexoSalvo) {
    toast('Anexe a foto ou o arquivo da nota antes de salvar', 'err');
    _pedirAnexoObrigatorio();
    return;
  }
  /* anexo vazio/ilegível (iPhone com o arquivo só na nuvem): não grava a nota com ele */
  if (fotoBlob && !(await _anexoUtilizavel(fotoBlob, null))) {
    _pedirAnexoObrigatorio();
    return;
  }
  /* anexo em branco (21/10/2026): rede de segurança — qualquer caminho que tenha deixado uma foto sem dados chegar até aqui */
  if (fotoBlob && (await _fotoEmBrancoBarrada(fotoBlob, null, 'salvar'))) {
    _pedirAnexoObrigatorio();
    return;
  }

  // TRAVA anti-duplicata (local): mesma chave já registrada por MIM bloqueia
  if (_notaDuplicadaChave($('nf-chave').value, $('nf-id').value || null)) {
    toast('⚠️ Esta nota já foi registrada (chave NFC-e duplicada).', 'err');
    return;
  }
  const semValor = isNaN(valor) || valor <= 0;
  if (semValor) valor = 0;

  /* 30/10/2026: recibo em branco não grava. Recibo (documento "outro" ou sem chave nem QR) sem valor, sem empresa/CNPJ,
     sem número e sem observação não diz nada além do anexo — vira linha vazia na planilha. Nota com chave/QR fica de fora
     (o servidor/leitura completa os dados depois). */
  const _ehReciboForm =
    ($('nf-documento').value || (_semChaveNemQr($('nf-chave').value, $('nf-qr-url').value) ? 'outro' : '')) === 'outro';
  if (
    _ehReciboForm &&
    semValor &&
    !$('nf-razao').value.trim() &&
    /^0*$/.test(BrasilAPI.limpar($('nf-cnpj').value)) &&
    !($('nf-numero').value || '').trim() &&
    !$('nf-obs').value.trim()
  ) {
    toast('Recibo em branco: informe pelo menos o valor, a empresa ou uma observação', 'err');
    return;
  }

  const cnpjRaw = BrasilAPI.limpar($('nf-cnpj').value);
  /* 24/09/2026: mês e ano SAEM DA DATA, sempre. Vinham dos campos escondidos
     nf-mes/nf-ano, que o filtro da tela ou a chave lida preenchiam — foi
     assim que uma nota de 22/09/2026 foi parar em 2045 e sumiu das listas. */
  const [mes, ano] = _mesAnoDaData(data);

  /* Só para nota sem chave: com chave, as travas acima já resolveram.
     Repetida encontrada: grava a nova e manda a anterior para a lixeira,
     sem perguntar. A exclusão é reversível (a nota fica na lixeira), o que
     torna o automatismo aceitável.
     Só remove automaticamente quando a anterior é do MESMO dono: um gestor
     enxerga as notas de toda a equipe, e apagar sozinho o lançamento de um
     colaborador por semelhança seria longe demais. */
  let _repetidaAnterior = null;
  let _confirmouSemelhante = false; // já respondeu "Lançar assim mesmo?" para uma nota SUA
  if (_digitos($('nf-chave').value).length !== 44) {
    const dup = _acharDuplicata(
      {
        tipo,
        cnpj: cnpjRaw,
        razao_social: $('nf-razao').value,
        valor,
        data,
        qr_url: $('nf-qr-url').value,
        numero: $('nf-numero').value,
        serie: $('nf-serie').value,
        subtipo: tipo === 'RDM' ? $('nf-subtipo').value : null,
        hora: $('nf-hora').value,
      },
      $('nf-id').value || null
    );
    const igual = dup?.nota || null;
    /* DESLIGADO: a remocao automatica estava mandando notas para a lixeira em
       lote, em intervalos curtos demais para serem manuais. Volta o aviso com
       confirmacao ate a causa estar entendida — nada e apagado sem que a
       pessoa mande. */
    if (igual) {
      const resumo = [
        igual.tipo,
        igual.razao_social || (igual.cnpj ? BrasilAPI.formatar(igual.cnpj) : null),
        igual.data ? fmtData(igual.data) : null,
        brl(igual.valor),
      ]
        .filter(Boolean)
        .join(' · ');
      const seguir = await pedirConfirmacao({
        mensagem:
          `Esta nota parece já ter sido lançada (${_MOTIVO_DUP[dup.motivo]}):\n\n` +
          resumo +
          '\n\nLançar assim mesmo? (nada será apagado)',
        confirmar: 'Lançar assim mesmo',
      });
      if (!seguir) {
        toast('Lançamento cancelado — a nota já existe', 'err');
        return;
      }
      _confirmouSemelhante = true;
    }
  }

  /* TRAVA de EQUIPE (online, 21/10/2026): a mesma nota já existe em QUALQUER pessoa ou no Faturamento (sem dono)?
     As conferências acima só enxergam as notas deste aparelho. Chave e NFS-e barram; número e dia+valor perguntam
     (sem rede ou com erro não bloqueia — ver _duplicadaNaEquipe). */
  /* 27/11/2026 (verificação de 26/11, fase 2 item 5): com sinal fraco esta conferência espera até 8 s e a tela ficava
     parada, sem sinal de vida — a pessoa tocava de novo ou achava que travou. Agora mostra o que está fazendo. */
  setLoading(true, 'Conferindo se a nota já foi lançada…');
  let _dupEq;
  try {
    _dupEq = await _duplicadaNaEquipe(_candidataDoFormulario(), _idEdicao);
  } finally {
    setLoading(false);
  }
  if (_dupEquipeSemResposta)
    toast(
      'Sem resposta do servidor para conferir notas repetidas — a nota segue; se for repetida, o gestor é avisado quando ela subir',
      'ok',
      5000
    );
  if (_dupEq) {
    if (_dupEquipeBarra(_dupEq)) {
      await _barrarDuplicataEquipe(_dupEq);
      return;
    }
    if (!(_confirmouSemelhante && _dupEq.origem === 'sua')) {
      const seguir = await pedirConfirmacao({
        mensagem: _textoDuplicataEquipe(_dupEq) + '\n\nLançar assim mesmo? (nada será apagado)',
        confirmar: 'Lançar assim mesmo',
      });
      if (!seguir) {
        toast('Lançamento cancelado — a nota já existe', 'err');
        return;
      }
    }
  }

  /* Faturamento sem colaborador: dono fica null de propósito — quem LANÇOU
     (created_by) continua sendo uma pessoa real (o gestor logado), só o
     "de quem é" (user_id) que fica em aberto. */
  const ownerId = _semColaboradorForcado ? null : $('nf-owner-id').value || _notaAtual?.user_id || user?.id || null;
  const createdBy = _notaAtual?.created_by || _notaAtual?.user_id || user?.id || null;
  /* 24/09/2026 — regra da empresa: a nota pode sair sem consumidor ou no
     CNPJ da Petermann & Morais. No CPF/CNPJ de terceiro ela não presta
     contas, e o lançamento para aqui. */
  const payload = {
    id: $('nf-id').value || undefined,
    base_formulario: _idEdicao ? _baseFormNota : undefined,
    tipo,
    valor,
    data,
    mes,
    ano,
    subtipo: tipo === 'RDM' ? $('nf-subtipo').value : null,
    pagamento:
      _pagamentoForcado ||
      ($('nf-pagamento-group')?.style.display !== 'none'
        ? $('nf-pagamento')?.value || 'cv'
        : _notaAtual?.pagamento || null),
    cnpj: /^0*$/.test(cnpjRaw) ? null : cnpjRaw, // 21/10/2026: limpar('') devolve 14 zeros — recibo sem CNPJ grava vazio, não zeros
    razao_social: $('nf-razao').value.trim() || null,
    observacao: $('nf-obs').value.trim() || null,
    chave_nfce: $('nf-chave').value || null,
    /* mes/ano vêm da data, sempre — ver _mesAnoDaData (24/09/2026) */
    documento: $('nf-documento').value || null,
    numero: ($('nf-numero').value || '').trim() || null,
    serie: ($('nf-serie').value || '').trim() || null,
    /* documento efetivo: select vazio sem chave nem QR também vira 'outro' mais abaixo */
    placa:
      ($('nf-documento').value || (_semChaveNemQr($('nf-chave').value, $('nf-qr-url').value) ? 'outro' : '')) ===
        'outro' && _ehPedagioNoForm()
        ? _placaLimpa($('nf-placa').value)
        : null,
    hora:
      ($('nf-documento').value || (_semChaveNemQr($('nf-chave').value, $('nf-qr-url').value) ? 'outro' : '')) ===
      'outro'
        ? _horaLimpa($('nf-hora').value)
        : null,
    portal_nfse:
      ($('nf-documento').value || (_semChaveNemQr($('nf-chave').value, $('nf-qr-url').value) ? 'outro' : '')) ===
        'outro' && _ehPedagioNoForm()
        ? _portalLimpo($('nf-portal').value)
        : null,
    qr_url: $('nf-qr-url').value || null,
    consumidor: $('nf-consumidor').value || null,
    uf: $('nf-uf').value || null,
    metodo_captura: $('nf-metodo').value || 'manual',
    user_id: ownerId,
    created_by: createdBy,
    updated_by: user?.id || ownerId || null,
    /* Nota extra (03/12/2026): só gestor/admin marcam, e só em nota de Faturamento; quem não é gestor/admin
       preserva o que já está guardado (o servidor também ignora o campo vindo dessas pessoas). */
    nota_extra: _ehGestorOuAdmin()
      ? _pagamentoForcado === 'empresa' && !!$('nf-nota-extra')?.checked
      : !!_notaAtual?.nota_extra,
    foto_local: null,
  };

  /* Ao editar, mantém o vínculo com o anexo que já está no servidor. O payload
     é montado só com os campos do formulário, e sem isto o save gravava o
     registro sem foto_path: a foto continuava no Supabase, mas a nota perdia a
     referência — sumia o 📎 e ela voltava a contar como "sem anexo".
     Se um anexo novo for enviado, o pushPending sobrescreve com o caminho certo. */
  if (_notaAtual?.foto_path) payload.foto_path = _notaAtual.foto_path;
  if (_notaAtual?.qr_url && !payload.qr_url) payload.qr_url = _notaAtual.qr_url;

  setLoading(true);
  try {
    /* URL real do QR: até aqui ela só existe em meta, indexada pela chave,
       porque no momento da leitura a nota ainda não tinha id. A partir do
       save ela viaja no próprio registro e sobe junto no sync — sem isso o
       link só funcionava no aparelho que escaneou. */
    if (!payload.qr_url && payload.chave_nfce) {
      const c = _digitos(payload.chave_nfce);
      if (c.length === 44) {
        try {
          payload.qr_url = (await DB.getMeta('qr_' + c)) || null;
        } catch (_) {}
      }
    }

    // anexo (foto / PDF / XML) — imagem é reduzida antes de guardar
    let anexoBlob = fotoBlob;
    let anexoExt = fotoExt || (fotoBlob ? _extDoArquivo(fotoBlob) : null);
    if (anexoBlob) {
      ({ blob: anexoBlob, ext: anexoExt } = await _comprimirImagem(anexoBlob, anexoExt));
      // marcador, não o blob: a cópia real fica na store 'fotos' e é apagada
      // quando sobe. Guardar o blob aqui enchia o aparelho para sempre.
      payload.foto_local = anexoExt || 'jpg';
    }
    /* documento: o que a pessoa escolheu; senão o que a chave/anexo dizem.
       Fica null só quando não há como saber — o cartão mostra "documento?". */
    if (!payload.documento) {
      const extRef = anexoExt || (_notaAtual?.foto_path ? String(_notaAtual.foto_path).split('.').pop() : '');
      payload.documento =
        _docPelaChave(payload.chave_nfce, extRef) ||
        (_ehUrlNfse(payload.qr_url) ? 'nfse' : null) ||
        (_semChaveNemQr(payload.chave_nfce, payload.qr_url) ? 'outro' : null);
    }

    const saved = await DB.saveNota(payload, user.id);

    const _removeuRepetida = false; // remocao automatica desligada

    if (anexoBlob) {
      try {
        await DB.saveFotoLocal(saved.id, anexoBlob, anexoExt);
      } catch (e) {
        /* a nota ficou, a foto não: o formulário passa a apontar para ela (Salvar de novo não cria outra) e a marca de
           "com anexo" sai, para não parecer completa se a pessoa desistir */
        console.error('guardar a foto:', e);
        if (!_idEdicao) _notaSemFotoId = saved.id;
        $('nf-id').value = saved.id;
        try {
          await DB.saveNota({ ...saved, foto_local: _notaAtual?.foto_local || null }, user.id);
        } catch (_) {}
        try {
          await carregarDadosLocais();
        } catch (_) {}
        setLoading(false);
        await mostrarAviso(
          '⚠️ A foto da nota não foi guardada.\n\n' +
            _motivoDeNaoSalvar(e) +
            '\n\nNão feche esta tela: libere espaço no celular, se for o caso, e toque em Salvar de novo.'
        );
        return;
      }
    }
    _notaGravada = true;
    const _ehNova = !_idEdicao || _idEdicao === _notaSemFotoId;
    _notaSemFotoId = null;
    if (anexoBlob && window.GDrive?.isConnected?.()) {
      const ownerId = saved.user_id || user.id;
      const ownerMeta = (ownerId && equipePorId[ownerId]) || { email: user.email, nome: user.nome };
      // upload do anexo com todos os dados da nota como metadados no Drive
      GDrive.uploadFotoComDados(
        anexoBlob,
        {
          ...saved,
          user_id: ownerId,
          user_email: ownerMeta.email || user.email,
          user_nome: ownerMeta.nome || user.nome,
        },
        anexoExt
      )
        .then(() => toast('Anexo salvo no Drive ☁️'))
        .catch((e) => toast('Drive anexo: ' + e.message, 'err'));
    }
    await syncBadge(false);
    window.Revisao?.salvou(saved); // corrigindo pela revisão da foto: volta nela, já na próxima nota
    fecharFormNota();
    /* 15/10/2026: corrigindo a nota pela ficha do colaborador (Equipe), a pessoa continua NA ficha, no mesmo ponto da tela — antes
       caía na lista de "Minhas notas" (gestor) ou voltava ao topo (Contador). A ficha lê do servidor: manda a fila primeiro. */
    const _naEquipe = viewAtual === 'equipe';
    const _naListaHoje = viewAtual === 'inicio' && _iniEqAberto; // corrigindo pela lista "Hoje na equipe" (07/11/2026): ela também lê do servidor
    const _naArquivos = viewAtual === 'arquivos'; // ✏️ das pastas (21/11/2026): a lista lê do servidor
    if (_naEquipe || _naListaHoje || _naArquivos) await _enviarFilaAntesDaFicha();
    if (_naListaHoje) _invalidarEquipeHoje();
    await carregarDadosLocais();
    /* A tela é reconferida DEPOIS da espera (a pessoa pode ter saído da Equipe). Sem rede a ficha não carrega (ela lê do servidor
       e só mostraria "Erro ao carregar"): fica como está, a correção segue na fila e o aviso abaixo diz isso. */
    if (viewAtual === 'equipe') {
      if (navigator.onLine) renderEquipe();
    } else if (_naArquivos)
      window.Arquivos?.recarregar?.(); // fica na pasta, com a lista atualizada
    /* 30/10/2026 (pedido do Paulo): lançando a partir de Despesas ou do Início, a pessoa FICA nessa tela para lançar a próxima —
       antes caía na lista de Minhas notas a cada nota salva. */
    else if (viewAtual === 'despesas') renderDespesas();
    else if (viewAtual === 'inicio') renderInicio();
    else if (_ehContabilidade()) renderEquipe();
    else renderNotas(); // Contador não tem 'Minhas notas'
    const _atraso = _ehNova ? _diasAtras(data) : null;
    toast(
      semValor
        ? '⚠️ Nota salva SEM valor — edite para completar'
        : _atraso >= LANC_DIAS_LIMITE
          ? `⏰ Nota salva, mas é de ${_atraso} dias atrás. Lance as notas no dia do gasto.`
          : _removeuRepetida
            ? 'Nota salva — a repetida anterior foi para a lixeira'
            : _naEquipe && !navigator.onLine
              ? 'Nota salva no aparelho — vai para o servidor quando a rede voltar'
              : 'Nota salva!',
      semValor || _atraso >= LANC_DIAS_LIMITE ? 'err' : 'ok',
      _atraso >= LANC_DIAS_LIMITE ? 6000 : 3000
    );
    syncToDrive().catch(() => {});
    if (sb && navigator.onLine)
      DB.sync(sb, user.id)
        .then(() => {})
        .catch(() => {});
    /* 30/10/2026 (pedido do Paulo): lançando várias notas de Faturamento, depois de salvar o app oferece lançar a próxima
       para a mesma pessoa (ou sem colaborador), sem voltar ao menu. */
    /* 20/11/2026: nota aberta pelo lançamento de várias notas — o lote abre a próxima (sem a pergunta abaixo) */
    if (_ehNova && window.LoteNotas?.salvou(saved)) {
      /* próxima nota do lote */
    } else if (_ehNova && saved.pagamento === 'empresa') {
      const dono = saved.user_id || null;
      const extra = !!saved.nota_extra; // a próxima continua extra
      setTimeout(async () => {
        const mais = await pedirConfirmacao({
          titulo: extra ? 'Nota extra salva ✅' : 'Nota de Faturamento salva ✅',
          mensagem: dono
            ? `Lançar mais uma nota para ${equipePorId[dono]?.nome || 'o mesmo colaborador'}?`
            : 'Lançar mais uma nota sem colaborador?',
          confirmar: 'Lançar mais',
          cancelar: 'Concluir',
        });
        if (!mais) return;
        const modo = await (extra ? _escolherModoNotaExtra() : _escolherModoFaturamento());
        const alvo = {
          user_id: dono,
          pagamento: 'empresa',
          semColaborador: !dono,
          ...(extra ? { nota_extra: true } : {}),
        };
        if (modo) _lancarFaturamento(alvo, modo);
      }, 400);
    }
  } finally {
    setLoading(false);
  }
}

async function editarNota(id) {
  const n = _notaPorId(id);
  if (!n) return;
  abrirFormNota(n);
}

/* Histórico da nota (06/11/2026, pedido do dono): quem mudou o quê, com antes e depois. Busca do servidor a cada abertura
   e não guarda no aparelho, porque traz nomes de outras pessoas. O registro só existe daqui para a frente. */
function _histNotaCampoHTML(r, c) {
  const val = (v) =>
    v === null || v === undefined || v === '' ? '<span class="hist-nota-vazio">vazio</span>' : esc(v);
  /* na criação e na exclusão só há um lado da conta; no anexo só há o fato, nunca o arquivo */
  const unico =
    r.acao === 'exclusao'
      ? c.antes
      : r.acao === 'criacao' || c.campo === 'anexo' || c.campo === 'fechamento'
        ? c.depois
        : undefined;
  return `<li class="hist-nota-campo"><b>${esc(c.rotulo)}:</b> ${
    unico !== undefined ? val(unico) : `<span class="hist-nota-antes">${val(c.antes)}</span> → ${val(c.depois)}`
  }</li>`;
}

function _histNotaHTML(registros) {
  let dia = '';
  return registros
    .map((r) => {
      const d = FusoBR.data(r.alterado_em);
      const cabecalho = d !== dia ? `<div class="hist-nota-dia">${esc(d)}</div>` : '';
      dia = d;
      return `${cabecalho}
      <div class="hist-nota-item">
        <div class="hist-nota-topo">
          <span class="hist-nota-acao">${esc(r.acao_rotulo)}</span>
          <span class="hist-nota-hora">${esc(FusoBR.hora(r.alterado_em, { hour: '2-digit', minute: '2-digit' }))}</span>
        </div>
        <div class="hist-nota-quem">${esc(r.por_nome)}${r.papel_rotulo ? ` · ${esc(r.papel_rotulo)}` : ''}</div>
        ${(r.campos || []).length ? `<ul class="hist-nota-campos">${r.campos.map((c) => _histNotaCampoHTML(r, c)).join('')}</ul>` : ''}
      </div>`;
    })
    .join('');
}

async function abrirHistoricoNota(id) {
  const n = _notaPorId(id);
  document.getElementById('hist-nota-overlay')?.remove();
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'hist-nota-overlay';
  ov.innerHTML = `
    <div class="modal-card" style="max-width:480px">
      <div class="modal-hd"><h3>🕘 Histórico da nota</h3>
        <button class="btn-icon-sm" aria-label="Fechar" onclick="document.getElementById('hist-nota-overlay')?.remove()">✕</button></div>
      <div class="modal-bd">
        ${n ? `<p class="hist-nota-resumo">${esc(n.razao_social || 'Sem empresa')} · ${brl(Number(n.valor) || 0)} · ${fmtData(n.data)}</p>` : ''}
        <div class="hist-nota-lista"><p class="hist-nota-aviso">Buscando…</p></div>
      </div>
    </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => {
    if (e.target === ov) ov.remove();
  });

  const lista = ov.querySelector('.hist-nota-lista');
  const aviso = (texto) => {
    lista.innerHTML = `<p class="hist-nota-aviso">${esc(texto)}</p>`;
  };
  if (!sb || !navigator.onLine) {
    aviso('O histórico fica no servidor: conecte-se à internet para ver.');
    return;
  }
  const semRegistro = 'Sem alterações registradas desde 06/11/2026';
  try {
    const r = await sb.notas.historico(id);
    if (r?.disponivel === false) {
      aviso('O histórico ainda não está ativo no servidor.');
      return;
    }
    if (r?.registros?.length) lista.innerHTML = _histNotaHTML(r.registros);
    else aviso(semRegistro);
  } catch (e) {
    /* 404: nota que ainda está na fila deste aparelho, ou que não existe mais para quem pergunta */
    aviso(
      e?.status === 404 ? semRegistro : 'Não deu para buscar o histórico agora. Confira a internet e tente de novo.'
    );
  }
}

/* Correção de grupo pelo gestor (23/09/2026): o colaborador lançou em RDA o
   que era RDM (ou o contrário) e só o gestor conserta, sem abrir o formulário
   inteiro nem mexer no anexo. Vai direto ao servidor — a nota é de outra
   pessoa e não pode entrar no IndexedDB de quem corrige. */
const _GRUPOS = [
  { tipo: 'RDA', subtipo: null, rotulo: 'RDA', nota: 'alimentação' },
  { tipo: 'RDM', subtipo: 'Abastecimento', rotulo: 'RDM · Abastecimento', nota: 'combustível' },
  { tipo: 'RDM', subtipo: 'Hospedagem', rotulo: 'RDM · Hospedagem', nota: 'pousada, hotel' },
  { tipo: 'RDM', subtipo: 'Pedágio', rotulo: 'RDM · Pedágio', nota: 'praça de pedágio' },
  {
    tipo: 'RDM',
    subtipo: 'Manutenção de Veículos',
    rotulo: 'RDM · Manutenção de Veículos',
    nota: 'oficina, peças, revisão',
  },
  { tipo: 'RDM', subtipo: 'Exames', rotulo: 'RDM · Exames', nota: 'admissional, periódico, demissional' },
  { tipo: 'RDM', subtipo: 'Outros', rotulo: 'RDM · Outros', nota: 'demais gastos' },
];

/* Locação de Veículos (30/10/2026): categoria só da pasta Faturamento — é a que o gestor pode escolher ao mover uma nota faturada. */
const _GRUPOS_FAT = [
  ..._GRUPOS,
  { tipo: 'RDM', subtipo: 'Locação de Veículos', rotulo: 'RDM · Locação de Veículos', nota: 'aluguel de carro' },
  { tipo: 'RDM', subtipo: 'Contabilidade', rotulo: 'RDM · Contabilidade', nota: 'serviços de contabilidade' },
  ...IMPOSTOS.map((i) => ({ tipo: 'RDM', subtipo: 'Imposto - ' + i, rotulo: 'RDM · Imposto - ' + i, nota: 'imposto' })),
];

function corrigirGrupoNota(id) {
  const n = _notaPorId(id);
  if (!n) {
    toast('Nota não encontrada', 'err');
    return;
  }
  _modalGrupoNota(n, n.pagamento === 'empresa' ? _GRUPOS_FAT : _GRUPOS);
}

function _modalGrupoNota(n, grupos) {
  const atual = (g) =>
    g.tipo === n.tipo && (g.tipo === 'RDA' || String(g.subtipo || '') === String(n.subtipo || 'Outros'));
  const ov = document.createElement('div');
  ov.className = 'modal-overlay open';
  ov.id = 'grupo-overlay';
  ov.innerHTML = `
    <div class="modal-card" style="max-width:420px">
      <div class="modal-hd"><h3>🔀 Corrigir grupo</h3>
        <button class="btn-icon-sm" onclick="document.getElementById('grupo-overlay')?.remove()">✕</button></div>
      <div class="modal-bd">
        <p style="margin:0 0 4px;opacity:.75;font-size:14.5px">${esc(n.razao_social || 'Sem empresa')} · ${brl(Number(n.valor) || 0)} · ${fmtData(n.data)}<br>
        Lançado por <b>${esc(_rotuloProprietario(n))}</b> em <b>${esc(n.tipo)}${n.subtipo ? ' · ' + esc(n.subtipo) : ''}</b>.</p>
        <div class="grupo-opcoes">
          ${grupos
            .map(
              (g) => `
            <button class="btn btn-full ${atual(g) ? 'btn-primary' : 'btn-outline'}" style="justify-content:flex-start;margin-bottom:8px"
                    ${atual(g) ? 'disabled' : ''}
                    data-nota="${_at(n.id)}"
                    onclick="_aplicarGrupoNota(this.dataset.nota, '${g.tipo}', ${g.subtipo ? "'" + g.subtipo + "'" : 'null'}, this)">
              ${atual(g) ? '✅ ' : ''}${g.rotulo} <span style="margin-left:6px;opacity:.7;font-size:13px;font-weight:600">${g.nota}</span>
            </button>`
            )
            .join('')}
        </div>
        <p style="opacity:.75;font-size:13px;margin-bottom:0">Muda só o grupo — valor, anexo e empresa ficam como estão. O anexo acompanha o novo grupo sozinho na pasta de <b>Arquivos</b>.</p>
      </div>
    </div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => {
    if (e.target === ov) ov.remove();
  });
}

/* Pasta Faturamento (Arquivos), 30/10/2026: o gestor muda a categoria ou manda para a lixeira uma nota já lançada. A nota pode
   ser de qualquer pessoa (ou de ninguém), então tudo vai direto ao servidor e nada entra no IndexedDB de quem corrige. */
function faturadaMoverNota(n) {
  if (!n?.id) return;
  _modalGrupoNota(n, n.pagamento === 'empresa' ? _GRUPOS_FAT : _GRUPOS); // também nas pastas de colaborador (05/11/2026)
}

/* ✏️ na lista das pastas de Arquivos (21/11/2026, pedido do Cleiton com print): a lista traz só parte dos campos (sem chave,
   série, hora…), e salvar o formulário com ela apagaria o resto. Busca a nota inteira no servidor e abre o formulário de
   sempre; ao salvar, a lista de Arquivos se atualiza no lugar (salvarNota). */
async function arquivosEditarNota(n) {
  if (!n?.id) return;
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para editar a nota daqui', 'err');
    return;
  }
  setLoading(true, 'Abrindo a nota…');
  let inteira = null;
  try {
    const r = await sb.notas.list({ id: n.id });
    inteira = (Array.isArray(r) ? r : r?.data || []).find((x) => x.id === n.id) || null;
  } catch (_) {
    inteira = null;
  } finally {
    setLoading(false);
  }
  if (!inteira) {
    toast('Não consegui abrir a nota agora. Tente de novo.', 'err');
    return;
  }
  inteira.server_updated_at = inteira.updated_at || null;
  _notasDesenhadas.set(inteira.id, inteira);
  abrirFormNota(inteira);
}

async function faturadaExcluirNota(n) {
  if (!n?.id) return;
  if (!_ehGestorOuAdmin()) {
    toast('Só gestor ou admin excluem nota', 'err');
    return;
  }
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para excluir', 'err');
    return;
  }
  const ok = await pedirConfirmacao({
    titulo: 'Excluir esta nota faturada?',
    mensagem: `${n.razao_social || 'Sem empresa'} · ${brl(Number(n.valor) || 0)} · ${fmtData(n.data)}

Vai para a lixeira (Apagados) e sai do Faturamento e das planilhas. Dá para restaurar de lá.`,
    confirmar: 'Excluir',
    perigo: true,
  });
  if (!ok) return;
  setLoading(true, 'Excluindo…');
  try {
    await sb.notas.lixeira(n.id, true);
    toast('Nota enviada para a lixeira');
    window.Arquivos?.recarregar?.();
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
  } finally {
    setLoading(false);
  }
}

async function _aplicarGrupoNota(id, tipo, subtipo, btn) {
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para corrigir', 'err');
    return;
  }
  const n = _notaPorId(id);
  if (btn) btn.disabled = true;
  try {
    const r = await sb.notas.corrigirTipo(id, tipo, subtipo);
    const nova = r?.nota || {};
    if (n) {
      n.tipo = nova.tipo || tipo;
      n.subtipo = 'subtipo' in nova ? nova.subtipo : subtipo;
    }
    document.getElementById('grupo-overlay')?.remove();
    toast(r?.mudou === false ? 'Já estava nesse grupo' : `Corrigido para ${tipo}${subtipo ? ' · ' + subtipo : ''} ✅`);
    if (viewAtual === 'arquivos') window.Arquivos?.recarregar?.();
    else if (viewAtual === 'equipe' && n?.user_id && window.Gestor?.abrir) Gestor.abrir(n.user_id);
    else if (viewAtual === 'equipe') switchView('equipe');
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
    if (btn) btn.disabled = false;
  }
}

/* Uma janela só: o que será excluído + digitar EXCLUIR (eram um confirm e um
   prompt em sequência). Devolve Promise<boolean>. */
async function confirmarExclusaoNota(id) {
  const n = _notaPorId(id);
  if (!n) {
    toast('Nota não encontrada', 'err');
    return false;
  }
  const detalhes = [
    n.tipo,
    n.subtipo,
    n.data ? fmtData(n.data) : null,
    Number.isFinite(Number(n.valor)) ? brl(Number(n.valor)) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const ok = await pedirPalavra({
    titulo: 'Excluir esta nota?',
    mensagem: (detalhes ? `${detalhes}\n\n` : '') + 'Esta ação remove a nota do aplicativo e do backup remoto.',
    confirmar: 'Excluir',
  });
  if (!ok) toast('Exclusão cancelada', 'err');
  return ok;
}

async function excluirNota(id) {
  if (_ehContabilidade()) {
    toast('Contador só consulta e baixa', 'err');
    return;
  }
  if (await window.Fechamento?.barrarNotas([_notaPorId(id)])) return;
  if (!(await confirmarExclusaoNota(id))) return;
  await DB.softDeleteNota(id);
  await syncBadge(false);
  /* excluindo pela ficha do colaborador (Equipe): fica na ficha, no mesmo ponto — e ela lê do servidor, então a fila vai antes */
  const _naEquipe = viewAtual === 'equipe';
  const _naListaHoje = viewAtual === 'inicio' && _iniEqAberto; // excluindo pela lista "Hoje na equipe" do Início (07/11/2026)
  if (_naEquipe || _naListaHoje) {
    setLoading(true, _naEquipe ? 'Atualizando a ficha…' : 'Atualizando as notas de hoje…');
    try {
      await _enviarFilaAntesDaFicha();
    } finally {
      setLoading(false);
    }
  }
  if (_naListaHoje) _invalidarEquipeHoje();
  await carregarDadosLocais();
  if (viewAtual === 'lixeira') renderNotasApagadas();
  else if (viewAtual === 'equipe') {
    if (navigator.onLine) renderEquipe();
  } // sem rede a ficha não carrega: fica como está, a exclusão segue na fila
  else if (viewAtual === 'inicio')
    renderInicio(); // fica no Início (antes pulava para Minhas notas)
  else renderNotas();
  syncToDrive().catch(() => {});
  if (sb && navigator.onLine) DB.sync(sb, user.id).catch(() => {});
  toast('Nota enviada para a lixeira');
}

/* ── Exclusão de várias notas de uma vez (05/10/2026) ────────
   "Selecionar" mostra uma caixinha em cada cartão da lista (Notas e ficha do
   colaborador). "Marcar todas" vale só para o que está na tela: o filtro
   RDA/RDM esconde cartões, e escondido não entra na seleção. Cada nota vai
   para a lixeira pelo mesmo caminho da exclusão individual (softDeleteNota). */
const _selNotas = new Set();

function selNotasBarraHTML(modo = 'notas') {
  /* data-rotulo: _selNotasAtualizar acrescenta o número ("🗑 Excluir 3") */
  const acoes =
    modo === 'lixeira'
      ? `<button class="btn btn-sm btn-primary sel-acao" data-rotulo="♻️ Restaurar" onclick="restaurarNotasSelecionadas()" disabled>♻️ Restaurar</button>
    <button class="btn btn-sm btn-danger-outline sel-acao" data-rotulo="🗑 Apagar definitivo" onclick="apagarDefinitivoSelecionadas()" disabled>🗑 Apagar definitivo</button>`
      : `<button class="btn btn-sm btn-danger-outline sel-acao" data-rotulo="🗑 Excluir" onclick="excluirNotasSelecionadas()" disabled>🗑 Excluir</button>`;
  return `<div id="nota-selbar" class="cdet-selbar" style="display:none">
    <span class="sel-qtd"></span>
    <a href="#" onclick="event.preventDefault();marcarTodasNotas(true)">marcar todas</a>
    <a href="#" onclick="event.preventDefault();marcarTodasNotas(false)">limpar</a>
    ${acoes}
    <button class="btn btn-sm btn-outline" onclick="selecionarNotas(false)">Cancelar</button>
  </div>`;
}

function _selNotasChks() {
  return [...document.querySelectorAll('#notas-list .nota-chk')];
}
function _selNotasVisiveis() {
  return _selNotasChks().filter((c) => c.closest('.nota-card').style.display !== 'none');
}

function _selNotasAtualizar() {
  const barra = $('nota-selbar');
  if (!barra) return;
  const vis = new Set(_selNotasVisiveis().map((c) => c.value));
  [..._selNotas].forEach((id) => {
    if (!vis.has(id)) _selNotas.delete(id);
  });
  const n = _selNotas.size;
  barra.querySelector('.sel-qtd').textContent = n ? `${n} selecionada${n > 1 ? 's' : ''}` : 'Nenhuma selecionada';
  barra.querySelectorAll('.sel-acao').forEach((b) => {
    b.disabled = !n;
    b.textContent = n ? `${b.dataset.rotulo} ${n}` : b.dataset.rotulo;
  });
  _selNotasChks().forEach((c) => {
    c.checked = _selNotas.has(c.value);
    c.closest('.nota-card').classList.toggle('sel', c.checked);
  });
}

function selecionarNotas(ligar) {
  const lista = $('notas-list'),
    barra = $('nota-selbar');
  if (!lista || !barra) return;
  _selNotas.clear();
  lista.classList.toggle('nota-sel-on', !!ligar);
  barra.style.display = ligar ? 'flex' : 'none';
  $('nota-selbtn')?.classList.toggle('on', !!ligar);
  /* com a seleção ligada, tocar no cartão marca/desmarca (botões e links seguem normais) */
  lista.onclick = ligar
    ? (e) => {
        if (e.target.closest('button,a,input')) return;
        const c = e.target.closest('.nota-card')?.querySelector('.nota-chk');
        if (c) marcarNota(c.value, !c.checked);
      }
    : null;
  _selNotasAtualizar();
}

function marcarNota(id, on) {
  on ? _selNotas.add(id) : _selNotas.delete(id);
  _selNotasAtualizar();
}

function marcarTodasNotas(on) {
  _selNotas.clear();
  if (on) _selNotasVisiveis().forEach((c) => _selNotas.add(c.value));
  _selNotasAtualizar();
}

async function excluirNotasSelecionadas() {
  if (_ehContabilidade()) {
    toast('Contador só consulta e baixa', 'err');
    return false;
  }
  const vis = new Set(_selNotasVisiveis().map((c) => c.value));
  const lista = [..._selNotas]
    .filter((id) => vis.has(id))
    .map(_notaPorId)
    .filter(Boolean);
  if (!lista.length) {
    toast('Nenhuma nota selecionada', 'err');
    return false;
  }
  if (await window.Fechamento?.barrarNotas(lista)) return false;
  if (lista.some(_ehNotaDeOutroUsuario) && !_ehGestorOuAdmin()) {
    toast('Só gestor ou admin exclui a nota de outra pessoa', 'err');
    return false;
  }
  const soma = lista.reduce((s, n) => s + (Number(n.valor) || 0), 0);
  const donos = [
    ...new Set(
      lista.map((n) =>
        _ehNotaDeOutroUsuario(n)
          ? equipePorId[n.user_id]?.nome || 'outro colaborador'
          : n.user_id
            ? 'você'
            : 'sem colaborador'
      )
    ),
  ];
  const ok = await pedirPalavra({
    titulo: `Excluir ${lista.length} nota${lista.length > 1 ? 's' : ''}?`,
    mensagem: `Notas de ${donos.join(', ')}.\n\nSoma: ${brl(soma)}\n\nElas vão para a lixeira (Notas → 🗑 Apagados) e saem do saldo e das planilhas.`,
    confirmar: `Excluir ${lista.length}`,
  });
  if (!ok) {
    toast('Exclusão cancelada', 'err');
    return false;
  }

  /* a exclusão é local + fila de sincronização: só funciona para nota que está
     neste aparelho (a de colaborador entra pelo pull da equipe) */
  const locais = new Set(
    [
      ...(await DB.getNotasUser(user.id, true).catch(() => [])),
      ...(await DB.getNotasEquipe(user.id).catch(() => [])),
    ].map((n) => n.id)
  );

  setLoading(true);
  let feitas = 0,
    falhou = 0;
  try {
    for (const n of lista) {
      if (!locais.has(n.id)) {
        falhou++;
        continue;
      }
      try {
        await DB.softDeleteNota(n.id);
        feitas++;
      } catch (_) {
        falhou++;
      }
    }
    await syncBadge(false);
    /* a ficha do colaborador lê do servidor: sem enviar antes, a nota reapareceria */
    if (feitas && sb && navigator.onLine) await _enviarFilaAntesDaFicha();
    await carregarDadosLocais();
    if (viewAtual === 'equipe') renderEquipe();
    else if (viewAtual === 'lixeira') renderNotasApagadas();
    else renderNotas();
    syncToDrive().catch(() => {});
  } finally {
    setLoading(false);
  }
  _selNotas.clear();
  toast(
    falhou
      ? `${feitas} nota${feitas === 1 ? '' : 's'} na lixeira, ${falhou} não deu para excluir neste aparelho`
      : feitas === 1
        ? 'Nota enviada para a lixeira'
        : `${feitas} notas enviadas para a lixeira`,
    falhou ? 'err' : undefined
  );
  return feitas > 0;
}

/* Lixeira em lote (05/10/2026): os itens marcados (e visíveis) voltam para as
   notas ou saem do sistema de vez. Cópia "só neste aparelho" (_orfa) não tem
   caixinha — continua com o "Limpar daqui" de cada cartão. */
async function _lixeiraSelecionados() {
  const vis = new Set(_selNotasVisiveis().map((c) => c.value));
  const arq = new Map((await DB.getDeletedNotasUser(user.id).catch(() => [])).map((n) => [n.id, n]));
  return [..._selNotas]
    .filter((id) => vis.has(id))
    .map((id) => arq.get(id))
    .filter(Boolean);
}

function _somaNotas(lista) {
  return lista.reduce((s, n) => s + (Number(n.valor) || 0), 0);
}

async function restaurarNotasSelecionadas() {
  const lista = await _lixeiraSelecionados();
  if (!lista.length) {
    toast('Nenhum lançamento selecionado', 'err');
    return false;
  }
  if (await window.Fechamento?.barrarNotas(lista)) return false;
  const dups = lista.filter((n) => _dupNaLixeira(n)).length;
  const ok = await pedirConfirmacao({
    titulo: `Restaurar ${lista.length} lançamento${lista.length > 1 ? 's' : ''}?`,
    mensagem:
      `Soma: ${brl(_somaNotas(lista))}\n\nEles voltam para as notas, no saldo e nas planilhas.` +
      (dups ? `\n\n⚠️ ${dups} já ${dups > 1 ? 'têm' : 'tem'} uma nota igual ativa: restaurar vai duplicar.` : ''),
    confirmar: `Restaurar ${lista.length}`,
  });
  if (!ok) return false;

  setLoading(true);
  let feitas = 0,
    falhou = 0;
  try {
    for (const n of lista) {
      try {
        (await DB.restoreNota(n.id)) ? feitas++ : falhou++;
      } catch (_) {
        falhou++;
      }
    }
    await carregarDadosLocais();
    renderNotasApagadas();
    syncToDrive().catch(() => {});
    if (sb && navigator.onLine) DB.sync(sb, user.id).catch(() => {});
  } finally {
    setLoading(false);
  }
  toast(
    falhou
      ? `${feitas} restaurado${feitas === 1 ? '' : 's'}, ${falhou} não deu`
      : feitas === 1
        ? 'Lançamento restaurado'
        : `${feitas} lançamentos restaurados`,
    falhou ? 'err' : undefined
  );
  return feitas > 0;
}

async function apagarDefinitivoSelecionadas() {
  const marcadas = await _lixeiraSelecionados();
  if (!marcadas.length) {
    toast('Nenhum lançamento selecionado', 'err');
    return false;
  }
  const lista = marcadas.filter(_podeApagarDefinitivo);
  if (!lista.length) {
    toast('Só o dono da nota, o gestor ou o admin pode apagar em definitivo', 'err');
    return false;
  }
  if (await window.Fechamento?.barrarNotas(lista)) return false;
  /* sem internet apagaria só aqui e o servidor traria a nota de volta */
  if (!sb || !navigator.onLine) {
    toast('Precisa de internet para apagar em definitivo', 'err');
    return false;
  }
  const semPermissao = marcadas.length - lista.length;
  const ok = await pedirPalavra({
    titulo: `Apagar ${lista.length} em definitivo`,
    mensagem:
      `Soma: ${brl(_somaNotas(lista))}\n\nAs notas e os anexos saem do sistema para sempre. Não vão para a lixeira e não há como restaurar.` +
      (semPermissao
        ? `\n\n${semPermissao} sem permissão para isso ${semPermissao > 1 ? 'ficam' : 'fica'} na lixeira.`
        : ''),
    confirmar: `Apagar ${lista.length}`,
  });
  if (!ok) return false;

  setLoading(true);
  let feitas = 0,
    falhou = 0;
  try {
    for (const n of lista) {
      try {
        await sb.notas.delete(n.id); // linha + anexo no servidor; só depois some daqui
        await DB.purgeNotaLocal(n.id);
        feitas++;
      } catch (e) {
        if (e?.status === 404) {
          await DB.purgeNotaLocal(n.id);
          feitas++;
        } // já não existia no servidor
        else falhou++;
      }
    }
    await carregarDadosLocais();
    renderNotasApagadas();
  } finally {
    setLoading(false);
  }
  toast(
    falhou
      ? `${feitas} apagado${feitas === 1 ? '' : 's'} em definitivo, ${falhou} não deu`
      : feitas === 1
        ? 'Lançamento apagado em definitivo'
        : `${feitas} lançamentos apagados em definitivo`,
    falhou ? 'err' : undefined
  );
  return feitas > 0;
}

/* Anterior/próxima no visualizador (pedido 16/10/2026): a sequência é a dos
   botões de anexo VISÍVEIS na tela no momento em que a foto abre (Minhas
   notas, ficha da Equipe, lista da faixa) — na ordem em que aparecem. */
let _fotoSeq = [];

function _sequenciaDeAnexosVisiveis() {
  const ids = [];
  document.querySelectorAll('[onclick*="verFoto("]').forEach((el) => {
    if (!el.offsetParent) return; // fora da tela / aba escondida
    const oc = el.getAttribute('onclick') || '';
    /* verFoto('id') (forma antiga) ou verFoto(this.dataset.xxx) (id no data-*, sem XSS) */
    const m = /(?:^|[^.\w])verFoto\('([^']+)'\)/.exec(oc);
    const d = m ? null : /(?:^|[^.\w])verFoto\(this\.dataset\.(\w+)\)/.exec(oc);
    const id = m ? m[1] : d ? el.dataset[d[1]] : '';
    if (id && !ids.includes(id)) ids.push(id);
  });
  return ids;
}

function _atualizarSetasFoto(id) {
  const i = _fotoSeq.indexOf(id);
  const mostra = _fotoSeq.length > 1 && i >= 0;
  const ant = $('foto-viewer-ant'),
    prox = $('foto-viewer-prox');
  if (!ant || !prox) return;
  ant.style.display = mostra ? 'flex' : 'none';
  prox.style.display = mostra ? 'flex' : 'none';
  ant.style.opacity = i > 0 ? '1' : '.3';
  prox.style.opacity = i >= 0 && i < _fotoSeq.length - 1 ? '1' : '.3';
}

async function fotoViewerVizinha(dir) {
  if (window.Revisao?.ativa()) return window.Revisao.ir(dir);
  const atual = _fotoViewerAtual?.id;
  let i = _fotoSeq.indexOf(atual);
  if (i < 0) return;
  for (i += dir; i >= 0 && i < _fotoSeq.length; i += dir) {
    if (await verFoto(_fotoSeq[i], true)) return; // pula só o que não tem anexo
  }
}

async function verFoto(id, navegando) {
  const n = _notaPorId(id);
  if (!n) return false;
  /* 30/11/2026 (fase 2): gestor, admin e contador revisam na própria foto (js/revisao.js). Os dados aparecem na hora,
     o anexo chega depois, e a nota sem anexo também entra na sequência. */
  const noFormulario = ['flex', 'block'].includes($('nota-form-overlay')?.style.display); // "⤢ Abrir" do formulário: só o anexo
  const revisa = !!window.Revisao?.vale() && !noFormulario;
  if (!navegando) _fotoSeq = revisa ? window.Revisao.sequencia(id) : _sequenciaDeAnexosVisiveis();
  const vez = ++_fotoVez;
  if (revisa) {
    _mostrarViewer({ id, url: '', revisao: true, aviso: 'Carregando o anexo…' });
    window.Revisao.mostrar(id, _fotoSeq);
  }

  let url = null,
    ext = null,
    blob = null;

  // 1. anexo local (IndexedDB)
  const local = await DB.getFotoLocal(id);
  if (local?.blob) {
    blob = local.blob;
    url = URL.createObjectURL(local.blob);
    ext = local.ext || _extDoArquivo(local.blob);
  }

  /* 2. Servidor (URL assinada) — ANTES do Drive. A URL do Drive leva o
     token na query (?alt=media&access_token=…), formato que a API do Google
     não aceita mais para autorizar: a imagem não carrega e o visualizador
     abria vazio, mesmo com o arquivo íntegro no servidor. */
  if (!url && n.foto_path && sb) {
    const assinada = await sb.fotos.url(n.foto_path).catch(() => null);
    if (assinada) {
      url = assinada;
      ext = _extDeUrl(n.foto_path);
    }
  }

  // 3. Google Drive — último recurso (nota que só existe no Drive)
  if (!url) {
    const driveUrl = GDrive.getFotoUrl?.(id);
    if (driveUrl) {
      url = driveUrl;
      ext = GDrive.getFotoExt?.(id) || _extDeUrl(n.foto_path || '');
    }
  }

  if (vez !== _fotoVez) return false; // fechou ou trocou de nota enquanto carregava
  if (!url) {
    if (!revisa) {
      if (!navegando) toast('Anexo não encontrado', 'err');
      return false;
    }
    _mostrarViewer({
      id,
      url: '',
      revisao: true,
      aviso:
        n.foto_path || n.foto_local
          ? 'Não deu para abrir o anexo agora.' + (navigator.onLine ? '' : ' Sem internet, ele fica no servidor.')
          : '📎 Nota sem anexo',
    });
    return true;
  }

  _mostrarViewer({
    id,
    url,
    ext,
    blob,
    revisao: revisa,
    nome: _nomeDoAnexo(
      `${n.tipo}_${String(n.data || '').slice(0, 10)}_${Math.round((Number(n.valor) || 0) * 100)}`,
      ext
    ),
    html: esc(`${n.tipo}${n.subtipo ? ' · ' + n.subtipo : ''} · ${fmtData(n.data)} · ${brl(n.valor)}`),
  });
  if (!revisa) _atualizarSetasFoto(id);
  return true;
}

function _nomeDoAnexo(base, ext) {
  const semExt = String(base || 'anexo').replace(/[.](jpe?g|png|webp|heic|heif|pdf|xml)$/i, '');
  return `${semExt}.${ext || 'jpg'}`.replace(/[^\w.-]+/g, '_');
}

/* Um visualizador para foto, PDF e XML (07/11/2026, print do iPhone). PDF abria com window.open depois de esperar a rede: o
   Safari trata isso como janela indesejada e bloqueia sem avisar, e a nota "não abria". Agora o documento abre por um link
   tocado pela pessoa. O arquivo já começa a baixar aqui porque o iPhone só aceita Compartilhar logo depois do toque. */
function _mostrarViewer({ id = null, url, ext, nome, html = '', blob = null, revisao = false, aviso = '' }) {
  const doc = ['pdf', 'xml'].includes(String(ext || '').toLowerCase());
  const a = { id, url, nome, blob, falhou: !url && !blob, baixando: null };
  _fotoViewerAtual = a;
  /* outro anexo no mesmo visualizador sai da revisão; com o formulário aberto por ela, só troca a aparência */
  if (!revisao) {
    if (window.Revisao?.corrigindo()) window.Revisao.limparTela();
    else window.Revisao?.sair();
  }
  const quadro = $('rev-aviso');
  if (quadro) {
    quadro.textContent = aviso;
    quadro.style.display = aviso ? 'flex' : 'none';
  }
  if (!blob && url) {
    a.baixando = fetch(url, { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.blob();
      })
      .then((b) => {
        a.blob = b;
        return b;
      })
      .catch(() => {
        a.falhou = true;
        return null;
      });
  }
  const img = $('foto-viewer-img'),
    painel = $('foto-viewer-doc');
  img.style.display = doc || aviso ? 'none' : '';
  img.src = doc || !url ? '' : url;
  painel.style.display = doc ? 'flex' : 'none';
  if (doc) {
    $('foto-viewer-doc-tipo').textContent = `Documento ${String(ext).toUpperCase()}`;
    $('foto-viewer-abrir').href = url;
  }
  $('foto-viewer-info').innerHTML = html;
  $('foto-viewer-overlay').style.display = 'flex';
}

function fecharFotoViewer() {
  _fotoVez++;
  const ov = $('foto-viewer-overlay');
  ov.style.display = 'none';
  $('foto-viewer-img').src = '';
  $('foto-viewer-img').style.display = '';
  $('foto-viewer-doc').style.display = 'none';
  _fotoViewerAtual = null;
  _fotoSeq = [];
  _atualizarSetasFoto(null);
  window.Revisao?.fechou();
}

/* Baixar / compartilhar o anexo aberto (pedido do Paulo, 14/10/2026). */
let _fotoViewerAtual = null;
let _fotoVez = 0; // anexo que demorou a chegar não passa por cima do que veio depois

const _ehIphone = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function _arquivoDoViewer(a) {
  return new File([a.blob], a.nome, { type: a.blob.type || 'application/octet-stream' });
}

async function _esperarAnexo(a) {
  if (!a.blob && a.baixando) await a.baixando;
  return a.blob;
}

async function baixarFotoViewer() {
  const a = _fotoViewerAtual;
  if (!a) return;
  if (a.falhou) {
    window.open(a.url, '_blank');
    return;
  } // sem rede ou sem CORS para o arquivo: abre, daí segura e salva
  /* no iPhone o download pelo app instalado abre o arquivo sem caminho de volta: a folha de compartilhar tem Salvar em Arquivos */
  if (_ehIphone() && navigator.canShare) {
    compartilharFotoViewer();
    return;
  }
  const blob = await _esperarAnexo(a);
  if (!blob) {
    toast('Não baixou o anexo. Toque de novo.', 'err');
    return;
  }
  _salvarAnexo(a);
}

function _salvarAnexo(a) {
  const obj = URL.createObjectURL(a.blob);
  const el = document.createElement('a');
  el.href = obj;
  el.download = a.nome;
  document.body.appendChild(el);
  el.click();
  el.remove();
  setTimeout(() => URL.revokeObjectURL(obj), 10000);
}

async function compartilharFotoViewer() {
  const a = _fotoViewerAtual;
  if (!a) return;
  const pronto = !!a.blob;
  const blob = await _esperarAnexo(a);
  if (!blob) {
    toast('O anexo não carregou. Use Abrir ou tente de novo.', 'err');
    return;
  }
  try {
    const file = _arquivoDoViewer(a);
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      return;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return; // usuário fechou a folha de compartilhar
    /* o arquivo chegou depois do toque e o iPhone perdeu a permissão do gesto: agora ele já está pronto */
    if (e?.name === 'NotAllowedError' && !pronto) {
      toast('Anexo pronto. Toque em Compartilhar de novo.');
      return;
    }
  }
  /* computador ou navegador sem a folha de compartilhar: o arquivo fica salvo para a pessoa anexar onde quiser */
  _salvarAnexo(a);
  toast('Este aparelho não compartilha direto. O anexo foi baixado para você enviar.');
}

/* ── Ajuda / Como usar ───────────────────────────────────── */
/* 26/09/2026: primeira tela migrada pra um componente (Svelte) — sem
   dinheiro envolvido, só texto de ajuda. abrirAjuda()/fecharAjuda() viraram
   uma ponte fina para window.SvelteAjuda (js/svelte-ajuda.js); o resto do
   app nem percebe a troca, chama do mesmo jeito de sempre. */
function abrirAjuda(opcoes = {}) {
  /* 04/12/2026: a Ajuda carrega na primeira vez que é aberta (não mais na abertura do app) */
  if (!window.SvelteAjuda) {
    carregarModulo('svelte-ajuda', 'SvelteAjuda')
      .then(() => abrirAjuda(opcoes))
      .catch(() => toast('Não foi possível abrir a ajuda agora. Confira a internet e tente de novo.', 'err'));
    return;
  }
  window.SvelteAjuda.montar($('ajuda-mount'), {
    vejoEquipe: _ehGestorOuAdmin(),
    ehContador: _ehContabilidade(),
    veFrota: _veFrota(),
    ehCV: _ehCV(),
    veCampo: _veCampo(),
    onFechar: fecharAjuda,
    perguntar: (p) => sb.assistente.perguntar(p),
    secao: opcoes.secao || '',
    focar: !!opcoes.focar,
    atalhos: _atalhosAjuda(),
  });
  _marcarAjudaVista();
}

/* ── Botão ❓ Ajuda do cabeçalho (09/11/2026, pedido do Cleiton) ───────────────
   Fica ao lado do sino. Abre o Como usar no assunto da tela em que a pessoa está; no Início (e onde não há assunto
   próprio) abre com a pergunta ao assistente pronta para digitar — só no computador, porque no celular o teclado
   subiria por cima de tudo. O pontinho vermelho aparece quando o Como usar ganhou novidade: suba AJUDA_NOVIDADE
   para o número do build sempre que acrescentar uma seção que valha a pena a equipe ver. */
const AJUDA_NOVIDADE = 654;
const _AJUDA_VISTA = 'ajuda-vista-build';
const _SECAO_DA_TELA = {
  notas: 'campos da nota',
  lixeira: 'lixeira',
  equipe: 'quem pode corrigir',
  arquivos: 'arquivos no servidor',
  perfil: 'entrar e perfil',
  frota: 'frota / km',
  ponto: 'ponto de presença',
  historico: '🕓 histórico',
  repasses: 'pedido de repasse pago',
  campo: 'atividade em campo',
};
function _secaoAjudaDaTela(v = viewAtual) {
  if (v === 'saldo') return _ehCV() ? 'cartão corporativo (c.v.)' : 'pedido de repasse pago';
  if (_ehContabilidade() && v !== 'arquivos') return '';
  return _SECAO_DA_TELA[v] || '';
}
function _atalhosAjuda() {
  if (_ehContabilidade())
    return [
      { rot: '📊 Planilhas', alvo: 'planilhas e relatórios' },
      { rot: '📁 Arquivos', alvo: 'arquivos no servidor' },
      { rot: '🧑‍💼 O que o contador faz', alvo: 'perfil contador' },
    ];
  return [
    { rot: '📷 Lançar nota', alvo: 'lançar pelo qr code' },
    { rot: '📝 Recibo sem QR', alvo: 'lançar sem qr' },
    { rot: '💸 Repasse', alvo: 'pedido de repasse pago' },
    { rot: '☁️ Nota não sobe', alvo: 'envio para o servidor' },
    { rot: '🔄 Atualizar o app', alvo: 'atualizar o aplicativo' },
  ];
}
function abrirAjudaDoCabecalho() {
  try {
    navigator.vibrate?.(12);
  } catch (_) {}
  const secao = _secaoAjudaDaTela();
  abrirAjuda({ secao, focar: !secao && !!window.matchMedia?.('(pointer:fine)').matches });
}
function _ajudaTemNovidade() {
  try {
    return Number(localStorage.getItem(_AJUDA_VISTA) || 0) < AJUDA_NOVIDADE;
  } catch (_) {
    return false;
  }
}
function _marcarAjudaVista() {
  try {
    localStorage.setItem(_AJUDA_VISTA, String(AJUDA_NOVIDADE));
  } catch (_) {}
  _pintarBotaoAjuda();
}
function _pintarBotaoAjuda() {
  const ponto = $('hdr-ajuda-novo');
  if (ponto) ponto.style.display = _ajudaTemNovidade() ? '' : 'none';
}
function fecharAjuda() {
  window.SvelteAjuda?.desmontar();
}

/* ── Form Repasse ────────────────────────────────────────── */
let _repasseModo = 'received';

function _repasseTitulo(modo) {
  /* 25/09/2026: Reembolso (CV) e Repasse (RDM/RDA) eram o mesmo dinheiro
     (o que vai para a conta do colaborador) com nomes diferentes por regime —
     unificado como Repasse. A recarga do cartão continua um caminho à parte:
     aquele dinheiro vai para o cartão, não para a conta da pessoa. */
  if (_repasseDestino === 'recarga')
    return modo === 'requested' ? 'Pedir recarga do cartão' : 'Registrar recarga do cartão';
  return modo === 'requested' ? 'Solicitar repasse' : 'Registrar repasse recebido';
}

/* Título do cabeçalho conforme o passo (23/09/2026): no passo 1 a pessoa
   ainda vai ESCOLHER entre registrar e solicitar — dizer só "Registrar
   repasse recebido" ali escondia metade da tela. */
function _repasseTituloCabecalho() {
  if (_repasseAlvo) return 'Lançar repasse para o colaborador';
  if (_repassePasso === 1) return 'Registrar ou solicitar repasse';
  return _repasseTitulo(_repasseModo);
}

function _repassePlaceholder(modo) {
  if (_repasseDestino === 'recarga')
    return modo === 'requested' ? 'Ex: cartão sem saldo para abastecer amanhã' : 'Ex: recarga feita pelo gestor';
  if (_ehCV())
    return modo === 'requested' ? 'Ex: almoço pago do bolso — cartão não passou' : 'Ex: repasse recebido do gestor';
  return modo === 'requested' ? 'Ex: combustível, hospedagem ou custo do mês' : 'Ex: repasse recebido do gestor';
}

function _repasseHelpText(modo) {
  if (_repasseDestino === 'recarga')
    return modo === 'requested'
      ? 'O gestor recebe o pedido e faz a transferência para o cartão. O valor entra no saldo do cartão quando ele marcar como pago.'
      : 'Registra a recarga que já entrou no cartão; soma ao saldo do cartão. O gestor é avisado.';
  if (_ehCV())
    return modo === 'requested'
      ? 'O gestor recebe a notificação (e o e-mail). Quando marcar como pago, o repasse recebido é registrado para você e abate deste valor.'
      : 'Registra o repasse que já caiu na sua conta; abate dos repasses registrados. O gestor é avisado.';
  return modo === 'requested'
    ? 'Este pedido envia um e-mail ao gestor automaticamente e fica marcado como solicitação pendente.'
    : 'Este registro entra no saldo como repasse recebido na hora. O gestor é avisado.';
}

function _atualizarUiRepasse() {
  const title = $('rep-title');
  const btnSalvar = $('rep-btn-salvar');
  const btnReceived = $('rep-mode-received');
  const btnRequest = $('rep-mode-request');
  const labelDesc = $('rep-desc-label');
  const descInput = $('rep-desc');
  const helpText = $('rep-help');

  if (title) title.textContent = _repasseTitulo(_repasseModo);
  if (btnSalvar) btnSalvar.textContent = _repasseModo === 'requested' ? 'Salvar e enviar' : 'Salvar';
  /* 24/09/2026: os botões do passo 1 têm ícone e legenda em <span>; escrever
     no textContent do botão apagaria os dois. */
  /* o ✓ do passo 1 só aparece depois do toque: _repasseModo tem um valor
     desde a abertura (o título e os textos dependem dele), mas marcar uma
     opção que ninguém escolheu é o mesmo engano que tiramos das sub-abas. */
  if (btnReceived) {
    btnReceived.setAttribute('aria-pressed', String(_modoEscolhido && _repasseModo === 'received'));
    /* 25/09/2026: colaborador não se autodeclara "já recebi" mais — só
       gestor/admin registra um repasse como recebido. Some a opção inteira. */
    btnReceived.style.display = '';
  }
  if (btnRequest) btnRequest.setAttribute('aria-pressed', String(_modoEscolhido && _repasseModo === 'requested'));
  const txt = (id, valor) => {
    const e = $(id);
    if (e) e.textContent = valor;
  };
  txt('rep-mode-received-tit', 'Registrar recebido');
  txt('rep-mode-received-sub', 'o dinheiro já caiu');
  txt('rep-mode-request-tit', 'Solicitar repasse');
  txt('rep-mode-request-sub', 'pedir ao gestor');
  if (labelDesc) labelDesc.textContent = _repasseModo === 'requested' ? 'Custo / justificativa *' : 'Descrição';
  if (descInput) descInput.placeholder = _repassePlaceholder(_repasseModo);
  if (helpText) helpText.textContent = _repasseHelpText(_repasseModo);
}

/* ── Os três passos do repasse (24/09/2026) ──────────────────
   1) o que fazer · 2) RDA ou RDM · 3) os campos. Cada passo é uma página:
   o Voltar anda para trás e, no primeiro passo mostrado, fecha o form. */
let _repassePasso = 1;
let _repassePassoMin = 1;
let _modoEscolhido = false;

function irParaPassoRepasse(n) {
  _repassePasso = n;
  {
    const t = $('rep-title');
    if (t) t.textContent = _repasseTituloCabecalho();
  }
  const p1 = $('rep-passo-1'),
    p2 = $('rep-passo-2'),
    p3 = $('rep-dados');
  if (p1) p1.hidden = n !== 1;
  if (p2) p2.hidden = n !== 2;
  if (p3) p3.hidden = n !== 3;
  {
    const h = $('rep-historico');
    if (h) h.hidden = n >= 3;
  }
  const salvar = $('rep-btn-salvar');
  if (salvar) salvar.style.display = n === 3 ? '' : 'none';
  const voltar = $('rep-btn-voltar');
  if (voltar) voltar.textContent = n > _repassePassoMin ? '‹ Voltar um passo' : '‹ Voltar';
  /* no passo 3, lembrar o que foi escolhido nos dois primeiros */
  const resumo = $('rep-resumo-escolha');
  if (resumo) {
    const tipo = $('rep-tipo')?.value || '';
    resumo.textContent =
      n === 3 && tipo ? '· ' + (_repasseModo === 'requested' ? 'pedido' : 'recebido') + ' · ' + tipo : '';
  }
}

function escolherModoRepasse(modo) {
  _modoEscolhido = true;
  setRepasseModo(modo);
  irParaPassoRepasse(2);
}

function escolherTipoRepasse(tipo) {
  setRepasseTipo(tipo);
  irParaPassoRepasse(3);
}

function voltarPassoRepasse() {
  if (_repassePasso > _repassePassoMin) {
    /* voltando do 3 para o 2, a sub-aba é desmarcada: quem volta está
       trocando de aba, e deixar a antiga marcada convida ao engano. */
    if (_repassePasso === 3) setRepasseTipo('');
    irParaPassoRepasse(_repassePasso - 1);
    return;
  }
  fecharFormRepasse();
}

function setRepasseModo(modo) {
  _repasseModo = modo === 'requested' ? 'requested' : 'received';
  _atualizarUiRepasse();
}

/* Quando o gestor lança para outra pessoa: { id, nome }. Null = para si. */
let _repasseAlvo = null;

/* Regime CV (24/09/2026): o dinheiro anda por dois caminhos e a planilha da
   empresa os guarda em colunas diferentes —
     recarga  → cartão pré-pago Alelo, de onde saem os gastos do cartão;
     carteira → conta do colaborador, pelo que ele pagou do bolso (era 'reembolso').
   Para quem é RDM/RDA fica null: lá a distinção não existe. */
let _repasseDestino = null;

/* Repasse que a empresa transferiu para a CONTA da pessoa (carteira) — não é
   recarga do cartão (24/09/2026). Lançamento antigo de CV, sem destino
   gravado, conta como carteira: era assim que o relatório o tratava antes
   da separação. */
function _repasseEhCarteira(r) {
  return r && r.destino !== 'recarga';
}

/* 03/11/2026, pedido do Cleiton (reverte a decisão de 19/10/2026): a recarga
   volta a dizer se é RDM ou RDA, para os filtros Cartão RDM e Cartão RDA. O
   saldo do cartão continua um só: nenhuma conta dele olha o tipo da recarga. */
const CARTAO_SALDO_MINIMO = 300; // abaixo disso o gestor é avisado

/* Regra da empresa para o consumidor da nota (24/09/2026): pode sair SEM
   consumidor identificado, ou no CNPJ da Petermann & Morais. No CPF (ou
   CNPJ) de terceiro não presta contas — o lançamento é barrado. */
const CNPJ_EMPRESA = '17117768000142';

function _soDigitos(v) {
  return String(v || '').replace(new RegExp(String.fromCharCode(92) + 'D', 'g'), '');
}

/* Dono da nota: quem gastou, não quem está com o app aberto (o gestor pode
   estar corrigindo a nota de outra pessoa). */
function _cpfDoDono(n) {
  /* Faturamento sem colaborador (28/09/2026): user_id explicitamente null
     (não "ainda não escolhido") — não existe CPF de ninguém pra aplicar a
     exceção; sem isso caía no CPF de quem está LOGADO, o que é errado aqui. */
  if (n && n.user_id === null) return '';
  const id = n?.user_id || user?.id;
  const dono = id === user?.id ? user : equipePorId[id];

  return _soDigitos(dono?.cpf);
}

/* 24/09/2026 — exceção pedida pelo Cleiton: "recarga de celular, às vezes a
   linha está atrelada ao CPF do colaborador, não bloquear". A nota que sai
   no CPF de QUEM GASTOU passa; no de terceiro, continua barrada. */
function _consumidorProibido(doc, nota) {
  const d = _soDigitos(doc);
  if (!d) return null; // sem consumidor: permitido
  if (d === CNPJ_EMPRESA) return null; // no CNPJ da empresa: permitido
  const cpfDono = _cpfDoDono(nota);
  if (cpfDono && d === cpfDono) return null; // no CPF de quem gastou: permitido
  return d; // de terceiro: devolve para o aviso
}

function _formatarDoc(d) {
  const s = String(d || '').replace(new RegExp(String.fromCharCode(92) + 'D', 'g'), '');
  if (s.length === 11) return s.slice(0, 3) + '.' + s.slice(3, 6) + '.' + s.slice(6, 9) + '-' + s.slice(9);
  if (s.length === 14)
    return s.slice(0, 2) + '.' + s.slice(2, 5) + '.' + s.slice(5, 8) + '/' + s.slice(8, 12) + '-' + s.slice(12);
  return s;
}

/* Saldo do cartão pré-pago: recargas confirmadas menos as notas pagas nele.
   Vale só para quem é CV; para os demais devolve null (24/09/2026). */
/* Nota paga no cartão: tudo que não saiu do bolso do colaborador nem foi
   faturamento pago direto pela empresa. A nota antiga, gravada antes de
   existir a coluna pagamento, conta como cartão (25/09/2026). */
function _notaDoCartao(n) {
  return n.pagamento !== 'carteira' && n.pagamento !== 'empresa';
}

/* Faturamento (25/09/2026): a empresa pagou direto, então a nota não é gasto
   DO colaborador — usado em todo cálculo/soma pessoal (Painel, resumo do
   mês, "a receber"), nunca nas listas (a nota continua visível em Minhas
   notas, só não entra nas contas). Uma única função pra não repetir o
   filtro em cada lugar que soma nota. */
function _naoEhFaturamento(n) {
  return n.pagamento !== 'empresa';
}

function _saldoCartaoDe(ns, rs, temCartao) {
  if (!temCartao) return null;
  const soma = (arr) => arr.reduce((a, x) => a + (Number(x.valor) || 0), 0);
  const recargas = rs.filter((r) => !r.deleted && r.destino === 'recarga' && _repasseEhRecebido(r));
  const noCartao = ns.filter((n) => !n.deleted && _notaDoCartao(n));
  return soma(recargas) - soma(noCartao);
}

function _saldoCartao() {
  if (!_usaCartao()) return null;
  return _saldoCartaoDe(notas, repasses, true);
}

/* Quadros do C.V. no app (04/11/2026, decisão do dono): a conta é a de Gestor.saldoCvDoAno, a mesma da ficha e da planilha.
   RDM, RDA e reemb são { ant, gasto, rec, saldo }, negativo = a empresa deve. */
function _saldosCvDoAno(ns, rs, ano) {
  const c = Gestor.saldoCvDoAno(ns, rs, ano);
  return {
    cartaoAnterior: c.cartao.ant,
    cartao: c.cartao.saldo,
    temRecarga: c.temRecarga,
    reemb: c.reemb,
    RDM: c.RDM,
    RDA: c.RDA,
  };
}

/* Colaboradores CV com o cartão acabando — é o gestor quem faz a recarga. */
function _equipeCartaoBaixo() {
  if (!_ehGestorOuAdmin()) return [];
  const porUser = {};
  const junta = (arr, campo) =>
    arr.forEach((o) => {
      if (!o || o.deleted || !o.user_id) return;
      (porUser[o.user_id] = porUser[o.user_id] || { ns: [], rs: [] })[campo].push(o);
    });
  /* 04/11/2026: o saldo agora atravessa os anos, e a cópia local da equipe nem sempre tem as notas de anos anteriores
     (recarga antiga sem o gasto antigo = saldo inflado, aviso que não acende). Usa o histórico do servidor, como
     _equipeDevedora; enquanto ele vem, espera (o sino se refaz na volta); sem rede, cai na cópia local. */
  const srv = _histEquipeServidor();
  if (srv) {
    junta(srv.notas, 'ns');
    junta(srv.repasses, 'rs');
  } else if (_histEq.buscando) return [];
  else {
    junta(notasEquipe, 'ns');
    junta(repassesEquipe, 'rs');
  }
  if (user?.id) porUser[user.id] = { ns: notas.filter((n) => !n.deleted), rs: repasses.filter((r) => !r.deleted) };
  return Object.entries(porUser)
    .map(([id, d]) => {
      const quem = id === user?.id ? user : equipePorId[id];
      if (!quem || !_ehCV(quem)) return null;
      /* 04/11/2026: sem nenhuma recarga ele nunca teve cartão; o aviso seria alarme falso, como em cartoes:verificar */
      const sc = _saldosCvDoAno(d.ns, d.rs, FusoBR.partes().ano);
      if (!sc.temRecarga) return null;
      return { id, nome: quem?.nome || quem?.email || 'Colaborador', saldo: sc.cartao };
    })
    .filter((c) => c && c.saldo < CARTAO_SALDO_MINIMO)
    .sort((a, b) => a.saldo - b.saldo);
}

/* Sub-abas RDA/RDM do repasse (23/09/2026, pedido do Cleiton: "para não
   esquecer de selecionar a aba correta"). O valor mora no input escondido
   #rep-tipo, que é o que salvarRepasse lê — vazio significa "ainda não
   escolheu", e o Salvar avisa. */
function setRepasseTipo(tipo) {
  const campo = $('rep-tipo');
  if (campo) campo.value = tipo || '';
  ['RDA', 'RDM'].forEach((t) => {
    const b = $('rep-tipo-' + t);
    if (b) b.setAttribute('aria-pressed', String(t === tipo));
  });
}

function abrirFormRepasse(modo = null, pre = null, alvo = null, destino = null) {
  // pre = { tipo, valor, data, descricao } (repasse a partir da nota, 21/09/2026)
  /* 23/09/2026: lançamento do gestor para o colaborador — só "recebido",
     e entra direto no saldo dele (não passa pela confirmação). */
  _repasseAlvo = alvo && alvo.id ? alvo : null;
  /* 05/11/2026: repasse e recarga quem registra é o gestor. Colaborador registrando também fazia o mesmo dinheiro
     entrar duas vezes; aqui ele só pede (o servidor recusa o resto, com 403). */
  if (!_repasseAlvo && !_ehGestorOuAdmin()) modo = 'requested';
  if (!_repasseAlvo && modo === 'requested' && _barrarPedidoDuplicado()) return;
  _repasseDestino = _usaCartao(_repasseAlvo ? equipePorId[_repasseAlvo.id] : undefined) ? destino || 'carteira' : null;
  if (_repasseAlvo) modo = 'received';
  setRepasseModo(modo || 'received');
  /* Começa no passo 1 quando nada foi decidido ainda (painel do Início). Quem
     já chega com o modo (botões do saldo, lançamento do gestor) entra no 2, e
     o repasse vindo de uma nota, que já traz modo e aba, entra no 3. */
  _repassePassoMin = pre?.tipo ? 3 : modo || _repasseAlvo ? 2 : 1;
  _modoEscolhido = _repassePassoMin > 1;
  _atualizarUiRepasse();
  /* Sem este reset o <select> guardava o tipo do repasse anterior: quem
     lançava um RDM e depois um RDA reabria o form já em RDM e o RDA entrava
     como RDM em silêncio — o saldo de um tipo inflava e o do outro zerava. */
  setRepasseTipo(pre?.tipo || ''); // sem pré-escolha: a pessoa marca a aba
  /* CV pedindo repasse: o valor não é chute — é o que a empresa deve pelas
     notas pagas do bolso, menos o que já transferiu (24/09/2026). */
  if (!pre && !_repasseAlvo && _repasseDestino === 'carteira') {
    const deve = _devedorDe(notas, repasses, filMes, filAno, true);
    if (deve > 0) $('rep-valor').value = deve.toFixed(2);
  }
  {
    const h = $('rep-historico');
    if (h) h.innerHTML = _repasseAlvo ? '' : _historicoRepasseFormHTML(_repasseDestino);
  }
  irParaPassoRepasse(_repassePassoMin);
  $('rep-data').value = pre?.data || hoje();
  $('rep-valor').value = pre?.valor != null ? String(pre.valor) : '';
  $('rep-desc').value = pre?.descricao || '';
  $('rep-mes').value = pre?.data ? Number(pre.data.slice(5, 7)) : filMes;
  $('rep-ano').value = pre?.data ? Number(pre.data.slice(0, 4)) : filAno;
  {
    const t = $('rep-title'),
      aviso = $('rep-alvo');
    if (t) t.textContent = _repasseTituloCabecalho();
    if (aviso) {
      aviso.style.display = _repasseAlvo ? '' : 'none';
      /* 13/11/2026: lançar à mão é para ADIANTAR dinheiro sem pedido; pedido se paga pelo sino (já lança sozinho). */
      const nomeAlvo = esc(_repasseAlvo?.nome || 'colaborador');
      const aberto = _repasseAlvo ? _pedidoAbertoDe(_repasseAlvo.id, _repasseDestino) : null;
      aviso.innerHTML = _repasseAlvo
        ? `💰 Lançando para <b>${nomeAlvo}</b> — entra no saldo na hora. Use para <b>adiantar</b> dinheiro sem pedido. Pedido feito por ${nomeAlvo} se paga pelo 🔔 sino, que já lança o valor.` +
          (aberto
            ? `<div class="rep-pedido-aberto">⚠️ <b>${nomeAlvo}</b> tem um pedido aberto de <b>${brl(aberto.valor)}</b>${aberto.tipo ? ' (' + esc(aberto.tipo) + ')' : ''} — use o pedido.
              <button type="button" class="btn btn-sm btn-outline" data-pedido="${_at(aberto.id)}" onclick="_abrirPedidoDoForm(this.dataset.pedido)">Abrir o pedido</button></div>`
            : '')
        : '';
    }
    /* para outro só existe "recebido": o passo 1 nem entra no caminho
       (o form abre direto no passo 2 — ver _repassePassoMin). */
  }
  /* 07/10/2026: passo 1 mostra os dois caminhos — registrar o que já caiu
     (vale na hora, gestor é avisado) ou solicitar ao gestor. */
  {
    const rm = $('rep-mode-received'),
      rq = $('rep-mode-request');
    if (rm) rm.style.display = '';
    if (rq) {
      rq.style.display = '';
      rq.style.gridColumn = '';
    }
    /* C.V. com pedido aberto: o botão de pedir outro some (24/10/2026) */
    if (rq && _pedidoAbertoCV()) rq.style.display = 'none';
  }
  $('rep-overlay').style.display = 'flex';
}
function fecharFormRepasse() {
  $('rep-overlay').style.display = 'none';
  _repasseAlvo = null;
}

/* Mesma trava do salvarNota (v65, quando RDA duplicava): o repasse ficou de
   fora e o defeito reapareceu aqui — dois toques no Salvar gravavam dois
   repasses, e o extrato do RDM na planilha mostrava o dobro do recebido.
   Repasse não tem chave para deduplicar depois (nota tem a chave da NFC-e),
   então a única defesa é não deixar entrar duas vezes. */
let _salvandoRepasse = false;
async function salvarRepasse() {
  if (_salvandoRepasse) return;
  _histEq.em = 0; // o aviso do Início refaz a conta do servidor depois de um lançamento
  _salvandoRepasse = true;
  const btn = $('rep-btn-salvar');
  if (btn) btn.disabled = true;
  try {
    await _salvarRepasseInterno();
  } finally {
    _salvandoRepasse = false;
    if (btn) btn.disabled = false;
    _histEq.em = 0;
    if (viewAtual === 'inicio') _histEquipeServidor(); // já salvou: busca o histórico novo e o aviso se corrige sozinho
  }
}

async function _salvarRepasseInterno() {
  const tipo = $('rep-tipo').value;
  const valor = parseFloat($('rep-valor').value);
  const data = $('rep-data').value;
  const _futuroRep = _dataNoFuturo(data);
  if (_futuroRep) {
    toast(_futuroRep + ' Corrija antes de salvar.', 'err');
    return;
  }
  if (!tipo) {
    toast('Escolha a aba: RDA ou RDM', 'err');
    return;
  }
  if (!valor || !data) {
    toast('Preencha os campos', 'err');
    return;
  }
  /* mesma regra da nota: a data manda, não o mês que estava na tela */
  const [mes, ano] = _mesAnoDaData(data);
  const kind = _repasseModo === 'requested' ? 'requested' : 'received';
  /* email_sent sempre false daqui: quem envia é o SERVIDOR (gatilho
     trg_repasses_email no Supabase, via Resend) quando a solicitação chega
     lá — inclusive se o celular estava offline e sincronizou depois. O
     próprio gatilho marca true ao enviar, e não deixa o app rebaixar. */
  const payload = {
    tipo,
    valor,
    data,
    mes,
    ano,
    descricao: $('rep-desc').value.trim() || null,
    kind,
    destino: _repasseDestino,
    email_sent: false,
  };
  /* Padrão contra lançamento duplicado (24/10/2026): mesmo dono, tipo, destino, valor e data de um recebido que já
     existe → pergunta antes. Nunca apaga nada sozinho; a decisão é de quem lança. */
  /* 13/11/2026: o mesmo valor de um pedido que o gestor acabou de pagar pelo sino quase sempre é o mesmo dinheiro. */
  if (kind === 'received' && _repasseAlvo) {
    const pago = _pedidoPagoRecente(_repasseAlvo.id, _repasseDestino, valor);
    if (
      pago &&
      !(await pedirConfirmacao({
        mensagem: `${brl(valor)} já foi lançado quando você pagou o pedido de ${_repasseAlvo.nome || 'colaborador'} em ${fmtDataBR(String(pago.data).slice(0, 10))}.\n\nLançar de novo dobra o valor no saldo.`,
        confirmar: 'Lançar de novo',
        cancelar: 'Não lançar',
        perigo: true,
      }))
    )
      return;
  }
  if (kind === 'received') {
    const dono = _repasseAlvo ? _repasseAlvo.id : user.id;
    const fonte = _repasseAlvo ? repassesEquipe : repasses;
    const igual = fonte.find(
      (r) =>
        r.user_id === dono &&
        !r.deleted &&
        !_repasseEhPedido(r) &&
        r.tipo === tipo &&
        (r.destino === 'recarga') === (_repasseDestino === 'recarga') &&
        Math.abs(Number(r.valor) - valor) < 0.005 &&
        String(r.data).slice(0, 10) === data
    );
    if (
      igual &&
      !(await pedirConfirmacao({
        mensagem: `Já existe um lançamento igual: ${brl(valor)} (${tipo}) em ${fmtDataBR(data)}${igual.descricao ? ' — ' + igual.descricao : ''}.\n\nLançar mesmo assim?`,
        confirmar: 'Lançar de novo',
        perigo: true,
      }))
    )
      return;
  }
  /* 23/09/2026: repasse do gestor PARA OUTRO vai direto ao servidor — no
     aparelho do gestor ele não existe, e no do colaborador aparece já
     confirmado na próxima sincronização. */
  if (_repasseAlvo) {
    if (!sb || !navigator.onLine) {
      toast('Precisa de internet para lançar para outro colaborador', 'err');
      return;
    }
    const quem = _repasseAlvo.nome || 'colaborador';
    let salvo = null;
    try {
      salvo = await sb.repasses.upsert({
        id: crypto.randomUUID(),
        user_id: _repasseAlvo.id,
        ...payload,
        descricao: payload.descricao || `Repasse lançado por ${user?.nome || 'gestor'}`,
      });
    } catch (e) {
      toast('Não deu: ' + (e.message || 'erro'), 'err');
      return;
    }
    fecharFormRepasse();
    /* 01/10/2026: o registro entra no aparelho do gestor NA HORA (antes só no
       próximo pull) e a tela vai para o mês em que ele foi gravado — o mês
       sai da data, então com outro mês aberto parecia que "sumiu". */
    try {
      if (salvo?.id) await DB.mesclarRepassesRemotos(salvo);
    } catch (_) {}
    if (mes !== filMes || ano !== filAno) {
      filMes = mes;
      filAno = ano;
    }
    const _nomeMes = MESES[mes - 1] || mes;
    toast(`Repasse ${tipo} de ${brl(valor)} lançado para ${quem} ✅ — em ${_nomeMes}/${ano}`);
    _repasseAlvo = null;
    /* 26/09/2026: sem isso, a notificação de "cartão baixo"/"devedor" que
       trouxe o gestor até aqui (recarga ou repasse lançado direto pro
       colaborador) ficava no sino mesmo depois de resolvida. */
    await carregarDadosLocais();
    await atualizarNotificacoes();
    if (viewAtual === 'equipe') renderEquipe();
    return;
  }

  await DB.saveRepasse(payload, user.id);
  await syncBadge(false);
  fecharFormRepasse();
  await carregarDadosLocais();
  await atualizarNotificacoes();
  if (viewAtual === 'home') renderHome();
  if (viewAtual === 'inicio') renderInicio();
  else renderSaldo();
  if (kind === 'requested') {
    toast(`Pedido de repasse ${tipo} de ${brl(valor)} registrado — o e-mail ao gestor sai automaticamente.`);
  } else {
    toast(`Recebimento ${tipo} de ${brl(valor)} registrado — o gestor foi avisado.`);
  }
  syncToDrive().catch(() => {});
  if (sb && navigator.onLine) DB.sync(sb, user.id).catch(() => {});
}

/* 01/10/2026: repasse recebido, recarga e pedido já pago foram registrados
   (ou pagos) pelo gestor — só gestor/admin cancela. O colaborador só apaga o
   próprio pedido ainda não atendido. O servidor também recusa (403). */
function _podeExcluirRepasse(r) {
  if (_ehGestorOuAdmin()) return true;
  /* 07/10/2026: o que o colaborador registrou ele mesmo, ele corrige */
  if (!_repasseEhPedido(r) && r.created_by === user?.id && !r.pedido_id) return true;
  return _repasseEhPedido(r) && !r.atendido_em;
}

async function excluirRepasse(id) {
  if (!(await pedirConfirmacao({ mensagem: 'Excluir este repasse?', confirmar: 'Excluir', perigo: true }))) return;
  await DB.softDeleteRepasse(id);
  await syncBadge(false);
  await carregarDadosLocais();
  if (viewAtual === 'home') renderHome();
  else renderSaldo();
  syncToDrive().catch(() => {});
  toast('Repasse excluído');
}

/* ── Exportações ─────────────────────────────────────────── */
/* A lib SheetJS é baixada pelo próprio Excel.carregar() na 1ª exportação. */
/* 06/11/2026: o arquivo baixado é relatório: nota que aguarda conferência fica fora dele e ele diz isso, como no servidor. A lista
   `notas` não muda, porque as telas mostram o dinheiro real. `fora` vai também para o saldo trazido. */
async function _notasParaRelatorio(opcoes) {
  if (!window.Fechamento) return { doRelatorio: notas, fora: null, avisos: [] };
  const lista = await Fechamento.aguardando();
  const fora = new Set(lista.map((n) => n.id));
  return {
    doRelatorio: notas.filter((n) => !fora.has(n.id)),
    fora,
    avisos: Fechamento.avisos(lista, { ids: [user.id], ...opcoes }),
  };
}
async function exportCSV() {
  setLoading(true);
  try {
    const { doRelatorio, avisos } = await _notasParaRelatorio({
      ano: filAno,
      mes: filMes,
      onde: 'neste arquivo',
      saldo: false,
    });
    await (await _excel()).exportarCSV(filMes, filAno, doRelatorio, repasses, user, avisos);
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    setLoading(false);
  }
}
async function exportExcel() {
  setLoading(true, 'Gerando a planilha…');
  try {
    /* "sempre somar os saldos acumulados dos meses anteriores" (01/10/2026): janeiro parte do que
       sobrou ate dezembro do ano anterior. O saldo vem do servidor (todos os anos): o aparelho so
       tem as notas do ano atual e daria credito fantasma. */
    const { doRelatorio, fora, avisos } = await _notasParaRelatorio({ ano: filAno });
    const abertura =
      sb && navigator.onLine && window.Gestor?.aberturaAnual
        ? await Gestor.aberturaAnual(sb, user.id, filAno, fora).catch(() => null)
        : null;
    await (await _excel()).exportarAnual(filAno, doRelatorio, repasses, user, abertura, avisos);
    if (!abertura) toast('Planilha gerada — sem o saldo de anos anteriores (histórico indisponível)');
  } catch (e) {
    toast(e.message, 'err');
  } finally {
    setLoading(false);
  }
}

/* ── Boot ────────────────────────────────────────────────── */
/* ═══════════════════════════════════════════════════════════
   NOTIFICAÇÃO NO CELULAR (Web Push, 24/09/2026)
   Pedido do Cleiton: o número no ícone do app, como o do PicPay. No Android
   o app não desenha esse número — o sistema o põe sozinho quando há
   notificação não lida. Então o que ligamos aqui é a notificação de verdade,
   e o contador vem junto. Precisa da autorização da pessoa, uma vez por
   aparelho, e só funciona em https (ou no localhost).
═══════════════════════════════════════════════════════════ */
function _pushDisponivel() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function _b64ParaBytes(base64) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const limpo = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function _nomeDoAparelho() {
  const ua = navigator.userAgent || '';
  const s = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iPhone/iPad'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac/i.test(ua)
          ? 'Mac'
          : 'Aparelho';
  const nav = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
      ? 'Chrome'
      : /Firefox/i.test(ua)
        ? 'Firefox'
        : /Safari/i.test(ua)
          ? 'Safari'
          : 'navegador';
  return s + ' · ' + nav;
}

/* Já está inscrito NESTE aparelho? */
async function _inscricaoAtual() {
  if (!_pushDisponivel()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch (_) {
    return null;
  }
}

/* Inscreve ESTE aparelho para a pessoa logada. Com a autorização já dada, não pergunta nada.
   07/11/2026: o pedido de autorização vem ANTES de qualquer chamada ao servidor — no iPhone ele só abre se for
   a primeira coisa depois do toque; esperando a rede antes, o Safari recusava em silêncio. */
async function _inscreverPush() {
  const permissao = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permissao !== 'granted') return { ok: false, permissao };
  const { chave, ativo } = await sb.push.chave();
  if (!ativo || !chave) return { ok: false, motivo: 'servidor' };
  const reg = await navigator.serviceWorker.ready;
  let inscricao = await reg.pushManager.getSubscription();
  if (!inscricao) {
    inscricao = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: _b64ParaBytes(chave) });
  }
  const j = inscricao.toJSON();
  /* sempre manda: se outra pessoa entrou antes neste aparelho, o servidor passa o endereço para quem está agora */
  await sb.push.inscrever({
    endpoint: inscricao.endpoint,
    p256dh: j.keys?.p256dh,
    auth: j.keys?.auth,
    aparelho: _nomeDoAparelho(),
  });
  return { ok: true, permissao };
}

async function ativarNotificacoes(btn) {
  if (!_pushDisponivel()) {
    if (_ehIOS() && !_jaInstalado()) {
      _modalInstalarIOS();
      return;
    }
    toast('Este navegador não trabalha com notificação', 'err');
    return;
  }
  if (!sb || !user) {
    toast('Entre na sua conta primeiro', 'err');
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const r = await _inscreverPush();
    if (!r.ok) {
      toast(
        r.motivo === 'servidor'
          ? 'O servidor ainda não está configurado para notificações'
          : r.permissao === 'denied'
            ? 'Você bloqueou as notificações — libere nas configurações do celular'
            : 'Autorização não concedida',
        'err'
      );
      return;
    }
    toast('Notificações ligadas neste aparelho ✅');
    await sb.push.testar().catch(() => {});
    if (viewAtual === 'perfil') switchView('perfil');
    _pintarSinoPush();
    if (_ehGestorOuAdmin()) _pintarSinoEquipe();
  } catch (e) {
    toast('Não deu para ligar: ' + (e.message || 'erro'), 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ═══════════════════════════════════════════════════════════
   PERMISSÕES AO ENTRAR (07/11/2026)
   Pedido do Cleiton: colaborador também recebe aviso no celular (justificativa pedida, correção de nota, repasse e
   recarga), e as permissões já ficam liberadas. Nenhum navegador deixa o site se dar permissão sozinho — a pessoa
   precisa tocar em "Permitir" uma vez. Então o app faz o máximo possível:
     • autorização já dada → reinscreve calado a cada entrada (aparelho trocado de dono, inscrição que caducou);
     • ainda não perguntado → logo depois do login abre UMA janela "Permitir avisos e câmera", um toque pede as
       duas autorizações do sistema em seguida;
     • "Agora não" → volta a oferecer só depois de 1 dia; bloqueado → não insiste (o Perfil explica como liberar).
   No iPhone a notificação só existe com o app instalado na Tela de Início: fora dele, a janela ensina a instalar.
═══════════════════════════════════════════════════════════ */
const _PERM_ADIA_MS = 24 * 60 * 60 * 1000;
const _permChave = () => 'pm_perm_adiado_' + (user?.id || '');

async function _estadoCamera() {
  if (!navigator.mediaDevices?.getUserMedia) return 'sem';
  try {
    return (await navigator.permissions.query({ name: 'camera' })).state;
  } catch (_) {
    // granted | denied | prompt
    return 'desconhecido';
  } // navegador não informa: não incomoda
}

/* Abre e fecha a câmera na hora: é o que faz o sistema perguntar agora, e não no meio de uma nota. */
async function _pedirCamera() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    s.getTracks().forEach((t) => t.stop());
    return true;
  } catch (_) {
    return false;
  }
}

async function _permissoesAoEntrar() {
  if (DEMO_MODE || !sb || !user || !navigator.onLine) return;
  const push = _pushDisponivel();
  if (push && Notification.permission === 'granted') {
    _inscreverPush().catch((e) => console.warn('[push] reinscrição falhou:', e?.message));
  }
  const faltaAviso = push && Notification.permission === 'default';
  const faltaCamera = !_ehContabilidade() && (await _estadoCamera()) === 'prompt';
  const iosSemInstalar = !push && _ehIOS() && !_jaInstalado();
  if (!faltaAviso && !faltaCamera && !iosSemInstalar) return;
  try {
    if (Date.now() - Number(localStorage.getItem(_permChave()) || 0) < _PERM_ADIA_MS) return;
  } catch (_) {}
  _modalPermissoes({ faltaAviso, faltaCamera, iosSemInstalar });
}

function _modalPermissoes({ faltaAviso, faltaCamera, iosSemInstalar }) {
  document.getElementById('modal-perm')?.remove();
  const item = (ic, t, d) => `<li style="display:flex;gap:10px;align-items:flex-start;margin:0 0 12px">
      <span style="flex:none;font-size:22px;line-height:1.1">${ic}</span><span><b>${t}</b><br><span style="opacity:.85">${d}</span></span></li>`;
  const el = document.createElement('div');
  el.id = 'modal-perm';
  el.style.cssText =
    'position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center';
  el.innerHTML = `<div style="background:linear-gradient(160deg,#0f6b34,#083d1e);color:#eef9f0;width:100%;max-width:480px;
      border-radius:18px 18px 0 0;padding:20px 18px calc(20px + env(safe-area-inset-bottom));max-height:85vh;overflow-y:auto;-webkit-overflow-scrolling:touch">
    <h3 style="margin:0 0 4px;font-size:19px">🔔 Deixe o app pronto</h3>
    <p style="margin:0 0 14px;opacity:.85;font-size:14px">Um toque libera tudo. O celular vai perguntar — responda <b>Permitir</b>.</p>
    <ul style="list-style:none;padding:0;margin:0;font-size:15px;line-height:1.4">
      ${faltaAviso || iosSemInstalar ? item('🔔', 'Avisos no celular', 'Toca e aparece no painel quando pedirem justificativa ou correção de nota, e quando cair repasse ou recarga.') : ''}
      ${faltaCamera ? item('📷', 'Câmera', 'Para fotografar as notas sem o celular perguntar toda hora.') : ''}
    </ul>
    ${
      iosSemInstalar
        ? `<p style="margin:0 0 12px;font-size:14px;background:rgba(255,255,255,.1);border-radius:10px;padding:10px 12px">
      No iPhone, os avisos só chegam com o app <b>instalado na Tela de Início</b>: Compartilhar ${_SVG_COMPARTILHAR} → <b>Adicionar à Tela de Início</b>. Depois abra pelo ícone.</p>`
        : ''
    }
    <button class="btn btn-primary btn-full" id="btn-perm-ok" style="margin-top:6px">${faltaAviso || faltaCamera ? '✅ Permitir' : 'Ver como instalar'}</button>
    <button class="btn btn-outline btn-full" id="btn-perm-nao" style="margin-top:8px;color:#eef9f0;border-color:rgba(238,249,240,.5)">Agora não</button>
  </div>`;
  document.body.appendChild(el);
  const adiar = () => {
    try {
      localStorage.setItem(_permChave(), String(Date.now()));
    } catch (_) {}
    el.remove();
  };
  el.onclick = (e) => {
    if (e.target === el) adiar();
  };
  $('btn-perm-nao').onclick = adiar;
  $('btn-perm-ok').onclick = async () => {
    if (!faltaAviso && !faltaCamera) {
      adiar();
      _modalInstalarIOS();
      return;
    }
    $('btn-perm-ok').disabled = true;
    const feito = [];
    if (faltaAviso) {
      try {
        const r = await _inscreverPush();
        if (r.ok) {
          feito.push('avisos');
          sb.push.testar().catch(() => {});
        }
      } catch (e) {
        console.warn('[push] não ligou:', e?.message);
      }
    }
    if (faltaCamera && (await _pedirCamera())) feito.push('câmera');
    el.remove();
    if (feito.length) toast('Liberado: ' + feito.join(' e ') + ' ✅');
    else {
      adiar();
      toast('Sem permissão — dá para liberar depois em Perfil', 'err');
    }
    if (viewAtual === 'perfil') switchView('perfil');
  };
}

async function desligarNotificacoes(btn) {
  if (btn) btn.disabled = true;
  try {
    const inscricao = await _inscricaoAtual();
    if (inscricao) {
      await sb?.push.desinscrever(inscricao.endpoint).catch(() => {});
      await inscricao.unsubscribe().catch(() => {});
    }
    toast('Notificações desligadas neste aparelho');
    if (viewAtual === 'perfil') switchView('perfil');
  } catch (e) {
    toast('Não deu: ' + (e.message || 'erro'), 'err');
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ═══════════════════════════════════════════════════════════
   VIGIA DE VERSÃO (24/09/2026)
   Até aqui a atualização dependia de a pessoa puxar a tela para baixo. Se
   ela deixasse o app aberto, podia passar o dia numa versão antiga — e no
   dia 23/09 foram dez builds. Agora o app pergunta ao servidor, de tempos
   em tempos, qual é o build publicado; achando um mais novo, limpa o cache
   e recarrega sozinho. Se houver formulário aberto, não interrompe: mostra
   um aviso com o botão Atualizar e espera.
═══════════════════════════════════════════════════════════ */
/* 25/09/2026: 20 minutos era muito — num dia de várias publicações a
   pessoa ficava meia hora numa versão velha. Passou para 3 minutos, e
   quando já há versão nova esperando o app reverifica de 30 em 30 s até
   achar uma brecha sem formulário aberto. */
const VERSAO_INTERVALO_MS = 3 * 60 * 1000;
const VERSAO_INSISTE_MS = 30 * 1000;
let _versaoInsistindo = null;

/* O build publicado vem do próprio sw.js (petermann-vNNN), que muda a cada
   versão — assim não há um quarto marcador de build para esquecer. */
async function _buildPublicado() {
  const r = await fetch('sw.js?nc=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) return null;
  const m = (await r.text()).match(new RegExp('petermann-v(' + '\\d' + '+)'));
  return m ? Number(m[1]) : null;
}

/* Enquanto uma foto ou arquivo é tratado há instantes sem nenhuma tela por cima (26/11/2026): o contador segura a
   atualização do começo ao fim, mesmo que a leitura dê erro. */
let _lendoFoto = 0;
const _segurandoRecarga =
  (fn) =>
  async (...args) => {
    _lendoFoto++;
    try {
      return await fn(...args);
    } finally {
      _lendoFoto--;
    }
  };
/* pelo window: troca a função global que os campos de foto chamam */
window.onFotoNota = _segurandoRecarga(onFotoNota);
window.onFotoNotaChange = _segurandoRecarga(onFotoNotaChange);
window.onArquivoNotaChange = _segurandoRecarga(onArquivoNotaChange);

/* Recarregar no meio de um lançamento apagaria o que a pessoa digitou. */
function _momentoBomParaRecarregar() {
  /* escondido: a câmera do celular pode estar aberta, e a foto ainda não chegou ao app */
  if (document.hidden) return false;
  if (_salvandoRepasse || _salvandoNota || _lendoFoto || _formEsperandoLeitura || window.LoteNotas?.ativo) return false;
  /* 30/11/2026: Documentos (envio e assinatura), o Custo da folha e o envio de holerite ficam dentro de #app-content, sem
     janela por cima — e a recarga apagava o digitado, a selfie e o código da assinatura */
  if (
    viewAtual === 'documentos' ||
    window.CustoFolha?.temRascunho?.() ||
    window.Revisao?.ativa?.() ||
    document.querySelector('#app-content .cf, #app-content .arq-folha-form, #app-content .arq-folha-apagar')
  )
    return false;
  /* câmera, recorte, leitura e editor contam: com o formulário escondido atrás deles, a foto em andamento se perderia */
  const abertos = [
    ...document.querySelectorAll(
      '.full-overlay, .modal-overlay, #cam-nota-overlay, #crop-overlay, #ocr-overlay, #qr-overlay, #ef-ov'
    ),
  ].filter((e) => getComputedStyle(e).display !== 'none' && !e.classList.contains('fechado'));
  return abertos.length === 0;
}

async function _aplicarAtualizacao() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) await reg.update();
    if (window.caches) {
      const chaves = await caches.keys();
      await Promise.all(chaves.map((k) => caches.delete(k)));
    }
  } catch (_) {}
  location.reload();
}

function _avisarVersaoNova(build) {
  if ($('aviso-versao')) return;
  const d = document.createElement('div');
  d.id = 'aviso-versao';
  d.className = 'aviso-versao';
  d.innerHTML = `<span>✨ Versão nova do app (${build}) disponível.</span>
    <button class="btn btn-sm btn-primary" onclick="_aplicarAtualizacao()">Atualizar agora</button>`;
  document.body.appendChild(d);
}

async function verificarVersao() {
  if (!navigator.onLine) return;
  let publicado = null;
  try {
    publicado = await _buildPublicado();
  } catch (_) {
    return;
  }
  if (!publicado || publicado <= APP_BUILD) return;

  /* Uma tentativa automática por versão: se depois de recarregar o build
     continuar velho (cache travado, arquivo pela metade), não entra em
     laço — passa a pedir o toque da pessoa. */
  let tentado = 0;
  try {
    tentado = Number(sessionStorage.getItem('build-tentado') || 0);
  } catch (_) {}
  if (tentado === publicado) {
    _avisarVersaoNova(publicado);
    return;
  }
  /* Só o formulário aberto segura a atualização — e só enquanto ele estiver
     aberto: o app volta a tentar de 30 em 30 s até achar a brecha, em vez de
     ficar na faixa esperando o toque (pedido do Cleiton, 25/09/2026). */
  if (!_momentoBomParaRecarregar()) {
    _avisarVersaoNova(publicado);
    if (!_versaoInsistindo) _versaoInsistindo = setInterval(verificarVersao, VERSAO_INSISTE_MS);
    return;
  }
  if (_versaoInsistindo) {
    clearInterval(_versaoInsistindo);
    _versaoInsistindo = null;
  }
  try {
    sessionStorage.setItem('build-tentado', String(publicado));
  } catch (_) {}
  await _aplicarAtualizacao();
}

document.addEventListener('DOMContentLoaded', () => {
  init();
  setTimeout(verificarVersao, 4000);
  setInterval(verificarVersao, VERSAO_INTERVALO_MS);
  /* 3 s de folga (26/11/2026): na volta da câmera do celular a foto chega logo depois deste evento */
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) setTimeout(verificarVersao, 3000);
  });
  window.addEventListener('online', () => verificarVersao()); // voltou o sinal no campo (25/09/2026)
  renderAuth('login');
  document.addEventListener('keydown', (e) => {
    if (window.Revisao?.tecla(e)) return;
    if (e.key === 'Escape') fecharFotoViewer();
    const aberto = $('foto-viewer-overlay')?.style.display === 'flex';
    if (aberto && e.key === 'ArrowLeft') fotoViewerVizinha(-1);
    if (aberto && e.key === 'ArrowRight') fotoViewerVizinha(1);
  });
  // deslizar o dedo na foto também troca (esquerda = próxima)
  let _x0 = null;
  const _img = $('foto-viewer-img');
  _img?.addEventListener(
    'touchstart',
    (e) => {
      _x0 = e.touches[0].clientX;
    },
    { passive: true }
  );
  _img?.addEventListener(
    'touchend',
    (e) => {
      if (_x0 == null) return;
      const dx = e.changedTouches[0].clientX - _x0;
      _x0 = null;
      if (Math.abs(dx) > 60) fotoViewerVizinha(dx < 0 ? 1 : -1);
    },
    { passive: true }
  );
});
