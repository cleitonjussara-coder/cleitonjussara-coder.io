# Documentos no app (piloto da gestão) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pôr o módulo Petermann Documentos dentro do app, visível e utilizável só por gestor/admin enquanto `DOCUMENTOS_LIBERADO_PARA=gestao`.

**Architecture:** Uma chave nova no servidor restringe rotas e destinatários a gestor/admin; o `/me` conta ao app se o módulo está ligado e para quem; o app ganha o item de menu e a view `documentos`, que monta o bundle Svelte já existente. E-mails do módulo saem depois da resposta (`defer`).

**Tech Stack:** Laravel 13 / PHP 8.3 (api/), PHPUnit; Svelte 5 + Vite (svelte-documentos/); app em JS puro (rda-rdm-app/).

**Spec:** `docs/superpowers/specs/2026-11-13-documentos-piloto-gestao-design.md`

## Global Constraints

- Chave: `DOCUMENTOS_LIBERADO_PARA`, valores `gestao` (padrão) | `todos`, lida em `config('documentos.liberado_para')`. Qualquer outro valor conta como `gestao`.
- `DOCUMENTOS_ATIVO=false` continua desligando tudo (rotas 404, menu some).
- Papéis do piloto: `gestor` e `admin`. Contabilidade e colaborador NÃO veem nem recebem no piloto.
- Textos da interface em português do Brasil; nada de mensagem em inglês.
- Testes: sempre `php artisan test` (com `phpunit.xml`); NUNCA `--no-configuration` (zera o banco local). PHP fica fora do PATH do bash (ver memória `php-local-winget`).
- Nenhum teste pode mandar e-mail de verdade.
- "Como usar" (svelte-ajuda) não muda neste plano.
- Nada de push, merge na main ou publicação em produção sem pedido do Cleiton.

## Review Focus

1. Colaborador com o link do e-mail antigo (ou URL direta) chama `/api/documentos` no piloto → 404, sem vazar se o documento existe.
2. Gestor marca "Todos" no piloto → só gestor/admin ativos e confirmados recebem; contabilidade e colaboradores não.
3. Download por link assinado (`/arquivo/{path}`) continua funcionando no piloto (está fora do login).
4. App aberto com `/me` antigo em cache (sem a chave `documentos`) → menu não mostra o item e nada quebra.
5. Resend fora do ar durante um envio → o documento é criado e a resposta 201 volta mesmo assim.

---

### Task 1: Chave do piloto no servidor

**Files:**
- Modify: `api/config/documentos.php` (nova chave `liberado_para`)
- Modify: `api/app/Documentos/Permissoes.php`
- Create: `api/app/Documentos/Http/LiberadoParaGestao.php` (middleware)
- Modify: `api/app/Providers/AppServiceProvider.php:42-46` (pôr o middleware no grupo)
- Modify: `api/app/Documentos/Http/DocumentoController.php:65-67` e `AvisoGeralController.php:63-65` (`todos`)
- Modify: `api/app/Http/Controllers/AuthController.php:100-109` (`me`)
- Test: `api/tests/Feature/Documentos/PilotoGestaoTest.php`

**Interfaces:**
- Produces: `Permissoes::liberadoParaTodos(): bool`; `Permissoes::podeVerModulo(Colaborador $u): bool`; `GET /api/me` passa a ter `documentos: {ativo: bool, liberado_para: 'gestao'|'todos'}`.

- [ ] **Step 1: Escrever os testes** em `PilotoGestaoTest` (usa o trait `LigaModulo`; liga com `ligarModulo()`, e para `todos` faz `config(['documentos.liberado_para' => 'todos'])` depois de ligar):
  - `test_piloto_colaborador_recebe_404_em_todas_as_rotas`: colaborador e contabilidade → `GET /api/documentos` = 404 e `GET /api/documentos/avisos` = 404.
  - `test_piloto_gestor_e_admin_usam_o_modulo`: gestor → `GET /api/documentos` = 200.
  - `test_piloto_recusa_destinatario_colaborador`: gestor envia documento para um colaborador → 422 com erro em `destinatarios`.
  - `test_piloto_todos_vai_so_para_a_gestao`: gestor, admin, colaborador e contabilidade ativos; envio com `todos=1` → `documento_destinatarios` só tem gestor e admin. O mesmo para aviso geral.
  - `test_piloto_link_assinado_continua_baixando`: arquivo baixado pela rota `documentos.arquivo.baixar` com URL assinada → 200 mesmo sem login.
  - `test_liberado_para_todos_volta_ao_normal`: com `todos`, colaborador → `GET /api/documentos` = 200 e recebe documento.
  - `test_me_informa_o_modulo`: `GET /api/me` → `documentos.ativo` true e `documentos.liberado_para` `'gestao'`; com o módulo desligado → `documentos.ativo` false.
- [ ] **Step 2: Rodar e ver falhar** — `php artisan test --filter=PilotoGestaoTest` → FAIL.
- [ ] **Step 3: Implementar.**
  - `config/documentos.php`: `'liberado_para' => env('DOCUMENTOS_LIBERADO_PARA', 'gestao') === 'todos' ? 'todos' : 'gestao'`.
  - `Permissoes::podeVerModulo`: `todos` → true; `gestao` → role em `['gestor','admin']`.
  - `Permissoes::podeReceber`: acrescenta "no piloto, só gestor/admin".
  - `Permissoes::podeEnviar`: no piloto, contabilidade fica de fora.
  - Middleware: `abort(404)` quando `! podeVerModulo($user)`. Entra no grupo do `AppServiceProvider` depois de `auth:sanctum`, e a rota assinada `/arquivo/{path}` o exclui no `withoutMiddleware`.
  - Nos dois controllers, `todos` usa `podeReceber` como filtro (a consulta base já filtra ativo).
  - `me()`: devolve `array_merge($user->toArray(), ['documentos' => ['ativo' => (bool) config('documentos.ativo'), 'liberado_para' => config('documentos.liberado_para')]])`.
- [ ] **Step 4: Rodar** — `php artisan test --filter=PilotoGestaoTest` → PASS. Depois a suíte do módulo: `php artisan test tests/Feature/Documentos`. Os testes antigos que enviam para colaborador ou contabilidade precisam de `config(['documentos.liberado_para' => 'todos'])` no setUp (via `ligarModulo()` aceitar `string $liberadoPara = 'todos'`). Os novos testes de piloto chamam `ligarModulo('gestao')`.
- [ ] **Step 5: Commit** — `feat(documentos): piloto só da gestão (DOCUMENTOS_LIBERADO_PARA)`.

### Task 2: E-mails depois da resposta

**Files:**
- Modify: `api/app/Documentos/Http/DocumentoController.php` (store ~l.93-96, lembrar ~l.245-247)
- Modify: `api/app/Documentos/Http/AvisoGeralController.php` (store ~l.89-91, lembrar ~l.166-169)
- Modify: `api/phpunit.xml` (`<env name="RESEND_API_KEY" value=""/>`)
- Modify: `docs/documentos/COMO-LIGAR.md` (tirar o item "Corrigir antes de ligar", documentar `DOCUMENTOS_LIBERADO_PARA`)
- Test: `api/tests/Feature/Documentos/EnvioDocumentoTest.php`

**Interfaces:** Consumes: nada novo. Produces: nada novo (as respostas JSON não mudam: `enviados`/`ignorados` contam o que foi agendado).

- [ ] **Step 1: Teste** `test_resposta_volta_antes_dos_emails`: `Http::fake` do Resend com resposta 500. O envio devolve 201 e cria as linhas. Com `$this->withoutDefer()`, os e-mails passam a ser tentados (`Http::assertSentCount(n)`). Os testes antigos de 429 e retentativa passam a chamar `withoutDefer()`.
- [ ] **Step 2: Rodar e ver falhar** — `php artisan test --filter=test_resposta_volta_antes_dos_emails` → FAIL.
- [ ] **Step 3: Implementar.** Cada laço de notificação vira `\Illuminate\Support\defer(fn () => …)` com os mesmos argumentos. Coleções e modelos são capturados por valor e não dependem da requisição.
- [ ] **Step 4: Rodar** `php artisan test tests/Feature/Documentos` → PASS.
- [ ] **Step 5: Commit** — `fix(documentos): e-mails saem depois da resposta`.

### Task 3: Documentos no backup completo

**Files:**
- Modify: `api/app/Services/BackupCompleto.php` (onde as fotos entram no zip, ~l.111)
- Test: o teste já existente de `BackupCompleto` (procurar com `grep -l BackupCompleto tests`) ganha um caso.

- [ ] **Step 1: Teste** `test_backup_completo_leva_documentos`: `Storage::fake('documentos')` com um arquivo `originais/x.pdf`. O zip gerado contém `documentos/originais/x.pdf`. Disco vazio ou inexistente não quebra o backup.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Os arquivos do disco `documentos` entram no zip sob o prefixo `documentos/`, do mesmo jeito que as fotos. O texto de "como restaurar" ganha uma linha: copiar `documentos/` para `storage/app/documentos/`.
- [ ] **Step 4: Rodar** o teste → PASS.
- [ ] **Step 5: Commit** — `feat(backup): disco documentos entra no backup completo`.

### Task 4: Tela Svelte pronta para o app

**Files:**
- Modify: `svelte-documentos/src/api.js` (`configurar` aceita `base`)
- Modify: `svelte-documentos/src/main.js` (`montar(el, { token, papel, base, aoSair })`)
- Modify: `svelte-documentos/src/EnviarDocumento.svelte:24,116` e a tela de novo aviso, se tiver lista própria (elegíveis no piloto)
- Modify: `svelte-documentos/vite.config.js` (`outDir` → `../rda-rdm-app/js`, `emptyOutDir: false`, como o `svelte-arquivos`)

**Interfaces:**
- Consumes: `/me.documentos.liberado_para` (Task 1), lido pelo `eu()` que a tela já chama.
- Produces: `window.SvelteDocumentos.montar(el, { token, papel, base })` e `.desmontar()`; arquivo `rda-rdm-app/js/svelte-documentos.js`.

- [ ] **Step 1: Implementar.**
  - `base` sobrepõe o `BASE` padrão, sem barra no fim.
  - Elegíveis: com `liberado_para === 'gestao'`, só `role` gestor/admin, e o rótulo "Todos" vira "Toda a gestão (N)".
  - Atualizar o comentário do `vite.config.js`.
- [ ] **Step 2: Build** — `npm --prefix svelte-documentos run build`. Esperado: `rda-rdm-app/js/svelte-documentos.js` criado e nenhum outro arquivo de `rda-rdm-app/js` apagado (`git status` só mostra esse arquivo novo ali).
- [ ] **Step 3: Commit** — `feat(documentos): tela pronta para montar dentro do app`.

### Task 5: Menu e view no app

**Files:**
- Modify: `rda-rdm-app/js/app.js`:
  - `_itensMenu` (~l.1170): item `{ g:'equipe', view:'documentos', ico:'📄', lbl:'Documentos', sub:'contratos, holerites e avisos' }`.
  - `switchView` (~l.3665 desmontar e ~l.3699 render).
  - `NOME_VIEW` ganha `documentos: 'Documentos'`.
  - Nova `renderDocumentos()` ao lado de `renderHistorico` (~l.6105).
- Modify: `rda-rdm-app/index.html` (~l.3317-3321: `<script defer src="js/svelte-documentos.js?v=<build>">`)
- Modify: `rda-rdm-app/sw.js` (~l.50: `'./js/svelte-documentos.js'`)

**Interfaces:** Consumes: `user.documentos` do `/me` (Task 1); `SvelteDocumentos.montar` (Task 4); `API.auth.token`, `API.BASE`.

- [ ] **Step 1: Implementar.**
  - Função `_veDocumentos()`: `user?.documentos?.ativo && (user.documentos.liberado_para === 'todos' || _ehGestorOuAdmin())`. Sem a chave, é false.
  - O item do menu só entra com `_veDocumentos()`.
  - `renderDocumentos()`:
    - sem `_veDocumentos()`, vai para `switchView('inicio')` e sai;
    - limpa `#app-content`;
    - chama `SvelteDocumentos.montar(el, { token: API.auth.token, papel: user.role, base: API.BASE })`.
  - Ao sair da view, chama `SvelteDocumentos.desmontar()`.
  - Conferir que o objeto `user` usado pelo menu vem do `/me` também depois do login. Se o login preencher `user` por outro caminho sem `documentos`, buscar `/me` uma vez depois do login.
- [ ] **Step 2: Verificar no navegador.**
  - Preview do app local com a API local, `DOCUMENTOS_ATIVO=true` e `DOCUMENTOS_LIBERADO_PARA=gestao` no `.env` local.
  - Gestor: vê "📄 Documentos" no grupo Gestão da equipe, abre a tela e volta ao Início.
  - Colaborador: não vê o item.
  - Sem erros no console.
  - Tirar um print do menu e um da tela aberta para o Cleiton.
- [ ] **Step 3: Commit** — `feat(app): menu Documentos para gestor e admin (piloto)`.

### Task 6: Prova final e homologação

- [ ] **Step 1:** `php artisan test` inteiro → tudo passa, exceto os 2 pulados já conhecidos (PDF real do gov.br e exif).
- [ ] **Step 2:** Mandar ao Cleiton os prints da Task 5 e esperar o ok.
- [ ] **Step 3:** Com o ok, publicar na homologação pela skill `publicar` (teste):
  - migrações do módulo pela skill `migrar-banco`;
  - `.env` da homologação com `DOCUMENTOS_ATIVO=true`, `DOCUMENTOS_LIBERADO_PARA=gestao`, `APP_LOCALE=pt_BR` e `RESEND_API_KEY` conferida;
  - conferir GD e exif no PHP da Locaweb.
- [ ] **Step 4:** Produção só com novo ok do Cleiton.
