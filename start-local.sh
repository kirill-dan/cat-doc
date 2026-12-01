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
status_dir=''
backend_status_file=''
frontend_status_file=''

stop_process_group() {
  local process_group_id="$1"

  [[ -z "${process_group_id}" ]] && return 0
  kill -TERM -- "-${process_group_id}" 2>/dev/null || true

  for _ in {1..20}; do
    kill -0 -- "-${process_group_id}" 2>/dev/null || break
    sleep 0.1
  done

  kill -KILL -- "-${process_group_id}" 2>/dev/null || true
}

cleanup() {
  trap - EXIT INT TERM
  stop_process_group "${frontend_pid}"
  stop_process_group "${backend_pid}"
  [[ -z "${frontend_pid}" ]] || wait "${frontend_pid}" 2>/dev/null || true
  [[ -z "${backend_pid}" ]] || wait "${backend_pid}" 2>/dev/null || true
  [[ -z "${status_dir}" ]] || rm -rf "${status_dir}"
}
trap cleanup EXIT INT TERM

cd "${SCRIPT_DIR}"
trap 'exit 130' INT
trap 'exit 143' TERM

if ! command -v curl >/dev/null 2>&1; then
  printf 'curl is required to check Cat Doc backend readiness.\n' >&2
  exit 1
fi

if command -v lsof >/dev/null 2>&1; then
  backend_listener_pids="$(lsof -tiTCP:"${CATDOC_BACKEND_PORT}" -sTCP:LISTEN 2>/dev/null || true)"
elif command -v fuser >/dev/null 2>&1; then
  backend_listener_pids="$(fuser -n tcp "${CATDOC_BACKEND_PORT}" 2>/dev/null | sed 's/.*://' || true)"
else
  printf 'lsof or fuser is required to find the process listening on backend port %s.\n' \
    "${CATDOC_BACKEND_PORT}" >&2
  exit 1
fi

backend_url="http://127.0.0.1:${CATDOC_BACKEND_PORT}/api/version"
for listener_pid in ${backend_listener_pids}; do
  listener_command="$(ps -p "${listener_pid}" -o comm= 2>/dev/null || true)"
  listener_name="${listener_command##*/}"

  printf 'Stopping process %s (PID %s) listening on backend port %s.\n' \
    "${listener_name:-unknown}" "${listener_pid}" "${CATDOC_BACKEND_PORT}"
  kill -TERM "${listener_pid}" 2>/dev/null || true

  for _ in {1..20}; do
    kill -0 "${listener_pid}" 2>/dev/null || break
    sleep 0.1
  done

  kill -KILL "${listener_pid}" 2>/dev/null || true
done

for _ in {1..20}; do
  if command -v lsof >/dev/null 2>&1; then
    backend_listener_pids="$(lsof -tiTCP:"${CATDOC_BACKEND_PORT}" -sTCP:LISTEN 2>/dev/null || true)"
  else
    backend_listener_pids="$(fuser -n tcp "${CATDOC_BACKEND_PORT}" 2>/dev/null | sed 's/.*://' || true)"
  fi
  [[ -z "${backend_listener_pids}" ]] && break
  sleep 0.1
done

if [[ -n "${backend_listener_pids}" ]]; then
  printf 'Backend port %s is still occupied after stopping Cat Doc.\n' "${CATDOC_BACKEND_PORT}" >&2
  exit 1
fi

status_dir="$(mktemp -d "${TMPDIR:-/tmp}/cat-doc-start.XXXXXX")"
backend_status_file="${status_dir}/backend.status"
frontend_status_file="${status_dir}/frontend.status"

run_backend() {
  local backend_status

  if go run -ldflags "-X main.appVersion=${CATDOC_APP_VERSION}" ./backend/cmd/cat-doc; then
    backend_status=0
  else
    backend_status=$?
  fi

  printf '%s\n' "${backend_status}" > "${backend_status_file}.tmp"
  mv "${backend_status_file}.tmp" "${backend_status_file}"
  return "${backend_status}"
}

run_frontend() {
  local frontend_status

  if npm --prefix frontend run start; then
    frontend_status=0
  else
    frontend_status=$?
  fi

  printf '%s\n' "${frontend_status}" > "${frontend_status_file}.tmp"
  mv "${frontend_status_file}.tmp" "${frontend_status_file}"
  return "${frontend_status}"
}

set -m
run_backend &
backend_pid=$!

backend_deadline=$((SECONDS + 60))
until curl --fail --silent --show-error --max-time 1 "${backend_url}" >/dev/null 2>&1; do
  if [[ -f "${backend_status_file}" ]]; then
    IFS= read -r backend_status < "${backend_status_file}"
    printf 'Cat Doc backend exited with status %s before becoming ready.\n' "${backend_status}" >&2
    exit 1
  fi

  if (( SECONDS >= backend_deadline )); then
    printf 'Cat Doc backend did not become ready at %s within 60 seconds.\n' "${backend_url}" >&2
    exit 1
  fi

  sleep 1
done

run_frontend &
frontend_pid=$!

while true; do
  if [[ -f "${backend_status_file}" ]]; then
    IFS= read -r backend_status < "${backend_status_file}"
    exit "${backend_status}"
  fi

  if [[ -f "${frontend_status_file}" ]]; then
    IFS= read -r frontend_status < "${frontend_status_file}"
    exit "${frontend_status}"
  fi

  sleep 0.1
done
