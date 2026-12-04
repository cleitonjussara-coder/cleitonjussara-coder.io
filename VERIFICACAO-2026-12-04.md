# Verificação virtual completa — 04/12/2026 (build 696 → 697)

Simulação no computador, com o banco de **dados fictícios** (8 contas `@exemplo.test`), API e app locais
(`api-local` + `app-8080`). Nada foi feito em produção nem com dados da equipe. Nada foi publicado.

Branch `claude/quirky-swanson-0f203c`, commit `1bb5cd4` (build 697): 3 defeitos corrigidos e o pré-commit consertado,
com testes. **Falta o seu "sim" para publicar.**

## 1. Resumo

| Item | Resultado |
|---|---|
| Testes do app (`npm test`) | 46/46 antes; **49/49** depois (3 testes novos) |
| Lint do app | 0 erros, 15 avisos (variáveis sem uso; nenhum esconde defeito) |
| Testes da API (PHPUnit) | **1.146 de 1.148 passaram, 2 pulados, 0 falhas** (12 min 17 s) |
| Erros de JavaScript no console, 4 perfis, todas as telas | **nenhum** |
| Estouro de largura a 360 px (detector da skill `testar-celular`) | **nenhum** em Início, Painel, Notas, Saldo, Arquivos, Equipe, Frota, Campo, Perfil e Ajuda |
| Lançar → editar → apagar nota (colaboradora) | ok: 123,456 → 150,789 gravado **exato** no servidor; exclusão vai para a lixeira (`deleted=1`) |
| Pagar pedido de repasse pela Fila de decisões (gestora) | ok |
| Restrições do contador | ok: Lançar, Frota e Notas voltam para o Início; Equipe e Arquivos só leitura |

**O que não foi exercitado na tela** (os dados fictícios não têm): registrar KM (nenhum veículo cadastrado), Atividade em
campo (ninguém com a opção ligada), Folha e Fechamento de mês. Esses quatro estão cobertos pelos testes automáticos
(`testar-frota-*`, `testar-campo-fila`, `testar-custo-folha`, `testar-fechamento-*`). Também ficaram de fora: câmera de
verdade, iPhone real e o envio em segundo plano (Background Sync), que vem desligado no navegador do painel.

## 2. Lista priorizada

Tipos: **E** = erro · **D** = desempenho · **A** = automação · **R** = risco com o tempo.
Esforço: P = pequeno, M = médio.

### Corrigido nesta branch (build 697), aguardando publicação

| # | Tipo | O quê | Prova |
|---|---|---|---|
| 1 | E | **Início mostrava "R$ 0,00 · Ainda não há lançamentos" logo após o primeiro login**, com as notas já recebidas ("Sincronizado: 0 enviados, 30 recebidos"). Depois de cada sincronização os valores do Início ficavam velhos até trocar de tela. Causa: o aviso de sincronização redesenhava Painel, Notas, Lixeira e Saldo, mas não o Início (tela principal desde o build 194). Também faltava no "Enviar agora" e na leitura do Drive (`app.js`). | Visto na tela (Ana: RDM R$ 0,00 com 26 notas carregadas). Depois da correção, na mesma situação: "RDM R$ 0,00 · R$ 1.667,00 adiantado · RDA R$ 94,51". Teste `scripts/testar-inicio-pos-sync.js` falhava antes e passa depois |
| 2 | E | **"Sincronizado: 0 enviados, 1 recebidos" voltava a cada ciclo** sem nada novo, por até 5 minutos após qualquer mudança. A marca do sync volta 5 min de propósito, e a mescla contava como "recebida" a mesma versão já guardada. Continua gravando no empate (regra de segurança mantida); só não conta (`db.js`). | 3 avisos iguais seguidos (gestora, após pagar o repasse). Depois: duas sincronizações seguidas contam 0. Teste `scripts/testar-sync-recebidos.js` |
| 3 | E | **No primeiro acesso de um aparelho a página recarregava sozinha** quando o service worker terminava de instalar. A recarga caiu no meio do meu login e apagou e-mail e senha. Em sinal fraco a instalação baixa o app inteiro (~2,9 MB) e a recarga chega com a pessoa digitando. Agora só recarrega quando já havia versão anterior (`index.html`). | Navegação cortada no meio do `login()` no teste. Depois: login concluído sem recarga. Teste `scripts/testar-sw-primeira-visita.js` |
| 4 | A | **O pré-commit (Husky + lint-staged) reprovava todo commit de `app.js`/`sw.js`, inclusive na pasta principal.** No ESLint 10, `--config` faz o caminho-base virar a raiz, e os padrões `js/*.js` e `sw.js` deixavam de casar: só valiam as regras gerais (~1.500 erros falsos como "`self` não definido"). Quem commitou depois de 02/12 passou por fora do lint sem saber. Tirado o `--config` (`lint-staged.config.mjs`). | Mesmo comando na pasta principal: código de saída 1. Sem `--config`: arquivos reais passam e um erro de propósito (`undefinedThing()`) continua sendo pego. Commit `1bb5cd4` passou pelo hook |

"Como usar": não muda (as correções não alteram a forma de usar).

### Para decidir (não mexi)

| # | Tipo | O quê | Prova | Esf. |
|---|---|---|---|---|
| 5 | D/R | **Resumo do fechamento faz uma consulta de duplicata por nota** (`FechamentoController::resumo` → `DuplicataNota::achar` dentro do laço). Cresce junto com o mês: na safra (~80 pessoas, ~2.000 notas/mês) seriam ~2.000 consultas por abertura. Proposta: buscar as candidatas do mês numa consulta só e comparar em memória. | Banco fictício (7 pessoas): **78 consultas**. Cópia com novembro multiplicado para **657 notas** (volume real de out/2026): **663 consultas, 671 ms** nesta máquina (a Locaweb é mais lenta) | M |
| 6 | D/R | **A Equipe faz 8 chamadas a cada abertura, sem reaproveitar**, e uma delas (`/notas?deleted=0`) traz as notas de **todos os anos** (para o saldo acumulado). Em 2027 e 2028 isso dobra e triplica. Proposta: o servidor devolver o saldo anterior já somado por pessoa, e guardar a lista por alguns minutos. | Lista das chamadas ao abrir a Equipe (contador): colaboradores, notas do ano, repasses do ano, **notas de todos os anos**, todos os repasses, folha, soma total, faturamento fora | M |
| 7 | D | **Primeira abertura baixa 38 arquivos, 2,84 MB (cerca de 816 KB comprimido)**, tudo de uma vez: `app.js` 770 KB, `index.html` 378 KB (315 KB são CSS dentro do HTML), `jsQR` 257 KB (o app também tem o ZXing), Ajuda 193 KB e Documentos 108 KB (piloto só da gestão), Frota, Excel, recorte, editor. Proposta: carregar Ajuda, Documentos, Excel, jsQR e Frota só quando abrir a tela. Ganho estimado: ~30% no primeiro acesso | `performance.getEntriesByType('resource')`: 38 recursos, 2.836.253 bytes; `gzip -c … \| wc -c` = 815.557 | M |
| 8 | D | **Login da gestão dispara cerca de 15 chamadas ao mesmo tempo** (notas, repasses, fechamento, avisos, sino, domínio, me…). No servidor local, que atende uma por vez, o login da gestora levou 9,3 s (5,7 s para a colaboradora). Na Locaweb elas correm em paralelo, então o número real é menor, mas o limite do nginx (~50 simultâneas por IP, teste de carga de 03/10) fica mais perto quando várias pessoas abrem o app no mesmo Wi-Fi. Proposta: um `/inicio` que devolva os números do topo numa chamada só. | Tempos de rede do login da gestora | M |
| 9 | E | **"Estou sem a nota agora — preencher e anexar depois" não deixa salvar sem anexo.** A pessoa preenche tudo e recebe "Anexe a foto ou o arquivo da nota antes de salvar". O texto promete o que a regra (anexo obrigatório) não permite. Proposta de texto: "Preencher os dados primeiro (a foto é pedida no fim)". **Muda a tela: mostro a imagem antes** | Aviso capturado ao salvar pelo caminho "anexar depois" | P |
| 10 | R | **O app não pede armazenamento persistente** (`navigator.storage.persist()` não existe no código). Notas e fotos ainda não enviadas ficam no espaço "descartável" do navegador: o Android pode limpá-lo com o celular cheio, e o Safari do iPhone apaga dados de site **não instalado** após 7 dias sem uso. Proposta: pedir a persistência no login e mostrar no Perfil se foi concedida. No Firefox do computador isso abre uma pergunta, por isso fica para decidir | Busca no código: nenhuma ocorrência de `storage.persist`/`storage.estimate` | P |
| 11 | E | Tela de login mostra "Versão v4", sem o número da publicação. Para suporte ("qual versão está aí?") o útil é "v4 · 697", como já aparece no Perfil | `app.js:2905` e `:2920` | P |
| 12 | E | Ainda abertos da verificação de 30/11, conferidos hoje no código: colaborador troca o próprio CPF (`ColaboradorController.php:103`, defeito 6) e holerite aceita envio repetido, sem conferir o arquivo (`Documentos/Http/FolhaController.php`, defeito 8). Os demais (7, 9 a 15) seguem como estavam | Leitura do código atual | P |

### Automações para ganhar agilidade

| # | Automação | Por quê | Esf. |
|---|---|---|---|
| A1 | **Script `ambiente-local`**: copia o `.env` sem segredos, o banco fictício e as fotos, roda `migrate`, sobe API e app; e o inverso para apagar tudo | Montar o ambiente desta verificação levou ~25 min (Composer no OneDrive é lento, e a junção de `node_modules` confunde o ESLint) | P |
| A2 | **Teste que conta consultas** nos endpoints pesados (fechamento, Equipe, Arquivos), reprovando se passar de um teto | Pega o próximo N+1 antes de publicar; o item 5 passaria despercebido | P |
| A3 | **Teto de tamanho do app no CI**: avisar quando `app.js` ou o primeiro carregamento crescer mais que X% | O app cresce a cada build e ninguém vê | P |
| A4 | **PHPUnit em paralelo** (paratest) no `publicar.sh` | Hoje 12 min por publicação, e cresce com os testes | P/M |
| A5 | Da verificação de 30/11, continuam valendo: alerta externo quando um agendamento parar, lembrete diário de documento sem assinatura e pedido parado, teste semanal de abrir o backup, resumo semanal de pendências | — | P/M |

### Riscos com o tempo

| # | Risco | Quando aparece | O que fazer |
|---|---|---|---|
| R1 | Fechamento e Equipe ficam lentos (itens 5 e 6) | Safra com ~80 pessoas; virada para 2027 (a Equipe passa a baixar dois anos) | Itens 5 e 6 antes da safra |
| R2 | Aparelho novo de gestor baixa o ano inteiro da equipe no primeiro login: ~600 KB para ~760 notas medido; projeção de ~6 MB em dezembro com o volume de outubro (640 notas/mês) | Troca de celular no fim do ano, em 4G fraco | Baixar só o mês aberto e o resto em segundo plano |
| R3 | Perda da fila offline com fotos (item 10) | Celular cheio (Android) ou iPhone usando pelo Safari sem instalar | Item 10 e orientar a instalar o app no iPhone |
| R4 | Pré-commit quebrado deixava lint passar em branco (item 4) | Já acontecia desde 02/12 | Publicar o 697 (o conserto vale para todo commit novo) |
| R5 | SSH da Locaweb expira a cada 3 h: o `publicar.sh` cai no SFTP e **não roda migração** | Toda publicação que mexe no banco | Conferir "Atualizar estrutura do banco" no Perfil do admin depois de publicar API com migração |
| R6 | Espaço: fotos cresciam ~0,8 MB/dia em outubro; na safra, ~3 vezes. O plano é ilimitado e o alerta está em 20 GB | 2027 | Já monitorado (cron 04:10). Sem ação agora |
| R7 | Virada de ano | 01/01/2027 | **Sem achado**: nenhum ano fixo no código (busca por 2026–2029 em app/gestor/fechamento/API), saldo entre anos já tratado. Conferir a tela no dia 02/01 |
| R8 | Testes de PHP: 12 min hoje, crescendo | Cada publicação | A4 |

## 3. Desempenho medido

**Servidor** (banco fictício, gestora; `scratchpad/contar-consultas.php`):

| Endpoint | Consultas | Tempo |
|---|---|---|
| `/notas?ano=2026` | 1 | 42 ms (101 KB) |
| `/fechamento/resumo` (nov) | **78** | 51 ms |
| `/arquivos/resumo?ano=2026` | 20 | 34 ms |
| `/admin/saude` | 6 | 300 ms (mede o disco) |
| demais (me, repasses, sino, busca, frota, campo, folha) | 0–6 | ≤ 46 ms |

Com novembro em 657 notas (cópia descartável): `/fechamento/resumo` 663 consultas / 671 ms; `/notas?ano=2026` 217 ms
/ 595 KB; `/arquivos/resumo` 22 consultas / 21 ms (não cresce).

**App** (navegador, 8.000 notas simuladas na memória): Início 100–140 ms por desenho (1,6 s só na primeira vez),
Painel 71 ms, Lista de notas 96 ms, Saldo 7 ms, duplicatas 10 ms. Aceitável; a correção 1 redesenha o Início depois de
cada sincronização, e isso cabe nesse custo.

**Banco e fotos** (Perfil do admin, local): banco 0,7 MB com 135 lançamentos, fotos 5 MB. Na produção, a última medida
registrada (01/10/2026) era banco 0,5 MB e fotos 33,7 MB.

## 4. Como foi feito

1. Ambiente: `api/.env` copiado da pasta principal **sem** RESEND, GOOGLE, ANTHROPIC, OPENAI, SUPABASE, MAIL_MAILER e
   DB_DATABASE, mais `MAIL_MAILER=log`; banco e fotos fictícios copiados; `migrate` ("Nothing to migrate").
2. Perfis: Ana (colaboradora), Eva (colaboradora, aparelho compartilhado), Gestora, Admin e Contador, a 360 × 780 px,
   com detector de estouro e captura de erros do console em cada tela.
3. Testes: `npm test`, `npm run lint` e PHPUnit com `--configuration phpunit.xml`. O PHPUnit rodou na pasta principal,
   no mesmo commit `bde6adc` e sem alterações: o `vendor` da worktree só terminou de instalar depois.
4. Hipótese descartada: suspeitei que, num aparelho compartilhado, a segunda conta herdasse a marca de sincronização da
   primeira e não recebesse as notas antigas. A Eva entrou depois da Ana e recebeu as 23 notas. Não é defeito.
