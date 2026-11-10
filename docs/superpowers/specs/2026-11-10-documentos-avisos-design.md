# Módulo Documentos e Avisos — especificação

Data: 10/11/2026 · Pedido do Cleiton · Situação: aprovado em conversa, aguardando revisão desta especificação.

## 1. Objetivo

Dar à empresa um lugar para mandar documentos trabalhistas (contrato de trabalho,
holerite e outros) e avisos para os colaboradores, coletando no próprio celular a
**ciência** ou a **assinatura** de cada um, e dar ao gestor a visão de quem
abriu, quem assinou e quem ainda não fez nada.

**Restrição principal:** o módulo é desenvolvido e testado **à parte, sem ligar no
aplicativo**. Nada aparece no menu, no Início, na ajuda ou no service worker, e
nada é publicado. Ligar será uma tarefa separada, no futuro.

### Critérios de sucesso

1. Contabilidade sobe um PDF e escolhe o tipo (Contrato ou Ciência) e os destinatários.
2. Colaborador recebe aviso (push + e-mail), abre, e conclui pelo celular:
   - Ciência: "Li e estou ciente".
   - Contrato: assinatura gov.br (principal) ou assinatura no app (reserva).
   - Ou recusa, com motivo.
3. Gestor/Adm/Contabilidade veem, por documento e por colaborador, a situação
   **Enviado → Visualizado → Concluído (Assinado/Ciente) | Recusado**, com data e hora.
4. Avisos (texto + anexo opcional) com "ciente" e a mesma visão de leitura.
5. Toda a suíte PHPUnit passa, com os testes novos do módulo, e com
   `DOCUMENTOS_ATIVO=false` as rotas do módulo respondem 404.

### Fora do escopo (agora)

- Entrada no menu, no Início, no "Como usar" e no assistente de ajuda.
- Publicação em teste ou produção.
- Assinatura da empresa dentro do módulo (o PDF já chega assinado pela empresa ou sem essa assinatura).
- Integração com provedor pago (ZapSign, Clicksign, D4Sign).
- Botão "assinar com gov.br" direto por API: a API de assinatura do ITI é só para órgãos públicos.
- Modelos de contrato preenchidos pelo sistema (o PDF vem pronto da contabilidade).

## 2. Papéis

| Papel (campo `role`) | No módulo |
|---|---|
| `contabilidade` (faz o papel de RH; a empresa não tem RH) | Envia documentos e avisos, acompanha, cancela, lembra. |
| `gestor`, `admin` | Tudo o que a contabilidade faz. |
| `colaborador` (e `focal_campo`) | Vê só os próprios documentos e avisos; visualiza, dá ciência, assina, recusa. |

O `SomenteLeitura` hoje fecha toda escrita do contador. As rotas de escrita do
módulo entram na lista liberada **somente** para os endpoints de envio,
cancelamento, lembrete e avisos do próprio módulo. Nenhuma outra regra do contador muda.

## 3. Arquitetura

- **Servidor:** dentro do Laravel atual (`api/`), isolado:
  - `app/Documentos/` (controllers, services, models próprios do módulo);
  - migrações próprias (`documentos`, `documento_destinatarios`, `documento_eventos`,
    `avisos_gerais`, `aviso_geral_leituras`, `assinatura_codigos`);
  - arquivo de rotas `routes/documentos.php`, carregado só quando
    `config('documentos.ativo')` é verdadeiro (`DOCUMENTOS_ATIVO`, padrão `false`).
- **Tela:** `svelte-documentos/` (mesmo padrão de `svelte-arquivos`), que gera um
  bundle **não referenciado** pelo `index.html`. Para testar localmente há uma
  página `svelte-documentos/dev.html`, servida só pelo servidor de desenvolvimento.
- **Reaproveita:** login/tokens, `Colaborador` (inclusive `cpf`), `PushService`,
  envio de e-mail existente, disco de arquivos usado pelas fotos, `FusoBR` para hora.
- **Ids:** todo registro novo usa UUID (regra do app).

## 4. Dados

- `documentos`: id, tipo (`contrato` | `ciencia`), titulo, descricao, competencia
  (mês/ano, opcional, para holerite), arquivo_original_path, hash_original
  (SHA-256), enviado_por, enviado_em, cancelado_em/por/motivo, timestamps.
- `documento_destinatarios`: id, documento_id, colaborador_id, situacao
  (`enviado` | `visualizado` | `assinado` | `ciente` | `recusado`),
  visualizado_em, concluido_em, metodo (`govbr` | `app` | `ciencia` | null),
  recusa_motivo, arquivo_assinado_path, hash_assinado,
  assinatura_desenho_path (PNG do traço, método app), selfie_path,
  comprovante_path, govbr_cpf, govbr_nome, govbr_assinado_em, lembretes (contador),
  ultimo_lembrete_em.
- `documento_eventos` (registro imutável, só cresce): id, destinatario_id, evento
  (`enviado`, `visualizado`, `codigo_enviado`, `assinado_app`, `assinado_govbr`,
  `govbr_rejeitado`, `ciente`, `recusado`, `lembrete`, `cancelado`), ocorrido_em,
  ip, user_agent, latitude/longitude (se o aparelho permitir), detalhes (JSON).
- `assinatura_codigos`: id, destinatario_id, codigo_hash, expira_em (10 min),
  tentativas (máx. 5), usado_em.
- `avisos_gerais`: id, titulo, texto, anexo_path, enviado_por, enviado_em, cancelado_em.
- `aviso_geral_leituras`: id, aviso_id, colaborador_id, visualizado_em, ciente_em.

Nada é apagado de verdade: documento e aviso só são **cancelados**, e o registro fica.

## 5. Fluxos

### 5.1 Envio
Contabilidade/gestor/adm sobe o PDF (só PDF, limite de 10 MB), escolhe o tipo, o
título, a competência (opcional) e os destinatários (uma pessoa, várias ou todos os
ativos). O servidor grava o original, calcula o SHA-256, cria um destinatário por
pessoa e manda push + e-mail ("Você tem um documento para assinar/conferir").

### 5.2 Visualização
Quando o colaborador abre o PDF pela primeira vez, a situação passa de `enviado` para
`visualizado` e grava o evento com data, hora, IP e aparelho. Abrir de novo só gera evento.

### 5.3 Ciência (holerite e afins)
O botão "Li e estou ciente" só fica disponível depois da visualização. Ele grava a
situação `ciente`, o método `ciencia` e o evento correspondente.

### 5.4 Assinatura pelo gov.br (contrato, caminho principal)
1. O colaborador baixa o PDF e toca em "Assinar pelo gov.br". Abre `assinador.iti.br`
   (ou o app gov.br) em outra aba, com instruções curtas na tela.
2. O colaborador assina lá, baixa o PDF assinado e o envia pelo módulo.
3. O servidor confere tudo abaixo. Se qualquer item falhar, a situação não muda, o
   evento `govbr_rejeitado` é gravado com o motivo e a mensagem é clara.
   - **Integridade do original:** os primeiros bytes do arquivo enviado são
     idênticos ao original (o gov.br assina por atualização incremental), ou seja,
     `sha256(primeiros N bytes) == hash_original`, em que N é o tamanho do original.
   - **Assinatura válida:** a assinatura PAdES (CMS no `/ByteRange`) confere com os
     bytes cobertos, e cobre o arquivo inteiro, sem conteúdo adicionado depois.
   - **Certificado do gov.br:** a cadeia fecha em uma das ACs do gov.br, guardadas
     no repositório em `api/resources/documentos/cadeia-govbr/`, e o certificado
     estava válido na data da assinatura.
   - **CPF:** o CPF do certificado é igual ao `cpf` do colaborador. Sem CPF no
     cadastro, a assinatura é recusada com o aviso "cadastre seu CPF no Perfil".
4. Se passar, a situação vira `assinado`, com método `govbr`, e o módulo grava o
   arquivo assinado, os dados do certificado e o comprovante (seção 5.6).

### 5.5 Assinatura pelo app (reserva)
Fica disponível sempre, com o texto "Não tenho gov.br prata/ouro".
1. O colaborador toca em "Assinar pelo app" e recebe um código de 6 dígitos por
   e-mail, que vale 10 minutos e aceita no máximo 5 tentativas.
2. Ele confirma o nome completo e o CPF (conferidos com o cadastro) e **desenha a
   assinatura com o dedo** num quadro na tela:
   - o traço fica preto sobre fundo branco;
   - há os botões "Limpar" e "Pronto";
   - o desenho é recusado se estiver vazio ou com poucos traços;
   - o quadro funciona deitado e em pé.
3. Depois tira uma selfie pela câmera frontal e digita o código. Desenho, selfie e
   código são **obrigatórios** juntos.
4. O servidor grava a situação `assinado`, o método `app`, o desenho (PNG), a selfie
   e o evento com IP, aparelho e local. Depois gera o PDF assinado e o comprovante.

O painel mostra claramente "assinado pelo app", diferente de "assinado pelo gov.br".

### 5.6 Comprovante
O módulo gera um PDF de uma página com:
- o título;
- o hash do original;
- o hash do assinado (gov.br);
- o método usado;
- o nome e o CPF mascarado;
- a linha do tempo dos eventos, em horário de Brasília, com IP e aparelho;
- a selfie (assinatura pelo app).

No método app, o módulo gera uma cópia do original com duas mudanças:
- o **desenho da assinatura carimbado na última página**, no rodapé, com nome, CPF
  mascarado, data e hora;
- o comprovante anexado ao final, também com o desenho.

O original fica guardado sem mudança, e o hash dessa cópia também é gravado. No gov.br,
o arquivo assinado **não é alterado** (para não quebrar a assinatura): o comprovante
fica como arquivo separado.

### 5.7 Recusa
O colaborador recusa com um motivo obrigatório. A situação vira `recusado`. A
contabilidade pode reenviar como um documento novo.

### 5.8 Lembrete e cancelamento
O botão "Lembrar" reenvia push + e-mail para quem não concluiu, no máximo 1 vez a cada
12 horas por pessoa. Cancelar exige um motivo; o documento some da lista do
colaborador, mas fica no painel como cancelado.

### 5.9 Avisos
Gestor/adm/contabilidade escrevem um título, um texto e um anexo opcional, e escolhem
os destinatários. O colaborador vê o aviso e marca "ciente". O remetente vê quem
visualizou, quem deu ciência e quem não fez nada.

## 6. Painel do gestor

- Por documento: contadores (enviados, visualizados, concluídos, recusados) e
  lista por pessoa, com situação, datas e método.
- Por colaborador: todos os documentos e avisos da pessoa e a situação de cada um.
- Filtros: tipo, situação, competência.
- Baixar: original, assinado e comprovante.

## 7. Endpoints (prefixo `/api/documentos`, só com o módulo ativo)

| Método e rota | Quem | O que faz |
|---|---|---|
| `POST /` | contab/gestor/adm | enviar documento |
| `GET /` | todos | colaborador: os seus; demais: todos, com filtros |
| `GET /{id}` | dono ou contab/gestor/adm | detalhe + destinatários/eventos |
| `GET /{id}/arquivo` | dono ou contab/gestor/adm | link temporário do PDF (marca visualizado se for o dono) |
| `POST /{id}/ciente` | dono | ciência |
| `POST /{id}/govbr` | dono | enviar PDF assinado no gov.br |
| `POST /{id}/codigo` | dono | pedir código para assinar pelo app |
| `POST /{id}/assinar-app` | dono | código + desenho da assinatura + selfie + confirmação |
| `POST /{id}/recusar` | dono | recusar com motivo |
| `POST /{id}/lembrar` | contab/gestor/adm | lembrete |
| `POST /{id}/cancelar` | contab/gestor/adm | cancelar |
| `GET /{id}/comprovante` | dono ou contab/gestor/adm | baixar comprovante |
| `POST /avisos`, `GET /avisos`, `GET /avisos/{id}`, `POST /avisos/{id}/ciente`, `POST /avisos/{id}/cancelar` | mesmas regras | avisos |

"Dono" = o colaborador destinatário daquele documento.

## 8. Erros e segurança

- Colaborador nunca vê documento de outra pessoa (404, não 403, para não revelar que existe).
- Arquivos só saem por link temporário assinado. O caminho no disco não aparece.
- Upload: só PDF (confere o cabeçalho `%PDF-`, não só a extensão) e no máximo 10 MB;
  selfie só JPEG/PNG com até 5 MB; desenho da assinatura só PNG com até 500 KB
  (desenho vazio é recusado).
- Limites de uso: pedir código 3 vezes por 10 min por pessoa; envio gov.br 10 vezes por hora por pessoa.
- Documento cancelado ou já concluído não aceita ciência, assinatura nem recusa (409).
- O código fica guardado só como hash, e as tentativas têm contador próprio.
- O CPF aparece mascarado no comprovante e no painel (`***.456.789-**`).
- Todas as horas vêm do `FusoBR` (horário de Brasília).

## 9. Testes (PHPUnit, banco em memória)

- Com o módulo desligado, as rotas respondem 404.
- Permissões: o colaborador vê só os seus; contabilidade envia e cancela, mas
  continua sem lançar nota; nenhuma rota do módulo abre outra escrita.
- Linha de situações: enviado → visualizado → ciente/assinado/recusado. Não é possível
  concluir sem visualizar, nem mexer em documento cancelado.
- gov.br, com PDFs de teste gerados nos testes (certificado de teste com CPF, cadeia
  de teste injetada no lugar da cadeia real):
  - válido passa;
  - CPF diferente é recusado;
  - original alterado é recusado;
  - conteúdo adicionado depois da assinatura é recusado;
  - certificado fora da cadeia é recusado.
- Código do app: vencido, errado 5 vezes, reutilizado.
- Assinatura pelo app:
  - sem desenho, sem selfie ou com desenho vazio é recusada;
  - assinatura válida gera o PDF com o desenho carimbado na última página;
  - o original continua com o mesmo hash.
- Tela (teste no celular, 320/360 px): o quadro de desenho não rola a página
  enquanto se assina e funciona com o celular deitado.
- Lembrete respeita o intervalo de 12 h.
- Avisos: ciência e listas de quem leu.
- A suíte inteira continua passando.

## 10. Riscos e pontos em aberto

- **Formato real do PDF do assinador.iti.br:** a verificação parte do que já se sabe
  (PAdES com atualização incremental). Antes de fechar a implementação, é preciso
  assinar um PDF de verdade no gov.br e usá-lo como teste. **Cleiton precisa
  fornecer um PDF assinado por ele no gov.br.**
- **Cadeia de certificados do gov.br:** baixar os certificados raiz e intermediários
  oficiais do ITI e guardá-los no repositório. Quando vencerem, é preciso trocar.
- **Validade jurídica:** a assinatura pelo app é "eletrônica avançada" (Lei
  14.063/2020, MP 2.200-2/2001, art. 10, §2º) e vale entre as partes que a aceitam.
  O texto de aceite que o colaborador vê precisa ser revisado pela contabilidade ou por um advogado.
- **Holerite eletrônico:** é permitido pela Portaria MTP 671/2021. Convém a
  contabilidade confirmar se há convenção coletiva que exija outra forma.
