# Custo da folha no faturamento (29/11/2026)

## Intenção
A empresa quer o custo de cada funcionário somado ao total de despesas ("faturamento"). Hoje a pasta Folha de pagamento guarda só arquivos, sem valor.

## Abordagens
1. **Lista do mês** (escolhida pelo Cleiton): uma tela com todos, um valor por pessoa. Rápida, mostra quem falta, não depende de holerite anexado.
2. Campo na pasta de cada pessoa: junto dos documentos, mas abre um por um.
3. Campo no envio do holerite: dois arquivos no mês duplicariam o custo; mês sem arquivo ficaria sem valor.

## Decidido pelo Cleiton
- Valor = **custo total por pessoa** no mês (salário + encargos), digitado.
- Digitação na **lista do mês**.

## Proposta (a aprovar)
- Entrada: botão "💼 Custo da folha do mês" em Equipe → Resumo. Salvar grava só o que mudou; campo apagado remove o valor daquele mês.
- "Repetir os valores de <mês anterior>": preenche só os campos vazios; nada grava sem Salvar.
- Quem vê e preenche: gestor, admin e contador (como a pasta da folha). O colaborador não vê nem recebe o valor pela API.
- Lista: ativos (menos contabilidade), mais desativados que já tenham valor no mês.
- Soma em Equipe: Total de despesas = Colaboradores + Empresa pagou + Folha. Linha "Folha de pagamento" em Por categoria, parcela no gráfico de evolução, soma no modo Ano.
- Pessoas e ficha do colaborador: linha da folha, e o faturamento da pessoa inclui a folha.
- Filtros: pessoa e regime filtram a folha; "Colaboradores", "Empresa" ou uma categoria de nota deixam a folha de fora.
- Comparativo com o período anterior: continua só sobre as notas, com isso escrito na tela (a folha de um mês aberto ainda pode não estar lançada).
- Sem internet: a folha não entra e a tela avisa.

## Não muda
Saldo e "Resultado do mês", planilhas RDM/RDA e C.V., pasta, PDF e Planilha de Faturamento, relatório PDF da equipe, KM. Sem leitura automática do valor no holerite.

## Constraints
- Tabela nova (colaborador, ano, mês, valor, quem alterou), um valor por pessoa e mês; migração no teste antes da produção.
- Escrita do contador precisa entrar na lista liberada do `SomenteLeitura`, com teste.
- "Como usar" atualizado no mesmo build (677+). Publicar em produção só com ok do Cleiton.

## A critério de quem constrói
Nomes de tabela e rotas, formato do campo em reais, testes.
