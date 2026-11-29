// Server-only bot runtime: talks to Telegram and Lynxmetrics and persists state/logs.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import {
  OUTCOME_ICON,
  SIDE_LABEL,
  advance,
  analyze,
  diffRounds,
  isGreen,
  messageFor,
  parseRounds,
  scoreOf,
  type BotEvent,
  type BotState,
  type Outcome,
  type Phase,
  type Round,
  type Side,
} from "./bacbo";

type Db = SupabaseClient<Database>;
export type ConfigRow = Database["public"]["Tables"]["bot_configs"]["Row"];
type Level = "info" | "ok" | "warn" | "net" | "error";
type LogInput = { level: Level; message: string; kind?: string };

const STICKER_EMOJI: Record<string, string> = { trophy: "🏆", cash: "💰", rocket: "🚀" };

export async function loadConfig(db: Db, userId: string): Promise<ConfigRow> {
  const { data, error } = await db.from("bot_configs").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (data) return data;
  const created = await db.from("bot_configs").insert({ user_id: userId }).select("*").single();
  if (created.error) throw new Error(created.error.message);
  return created.data;
}

export async function writeLogs(db: Db, userId: string, logs: LogInput[]) {
  if (logs.length === 0) return;
  const { error } = await db.from("bot_logs").insert(
    logs.map((l) => ({ user_id: userId, level: l.level, message: l.message, kind: l.kind ?? null })),
  );
  if (error) console.error("bot_logs insert failed", error.message);
}

// Day boundary for the scoreboard follows Brasília time (UTC-3).
function startOfDayIso() {
  const offset = 3 * 3600_000;
  const local = new Date(Date.now() - offset);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() + offset).toISOString();
}

export async function loadFeed(db: Db, userId: string) {
  const since = startOfDayIso();
  const [logs, greens, reds] = await Promise.all([
    db.from("bot_logs").select("id, created_at, level, message").eq("user_id", userId).order("id", { ascending: false }).limit(150),
    db.from("bot_logs").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("kind", "green").gte("created_at", since),
    db.from("bot_logs").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("kind", "red").gte("created_at", since),
  ]);
  return {
    logs: (logs.data ?? []).reverse(),
    score: scoreOf(greens.count ?? 0, reds.count ?? 0),
  };
}

// ---------- Telegram ----------

type TgResult = { ok: boolean; status: number; description: string; result: unknown };

async function telegram(token: string, method: string, body: Record<string, unknown>): Promise<TgResult> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; result?: unknown } | null;
    return { ok: res.ok && json?.ok === true, status: res.status, description: json?.description ?? "", result: json?.result ?? null };
  } catch {
    return { ok: false, status: 0, description: "sem resposta do Telegram", result: null };
  }
}

export async function checkToken(token: string) {
  if (!/^\d+:[\w-]{20,}$/.test(token)) return { ok: false, message: "Formato inválido. Ex.: 123456789:AA..." };
  const res = await telegram(token, "getMe", {});
  if (!res.ok) return { ok: false, message: res.status === 401 ? "Token recusado pelo Telegram" : `Falha (${res.status}) ${res.description}` };
  const me = res.result as { username?: string } | null;
  return { ok: true, message: `@${me?.username ?? "bot"} conectado` };
}

const netLog = (label: string, res: TgResult): LogInput => ({
  level: res.ok ? "net" : "error",
  message: `[TELEGRAM] ${label} → HTTP ${res.status || "---"} ${res.ok ? "OK" : `FALHA ${res.description}`}`,
});

async function sendText(cfg: ConfigRow, text: string, label: string, logs: LogInput[]) {
  const res = await telegram(cfg.telegram_token, "sendMessage", {
    chat_id: cfg.chat_id,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
  logs.push(netLog(`sendMessage (${label})`, res));
  return res.ok;
}

async function sendCelebration(cfg: ConfigRow, logs: LogInput[]) {
  if (cfg.sticker_mode === "custom" && cfg.sticker_file_id) {
    const res = await telegram(cfg.telegram_token, "sendSticker", { chat_id: cfg.chat_id, sticker: cfg.sticker_file_id });
    logs.push(netLog("sendSticker (Green)", res));
    return;
  }
  const emoji = STICKER_EMOJI[cfg.sticker_mode] ?? "🏆";
  const res = await telegram(cfg.telegram_token, "sendMessage", { chat_id: cfg.chat_id, text: emoji });
  logs.push(netLog(`sticker ${emoji} (Green)`, res));
}

const EVENT_LABEL: Record<BotEvent["type"], string> = {
  entry: "entrada",
  g1: "alerta G1",
  green: "green",
  green_g1: "green G1",
  tie: "empate",
  red: "red",
  pause: "pausa",
};

async function dispatch(cfg: ConfigRow, events: BotEvent[], logs: LogInput[], opts: { test: boolean }) {
  const canSend = Boolean(cfg.telegram_token && cfg.chat_id);
  for (const event of events) {
    if (event.type === "pause") {
      logs.push({ level: "warn", message: "[ENGINE] Pausa pós-Green: 1 rodada apenas em análise" });
      continue;
    }
    if (event.type === "entry") {
      logs.push({ level: "ok", message: `[ENGINE] Padrão identificado: ${event.pattern} → entrada ${SIDE_LABEL[event.side]}` });
    } else if (event.type === "g1") {
      logs.push({ level: "warn", message: "[ENGINE] Entrada não bateu → G1 (único gale)" });
    } else if (event.type === "red") {
      logs.push({ level: "error", message: "[ENGINE] ❌ RED no G1", ...(opts.test ? {} : { kind: "red" }) });
    } else {
      const text = event.type === "tie" ? "🟡 EMPATE pago" : event.type === "green" ? "✅ GREEN de primeira" : "✅ GREEN no G1";
      logs.push({ level: "ok", message: `[ENGINE] ${text}`, ...(opts.test ? {} : { kind: "green" }) });
    }
    if (!canSend) continue;
    const body = messageFor(event, cfg.elephabet_link);
    if (!body) continue;
    const text = opts.test ? `🧪 SIMULAÇÃO DE TESTE\n${body}` : body;
    const sent = await sendText(cfg, text, EVENT_LABEL[event.type], logs);
    if (sent && isGreen(event)) await sendCelebration(cfg, logs);
  }
}

export async function testTelegram(db: Db, userId: string) {
  const cfg = await loadConfig(db, userId);
  if (!cfg.telegram_token || !cfg.chat_id) {
    await writeLogs(db, userId, [{ level: "error", message: "[TELEGRAM] Informe o Token do Bot e o Chat ID antes de testar" }]);
    return { ok: false, message: "Informe o Token do Bot e o Chat ID" };
  }
  const logs: LogInput[] = [];
  const ok = await sendText(cfg, "🟢 CONEXÃO OK | Robô Bac Bo Live conectado a este canal.", "teste de conexão", logs);
  await writeLogs(db, userId, logs);
  return { ok, message: ok ? "Mensagem de teste enviada ao canal" : "O Telegram recusou o envio. Veja o terminal." };
}

// ---------- Lynxmetrics ----------

function safeUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || /^[\d.]+$/.test(host) || host.includes(":")) return null;
    return url;
  } catch {
    return null;
  }
}

type LynxResult = { ok: true; rounds: Round[] } | { ok: false; error: string };

export async function fetchLynx(cfg: ConfigRow): Promise<LynxResult> {
  if (!cfg.lynx_endpoint) return { ok: false, error: "Endpoint da Lynxmetrics não configurado" };
  const url = safeUrl(cfg.lynx_endpoint);
  if (!url) return { ok: false, error: "Endpoint inválido (use um endereço https://)" };
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (cfg.lynx_api_key) {
      headers["Authorization"] = `Bearer ${cfg.lynx_api_key}`;
      headers["x-api-key"] = cfg.lynx_api_key;
    }
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const payload: unknown = await res.json().catch(() => null);
    const rounds = parseRounds(payload);
    if (rounds.length === 0) return { ok: false, error: "HTTP 200, mas nenhum resultado de Bac Bo reconhecido na resposta" };
    return { ok: true, rounds: rounds.slice(-40) };
  } catch {
    return { ok: false, error: "sem resposta do servidor" };
  }
}

const strip = (rounds: Round[], n = 14) => rounds.slice(-n).map((r) => OUTCOME_ICON[r.outcome]).join("");

export async function testLynx(db: Db, userId: string) {
  const cfg = await loadConfig(db, userId);
  const res = await fetchLynx(cfg);
  if (!res.ok) {
    await writeLogs(db, userId, [{ level: "error", message: `[LYNXMETRICS] FALHA: ${res.error}` }]);
    return { ok: false, message: res.error };
  }
  const found = analyze(res.rounds.map((r) => r.outcome));
  await writeLogs(db, userId, [
    { level: "net", message: `[LYNXMETRICS] HTTP 200 OK → ${res.rounds.length} rodadas lidas` },
    { level: "info", message: `[LYNXMETRICS] Últimas (antiga → recente): ${strip(res.rounds)}` },
    { level: "info", message: found ? `[ENGINE] Padrão atual: ${found.pattern} → ${SIDE_LABEL[found.side]}` : "[ENGINE] Nenhum padrão no momento" },
  ]);
  return { ok: true, message: `${res.rounds.length} rodadas lidas` };
}

// ---------- Simulation ----------

export async function simulateSignal(db: Db, userId: string) {
  const cfg = await loadConfig(db, userId);
  const pick = (): Outcome => {
    const r = Math.random();
    return r < 0.1 ? "T" : r < 0.55 ? "P" : "B";
  };
  const history: Outcome[] = [];
  let found = null as ReturnType<typeof analyze>;
  while (!found && history.length < 400) {
    history.push(pick());
    found = analyze(history);
  }
  const side: Side = found?.side ?? "P";
  const logs: LogInput[] = [{ level: "warn", message: "[SIMULADOR] Rodadas fictícias. Não conta no placar." }];
  if (!cfg.telegram_token || !cfg.chat_id) {
    logs.push({ level: "warn", message: "[SIMULADOR] Telegram não configurado: simulação só no terminal" });
  }
  let state: BotState = { phase: "entry", side };
  const events: BotEvent[] = [{ type: "entry", side, pattern: found?.pattern ?? "Repetição (3x)" }];
  while (state.phase === "entry" || state.phase === "g1") {
    history.push(pick());
    const step = advance(state, history, false);
    events.push(...step.events);
    state = step.state;
  }
  await dispatch(cfg, events, logs, { test: true });
  await writeLogs(db, userId, logs);
  return { ok: !logs.some((l) => l.level === "error"), message: "Simulação concluída. Veja o terminal." };
}

// ---------- Autonomous tick ----------

async function setStatus(db: Db, cfg: ConfigRow, status: string, log: LogInput) {
  if (cfg.last_status === status) return;
  await db.from("bot_configs").update({ last_status: status }).eq("user_id", cfg.user_id);
  await writeLogs(db, cfg.user_id, [log]);
}

export async function runTick(db: Db, userId: string) {
  const cfg = await loadConfig(db, userId);
  if (!cfg.enabled) return;
  if (!cfg.telegram_token || !cfg.chat_id) {
    await setStatus(db, cfg, "no_telegram", { level: "error", message: "[SISTEMA] Online, mas falta Token do Bot ou Chat ID. Nenhum sinal será enviado." });
    return;
  }
  const lynx = await fetchLynx(cfg);
  if (!lynx.ok) {
    await setStatus(db, cfg, `lynx_error:${lynx.error}`, { level: "error", message: `[LYNXMETRICS] FALHA: ${lynx.error}. Sinais em espera.` });
    return;
  }
  const logs: LogInput[] = [];
  if (cfg.last_status !== "lynx_ok") logs.push({ level: "net", message: "[LYNXMETRICS] Conectada → HTTP 200 OK" });

  const diff = diffRounds(cfg.round_cursor, lynx.rounds);
  if (diff.fresh === 0 && cfg.last_status === "lynx_ok") return;

  const outcomes = lynx.rounds.map((r) => r.outcome);
  let state: BotState = { phase: cfg.phase as Phase, side: (cfg.side as Side | null) ?? null };
  const events: BotEvent[] = [];

  if (diff.fresh === -1) {
    logs.push({ level: "info", message: `[LYNXMETRICS] Sincronizado: ${outcomes.length} rodadas lidas ${strip(lynx.rounds)}` });
    state = { phase: "idle", side: null };
    const found = analyze(outcomes);
    if (found) {
      events.push({ type: "entry", side: found.side, pattern: found.pattern });
      state = { phase: "entry", side: found.side };
    }
  } else {
    for (let i = diff.fresh; i >= 1; i--) {
      const upto = outcomes.slice(0, outcomes.length - (i - 1));
      const result = upto.at(-1);
      if (result) logs.push({ level: "info", message: `[LYNXMETRICS] Rodada lida: ${OUTCOME_ICON[result]}  histórico ${strip(lynx.rounds.slice(0, upto.length), 10)}` });
      // A signal is only worth sending for the upcoming round, never for one already played.
      const step = advance(state, upto, i === 1);
      events.push(...step.events);
      state = step.state;
    }
    if (diff.fresh > 0 && events.length === 0 && state.phase === "idle") {
      logs.push({ level: "info", message: "[ENGINE] Nenhum padrão. Aguardando próxima rodada." });
    }
  }

  // Claim this step: if another open panel already processed these rounds, send nothing.
  const claim = await db
    .from("bot_configs")
    .update({ phase: state.phase, side: state.side, round_cursor: diff.cursor, last_status: "lynx_ok", version: cfg.version + 1, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("version", cfg.version)
    .eq("enabled", true)
    .select("user_id");
  if (claim.error || (claim.data ?? []).length === 0) return;

  await dispatch(cfg, events, logs, { test: false });
  await writeLogs(db, userId, logs);

  if (events.some(isGreen) || events.some((e) => e.type === "red")) {
    const { score } = await loadFeed(db, userId);
    await writeLogs(db, userId, [{ level: "ok", message: `[PLACAR DO DIA] ✅ ${score.greens} Greens x ❌ ${score.reds} Reds → ${score.rate}% de acerto` }]);
  }
}
