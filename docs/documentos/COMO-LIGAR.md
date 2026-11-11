# Como ligar o módulo Documentos e Avisos

O módulo está pronto e **desligado**: com `DOCUMENTOS_ATIVO` ausente ou `false`, toda rota `/api/documentos*` responde 404 e nada aparece no app. Siga esta ordem, primeiro na homologação e só depois em produção.

## Passos

1. **Chave.** No `.env` do servidor (homologação primeiro), defina `DOCUMENTOS_ATIVO=true` e limpe o cache de configuração (`php artisan config:clear`).
2. **Migrações.** Rode as migrações do módulo pela skill `migrar-banco` (homologação, depois produção, com backup antes).
3. **Backup.** Inclua o disco `documentos` (originais, assinados, selfies, desenhos e comprovantes) no backup diário, junto com o banco. Sem isso, o documento assinado existe só no servidor.
4. **Tela.** Coloque a tela no menu e no "Como usar" do app (a ajuda só deve falar do módulo depois que ele estiver ligado). A tela é montada a partir de `svelte-documentos/dist` (gerado por `npm --prefix svelte-documentos run build`) com:
   `SvelteDocumentos.montar(el, { token, papel })`
5. **Texto de aceite.** Revise o texto que a pessoa aceita ao assinar com a contabilidade ou um advogado antes de liberar para a equipe.

## Pendências antes de ligar em produção

- Instalar os `.pem` da cadeia oficial do gov.br em `api/resources/documentos/cadeia-govbr/` (veja o `LEIA-ME.md` de lá).
- Testar com um PDF real assinado no gov.br (o teste `test_pdf_real_do_govbr_passa` fica pulado até o arquivo existir).
- Confirmar que as extensões GD e exif existem no PHP da Locaweb (selfie e orientação da foto); o teste de exif fica pulado onde faltar.
- Configurar `RESEND_API_KEY` no servidor: é por ela que sai o código de 6 dígitos da assinatura pelo app.
- Definir `APP_LOCALE=pt_BR`, para as mensagens de validação saírem em português.
- Conferir na homologação o `ini_set('memory_limit')` usado ao processar a selfie (`AssinaturaApp.php`): se a hospedagem bloquear, fotos grandes podem falhar.

## Para desligar de novo

Volte `DOCUMENTOS_ATIVO=false` e limpe o cache de configuração. Os dados ficam guardados; nada é apagado.
