#!/usr/bin/env bash

set -Eeuo pipefail

readonly SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
readonly CATDOC_APP_VERSION="$(<"${SCRIPT_DIR}/VERSION")"
CONFIG_FILE="${CATDOC_CONFIG:-${SCRIPT_DIR}/config.yaml}"

if [[ ! -f "${CONFIG_FILE}" ]]; then
  CONFIG_FILE="${SCRIPT_DIR}/config.example.yaml"
fi

config_value() {
  awk -F: -v key="$1" '$1 == key { sub(/^[^:]*:[[:space:]]*/, ""); gsub(/["\047]/, ""); print; exit }' "${CONFIG_FILE}"
}

export CATDOC_CONFIG="${CONFIG_FILE}"
export CATDOC_BACKEND_PORT="$(config_value backend_port)"
export CATDOC_FRONTEND_PORT="$(config_value frontend_port)"
export KROKI_URL="${KROKI_URL:-$(config_value kroki_url)}"

CATDOC_BACKEND_PORT="${CATDOC_BACKEND_PORT:-8080}"
CATDOC_FRONTEND_PORT="${CATDOC_FRONTEND_PORT:-5173}"
KROKI_URL="${KROKI_URL:-http://localhost:8800}"
export CATDOC_BACKEND_PORT CATDOC_FRONTEND_PORT KROKI_URL

backend_pid=''
frontend_pid=''
cleanup() {
  [[ -z "${frontend_pid}" ]] || kill "${frontend_pid}" 2>/dev/null || true
  [[ -z "${backend_pid}" ]] || kill "${backend_pid}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

cd "${SCRIPT_DIR}"
go run -ldflags "-X main.appVersion=${CATDOC_APP_VERSION}" ./backend/cmd/cat-doc &
backend_pid=$!
npm --prefix frontend run start &
frontend_pid=$!
wait -n "${backend_pid}" "${frontend_pid}"
