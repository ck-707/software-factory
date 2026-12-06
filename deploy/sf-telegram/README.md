# sf-telegram

Telegram-Bot für die Software Factory. Läuft als systemd-Dienst `sf-telegram` neben `software-factory`.

- Meldet Rückfragen, Reviews, Fehler und abgelehnte Specs (Ereignis `job:finished` im Protokoll des Runners).
- Bei Reviews mit Pull Request: Link zur Vercel-Vorschau (aus dem Kommentar von Vercel), zum Pull Request und zum Issue.
- Eine Antwort auf eine Nachricht landet als Kommentar im Issue. `/status` listet die offenen Factory-Issues.

## Installieren oder aktualisieren
Als root auf dem Factory-Rechner (braucht Bun unter `/root/.bun/bin` und ein eingeloggtes `gh`):

```bash
bash deploy/sf-telegram/install.sh
systemctl restart sf-telegram
```

Beim ersten Mal danach `sf-telegram-setup` ausführen: fragt den Bot-Token von @BotFather ab und gibt den Kopplungs-Befehl `/start <Code>` für Telegram aus.

Token: `/etc/software-factory/telegram.env`. Zustand (gekoppelter Chat, Zuordnung Nachricht → Issue): `/var/lib/sf-telegram/state.json`.
