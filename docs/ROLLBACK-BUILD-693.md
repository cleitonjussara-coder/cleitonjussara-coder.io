# Voltar do build 693 para o 692

O 693 apaga a folha de pagamento por exclusão lógica: a linha fica no banco com `deleted_at` (migração
`2026_12_04_000001_folha_exclusao_logica_e_historico`). O código do 692 não conhece essa coluna e somaria de novo as
linhas apagadas. Por isso a ordem importa:

1. **Antes** de voltar o código, com a API do 693 ainda no ar, faça backup do banco e rode no servidor:
   `php artisan migrate:rollback --step=1` (confira antes com `php artisan migrate:status` que a última migração rodada é
   a `2026_12_04_000001`).
   - As linhas apagadas vão para a tabela `folha_lancamentos_apagadas` (com `deleted_at` e `deleted_by`) e saem de
     `folha_lancamentos`. Nada é apagado de vez.
   - A tabela `folha_historico` fica no banco, intacta.
2. Só depois publique o código do 692.

Para voltar ao 693 depois: publique o 693 e rode a atualização do banco (Perfil → Atualizar estrutura do banco). As
linhas de `folha_lancamentos_apagadas` não voltam sozinhas; se for preciso, copie-as de volta para `folha_lancamentos`
mantendo `deleted_at`, e elas reaparecem no 🕓 Histórico para restaurar.
