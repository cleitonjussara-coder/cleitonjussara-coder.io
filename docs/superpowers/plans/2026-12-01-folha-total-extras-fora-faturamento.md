# Folha total, extras da folha e notas fora do faturamento — Plano

> **Para quem executar:** use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans, tarefa por tarefa. Passos com `- [ ]`.

**Objetivo:** (1) a folha vira UM valor total por mês, sem divisão por colaborador; (2) pasta "Notas extras da folha" com lançamentos que somam ou não no faturamento; (3) o gestor escolhe, com filtros, quais notas contam ou não no faturamento.

**Arquitetura:** três tabelas aditivas na API Laravel (`folha_totais`, `folha_extras`, `notas_fora_faturamento`) e dois controllers. No app, `custo-folha.js` passa a desenhar um campo único + a lista de extras; um módulo novo `fat-ajuste.js` faz a seleção de notas; `gestor.js` soma tudo no Resumo da Equipe. **Nada muda na tabela `notas` nem na sincronização de notas** (chamada minha: marcar "fora" numa tabela à parte evita mexer nas 3 fontes que sobrescrevem o local).

**Tecnologia:** Laravel + SQLite (api/), PHPUnit, JS puro (rda-rdm-app/), scripts `scripts/testar-*.js`.

**Spec:** design aprovado pelo Cleiton na conversa de 01/12/2026 (resumido abaixo). Pedido original do Paulo.

## Design aprovado (resumo)
- Folha do mês = um valor total (não por pessoa). Entra no faturamento, aparece como linha "💼 Folha de pagamento".
- **Notas extras (CORRIGIDO em 01/12 pelo Cleiton): pasta separada da folha**, para lançar outras notas avulsas. Cada uma: data, descrição, categoria (as de sempre), valor, chave "somar no faturamento" (facultativa, padrão NÃO). Na hora do fechamento do faturamento, um filtro lista as extras e o gestor marca quais entram.
- Faturamento = notas (menos as marcadas "fora") + folha total + notas extras marcadas "somar".
- Notas "fora": continuam existindo e visíveis ao colaborador; só deixam de contar. Total mostra "N notas fora (R$ X)".
- **Notas extras e folha: visíveis e editáveis só por administrador, gestor e contador** (`veTudo()`; confirmado pelo Cleiton em 01/12). Colaborador não vê a pasta, o menu, nem os valores: a API devolve 403 e o app nem desenha o item. Isto vale também para a marca "fora do faturamento".
- Valores por pessoa já salvos em `custos_folha` viram a soma do mês; a tabela antiga fica intacta até ser conferida.
- Fora do v1 (chamada minha): anexo/foto nos extras; folha nas planilhas e PDFs (como no build 677, não entram).

## Restrições globais
- Valores: máx. 2 casas, recusados e nunca arredondados (`decimal:0,2`, limite `9999999.99`), como em `CustoFolhaController`.
- Resposta sempre em português; textos do app em português.
- Fuso de Brasília via `FusoBR`; mês/ano vêm da data, nunca do filtro.
- Migração só aditiva; rodar primeiro na homologação, com backup (skill `migrar-banco`). Publicar só pela skill `publicar`.
- Build novo: **686** nos 3 marcadores de build (685 já existe no teste/produção e não está na main). "Como usar" atualizado (skill/memória `atualizar-como-usar`).
- `sw.js` e `index.html` listam o JS novo; `?v=` do `index.html` sobe junto.
- Testar fora do OneDrive e no celular 320/360 (skill `testar-celular`).

## Review Focus
- Mês sem folha digitada: total mostra 0, sem erro e sem "NaN".
- Nota extra com "somar = não" (o padrão): aparece na pasta, não soma no Resumo.
- Marcar a mesma nota "fora" duas vezes não duplica nem falha.
- Nota fora + filtro de categoria/pessoa: totais das categorias e do ranking batem com o total.
- Nota apagada depois de marcada "fora": a marca não quebra a lista nem o total.
- Valor com 3 casas ou negativo no total/extra: recusado com mensagem.
- Colaborador comum chamando as rotas: 403.
- Sem internet: Resumo abre sem a folha, avisa, e não deixa editar.

---

### Task 1: Migração e dados

**Arquivos:**
- Criar: `api/database/migrations/2026_12_01_000001_create_folha_total_extras_fora.php`
- Testar: `api/tests/Feature/FolhaTotalMigracaoTest.php`

**Interfaces — Produz:** tabelas
- `folha_totais(id, ano smallint, mes tinyint, valor decimal(12,2), alterado_por char(36) null, timestamps, unique(ano,mes))`
- `notas_extras(id, data date, ano smallint, mes tinyint, descricao string(120), categoria string(40), valor decimal(12,2), soma_faturamento boolean default false, alterado_por char(36) null, timestamps, index(ano,mes))` (ano/mes saem da data, nunca do filtro)
- `notas_fora_faturamento(id, nota_id string(64) unique, alterado_por char(36) null, timestamps)` — conferir o tipo real do id de `notas` e usar o mesmo.
- `up()` copia `SUM(valor) GROUP BY ano, mes` de `custos_folha` para `folha_totais`; não apaga `custos_folha`.

- [ ] **Passo 1:** teste `test_migracao_soma_custos_por_pessoa_em_total_do_mes`: insere 2 linhas de `custos_folha` no mesmo mês (100,50 e 200,25) e 1 em outro mês; roda a migração; espera `folha_totais` com 300.75 e o outro mês intacto. Usar o padrão de `CustoFolhaTest.php` (banco em memória; ver `testes-fora-do-onedrive`).
- [ ] **Passo 2:** rodar `php vendor/bin/phpunit --filter FolhaTotalMigracaoTest`; esperado: falha (tabela não existe).
- [ ] **Passo 3:** escrever a migração (copiar o estilo de `2026_11_29_000001_create_custos_folha_table.php`).
- [ ] **Passo 4:** rodar o teste; esperado: passa.
- [ ] **Passo 5:** commit `feat(folha): tabelas do total da folha, extras e notas fora do faturamento (build 686)`.

### Task 2: API do total da folha e das notas extras

**Arquivos:**
- Modificar: `api/app/Http/Controllers/CustoFolhaController.php` (vira só o total do mês)
- Criar: `api/app/Http/Controllers/NotasExtrasController.php`
- Modificar: `api/routes/api.php:118-119` e ao lado
- Testar: reescrever `api/tests/Feature/CustoFolhaTest.php`; criar `api/tests/Feature/NotasExtrasTest.php`

**Interfaces — Produz (todas `veTudo()`, senão 403 "Só a gestão e a contabilidade veem isto"):**
- `GET /custo-folha?ano=YYYY` → `{totais:[{mes:int, valor:float}]}`
- `PUT /custo-folha/total` body `{ano, mes, valor|null}` → grava; `null` ou 0 apaga; devolve o mesmo JSON do GET.
- `GET /notas-extras?ano=YYYY` → `[{id, data, mes, descricao, categoria, valor, soma_faturamento}]`
- `POST /notas-extras` `{data, descricao, categoria, valor, soma_faturamento?}`; `PUT /notas-extras/{id}` (mesmos campos); `DELETE /notas-extras/{id}`; `PUT /notas-extras/soma` `{ids:[int] (máx. 500), soma:bool}` marca/desmarca em lote. Todas devolvem a lista do ano.
- Remover o `PUT /custo-folha` por pessoa (o app antigo em cache só vê erro ao salvar — aceitável).

- [ ] **Passo 1:** testes: `test_total_do_mes_grava_e_zero_apaga`, `test_valor_com_tres_casas_e_recusado`, `test_valor_negativo_e_recusado`, `test_nota_extra_criar_editar_apagar`, `test_nota_extra_nasce_sem_somar`, `test_soma_em_lote_marca_e_desmarca`, `test_mes_da_extra_sai_da_data`, `test_colaborador_comum_recebe_403_em_todas_as_rotas`, `test_contador_pode`.
- [ ] **Passo 2:** rodar; esperado: falham.
- [ ] **Passo 3:** implementar (validação de valor igual à atual; descrição obrigatória, máx. 120; categoria precisa ser uma das conhecidas).
- [ ] **Passo 4:** rodar `--filter "CustoFolhaTest|NotasExtrasTest"`; passa. Rodar a suíte inteira com `export APP_KEY=base64:<32 bytes>` (ver memória `custo-da-folha-677`).
- [ ] **Passo 5:** commit.

### Task 3: API das notas fora do faturamento

**Arquivos:**
- Criar: `api/app/Http/Controllers/FaturamentoForaController.php`
- Modificar: `api/routes/api.php`
- Testar: `api/tests/Feature/FaturamentoForaTest.php`

**Interfaces — Produz (`veTudo()`):**
- `GET /faturamento/fora` → `{ids:[string]}` (todas as marcadas; são poucas).
- `PUT /faturamento/fora` body `{ids:[string] (máx. 500), fora:bool}` → marca/desmarca; ids que não existem em `notas` são ignorados; devolve `{ids:[...]}`.

- [ ] **Passo 1:** testes: `test_marcar_e_desmarcar`, `test_marcar_duas_vezes_nao_duplica`, `test_id_inexistente_e_ignorado`, `test_mais_de_500_ids_e_recusado`, `test_colaborador_comum_403`.
- [ ] **Passo 2:** rodar; falham. **Passo 3:** implementar (`insertOrIgnore` / `whereIn()->delete()`). **Passo 4:** passam. **Passo 5:** commit.

### Task 4: Cliente da API

**Arquivos:** modificar `rda-rdm-app/js/api.js:519-521`.

**Interfaces — Produz:** `sb.custoFolha = { ano(ano), salvarTotal({ano,mes,valor}) }`, `sb.notasExtras = { ano(ano), criar(body), editar(id, body), apagar(id), soma(ids, soma) }` e `sb.faturamentoFora = { lista(), marcar(ids, fora) }`; exportar `notasExtras` e `faturamentoFora` no `return` da linha 588.

- [ ] **Passo 1:** adicionar as funções com `req` (mesmo estilo; prazo comum no GET). **Passo 2:** `node --check` no arquivo. **Passo 3:** commit.

### Task 5: Tela da folha (total) e pasta de notas extras

**Arquivos:**
- Reescrever: `rda-rdm-app/js/custo-folha.js` (só o total do mês)
- Criar: `rda-rdm-app/js/notas-extras.js` (pasta "📁 Notas extras": lista do mês, "+ Nova nota extra" com data, descrição, categoria, valor e caixa "Somar no faturamento", editar, apagar)
- Menu (`app.js:1213`): novo item "Notas extras" ao lado de "Custo da folha"
- Modificar: `rda-rdm-app/js/gestor.js` (`_eqFolha`, `_eqPessoasFolha`, `_pintarCusto`, linhas ~786-799 e 1173-1192), `rda-rdm-app/js/app.js:1213` (rótulo do menu: "lançar o total da folha do mês")
- Testar: reescrever `scripts/testar-custo-folha.js`

**Interfaces:**
- Consome: `sb.custoFolha` (Task 4).
- Produz: `window.CustoFolha.ler(texto)` (mantém), `mapa(resp)` → `Map<mes, valor>`, `desenhar(ctx)` com `ctx = {el, cabecalho, mes, ano, sb, usuarioId, salvos, aoSalvar(resp, ano), aoRecarregar()}`, `temRascunho()`; `window.NotasExtras.desenhar({el, cabecalho, mes, ano, sb, lista, aoMudar(lista), aoVoltar()})`.
- Tela da folha: topo "‹ Equipe"; campo único "Total da folha de <mês>" + Salvar (com "📋 Repetir o total de <mês anterior>"). Rascunho em memória como hoje.
- Pasta de notas extras: lista do mês com chip ✅ soma / ⛔ não soma (tocável); nota nova nasce com "Somar" desmarcado.

- [ ] **Passo 1:** testes (jsdom como o atual): `ler('1.234,50')` = 1234.5; `ler('1,234')` = NaN; total digitado atualiza o resumo; nota extra nova manda `soma_faturamento:false`; tocar no chip manda `soma([id], true)`; valor inválido bloqueia o Salvar. **Passo 2:** rodar `node scripts/testar-custo-folha.js` e o novo `scripts/testar-notas-extras.js`; falham. **Passo 3:** escrever os módulos e adaptar `gestor.js`. **Passo 4:** passam. **Passo 5:** commit.

### Task 6: Faturamento soma o novo modelo + notas fora

**Arquivos:**
- Modificar: `rda-rdm-app/js/gestor.js` — `_eqCalculos` (802-858), `_eqPassaTudo` (773) e `paraCats`, `_eqResumoHTML` (902-949), carregamento da Equipe onde `_custoDoAno` é chamado (1222) e a ficha (1345-1346, 1598, 1662)
- Criar: `rda-rdm-app/js/fat-ajuste.js`
- Modificar: `rda-rdm-app/index.html:3506` (script + `?v=686`), `rda-rdm-app/sw.js:37`
- Testar: `scripts/testar-fat-ajuste.js` (novo) + ajustar `scripts/testar-fase1.js`/`testar-menu-busca.js` se citarem a folha por pessoa

**Interfaces:**
- `_eq.custo` passa a `Map<mes, valor>`; `_eq.extras: lista|null`; `_eq.fora: Set<string>` (carregado junto; `null` = não carregou → aviso, nada editável).
- `_eqPassaFat = n => !_eq.fora?.has(String(n.id))`, incluído em `_eqPassaTudo` e em `paraCats`.
- Notas extras com `soma_faturamento` entram no total como parcela própria "+ 📁 Notas extras" (respeita categoria e período). No Resumo, o cartão "Notas do faturamento" ganha o filtro de fechamento: lista as extras do período com caixa para marcar/desmarcar em lote (`sb.notasExtras.soma`).
- Folha somada no `_eqCalculos`: `folha = totais[mes]` (ou soma do ano); só com `pag === 'todos'`; filtro de pessoa/regime deixa a folha FORA do total (é da empresa, não de pessoa) — chamada minha, avisar no resumo final. Categoria de nota ativa deixa a folha fora, como hoje.
- Ficha da pessoa (1345): remover `folhaMes` por pessoa (a folha não é mais por pessoa).
- `window.FatAjuste.desenhar({el, cabecalho, mes, ano, notas, fora, nomeDe, sb, aoSalvar(ids), aoVoltar()})`: lista das notas do mês com caixa de seleção; filtros: pessoa, categoria, "só as de fora", busca por texto; botões "Tirar do faturamento (n)" / "Pôr de volta (n)" e "Selecionar todas do filtro". Notas de fora aparecem riscadas.
- Resumo: cartão "🧾 Notas do faturamento" com "N notas fora (R$ X) · Ajustar" que abre a tela; parcelas "+ 💼 Folha" e "+ Extras da folha" separadas.

- [ ] **Passo 1:** testes em `testar-fat-ajuste.js`: total = notas − fora + folha + notas extras(somar); nota extra "não somar" não entra; filtrar por categoria + fora mantém categorias/ranking batendo com o total; nota apagada marcada fora não quebra; selecionar-todos-do-filtro marca só as visíveis; "NaN" nunca aparece com mês sem folha. **Passo 2:** rodar; falham. **Passo 3:** implementar. **Passo 4:** passam. **Passo 5:** commit.

### Task 7: Fechamento da entrega

**Arquivos:** "Como usar" (seção da Equipe/folha), 3 marcadores do build → 686, `sw.js` cache, memória `custo-da-folha-677`.

- [ ] **Passo 1:** atualizar "Como usar" (folha total, pasta de extras, tirar notas do faturamento). **Passo 2:** `php vendor/bin/phpunit` completo (com `APP_KEY`), todos os `scripts/testar-*.js` relevantes, skill `testar-celular` a 320/360. **Passo 3:** preview local: abrir Equipe → Resumo, digitar total, criar extra "não soma", marcar uma nota fora; conferir total e `read_console_messages`. **Passo 4:** commit. **Passo 5:** publicar SÓ quando o Cleiton mandar: homologação primeiro (skill `publicar`), com backup antes da migração.
