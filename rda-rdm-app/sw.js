/* ─────────────────────────────────────────────────────────────
   Service Worker — Petermann App
   Estratégia:
     • Shell (HTML/JS/CSS locais) → Network First (cache só como reserva offline)
     • CDN externos (Tesseract, SheetJS, jsQR) → Stale-While-Revalidate
     • Petermann API (outra origem) → Network Only (não faz sentido cachear)
───────────────────────────────────────────────────────────── */
const CACHE = 'petermann-v686';
/* Caminhos RELATIVOS ao sw.js — não comece com "/".
   Com "/index.html" o service worker procurava na raiz do domínio, mas o app
   é servido em /rda-rdm-app/: guardava a página de redirecionamento da raiz
   no lugar do app e o manifest/ícones davam 404 e ficavam de fora (o
   .catch() do install engolia o erro, então nada disso aparecia).
   Relativo funciona em qualquer pasta — e é o que faz o app continuar
   inteiro se um dia ele mudar de endereço ou de servidor. */
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './logo.jpg?v=159',
  './icon-192.png?v=160',
  './icon-512.png?v=160',
  './js/app.js',
  './js/api.js',
  './js/db.js',
  './js/nfce.js',
  './js/sefaz.js',
  './js/brasilapi.js',
  './js/ocr.js',
  './js/scanner.js',
  './js/foto-branca.js',
  './js/recorte.js',
  './js/editor-foto.js',
  './js/lote-notas.js',
  './js/excel.js',
  './js/gestor.js',
  './js/custo-folha.js',
  './js/notas-extras.js',
  './js/fat-ajuste.js',
  './js/frota.js',
  './js/frota-painel.js',
  './js/frota-planilha.js',
  './js/ponto.js',
  './js/campo.js',
  './js/rastreio.js',
  './js/repasses-equipe.js',
  './js/fechamento.js',
  './js/revisao.js',
  './js/dominio.js',
  './js/busca.js',
  './topo.png?v=188',
  './fundo.jpg?v=1',
  './js/gdrive.js',
  './js/svelte-ajuda.js',
  './js/svelte-historico.js',
  './js/svelte-arquivos.js',
  './js/svelte-documentos.js',
  './js/svelte-perfil.js',
  './js/instalar.js',
  './js/vendor/jsQR-1.4.0.js', // 27/11/2026: antes vinha da CDN
];

const RUNTIME_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './logo.jpg?v=159',
  './icon-192.png?v=160',
  './icon-512.png?v=160',
];
const LOCAL_ASSET_PATHS = RUNTIME_CACHE.map((path) => path.replace('./', '/'));

/* ── Envio em segundo plano (Background Sync, fase 2, 12/10/2026) ──────────
   O service worker carrega o MESMO api.js e db.js da página: a fila é enviada pela mesma lógica (pushPending), com o
   mesmo cliente da API. O ?v= acompanha o build (scripts/bump-build.js) — sem ele o navegador poderia reusar um
   db.js velho do cache HTTP ao atualizar o worker. Se o carregamento falhar, o resto do worker (push, cache) segue
   normal e só o envio em segundo plano fica de fora. */
let _importErro = null;
try {
  importScripts('./js/api.js?v=686', './js/db.js?v=686');
} catch (err) {
  _importErro = err; /* sem envio em segundo plano */
}

const CDN = ['https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'];

// ── Install: pré-cache do shell (resiliente: ignora arquivo que faltar) ──
self.addEventListener('install', (e) => {
  /* Falha de REDE ao baixar api.js/db.js na instalação (comum em campo): o worker ficaria instalado SEM o envio e,
     depois de instalado, o navegador não aceita importar scripts novos — ficaria assim até o próximo build. Então a
     instalação falha e o navegador tenta de novo na próxima abertura (o worker antigo segue valendo). Qualquer outro
     erro (bug no db.js, por exemplo) NÃO bloqueia: o resto do worker (push, cache) continua como antes. */
  if (_importErro && _importErro.name === 'NetworkError') {
    e.waitUntil(Promise.reject(_importErro));
    return;
  }
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

// ── Activate: limpa caches antigos ─────────────────────────
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ── Notificação vinda do servidor (Web Push, 24/09/2026) ──────
/* É isto que faz o número aparecer no ícone do app: o Android conta as
   notificações não lidas e desenha o contador sozinho. A carga vem do
   PushService como JSON { titulo, corpo, url, tag }. */
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch (_) {
    d = { corpo: e.data ? e.data.text() : '' };
  }

  const titulo = d.titulo || 'Petermann – Despesas';
  const opcoes = {
    body: d.corpo || '',
    icon: './icon-192.png?v=160',
    badge: './icon-192.png?v=160',
    lang: 'pt-BR',
    data: { url: d.url || './' },
    /* mesma tag = o aviso novo substitui o antigo, em vez de empilhar dois
       sobre o mesmo assunto (ex.: o mesmo cartão avisado de novo) */
    tag: d.tag || undefined,
    renotify: !!d.tag,
    /* 07/11/2026: toca e vibra (o som é o padrão de notificação do celular; no modo silencioso só vibra) */
    silent: false,
    vibrate: [200, 100, 200],
  };
  /* 24/11/2026: o aviso acordou o app fechado e há rede — aproveita para mandar o registro de campo que ficou guardado */
  e.waitUntil(
    self.registration
      .showNotification(titulo, opcoes)
      .then(() => campoEmFundo())
      .catch(() => {})
  );
});

/* Registro de campo guardado sem sinal (24/11/2026): sobe com o app fechado e conta à pessoa o que aconteceu. A tag é a do
   lembrete "você está em campo": a saída enviada troca o lembrete no celular. Com o app na tela, quem avisa é a página. */
async function campoEmFundo() {
  if (typeof DB === 'undefined' || !DB.enviarCampoEmFundo) return null;
  const r = await DB.enviarCampoEmFundo();
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (r.ok) for (const j of janelas) j.postMessage({ tipo: 'campo-enviado' });
  if (janelas.some((j) => j.visibilityState === 'visible')) return r;
  const base = {
    icon: './icon-192.png?v=160',
    badge: './icon-192.png?v=160',
    lang: 'pt-BR',
    data: { url: './?abrir=campo' },
  };
  const hora = (h) => {
    try {
      return new Date(h).toLocaleTimeString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (_) {
      return '';
    }
  };
  for (const it of r.enviados) {
    const fim = it.tipo === 'finalizar';
    await self.registration.showNotification(fim ? '✅ Saída de campo enviada' : '✅ Entrada em campo enviada', {
      ...base,
      body: `${it.rotulo ? it.rotulo + ' · ' : ''}registrada às ${hora(it.dados && it.dados.hora)}.`,
      tag: 'campo-eu-' + (it.id || (it.dados && it.dados.id)),
    });
  }
  for (const it of r.recusados) {
    await self.registration.showNotification('⚠️ Registro de campo não foi aceito', {
      ...base,
      body: `${it.erro} Abra o app ou fale com o gestor.`,
      tag: 'campo-eu-' + (it.id || (it.dados && it.dados.id)),
    });
  }
  return r;
}

/* Tocar no aviso: traz a janela que já existe para a frente; se não houver
   nenhuma, abre o app. */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = new URL((e.notification.data && e.notification.data.url) || './', self.location.href).href;
  e.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const j of janelas) {
        if (j.url.indexOf(self.registration.scope) === 0) {
          await j.focus();
          /* 08/11/2026: com o app já aberto o link era ignorado — o app recebe e abre o que o aviso aponta (?abrir=...) */
          j.postMessage({ tipo: 'notif-abrir', url: destino });
          return;
        }
      }
      await self.clients.openWindow(destino);
    })()
  );
});

// ── Envio em segundo plano ───────────────────────────────────
/* O navegador dispara "sync" quando há rede, MESMO com o app fechado (Chrome/Edge no Android; iPhone e Firefox não têm).
   A página pede com registration.sync.register('petermann-envio') — ao entrar item na fila, ao sair do app com coisa
   pendente. Rejeitar o evento faz o navegador tentar de novo mais tarde (poucas vezes); por isso só rejeita quando
   sobrou algo que vale tentar de novo, e nunca na última chance. */
async function envioEmFundo(ultimaChance) {
  if (typeof DB === 'undefined' || !DB.enviarEmFundo) return null; // db.js não carregou: nada a fazer
  const c = await campoEmFundo().catch(() => null); // campo primeiro: antes das notas e das fotos
  const r = await DB.enviarEmFundo();
  if (r.ok || r.fotosOk) {
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const j of janelas)
      j.postMessage({
        tipo: 'envio-fundo',
        ok: r.ok,
        fail: r.fail,
        fotosOk: r.fotosOk,
        fotosFail: r.fotosFail,
        restam: r.restam,
      });
  }
  if ((r.repetir || (c && (c.restam > 0 || c.ocupado))) && !ultimaChance)
    throw new Error('envio em segundo plano: sobrou fila, tentar de novo');
  return r;
}

self.addEventListener('sync', (e) => {
  if (e.tag === 'petermann-envio') e.waitUntil(envioEmFundo(e.lastChance));
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  /* a página saiu da conta (logout, troca, 401): se há envio em andamento, ele para antes do próximo item */
  if (d.tipo === 'sessao-encerrada') {
    if (typeof DB !== 'undefined') DB.encerrarSessaoFundo?.();
    return;
  }
  /* diagnóstico (Perfil > Diagnóstico): o worker conseguiu carregar o api.js e o db.js? */
  if (d.tipo === 'envio-fundo-status') {
    e.source &&
      e.source.postMessage({
        tipo: 'envio-fundo-status',
        db: typeof DB !== 'undefined' && !!DB.enviarEmFundo,
        api: typeof API !== 'undefined',
      });
    return;
  }
  /* roda o mesmo envio sem esperar o navegador disparar o evento (diagnóstico/teste) e devolve o resultado */
  if (d.tipo === 'envio-fundo-agora') {
    e.waitUntil(
      envioEmFundo(true).then(
        (r) => e.source && e.source.postMessage({ tipo: 'envio-fundo-resultado', r }),
        (err) =>
          e.source && e.source.postMessage({ tipo: 'envio-fundo-resultado', erro: String((err && err.message) || err) })
      )
    );
  }
});

// ── Fetch ────────────────────────────────────────────────────
self.addEventListener('fetch', (e) => {
  const url = e.request.url;

  // CDN → stale-while-revalidate
  if (CDN.some((u) => url.startsWith(u.split('?')[0]))) {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const cached = await c.match(e.request);
        /* 10/11/2026 (auditoria, item 12): um 503 da CDN não vai para o cache. A resposta opaca (status 0, script sem
           crossorigin) continua sendo guardada: é o caso normal da CDN e não dá para ler o status dela. */
        const fresh = fetch(e.request)
          .then((r) => {
            if (r.ok || r.type === 'opaque') c.put(e.request, r.clone());
            return r;
          })
          .catch(() => null);
        return cached || fresh;
      })
    );
    return;
  }

  // Petermann API e qualquer outra origem → sempre rede. Sem isto, a API
  // fora do ar devolveria o index.html do cache no lugar do JSON.
  const requestUrl = new URL(e.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  // Shell + assets estáticos locais → network first, com fallback para cache.
  const scopePrefix = (self.registration.scope || self.location.origin)
    .replace(self.location.origin, '')
    .replace(/\/$/, '');
  const pathWithoutScope = requestUrl.pathname.startsWith(scopePrefix + '/')
    ? requestUrl.pathname.slice(scopePrefix.length)
    : requestUrl.pathname;
  const isLocalAsset = LOCAL_ASSET_PATHS.includes(pathWithoutScope) || pathWithoutScope.startsWith('/js/');

  if (isLocalAsset) {
    /* 27/11/2026 (verificação de 26/11, fase 2 item 2): com sinal fraco o fetch não falha, só demora — e o app ficava
       em branco esperando. Agora: rede primeiro, mas se ela não responder em 3 s usa a cópia guardada (a rede segue e
       atualiza o cache para a próxima vez). Sem cópia guardada, espera a rede como antes. */
    const rede = fetch(e.request).then((r) => {
      if (r.ok) {
        const copy = r.clone();
        caches
          .open(CACHE)
          .then((c) => c.put(e.request, copy))
          .catch(() => {});
      }
      return r;
    });
    e.waitUntil(
      rede.then(
        () => {},
        () => {}
      )
    );
    e.respondWith(
      (async () => {
        const guardado = () => caches.match(e.request, { ignoreSearch: true });
        try {
          const r = await Promise.race([rede, new Promise((ok) => setTimeout(() => ok(null), 3000))]);
          if (r) return r;
          return (await guardado()) || (await rede);
        } catch (_) {
          return (await guardado()) || caches.match('./index.html');
        }
      })()
    );
    return;
  }

  // Fallback padrão: tente rede e, se falhar, devolva o shell.
  e.respondWith(fetch(e.request).catch(() => caches.match('./index.html')));
});
