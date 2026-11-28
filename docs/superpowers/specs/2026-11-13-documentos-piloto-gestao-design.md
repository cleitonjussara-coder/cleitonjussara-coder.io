# Documentos no app — piloto só da gestão

Aprovado pelo Cleiton em 13/11/2026 ("ok").

## Por quê
Ligar o módulo Petermann Documentos (pronto e desligado na branch) dentro do app, testando primeiro só entre gestor e admin: contrato real pelo gov.br, assinatura pelo app, holerite e aviso. Depois uma chave libera para todos.

## Abordagens
1. **Piloto fechado (escolhida)**: menu e destinatários só gestor/admin; chave no servidor libera para todos sem novo build.
2. Enviar de verdade com tela escondida: colaborador recebe e-mail sem conseguir abrir. Descartada.
3. Liberar para todos de uma vez: pula a prova do gov.br real e do texto de aceite (provisórios). Descartada.

## Desenho
- `DOCUMENTOS_LIBERADO_PARA` (`gestao` padrão | `todos`) em `config/documentos.php`.
  - `gestao`: rotas do módulo só para gestor/admin (os outros recebem 403/404); envio e avisos recusam destinatário que não seja gestor/admin; lista de destinatários mostra só gestor/admin; `todos=1` vira "toda a gestão".
  - `todos`: comportamento atual do módulo (contabilidade envia, colaboradores recebem).
- Servidor informa ao app se o módulo está ligado e para quem (no login/`me` ou rota própria), e o app decide mostrar o menu.
- App (`rda-rdm-app`): item "📄 Documentos" no menu para gestor/admin quando ligado; view `documentos` monta `SvelteDocumentos.montar(el,{token,papel})`, desmonta ao sair; bundle em `js/svelte-documentos.js` com `?v=` do build, no SW.
- Notificações (envio e lembrete de documento e aviso) saem depois da resposta (`defer`/`afterResponse`), sem a tela esperar.
- `RESEND_API_KEY` vazio no `phpunit.xml`.
- "Como usar": nada enquanto for piloto.
- Publicação: homologação primeiro (migrações via skill migrar-banco, disco `documentos` no backup diário), print do menu ao Cleiton antes da produção.

## Não faz parte
Certificados `.pem` do gov.br, contrato real assinado, revisão jurídica do aceite — ficam com o Cleiton.

## Fica com quem constrói
Nome exato do item no menu e posição; formato da informação "ligado/para quem" ao app.
