/**
 * Autonomous Background Worker for Bac Bo Live Signals
 *
 * Runs 24/7 without requiring the browser dashboard to remain open.
 * Periodically polls the Lynxmetrics feed via runTick every 5 seconds.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { runTick } from "@/lib/bot.server";

const env = process.env;
const TICK_INTERVAL_MS = Number(env["TICK_INTERVAL_MS"] ?? 5000);
const SUPABASE_URL = env["SUPABASE_URL"] || env["VITE_SUPABASE_URL"];
const SUPABASE_SERVICE_ROLE_KEY = env["SUPABASE_SERVICE_ROLE_KEY"];
const SUPABASE_PUBLISHABLE_KEY = env["SUPABASE_PUBLISHABLE_KEY"] || env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const ADMIN_EMAIL = env["ADMIN_EMAIL"];
const ADMIN_PASSWORD = env["ADMIN_PASSWORD"];
const BOT_USER_ID = env["BOT_USER_ID"];

if (!SUPABASE_URL) {
  console.error("❌ [WORKER] SUPABASE_URL não configurada no ambiente.");
  process.exit(1);
}

type Db = SupabaseClient<Database>;

let db: Db | null = null;
let resolvedUserId: string | null = BOT_USER_ID || null;
let isStopping = false;
let isBusy = false;

async function initSupabase(): Promise<{ client: Db; defaultUserId: string | null }> {
  if (SUPABASE_SERVICE_ROLE_KEY) {
    console.log("🔑 [WORKER] Autenticado via SUPABASE_SERVICE_ROLE_KEY (acesso administrativo).");
    const client = createClient<Database>(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return { client, defaultUserId: resolvedUserId };
  }

  const anonKey = SUPABASE_PUBLISHABLE_KEY;
  if (!anonKey) {
    console.error("❌ [WORKER] Nenhuma chave do Supabase fornecida (SUPABASE_SERVICE_ROLE_KEY ou SUPABASE_PUBLISHABLE_KEY).");
    process.exit(1);
  }

  const client = createClient<Database>(SUPABASE_URL!, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  });

  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    console.log(`🔐 [WORKER] Conectando com conta do administrador (${ADMIN_EMAIL})...`);
    const { data, error } = await client.auth.signInWithPassword({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    });
    if (error || !data.user) {
      console.error("❌ [WORKER] Falha ao autenticar com ADMIN_EMAIL/ADMIN_PASSWORD:", error?.message);
      process.exit(1);
    }
    console.log(`✅ [WORKER] Administrador autenticado com sucesso (ID: ${data.user.id})`);
    return { client, defaultUserId: data.user.id };
  }

  if (resolvedUserId) {
    console.log(`⚠️ [WORKER] Usando BOT_USER_ID=${resolvedUserId} com chave pública.`);
    return { client, defaultUserId: resolvedUserId };
  }

  console.warn(
    "⚠️ [WORKER] SUPABASE_SERVICE_ROLE_KEY ou ADMIN_EMAIL/ADMIN_PASSWORD não foram configurados.\n" +
    "   Configure SUPABASE_SERVICE_ROLE_KEY para o worker consultar os sinais em segundo plano."
  );
  return { client, defaultUserId: null };
}

async function tick() {
  if (isStopping || isBusy || !db) return;
  isBusy = true;

  try {
    if (resolvedUserId) {
      await runTick(db, resolvedUserId);
    } else if (SUPABASE_SERVICE_ROLE_KEY) {
      const { data: configs, error } = await db
        .from("bot_configs")
        .select("user_id, enabled")
        .eq("enabled", true);

      if (error) {
        console.error("❌ [WORKER] Erro ao buscar configurações ativas:", error.message);
      } else if (configs && configs.length > 0) {
        for (const cfg of configs) {
          try {
            await runTick(db, cfg.user_id);
          } catch (tickErr) {
            console.error(`❌ [WORKER] Erro no tick do usuário ${cfg.user_id}:`, tickErr);
          }
        }
      }
    }
  } catch (err) {
    console.error("❌ [WORKER] Exceção durante a execução do tick:", err);
  } finally {
    isBusy = false;
  }
}

async function start() {
  console.log("==========================================");
  console.log("🤖 Bac Bo Live - Autonomous Worker");
  console.log(`⏱️  Intervalo de checagem: ${TICK_INTERVAL_MS}ms`);
  console.log(`🌐 Supabase URL: ${SUPABASE_URL}`);
  console.log("==========================================");

  const init = await initSupabase();
  db = init.client;
  resolvedUserId = init.defaultUserId;

  console.log("🚀 [WORKER] Loop autônomo iniciado. Pressione Ctrl+C para encerrar.");

  await tick();

  const intervalId = setInterval(() => {
    void tick();
  }, TICK_INTERVAL_MS);

  const shutdown = () => {
    if (isStopping) return;
    isStopping = true;
    console.log("\n🛑 [WORKER] Encerrando worker com segurança...");
    clearInterval(intervalId);
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void start();
