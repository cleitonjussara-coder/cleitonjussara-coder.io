# Como ligar o módulo Documentos e Avisos

O módulo está pronto e **desligado**: com `DOCUMENTOS_ATIVO` ausente ou `false`, toda rota `/api/documentos*` responde 404 e nada aparece no app. Siga esta ordem, primeiro na homologação e só depois em produção.

## Passos

1. **Chave.** No `.env` do servidor (homologação primeiro), defina `DOCUMENTOS_ATIVO=true` e limpe o cache de configuração (`php artisan config:clear`).
2. **Migrações.** Rode as migrações do módulo pela skill `migrar-banco` (homologação, depois produção, com backup antes).
3. **Backup.** Já está no código, nada a configurar: o disco `documentos` (originais, assinados, selfies, desenhos e comprovantes) entra (a) inteiro no zip completo semanal `petermann-*.zip`, sob `documentos/`; e (b) de forma incremental no zip diário `fotos-*.zip` (`backup:gerar --fotos-novas`), também sob `documentos/`, com tudo o que é novo ou diferente do último completo (mesma regra das fotos). O `banco-*.zip` continua só com o banco. Para restaurar: último completo + último `fotos-*.zip` por cima (o LEIA-ME de cada zip diz a ordem). Conferir na homologação: rodar `backup:gerar` e `backup:gerar --fotos-novas` e abrir os zips para ver a pasta `documentos/`.
4. **Tela.** Coloque a tela no menu e no "Como usar" do app (a ajuda só deve falar do módulo depois que ele estiver ligado). A tela é montada a partir de `rda-rdm-app/js/svelte-documentos.js` (gerado por `npm --prefix svelte-documentos run build`) com:
   `SvelteDocumentos.montar(el, { token, papel, base })`
5. **Piloto (`DOCUMENTOS_LIBERADO_PARA`).** Define quem enxerga o módulo. `gestao` (padrão, se a variável estiver ausente): só gestor e admin veem a tela e recebem documentos e avisos. `todos`: libera também para a contabilidade enviar e para os colaboradores receberem. Comece com `gestao` no `.env`, valide com a gestão e só então troque para `todos` (e rode `php artisan config:clear`).
6. **Texto de aceite.** O texto que a pessoa aceita ao assinar pelo app está em `api/config/documentos.php` (`aceite_app`, versão `2026-11-v1`). É **provisório e precisa de revisão jurídica** (contabilidade ou advogado) antes de liberar para a equipe. Ao mudar o texto, troque também a versão: o servidor só aceita a versão vigente, e cada assinatura grava a versão e o SHA-256 do texto no evento `assinado_app` e no comprovante.

## Pendências antes de ligar em produção

- Instalar os `.pem` da cadeia oficial do gov.br em `api/resources/documentos/cadeia-govbr/` (veja o `LEIA-ME.md` de lá).
- Testar com um PDF real assinado no gov.br (o teste `test_pdf_real_do_govbr_passa` fica pulado até o arquivo existir). Nesse teste, conferir duas regras que só foram provadas com PDF falso:
  - **Uma revisão só depois do original.** O verificador recusa o PDF se, depois dos bytes do original, houver mais de um `startxref` ou mais de um `%%EOF` (proteção contra o colaborador editar o PDF e depois assinar). Se o gov.br acrescentar mais de uma revisão incremental na assinatura, a regra precisa ser ajustada.
  - **Propósito do certificado.** `openssl_cms_verify` exige que o certificado sirva para assinatura S/MIME (propósito `smime_sign`). O certificado real do gov.br pode não trazer esse uso e ser recusado como "A assinatura não é do gov.br."; nesse caso, a conferência da cadeia precisa ser revista.
- Revisar o texto de aceite da assinatura pelo app (passo 6): hoje é provisório.
- E-mails em massa (documento novo, aviso novo e lembretes) saem depois da resposta, via `defer()` do Laravel (a Locaweb não tem worker de fila). Há pausa de 250 ms entre e-mails (`DOCUMENTOS_EMAIL_PAUSA_MS`) e uma nova tentativa quando o Resend responde 429 (`DOCUMENTOS_EMAIL_ESPERA_429_MS`, 1000 ms). O código de 6 dígitos da assinatura continua saindo na hora, porque a pessoa espera por ele.
- O texto das versões antigas do aceite fica só no git (o comprovante guarda o hash); ao trocar a versão, manter um mapa versão → texto em `config/documentos.php`.
- Confirmar que as extensões GD e exif existem no PHP da Locaweb (selfie e orientação da foto); o teste de exif fica pulado onde faltar.
- Conferir na homologação que o PHP roda em FPM/LSAPI (`function_exists('fastcgi_finish_request')` ou `litespeed_finish_request`) e qual é o `request_terminate_timeout`; sem isso a tela espera os e-mails. Os envios adiados já começam com `set_time_limit(0)` e `ignore_user_abort(true)`.
- Piloto: rebaixar para colaborador alguém que tem documento ou aviso pendente deixa o item parado, porque o lembrete só conta e avisa quem ainda vê o módulo (essa pessoa entra em `ignorados`). Cancele o documento e reenvie.
- Configurar `RESEND_API_KEY` no servidor: é por ela que sai o código de 6 dígitos da assinatura pelo app.
- Definir `APP_LOCALE=pt_BR`, para as mensagens de validação saírem em português.
- Conferir na homologação o `ini_set('memory_limit')` usado ao processar a selfie (`AssinaturaApp.php`): se a hospedagem bloquear, fotos grandes podem falhar.

## Antes de trocar para `todos`

- Cartão de saúde: o alerta de "backup atrasado" (`BackupCompleto::anexoMaisAntigoDepoisDe`) só olha as fotos. Faça ele olhar também o disco `documentos` (`anexosEDocumentos()`), porque aí haverá contratos assinados de todos.
- Escrever a seção do módulo no "Como usar" (svelte-ajuda e cópia em `api/resources/ajuda/`).
- Revisão jurídica do texto de aceite e teste com contrato real do gov.br concluídos no piloto.

## Para desligar de novo

Volte `DOCUMENTOS_ATIVO=false` e limpe o cache de configuração. Os dados ficam guardados; nada é apagado.
