# Folha de pagamento por colaborador, com assinatura

Data: 28/11/2026 · Pedido do Cleiton · Aprovado em conversa ("Sim, pode implantar"), com o modelo em imagem.

## Para quê
Guardar os documentos de folha de cada colaborador numa pasta dentro de **Arquivos** e coletar a assinatura do holerite no celular, usando o módulo Documentos (adiado em 21/11/2026, agora juntado à main).

## Decidido
- Pasta **💼 Folha de pagamento** dentro da pasta de cada colaborador em Arquivos.
- Vê a pasta: gestor, admin e contador. O colaborador nunca vê a pasta.
- Envia: gestor, admin e contador. Informa mês, tipo (holerite, comprovante de pagamento, férias, 13º salário, rescisão, outro), arquivo, observação e se **pede assinatura**.
- Com assinatura: só PDF. O colaborador recebe e-mail e aviso, abre em **Documentos**, vê **só os dele** e assina pelo app (traço, selfie, código) ou pelo gov.br. A pasta mostra Enviado → Visualizado → Assinado/Recusado, com PDF assinado e comprovante.
- Sem assinatura: PDF, JPEG ou PNG. Fica só na pasta; o colaborador não vê nem é avisado.
- Apaga: só gestor e admin. Vai para "Apagados" da própria pasta e pode ser restaurado; nada some do disco.
- Baixar um a um ou o ano em ZIP.
- Publicar primeiro na homologação. Produção só com novo "sim".

## Caminhos considerados
1. **Reaproveitar o módulo Documentos** (escolhido): a assinatura já existe e foi provada em celular Android. Custo: juntar a branch.
2. Assinatura nova só para a folha: duas telas fazendo a mesma coisa. Descartado.

## Como
- `documentos` ganha `categoria` (null = documento comum) e `colaborador_id` (dono da pasta).
- Novo tipo `arquivo` (sem assinatura, sem destinatário). Com assinatura usa o tipo `contrato` e o fluxo atual.
- Rotas `/api/documentos/folha*`; o contador ganha só o envio.
- A pasta aparece para o contador quando `DOCUMENTOS_LIBERADO_PARA=todos` (a mesma chave do módulo); em `gestao`, só gestor e admin, e pedir assinatura a colaborador é recusado.

## Pendências antes da produção
Revisão jurídica do texto de aceite; teste do gov.br com PDF limpo; CPF de cada colaborador no cadastro; backup antes das migrações.
