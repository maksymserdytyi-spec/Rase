#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
PROJECT_ROOT="$(pwd -P)"
PORT="${PORT:-3000}"
export PORT
DIST="$PROJECT_ROOT/dist"
WEB_DIR="${OPENCODE_WEB_DIR:?OPENCODE_WEB_DIR is required}"

time_cmd() {
  echo "[timing] $*" >&2
  /usr/bin/time -p "$@"
}

# Static site: "build" is a clean copy of the runtime assets into PROJECT_DIR/dist.
time_cmd rm -rf "$DIST"
time_cmd mkdir -p "$DIST" "$WEB_DIR"
time_cmd cp "$PROJECT_ROOT/index.html" "$PROJECT_ROOT/styles.css" "$DIST/"
time_cmd cp -R "$PROJECT_ROOT/src" "$PROJECT_ROOT/vendor" "$PROJECT_ROOT/assets" "$DIST/"

# Keep the built entry page deterministic for non-interactive browser capture:
# use the localized accessible label (so auto-start capture does not stall clicking a
# continuously rendered 3D page) and do not let the loading veil cover the rendered scene.
time_cmd node - "$DIST/index.html" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
let html = fs.readFileSync(file, 'utf8');
html = html.replace('aria-label="Play"', 'aria-label="Грати"');
if (!html.includes('id="capture-ready-style"')) {
  html = html.replace('</head>', '  <style id="capture-ready-style">#loading{display:none!important}</style>\n</head>');
}
fs.writeFileSync(file, html);
NODE

# Declare the built static output for the preview/deployment controller.
time_cmd node - "$WEB_DIR/deployment-output.json" "$PROJECT_ROOT" "$DIST" <<'NODE'
const fs = require('node:fs');
const [file, project, directory] = process.argv.slice(2);
fs.writeFileSync(file, JSON.stringify({ project, directory }));
NODE

# Serve the built output in the foreground on PORT (default 3000).
exec /usr/bin/time -p node "$PROJECT_ROOT/scripts/serve.mjs" "$DIST"
