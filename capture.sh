#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PROJECT_ROOT="$(pwd -P)"

time_cmd() {
  echo "[timing] $*" >&2
  /usr/bin/time -p "$@"
}

time_cmd mkdir -p "${CAPTURE_DIR:?CAPTURE_DIR is required}"
time_cmd /usr/bin/time -p node "$PROJECT_ROOT/scripts/capture.mjs"
