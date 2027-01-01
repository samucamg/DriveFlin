#!/usr/bin/env bash
# Redefine com segurança a senha do administrador no D1 do DriveFlin.
# Execute na raiz do projeto: bash scripts/reset-driveflin-admin.sh
set -euo pipefail

DB="${1:-jellyfin_db_prod}"
ADMIN_ID="ee09da3140518fedd8b0f27b8b59bafb"
ADMIN_NAME="wtv2021"

if ! command -v npx >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
  echo "Erro: Node.js e npm/npx são necessários." >&2
  exit 1
fi

read -rsp "Digite a nova senha para ${ADMIN_NAME}: " NEW_PASS
echo
if [[ -z "$NEW_PASS" ]]; then
  echo "Erro: a senha não pode ficar vazia." >&2
  exit 1
fi
export NEW_PASS

HASH="$(node -e '
const { pbkdf2Sync, randomBytes } = require("node:crypto");
const salt = randomBytes(16);
const digest = pbkdf2Sync(process.env.NEW_PASS, salt, 30000, 32, "sha256");
process.stdout.write("pbkdf2$30000$" + salt.toString("base64") + "$" + digest.toString("base64"));
')"
unset NEW_PASS

# Garante as tabelas auxiliares de autenticação. A aplicação cria Policy
# automaticamente na inicialização; esta tentativa é compatível com bancos
# nos quais a coluna ainda não foi criada.
npx wrangler d1 execute "$DB" --remote --command="ALTER TABLE Users ADD COLUMN Policy TEXT;" >/dev/null 2>&1 || true

SQL="CREATE TABLE IF NOT EXISTS Sessions (
  Token TEXT PRIMARY KEY,
  UserId TEXT NOT NULL,
  DeviceId TEXT,
  DeviceName TEXT,
  Client TEXT,
  AppVersion TEXT,
  Created TEXT DEFAULT (datetime('now')),
  LastActivity TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS LoginAttempts (
  Ip TEXT NOT NULL,
  At INTEGER NOT NULL,
  Name TEXT
);
UPDATE Users
SET Password = '$HASH',
    Policy = json_set(
      COALESCE(NULLIF(Policy, ''), '{}'),
      '$.IsAdministrator', json('true'),
      '$.IsDisabled', json('false')
    )
WHERE Id = '$ADMIN_ID' AND Name = '$ADMIN_NAME';
DELETE FROM Sessions WHERE UserId = '$ADMIN_ID';
DELETE FROM LoginAttempts WHERE LOWER(Name) = LOWER('$ADMIN_NAME');
SELECT Id, Name,
       json_extract(Policy, '$.IsAdministrator') AS IsAdministrator,
       json_extract(Policy, '$.IsDisabled') AS IsDisabled
FROM Users
WHERE Id = '$ADMIN_ID' AND Name = '$ADMIN_NAME';"

npx wrangler d1 execute "$DB" --remote --command="$SQL"
unset HASH
