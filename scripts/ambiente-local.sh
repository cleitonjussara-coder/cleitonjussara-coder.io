#!/usr/bin/env bash
# Ambiente local de teste — 05/12/2026, automação A1 da verificação de 04/12.
#   bash scripts/ambiente-local.sh montar [--volume]   prepara api/.env, banco fictício e fotos (fora do OneDrive)
#   bash scripts/ambiente-local.sh desmontar           apaga tudo o que o "montar" criou
#   bash scripts/ambiente-local.sh situacao            diz o que está montado
#
# Montar à mão levava ~25 min (04/12): .env sem segredos, banco, fotos, migrate, contas. Aqui:
#   - api/.env vem do .env da PASTA PRINCIPAL sem nenhum segredo (Resend, Google, Anthropic, OpenAI, Supabase,
#     mailer e banco saem) e com MAIL_MAILER=log: nada sai por e-mail;
#   - o banco é uma CÓPIA do banco fictício da pasta principal (contas @exemplo.test), numa pasta temporária fora
#     do OneDrive; --volume troca por um banco gerado com o volume de outubro (26 pessoas, 650 notas/mês);
#   - as fotos fictícias também são copiadas para lá (o app pode gravar foto nova sem tocar na pasta principal);
#   - roda as migrações na cópia e copia a lista de contas de teste (api/storage/app/exemplo-local.txt).
# Nunca aponta para produção nem para dado real. Depois: preview "api-local" e "app-8080", em http://127.0.0.1:8080.
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
# pasta principal do repositório (num worktree, é onde estão o .env e o banco fictício)
PRINCIPAL="$(cd "$RAIZ" && git worktree list --porcelain | sed -n '1s/^worktree //p')"
PRINCIPAL="${PRINCIPAL:-$RAIZ}"
TMPBASE="${TEMP:-${TMP:-/tmp}}"
LOCAL="$TMPBASE/notas-pm-local-$(basename "$RAIZ")"
ENV="$RAIZ/api/.env"
MARCA="# ambiente-local.sh"
PHP="${PHP:-/c/Users/user/AppData/Local/Microsoft/WinGet/Packages/PHP.PHP.8.3_Microsoft.Winget.Source_8wekyb3d8bbwe/php.exe}"
[ -x "$PHP" ] || PHP=php

situacao() {
  [ -f "$ENV" ] && grep -q "$MARCA" "$ENV" && echo "  api/.env: montado por este script" || { [ -f "$ENV" ] && echo "  api/.env: existe, NÃO é deste script" || echo "  api/.env: não existe"; }
  [ -d "$LOCAL" ] && echo "  dados: $LOCAL ($(du -sh "$LOCAL" 2>/dev/null | cut -f1))" || echo "  dados: nada"
  [ -f "$RAIZ/api/storage/app/exemplo-local.txt" ] && echo "  contas de teste: api/storage/app/exemplo-local.txt" || true
}

desmontar() {
  if [ -f "$ENV" ] && ! grep -q "$MARCA" "$ENV"; then
    echo "✗ api/.env existe e não foi criado por este script — não apago. Confira e apague à mão se for o caso."
    exit 1
  fi
  rm -f "$ENV" "$RAIZ/api/storage/app/exemplo-local.txt"
  case "$LOCAL" in */notas-pm-local-*) rm -rf "$LOCAL" ;; esac   # só a pasta deste script, nunca outra
  echo "✔ ambiente local desmontado"
  situacao
}

montar() {
  local volume=0
  [ "${1:-}" = "--volume" ] && volume=1
  [ -f "$PRINCIPAL/api/.env" ] || { echo "✗ sem $PRINCIPAL/api/.env para copiar"; exit 1; }
  [ -f "$PRINCIPAL/api/database/database.sqlite" ] || { echo "✗ sem o banco fictício em $PRINCIPAL/api/database/database.sqlite"; exit 1; }
  if [ -f "$ENV" ] && ! grep -q "$MARCA" "$ENV"; then
    echo "✗ api/.env já existe e não é deste script — não sobrescrevo."; exit 1
  fi
  if [ ! -d "$RAIZ/api/vendor" ]; then
    echo "▸ api/vendor não existe: composer install (demora no OneDrive)…"
    (cd "$RAIZ/api" && "$PHP" "$(dirname "$PHP")/composer.phar" install --no-interaction --no-progress -q)
  fi

  mkdir -p "$LOCAL/fotos"
  echo "▸ copiando o banco fictício e as fotos para $LOCAL"
  cp "$PRINCIPAL/api/database/database.sqlite" "$LOCAL/base.sqlite"
  [ -d "$PRINCIPAL/api/storage/app/fotos" ] && cp -r "$PRINCIPAL/api/storage/app/fotos/." "$LOCAL/fotos/" || true
  if [ "$volume" = 1 ]; then
    echo "▸ gerando o banco de volume (26 pessoas, 650 notas/mês, 12 meses; semente fixa)…"
    "$PHP" -d memory_limit=1G "$RAIZ/scripts/simulacao/gerar.php" "$RAIZ/api" "$LOCAL/base.sqlite" "$LOCAL/database.sqlite" 26 650 12
  else
    cp "$LOCAL/base.sqlite" "$LOCAL/database.sqlite"
  fi

  echo "▸ api/.env sem segredos"
  {
    echo "$MARCA — montado em $(date '+%d/%m/%Y %H:%M'); apague com: bash scripts/ambiente-local.sh desmontar"
    grep -v -E '^(RESEND|GOOGLE|ANTHROPIC|OPENAI|MAIL_MAILER|DB_DATABASE|SUPABASE|FOTOS_PATH|DOCUMENTOS_PATH|ALERTA_EMAIL|REPASSE_EMAIL|VAPID)' "$PRINCIPAL/api/.env"
    echo "MAIL_MAILER=log"
    echo "DB_DATABASE=$LOCAL/database.sqlite"
    echo "FOTOS_PATH=$LOCAL/fotos"
    echo "DOCUMENTOS_PATH=$LOCAL/documentos"
  } > "$ENV"
  # nenhuma chave de serviço externo pode ter ficado
  if grep -q -i -E '^[A-Z_]*(API_KEY|SECRET|TOKEN)=.+' "$ENV"; then
    echo "  aviso: sobrou variável com cara de segredo no api/.env:"; grep -i -E '^[A-Z_]*(API_KEY|SECRET|TOKEN)=' "$ENV" | sed 's/=.*/=…/'
  fi
  [ -f "$PRINCIPAL/api/storage/app/exemplo-local.txt" ] && cp "$PRINCIPAL/api/storage/app/exemplo-local.txt" "$RAIZ/api/storage/app/" || true

  echo "▸ migrações na cópia"
  (cd "$RAIZ/api" && "$PHP" artisan migrate --force -q)
  echo "✔ ambiente local montado"
  situacao
  echo "  Próximo passo: preview \"api-local\" e \"app-8080\"; abra http://127.0.0.1:8080 (contas no exemplo-local.txt)."
  echo "  Ao terminar: bash scripts/ambiente-local.sh desmontar"
}

case "${1:-}" in
  montar) montar "${2:-}" ;;
  desmontar) desmontar ;;
  situacao) situacao ;;
  *) sed -n '2,5p' "$0"; exit 1 ;;
esac
