#!/usr/bin/env bash
# Ping no Postgres do Supabase para o projeto free não pausar por inatividade.
# A pausa acontece depois de 7 dias sem acesso. Este script roda a cada 2 dias.
set -euo pipefail

ENV_FILE="${KEEPALIVE_ENV:-${HOME}/.plano-financeiro-keepalive.env}"
if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

ping_project() {
  local name="$1"
  local url="$2"
  local key="$3"
  local target="${url%/}/rest/v1/profiles?select=id&limit=1"
  local body
  body="$(mktemp)"
  local code
  code="$(curl -sS -o "$body" -w "%{http_code}" \
    --max-time 30 \
    -H "apikey: ${key}" \
    -H "Authorization: Bearer ${key}" \
    -H "Accept: application/json" \
    "$target")" || {
      echo "$(date -Is) ${name} falhou ao conectar" >&2
      rm -f "$body"
      return 1
    }

  if [[ "$code" =~ ^2 ]]; then
    echo "$(date -Is) ${name} ok ${code}"
    rm -f "$body"
    return 0
  fi

  echo "$(date -Is) ${name} respondeu ${code}" >&2
  cat "$body" >&2 || true
  rm -f "$body"
  return 1
}

if [[ -z "${SUPABASE_URL:-}" || -z "${SUPABASE_ANON_KEY:-}" ]]; then
  echo "Defina SUPABASE_URL e SUPABASE_ANON_KEY em ${ENV_FILE}" >&2
  exit 1
fi

status=0
ping_project "plano-financeiro" "$SUPABASE_URL" "$SUPABASE_ANON_KEY" || status=1

if [[ -n "${SUPABASE_URL_2:-}" || -n "${SUPABASE_ANON_KEY_2:-}" ]]; then
  if [[ -z "${SUPABASE_URL_2:-}" || -z "${SUPABASE_ANON_KEY_2:-}" ]]; then
    echo "SUPABASE_URL_2 e SUPABASE_ANON_KEY_2 precisam ir juntos" >&2
    status=1
  else
    ping_project "extra" "$SUPABASE_URL_2" "$SUPABASE_ANON_KEY_2" || status=1
  fi
fi

exit "$status"
