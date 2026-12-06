#!/usr/bin/env bash
set -euo pipefail
SRC=$(dirname "$0")
mkdir -p /opt/sf-telegram /var/lib/sf-telegram
chmod 700 /var/lib/sf-telegram
install -m 644 "$SRC/bot.ts" /opt/sf-telegram/bot.ts

cat > /etc/systemd/system/sf-telegram.service <<'EOF'
[Unit]
Description=Software Factory Telegram-Bot
After=network-online.target software-factory.service
Wants=network-online.target
ConditionPathExists=/etc/software-factory/telegram.env

[Service]
Type=simple
EnvironmentFile=/etc/software-factory/telegram.env
Environment=HOME=/root
Environment=PATH=/root/.bun/bin:/root/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
ExecStart=/root/.bun/bin/bun run /opt/sf-telegram/bot.ts
Restart=always
RestartSec=15

[Install]
WantedBy=multi-user.target
EOF

cat > /usr/local/bin/sf-telegram-setup <<'EOF'
#!/usr/bin/env bash
# Liest den Bot-Token von @BotFather ein, speichert ihn und erzeugt einen Kopplungs-Code.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Bitte als root ausführen (sudo -i)."; exit 1; }
read -r -p "Bot-Token von @BotFather einfügen (Rechtsklick) und Enter: " TOKEN
TOKEN=$(echo "$TOKEN" | tr -d '[:space:]"')
if ! [[ "$TOKEN" =~ ^[0-9]{6,}:[A-Za-z0-9_-]{30,}$ ]]; then
  echo "Das sieht nicht wie ein Bot-Token aus (Form: 123456789:ABC...)."; exit 1
fi
NAME=$(curl -fsS "https://api.telegram.org/bot${TOKEN}/getMe" | jq -r '.result.username // empty' || true)
[ -n "$NAME" ] || { echo "Telegram kennt diesen Token nicht. Bitte nochmal kopieren."; exit 1; }
umask 077
echo "TELEGRAM_BOT_TOKEN=${TOKEN}" > /etc/software-factory/telegram.env
CODE=$(shuf -i 100000-999999 -n 1)
mkdir -p /var/lib/sf-telegram
S=/var/lib/sf-telegram/state.json
[ -f "$S" ] || echo '{"msgMap":{}}' > "$S"
jq --arg c "$CODE" '.pairCode=$c | del(.chatId)' "$S" > "$S.tmp" && mv "$S.tmp" "$S"
systemctl daemon-reload
systemctl enable --now sf-telegram >/dev/null 2>&1
systemctl restart sf-telegram
echo
echo "Gespeichert. Dein Bot: @${NAME}"
echo "Öffne in Telegram den Chat mit @${NAME} und sende genau:"
echo
echo "    /start ${CODE}"
echo
EOF
chmod 755 /usr/local/bin/sf-telegram-setup
systemctl daemon-reload
echo "installiert"
