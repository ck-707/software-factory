/**
 * sf-telegram: Benachrichtigt per Telegram über Ergebnisse der Software Factory
 * und schreibt Antworten aus Telegram als Kommentar ins jeweilige Issue.
 *
 * - Liest das Protokoll des Runners (journalctl) und reagiert auf "job:finished".
 * - Antwortet man in Telegram auf eine Benachrichtigung, wird der Text als Issue-Kommentar gepostet.
 * - Nur der eine gekoppelte Chat wird bedient (Kopplung per /start <Code>).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "";
const STATE_DIR = "/var/lib/sf-telegram";
const STATE_FILE = `${STATE_DIR}/state.json`;
const CONFIG = "/etc/software-factory/config.json";
const NOTIFY: Record<string, string> = {
  question: "❓ Rückfrage",
  review: "✅ Bereit zum Review",
  unresolved: "⚠️ Review mit offenen Punkten",
  failed: "❌ Fehlgeschlagen",
  rejected: "🚫 Spec abgelehnt",
  limit: "⏸️ Nutzungslimit erreicht",
};

type State = { chatId?: number; pairCode?: string; offset?: number; msgMap: Record<string, { repo: string; issue: number }> };

function log(event: string, data: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), event, ...data }));
}

function loadState(): State {
  try { return { msgMap: {}, ...JSON.parse(readFileSync(STATE_FILE, "utf8")) }; } catch { return { msgMap: {} }; }
}
function saveState(s: State) {
  mkdirSync(STATE_DIR, { recursive: true });
  // Nur die letzten 200 Zuordnungen behalten
  const keys = Object.keys(s.msgMap);
  for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete s.msgMap[k];
  writeFileSync(STATE_FILE, JSON.stringify(s, null, 2), { mode: 0o600 });
}
let state = loadState();

async function tg(method: string, body: Record<string, unknown>): Promise<any> {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(`${method}: ${json.description ?? res.status}`);
  return json.result;
}

async function send(text: string, replyTo?: number) {
  if (!state.chatId) { log("send:skipped", { reason: "nicht gekoppelt" }); return null; }
  return tg("sendMessage", {
    chat_id: state.chatId, text: text.slice(0, 4000), link_preview_options: { is_disabled: true },
    ...(replyTo ? { reply_parameters: { message_id: replyTo } } : {}),
  });
}

async function gh(args: string[], stdin?: string): Promise<string> {
  const p = Bun.spawn(["gh", ...args], { stdin: stdin !== undefined ? new TextEncoder().encode(stdin) : "ignore", stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  if (code !== 0) throw new Error(err.trim() || `gh exit ${code}`);
  return out;
}

function repos(): string[] {
  try { return JSON.parse(readFileSync(CONFIG, "utf8")).repos ?? []; } catch { return []; }
}

/** Markdown/HTML-Kommentare aus Issue-Texten entfernen, damit es in Telegram lesbar bleibt. */
function clean(s: string) {
  return s.replace(/<!--[\s\S]*?-->/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

/** Pull Request der Factory zum Issue (Branch factory/<nummer>) und, falls vorhanden, der Vercel-Vorschau-Link aus dessen Kommentaren. */
async function prInfo(repo: string, issue: number): Promise<{ url: string; preview?: string } | null> {
  try {
    const list = JSON.parse(await gh(["pr", "list", "-R", repo, "--head", `factory/${issue}`, "--state", "all", "--json", "number,url", "--limit", "1"]));
    const pr = list[0];
    if (!pr) return null;
    const view = JSON.parse(await gh(["pr", "view", String(pr.number), "-R", repo, "--json", "comments"]));
    let preview: string | undefined;
    for (const c of view.comments ?? []) {
      const m = /\[Preview\]\((https:\/\/[^)\s]+)\)/.exec(c.body ?? "");
      if (m) preview = m[1]; // letzter Treffer gewinnt (Vercel aktualisiert seinen Kommentar)
    }
    return { url: pr.url, preview };
  } catch (e) {
    log("gh:error", { error: String(e) });
    return null;
  }
}

async function notify(ev: any) {
  const label = NOTIFY[ev.status];
  if (!label) return;
  let title = "", url = `https://github.com/${ev.repo}/issues/${ev.issue}`, last = "";
  try {
    const i = JSON.parse(await gh(["issue", "view", String(ev.issue), "-R", ev.repo, "--json", "title,url,comments"]));
    title = i.title; url = i.url;
    const c = i.comments?.at(-1);
    if (c) last = clean(c.body);
  } catch (e) { log("gh:error", { error: String(e) }); }
  if (ev.status === "failed" && ev.problem && !last.includes(ev.problem)) last = `${ev.problem}\n\n${last}`;
  // Der Pause-Kommentar ist beim Lesen evtl. noch nicht da: Neustart-Zeit kommt aus dem Ereignis
  if (ev.status === "limit") last = `Die Factory pausiert und startet den Lauf automatisch neu: ${ev.resume ?? "nach dem Reset"}. Du musst nichts tun.`;
  const pr = await prInfo(ev.repo, ev.issue);
  const links = [
    pr?.preview ? `🔗 Vorschau: ${pr.preview}` : "",
    pr ? `PR: ${pr.url}` : "",
    `Issue: ${url}`,
  ].filter(Boolean).join("\n");
  const parts = [`${label} · #${ev.issue} ${title}`.trim(), last.slice(0, 3000), links];
  if (ev.status === "question") parts.push("↩️ Antworte auf diese Nachricht, um ins Issue zu schreiben.");
  else parts.push("↩️ Eine Antwort auf diese Nachricht landet als Kommentar im Issue.");
  const msg = await send(parts.filter(Boolean).join("\n\n"));
  if (msg) {
    state.msgMap[String(msg.message_id)] = { repo: ev.repo, issue: ev.issue };
    saveState(state);
    log("notified", { repo: ev.repo, issue: ev.issue, status: ev.status });
  }
}

async function followJournal() {
  for (;;) {
    const p = Bun.spawn(["journalctl", "-u", "software-factory", "-f", "-n", "0", "-o", "cat"], { stdout: "pipe", stderr: "ignore" });
    const reader = p.stdout.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
        if (!line.includes('"job:finished"')) continue;
        try { await notify(JSON.parse(line)); } catch (e) { log("notify:error", { error: String(e) }); }
      }
    }
    log("journal:restart");
    await Bun.sleep(5000);
  }
}

async function openQuestions(): Promise<{ repo: string; issue: number }[]> {
  const found: { repo: string; issue: number }[] = [];
  for (const repo of repos()) {
    try {
      const list = JSON.parse(await gh(["issue", "list", "-R", repo, "-l", "factory:question", "--state", "open", "--json", "number"]));
      for (const i of list) found.push({ repo, issue: i.number });
    } catch {}
  }
  return found;
}

async function status(): Promise<string> {
  const lines: string[] = [];
  for (const repo of repos()) {
    try {
      const list = JSON.parse(await gh(["issue", "list", "-R", repo, "-l", "factory", "--state", "open", "--json", "number,title,labels"]));
      for (const i of list) {
        const st = i.labels.map((l: any) => l.name).find((n: string) => n.startsWith("factory:"))?.slice(8) ?? "?";
        lines.push(`#${i.number} ${i.title} — ${st}`);
      }
    } catch (e) { lines.push(`${repo}: ${String(e)}`); }
  }
  return lines.length ? lines.join("\n") : "Keine offenen Factory-Issues.";
}

async function handle(m: any) {
  const chatId = m.chat?.id;
  const text: string = (m.text ?? "").trim();
  if (!chatId || !text) return;

  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1];
    if (state.pairCode && code === state.pairCode) {
      state.chatId = chatId; delete state.pairCode; saveState(state);
      log("paired", { chatId });
      await tg("sendMessage", { chat_id: chatId, text: "🔗 Gekoppelt. Du bekommst hier Rückfragen, Reviews und Fehler der Software Factory.\n\n/status zeigt alle offenen Factory-Issues." });
    } else if (chatId !== state.chatId) {
      log("pair:rejected", { chatId });
    }
    return;
  }
  if (chatId !== state.chatId) { log("ignored", { chatId }); return; } // fremde Chats bekommen keine Antwort

  if (text === "/status") { await send(await status(), m.message_id); return; }
  if (text.startsWith("/")) { await send("Befehle: /status. Zum Antworten einfach auf eine Benachrichtigung antworten.", m.message_id); return; }

  let target = m.reply_to_message ? state.msgMap[String(m.reply_to_message.message_id)] : undefined;
  if (!target) {
    const open = await openQuestions();
    if (open.length === 1) target = open[0];
    else {
      await send(open.length === 0
        ? "Keine offene Rückfrage. Antworte direkt auf eine Benachrichtigung, um in ein bestimmtes Issue zu schreiben."
        : `Es gibt ${open.length} offene Rückfragen (${open.map((o) => "#" + o.issue).join(", ")}). Bitte auf die passende Benachrichtigung antworten.`, m.message_id);
      return;
    }
  }
  try {
    const url = (await gh(["issue", "comment", String(target.issue), "-R", target.repo, "--body-file", "-"], text)).trim();
    log("commented", { repo: target.repo, issue: target.issue });
    await send(`📨 Als Kommentar in #${target.issue} gepostet. Die Factory macht beim nächsten Durchlauf (≤ 1 Min.) weiter.\n${url}`, m.message_id);
  } catch (e) {
    await send(`⚠️ Kommentar fehlgeschlagen: ${String(e).slice(0, 300)}`, m.message_id);
  }
}

async function pollTelegram() {
  for (;;) {
    try {
      const updates = await tg("getUpdates", { offset: state.offset ?? 0, timeout: 50, allowed_updates: ["message"] });
      for (const u of updates) {
        state.offset = u.update_id + 1; saveState(state);
        if (u.message) await handle(u.message).catch((e) => log("handle:error", { error: String(e) }));
      }
    } catch (e) {
      log("poll:error", { error: String(e) });
      await Bun.sleep(10000);
    }
  }
}

if (!TOKEN) { log("fatal", { error: "TELEGRAM_BOT_TOKEN fehlt (sf-telegram-setup ausführen)" }); process.exit(1); }
if (!existsSync(STATE_FILE)) saveState(state);
const me = await tg("getMe", {});
log("started", { bot: me.username, paired: Boolean(state.chatId) });
await Promise.all([followJournal(), pollTelegram()]);
