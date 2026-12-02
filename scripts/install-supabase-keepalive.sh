#!/usr/bin/env bash
# Instala o ping do Supabase no crontab do usuário atual, a cada dois dias às 08:00.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN_DIR="${HOME}/.local/bin"
TARGET="${BIN_DIR}/supabase-keepalive"
ENV_DEST="${HOME}/.plano-financeiro-keepalive.env"
LOG_FILE="${HOME}/.plano-financeiro-keepalive.log"

mkdir -p "$BIN_DIR"
cp "${ROOT}/scripts/supabase-keepalive.sh" "$TARGET"
chmod +x "$TARGET"

if [[ ! -f "$ENV_DEST" ]]; then
  cp "${ROOT}/scripts/supabase-keepalive.env.example" "$ENV_DEST"
  chmod 600 "$ENV_DEST"
  echo "Criei ${ENV_DEST}"
  echo "Preencha SUPABASE_URL e SUPABASE_ANON_KEY antes de depender do cron."
fi

CRON_LINE="0 8 */2 * * KEEPALIVE_ENV=${ENV_DEST} ${TARGET} >> ${LOG_FILE} 2>&1"
(
  crontab -l 2>/dev/null | grep -v 'supabase-keepalive' || true
  echo "$CRON_LINE"
) | crontab -

echo "Cron instalado: dia sim, dia não, às 08:00."
echo "Log: ${LOG_FILE}"
echo "Teste agora: KEEPALIVE_ENV=${ENV_DEST} ${TARGET}"
