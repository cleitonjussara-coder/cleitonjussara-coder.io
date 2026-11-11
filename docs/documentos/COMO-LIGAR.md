# Como ligar o módulo Documentos e Avisos

O módulo está pronto e **desligado**: com `DOCUMENTOS_ATIVO` ausente ou `false`, toda rota `/api/documentos*` responde 404 e nada aparece no app. Siga esta ordem, primeiro na homologação e só depois em produção.

## Passos

1. **Chave.** No `.env` do servidor (homologação primeiro), defina `DOCUMENTOS_ATIVO=true` e limpe o cache de configuração (`php artisan config:clear`).
2. **Migrações.** Rode as migrações do módulo pela skill `migrar-banco` (homologação, depois produção, com backup antes).
3. **Backup.** Inclua o disco `documentos` (originais, assinados, selfies, desenhos e comprovantes) no backup diário, junto com o banco. Sem isso, o documento assinado existe só no servidor.
4. **Tela.** Coloque a tela no menu e no "Como usar" do app (a ajuda só deve falar do módulo depois que ele estiver ligado). A tela é montada a partir de `svelte-documentos/dist` (gerado por `npm --prefix svelte-documentos run build`) com:
   `SvelteDocumentos.montar(el, { token, papel })`
5. **Texto de aceite.** O texto que a pessoa aceita ao assinar pelo app está em `api/config/documentos.php` (`aceite_app`, versão `2026-11-v1`). É **provisório e precisa de revisão jurídica** (contabilidade ou advogado) antes de liberar para a equipe. Ao mudar o texto, troque também a versão: o servidor só aceita a versão vigente, e cada assinatura grava a versão e o SHA-256 do texto no evento `assinado_app` e no comprovante.

## Pendências antes de ligar em produção

- Instalar os `.pem` da cadeia oficial do gov.br em `api/resources/documentos/cadeia-govbr/` (veja o `LEIA-ME.md` de lá).
- Testar com um PDF real assinado no gov.br (o teste `test_pdf_real_do_govbr_passa` fica pulado até o arquivo existir). Nesse teste, conferir duas regras que só foram provadas com PDF falso:
  - **Uma revisão só depois do original.** O verificador recusa o PDF se, depois dos bytes do original, houver mais de um `startxref` ou mais de um `%%EOF` (proteção contra o colaborador editar o PDF e depois assinar). Se o gov.br acrescentar mais de uma revisão incremental na assinatura, a regra precisa ser ajustada.
  - **Propósito do certificado.** `openssl_cms_verify` exige que o certificado sirva para assinatura S/MIME (propósito `smime_sign`). O certificado real do gov.br pode não trazer esse uso e ser recusado como "A assinatura não é do gov.br."; nesse caso, a conferência da cadeia precisa ser revista.
- Revisar o texto de aceite da assinatura pelo app (passo 5): hoje é provisório.
- E-mails para "todos" saem na própria requisição (a Locaweb não tem worker de fila): há pausa de 250 ms entre e-mails (`DOCUMENTOS_EMAIL_PAUSA_MS`) e uma nova tentativa quando o Resend responde 429 (`DOCUMENTOS_EMAIL_ESPERA_429_MS`, 1000 ms). Com 25 pessoas, o envio leva alguns segundos.
  - **Corrigir antes de ligar:** com o Resend lento ou muita gente (80 pessoas), a requisição pode passar de 30–45 s e o proxy cortar com 504 depois do documento já gravado — a contabilidade reenvia e todos recebem em dobro. Mover a notificação para depois da resposta (`defer(...)` do Laravel ou `dispatch(...)->afterResponse()`, ambos sem worker) em `DocumentoController` (envio e lembrete) e `AvisoGeralController` (envio e lembrete), e conferir na homologação se a Locaweb roda PHP-FPM.
  - Prevenção nos testes: acrescentar `<env name="RESEND_API_KEY" value=""/>` ao `api/phpunit.xml` (ou `Http::preventStrayRequests()` no TestCase), para nenhum teste mandar e-mail de verdade se o `.env` local tiver a chave.
  - O texto das versões antigas do aceite fica só no git (o comprovante guarda o hash); ao trocar a versão, manter um mapa versão → texto em `config/documentos.php`.
- Confirmar que as extensões GD e exif existem no PHP da Locaweb (selfie e orientação da foto); o teste de exif fica pulado onde faltar.
- Configurar `RESEND_API_KEY` no servidor: é por ela que sai o código de 6 dígitos da assinatura pelo app.
- Definir `APP_LOCALE=pt_BR`, para as mensagens de validação saírem em português.
- Conferir na homologação o `ini_set('memory_limit')` usado ao processar a selfie (`AssinaturaApp.php`): se a hospedagem bloquear, fotos grandes podem falhar.

## Para desligar de novo

Volte `DOCUMENTOS_ATIVO=false` e limpe o cache de configuração. Os dados ficam guardados; nada é apagado.
