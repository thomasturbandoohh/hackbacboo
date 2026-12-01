import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeChatId } from "./config-rules";
import {
  checkToken,
  loadConfig,
  loadFeed,
  resetAll,
  runFullCheck,
  runTick,
  wipeLogs,
  writeLogs,
  type ConfigRow,
} from "./bot.server";

const settings = (c: ConfigRow) => ({
  telegram_token: c.telegram_token,
  chat_id: c.chat_id,
  lynx_endpoint: c.lynx_endpoint,
  lynx_api_key: c.lynx_api_key,
  enabled: c.enabled,
});

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => settings(await loadConfig(context.supabase, context.userId)));

const settingsSchema = z.object({
  telegram_token: z.string().trim().max(200),
  chat_id: z.string().max(200).transform(normalizeChatId),
  lynx_endpoint: z.string().trim().max(500),
  lynx_api_key: z.string().trim().max(500),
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
    // Going online re-checks every connection first, so the robot never starts broken.
    if (data.enabled) {
      const check = await runFullCheck(context.supabase, context.userId, { sendTest: false });
      if (!check.ok) return { enabled: false, steps: check.steps };
    }
    // Every power change starts from a clean slate so no stale signal is resumed.
    const { error } = await context.supabase
      .from("bot_configs")
      .update({ enabled: data.enabled, phase: "idle", side: null, round_cursor: null, last_status: "", version: cfg.version + 1 })
      .eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível alterar o sistema");
    await writeLogs(context.supabase, context.userId, [
      data.enabled
        ? { level: "ok", message: "[SISTEMA] ONLINE → transmitindo sinais do Bac Bo Live" }
        : { level: "warn", message: "[SISTEMA] Envio automático desligado" },
    ]);
    return { enabled: data.enabled, steps: null };
  });

export const validateToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ token: z.string().trim().max(200) }).parse(d))
  .handler(async ({ data }) => checkToken(data.token));

export const runConnectionTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => runFullCheck(context.supabase, context.userId, { sendTest: true }));

export const clearLogs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await wipeLogs(context.supabase, context.userId);
    return { ok: true };
  });

export const restoreDefaults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await resetAll(context.supabase, context.userId);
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
