import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  checkToken,
  loadConfig,
  loadFeed,
  runTick,
  simulateSignal,
  testLynx,
  testTelegram,
  writeLogs,
  type ConfigRow,
} from "./bot.server";

const settings = (c: ConfigRow) => ({
  telegram_token: c.telegram_token,
  chat_id: c.chat_id,
  lynx_endpoint: c.lynx_endpoint,
  lynx_api_key: c.lynx_api_key,
  elephabet_link: c.elephabet_link,
  sticker_mode: c.sticker_mode,
  sticker_file_id: c.sticker_file_id,
  enabled: c.enabled,
});

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => settings(await loadConfig(context.supabase, context.userId)));

const settingsSchema = z.object({
  telegram_token: z.string().trim().max(200),
  chat_id: z.string().trim().max(64),
  lynx_endpoint: z.string().trim().max(500),
  lynx_api_key: z.string().trim().max(500),
  elephabet_link: z.string().trim().max(500),
  sticker_mode: z.enum(["trophy", "cash", "rocket", "custom"]),
  sticker_file_id: z.string().trim().max(200),
});

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => settingsSchema.parse(d))
  .handler(async ({ data, context }) => {
    await loadConfig(context.supabase, context.userId);
    const { error } = await context.supabase.from("bot_configs").update(data).eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível salvar as configurações");
    return { ok: true };
  });

export const setPower = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const cfg = await loadConfig(context.supabase, context.userId);
    // Every power change starts from a clean slate so no stale signal is resumed.
    const { error } = await context.supabase
      .from("bot_configs")
      .update({ enabled: data.enabled, phase: "idle", side: null, round_cursor: null, last_status: "", version: cfg.version + 1 })
      .eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível alterar o sistema");
    await writeLogs(context.supabase, context.userId, [
      data.enabled
        ? { level: "ok", message: "[SISTEMA] ONLINE → transmitindo sinais do Bac Bo Live" }
        : { level: "warn", message: "[SISTEMA] OFFLINE → envio automático desligado" },
    ]);
    return { enabled: data.enabled };
  });

export const validateToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ token: z.string().trim().max(200) }).parse(d))
  .handler(async ({ data }) => checkToken(data.token));

export const runTelegramTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => testTelegram(context.supabase, context.userId));

export const runLynxTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => testLynx(context.supabase, context.userId));

export const runSimulation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => simulateSignal(context.supabase, context.userId));

export const clearLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Results (kind set) are kept: they feed the day's scoreboard.
    await context.supabase.from("bot_logs").delete().eq("user_id", context.userId).is("kind", null);
    return { ok: true };
  });

/** One heartbeat of the open panel: runs the engine when the system is online, then returns the feed. */
export const syncBot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      await runTick(context.supabase, context.userId);
    } catch (error) {
      console.error("bot tick failed", error);
    }
    return loadFeed(context.supabase, context.userId);
  });
