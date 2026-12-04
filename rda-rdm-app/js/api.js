'use strict';
/* ─────────────────────────────────────────────────────────────
   API.js — cliente da Petermann API (Laravel na Locaweb)
   Substitui o supabase-js: login, dados, anexos.

   • Token (Sanctum) fica no localStorage; vai em Authorization: Bearer.
   • Toda função devolve o JSON já convertido ou lança Error com a
     mensagem do servidor (message) — quem chama trata com try/catch.
   • Anexos: o servidor guarda o ARQUIVO em disco e o banco só o caminho
     (foto_path). Para <img> usa-se URL assinada (fotos.urls); para
     baixar, fotos.download (Bearer).
───────────────────────────────────────────────────────────── */
/* Fuso de Brasília (16/10/2026, pedido do Cleiton: "usar sempre o fuso horário de Brasília"). Toda hora mostrada e todo
   "hoje"/mês atual tirado do relógio passam por aqui, qualquer que seja o fuso do aparelho. Antes cada tela usava o relógio
   local do aparelho — e o "hoje" por toISOString() era o dia em UTC, que vira "amanhã" depois das 21h em Brasília. O mesmo
   arquivo roda na página e no service worker, por isso globalThis. */
globalThis.FusoBR = (() => {
  const TZ = 'America/Sao_Paulo';
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  /** Partes do instante `d` no horário de Brasília: { ano, mes, dia, hora, min, seg }. */
  const partes = (d = new Date()) => {
    const o = {};
    fmt.formatToParts(new Date(d)).forEach((p) => {
      o[p.type] = p.value;
    });
    return { ano: +o.year, mes: +o.month, dia: +o.day, hora: +o.hour % 24, min: +o.minute, seg: +o.second };
  };
  const p2 = (n) => String(n).padStart(2, '0');
  /** O dia de Brasília do instante `d`, como aaaa-mm-dd. */
  const hojeISO = (d) => {
    const p = partes(d);
    return p.ano + '-' + p2(p.mes) + '-' + p2(p.dia);
  };
  const dataHora = (d, opts) => new Date(d).toLocaleString('pt-BR', { timeZone: TZ, ...opts });
  const data = (d, opts) => new Date(d).toLocaleDateString('pt-BR', { timeZone: TZ, ...opts });
  const hora = (d, opts) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: TZ, ...opts });
  return { TZ, partes, hojeISO, dataHora, data, hora };
})();

globalThis.API = (() => {
  // globalThis: o mesmo arquivo roda na página e no service worker (envio em segundo plano)
  /* Produção: subdomínio da API. Em desenvolvimento local (http-server na
     8080 + `php artisan serve` na 8000) cai no segundo. */
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  /* Homologação (21/09/2026): teste.pmservicosagronomicos.com.br fala com a
     API de teste (api-teste na Locaweb, banco e fotos próprios). Nada que
     se faça lá toca a produção. */
  const HOMOLOG = location.hostname === 'teste.pmservicosagronomicos.com.br';
  const BASE = LOCAL
    ? 'http://127.0.0.1:8000/api'
    : HOMOLOG
      ? 'https://api.pmservicosagronomicos.com.br/teste/api'
      : 'https://api.pmservicosagronomicos.com.br/api';

  const K_TOKEN = 'api_token';
  let _token = null;
  try {
    _token = localStorage.getItem(K_TOKEN) || null;
  } catch (_) {}

  /* Perfil em cache: é o que deixa o app abrir SEM rede (o token continua
     válido; o /me falha e o cache responde). */
  const K_USER = 'api_user';
  let _user = null;
  try {
    _user = JSON.parse(localStorage.getItem(K_USER) || 'null');
  } catch (_) {}
  const _listeners = [];
  let _googleOk = null;

  /* Espelho da sessão para o ENVIO EM SEGUNDO PLANO (12/10/2026): o service worker não enxerga o localStorage,
     então o par token+uid da conta logada é copiado para o IndexedDB (DB.espelharSessao) — sempre o PAR, nunca
     um pedaço: token novo apaga o espelho e só o perfil (_setUser) o grava de novo, senão o token da conta nova
     poderia ficar casado com o uid da antiga e mandar a fila de uma conta com a chave da outra. */
  function _espelhar(completo, tokenAnterior) {
    try {
      globalThis.DB?.espelharSessao?.(completo ? _token : null, completo && _user ? _user.id : null, tokenAnterior);
    } catch (_) {}
  }

  /* Só GRAVA o espelho quando há token E perfil. Apagar é coisa do _setToken (mudança de token): _setUser(null) logo
     depois de um logout/401 não pode apagar de novo — no service worker isso furaria o "só apaga se for o mesmo token". */
  function _setUser(u) {
    _user = u || null;
    try {
      u ? localStorage.setItem(K_USER, JSON.stringify(u)) : localStorage.removeItem(K_USER);
    } catch (_) {}
    if (_token && _user) _espelhar(true);
  }

  function _setToken(t) {
    const antigo = _token;
    const mudou = (t || null) !== antigo;
    _token = t || null;
    try {
      t ? localStorage.setItem(K_TOKEN, t) : localStorage.removeItem(K_TOKEN);
    } catch (_) {}
    if (mudou) {
      /* o perfil guardado (_user) pertence ao token ANTIGO: com token novo ele não vale — o par token+perfil só volta a
         existir quando o perfil da conta nova chegar (_setUser). Sem isso o espelho podia casar token de uma conta com
         o uid de outra (ex.: retorno do Google sem rede). */
      if (t && _user) {
        _user = null;
        try {
          localStorage.removeItem(K_USER);
        } catch (_) {}
      }
      _espelhar(false, antigo);
    }
  }

  function _emit(ev, extra) {
    _listeners.forEach((cb) => {
      try {
        cb(ev, _user, extra || {});
      } catch (e) {
        console.warn('API listener:', e);
      }
    });
  }

  /* ── requisição base ─────────────────────────────────────── */
  /* Última data que o servidor informou, com o instante em que chegou —
     assim dá para acompanhar a passagem do tempo sem pedir de novo. */
  let _horaServidor = null;

  /* "Hoje" segundo o servidor (ou segundo o aparelho, enquanto ninguém
     falou com o servidor ainda). Devolve no formato aaaa-mm-dd. */
  function hojeDoServidor() {
    const agora = _horaServidor ? new Date(_horaServidor.hora + (Date.now() - _horaServidor.lidoEm)) : new Date();

    return FusoBR.hojeISO(agora); // o dia de Brasília, não o do fuso do aparelho
  }

  /* Instante atual segundo o servidor, em ms (ou do aparelho, se ninguém
     falou com o servidor ainda). Usado como marca do sync incremental. */
  function horaServidorMs() {
    return _horaServidor ? _horaServidor.hora + (Date.now() - _horaServidor.lidoEm) : Date.now();
  }

  async function req(method, path, { body, query, form, blob, timeout = 30_000 } = {}) {
    let url = BASE + path;
    if (query) {
      const qs = Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join('&');
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }
    const headers = { Accept: 'application/json' };
    if (_token) headers.Authorization = 'Bearer ' + _token;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeout);
    let r;
    try {
      r = await fetch(url, { method, headers, body: payload, signal: ctrl.signal });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'Servidor demorou para responder' : 'Sem conexão com o servidor', {
        cause: e,
      });
    } finally {
      clearTimeout(tid);
    }

    /* 24/09/2026: toda resposta traz o cabeçalho Date. É a data do SERVIDOR,
       e é ela que vale para saber o que é "hoje" — o relógio do celular pode
       estar adiantado, e aí a pessoa lançaria no futuro sem perceber. */
    try {
      const cab = r.headers.get('Date');
      if (cab) {
        const d = new Date(cab);
        if (!isNaN(d.getTime())) _horaServidor = { hora: d.getTime(), lidoEm: Date.now() };
      }
    } catch (_) {}

    if (r.status === 401 && _token) {
      /* token revogado/expirado: derruba a sessão local e avisa o app */
      _setToken(null);
      _setUser(null);
      _emit('SIGNED_OUT');
    }
    if (blob) {
      if (!r.ok) throw new Error(await _msg(r));
      /* 23/09/2026: o servidor respondeu 200, mas guardar o arquivo no
         aparelho pode falhar — o caso real foi disco cheio, e a mensagem
         crua ("Failed to fetch") parecia problema do servidor. */
      try {
        return await r.blob();
      } catch (e) {
        throw new Error(
          'O servidor enviou o arquivo, mas o aparelho não conseguiu guardá-lo — verifique o espaço livre e tente de novo.',
          { cause: e }
        );
      }
    }
    if (r.status === 204) return null;
    const txt = await r.text();
    let j = null;
    try {
      j = txt ? JSON.parse(txt) : null;
    } catch (_) {
      /* resposta não era JSON */
    }
    if (!r.ok) {
      const e = new Error((j && j.message) || `Erro ${r.status}`);
      e.status = r.status;
      e.errors = j?.errors || null;
      e.corpo = j; // 03/11/2026: a fila de envio lê conflito/apagada/nota da recusa (409 e 410 do PUT da nota e do anexo)
      throw e;
    }
    return j;
  }
  async function _msg(r) {
    try {
      const j = await r.json();
      return j.message || `Erro ${r.status}`;
    } catch (_) {
      return `Erro ${r.status}`;
    }
  }

  /* ── sessão ──────────────────────────────────────────────── */
  const auth = {
    get token() {
      return _token;
    },
    get user() {
      return _user;
    },
    isLogged: () => !!_token,

    /* Só para o service worker (envio em segundo plano): usa este token SÓ na memória, sem tocar no localStorage
       nem no espelho. Um 401 ainda derruba a sessão (_setToken(null) apaga o espelho). */
    usarToken(t) {
      _token = t || null;
    },

    onChange(cb) {
      _listeners.push(cb);
    },

    /* Chamado no boot. Lê o retorno do Google (#token=…) e o link de
       redefinição (?reset=…&email=…), depois valida o token guardado.
       Devolve { user, recovery } — recovery = veio do e-mail de senha. */
    async init() {
      const out = { user: null, recovery: null, googleToken: null, authError: null, convite: null };

      // retorno do login Google: tudo vem no fragmento da URL
      if (location.hash && location.hash.length > 1) {
        const h = new URLSearchParams(location.hash.slice(1));
        if (h.get('token')) {
          _setToken(h.get('token'));
          if (h.get('google_token')) {
            out.googleToken = { token: h.get('google_token'), exp: Number(h.get('google_exp') || 0) * 1000 };
          }
          history.replaceState(null, '', location.pathname + location.search);
        } else if (h.get('auth_error')) {
          out.authError = h.get('auth_error');
          history.replaceState(null, '', location.pathname + location.search);
        } else if (h.get('drive_backup')) {
          // volta da autorização do Drive para o backup (21/09/2026): ok | cancelado | google | invalido | sem_permissao
          out.driveBackup = h.get('drive_backup');
          history.replaceState(null, '', location.pathname + location.search);
        }
      }
      // link do e-mail "esqueci a senha"
      const q = new URLSearchParams(location.search);
      if (q.get('reset') && q.get('email')) {
        out.recovery = { token: q.get('reset'), email: q.get('email') };
      }
      // link de convite do gestor (21/09/2026): ?convite=<token> → cadastro com papel pré-definido
      if (q.get('convite')) out.convite = q.get('convite');

      if (_token) {
        /* 27/11/2026 (verificação de 26/11, fase 2 item 1): com sinal fraco o /me podia segurar a tela de login até 30 s.
           Com perfil guardado, espera no máximo 2,5 s e abre com ele; o /me segue sozinho e, se der 401, o req() derruba
           a sessão como sempre (SIGNED_OUT). Sem perfil guardado (1º acesso), espera a resposta como antes. */
        const me = req('GET', '/me').then((u) => {
          _setUser(u);
          return _user;
        });
        const guardado = _user;
        try {
          out.user = guardado
            ? await Promise.race([me, new Promise((r) => setTimeout(() => r(guardado), 2500))])
            : await me;
        } catch (e) {
          /* sem rede: mantém o token e abre com o perfil em cache;
             401 já derrubou tudo no req() */
          out.user = e.status === 401 ? null : _user;
        }
        me.catch(() => {}); // a resposta que chegar depois do prazo não vira erro solto
      }
      return out;
    },

    async register({ nome, email, password, convite }) {
      const r = await req('POST', '/auth/register', { body: { nome, email, password, convite: convite || undefined } });
      _setToken(r.token);
      _setUser(r.user);
      _emit('SIGNED_IN');
      return r.user;
    },
    async login({ email, password }) {
      const r = await req('POST', '/auth/login', { body: { email, password } });
      _setToken(r.token);
      _setUser(r.user);
      _emit('SIGNED_IN');
      return r.user;
    },
    async logout() {
      try {
        if (_token) await req('POST', '/auth/logout');
      } catch (_) {}
      _setToken(null);
      _setUser(null);
      _emit('SIGNED_OUT');
    },
    /* limpa só o lado local (sessão temporária do link de senha, erro etc.) */
    clearLocal() {
      _setToken(null);
      _setUser(null);
    },

    forgot: (email) => req('POST', '/auth/forgot', { body: { email } }),
    reset: ({ email, token, password }) => req('POST', '/auth/reset', { body: { email, token, password } }),

    /* O login Google existe no servidor? (GOOGLE_CLIENT_ID configurado).
       Consultado uma vez por sessão; sem rede assume que não. */
    async googleDisponivel() {
      if (_googleOk !== null) return _googleOk;
      try {
        _googleOk = !!(await req('GET', '/ping', { timeout: 8_000 }))?.google;
      } catch (_) {
        return false;
      }
      return _googleOk;
    },

    /* URL para onde mandar o navegador. drive=true pede o escopo do Drive
       (gestor/admin); hint = e-mail para o Google pré-selecionar a conta. */
    googleUrl({ drive = false, hint = '' } = {}) {
      const p = new URLSearchParams();
      if (drive) p.set('drive', '1');
      if (hint) p.set('hint', hint);
      const qs = p.toString();
      return `${BASE}/auth/google/redirect${qs ? '?' + qs : ''}`;
    },

    me: async () => {
      _setUser(await req('GET', '/me'));
      return _user;
    },
    updateMe: async (nome) => {
      _setUser(await req('PATCH', '/me', { body: { nome } }));
      return _user;
    },
    fotoPerfil: async (blob, ext) => {
      const form = new FormData();
      form.append('file', blob, `perfil.${ext || 'jpg'}`);
      if (ext) form.append('ext', ext);
      _setUser(await req('POST', '/me/foto', { form, timeout: 120_000 }));
      return _user;
    },
    removerFotoPerfil: async () => {
      _setUser(await req('DELETE', '/me/foto'));
      return _user;
    },
  };

  /* ── dados ───────────────────────────────────────────────── */
  const colaboradores = {
    list: () => req('GET', '/colaboradores'),
    /* rastreio da equipe (gestor/admin, 11/10/2026): visto no app, última nota, contagens e notas recentes por pessoa */
    atividade: () => req('GET', '/colaboradores/atividade'),
    get: (id) => req('GET', `/colaboradores/${id}`),
    update: (id, data) => req('PATCH', `/colaboradores/${id}`, { body: data }),
    /* 20/09/2026: desativar/reativar e exclusão em duas confirmações */
    listTodos: () => req('GET', '/colaboradores', { query: { todos: '1' } }),
    ativo: (id, ativo) => req('PATCH', `/colaboradores/${id}/ativo`, { body: { ativo } }),
    excluir: (id, confirmacao) =>
      req('POST', `/colaboradores/${id}/excluir`, { body: { confirmacao }, timeout: 120_000 }),
    cancelarExclusao: (id) => req('DELETE', `/colaboradores/${id}/excluir`),
    /* 22/09/2026: gestor confirma (ou recusa) a entrada de cadastro novo */
    confirmar: (id, aceita = true) => req('POST', `/colaboradores/${id}/confirmar`, { body: { aceita } }),
    /* troca de papel/regime, pro Histórico do gestor/admin (26/09/2026) */
    historico: (since) => req('GET', '/colaboradores/historico', { query: { since: since || undefined } }),
  };

  /* params: { since, ano, mes, user_id, deleted: '0'|'1', fields: 'a,b' } */
  const notas = {
    list: (params) => req('GET', '/notas', { query: params }),
    upsert: (rec) => req('PUT', `/notas/${rec.id}`, { body: rec }),
    delete: (id) => req('DELETE', `/notas/${id}`),
    /* ids apagados em definitivo desde `since` — as lápides (25/09/2026) */
    apagadas: (since) => req('GET', '/notas/apagadas' + (since ? '?since=' + encodeURIComponent(since) : '')),
    /* mesma lápide, mas com quem apagou/de quem era — pro Histórico do
       gestor/admin (26/09/2026). */
    apagadasDetalhe: (since) => req('GET', '/notas/apagadas', { query: { detalhe: 1, since: since || undefined } }),
    /* gestor/admin corrige o grupo do lançamento (23/09/2026) */
    lixeira: (id, deleted = true) => req('PATCH', `/notas/${id}/lixeira`, { body: { deleted } }),
    corrigirTipo: (id, tipo, subtipo = null) => req('PATCH', `/notas/${id}/tipo`, { body: { tipo, subtipo } }),
    /* quem mudou o quê na nota (06/11/2026): só existe no servidor, nunca entra no IndexedDB */
    historico: (id) => req('GET', `/notas/${encodeURIComponent(id)}/historico`),
    /* foto original guardada quando alguém ajustou a foto (13/11/2026): há? / voltar a ela */
    fotoOriginal: (id) => req('GET', `/notas/${encodeURIComponent(id)}/foto/original`),
    restaurarFotoOriginal: (id) => req('POST', `/notas/${encodeURIComponent(id)}/foto/original`),
    /* valor/data/emitente oficiais pela URL do QR (servidor abre o portal do
       SEFAZ). null quando o portal não respondeu — o app fica com o OCR. */
    consultarQr: async (qrUrl, chave) => {
      const r = await req('POST', '/notas/consultar-qr', {
        body: { qr_url: qrUrl, chave: chave || null },
        timeout: 25_000,
      });
      return r && typeof r.valor === 'number' ? r : null;
    },
    /* IA de visão lê a foto da nota → { dados: {cnpj, razao_social, valor, data, numero, serie, chave}|null, motivo }.
       Sugestão já validada pelo servidor (CNPJ/chave/data/valor); null = sem IA, sem saldo ou não leu. */
    lerFotoIa(blob) {
      const form = new FormData();
      form.append('file', blob, 'nota.jpg');
      return req('POST', '/notas/ler-foto', { form, timeout: 45_000 });
    },
    existem: async (ids) => (await req('POST', '/notas/existem', { body: { ids } })).notas || [],
    chaveExiste: async (chave, ignoreId) =>
      (await req('POST', '/notas/chave-existe', { body: { chave, ignore_id: ignoreId || null } })).existe,
    /* trava de EQUIPE (21/10/2026): a mesma nota já foi lançada por alguém, inclusive pelo Faturamento (sem dono)?
       Chave, NFS-e, nº+fornecedor ou dia+valor+fornecedor em TODAS as notas vivas → { existe, motivo, origem, nota? };
       o colaborador comum recebe só existe/motivo/origem, nunca a nota. Timeout curto: sinal ruim não trava o Salvar. */
    duplicada: (cand) => req('POST', '/notas/duplicada', { body: cand, timeout: 8_000 }),
    /* sobe o anexo; o servidor grava em disco e devolve { foto_path }.
       userId = dono da nota, para quando ela ainda não existe no servidor
       (o anexo sobe antes da nota — anexo obrigatório vale na API).
       semColaborador (28/09/2026): Faturamento sem dono — sem isso o
       servidor não sabe distinguir "não mandei user_id" de "esta nota é
       de propósito sem colaborador nenhum". */
    foto(id, blob, ext, userId, semColaborador, data) {
      const form = new FormData();
      form.append('file', blob, `anexo.${ext || 'jpg'}`);
      if (ext) form.append('ext', ext);
      if (userId) form.append('user_id', userId);
      if (semColaborador) form.append('sem_colaborador', '1');
      if (data) form.append('data', data); // 06/11/2026: o anexo não entra se a edição que ele acompanha cai em mês fechado
      return req('POST', `/notas/${id}/foto`, { form, timeout: 120_000 });
    },
    repararFotos: () => req('POST', '/notas/reparar-fotos'),
  };

  const repasses = {
    list: (params) => req('GET', '/repasses', { query: params }),
    upsert: (rec) => req('PUT', `/repasses/${rec.id}`, { body: rec }),
    /* gestor/admin marca o pedido como pago: o servidor cria o repasse recebido (21/09/2026).
       valor é opcional (25/09/2026): paga um valor diferente do que foi pedido. */
    atendido: (id, valor) => req('PATCH', `/repasses/${id}/atendido`, { body: { valor: valor ?? undefined } }),
    /* C.V. (24/10/2026): o próprio colaborador confirma que o pedido caiu; valor = o que foi depositado de fato. */
    recebi: (id, valor) => req('PATCH', `/repasses/${id}/recebi`, { body: { valor: valor ?? undefined } }),
    /* 18/11/2026: gestor recusa o pedido com motivo; o servidor guarda quem/quando/motivo e avisa o colaborador */
    recusar: (id, motivo) => req('PATCH', `/repasses/${id}/recusar`, { body: { motivo: motivo || undefined } }),
  };

  /* Notificação no celular (24/09/2026) */
  const push = {
    chave: () => req('GET', '/push/chave'),
    inscrever: (dados) => req('POST', '/push/inscrever', { body: dados }),
    desinscrever: (endpoint) => req('DELETE', '/push/inscrever', { body: { endpoint } }),
    testar: () => req('POST', '/push/testar'),
    equipe: () => req('GET', '/push/equipe'), // gestor/admin (12/11/2026)
    lembrar: (ids) => req('POST', '/push/lembrar', { body: ids ? { ids } : {} }),
  };

  const fotos = {
    /* [paths] → { path: urlAssinada | null } (vale FOTO_URL_TTL, 5 min) */
    async urls(paths) {
      const lista = (paths || []).filter(Boolean);
      if (!lista.length) return {};
      const r = await req('POST', '/fotos/urls', { body: { paths: lista } });
      const out = {};
      (r || []).forEach((x) => {
        out[x.path] = x.url;
      });
      return out;
    },
    async url(path) {
      return (await fotos.urls([path]))[path] || null;
    },
    /* fresca (13/11/2026): logo depois de trocar a foto o nome do arquivo é o mesmo, e o navegador devolveria a antiga do cache */
    download: (path, fresca = false) =>
      req('GET', `/fotos/${path}`, { blob: true, timeout: 120_000, query: fresca ? { t: Date.now() } : undefined }),
  };

  /* Frota: veículos e registros de km (16/09/2026). Online, sem fila. */
  const frota = {
    veiculos: (todos) => req('GET', '/veiculos', { query: todos ? { todos: '1' } : undefined }),
    veiculoUpsert: (id, d) => req('PUT', `/veiculos/${id}`, { body: d }),
    km: (params) => req('GET', '/km', { query: params }),
    kmUpsert: (id, d) => req('PUT', `/km/${id}`, { body: d }),
    kmDelete: (id) => req('DELETE', `/km/${id}`),
    kmFoto(id, blob, ext) {
      const form = new FormData();
      form.append('file', blob, `odometro.${ext || 'jpg'}`);
      if (ext) form.append('ext', ext);
      return req('POST', `/km/${id}/foto`, { form, timeout: 120_000 });
    },
    /* IA de visão lê o odômetro do recorte (2ª tentativa) → { valor, motivo } */
    kmLerFoto(blob) {
      const form = new FormData();
      form.append('file', blob, 'odometro.jpg');
      return req('POST', '/km/ler-foto', { form, timeout: 45_000 });
    },
    resumo: (ano, mes) => req('GET', '/frota/resumo', { query: { ano, mes } }),
    anual: (ano) => req('GET', '/frota/anual', { query: { ano } }),
    /* histórico com filtros e painel dia/semana/mês + ranking (21/10/2026) */
    historico: (params) => req('GET', '/frota/historico', { query: params }),
    painel: (params) => req('GET', '/frota/painel', { query: params }),
  };

  /* Ponto de presença (18/09/2026). */
  const ponto = {
    list: (params) => req('GET', '/ponto', { query: params }),
    bater: (item) => req('POST', '/ponto/bater', { body: item }),
    upsert: (id, d) => req('PUT', `/ponto/${id}`, { body: d }),
    delete: (id) => req('DELETE', `/ponto/${id}`),
    resumo: (ano, mes) => req('GET', '/ponto/resumo', { query: { ano, mes } }),
    feriados: (ano) => req('GET', '/feriados', { query: { ano } }),
    feriadoUpsert: (data, nome) => req('PUT', '/feriados', { body: { data, nome } }),
    feriadoDelete: (data) => req('DELETE', `/feriados/${data}`),
  };

  /* Atividade em campo (08/11/2026): início/fim por fazenda e campo, com localização. */
  const atividadesCampo = {
    list: (params) => req('GET', '/atividades-campo', { query: params, timeout: 15_000 }),
    equipe: () => req('GET', '/atividades-campo/equipe', { timeout: 15_000 }),
    /* buscador do início: fazendas e campos já registrados pela equipe; com_apagados traz os da lixeira marcados (09/11/2026) */
    campos: () => req('GET', '/atividades-campo/campos', { query: { com_apagados: 1 }, timeout: 15_000 }),
    /* lixeira (09/11/2026): apagar/restaurar registro e campo; apagar de vez só gestor e admin */
    lixeira: () => req('GET', '/atividades-campo/lixeira', { timeout: 15_000 }),
    apagar: (id) => req('DELETE', `/atividades-campo/${encodeURIComponent(id)}`),
    restaurar: (id) => req('POST', `/atividades-campo/${encodeURIComponent(id)}/restaurar`),
    apagarDefinitivo: (id) => req('DELETE', `/atividades-campo/${encodeURIComponent(id)}/definitivo`),
    lixeiraCampos: () => req('GET', '/atividades-campo/campos/lixeira', { timeout: 15_000 }),
    apagarCampo: (item) => req('POST', '/atividades-campo/campos/apagar', { body: item }),
    restaurarCampo: (item) => req('POST', '/atividades-campo/campos/restaurar', { body: item }),
    apagarCampoDefinitivo: (item) => req('POST', '/atividades-campo/campos/definitivo', { body: item }),
    cadastrarCampo: (item) => req('POST', '/atividades-campo/campos', { body: item }), // gestor/admin/focal (09/11/2026)
    editarCampo: (item) => req('PUT', '/atividades-campo/campos', { body: item }),
    iniciar: (item) => req('POST', '/atividades-campo/iniciar', { body: item }),
    finalizar: (id, item) => req('POST', `/atividades-campo/${id}/finalizar`, { body: item }),
    editar: (id, item) => req('PATCH', `/atividades-campo/${encodeURIComponent(id)}`, { body: item }), // corrigir registro (09/11/2026)
  };

  /* Backup do banco (SQLite) — só admin. Devolve o arquivo como Blob. */
  const backup = {
    banco: () => req('GET', '/backup/banco', { blob: true, timeout: 300_000 }),
    lista: () => req('GET', '/backup/lista'),
    completo: () => req('GET', '/backup/completo', { blob: true, timeout: 600_000 }),
    arquivo: (nome) => req('GET', `/backup/arquivo/${encodeURIComponent(nome)}`, { blob: true, timeout: 600_000 }),
    /* cópia no Google Drive (21/09/2026): status, URL de autorização, envio manual, desconectar */
    drive: () => req('GET', '/backup/drive'),
    driveUrl: () => req('GET', '/backup/drive/url'),
    driveEnviar: () => req('POST', '/backup/drive/enviar', { timeout: 600_000 }),
    driveDesconectar: () => req('DELETE', '/backup/drive'),
  };

  /* Planilha de C.V. no modelo da empresa, preenchida pelo servidor (19/09/2026). */
  /* Convite por link (21/09/2026): gestor/admin cria; a tela de cadastro consulta (público). */
  const convites = {
    criar: (role, nome) => req('POST', '/convites', { body: { role, nome: nome || undefined } }),
    lista: () => req('GET', '/convites'),
    ver: (token) => req('GET', '/auth/convites/' + encodeURIComponent(token)),
  };

  /* Chave "incluir notas extras" (build 687): quem não passa o valor manda o do aparelho (window.FatExtras, em fat-ajuste.js);
     sem o módulo, desligada. O servidor espera 1 ou 0. */
  const _extras = (x) => (x === undefined ? (window.FatExtras?.ligado?.() ? 1 : 0) : x ? 1 : 0);

  const relatorio = {
    cv: (ano, userId, formato) =>
      req('GET', '/relatorio/cv', {
        query: { ano, user_id: userId || undefined, formato },
        blob: true,
        timeout: 300_000,
      }),
    rdmrda: (ano, userId, formato) =>
      req('GET', '/relatorio/rdmrda', {
        query: { ano, user_id: userId || undefined, formato: formato || 'xlsx' },
        blob: true,
        timeout: 300_000,
      }), // modelo RDM/RDA (21/09/2026)
    equipe: (ano, mes, ids) =>
      req('GET', '/relatorio/equipe', {
        query: { ano, mes, ids: ids?.length ? ids.join(',') : undefined },
        blob: true,
        timeout: 300_000,
      }),
    cvEquipe: (ano, ids, modo) =>
      req('GET', '/relatorio/cv-equipe', {
        query: { ano, ids: ids?.length ? ids.join(',') : undefined, modo: modo || 'unico' },
        blob: true,
        timeout: 600_000,
      }),
    /* fila das planilhas da equipe (06/11/2026) */
    pedirCvEquipe: (ano, ids, modo) =>
      req('POST', '/relatorio/cv-equipe/pedido', { body: { ano, ids: ids || [], modo: modo || 'unico' } }),
    pedido: (id) => req('GET', `/relatorio/pedidos/${id}`),
    pedidoArquivo: (id) => req('GET', `/relatorio/pedidos/${id}/arquivo`, { blob: true, timeout: 300_000 }),
    km: (ano, mes, ids, modo) =>
      req('GET', '/relatorio/km', {
        query: { ano, mes, ids: ids?.length ? ids.join(',') : undefined, modo: modo || 'unico' },
        blob: true,
        timeout: 180_000,
      }),
    kmControle: (ano) =>
      req('GET', '/relatorio/km', { query: { ano, tipo: 'controle' }, blob: true, timeout: 180_000 }), // planilha de controle da frota (31/10/2026)   // Planilha de KM (31/10/2026)
    faturamento: (ano, mes, formato, extras) =>
      req('GET', '/relatorio/faturamento', {
        query: { ano, mes: mes || undefined, formato: formato || undefined, extras: _extras(extras) },
        blob: true,
        timeout: 120_000,
      }), // pago direto pela empresa (26/09/2026); formato 'xlsx' = Planilha de Faturamento do ano (22/10/2026)
  };

  /* Arquivos no servidor, no lugar do Drive (19/09/2026). */
  const arquivos = {
    resumo: (ano, extras) => req('GET', '/arquivos/resumo', { query: { ano, extras: _extras(extras) } }),
    notas: (userId, ano, mes, fat, extras) =>
      req('GET', '/arquivos/notas', {
        query: {
          user_id: userId || undefined,
          ano,
          mes: mes || undefined,
          faturamento: fat ? 1 : undefined,
          extras: fat ? _extras(extras) : undefined,
        },
      }),
    zipEquipe: (ano, mes) =>
      req('GET', '/arquivos/zip-equipe', { query: { ano, mes: mes || undefined }, blob: true, timeout: 600_000 }),
    zip: (userId, ano, mes, fat, extras) =>
      req('GET', '/arquivos/zip', {
        query: {
          user_id: userId || undefined,
          ano,
          mes: mes || undefined,
          faturamento: fat ? 1 : undefined,
          extras: fat ? _extras(extras) : undefined,
        },
        blob: true,
        timeout: 300_000,
      }),
    /* Soma total (build 687): faturamento + notas extras + folha + equipe por mês, trimestre (T1..T4) e ano; as extras vêm
       sempre e só entram no total com extras=1. Build 693: cada linha traz `aguardando` (fora do total só por aguardar
       conferência, com a chave do pedido) e `aguardando_extras` (a parte das extras, sempre); a resposta traz com_extras */
    somaTotal: (ano, extras) => req('GET', '/arquivos/soma-total', { query: { ano, extras: _extras(extras) } }),
  };

  /* Folha de pagamento por colaborador (28/11/2026): sempre direto no servidor, nada fica no aparelho.
     O link original vai SEM colaborador_id quando é a própria pessoa: o servidor trata como abertura do dono. */
  const folha = {
    listar: (colaboradorId, ano) => req('GET', '/documentos/folha', { query: { colaborador_id: colaboradorId, ano } }),
    enviar: (form) => req('POST', '/documentos/folha', { form, timeout: 120_000 }),
    apagar: (id, motivo) => req('POST', `/documentos/${id}/cancelar`, { body: { motivo } }),
    restaurar: (id) => req('POST', `/documentos/folha/${id}/restaurar`),
    link: async (id, qual, colaboradorId) =>
      (
        await req('GET', `/documentos/${id}/arquivo`, {
          query: { qual, colaborador_id: qual === 'assinado' ? colaboradorId : undefined },
        })
      ).url,
    comprovante: async (id, colaboradorId) =>
      (await req('GET', `/documentos/${id}/comprovante`, { query: { colaborador_id: colaboradorId } })).url,
    zip: (colaboradorId, ano) =>
      req('GET', '/documentos/folha/zip', {
        query: { colaborador_id: colaboradorId, ano },
        blob: true,
        timeout: 300_000,
      }),
  };

  /* Folha de pagamento por linhas (build 687; no 686 era um total por mês): direto no servidor, sem fila offline. Várias
     linhas por mês (13º, férias). Fica fora de `folha` acima, que é a pasta de holerites (e já tem um `apagar`). */
  const folhaLancamentos = {
    ano: (ano) => req('GET', '/folha', { query: { ano } }), // { lancamentos: [{ id, ano, mes, descricao, valor, data_pagamento }] }
    criar: (body) => req('POST', '/folha', { body }), // devolve a linha criada; body.id (UUID do app) repetido devolve a existente (build 693)
    editar: (id, body) => req('PUT', `/folha/${encodeURIComponent(id)}`, { body }), // devolve a linha
    apagar: (id) => req('DELETE', `/folha/${encodeURIComponent(id)}`),
    /* build 693: apagar é lógico; o histórico diz quem criou/alterou/apagou e a linha apagada volta pelo restaurar */
    historico: (ano) => req('GET', '/folha/historico', { query: { ano } }), // { ano, historico: [...] }
    restaurar: (id) => req('POST', `/folha/${encodeURIComponent(id)}/restaurar`), // devolve a linha
  };

  /* Notas fora do faturamento (01/12/2026): lista de ids e marcação em lote. */
  const faturamentoFora = {
    lista: () => req('GET', '/faturamento/fora'),
    marcar: (ids, fora) => req('PUT', '/faturamento/fora', { body: { ids, fora } }),
  };

  /* Pedido de justificativa (19/10/2026): o gestor pede pelo Rastreio, o colaborador responde pelo sino.
     Sempre direto no servidor (não passa pela fila offline: é conversa entre duas pessoas). */
  const justificativas = {
    list: ({ since, colaborador_id } = {}) =>
      req('GET', '/justificativas', {
        query: { since: since || undefined, colaborador_id: colaborador_id || undefined },
      }), // Histórico (gestor/admin)
    sino: () => req('GET', '/justificativas/sino', { timeout: 8_000 }), // o que cabe no sino de quem está logado
    pedir: ({ colaborador_id, motivo, mensagem }) =>
      req('POST', '/justificativas', { body: { colaborador_id, motivo, mensagem: mensagem || null } }),
    responder: (id, resposta) => req('POST', `/justificativas/${id}/responder`, { body: { resposta } }),
    visto: (id) => req('PATCH', `/justificativas/${id}/visto`),
    cancelar: (id) => req('DELETE', `/justificativas/${id}`),
  };

  /* Aviso para corrigir nota (24/10/2026, pedido do Cleiton): gestor/admin avisa o dono pelo quadro "O que falta
     corrigir"; o colaborador vê no sino e corrige. Tudo direto no servidor (é aviso, não lançamento). */
  const avisosCorrecao = {
    list: (notaIds) =>
      req('GET', '/avisos-correcao', { query: { nota_ids: (notaIds || []).join(',') || undefined }, timeout: 8_000 }), // último aviso de cada nota (gestor/admin)
    sino: () => req('GET', '/avisos-correcao/sino', { timeout: 8_000 }), // avisos abertos de quem está logado
    avisar: ({ nota_id, motivos, mensagem }) =>
      req('POST', '/avisos-correcao', { body: { nota_id, motivos, mensagem: mensagem || null } }),
    visto: (id) => req('PATCH', `/avisos-correcao/${id}/visto`),
  };

  /* "✓ conferido" (18/11/2026): marcas de nota e repasse conferidos pelo gestor/admin, numa tabela própria do servidor */
  /* desligado em 29/11/2026 a pedido do Cleiton ("não se necessita por agora"): sem sb.conferencias a ficha, a fila de
     decisões e o Histórico ficam sem o recurso. Para religar: aqui e CONFERIDO_LIGADO=true no .env do servidor. As marcas
     já feitas continuam no banco. */
  const CONFERIDO_LIGADO = false;
  const conferencias = {
    list: ({ dono_id, since } = {}) =>
      req('GET', '/conferencias', {
        query: { dono_id: dono_id || undefined, since: since || undefined },
        timeout: 8_000,
      }),
    salvar: ({ tipo, registro_id, conferido }) =>
      req('PUT', '/conferencias', { body: { tipo, registro_id, conferido: !!conferido } }),
    faltam: () => req('GET', '/conferencias/faltam', { timeout: 10_000 }), // notas a conferir por pessoa e mês (fila de decisões, 27/11/2026)
    lote: (registro_ids) => req('PUT', '/conferencias/lote', { body: { registro_ids }, timeout: 30_000 }), // conferir em lote (27/11/2026)
  };

  /* Manutenção do servidor — só admin (a hospedagem não tem terminal). */
  const admin = {
    status: () => req('GET', '/admin/status'),
    migrar: () => req('POST', '/admin/migrar', { timeout: 120_000 }),
    armazenamento: () => req('GET', '/admin/armazenamento'), // espaço em disco (21/09/2026)
    saude: () => req('GET', '/admin/saude'), // cartão Saúde do sistema (06/11/2026)
    dominio: () => req('GET', '/admin/dominio', { timeout: 20_000 }), // vencimento do domínio (01/12/2026)
  };

  /* Fechamento de mês (06/11/2026): cada escrita devolve o quadro inteiro, já atualizado. */
  const busca = {
    geral: (query) => req('GET', '/busca', { query }),
  };

  const fechamento = {
    lista: () => req('GET', '/fechamento'),
    aguardando: () => req('GET', '/fechamento/aguardando'),
    resumo: (ano, mes) => req('GET', '/fechamento/resumo', { query: { ano, mes }, timeout: 8_000 }), // o que falta olhar antes de fechar (27/11/2026)
    fechar: (ano, mes) => req('POST', '/fechamento/fechar', { body: { ano, mes } }),
    reabrir: (ano, mes, motivo) => req('POST', '/fechamento/reabrir', { body: { ano, mes, motivo } }),
    conferir: (id) => req('POST', `/fechamento/fora/${encodeURIComponent(id)}/conferir`),
  };

  /* Assistente do "Como usar" (01/11/2026): RAG só sobre o texto da ajuda → { resposta, fontes, motivo }. */
  const assistente = {
    perguntar: (pergunta) => req('POST', '/assistente/perguntar', { body: { pergunta }, timeout: 40_000 }),
  };

  const cnpj = {
    get: (c) => req('GET', `/cnpj/${c}`),
    set: (c, data) => req('PUT', `/cnpj/${c}`, { body: data }),
  };

  return {
    BASE,
    HOMOLOG,
    req,
    hojeDoServidor,
    horaServidorMs,
    auth,
    colaboradores,
    notas,
    repasses,
    push,
    fotos,
    cnpj,
    assistente,
    busca,
    backup,
    admin,
    frota,
    ponto,
    atividadesCampo,
    relatorio,
    arquivos,
    folha,
    folhaLancamentos,
    faturamentoFora,
    convites,
    justificativas,
    avisosCorrecao,
    conferencias: CONFERIDO_LIGADO ? conferencias : null,
    fechamento,
    /* 04/12/2026: histórico do Início da gestão numa chamada (notas já somadas + repasses) */
    gestao: { historico: () => req('GET', '/gestao/historico') },
  };
})();
