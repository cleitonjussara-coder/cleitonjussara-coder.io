# Verificação virtual completa — 04/12/2026 (build 696 → 697)

Simulação no computador, com o banco de **dados fictícios** (8 contas `@exemplo.test`), API e app locais
(`api-local` + `app-8080`). Nada foi feito em produção nem com dados da equipe. Nada foi publicado.

Commit `1bb5cd4` (build 697): 3 defeitos corrigidos e o pré-commit consertado, com testes. **Publicado em 04/12/2026
(homologação e produção, só o app) com o seu "sim"; `main` no GitHub em `a707877`.**

Depois, a seu pedido, **simulações repetidas** das melhorias de desempenho (seção 5): protótipos na branch
`claude/simulacoes-desempenho`, com resultado provado igual ao de hoje. **Não publicados.**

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

### Corrigido no build 697 (em produção desde 04/12/2026)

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
| 9 | E | **Feito no build 704** (texto novo, regra do anexo igual). **"Estou sem a nota agora — preencher e anexar depois" não deixa salvar sem anexo.** A pessoa preenche tudo e recebe "Anexe a foto ou o arquivo da nota antes de salvar". O texto promete o que a regra (anexo obrigatório) não permite. Proposta de texto: "Preencher os dados primeiro (a foto é pedida no fim)". **Muda a tela: mostro a imagem antes** | Aviso capturado ao salvar pelo caminho "anexar depois" | P |
| 10 | R | **Feito no build 704** (pede no login; Perfil mostra 🔒 ou ⚠️). **O app não pede armazenamento persistente** (`navigator.storage.persist()` não existe no código). Notas e fotos ainda não enviadas ficam no espaço "descartável" do navegador: o Android pode limpá-lo com o celular cheio, e o Safari do iPhone apaga dados de site **não instalado** após 7 dias sem uso. Proposta: pedir a persistência no login e mostrar no Perfil se foi concedida. No Firefox do computador isso abre uma pergunta, por isso fica para decidir | Busca no código: nenhuma ocorrência de `storage.persist`/`storage.estimate` | P |
| 11 | E | **Feito no build 704** ("Versão v4 · 704"). Tela de login mostra "Versão v4", sem o número da publicação. Para suporte ("qual versão está aí?") o útil é "v4 · 697", como já aparece no Perfil | `app.js:2905` e `:2920` | P |
| 12 | E | Defeitos abertos da verificação de 30/11 (6 a 15): **corrigidos no build 703**, ver seção 6 | Seção 6 | P |

### Automações para ganhar agilidade

| # | Automação | Por quê | Esf. |
|---|---|---|---|
| A1 | **Feito no build 706** (seção 8). **Script `ambiente-local`**: copia o `.env` sem segredos, o banco fictício e as fotos, roda `migrate`, sobe API e app; e o inverso para apagar tudo | Montar o ambiente desta verificação levou ~25 min (Composer no OneDrive é lento, e a junção de `node_modules` confunde o ESLint) | P |
| A2 | **Feito no build 706** (seção 8). **Teste que conta consultas** nos endpoints pesados (fechamento, Equipe, Arquivos), reprovando se passar de um teto | Pega o próximo N+1 antes de publicar; o item 5 passaria despercebido | P |
| A3 | **Feito no build 706** (seção 8). **Teto de tamanho do app no CI**: avisar quando `app.js` ou o primeiro carregamento crescer mais que X% | O app cresce a cada build e ninguém vê | P |
| A4 | **Feito no build 706** (seção 8). **PHPUnit em paralelo** (paratest) no `publicar.sh` | Hoje 12 min por publicação, e cresce com os testes | P/M |
| A5 | **Feito no build 706** (seção 8). Da verificação de 30/11, continuam valendo: alerta externo quando um agendamento parar, lembrete diário de documento sem assinatura e pedido parado, teste semanal de abrir o backup, resumo semanal de pendências | — | P/M |

### Riscos com o tempo

| # | Risco | Quando aparece | O que fazer |
|---|---|---|---|
| R1 | Fechamento e Equipe ficam lentos (itens 5 e 6) | Safra com ~80 pessoas; virada para 2027 (a Equipe passa a baixar dois anos) | Itens 5 e 6 antes da safra |
| R2 | **Feito no build 705** (seção 7). Aparelho novo de gestor baixa o ano inteiro da equipe no primeiro login: ~600 KB para ~760 notas medido; projeção de ~6 MB em dezembro com o volume de outubro (640 notas/mês) | Troca de celular no fim do ano, em 4G fraco | Baixar só o mês aberto e o resto em segundo plano |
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

## 5. Simulações repetidas das melhorias (04/12/2026, à tarde)

Pedido do Cleiton: "várias simulações e testes simulados para ter precisão das melhorias". Cada número abaixo é a
**mediana de 15 repetições** (10 na abertura em 3G), com mínimo e máximo, medidos com a máquina sem outra tarefa.
Os bancos são cópias descartáveis do fictício, geradas com semente fixa (`scripts/simulacao/`, ver o LEIA-ME):

| Volume | Pessoas | Notas por mês | Notas guardadas |
|---|---|---|---|
| Fictício | 5 | ~70 | 118 |
| Outubro/2026 (volume real do mês) | 26 | 650 | 7.800 (1 ano) / 15.600 (2 anos) |
| Safra (~80 pessoas) | 80 | 2.000 | 24.000 (1 ano) / 48.000 (2 anos) |

Tempos do **servidor** nesta máquina; a Locaweb é mais lenta, então os valores absolutos lá serão maiores. A proporção
entre antes e depois é a medida confiável. Bytes = JSON sem compressão.

### 5.1 Resumo do fechamento (item 5): protótipo pronto, 29× a 76× mais rápido

`DuplicataNota::acharVarias()` busca as candidatas do mês inteiro em poucas consultas e aplica **as mesmas regras**
(o código de comparação é o mesmo, compartilhado com `achar()`).

| Volume | Antes (mediana · mín–máx) | Depois | Consultas | Ganho |
|---|---|---|---|---|
| Fictício | 39 ms · 35–54 | 25 ms · 24–26 | 78 → 7 | 1,6× |
| Outubro/2026 | **5,7 s** · 5,0–8,6 | **0,20 s** · 0,19–0,30 | 655 → 8 | **29×** |
| Safra | **54,8 s** · 50,6–65,7 | **0,72 s** · 0,64–0,88 | 2.005 → 10 | **76×** |

**Resultado igual, provado três vezes:**
1. A resposta inteira do resumo tem o **mesmo md5** antes e depois, nos 3 volumes.
2. `achar()` nota a nota e `acharVarias()` devolvem a mesma nota e o mesmo motivo em **31.918 de 31.918** notas
   (118 + 7.800 + 24.000; 1.292 duplicatas achadas).
3. Teste `DuplicataLoteTest`, que cobre cada regra (chave, NFS-e, número com zeros, dia + valor, número diferente
   separa, pedágio em outro dia, fornecedor diferente, outro mês, lixeira) e limita o resumo a menos de 20 consultas.

Descoberta: o custo de hoje cresce com o mês **e** com tudo o que já está guardado, porque cada consulta varre a tabela
de notas inteira. Com 650 notas por mês, o mesmo mês levava 0,67 s com 800 notas no banco e 5,7 s com 7.800. Ou seja,
**piora sozinho a cada ano**. Na safra (55 s) passaria do tempo-limite do PHP e o resumo não abriria.

### 5.2 Equipe (item 6): protótipo pronto, −32% a −54% no tempo e −28% a −40% nos dados

A Equipe baixa o ano aberto e, ao mesmo tempo, o histórico de todos os anos, que repete o ano aberto. Agora o
histórico vem **sem o ano aberto** (`sem_ano=`, filtro novo em `/notas` e `/repasses`) e o app junta com o ano que já
baixou. Se o app novo falar com a API antiga, ele descarta o ano repetido: nada é somado duas vezes.

| Volume e ano aberto | Antes | Depois | Dados por abertura |
|---|---|---|---|
| Outubro/2026, 2026 | 2,9 s · 2,3–5,8 | **1,3 s** · 1,2–2,1 (−54%) | 5,4 → 3,2 MB (−40%) |
| Safra, 2026 | 7,7 s · 7,3–8,5 | **3,9 s** · 3,8–4,2 (−49%) | 16,5 → 9,9 MB (−40%) |
| Outubro, em 2027 (2 anos) | 2,8 s · 2,6–4,0 | **1,8 s** · 1,7–2,0 (−34%) | 7,5 → 5,4 MB (−28%) |
| Safra, em 2027 (2 anos) | 8,1 s · 7,8–10,9 | **5,5 s** · 5,3–7,8 (−32%) | 23,0 → 16,5 MB (−28%) |

**Resultado igual:** o histórico montado tem os **mesmos registros com os mesmos valores** em todos os casos (até 48.000
notas e 3.840 repasses), inclusive ao olhar 2026 com 2027 já existindo (`equivalencia-equipe.php`). Testes:
`testar-equipe-historico.js` (roda o trecho real do `gestor.js`, com API nova e antiga) e `ListaSemAnoTest`.

O ganho cai com os anos porque os anos anteriores continuam vindo inteiros. O passo seguinte, que ainda **não** foi
feito, é o servidor mandar o saldo anterior já somado por pessoa: aí o histórico sai quase todo.

### 5.3 Primeira abertura do app (item 7): feito no build 699, −20% medido

**Resultado do build 699** (mesma rede de 3G simulado, 10 aberturas de cada, alternadas com o 698 exportado do git):

| | Scripts na abertura | JS baixado (comprimido) | Até a tela de login pronta (mediana · mín–máx) |
|---|---|---|---|
| Build 698 | 35 | 749 KB | **6,9 s** · 6,5–8,4 |
| Build 699 | 29 | 561 KB | **5,6 s** · 5,1–6,4 (−1,4 s, **−20%**) |

Saíram da abertura e carregam quando a tela precisa: Ajuda, jsQR (leitor de QR), Documentos, Excel e Painel/Planilha da
Frota. O service worker continua guardando todos (sem internet funciona como antes). Ficaram na abertura o `gestor.js`
(o Painel de todos usa funções dele) e os módulos pequenos só da gestão (Fechamento, Revisão, Rastreio etc., ~36 KB),
que têm muitos pontos de uso e risco alto para pouco ganho. Conferido na tela com colaboradora, gestora e contador:
Ajuda, Documentos, todas as abas da Frota, botão Histórico dos veículos, Excel anual e da equipe, leitor de QR, sem erro
no console. Teste `testar-abertura-modulos.js`.

**Medição anterior (o teto, com os 13 arquivos fora):**

Servidor local com compressão e rede de 3G simulada (200 KB/s, 300 ms por arquivo), sem cache e sem service worker,
10 aberturas de cada, alternadas:

| | Arquivos | Até a tela de login pronta (mediana · mín–máx) |
|---|---|---|
| Hoje | 38 | **7,7 s** · 6,6–8,0 |
| Sem os 13 arquivos que a abertura não usa | 27 | **5,2 s** · 4,6–5,2 (−33%) |

Os 13: Ajuda, jsQR, Documentos, Excel, `gestor.js`, Fechamento, Custo da folha, Ajuste do faturamento, Repasses da
equipe, Rastreio, Revisão, Painel e Planilha da Frota (cerca de 290 KB comprimidos). Isso é o **teto** do ganho: no
app real esses arquivos teriam de carregar quando a pessoa abre a tela correspondente, com uma espera curta só nessa
hora. Implementar mexe na abertura de várias telas, por isso vem depois e com teste em celular.

### 5.4 Início da gestão numa chamada (item 8): feito no build 700

O Início da gestão (aviso de quem passou de R$ 1.500 e cartão do C.V. acabando) baixava, a cada 60 s com a tela aberta,
**todas as notas de todos os anos, uma a uma**, mais todos os repasses, só para somar. Agora é uma chamada,
`GET /gestao/historico`, com as notas já somadas por pessoa, tipo, ano, mês e pagamento (os únicos campos que a conta
lê) e os repasses inteiros. Quem tem nota com mais de 2 casas decimais vem nota a nota, na ordem de sempre: com notas
assim, somar antes mudava o arredondamento final em 2,4% dos números (1 centavo), e a regra é somas idênticas. Servidor
antigo: o app volta sozinho às duas listas.

Mediana de 15 medições alternadas (servidor desta máquina), bancos com notas de 3 casas em 2 pessoas:

| Volume | Hoje (2 chamadas) | Chamada única | Dados |
|---|---|---|---|
| Fictício | 20 ms | 10 ms | 29 → 14 KB |
| Outubro/2026 | 636 ms · 554–1.120 | **273 ms** · 197–392 (−57%) | 1,7 → 0,66 MB |
| Safra | 2,95 s · 2,0–8,1 | **1,07 s** · 0,73–2,3 (−64%) | 5,1 → 1,9 MB |
| Safra em 2027 | 6,2 s · 4,8–9,7 | **2,2 s** · 1,7–2,7 (−64%) | 10,3 → 3,8 MB |
| Pior caso (todos com 3 casas) | 2,4 s | 2,6 s (+10%) | igual |

**Resultado igual ao centavo:** as contas reais do app (saldo devedor total, RDM e RDA, nos dois regimes; gasto do
bolso; cartão e saldos do C.V.) rodadas com as notas uma a uma e com as somas deram **0 números diferentes** em todos os
volumes (até 53.760 números comparados) e as mesmas pessoas acima do limite. Na tela, o aviso de outubro, novembro e
dezembro e o cartão do C.V. saíram idênticos. Testes: `testar-gestao-historico.js` e `GestaoHistoricoTest`.

### 5.5 Primeiro login da gestão (build 701): 14,0 s → 8,2 s

Num aparelho novo, a gestão baixa o ano inteiro da equipe. Medido no volume de outubro/2026 (7.800 notas), os dois
custos grandes eram o servidor montando o JSON e o aparelho gravando nota por nota:

1. **Servidor:** `/notas` montava um objeto Eloquent por nota (cada data virava Carbon). `App\Support\ListaRapida` monta
   o mesmo JSON direto das linhas do banco, usando os casts do próprio modelo; se encontrar algo que não sabe fazer
   igual, devolve para o Eloquent. Isso aconteceu com o repasse, que tem um campo calculado: ele continua pelo caminho
   de antes.
2. **Aparelho:** a mescla abria duas transações por nota. Agora grava em lotes de 500 por transação, com a mesma regra
   (`_decidirMescla`), cada nota lida depois da anterior gravada, e o lote só conta como feito quando a gravação termina.

| Medida (mediana · mín–máx) | Antes | Depois |
|---|---|---|
| `/notas?ano=2026` no servidor, outubro/2026 (15×) | 2,36 s · 2,0–3,3 | **0,23 s** · 0,20–0,38 (10×) |
| `/notas?ano=2026` no servidor, safra, 24.000 notas (15×) | 8,6 s · 6,7–10,6 | **0,79 s** · 0,69–1,06 (11×) |
| Baixar e gravar o ano no aparelho, outubro/2026 (5×) | 9,7 s · 8,2–12,7 | **3,5 s** · 2,9–4,2 (−64%) |
| … só a gravação no aparelho | 5,6 s | **2,1 s** |
| Primeiro login completo da gestora (1×, ponta a ponta) | 14,0 s | **8,2 s** |

**Resultado igual:**
- 22 de 22 respostas de `/notas` e `/repasses` **iguais byte a byte**, nos pedidos que o app faz, como gestora e como
  colaboradora, nos 3 volumes (`equivalencia-lista.php`).
- No navegador, as **7.800 de 7.800 notas** gravadas no aparelho ficaram exatamente como a regra manda.
- Testes: `ListaRapidaTest` (nulos, data gravada com hora, valor com 3 casas, campos escolhidos, lista vazia, byte a
  byte), `testar-sync-conflito.js` (fila com edição, conflito, 409/410; o simulador de banco agora avisa quando a
  transação termina, como o navegador) e `testar-sync-recebidos.js`.

Rede: os arquivos do app saem comprimidos (gzip) do nginx da Locaweb; as respostas da API, não (feito no build 702,
abaixo).

### 5.6 Respostas da API com gzip (build 702)

Middleware `ComprimirJson`: JSON de 1 KB para cima, só quando o pedido aceita gzip; arquivos (foto, ZIP, planilha) e o
que já vier comprimido passam intactos; todo JSON ganha `Vary: Accept-Encoding` (o `Origin` do CORS continua). O
`.user.ini` fixa `zlib.output_compression = Off` para não haver compressão dupla. O app não muda: o navegador
descomprime sozinho.

Mediana de 15 medições alternadas, com e sem gzip (`medir-gzip.php`); o tempo em 3G é **calculado** (bytes ÷ 200 KB/s):

| Resposta | Outubro/2026: sem → com | Safra: sem → com | Custo extra no servidor |
|---|---|---|---|
| Ano da equipe (`/notas?ano=2026`) | 6,3 MB → **0,6 MB** | 19,5 MB → **2,0 MB** | +68 ms · +256 ms |
| Histórico da Equipe | 1,8 MB → **0,27 MB** | 5,5 MB → **0,9 MB** | +31 ms · +149 ms |
| Início da gestão | 0,66 MB → **0,06 MB** | 1,9 MB → **0,19 MB** | +12 ms · +8 ms |
| Resumo do fechamento | 82 KB → **8 KB** | 224 KB → **23 KB** | +8 ms · +26 ms |
| Ano da equipe em 3G (calculado) | 32 s → **3 s** | 100 s → **10 s** | |

**Conteúdo igual:** 15 de 15 respostas idênticas depois de descomprimir. Pela rede local, `curl` com e sem gzip:
6.627.382 → 619.312 bytes, CORS preservado. No app, o primeiro login da gestora com a API comprimindo sincronizou as
7.800 notas sem erro. Teste `ComprimirJsonTest` (igual byte a byte, quem não aceita gzip, `q=0`, resposta pequena,
`Vary` com `Origin`).

### 5.4.1 Login da gestão: medição anterior

Conjunto de chamadas do primeiro login da gestão num aparelho novo (o ano inteiro da equipe e o histórico):

| Volume | Tempo no servidor | Dados |
|---|---|---|
| Fictício | 44 ms | 0,1 MB |
| Outubro/2026 | 2,8 s · 2,7–3,3 | 8,5 MB |
| Safra | 9,9 s · 8,7–12,8 | 26,0 MB |

Sem protótipo ainda. A ideia é um `/inicio` que devolva só os números do topo, deixando o ano inteiro para depois.

### 5.5 Situação dos protótipos

Branch `claude/simulacoes-desempenho`, commit `2c54e3f`, **sem número de build e sem publicar**. A API e o app mudam
juntos (`gestor.js`), mas o app novo funciona com a API antiga. Testes: 107 do PHPUnit ligados a duplicata, fechamento,
notas e repasses, mais os 3 novos; 50/50 do app; lint limpo.

## 6. Defeitos abertos da verificação de 30/11 — corrigidos no build 703

Conferidos de novo no código (todos seguiam abertos; Documentos está ligado para todos em produção desde o 676). Decisões
do Cleiton nos itens de regra: 6, 10, 11 e 15, todas na opção recomendada.

| # | Defeito | Correção | Prova |
|---|---|---|---|
| 6 | Colaborador trocava o próprio CPF (que valida a assinatura) | Grava **uma vez**; depois só gestor/admin trocam, e a troca fica no histórico com os 3 últimos dígitos | `CpfGravaUmaVezTest` (4) |
| 7 | Pedido recusado reaberto pelo reenvio da fila | Reenvio do colaborador sobre pedido recusado responde 200 **sem gravar** (a fila esvazia, o aparelho recebe a versão recusada) | `PedidoRecusadoEPagamentoTest` |
| 8 | Holerite aceitava o mesmo arquivo duas vezes (dois pedidos de assinatura) | Mesmo arquivo (sha256) para a mesma pessoa, categoria e mês devolve o envio que já existe; trava contra toque duplo; nada gravado antes de conferir. Cancelado não conta | `FolhaPagamentoTest` (2 novos) |
| 9 | "Código enviado" mesmo com o e-mail falhando | E-mail que não sai → 503 com "Não conseguimos enviar o código por e-mail agora…", e o código criado deixa de valer; a tela de Documentos mostra a frase | `AssinaturaAppTest`, `testar-documentos-rede.js` |
| 10 | Excluir colaborador deixava holerite órfão | Quem tem holerite/documento na pasta não é excluído (423, sugere desativar). O "custo órfão" não existe mais: o custo da folha deixou de ser por pessoa com a folha por linhas (03/12) | `FolhaMesFechadoEExclusaoTest` |
| 11 | Folha mudava em mês fechado | Criar, alterar (mês de antes e de depois), apagar e restaurar linha da folha em mês fechado → 423, como notas e repasses. O histórico já existia desde o 693 | `FolhaMesFechadoEExclusaoTest` |
| 12 | Banco do aparelho confirmava gravação antes de concluir | Toda gravação (`_tx` em modo de escrita) só confirma no fim da transação; transação abortada (aparelho cheio) vira erro, não "Nota salva!" | `testar-db-gravacao.js` + uso na tela (lançar, sincronizar, editar, apagar) |
| 13 | Documentos sem tempo-limite ("Assinando…" preso) | 30 s por pedido, 2 min para envio de arquivo/assinatura, com aviso de conexão lenta | `testar-documentos-rede.js` |
| 14 | Puxar para atualizar reiniciava Documentos | O gesto respeita a mesma regra da atualização automática (Documentos, folha, revisão, formulários) | código (`_momentoBomParaRecarregar`) |
| 15 | Pagamento direto encerrava pedido de outro tipo; apagar o pagamento não reabria | Só encerra pedido do **mesmo tipo**; apagar o pagamento reabre o pedido, desfazer encerra de novo | `PedidoRecusadoEPagamentoTest` |

Três testes antigos confirmavam o comportamento com defeito (mesmo PDF virando 3 documentos; e-mail falho respondendo
"204 enviado") e foram ajustados. "Como usar" atualizado (CPF uma vez, folha no fechamento, exclusão com documentos,
pagamento direto por tipo). Testes: PHPUnit 1.170/1.172 (2 pulados), app 54/54, lint limpo.

## 7. Build 705 (05/12/2026): primeiro login de aparelho novo e "too many SQL variables"

### 7.1 R2: mês aberto primeiro, o resto do ano em segundo plano

Antes, o primeiro sync de um aparelho novo pedia o **ano inteiro** da equipe (e, em janeiro, também o ano anterior
inteiro, por causa do saldo acumulado) antes de mostrar os números. Agora pede o **mês atual e o anterior**, os
repasses e as notas da própria pessoa; o resto vem em segundo plano, fora da rodada de sync (o envio de notas não
espera). Cada ano só fica marcado como baixado quando chega inteiro; se o sinal cair, o sync seguinte retoma. O
aparelho novo também deixou de refazer a "revisão completa" no 2º sync (baixava o ano inteiro de novo).

Medição: `scripts/simulacao/medir-primeiro-sync.php`, banco fictício com volume de outubro (26 pessoas, 650
notas/mês, 7.800 notas no ano), como a gestora, gzip ligado, N=15 alternado. 3G **calculado** (200 KB/s + 300 ms
por pedido).

| Quando | Antes | Depois |
|---|---|---|
| Dezembro/2026 | 3 pedidos · 7.800 notas · **629 KB** · servidor 316–421 ms · 3G calc. **4,0 s** | 4 pedidos · 1.300 notas · **127 KB** · servidor 146–192 ms · 3G calc. **1,8 s** |
| 02/01/2027 | 4 pedidos · 7.800 notas · **629 KB** · servidor 343 ms · 3G calc. **4,3 s** | 4 pedidos · 650 notas · **75 KB** · servidor 159 ms · 3G calc. **1,6 s** |

Resultado igual: depois do segundo plano, faltam **0 notas** do conjunto de antes (nas duas datas). Na tela (app
local + API local, gestora fictícia): números com o mês aberto em 10,4 s neste servidor local, que atende um pedido
por vez; ano completo em 14,5 s, com os totais refeitos sozinhos; 7.800 notas no aparelho no fim; sem erro no
console. Teste: `scripts/testar-primeiro-sync-mes.js` (12 casos, inclusive janeiro, sinal caindo e ano pedido em dobro).

### 7.2 "too many SQL variables"

Último registro em produção: **29/11/2026** (conferido, lista de notas do mês numa consulta só; o SQLite da Locaweb
aceita no máximo 999 itens). Corrigido no build 681 (lotes de 500); **nenhum caso de 30/11 a 05/12** nos logs.
Revisão das consultas com lista: todas as de notas já têm teto (200 ou 500) ou lotes, menos o carimbo do aviso de
"nota em mês fechado" (`FechamentoMes`), que agora também vai em lotes de 500.

### 7.3 Achados à parte (não mexi)

- `publicar.sh`: a conferência da API só olhava `app/`, `routes/` e `config/`; no 704 a mudança estava só em
  `resources/` e o 1º envio ao teste deu "✔" sem subir. **Corrigido** (c634bd4) e reenviado.
- Log de produção, 03/12 22:48: `Command "backup:rodar" is not defined` e o e-mail de alerta falhou por quebra de
  linha no assunto (`The \n is not allowed in the subject field`).
- `laravel.log` de produção, 04/12 20:24: `array_merge(): Argument #2 must be of type array, int given` ao montar o
  logger (mesmo erro de 28/10).
- `FechamentoRelatorioTest::test_planilha_rdm_rda_sem_a_nota_com_aviso_e_depois_de_conferida_com_ela` derruba o PHP
  quando o arquivo roda **sozinho**; na bateria completa passa. Já era assim antes do 705.

## 8. Build 706 (05/12/2026): as cinco automações

Cada uma foi testada e simulada várias vezes; o que foi medido está abaixo.

### 8.1 A4 — testes do servidor em lotes paralelos

`scripts/phpunit-paralelo.js` (usado pelo `publicar.sh` e pelo CI do GitHub): divide os arquivos de teste em lotes
pelo tempo da rodada anterior, cada lote num processo PHP com a sua pasta temporária e banco em memória; arquivo
pesado demais (o `SaldoAnteriorTest`, 210 s sozinho) é dividido pelos seus testes. `PHPUNIT_SEQUENCIAL=1` volta
ao jeito antigo. Para não haver choque entre lotes, o `TestCase` passou a usar a pasta do lote também quando o
teste recria o app (os de Documentos gravavam todos na mesma pasta — 9 falhas na 1ª rodada, todas corrigidas).

| Rodada (1.198 testes) | Tempo | Resultado |
|---|---|---|
| Processo único (antes), 2 vezes | 341 s · 336 s | todos passaram |
| 6 lotes (1ª, antes de dividir o arquivo pesado) | 211 s | todos passaram |
| 6 · 4 · 7 · 6 · 5 lotes | 211 · 209 · 192 · 196 · 195 s | todos passaram, nas 5 |

**~40% mais rápido** (336–341 s → 192–211 s), **0 falha intermitente em 7 rodadas completas**. A máquina satura
a partir de 4 lotes, por isso 4 é o padrão. Achado no caminho: `FechamentoRelatorioTest` derrubava o PHP rodando
sozinho por falta de memória (128 MB do PHP local); os testes agora rodam com 512 MB, o mesmo da produção.

### 8.2 A2 — teste que conta consultas por tela

`api/tests/Feature/ConsultasPorTelaTest.php`: 9 rotas pesadas (fechamento, resumo do fechamento, Início da gestão,
notas, Equipe, repasses, Arquivos, Soma total, folha) rodam com poucas notas e com 8x mais. Reprova se o número de
consultas crescer com as notas (N+1) ou passar do teto da rota (medido + folga). **Prova:** com o
`FechamentoController` de antes do conserto de 04/12 colocado de volta por um instante, o teste reprovou
(23 → 143 consultas); com o atual, passa (7 → 6).

### 8.3 A3 — teto de tamanho do app

`scripts/testar-tamanho-app.js` (roda no CI e no `publicar.sh`): `app.js` 228,6 KB, `index.html` 62,9 KB e
primeira abertura 624,9 KB (gzip) gravados em `scripts/tamanho-app-base.json`. Passou de +10%, reprova; +5%, avisa;
crescimento de propósito: `--atualizar` e commit da base. **Prova:** com o `app.js` inchado de propósito, reprovou
(+52,7%).

### 8.4 A1 — ambiente local em um comando

`bash scripts/ambiente-local.sh montar [--volume] | desmontar | situacao`: `.env` da pasta principal sem segredo
nenhum (Resend, Google, Anthropic, OpenAI, Supabase, push) com `MAIL_MAILER=log`; cópia do banco fictício (ou o de
volume: 26 pessoas, 7.800 notas) e das fotos numa pasta temporária fora do OneDrive; migrações na cópia.
**Medido:** 4 s para montar (antes ~25 min à mão), nas duas formas; API local respondeu, login da gestora fictícia
funcionou; desmontar apaga tudo e recusa apagar um `.env` que não foi o script que criou.

### 8.5 A5 — alertas, lembretes, teste do backup e resumo

- **Registro das tarefas** (`App\Support\Agendamentos`, `storage/app/agendamentos.json`, sem migração): cada tarefa
  agendada anota quando terminou e o código de saída. O painel de saúde acusa tarefa **parada** (já rodou e passou
  do limite) ou que **falhou**; tarefa que nunca rodou não acusa nada. Provado com o artisan em processo separado.
- **Alerta de fora** (`.github/workflows/monitor.yml` + `GET /api/saude/externa`, sem login, só "ok" e frases sem
  dado de pessoa): de 6 em 6 h; falha — e o GitHub manda e-mail — se a API não responder (pega também o domínio
  vencido de 01/12) ou acusar backup atrasado, tarefa parada ou fila parada.
- **`lembretes:diarios`** (07:40): push só para a gestão quando há pedido de repasse ou documento sem assinatura
  parado há mais de 2 dias; nada parado, nada enviado; uma vez por dia.
- **`backup:testar`** (domingo 05:10): abre o backup do banco mais novo numa cópia temporária, `integrity_check` e
  contagens contra o banco em uso; falha → e-mail de alerta. Só lê.
- **`resumo:semanal`** (segunda 07:50): e-mail para gestor e admin ativos com as pendências (cadastros, pedidos,
  notas em mês fechado, notas sem anexo, documentos, problemas do sistema). Só nomes e quantidades.
- **Conserto:** o e-mail de alerta caía quando o título tinha quebra de linha (03/12 22:48, "backup:rodar").

Testes: `AutomacoesTest` (17 casos). **Para as três tarefas novas rodarem sozinhas falta UMA linha no crontab da
Locaweb** (o SSH precisa ser renovado no painel; das outras vezes só passou com pedido direto do Cleiton):
`0,10,20,30,40,50 * * * * /usr/bin/php84 /home/storage/c/d7/cb/pmservicosagronomico/api-petermann/artisan schedule:run`.
Daí em diante, tarefa nova entra pelo `routes/console.php`, sem mexer no crontab. O monitor externo, o registro das
tarefas e o painel funcionam sem essa linha.

### 8.6 Achado à parte

- Erro do logger (`array_merge()` em 28/10 e 04/12 20:24): as duas vezes perto de publicação por SFTP — pedido
  chegando enquanto `config/` era regravada. Sem conserto; some se a publicação voltar a ser por pacote (SSH).

## 9. Build 707 (05/12/2026): abertura em 3G, "segunda leva"

**O que mudou:** 16 arquivos que a tela de login não usa saíram do `index.html` — câmera/OCR/recorte/editor de foto/
foto em branco/lote de notas, gestão (`gestor.js`, fechamento, revisão, rastreio, repasses da equipe, custo da folha,
ajuste do faturamento) e as telas Histórico, Arquivos e Perfil. Eles baixam logo depois de a tela de login ser montada,
enquanto a pessoa digita (`carregarSegundaLeva` no `app.js`, na mesma ordem de antes, `async = false`), e **todo
caminho que entra no app** (`onLogin`, modo local, demonstração) espera a segunda leva antes de abrir o banco — por
isso nenhum trecho do app roda sem eles (o `Gestor` tem ~130 usos; câmera, recorte e foto em branco eram pulados em
silêncio quando o módulo faltava). Sem rede e sem cache: entra mesmo assim, com aviso. O `sw.js` continua guardando
todos (sem internet vêm do cache).

**Teto medido antes de fazer** (3G simulado 200 KB/s + 300 ms por arquivo, sem cache, 4 rodadas alternadas, login
pronto = campo de e-mail na tela): hoje 4,95–5,02 s; sem câmera −0,36 s; sem telas −0,31 s; sem gestão −0,58 s;
sem os três −1,23 s (−25%).

**Versão real** (o 706 exportado do git x o 707, 10 aberturas alternadas de cada):

| | Login pronto (mediana · mín–máx) | Segunda leva pronta |
|---|---|---|
| Build 706, API desligada | 5,01 s · 4,91–5,07 | — |
| Build 707, API desligada | **3,61 s** · 3,55–3,69 (**−1,40 s, −28%**) | 5,79 s (≈2,2 s depois do login) |
| Build 706, API respondendo (5x) | 4,98 s · 4,96–5,01 | — |
| Build 707, API respondendo (5x) | **3,62 s** · 3,56–3,66 (**−1,36 s, −27%**) | — |

Primeira abertura: 625 KB → **404 KB** comprimidos (−35%), 30 → 14 arquivos (`scripts/testar-tamanho-app.js`, base
atualizada).

**Conferido na tela** (app + API locais, contas fictícias): corrida — "Entrar" tocado no instante em que o login
apareceu, com o `Gestor` ainda não carregado: o app esperou e só abriu o banco com os 16 módulos presentes; gestora em
Início, Painel, Equipe, Arquivos, Histórico, Perfil, Notas e RDM/RDA; colaboradora em 6 telas com câmera, recorte, OCR,
foto em branco, lote e editor carregados; recarga com sessão aberta direto no Início — sem erro no console em nenhum.
Achado no caminho: o gatilho com `requestAnimationFrame` não disparava com o app em segundo plano; trocado por
`setTimeout`. Testes: `testar-segunda-leva.js` (novo); `testar-abertura-modulos.js` e `testar-fase2.js` ajustados (davam
como certo o `gestor.js` e o `revisao.js` no `index.html`).
