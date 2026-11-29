import { queryOptions, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Activity, Dices, Eye, EyeOff, LogOut, Power, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { HudPanel, TermButton, TermInput } from "@/components/hud";
import { MatrixRain } from "@/components/matrix-rain";
import { supabase } from "@/integrations/supabase/client";
import {
  clearLogs,
  getSettings,
  runLynxTest,
  runSimulation,
  runTelegramTest,
  saveSettings,
  setPower,
  syncBot,
  validateToken,
} from "@/lib/bot.functions";
import { cn } from "@/lib/utils";

const settingsQuery = queryOptions({ queryKey: ["bot-settings"], queryFn: () => getSettings() });

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Painel | Bac Bo Signal Terminal" },
      { name: "description", content: "Configure o robô de sinais Bac Bo Live e acompanhe os disparos no Telegram em tempo real." },
      { property: "og:title", content: "Painel | Bac Bo Signal Terminal" },
      { property: "og:description", content: "Configure o robô de sinais Bac Bo Live e acompanhe os disparos no Telegram em tempo real." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(settingsQuery),
  component: Dashboard,
  pendingComponent: () => <Shell><p className="p-6 text-sm text-muted-foreground">&gt; carregando painel...</p></Shell>,
  errorComponent: DashboardError,
  notFoundComponent: () => <Shell><p className="p-6 text-sm">Painel não encontrado.</p></Shell>,
});

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen">
      <MatrixRain />
      <div className="relative z-10 mx-auto w-full max-w-[1240px] px-4 py-5 sm:px-6">{children}</div>
    </div>
  );
}

function DashboardError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <Shell>
      <HudPanel title="Falha de conexão">
        <div className="space-y-4 p-5">
          <p className="text-sm text-destructive">Não foi possível carregar o painel.</p>
          <TermButton onClick={() => { void router.invalidate(); reset(); }}>Tentar novamente</TermButton>
        </div>
      </HudPanel>
    </Shell>
  );
}

type Settings = Awaited<ReturnType<typeof getSettings>>;
type Form = Omit<Settings, "enabled">;
type StickerMode = "trophy" | "cash" | "rocket" | "custom";

const STICKERS: { id: StickerMode; label: string }[] = [
  { id: "trophy", label: "🏆 Troféu" },
  { id: "cash", label: "💰 Cash" },
  { id: "rocket", label: "🚀 Foguete" },
  { id: "custom", label: "Personalizado" },
];

const LEVEL_CLASS: Record<string, string> = {
  info: "text-foreground/85",
  ok: "text-primary text-glow",
  warn: "text-warn",
  net: "text-info",
  error: "text-destructive",
};

function Field({ id, label, hint, children }: { id: string; label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{label}</label>
      {children}
      {hint ? <div className="min-h-4 text-[11px] leading-snug text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

function SecretInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex">
      <TermInput id={id} type={shown ? "text" : "password"} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="border-r-0" />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Ocultar" : "Mostrar"}
        aria-pressed={shown}
        className="flex h-10 w-10 shrink-0 items-center justify-center border border-input text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
      >
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function Dashboard() {
  const { data: initial } = useSuspenseQuery(settingsQuery);
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { enabled: initialEnabled, ...initialForm } = initial;
  const [form, setForm] = useState<Form>(initialForm);
  const [enabled, setEnabled] = useState(initialEnabled);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  // ----- autosave -----
  const save = useServerFn(saveSettings);
  const saveMutation = useMutation({
    mutationFn: (data: Form) => save({ data: { ...data, sticker_mode: data.sticker_mode as StickerMode } }),
    onError: () => toast.error("Não foi possível salvar as configurações"),
  });
  const savedRef = useRef(JSON.stringify(initialForm));
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const snapshot = JSON.stringify(form);
    if (snapshot === savedRef.current) return;
    setDirty(true);
    const timer = window.setTimeout(() => {
      saveMutation.mutate(form, {
        onSuccess: () => {
          savedRef.current = snapshot;
          setDirty(false);
        },
      });
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);
  const saveState = saveMutation.isError ? "ERRO AO SALVAR" : dirty || saveMutation.isPending ? "SALVANDO..." : "✓ SALVO";

  // ----- instant token validation -----
  const validate = useServerFn(validateToken);
  const [tokenCheck, setTokenCheck] = useState<{ state: "idle" | "checking" | "ok" | "bad"; message: string }>({ state: "idle", message: "" });
  useEffect(() => {
    const token = form.telegram_token.trim();
    if (!token) {
      setTokenCheck({ state: "idle", message: "" });
      return;
    }
    let cancelled = false;
    setTokenCheck({ state: "checking", message: "validando..." });
    const timer = window.setTimeout(() => {
      validate({ data: { token } })
        .then((r) => !cancelled && setTokenCheck({ state: r.ok ? "ok" : "bad", message: r.message }))
        .catch(() => !cancelled && setTokenCheck({ state: "bad", message: "Não foi possível validar agora" }));
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.telegram_token, validate]);

  // ----- live feed: each heartbeat also runs the engine while the system is online -----
  const sync = useServerFn(syncBot);
  const feed = useQuery({
    queryKey: ["bot-feed"],
    queryFn: () => sync(),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
  });
  const refreshFeed = () => queryClient.invalidateQueries({ queryKey: ["bot-feed"] });

  // ----- power -----
  const power = useServerFn(setPower);
  const powerMutation = useMutation({
    mutationFn: (next: boolean) => power({ data: { enabled: next } }),
    onSuccess: (r) => {
      setEnabled(r.enabled);
      void refreshFeed();
    },
    onError: () => toast.error("Não foi possível alterar o sistema"),
  });
  const togglePower = () => {
    if (!enabled) {
      const missing = [
        !form.telegram_token.trim() && "Token do Bot",
        !form.chat_id.trim() && "Chat ID",
        !form.lynx_endpoint.trim() && "Endpoint da Lynxmetrics",
      ].filter(Boolean);
      if (missing.length > 0) {
        toast.error(`Preencha antes de ligar: ${missing.join(", ")}`);
        return;
      }
      if (dirty) {
        toast.message("Aguarde: salvando as configurações...");
        return;
      }
    }
    powerMutation.mutate(!enabled);
  };

  // ----- immediate actions -----
  const telegramTest = useServerFn(runTelegramTest);
  const lynxTest = useServerFn(runLynxTest);
  const simulation = useServerFn(runSimulation);
  const wipe = useServerFn(clearLogs);
  const onDone = (r: { ok: boolean; message: string }) => {
    (r.ok ? toast.success : toast.error)(r.message);
    void refreshFeed();
  };
  const onFail = () => toast.error("A ação falhou. Tente novamente.");
  const telegramMutation = useMutation({ mutationFn: () => telegramTest(), onSuccess: onDone, onError: onFail });
  const lynxMutation = useMutation({ mutationFn: () => lynxTest(), onSuccess: onDone, onError: onFail });
  const simulationMutation = useMutation({ mutationFn: () => simulation(), onSuccess: onDone, onError: onFail });
  const wipeMutation = useMutation({ mutationFn: () => wipe(), onSuccess: () => refreshFeed() });

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  };

  const logs = feed.data?.logs ?? [];
  const score = feed.data?.score ?? { greens: 0, reds: 0, rate: 0 };

  // ----- terminal auto-scroll (only while the reader is at the bottom) -----
  const termRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastId = logs.at(-1)?.id;
  useEffect(() => {
    const el = termRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  return (
    <Shell>
      <header className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <h1 className="text-glow truncate text-lg font-extrabold tracking-tight text-primary sm:text-xl">BACBO//SIGNAL_TERMINAL</h1>
          <p className="truncate text-[11px] text-muted-foreground">operador: {user.email}</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className={cn("hidden items-center gap-2 border px-3 py-1.5 text-[11px] font-bold tracking-widest sm:inline-flex", enabled ? "border-primary text-primary" : "border-border text-muted-foreground")}>
            <span className={cn("size-2 rounded-full", enabled ? "bg-primary shadow-glow" : "bg-muted-foreground")} />
            {enabled ? "ONLINE" : "OFFLINE"}
          </span>
          <TermButton variant="ghost" onClick={signOut}><LogOut className="size-4" /> Sair</TermButton>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="order-2 lg:order-1">
          <HudPanel title="Configuração" tag={<span role="status" className={saveMutation.isError ? "text-destructive" : ""}>{saveState}</span>}>
            <div className="space-y-4 p-4">
              <Field
                id="telegram_token"
                label="Token do Bot do Telegram"
                hint={
                  <span role="status" className={tokenCheck.state === "ok" ? "text-primary" : tokenCheck.state === "bad" ? "text-destructive" : ""}>
                    {tokenCheck.state === "idle" ? "Gerado pelo @BotFather" : `${tokenCheck.state === "ok" ? "✓ " : tokenCheck.state === "bad" ? "✗ " : ""}${tokenCheck.message}`}
                  </span>
                }
              >
                <SecretInput id="telegram_token" value={form.telegram_token} onChange={(v) => set("telegram_token", v)} placeholder="123456789:AA..." />
              </Field>
              <Field id="chat_id" label="Chat ID do canal / grupo" hint="O bot precisa ser administrador do canal.">
                <TermInput id="chat_id" value={form.chat_id} onChange={(e) => set("chat_id", e.target.value)} placeholder="-1001234567890" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="lynx_endpoint" label="Lynxmetrics: URL do endpoint" hint="Endereço que devolve os resultados do Bac Bo.">
                  <TermInput id="lynx_endpoint" type="url" value={form.lynx_endpoint} onChange={(e) => set("lynx_endpoint", e.target.value)} placeholder="https://..." />
                </Field>
                <Field id="lynx_api_key" label="Lynxmetrics: API Key">
                  <SecretInput id="lynx_api_key" value={form.lynx_api_key} onChange={(v) => set("lynx_api_key", v)} placeholder="chave de acesso" />
                </Field>
              </div>
              <Field id="elephabet_link" label="Link da plataforma Elephabet" hint="Vai no botão 🎲 JOGAR NA ELEPHABET de cada sinal.">
                <TermInput id="elephabet_link" type="url" value={form.elephabet_link} onChange={(e) => set("elephabet_link", e.target.value)} placeholder="https://..." />
              </Field>
              <div className="space-y-1.5">
                <p id="sticker-label" className="text-[11px] font-bold tracking-widest text-muted-foreground uppercase">Sticker de Green</p>
                <div role="radiogroup" aria-labelledby="sticker-label" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {STICKERS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      role="radio"
                      aria-checked={form.sticker_mode === s.id}
                      onClick={() => set("sticker_mode", s.id)}
                      className={cn(
                        "h-10 border text-xs font-bold focus-visible:outline-2 focus-visible:outline-primary",
                        form.sticker_mode === s.id ? "border-primary bg-primary/15 text-primary shadow-glow" : "border-border text-muted-foreground hover:text-primary",
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                {form.sticker_mode === "custom" ? (
                  <TermInput aria-label="File ID do sticker" value={form.sticker_file_id} onChange={(e) => set("sticker_file_id", e.target.value)} placeholder="File ID do sticker (CAACAgI...)" />
                ) : (
                  <p className="text-[11px] text-muted-foreground">Envia o emoji animado no canal a cada Green.</p>
                )}
              </div>
            </div>
          </HudPanel>
        </div>

        <div className="order-1 space-y-5 lg:order-2">
          <HudPanel title="Chave mestra" tag="BAC BO LIVE">
            <div className="p-4">
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label="Envio automático de sinais"
                disabled={powerMutation.isPending}
                onClick={togglePower}
                className={cn(
                  "flex w-full items-center gap-4 border-2 p-4 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60",
                  enabled ? "border-primary bg-primary/10 shadow-glow-lg" : "border-border bg-background/60",
                )}
              >
                <span className={cn("relative h-10 w-20 shrink-0 border-2 transition-colors", enabled ? "border-primary bg-primary/25" : "border-muted-foreground/50")}>
                  <span className={cn("absolute top-1 flex size-7 items-center justify-center transition-all", enabled ? "left-10 bg-primary text-primary-foreground shadow-glow" : "left-1 bg-muted-foreground/60 text-background")}>
                    <Power className="size-4" />
                  </span>
                </span>
                <span className="min-w-0">
                  <span className={cn("block text-base font-extrabold tracking-wide sm:text-lg", enabled ? "text-glow text-primary" : "text-muted-foreground")}>
                    {enabled ? "SISTEMA ONLINE" : "SISTEMA OFFLINE"}
                  </span>
                  <span className="block text-[11px] tracking-widest text-muted-foreground">
                    {enabled ? "TRANSMITINDO SINAIS" : "envio automático desligado"}
                  </span>
                </span>
              </button>
              <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                Regras: máx. 1 Martingale (G1) · 🟡 proteção no Empate · 1 rodada de pausa pós-Green. O robô transmite enquanto este painel estiver aberto.
              </p>
            </div>
          </HudPanel>

          <HudPanel title="Placar do dia">
            <dl className="grid grid-cols-3 divide-x divide-border text-center">
              <div className="p-4"><dt className="text-[11px] tracking-widest text-muted-foreground">GREENS</dt><dd className="text-glow text-3xl font-extrabold text-primary">{score.greens}</dd></div>
              <div className="p-4"><dt className="text-[11px] tracking-widest text-muted-foreground">REDS</dt><dd className="text-3xl font-extrabold text-destructive">{score.reds}</dd></div>
              <div className="p-4"><dt className="text-[11px] tracking-widest text-muted-foreground">ACERTO</dt><dd className="text-3xl font-extrabold text-info">{score.greens + score.reds === 0 ? "--" : `${score.rate}%`}</dd></div>
            </dl>
          </HudPanel>

          <HudPanel title="Ação imediata">
            <div className="grid gap-2 p-4">
              <TermButton variant="ghost" disabled={telegramMutation.isPending} onClick={() => telegramMutation.mutate()}>
                <Send className="size-4" /> {telegramMutation.isPending ? "Enviando..." : "Testar Conexão Telegram"}
              </TermButton>
              <TermButton variant="ghost" disabled={lynxMutation.isPending} onClick={() => lynxMutation.mutate()}>
                <Activity className="size-4" /> {lynxMutation.isPending ? "Consultando..." : "Testar API Lynxmetrics"}
              </TermButton>
              <TermButton variant="ghost" disabled={simulationMutation.isPending} onClick={() => simulationMutation.mutate()}>
                <Dices className="size-4" /> {simulationMutation.isPending ? "Simulando..." : "Simular Sinal Bac Bo"}
              </TermButton>
            </div>
          </HudPanel>
        </div>
      </div>

      <HudPanel
        className="mt-5"
        title="Terminal de logs"
        tag={
          <button type="button" onClick={() => wipeMutation.mutate()} disabled={logs.length === 0 || wipeMutation.isPending} className="inline-flex items-center gap-1 hover:text-primary disabled:opacity-40">
            <Trash2 className="size-3" /> limpar
          </button>
        }
      >
        <div
          ref={termRef}
          role="log"
          aria-label="Eventos do robô"
          tabIndex={0}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          className="h-80 overflow-y-auto bg-background/90 p-4 text-xs leading-relaxed focus-visible:outline-2 focus-visible:outline-primary"
        >
          {feed.isError ? <p className="text-destructive">[ERRO] Sem conexão com o servidor. Tentando novamente...</p> : null}
          {feed.isPending ? <p className="text-muted-foreground">&gt; conectando ao servidor...</p> : null}
          {logs.map((log) => (
            <p key={log.id} className={cn("break-words whitespace-pre-wrap", LEVEL_CLASS[log.level] ?? LEVEL_CLASS["info"])}>
              <span className="text-muted-foreground">{new Date(log.created_at).toLocaleTimeString("pt-BR")} </span>
              {log.message}
            </p>
          ))}
          {feed.isSuccess ? (
            <p className="text-muted-foreground">
              &gt; {logs.length === 0 ? "nenhum evento ainda. Ligue o sistema ou rode um teste." : enabled ? "monitorando rodadas" : "em espera"}
              <span className="cursor-blink text-primary">_</span>
            </p>
          ) : null}
        </div>
      </HudPanel>
    </Shell>
  );
}
