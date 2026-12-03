#!/bin/sh
# DriveFlin Auto-Installer - atalho para Linux e macOS.
# Uso: sh install.sh [--dry-run] [--dir <pasta>] [--lang en]
set -eu
MIN=18

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js ${MIN}+ nao encontrado. Instale a versao LTS em https://nodejs.org e rode este script de novo." >&2
  exit 1
fi

MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$MAJOR" -lt "$MIN" ]; then
  echo "Node.js ${MIN}+ e necessario (encontrado $(node -v)). Atualize em https://nodejs.org" >&2
  exit 1
fi

DIR=$(cd "$(dirname "$0")" && pwd)
exec node "$DIR/driveflin-setup.mjs" "$@"
