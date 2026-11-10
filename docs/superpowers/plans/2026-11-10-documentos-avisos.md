# Módulo Documentos e Avisos — plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhar o andamento.

**Objetivo:** criar, desligado do app, o módulo em que a contabilidade, o gestor e o adm enviam documentos e avisos. O colaborador visualiza, dá ciência ou assina no celular (gov.br ou pelo app, com desenho, código e selfie), e o gestor acompanha quem abriu e quem concluiu.

**Arquitetura:** código isolado em `api/app/Documentos/`, com rotas em `api/routes/documentos.php`, carregadas só quando `DOCUMENTOS_ATIVO=true`. Os arquivos ficam num disco privado próprio. A tela é `svelte-documentos/`, com build para `svelte-documentos/dist/` (nunca para `rda-rdm-app/`) e uma página `dev.html` para teste local.

**Tecnologia:** Laravel 13 / PHP 8.3, SQLite, Sanctum, dompdf (já instalado), `setasign/fpdi` + `setasign/fpdf` (novos, licença MIT), `openssl_cms_verify` do PHP, Svelte 5 + Vite 8.

**Especificação:** `docs/superpowers/specs/2026-11-10-documentos-avisos-design.md`. Leia junto com este plano.

## Restrições gerais

- Nada no app: não mexer em `rda-rdm-app/`, `index.html`, menu, service worker, ajuda (`svelte-ajuda`), `scripts/publicar.sh` nem nos marcadores de build. Nada de publicar nem de dar push.
- Chave: `config('documentos.ativo')` vem de `env('DOCUMENTOS_ATIVO', false)`. Desligada, toda rota `/api/documentos*` responde 404.
- Papéis (campo `role`): quem envia e acompanha é `contabilidade`, `gestor` ou `admin`. Destinatário é qualquer colaborador ativo com `role` diferente de `contabilidade`.
- Ids: todo registro novo usa UUID (`Str::uuid()`), nunca autoincremento.
- Hora: `now('America/Sao_Paulo')`. Datas exibidas no formato `d/m/Y H:i`.
- Nada é apagado de verdade: documento e aviso só são cancelados (`cancelado_em`, `cancelado_por`, `cancelado_motivo`). `documento_eventos` só recebe inserções.
- Upload de documento: só PDF, com os bytes iniciais `%PDF-`, até 10 MB. Selfie: JPEG ou PNG, até 5 MB. Desenho: PNG, até 500 KB.
- Código do app: 6 dígitos, vale 10 min, no máximo 5 tentativas, guardado só como hash (`Hash::make`).
- Limites: `POST /{id}/codigo` até 3 vezes em 10 min por pessoa; `POST /{id}/govbr` até 10 vezes por hora por pessoa; lembrete no máximo 1 vez a cada 12 h por destinatário.
- CPF mascarado na tela e no comprovante: `***.456.789-**`.
- Colaborador nunca vê documento de outra pessoa: a resposta é **404**, não 403.
- Toda a interface e as mensagens em português.
- Testes na worktree com **vendor próprio** (`composer install` dentro de `api/`), nunca por junção com a pasta principal. Rodar sempre com `phpunit.xml`, nunca `--no-configuration`, que zera o banco local.

## Pontos de atenção na revisão

1. **PDF que o FPDI não consegue abrir** (PDF 1.5+ com tabela de referências comprimida, comum em Word e em sistemas de folha de pagamento): a expectativa é que a assinatura pelo app **nunca falhe** por isso. Nesse caso o módulo gera a folha de assinatura como PDF separado, marca `carimbado=false` e o painel mostra "assinatura em folha anexa". O teste fica na Tarefa 6.
2. **Assinado no gov.br em cima de outro PDF**, ou seja, o colaborador manda um PDF assinado que não é o documento enviado: deve ser recusado como "este não é o documento enviado". Teste na Tarefa 4 (`test_pdf_de_outro_documento_recusado`).
3. **Duas abas ou dois toques ao mesmo tempo** (concluir duas vezes): a segunda tentativa responde 409, e não existe evento duplicado de conclusão. Teste na Tarefa 3 (`test_ciente_duas_vezes_da_409`).
4. **Colaborador desativado depois do envio:** some do "falta assinar" do painel (aparece como "desativado") e perde o acesso. Teste na Tarefa 2 (`test_desativado_sai_do_pendente`).
5. **Quadro de desenho no iPhone:** arrastar o dedo não pode rolar a página (`touch-action: none`) e o traço precisa acompanhar o dedo mesmo com a página rolada e o celular deitado. Verificado com a skill `testar-celular` na Tarefa 8.

---

## Mapa de arquivos

```
api/config/documentos.php                         chave + limites
api/config/filesystems.php                        + disco 'documentos' (privado)
api/routes/documentos.php                         rotas do módulo
api/app/Providers/AppServiceProvider.php          carrega as rotas se ativo
api/app/Http/Middleware/SomenteLeitura.php        libera só as escritas do módulo para a contabilidade
api/database/migrations/2026_11_10_1000xx_*.php   6 tabelas
api/app/Documentos/Models/{Documento,DocumentoDestinatario,DocumentoEvento,AssinaturaCodigo,AvisoGeral,AvisoGeralLeitura}.php
api/app/Documentos/Permissoes.php                 quem pode o quê
api/app/Documentos/Fluxo.php                      mudanças de situação + eventos
api/app/Documentos/Arquivos.php                   disco, hash, links temporários
api/app/Documentos/Notificador.php                push + e-mail
api/app/Documentos/VerificadorGovbr.php           confere PDF assinado no gov.br
api/app/Documentos/AssinaturaApp.php              código, desenho, selfie
api/app/Documentos/PdfAssinado.php                carimbo (FPDI) e comprovante (dompdf)
api/app/Documentos/Http/{DocumentoController,AssinaturaController,AvisoGeralController}.php
api/resources/documentos/cadeia-govbr/*.pem       certificados oficiais do ITI
api/resources/views/documentos/comprovante.blade.php
api/tests/Feature/Documentos/*Test.php
api/tests/Support/PdfAssinadoFalso.php            gera PDF assinado + CA de teste
svelte-documentos/                                tela (dist/ + dev.html)
```

---

### Tarefa 1: base desligada (chave, disco, tabelas, modelos, rotas)

**Arquivos:**
- Criar: `api/config/documentos.php`, `api/routes/documentos.php`, as 6 migrações, os 6 modelos.
- Modificar: `api/config/filesystems.php` (disco `documentos`, raiz `env('DOCUMENTOS_PATH') ?: storage_path('app/documentos')`, `visibility` privada) e `api/app/Providers/AppServiceProvider.php::boot()`.
- Teste: `api/tests/Feature/Documentos/ChaveModuloTest.php`.

**Interfaces:**
- Produz: `config('documentos.ativo'): bool`, `config('documentos.limites')` (as chaves `codigo_por_10min=3`, `govbr_por_hora=10`, `lembrete_horas=12`, `codigo_minutos=10`, `codigo_tentativas=5`). As tabelas e colunas são as da especificação (seção 4), mais `documento_destinatarios.carimbado` (bool, nulo) e `documento_destinatarios.hash_assinado`. Todos os modelos usam `$incrementing=false` e `$keyType='string'`. Relações: `Documento::destinatarios()`, `DocumentoDestinatario::documento()`, `colaborador()`, `eventos()`; `AvisoGeral::leituras()`.

- [ ] **Passo 0: preparar o ambiente da worktree.** Rode `"$PHP" "$PHPDIR/composer.phar" install` dentro de `api/` (`PHPDIR` = pasta do PHP do winget). Depois `attrib -r` recursivo em `api/storage` e `api/bootstrap/cache`, e `export APP_KEY="base64:$(head -c 32 /dev/urandom | base64)"`. Confirme com `"$PHP" artisan test` que a suíte atual passa antes de qualquer mudança. Anote o número de testes.
- [ ] **Passo 1: escrever o teste que falha.** `test_desligado_da_404` (com `config(['documentos.ativo'=>false])`, `getJson('/api/documentos')` responde 404 mesmo autenticado) e `test_ligado_responde_lista_vazia` (ativo responde 200 com `{"documentos":[]}`). Como as rotas são registradas no boot, o teste liga a chave com `putenv` e `refreshApplication()`.
- [ ] **Passo 2:** rodar `"$PHP" artisan test --filter=ChaveModuloTest` e confirmar que FALHA.
- [ ] **Passo 3: implementar.** No `AppServiceProvider::boot()`, se `config('documentos.ativo')`, registrar `Route::prefix('api/documentos')->middleware(['api','auth:sanctum', ExigeConfirmacao::class, SomenteLeitura::class])->group(base_path('routes/documentos.php'))`. Criar as migrações e os modelos, e uma rota `GET /` provisória que devolve a lista vazia.
- [ ] **Passo 4:** rodar o filtro e depois a suíte inteira. Esperado: tudo PASSA.
- [ ] **Passo 5:** commit `feat(documentos): base desligada por DOCUMENTOS_ATIVO, tabelas e disco próprio`.

### Tarefa 2: envio, lista e permissões

**Arquivos:**
- Criar: `Permissoes.php`, `Arquivos.php`, `Notificador.php`, `Http/DocumentoController.php` (`store`, `index`, `show`).
- Modificar: `routes/documentos.php` e `SomenteLeitura.php`, acrescentando à `ESCRITA_LIVRE`: `POST documentos`, `POST documentos/{id}/lembrar`, `POST documentos/{id}/cancelar`, `POST documentos/avisos`, `POST documentos/avisos/{id}/cancelar`.
- Teste: `tests/Feature/Documentos/EnvioDocumentoTest.php`.

**Interfaces:**
- Produz:
  - `Permissoes::podeEnviar(Colaborador $u): bool`, que é verdadeiro para `contabilidade`, `gestor` e `admin`.
  - `Permissoes::destinatario(Colaborador $u, Documento $d): ?DocumentoDestinatario`.
  - `Arquivos::guardarOriginal(Documento $d, UploadedFile $f): array{path:string, hash:string}`.
  - `Arquivos::guardar(string $pasta, string $nome, string $bytes): string`.
  - `Arquivos::link(string $path, int $segundos = 300): string`, uma rota assinada `documentos.arquivo.baixar`.
  - `Arquivos::bytes(string $path): string`.
  - `Notificador::documentoNovo(DocumentoDestinatario $d): void`, que envia push pelo `PushService::enviar` e e-mail pelo Resend, como o `AvisoCorrecaoAviso` faz, e nunca lança exceção.
  - `Notificador::lembrete(DocumentoDestinatario $d): void`.
  - O `POST /api/documentos` recebe multipart com `arquivo`, `tipo` (`contrato` ou `ciencia`), `titulo` (até 120 caracteres), `descricao?`, `competencia?` (`AAAA-MM`) e `destinatarios` (array de ids) ou `todos=1`. Responde 201 com `{documento:{id,...,destinatarios:[...]}}`.

- [ ] **Passo 1: escrever os testes que falham.**
  - `test_contabilidade_envia_e_cria_um_destinatario_por_pessoa` (2 colaboradores resultam em 2 linhas com `situacao='enviado'`, o hash é o SHA-256 do arquivo e o `Notificador` é chamado 2 vezes, com mock).
  - `test_todos_ignora_contabilidade_e_inativos`.
  - `test_colaborador_nao_envia_403`.
  - `test_rejeita_arquivo_que_nao_e_pdf_422` (`.pdf` com bytes PNG).
  - `test_rejeita_pdf_maior_que_10mb_422`.
  - `test_colaborador_lista_so_os_seus`.
  - `test_colaborador_ve_documento_de_outro_404`.
  - `test_contabilidade_continua_sem_lancar_nota` (`POST /api/notas` responde 403 como hoje).
  - `test_desativado_sai_do_pendente` (o `show` do gestor marca o destinatário com `ativo:false`, e o colaborador desativado recebe 401 ou 403 no login, como já acontece).
- [ ] **Passo 2:** rodar `--filter=EnvioDocumentoTest` e confirmar que FALHA.
- [ ] **Passo 3: implementar** o controller e os serviços. O `index` para quem envia aceita os filtros `tipo`, `situacao`, `competencia` e `colaborador_id` (visão por colaborador, seção 6 da especificação) e devolve por documento os contadores `enviados`, `visualizados`, `concluidos` e `recusados`. O `show` traz os destinatários com nome, CPF mascarado, situação, datas e método.
- [ ] **Passo 4:** rodar o filtro e a suíte. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(documentos): envio pela contabilidade/gestão, lista e permissões`.

### Tarefa 3: visualizar, ciência, recusa, lembrete e cancelamento

**Arquivos:**
- Criar: `Fluxo.php`.
- Modificar: `DocumentoController.php` (`arquivo`, `ciente`, `recusar`, `lembrar`, `cancelar`) e as rotas.
- Teste: `tests/Feature/Documentos/FluxoDocumentoTest.php`.

**Interfaces:**
- Produz:
  - `Fluxo::registrar(DocumentoDestinatario $d, string $evento, Request $r, array $detalhes = []): DocumentoEvento`, que grava ip, user_agent e, se vierem no request, `lat` e `lng`.
  - `Fluxo::visualizar(DocumentoDestinatario $d, Request $r): void`, que só muda a situação se ela for `enviado`.
  - `Fluxo::concluir(DocumentoDestinatario $d, string $situacao, string $metodo, Request $r, array $campos = []): void`, que dentro de uma transação faz `lockForUpdate` e lança `ConflitoException` (HTTP 409) se o documento estiver cancelado, concluído, recusado ou ainda não visualizado.
  - O `GET /{id}/arquivo?qual=original|assinado` devolve `{url}` (link temporário; padrão `original`; `assinado` responde 404 enquanto não existir). Se quem pede é o dono e `qual=original`, ele chama `Fluxo::visualizar`. Com quem envia, aceita `colaborador_id` para escolher qual destinatário.

- [ ] **Passo 1: escrever os testes que falham.**
  - `test_abrir_marca_visualizado_com_hora_e_ip`.
  - `test_abrir_de_novo_so_gera_evento`.
  - `test_gestor_abrir_nao_marca_visualizado`.
  - `test_ciente_antes_de_visualizar_da_409`.
  - `test_ciente_em_contrato_da_422` (contrato exige assinatura).
  - `test_ciente_duas_vezes_da_409` (um único evento `ciente`).
  - `test_recusa_exige_motivo_422`.
  - `test_recusa_grava_motivo`.
  - `test_cancelado_some_da_lista_do_colaborador_e_fica_no_painel`.
  - `test_cancelar_exige_motivo`.
  - `test_lembrete_so_para_pendentes_e_respeita_12h` (o segundo lembrete dentro de 12 h não chama o `Notificador`; use `Carbon::setTestNow`).
- [ ] **Passo 2:** rodar o filtro e confirmar que FALHA.
- [ ] **Passo 3: implementar.**
- [ ] **Passo 4:** rodar o filtro e a suíte. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(documentos): visualização, ciência, recusa, lembrete e cancelamento`.

### Tarefa 4: verificador do PDF assinado no gov.br

**Arquivos:**
- Criar: `VerificadorGovbr.php`, `tests/Support/PdfAssinadoFalso.php`, `api/resources/documentos/cadeia-govbr/` (os `.pem` oficiais do ITI, com um `LEIA-ME.md` dizendo de onde vieram e quando vencem).
- Teste: `tests/Unit/Documentos/VerificadorGovbrTest.php`.

**Interfaces:**
- Produz: `VerificadorGovbr::__construct(string $pastaCadeia)`, com `pastaCadeia` padrão `resource_path('documentos/cadeia-govbr')`, e `VerificadorGovbr::verificar(string $assinado, string $original, string $cpfEsperado): ResultadoGovbr`. O `ResultadoGovbr` tem os campos readonly `ok: bool`, `motivo: ?string`, `cpf: ?string`, `nome: ?string` e `assinadoEm: ?CarbonImmutable`.
- Motivos (mensagens exatas, mostradas ao colaborador):
  - `'Este não é o documento enviado.'`
  - `'Não encontramos assinatura no PDF. Assine no gov.br e envie o arquivo baixado de lá.'`
  - `'A assinatura não confere com o arquivo.'`
  - `'O arquivo foi alterado depois da assinatura.'`
  - `'A assinatura não é do gov.br.'`
  - `'A assinatura é de outro CPF.'`
  - `'Cadastre seu CPF no Perfil antes de assinar.'`
- Algoritmo (a ordem é esta e para no primeiro erro):
  1. `strlen($assinado) > strlen($original)` e `hash_equals(hash('sha256', substr($assinado, 0, strlen($original))), hash('sha256', $original))`. Senão, retorna "não é o documento enviado".
  2. Achar o **último** `/ByteRange [a b c d]` e o `/Contents <hex>` do mesmo dicionário. Se não houver, retorna "não encontramos assinatura".
  3. Conferir `a == 0` e `c + d == strlen($assinado)`. Senão, retorna "alterado depois".
  4. Gravar em arquivos temporários o conteúdo (`substr(0,b) . substr(c,d)`) e a assinatura (hex2bin, sem os zeros do fim). Chamar `openssl_cms_verify($sig, 0, $certOut, [$cadeia...], null, $conteudo, null, null, OPENSSL_ENCODING_DER)`, com `$sig` como `sigfile` destacado e o conteúdo como `content`. Se falhar e o erro do openssl for de cadeia, retorna "não é do gov.br". Para qualquer outra falha, retorna "não confere".
  5. Tirar o CPF do certificado do signatário: primeiro do SAN `otherName` OID `2.16.76.1.3.1` (posições 9–19), senão do CN depois de `:`. Comparar só os dígitos com `$cpfEsperado`. Sem CPF esperado, retorna "Cadastre seu CPF".
  6. `assinadoEm` vem do `/M (D:AAAAMMDDHHmmSS...)` do dicionário de assinatura.
- `PdfAssinadoFalso` (só para testes):
  - `::criarCadeia(): array{caPem:string, caKey:mixed}` cria uma CA de teste com `openssl_pkey_new`, `openssl_csr_new` e `openssl_csr_sign`.
  - `::certificado(array $ca, string $nome, string $cpf, bool $comSan = true): array{cert:string, key:mixed}`, usando um arquivo de configuração temporário do openssl com `subjectAltName=otherName:2.16.76.1.3.1;UTF8:01011990{cpf}...`.
  - `::assinar(string $pdf, array $cert): string` acrescenta uma atualização incremental com `/Type /Sig /ByteRange [0 ********** ********** **********] /Contents <000…>` (8192 bytes hex) e `/M (D:...)`. Depois calcula o ByteRange real, assina o conteúdo com `openssl_cms_sign(..., OPENSSL_CMS_DETACHED|OPENSSL_CMS_BINARY, OPENSSL_ENCODING_DER)` e coloca o hex no lugar dos zeros.
  - `::pdfMinimo(string $texto): string` gera um PDF de uma página com dompdf.

- [ ] **Passo 1: escrever os testes que falham.**
  - `test_pdf_valido_passa` (`ok`, CPF e nome certos, `assinadoEm` não nulo).
  - `test_cpf_diferente_recusado`.
  - `test_original_alterado_recusado` (um byte trocado no começo).
  - `test_pdf_de_outro_documento_recusado`.
  - `test_conteudo_adicionado_depois_da_assinatura_recusado` (acrescentar `%%EOF\n` extra).
  - `test_sem_assinatura_recusado`.
  - `test_cadeia_desconhecida_recusada` (assinado por outra CA de teste).
  - `test_cpf_pelo_cn_quando_nao_ha_san`.
  - `test_sem_cpf_no_cadastro`.

  Os testes passam a pasta da CA de teste no construtor.
- [ ] **Passo 2:** rodar `--filter=VerificadorGovbrTest` e confirmar que FALHA.
- [ ] **Passo 3: implementar** seguindo o algoritmo acima. Baixar os certificados da cadeia gov.br (AC Raiz e intermediárias usadas pelo assinador gov.br) do site do ITI e gravar a origem no `LEIA-ME.md`.
- [ ] **Passo 4:** rodar o filtro. Esperado: PASSA.
- [ ] **Passo 5: conferir com um PDF de verdade.** Se o Cleiton já tiver mandado um PDF assinado por ele no gov.br, coloque o PDF e o original em `api/tests/fixtures/documentos/` e acrescente `test_pdf_real_do_govbr_passa`, que pula se o arquivo não existir. Se o PDF real reprovar, ajuste o passo 5 ou 6 do algoritmo, não o teste. Se o PDF ainda não chegou, deixe o teste com `markTestSkipped('aguardando PDF real do gov.br')` e registre a pendência no commit.
- [ ] **Passo 6:** commit `feat(documentos): verificador de PDF assinado no gov.br (integridade, ByteRange, cadeia, CPF)`.

### Tarefa 5: envio do PDF assinado no gov.br

**Arquivos:**
- Criar: `Http/AssinaturaController.php` (`govbr`).
- Modificar: as rotas (com `throttle:10,60,documentos-govbr`).
- Teste: `tests/Feature/Documentos/AssinaturaGovbrTest.php`.

**Interfaces:**
- Consome: `VerificadorGovbr::verificar`, `Fluxo::concluir`, `Arquivos::guardar`.
- Produz: o `POST /api/documentos/{id}/govbr`, com o campo `arquivo` em multipart. Se der certo, responde 200 com `{situacao:'assinado', metodo:'govbr'}` e grava `arquivo_assinado_path`, `hash_assinado`, `govbr_cpf`, `govbr_nome` e `govbr_assinado_em`, além do evento `assinado_govbr`. Se falhar, responde 422 com `{message: motivo}` e grava o evento `govbr_rejeitado`, com o motivo em `detalhes`, sem mudar a situação. O verificador é resolvido pelo container, para que os testes injetem a CA de teste com `app()->instance(VerificadorGovbr::class, new VerificadorGovbr($pastaTeste))`.

- [ ] **Passo 1: escrever os testes que falham.**
  - `test_govbr_valido_assina`.
  - `test_govbr_cpf_errado_422_e_evento_rejeitado`.
  - `test_govbr_em_documento_ciencia_422`.
  - `test_govbr_antes_de_visualizar_409`.
  - `test_govbr_de_outra_pessoa_404`.
- [ ] **Passo 2:** rodar o filtro e confirmar que FALHA.
- [ ] **Passo 3: implementar.** O comprovante fica para a Tarefa 6: aqui só fica um ponto de chamada `PdfAssinado::comprovante($dest)`, criado de verdade na Tarefa 6. Nesta tarefa chame um método que ainda não faz nada, num serviço injetado.
- [ ] **Passo 4:** rodar o filtro e a suíte. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(documentos): assinatura pelo gov.br com conferência no servidor`.

### Tarefa 6: assinatura pelo app (código, desenho, selfie), carimbo e comprovante

**Arquivos:**
- Criar: `AssinaturaApp.php`, `PdfAssinado.php`, `resources/views/documentos/comprovante.blade.php`.
- Modificar: `AssinaturaController.php` (`codigo`, `assinarApp`), as rotas (`throttle:3,10,documentos-codigo` no código), o `composer.json` (`setasign/fpdi:^2.6` e `setasign/fpdf:^1.8`) e o `DocumentoController` (`comprovante`).
- Teste: `tests/Feature/Documentos/AssinaturaAppTest.php`.

**Interfaces:**
- Produz:
  - `AssinaturaApp::enviarCodigo(DocumentoDestinatario $d, Request $r): void`, que invalida o código anterior, cria o novo, envia por e-mail (Resend) e grava o evento `codigo_enviado`.
  - `AssinaturaApp::conferirCodigo(DocumentoDestinatario $d, string $codigo): bool`, que soma tentativas e recusa o código vencido, usado ou com mais de 5 tentativas.
  - `AssinaturaApp::desenhoValido(string $png): bool`, verdadeiro se o PNG decodifica com GD e tem pelo menos 300 pixels escuros (luminância < 128).
  - `PdfAssinado::carimbar(string $original, string $desenhoPng, array $dados): ?string`, que devolve os bytes do PDF com o desenho no rodapé da última página (60 mm × 20 mm, à direita, com nome, CPF mascarado e data/hora abaixo) ou `null` se o FPDI não conseguir ler o PDF.
  - `PdfAssinado::comprovante(DocumentoDestinatario $d): string`, que gera o PDF do comprovante com dompdf, guarda em `comprovante_path` e devolve o path. O conteúdo segue a seção 5.6 da especificação, inclusive o desenho e a selfie quando o método é app.
  - O `POST /{id}/codigo` responde 204. O `POST /{id}/assinar-app` recebe multipart com `codigo`, `nome`, `cpf`, `desenho` (PNG) e `selfie` (JPEG/PNG), e responde 200 com `{situacao:'assinado', metodo:'app', carimbado: bool}`.
- O arquivo final do método app é o PDF carimbado com o comprovante anexado no fim (FPDI importa as páginas das duas partes). Se `carimbar` devolver `null`, `arquivo_assinado_path` fica nulo, `carimbado` fica falso e só o comprovante (com o desenho) é guardado.

- [ ] **Passo 1: escrever os testes que falham.**
  - `test_codigo_vai_por_email_e_fica_so_o_hash`.
  - `test_quarto_pedido_de_codigo_em_10min_429`.
  - `test_codigo_vencido_422` (com `setTestNow` em +11 min).
  - `test_codigo_errado_5_vezes_bloqueia`.
  - `test_codigo_usado_nao_vale_de_novo`.
  - `test_nome_ou_cpf_diferente_do_cadastro_422`.
  - `test_sem_desenho_422`.
  - `test_desenho_em_branco_422`.
  - `test_sem_selfie_422`.
  - `test_assina_e_carimba_ultima_pagina` (o PDF resultante tem as páginas do original mais o comprovante, conferido com FPDI `setSourceFile`, e `carimbado=true`).
  - `test_original_fica_com_mesmo_hash`.
  - `test_pdf_que_fpdi_nao_le_vira_folha_anexa` (usar um PDF com tabela de referências comprimida, gerado no próprio teste ou guardado em `tests/fixtures/documentos/xref-stream.pdf`; o resultado é `carimbado=false` e há comprovante).
  - `test_comprovante_govbr_e_separado_e_nao_mexe_no_assinado`, que fecha o ponto deixado na Tarefa 5.
- [ ] **Passo 2:** rodar `"$PHP" "$PHPDIR/composer.phar" require setasign/fpdi:^2.6 setasign/fpdf:^1.8` e o filtro. Esperado: FALHA nos testes.
- [ ] **Passo 3: implementar.** Ligar `PdfAssinado::comprovante` também no fluxo do gov.br, no lugar do ponto vazio da Tarefa 5.
- [ ] **Passo 4:** rodar o filtro e a suíte. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(documentos): assinatura pelo app com desenho, código e selfie; carimbo e comprovante`.

### Tarefa 7: avisos gerais

**Arquivos:**
- Criar: `Http/AvisoGeralController.php`.
- Modificar: as rotas (`/avisos` declarado **antes** de `/{id}`).
- Teste: `tests/Feature/Documentos/AvisoGeralTest.php`.

**Interfaces:**
- Consome: `Permissoes::podeEnviar`, `Notificador`, com o novo método `avisoNovo(AvisoGeral $a, Colaborador $c): void`.
- Produz:
  - `POST /avisos` recebe `titulo` (até 120 caracteres), `texto` (até 5000), `anexo?` (PDF/JPEG/PNG, até 10 MB) e `destinatarios[]` ou `todos=1`.
  - `GET /avisos`: o colaborador vê os seus, com `visualizado_em` e `ciente_em`; quem envia vê os contadores.
  - `GET /avisos/{id}` marca `visualizado_em` na primeira vez que o destinatário abre.
  - `POST /avisos/{id}/ciente`.
  - `POST /avisos/{id}/cancelar`, que exige motivo.

- [ ] **Passo 1: escrever os testes que falham.**
  - `test_gestor_contabilidade_e_admin_enviam_aviso`.
  - `test_colaborador_nao_envia_aviso`.
  - `test_abrir_marca_visualizado_uma_vez`.
  - `test_ciente_grava_hora`.
  - `test_remetente_ve_quem_leu_e_quem_nao`.
  - `test_aviso_de_outro_404`.
  - `test_cancelado_some_para_o_colaborador`.
- [ ] **Passo 2:** rodar o filtro e confirmar que FALHA.
- [ ] **Passo 3: implementar.**
- [ ] **Passo 4:** rodar o filtro e a suíte. Esperado: PASSA.
- [ ] **Passo 5:** commit `feat(documentos): avisos gerais com ciência e lista de leitura`.

### Tarefa 8: tela `svelte-documentos` (fora do app)

**Arquivos:**
- Criar: `svelte-documentos/` com `package.json`, `vite.config.js`, `dev.html` e `src/`:
  - `main.js`;
  - `api.js`, um `fetch` com Bearer e `API_URL` lido de `import.meta.env.VITE_API_URL`, padrão `http://127.0.0.1:8000/api`;
  - `MeusDocumentos.svelte`;
  - `AbrirDocumento.svelte`;
  - `AssinarGovbr.svelte`;
  - `AssinarApp.svelte`;
  - `QuadroAssinatura.svelte`;
  - `Painel.svelte`;
  - `EnviarDocumento.svelte`;
  - `Avisos.svelte`.
- Build com `outDir` em `svelte-documentos/dist` e biblioteca IIFE `SvelteDocumentos`, montando em `SvelteDocumentos.montar(el, {token, papel})`. **Nunca** em `rda-rdm-app/`.
- Modificar: `.claude/launch.json`, acrescentando `documentos-dev` (`npm --prefix svelte-documentos run dev`, porta 5180).

**Interfaces:**
- Consome: as rotas das Tarefas 2–7, exatamente como estão declaradas nelas.
- Produz: `QuadroAssinatura.svelte` com o evento `pronto` (Blob PNG), que usa canvas com `touch-action:none` e pointer events, fundo branco, traço preto de 2,5 px, botões "Limpar" e "Pronto", e redesenha ao girar a tela.

- [ ] **Passo 1: mostrar a imagem antes de implementar** (regra do Cleiton). Faça um protótipo estático, sem lógica, das telas Meus documentos, Abrir documento com os botões Ciente/Assinar/Recusar, Assinar pelo app (quadro de desenho, selfie, código) e Painel do gestor. Tire as imagens a 360 px e mostre ao Cleiton. **Pare** e espere a aprovação.
- [ ] **Passo 2: implementar** as telas aprovadas, ligadas à API local com `DOCUMENTOS_ATIVO=true` só no servidor de desenvolvimento.
- [ ] **Passo 3: verificar no navegador.** Com `preview_start` em `api-local` e `documentos-dev`, percorra o fluxo enviar → abrir → ciente; enviar → abrir → assinar pelo app (desenhar, selfie com arquivo de teste, código lido no log de e-mail); enviar → gov.br com o PDF falso da Tarefa 4. Confira o console sem erros.
- [ ] **Passo 4:** usar a skill `testar-celular` a 320 e 360 px, sem estouro, e conferir que o quadro não rola a página ao desenhar (ponto 5 da revisão), em pé e deitado.
- [ ] **Passo 5:** rodar `npm --prefix svelte-documentos run build` e confirmar que `git status` **não** mostra nada em `rda-rdm-app/`.
- [ ] **Passo 6:** commit `feat(documentos): tela à parte (svelte-documentos), sem ligar no app`.

### Tarefa 9: fechamento

- [ ] **Passo 1:** rodar a suíte inteira na worktree com vendor próprio. Esperado: o número da Tarefa 1 mais os testes novos, todos passando (só `test_pdf_real_do_govbr_passa` pode pular, e só se o PDF real não tiver chegado).
- [ ] **Passo 2:** rodar o ESLint do projeto, se cobrir `svelte-documentos`, com zero erros.
- [ ] **Passo 3:** escrever `docs/documentos/COMO-LIGAR.md`, um passo a passo curto para quando o módulo for ligado:
  - definir `DOCUMENTOS_ATIVO`;
  - rodar as migrações pela skill `migrar-banco`;
  - incluir o disco `documentos` no backup diário;
  - colocar a tela no menu e no "Como usar";
  - revisar o texto de aceite com a contabilidade ou um advogado.
- [ ] **Passo 4:** commit `docs(documentos): como ligar o módulo`. Sem push e sem publicar.
