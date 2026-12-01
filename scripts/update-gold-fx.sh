#!/bin/bash
# Updates /opt/gold-fx on the VPS. Run as root: update-gold-fx.sh [branch]
# Does not run the backfill: run backfill.mjs once after the candle update (see README).
set -euo pipefail
BRANCH="${1:-main}"

trap 'echo "Update failed; restarting services"; systemctl start gold-fx-web.service gold-fx-collect.timer || true' ERR

NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "Node 22.13 or newer is required (found $(node -v)). Upgrade Node first."
  exit 1
fi

systemctl stop gold-fx-collect.timer gold-fx-collect.service gold-fx-web.service || true

backup="/var/lib/gold-fx/history-$(date +%Y%m%d-%H%M%S).db"
runuser -u goldfx -- sqlite3 /var/lib/gold-fx/history.db ".backup '$backup'"
echo "Backup: $backup"

git -C /opt/gold-fx fetch origin "$BRANCH"
git -C /opt/gold-fx checkout "$BRANCH"
git -C /opt/gold-fx pull --ff-only origin "$BRANCH"

runuser -u goldfx -- node -e "import('/opt/gold-fx/db.mjs')"

install -m 644 /opt/gold-fx/systemd/gold-fx-* /etc/systemd/system/
systemctl daemon-reload
systemctl start gold-fx-web.service
systemctl restart gold-fx-collect.timer
systemctl --no-pager status gold-fx-web.service gold-fx-collect.timer
echo "Update finished."
