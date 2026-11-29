# Custo da folha no faturamento — plano

> Execução: nesta sessão (superpowers:executing-plans), com TDD.

**Goal:** custo total por pessoa e mês, digitado numa lista, somado ao faturamento da Equipe e da ficha.
**Spec:** `docs/superpowers/specs/2026-11-29-custo-da-folha-design.md`

## Review Focus
- Valor digitado com ponto de milhar ou inválido ("4.350,00", "4350.5", "abc"): lê certo ou recusa, nunca grava outro número.
- Redesenho da tela no meio da digitação: o texto digitado não some.
- Falha ao carregar a folha: total sem ela, com aviso.
- Colaborador comum chamando a API: 403. Contador: grava.
- Valor com mais de 2 casas: recusado, não arredondado.

## Task 1: servidor
- Migração `custos_folha` (colaborador_id, ano, mes, valor, alterado_por; único por pessoa+ano+mês), model `CustoFolha`.
- `GET /custo-folha?ano=` e `PUT /custo-folha {ano, mes, itens:[{colaborador_id, valor|null}]}` (só os itens enviados mudam; null ou 0 apaga). `veTudo()`; `PUT custo-folha` em `SomenteLeitura::ESCRITA_LIVRE`.
- Teste: `api/tests/Feature/CustoFolhaTest.php`.

## Task 2: app, lista do mês
- `js/custo-folha.js` (`window.CustoFolha`: `ler(texto)`, `mapa(linhas)`, tela da lista), cliente `custoFolha` em `api.js`, script em `index.html` e `sw.js`.
- Teste: `scripts/testar-custo-folha.js` (jsdom).

## Task 3: app, somas
- `gestor.js`: hero, parcela da folha, Por categoria, evolução, Pessoas, desativados, ficha (cartão e quadro de faturamento). Mesmo teste da Task 2; `testar-equipe-unificada.js` segue verde.

## Task 4: "Como usar", build 677, prévia local, publicação no teste (sobre o que o teste já tem). Produção só com ok.
