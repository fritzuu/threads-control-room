#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${THREADS_REPO_URL:-https://github.com/fritzuu/threads-control-room.git}"
PLUGIN_DIR="${HOME}/.gemini/config/plugins/threads-control-room"

echo "Installing Threads Control Room plugin for Google Antigravity..."

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>=18) is required. Install it from https://nodejs.org/" >&2
  exit 1
fi

mkdir -p "$(dirname "$PLUGIN_DIR")"

if [ -d "$PLUGIN_DIR/.git" ]; then
  echo "Updating existing installation at $PLUGIN_DIR ..."
  git -C "$PLUGIN_DIR" pull --ff-only
else
  if [ -d "$PLUGIN_DIR" ]; then
    echo "Error: $PLUGIN_DIR already exists and is not a git repo. Remove it or update manually." >&2
    exit 1
  fi
  git clone --depth 1 "$REPO_URL" "$PLUGIN_DIR"
fi

echo ""
echo "Installed at: $PLUGIN_DIR"
echo "Next step: Open Google Antigravity -> Side Pane '+' -> Threads (or restart if not yet listed)."
