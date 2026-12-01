import { describe, expect, it } from "vitest";

import { advance, analyze, channelProblem, diffRounds, messageFor, parseRounds, type BotState, type Outcome } from "@/lib/bacbo";

const entryOnP: BotState = { phase: "entry", side: "P" };

describe("Bac Bo signal rules", () => {
  it("goes to G1 once after a miss and never beyond it", () => {
    const first = advance(entryOnP, ["B"]);
    expect(first.events).toEqual([{ type: "g1", side: "P" }]);
    expect(first.state).toEqual({ phase: "g1", side: "P" });

    const second = advance(first.state, ["B", "B"], false);
    expect(second.events).toEqual([{ type: "red" }]);
    expect(second.state.phase).toBe("idle");
  });

  it("pays the Tie as a Green on the entry and on G1", () => {
    expect(advance(entryOnP, ["T"]).events).toEqual([{ type: "tie" }]);
    expect(advance({ phase: "g1", side: "P" }, ["T"]).events).toEqual([{ type: "tie" }]);
  });

  it("waits exactly one round after a Green before the next signal", () => {
    const history: Outcome[] = ["B", "P", "P", "P"];
    const green = advance(entryOnP, history);
    expect(green.events).toEqual([{ type: "green" }]);
    expect(green.state.phase).toBe("cooldown");

    // Pause round: 5x streak would normally signal, but the round is only observed...
    const paused = advance(green.state, [...history, "P"], false);
    expect(paused.events).toEqual([{ type: "pause" }]);
    // ...and a signal fires in the same step only once that pause round is over.
    const resumed = advance(green.state, ["P", "P", "P", "P", "P"]);
    expect(resumed.events.map((e) => e.type)).toEqual(["pause", "entry"]);
    expect(advance(green.state, history).events.some((e) => e.type === "entry")).toBe(true);
  });

  it("never signals on the round that confirmed a Green", () => {
    const green = advance(entryOnP, ["P", "P", "P"]);
    expect(green.events).toEqual([{ type: "green" }]);
  });

  it("reads repetition, alternation and streak-break patterns", () => {
    expect(analyze(["B", "P", "P", "P"])).toEqual({ side: "P", pattern: "Repetição (3x)" });
    expect(analyze(["P", "B", "P", "B"])?.side).toBe("P");
    expect(analyze(["P", "B", "B", "B", "B", "B"])?.side).toBe("P");
    expect(analyze(["P", "P", "B", "B"])).toBeNull();
  });

  it("writes concise Telegram messages", () => {
    expect(messageFor({ type: "entry", side: "B", pattern: "x" })).toBe("🎯 ENTRADA: 🔴 VERMELHO\nProteção: 🟡");
    expect(messageFor({ type: "g1", side: "P" })).toBe("⚠️ G1: 🔵 AZUL\nProteção: 🟡");
    expect(messageFor({ type: "red" })).toBe("❌ LOSS NO BAC BO!");
  });
});

describe("Lynxmetrics reader", () => {
  it("orders a newest-first feed oldest to newest", () => {
    const rounds = parseRounds({ data: [{ id: 12, result: "Tie" }, { id: 11, result: "Banker" }, { id: 10, result: "Player" }] });
    expect(rounds.map((r) => r.outcome).join("")).toBe("PBT");
  });

  it("counts only rounds that arrived after the cursor", () => {
    const rounds = parseRounds([{ id: 3, winner: "red" }, { id: 2, winner: "blue" }, { id: 1, winner: "blue" }]);
    expect(diffRounds("id:2", rounds)).toEqual({ fresh: 1, cursor: "id:3" });
    expect(diffRounds(null, rounds).fresh).toBe(-1);
    expect(diffRounds("sig:PPB", parseRounds(["P", "B", "B", "P", "P"]))).toEqual({ fresh: 2, cursor: "sig:PPBBP" });
  });
});

describe("channel failure copy", () => {
  it("says the bot is missing from the channel when Telegram cannot find the chat", () => {
    const text = channelProblem(400, "Bad Request: chat not found");
    expect(text).toContain("administrador");
    expect(text).toContain("formato do Chat ID está certo");
  });

  it("tells a removed bot apart from a bot without posting rights", () => {
    expect(channelProblem(403, "Forbidden: bot is not a member of the channel chat")).toContain("foi removido");
    expect(channelProblem(400, "Bad Request: not enough rights to send text messages to the chat")).toContain("permissão");
  });
});
