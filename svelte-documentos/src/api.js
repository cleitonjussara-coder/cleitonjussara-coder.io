/* Cliente da API do módulo Documentos e Avisos: fetch com Bearer. Erros viram ErroApi com mensagem em português. */
const BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api').replace(/\/+$/, '');

let baseAtual = BASE;
let token = '';
let aoSessaoVencer = null;

export function configurar({ token: t, aoVencer, base } = {}) {
  token = t || '';
  if (base) baseAtual = String(base).replace(/\/+$/, '');
  aoSessaoVencer = aoVencer || null;
}

export class ErroApi extends Error {
  constructor(mensagem, status = 0, dados = null) {
    super(mensagem);
    this.status = status;
    this.dados = dados;
  }
}

/* Mensagens padrão do Laravel (em inglês) nunca aparecem na tela. */
const PADRAO_LARAVEL =
  /^(not found|server error|too many attempts\.?|unauthenticated\.?|this action is unauthorized\.?|forbidden|method not allowed|page expired|service unavailable|bad gateway)$/i;

export function mensagemDe(dados, status) {
  /* 401, 429 e erros de servidor: sempre a frase em português */
  if (status === 401) return 'Sua sessão venceu. Entre de novo.';
  if (status === 429) return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
  if (status >= 500) {
    /* 04/12/2026: frase do próprio servidor (ex.: "Não conseguimos enviar o código por e-mail…") aparece; a padrão do
       Laravel, não */
    const m = dados && typeof dados.message === 'string' ? dados.message.trim() : '';
    return m && !PADRAO_LARAVEL.test(m) ? m : 'O servidor falhou. Tente de novo em instantes.';
  }
  if ([403, 404, 409, 422].includes(status)) {
    if (dados && dados.errors) {
      const primeiro = Object.values(dados.errors).flat()[0];
      if (primeiro && !PADRAO_LARAVEL.test(String(primeiro).trim())) return String(primeiro);
    }
    const m = dados && typeof dados.message === 'string' ? dados.message.trim() : '';
    if (m && !PADRAO_LARAVEL.test(m)) return m;
  }
  if (status === 403) return 'Você não tem permissão para isso.';
  if (status === 404) return 'Não encontrado.';
  if (status === 409) return 'Isso não pode ser feito agora. Atualize a tela e confira.';
  if (status === 413) return 'O arquivo é grande demais.';
  return 'Não foi possível concluir. Tente de novo.';
}

/* 04/12/2026 (verificação de 30/11, defeito 13): com sinal fraco o pedido não falhava, só demorava, e a tela ficava em
   "Assinando…" para sempre. Agora cada pedido tem tempo-limite: 30 s; envio de arquivo/assinatura (multipart), 2 min. */
export const LIMITE_MS = 30000;
export const LIMITE_ENVIO_MS = 120000;
export const MSG_LENTA = 'A conexão está lenta e o pedido não terminou. Confira a internet e tente de novo.';

async function req(metodo, caminho, { json, form } = {}) {
  const cab = { Accept: 'application/json', Authorization: 'Bearer ' + token };
  let corpo;
  if (form) corpo = form;
  else if (json !== undefined) {
    cab['Content-Type'] = 'application/json';
    corpo = JSON.stringify(json);
  }
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const relogio = ctl ? setTimeout(() => ctl.abort(), form ? LIMITE_ENVIO_MS : LIMITE_MS) : null;
  let res;
  let dados = null;
  try {
    try {
      res = await fetch(baseAtual + caminho, { method: metodo, headers: cab, body: corpo, signal: ctl?.signal });
    } catch {
      throw new ErroApi(
        ctl?.signal.aborted ? MSG_LENTA : 'Sem conexão com o servidor. Confira a internet e tente de novo.'
      );
    }
    if (res.status === 204) return null;
    try {
      dados = await res.json();
    } catch {
      /* corpo vazio ou não JSON; o tempo-limite no meio da leitura também cai aqui */
      if (ctl?.signal.aborted) throw new ErroApi(MSG_LENTA);
    }
  } finally {
    if (relogio) clearTimeout(relogio);
  }
  if (!res.ok) {
    if (res.status === 401 && aoSessaoVencer) aoSessaoVencer();
    throw new ErroApi(mensagemDe(dados, res.status), res.status, dados);
  }
  return dados;
}

export const api = {
  get: (c) => req('GET', c),
  post: (c, json) => req('POST', c, { json: json ?? {} }),
  postForm: (c, form) => req('POST', c, { form }),
};

/* ---- rotas do módulo (as mesmas de api/routes/documentos.php) ---- */
export const docs = {
  listar: () => api.get('/documentos').then((r) => r.documentos),
  ver: (id) => api.get('/documentos/' + id).then((r) => r.documento),
  arquivo: (id, qual = 'original', colaboradorId) =>
    api
      .get(`/documentos/${id}/arquivo?qual=${qual}` + (colaboradorId ? `&colaborador_id=${colaboradorId}` : ''))
      .then((r) => r.url),
  comprovante: (id, colaboradorId) =>
    api
      .get(`/documentos/${id}/comprovante` + (colaboradorId ? `?colaborador_id=${colaboradorId}` : ''))
      .then((r) => r.url),
  ciente: (id) => api.post(`/documentos/${id}/ciente`).then((r) => r.documento),
  recusar: (id, motivo) => api.post(`/documentos/${id}/recusar`, { motivo }).then((r) => r.documento),
  lembrar: (id) => api.post(`/documentos/${id}/lembrar`),
  cancelar: (id, motivo) => api.post(`/documentos/${id}/cancelar`, { motivo }).then((r) => r.documento),
  govbr: (id, form) => api.postForm(`/documentos/${id}/govbr`, form),
  codigo: (id) => api.post(`/documentos/${id}/codigo`),
  assinarApp: (id, form) => api.postForm(`/documentos/${id}/assinar-app`, form),
  enviar: (form) => api.postForm('/documentos', form), // { documento, aviso_local? } (13/11/2026)
};

export const avisos = {
  listar: () => api.get('/documentos/avisos').then((r) => r.avisos),
  ver: (id) => api.get('/documentos/avisos/' + id).then((r) => r.aviso),
  ciente: (id) => api.post(`/documentos/avisos/${id}/ciente`).then((r) => r.aviso),
  lembrar: (id) => api.post(`/documentos/avisos/${id}/lembrar`),
  cancelar: (id, motivo) => api.post(`/documentos/avisos/${id}/cancelar`, { motivo }).then((r) => r.aviso),
  enviar: (form) => api.postForm('/documentos/avisos', form).then((r) => r.aviso),
};

export const eu = () => api.get('/me');
export const colaboradores = () => api.get('/colaboradores');

/* ---- utilidades de tela ---- */
export const soData = (s) => (s ? String(s).split(' ')[0] : '');

/** Abre um link temporário em outra aba. A aba é aberta já no clique (senão o iPhone bloqueia) e recebe o endereço depois. */
export async function abrirEmAba(buscaUrl) {
  const aba = window.open('', '_blank');
  try {
    const url = await buscaUrl();
    if (aba) aba.location.href = url;
    else window.location.href = url;
    return url;
  } catch (e) {
    if (aba) aba.close();
    throw e;
  }
}

export function mascararEmail(e) {
  if (!e || !e.includes('@')) return '';
  const [a, b] = e.split('@');
  return a.slice(0, 1) + '***@' + b;
}

export function mascararCpf(c) {
  const n = String(c || '').replace(/\D/g, '');
  return n.length === 11 ? `***.${n.slice(3, 6)}.${n.slice(6, 9)}-**` : '';
}
