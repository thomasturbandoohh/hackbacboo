// Pure Bac Bo signal engine: pattern analysis, state machine, Telegram copy and the
// Lynxmetrics payload reader. Client-safe (no secrets, no I/O) so tests can exercise it.

export type Outcome = "P" | "B" | "T";
export type Side = "P" | "B";
export type Phase = "idle" | "entry" | "g1" | "cooldown";
export type Round = { id: string | null; outcome: Outcome };
export type BotState = { phase: Phase; side: Side | null };

export type BotEvent =
  | { type: "entry"; side: Side; pattern: string }
  | { type: "g1"; side: Side }
  | { type: "green" }
  | { type: "green_g1" }
  | { type: "tie" }
  | { type: "red" }
  | { type: "pause" };

export const SIDE_LABEL: Record<Side, string> = { P: "🔵 AZUL", B: "🔴 VERMELHO" };
export const OUTCOME_ICON: Record<Outcome, string> = { P: "🔵", B: "🔴", T: "🟡" };

const opposite = (s: Side): Side => (s === "P" ? "B" : "P");

/** Reads the recent non-tie results (oldest first) and returns the bet a known pattern suggests. */
export function analyze(history: Outcome[]): { side: Side; pattern: string } | null {
  const seq = history.filter((o): o is Side => o !== "T");
  const last = seq.at(-1);
  if (!last) return null;
  let streak = 0;
  for (let i = seq.length - 1; i >= 0 && seq[i] === last; i--) streak++;

  if (streak >= 5) return { side: opposite(last), pattern: `Quebra de sequência (${streak}x)` };
  if (streak === 3) return { side: last, pattern: "Repetição (3x)" };
  if (streak === 1 && seq.length >= 4) {
    const [a, b, c] = [seq.at(-4), seq.at(-3), seq.at(-2)];
    if (a !== b && b !== c && c !== last) return { side: opposite(last), pattern: "Alternância" };
  }
  return null;
}

/**
 * Advances the bot by one finished round. `history` ends with that round.
 * Rules: at most one Martingale (G1), a Tie always pays, and after any Green the next
 * round is only observed before a new signal may fire.
 */
export function advance(
  state: BotState,
  history: Outcome[],
  allowEntry = true,
): { state: BotState; events: BotEvent[] } {
  const result = history.at(-1);
  if (!result) return { state, events: [] };
  const events: BotEvent[] = [];
  let next: BotState = state;

  if (state.phase === "entry" || state.phase === "g1") {
    const currentSide = state.side;
    if (!currentSide) return { state: { phase: "idle", side: null }, events };
    if (result === "T") {
      events.push({ type: "tie" });
      return { state: { phase: "cooldown", side: null }, events };
    }
    if (result === currentSide) {
      events.push({ type: state.phase === "entry" ? "green" : "green_g1" });
      return { state: { phase: "cooldown", side: null }, events };
    }
    if (state.phase === "entry") {
      events.push({ type: "g1", side: currentSide });
      return { state: { phase: "g1", side: currentSide }, events };
    }
    events.push({ type: "red" });
    next = { phase: "idle", side: null };
  } else if (state.phase === "cooldown") {
    // This round was the pause: it is only observed, then analysis resumes below.
    events.push({ type: "pause" });
    next = { phase: "idle", side: null };
  }

  if (allowEntry) {
    const found = analyze(history);
    if (found) {
      events.push({ type: "entry", side: found.side, pattern: found.pattern });
      return { state: { phase: "entry", side: found.side }, events };
    }
  }
  return { state: next, events };
}

/** Telegram text (HTML parse mode) for each event. */
export function messageFor(event: BotEvent): string | null {
  switch (event.type) {
    case "entry":
      return [`🎯 ENTRADA: ${SIDE_LABEL[event.side]}`, "Proteção: 🟡"].join("\n");
    case "g1":
      return [`⚠️ G1: ${SIDE_LABEL[event.side]}`, "Proteção: 🟡"].join("\n");
    case "green":
      return "✅ GREEN NO BAC BO!";
    case "green_g1":
      return "✅ GREEN NO G1!";
    case "tie":
      return "🟡 EMPATE NO BAC BO!";
    case "red":
      return "❌ LOSS NO BAC BO!";
    case "pause":
      return null;
  }
}

export function scoreOf(greens: number, reds: number) {
  const total = greens + reds;
  return { greens, reds, rate: total === 0 ? 0 : Math.round((greens / total) * 1000) / 10 };
}

/** Concise daily score update sent after a completed Green or Loss. */
export function scoreMessage(score: { greens: number; reds: number; rate: number }) {
  return ["📊 PLACAR ATUAL", `Vitória: ${score.greens}`, `Loss: ${score.reds}`, `Assertividade: ${score.rate.toFixed(1)}%`].join("\n");
}

// ---------- Lynxmetrics payload reader ----------

function toOutcome(value: unknown): Outcome | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const v = String(value).trim().toLowerCase();
  if (!v) return null;
  if (/(player|jogador|azul|blue)/.test(v)) return "P";
  if (/(banker|banca|vermelho|red)/.test(v)) return "B";
  if (/(tie|empate|draw|amarelo|yellow)/.test(v)) return "T";
  if (v === "p") return "P";
  if (v === "b") return "B";
  if (v === "t" || v === "e") return "T";
  return null;
}

const OUTCOME_KEYS = ["result", "winner", "outcome", "resultado", "vencedor", "color", "cor", "side", "value"];
const ID_KEYS = ["id", "roundId", "round_id", "gameId", "game_id", "round", "uuid"];
const TIME_KEYS = ["timestamp", "time", "created_at", "createdAt", "date", "settledAt", "startedAt"];
const LIST_KEYS = ["data", "results", "result", "history", "rounds", "items", "games", "records"];

function findList(payload: unknown, depth = 0): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object" && depth < 3) {
    const obj = payload as Record<string, unknown>;
    for (const key of LIST_KEYS) {
      const found = findList(obj[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

/** Turns an unknown results payload into rounds ordered oldest → newest. */
export function parseRounds(payload: unknown): Round[] {
  const list = findList(payload);
  if (!list) return [];
  const rows: { round: Round; time: number | null }[] = [];
  for (const item of list) {
    if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      let outcome: Outcome | null = null;
      for (const key of OUTCOME_KEYS) {
        outcome = toOutcome(obj[key]);
        if (outcome) break;
      }
      if (!outcome) continue;
      let id: string | null = null;
      for (const key of ID_KEYS) {
        const raw = obj[key];
        if (typeof raw === "string" || typeof raw === "number") {
          id = String(raw);
          break;
        }
      }
      let time: number | null = null;
      for (const key of TIME_KEYS) {
        const raw = obj[key];
        const t = typeof raw === "number" ? raw : typeof raw === "string" ? Date.parse(raw) : NaN;
        if (Number.isFinite(t)) {
          time = t;
          break;
        }
      }
      rows.push({ round: { id, outcome }, time });
    } else {
      const outcome = toOutcome(item);
      if (outcome) rows.push({ round: { id: null, outcome }, time: null });
    }
  }
  const first = rows[0];
  const last = rows.at(-1);
  if (!first || !last) return [];
  if (rows.every((r) => r.time !== null)) {
    rows.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
  } else {
    const a = Number(first.round.id);
    const b = Number(last.round.id);
    const ascendingIds = first.round.id !== null && last.round.id !== null && a < b;
    // Results feeds list the newest round first unless the ids say otherwise.
    if (!ascendingIds) rows.reverse();
  }
  return rows.map((r) => r.round);
}

/**
 * Compares the stored cursor with the latest rounds. Returns how many rounds are new
 * (-1 when there is no usable cursor and the bot must re-sync) plus the next cursor.
 */
export function diffRounds(cursor: string | null, rounds: Round[]): { fresh: number; cursor: string } {
  const last = rounds.at(-1);
  if (!last) return { fresh: 0, cursor: cursor ?? "" };
  if (rounds.every((r) => r.id !== null)) {
    const next = `id:${last.id}`;
    if (!cursor?.startsWith("id:")) return { fresh: -1, cursor: next };
    const idx = rounds.findIndex((r) => `id:${r.id}` === cursor);
    return { fresh: idx === -1 ? -1 : rounds.length - 1 - idx, cursor: next };
  }
  const seq = rounds.map((r) => r.outcome).join("");
  const next = `sig:${seq.slice(-12)}`;
  if (!cursor?.startsWith("sig:")) return { fresh: -1, cursor: next };
  const tail = cursor.slice(4);
  for (let k = 0; k < seq.length; k++) {
    if (seq.slice(0, seq.length - k).endsWith(tail)) return { fresh: k, cursor: next };
  }
  return { fresh: -1, cursor: next };
}

/** Explains, in the owner's words, why Telegram refused the configured channel. */
export function channelProblem(status: number, description: string): string {
  const d = description.toLowerCase();
  if (d.includes("chat not found"))
    return "O Telegram não encontrou esse canal para este bot. O formato do Chat ID está certo, então falta adicionar o bot como administrador do canal, ou o número é de outro canal.";
  if (status === 403 || d.includes("not a member") || d.includes("kicked"))
    return "O bot não está no canal ou foi removido. Adicione o bot como administrador do canal.";
  if (d.includes("not enough rights") || d.includes("need administrator"))
    return "O bot está no canal, mas sem permissão para publicar. Marque a permissão de postar mensagens.";
  return `Falha (HTTP ${status || "---"}) ${description}`.trim();
}
