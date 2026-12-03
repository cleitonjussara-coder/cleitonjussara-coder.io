# Nota extra + folha por linhas + soma total — Plano (build 687)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** (1) a nota normal ganha a marca "extra" (só gestor/admin marcam ao lançar); as extras ficam numa subdivisão "Notas extras" da pasta Faturamento e só somam quando a chave "incluir notas extras" está ligada; (2) a folha vira uma lista de linhas por mês (valor, data de pagamento, descrição; várias por mês, editáveis) dentro da pasta Faturamento; (3) "Soma total" = faturamento + notas extras + folha + equipe, por mês, trimestre e acumulado do ano.

**Architecture:** coluna booleana `nota_extra` em `notas` (viaja pela fila/sincronização existente); tabela nova `folha_lancamentos` (substitui `folha_totais` no uso; a tabela antiga fica intacta); a tela e a API de "Notas extras" digitadas (build 686) saem de uso (tabela `notas_extras` fica, está vazia em produção); as marcas "fora do faturamento" existentes servem para selecionar todas ou parte das extras.

**Tech Stack:** Laravel (api/, SQLite, PHPUnit), PWA em JS puro (rda-rdm-app/), Svelte compilado (svelte-arquivos → rda-rdm-app/js/svelte-arquivos.js), testes node com jsdom (scripts/testar-*.js).

**Spec:** conversa com o Cleiton em 03/12/2026 (pedido do Paulo) + levantamento do código (este plano).

## Global Constraints

- Build **687**: `node scripts/bump-build.js` sobe os 3 marcadores (APP_BUILD, sw.js CACHE, `?v=` do index.html). Nada de publicar, enviar ao GitHub ou migrar servidor: só código e testes locais.
- Nunca arredondar valores (no máximo 2 casas; mais que isso é recusado, não arredondado). Fuso de Brasília (`America/Sao_Paulo`).
- Só administrador, gestor e contador veem a folha e as notas extras; só gestor/admin MARCAM nota como extra e editam a folha; contador só lê (middleware `SomenteLeitura`, lista `ESCRITA_LIVRE` só com entradas exatas "METHOD route-uri" quando o contador puder escrever; hoje o contador pode escrever folha? NÃO: manter como está no build 686 para a folha; consulte `ContadorSoLeituraTest`).
- Prettier e ESLint do repositório valem: `npx prettier --write` nos arquivos JS/Svelte/CSS alterados (aspas simples, 120 colunas); `rda-rdm-app` ESLint sem erros (`npm run lint` em rda-rdm-app; a pasta da worktree não tem node_modules: use junção temporária para `C:/Users/user/OneDrive/Área de Trabalho/NOTAS PM/rda-rdm-app/node_modules` e remova a junção no fim).
- PHPUnit na worktree: `bash C:/Users/user/AppData/Local/Temp/claude/f4e346c4ce5f7189/56804909-a550-4066-91a3-4d48573e120e/scratchpad/rodar.sh --filter <Classe>` (nunca `--no-configuration`). Testes node: `JSDOM_DIR="C:/Users/user/OneDrive/Área de Trabalho/NOTAS PM/rda-rdm-app/node_modules/jsdom" node scripts/testar-X.js`. Falhas conhecidas sem relação: `VerificadorGovbrTest::test_ca_do_sistema_nao_vale` (falta vendor aqui), `testar-fechamento-form.js` (módulo ausente).
- Português do Brasil em textos, comentários e commits (`feat|fix(escopo): ... (build 687)`, com a linha `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`).
- Texto do "Como usar" (3 cópias: `svelte-ajuda/src/ajuda-conteudo.html`, `api/resources/ajuda/ajuda-conteudo.html`, `rda-rdm-app/js/svelte-ajuda.js`) atualizado no mesmo build (Task 7).
- Nada apaga lançamento sozinho; dados existentes (as 2 linhas de `folha_totais` em produção) viram linhas novas, e as tabelas antigas não são apagadas.

## Decisões (rulings)

- A marca extra só existe em nota de Faturamento (`pagamento='empresa'`). Coluna `notas.nota_extra` boolean default false. Servidor: se quem grava não é `gerencia()` (gestor/admin), o campo é ignorado (nunca 403) e, em edição, o valor atual é preservado.
- A folha vale no **mês escolhido** na linha, não no mês da data de pagamento. Linha: `ano, mes, descricao (≤60, opcional; ex. "1ª parcela do 13º"), valor (>0), data_pagamento (date, opcional)`.
- "Incluir notas extras": chave com estado guardado no aparelho (`localStorage` `fatIncluiExtras`, padrão **desligada**). Planilha, PDF, pasta e Soma total recebem o parâmetro `extras=1` ou `0`. Nota extra marcada "fora" nunca soma (a seleção de todas ou parte usa as marcas "fora" que já existem).
- Sem a chave ligada, as extras ficam fora de TODO total do faturamento (Resumo, planilha, PDF, pasta) mas continuam listadas na subdivisão "Notas extras" da pasta Faturamento, com arquivos baixáveis.
- Soma total = notas de empresa não extras (faturamento) + notas extras (se a chave ligada) + folha + notas de colaboradores (equipe: `pagamento != 'empresa'`); mês, trimestre (T1..T4) e acumulado do ano.
- As telas e rotas antigas de "Notas extras" digitadas (build 686) saem de uso (menu, tela `notas-extras.js`, controller, api.js); a tabela `notas_extras` e os dados ficam.

## Review Focus

- Nota extra ligada vira nota sem a marca depois de editada por quem não é gestor/admin (a marca não pode se perder nem ser forjada).
- Mesma nota contada duas vezes (nota extra + marca "fora"; folha em dois lugares).
- Aparelho com app antigo mandando nota sem `nota_extra` (deve continuar funcionando).
- Mês só com folha, ou só com notas extras, abre e soma na pasta/planilha.
- Trimestre/ano que cruzam meses sem lançamento.

---

### Task 1: Marca `nota_extra` no servidor

**Files:**
- Create: `api/database/migrations/2026_12_03_000001_add_nota_extra_to_notas.php`, `api/tests/Feature/NotaExtraMarcaTest.php`
- Modify: `api/app/Models/Nota.php` (fillable, cast boolean), `api/app/Http/Controllers/NotaController.php` (validação, regras de papel), `api/app/Services/HistoricoNota.php` (CAMPOS, ROTULO_CAMPO "Nota extra", retrato)

**Interfaces:**
- Produces: coluna `notas.nota_extra` (bool, default false); `PUT /notas/{id}` aceita `nota_extra` (nullable boolean); a listagem `GET /notas` e o `fresh()` já devolvem a coluna.

- [ ] **Step 1:** Teste `NotaExtraMarcaTest`: gestor cria nota com `nota_extra=true` → gravada e devolvida; colaborador envia `nota_extra=true` → ignorado (nota nasce false, resposta 200); colaborador edita nota extra do gestor → continua true; contador não altera; gestor edita e desliga → false; reenvio sem o campo (app antigo) não zera a marca; histórico registra "Nota extra".
- [ ] **Step 2:** Rodar e ver falhar.
- [ ] **Step 3:** Migração aditiva (padrão de `2026_11_09_000001_add_hora_to_notas.php`), model, validação (`'nota_extra' => ['nullable','boolean']`), regra: `if (! $u->gerencia()) unset($d['nota_extra'])`; só aplica `nota_extra` quando a nota é `pagamento='empresa'` (senão grava false); padrão `temX()` se a coluna não existir (período entre publicar a API e migrar: `unset`).
- [ ] **Step 4:** Rodar `NotaExtraMarcaTest` e os testes de Nota existentes (`--filter Nota`) — passam.
- [ ] **Step 5:** Commit `feat(notas): marca nota_extra no servidor (build 687)`.

### Task 2: Folha por linhas no servidor

**Files:**
- Create: `api/database/migrations/2026_12_03_000002_create_folha_lancamentos.php`, `api/app/Http/Controllers/FolhaLancamentosController.php`, `api/tests/Feature/FolhaLancamentosTest.php`
- Modify: `api/routes/api.php`, `api/app/Http/Middleware/SomenteLeitura.php` (só se o 686 liberava o contador a escrever folha; manter igual), `api/app/Http/Controllers/CustoFolhaController.php` (removido: rotas antigas `/custo-folha*` saem, a migração copia os dados), `api/tests/Feature/CustoFolhaTest.php` e `ContadorSoLeituraTest.php` (ajustados)

**Interfaces:**
- Produces: tabela `folha_lancamentos(id uuid pk, ano int, mes int, descricao nullable varchar 60, valor decimal, data_pagamento nullable date, created_by, timestamps)`; a migração copia cada linha de `folha_totais` (descricao "Folha", data_pagamento null).
- Produces: `GET /folha?ano=` → `{lancamentos:[{id,ano,mes,descricao,valor,data_pagamento}]}`; `POST /folha` (ano, mes, descricao?, valor, data_pagamento?); `PUT /folha/{id}`; `DELETE /folha/{id}`. Gestor/admin/contador leem; só gestor/admin gravam; valor > 0 com no máximo 2 casas (mais → 422), mês 1..12, ano default `now('America/Sao_Paulo')->year`.
- Produces (helper usado pela Task 3): `FaturamentoAjustes::folha($ano)` passa a somar `folha_lancamentos` por mês (assinatura e retorno `[mes => total]` iguais aos de hoje; confira o arquivo).

- [ ] **Step 1:** Testes `FolhaLancamentosTest`: CRUD com duas linhas no mesmo mês (nov e "1ª parcela do 13º"), permissões (colaborador 403; contador lê e não grava), validação (valor 0, 3 casas, mês 13), migração copia `folha_totais`, `FaturamentoAjustes::folha` soma as linhas do mês.
- [ ] **Step 2:** Falham.
- [ ] **Step 3:** Migração, controller, rotas, atualizar `FaturamentoAjustes::folha`/`linhasDoMes`, remover o controller/rotas/testes do total único.
- [ ] **Step 4:** Rodar `FolhaLancamentosTest`, `ContadorSoLeituraTest`, `PlanilhaFaturamentoFolhaExtrasTest`, `ArquivosFaturamentoTest` (os dois últimos podem precisar de ajuste mínimo por causa da folha; extras ficam para a Task 3).
- [ ] **Step 5:** Commit `feat(folha): folha por linhas no servidor (build 687)`.

### Task 3: Extras como notas nos relatórios e na pasta (servidor)

**Files:**
- Modify: `api/app/Services/FaturamentoAjustes.php` (extras = notas com `nota_extra`; sai a leitura de `notas_extras`), `api/app/Services/RelatorioFaturamentoXlsx.php`, `RelatorioFaturamentoPdf.php`, `api/app/Http/Controllers/ArquivosController.php` (resumo, notas, zip, planilha/PDF), `api/app/Http/Controllers/ArquivosRelatorioController` ou equivalente que baixa planilha/PDF (descobrir), remover `NotasExtrasController.php` e suas rotas/whitelist/testes (`NotasExtrasTest`), `api/tests/Feature/PlanilhaFaturamentoFolhaExtrasTest.php`, `ArquivosFaturamentoTest.php`
- Create: testes novos no mesmo estilo (`api/tests/Feature/NotasExtraFaturamentoTest.php`)

**Interfaces:**
- Consumes: Task 1 (`nota_extra`) e Task 2 (`FaturamentoAjustes::folha`).
- Produces: parâmetro `extras` (0|1, padrão 0) em: `GET /arquivos/resumo`, `GET /arquivos/notas?faturamento=1`, zip/planilha/PDF do Faturamento. Com `extras=0`: notas extras fora de todo total, planilha, PDF e zip normais. Com `extras=1`: entram (menos as marcadas "fora").
- Produces: `GET /arquivos/notas?faturamento=1` devolve, por item, `extra: bool` (e `pasta`: notas extras ficam sob "Faturamento/Notas extras/<categoria>" no zip); `resumo.faturamento.meses[]` ganha `extras: {qtd, total}` (total das extras do mês, sempre calculado) e o total do mês respeita o parâmetro.
- Produces: `GET /arquivos/soma-total?ano=&extras=` → `{meses:[{mes, faturamento, extras, folha, equipe, total}], trimestres:[{t, faturamento, extras, folha, equipe, total}], ano:{...}}` (extras entra no `total` só com `extras=1`; `faturamento` exclui as extras; `equipe` = notas `pagamento != 'empresa'` não apagadas; marcas "fora" excluem a nota do total; notas aguardando conferência seguem a regra do relatório).

- [ ] **Step 1:** Testes (planilha com folha em duas linhas e uma nota extra, com extras=0 e extras=1; zip tem a pasta "Notas extras"; `soma-total` mês/trimestre/ano; nota extra "fora" nunca soma; mês só com extras).
- [ ] **Step 2:** Falham.
- [ ] **Step 3:** Implementar; o RESUMO da planilha mantém as colunas do build 686 e ganha o bloco trimestral T1..T4 com a coluna Total; abas de mês marcam as notas extras com Tipo "Extra" quando entram.
- [ ] **Step 4:** Rodar os testes de Arquivos/Planilha/PDF/Notas/FaturamentoFora e a suíte `--filter "Arquivos|Planilha|Faturamento|Nota"`.
- [ ] **Step 5:** Commit `feat(faturamento): notas extras marcadas somam por chave nos relatórios e na pasta (build 687)`.

### Task 4: Lançamento — chave "Nota extra" no app

**Files:**
- Modify: `rda-rdm-app/index.html` (checkbox perto de `nf-obs`, escondido por padrão), `rda-rdm-app/js/app.js` (`abrirFormNota` ~13535-13710, `_salvarNotaInterno` payload ~15583-15629 e preservação ~15636, `_ehGestorOuAdmin()` 2339, limpeza ao fechar ~13959), `rda-rdm-app/js/db.js` (se preciso), listas `fields:` que alimentam a lista de notas e o Resumo (gestor.js 2101 etc.), `rda-rdm-app/js/lote-notas.js` (usa o mesmo formulário)
- Test: `scripts/testar-nota-extra-form.js`

**Interfaces:**
- Consumes: Task 1.
- Produces: objeto da nota com `nota_extra: boolean` (false por padrão); checkbox `nf-nota-extra` visível só para gestor/admin e só quando o pagamento da nota é "empresa"; quem não é gestor/admin ao editar mantém o valor de `_notaAtual.nota_extra`.

- [ ] **Step 1:** Teste node jsdom: checkbox aparece para gestor e some para colaborador e para contador; some quando pagamento ≠ empresa e a marca é zerada; payload leva `nota_extra`; edição por colaborador preserva; lote de notas leva a marca.
- [ ] **Step 2:** Falha.
- [ ] **Step 3:** Implementar (rótulo "⭐ Nota extra — só gestor/admin; fica numa pasta separada e só soma quando você ligar 'incluir notas extras'").
- [ ] **Step 4:** Teste passa; `node --check`; prettier; eslint.
- [ ] **Step 5:** Commit `feat(lancamento): chave nota extra no formulário (build 687)`.

### Task 5: Folha por linhas no app

**Files:**
- Modify: `rda-rdm-app/js/api.js` (`folha {ano, criar, editar, apagar}` no lugar de `custoFolha`), `rda-rdm-app/js/custo-folha.js` (reescrita: lista de linhas por mês com botão "Inserir folha", editar, apagar; formulário com mês, descrição, valor, data de pagamento), `rda-rdm-app/js/gestor.js` (abrir/fechar a tela, carga das linhas no lugar do total único, `_eqCalculos` soma as linhas do mês), `rda-rdm-app/js/app.js` (menu), scripts de teste `scripts/testar-custo-folha.js`, `testar-api-folha-extras.js` (ajustar)
- Test: ajustar `scripts/testar-custo-folha.js`

**Interfaces:**
- Consumes: Task 2 (`/folha`).
- Produces: `window.CustoFolha.desenhar(ctx)` com a lista; a tela abre pelo menu da Equipe (como hoje) E por um cartão "Folha de pagamento" dentro da pasta Faturamento (Task 6 liga o cartão chamando `Gestor.abrirCustoFolha()`).
- Padrão: valor lido por `CustoFolha.ler` (mantém: máx. 2 casas, nunca arredonda).

- [ ] **Step 1:** Testes jsdom: lista por mês com duas linhas em novembro; inserir, editar e apagar chamam a API certa; valor inválido não envia; rascunho preservado ao erro de rede; descrição livre ("1ª parcela do 13º").
- [ ] **Step 2:** Falham.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Testes passam, lint, prettier.
- [ ] **Step 5:** Commit `feat(folha): folha por linhas (inserir, editar, apagar) no app (build 687)`.

### Task 6: Resumo (chave + Soma total), pasta Faturamento e saída das notas digitadas

**Files:**
- Modify: `rda-rdm-app/js/gestor.js` (chave "incluir notas extras" persistida em `localStorage fatIncluiExtras`; `_eqCalculos`/`_eqPassaFat`: nota extra só entra com a chave; cartão "Notas do faturamento"; cartão **Soma total** com abas Mês/Trimestre/Ano lendo `GET /arquivos/soma-total`), `rda-rdm-app/js/fat-ajuste.js` (listar as extras com selo ⭐ e deixá-las selecionáveis), `rda-rdm-app/js/api.js` (`arquivos.somaTotal`, parâmetro `extras` nas chamadas de planilha/PDF/zip/resumo/notas), `svelte-arquivos/src/main.js` + `App.svelte` (cartões "Folha de pagamento" e "Notas extras" dentro da pasta Faturamento; a lista normal não mostra extras; o cartão Notas extras lista por categoria; chave "incluir notas extras" visível), recompilar o bundle (`vite build` em svelte-arquivos → `rda-rdm-app/js/svelte-arquivos.js`); remover `rda-rdm-app/js/notas-extras.js`, as entradas em `index.html`/`sw.js`/`app.js` (menu), `api.js notasExtras` e o código de extras digitadas em gestor.js
- Test: `scripts/testar-notas-extras.js` (reescrever para o novo desenho), `testar-fat-ajuste.js`, `testar-arquivos-faturamento.js`, `testar-fat-fora-ficha.js`

**Interfaces:**
- Consumes: Tasks 3, 4 e 5 (`extras`, `/arquivos/soma-total`, `Gestor.abrirCustoFolha`).
- Produces: `window.FatExtras = { ligado(), ligar(b) }` (leitura/gravação da chave no aparelho) usada pelo Resumo e pelo svelte-arquivos.

- [ ] **Step 1:** Testes jsdom: com a chave desligada o total do Resumo exclui as extras e com ela ligada inclui; cartão Soma total mostra mês/trimestre/ano com os quatro componentes; pasta Faturamento mostra os cartões "Folha de pagamento" e "Notas extras"; nota extra marcada "fora" não soma; a chave persiste.
- [ ] **Step 2:** Falham.
- [ ] **Step 3:** Implementar (telas legíveis a 320/360 px; sem `grid 1fr + nowrap`).
- [ ] **Step 4:** Testes passam, lint, prettier, bundle recompilado e `node --check`.
- [ ] **Step 5:** Commit `feat(faturamento): chave de notas extras, soma total e subpastas da pasta Faturamento (build 687)`.

### Task 7: Ajuda, build 687 e fechamento

**Files:**
- Modify: as 3 cópias do "Como usar" (nota extra no lançamento, folha por linhas, chave de notas extras, soma total), marcadores de build via `node scripts/bump-build.js` (686 → 687), `docs/` se for o caso
- Test: suíte completa

- [ ] **Step 1:** Atualizar a ajuda: o texto de 686 sobre "Notas extras digitadas" e "Total da folha" fica errado e deve ser reescrito.
- [ ] **Step 2:** `node scripts/bump-build.js`; `node scripts/bump-build.js --ver` confere 687 nos 3 marcadores.
- [ ] **Step 3:** Rodar: PHPUnit completo (`rodar.sh`), `node scripts/rodar-testes.js` (com a junção do node_modules), `npx prettier --check .`, eslint; tudo verde (exceto as falhas conhecidas).
- [ ] **Step 4:** Commit `docs(ajuda): nota extra, folha por linhas e soma total (build 687)`.
