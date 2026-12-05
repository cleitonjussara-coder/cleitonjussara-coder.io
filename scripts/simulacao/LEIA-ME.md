# Simulações de desempenho (04/12/2026)

Medem melhorias com **volume de produção**, várias vezes, antes e depois, e provam que o resultado não mudou.
Rodam só em **cópias descartáveis** do banco fictício local (contas `@exemplo.test`). Nunca apontar para produção.

Precisa de `api/.env` local (sem segredos) e `api/vendor`. `PHP` = php.exe do winget (ver memória `php-local-winget`).

```bash
SIM=/caminho/de/uma/pasta/temporaria       # fora do OneDrive e fora do repo
cp api/database/database.sqlite "$SIM/base.sqlite"

# 1) volumes: pessoas, notas por mês, meses (semente fixa: sempre o mesmo banco; ~2% duplicatas de propósito)
$PHP -d memory_limit=1G scripts/simulacao/gerar.php "$PWD/api" "$SIM/base.sqlite" "$SIM/out2026.sqlite" 26 650 12
$PHP -d memory_limit=1G scripts/simulacao/gerar.php "$PWD/api" "$SIM/base.sqlite" "$SIM/safra.sqlite"   80 2000 12

# 2) medir N vezes (mediana, mínimo, máximo, consultas, bytes); GRUPOS=fechamento,equipe,login_gestao
#    ANO=2027 para o ano aberto; EQUIPE=nova mede o histórico sem o ano aberto (sem_ano=)
cp "$SIM/safra.sqlite" "$SIM/m.sqlite"; $PHP -d memory_limit=2G scripts/simulacao/medir.php "$PWD/api" "$SIM/m.sqlite" 15 rotulo > saida.json

# 3) provas de resultado igual
$PHP -d memory_limit=2G scripts/simulacao/equivalencia.php "$PWD/api" "$SIM/out2026.sqlite"          # duplicatas: achar() x acharVarias()
$PHP -d memory_limit=2G scripts/simulacao/equivalencia-equipe.php "$PWD/api" "$SIM/out2026.sqlite" 2026  # histórico da Equipe

# 4) primeira abertura em 3G simulado (gzip, 200 KB/s, 300 ms por arquivo); sem= tira scripts do index.html
node scripts/simulacao/servir-3g.js rda-rdm-app 8791 200 300
node scripts/simulacao/servir-3g.js rda-rdm-app 8792 200 300 sem=svelte-ajuda.js,gestor.js
# o index.html servido marca window.__login quando o campo de e-mail aparece (e avisa o quadro pai por postMessage)
```

Medir com a máquina parada (nada mais rodando): duas medições ao mesmo tempo distorcem os tempos.
Resultados de 04/12/2026: `VERIFICACAO-2026-12-04.md`, seção 5.

```bash
# 5) primeiro sync de aparelho novo da gestão (R2, 05/12/2026): antes (ano inteiro) x depois (mês aberto + anterior)
$PHP -d memory_limit=2G scripts/simulacao/medir-primeiro-sync.php "$PWD/api" "$SIM/m.sqlite" 15 2026 12
$PHP -d memory_limit=2G scripts/simulacao/medir-primeiro-sync.php "$PWD/api" "$SIM/m.sqlite" 15 2027 1   # janeiro
```
