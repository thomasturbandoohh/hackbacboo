import { queryOptions, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, LogOut, Power, Send, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { HudPanel, TermButton, TermInput } from "@/components/hud";
import { MatrixRain } from "@/components/matrix-rain";
import { supabase } from "@/integrations/supabase/client";
import {
  clearLogs,
  getSettings,
  runConnectionTest,
  saveSettings,
  setPower,
  syncBot,
  validateToken,
} from "@/lib/bot.functions";
import { checkSettings } from "@/lib/config-rules";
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
type Step = { label: string; ok: boolean; message: string };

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

type Check = { state: "empty" | "ok" | "bad" | "checking"; message: string };

function Field({ id, label, check, children }: { id: string; label: string; check: Check; children: React.ReactNode }) {
  const mark = check.state === "ok" ? "✓ " : check.state === "bad" ? "✗ " : "";
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[11px] font-bold tracking-widest text-muted-foreground uppercase">{label}</label>
      {children}
      <p
        id={`${id}-status`}
        role="status"
        className={cn("min-h-4 text-[11px] leading-snug", check.state === "ok" ? "text-primary" : check.state === "bad" ? "text-destructive" : "text-muted-foreground")}
      >
        {mark}
        {check.message}
      </p>
    </div>
  );
}

function SecretInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex">
      <TermInput id={id} type={shown ? "text" : "password"} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-status`} className="border-r-0" />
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
  const [steps, setSteps] = useState<Step[] | null>(null);
  const snapshot = JSON.stringify(form);
  useEffect(() => {
    if (snapshot === savedRef.current) return;
    setDirty(true);
    setSteps(null); // an edited configuration must be tested again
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
  }, [snapshot]);
  const saveState = saveMutation.isError ? "ERRO AO SALVAR" : dirty || saveMutation.isPending ? "SALVANDO..." : "✓ SALVO";

  // ----- field warnings: format rules instantly, the token also against Telegram -----
  const problems = checkSettings(form);
  const validate = useServerFn(validateToken);
  const [tokenCheck, setTokenCheck] = useState<Check>({ state: "empty", message: "" });
  const tokenFormatOk = problems.telegram_token === null;
  useEffect(() => {
    const token = form.telegram_token.trim();
    if (!tokenFormatOk) return;
    let cancelled = false;
    setTokenCheck({ state: "checking", message: "validando no Telegram..." });
    const timer = window.setTimeout(() => {
      validate({ data: { token } })
        .then((r) => !cancelled && setTokenCheck({ state: r.ok ? "ok" : "bad", message: r.message }))
        .catch(() => !cancelled && setTokenCheck({ state: "bad", message: "Não foi possível validar agora" }));
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.telegram_token, tokenFormatOk, validate]);

  const fieldCheck = (value: string, problem: string | null, okText: string, emptyText: string): Check =>
    !value.trim() ? { state: "empty", message: emptyText } : problem ? { state: "bad", message: problem } : { state: "ok", message: okText };
  const checks = {
    telegram_token: !tokenFormatOk ? fieldCheck(form.telegram_token, problems.telegram_token, "", "Gerado pelo @BotFather") : tokenCheck,
    chat_id: fieldCheck(form.chat_id, problems.chat_id, "Formato correto", "O bot precisa ser administrador do canal"),
    lynx_endpoint: fieldCheck(form.lynx_endpoint, problems.lynx_endpoint, "Endereço válido", "Endereço que devolve os resultados do Bac Bo"),
    lynx_api_key: { state: form.lynx_api_key.trim() ? "ok" : "empty", message: form.lynx_api_key.trim() ? "Chave informada" : "Preencha se a sua API exigir chave" } as Check,
    elephabet_link: fieldCheck(form.elephabet_link, problems.elephabet_link, "Link válido", "Vai no botão 🎲 JOGAR NA ELEPHABET de cada sinal"),
    sticker_file_id: fieldCheck(form.sticker_file_id, problems.sticker_file_id, "Formato correto", "Cole o File ID do sticker"),
  };
  const required: Check[] = [checks.telegram_token, checks.chat_id, checks.lynx_endpoint, checks.elephabet_link, ...(form.sticker_mode === "custom" ? [checks.sticker_file_id] : [])];
  const done = required.filter((c) => c.state === "ok").length;
  const complete = done === required.length;
  const readyToTest = complete && !dirty && !saveMutation.isPending && !saveMutation.isError;

  // ----- live feed: each heartbeat also runs the engine while the system is online -----
  const sync = useServerFn(syncBot);
  const feed = useQuery({
    queryKey: ["bot-feed"],
    queryFn: () => sync(),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
  });
  const refreshFeed = () => queryClient.invalidateQueries({ queryKey: ["bot-feed"] });

  // ----- one test for everything -----
  const connectionTest = useServerFn(runConnectionTest);
  const testMutation = useMutation({
    mutationFn: () => connectionTest(),
    onSuccess: (r) => {
      setSteps(r.steps);
      (r.ok ? toast.success : toast.error)(r.ok ? "Conexão testada: tudo certo" : "O teste encontrou problemas");
      void refreshFeed();
    },
    onError: () => toast.error("O teste falhou. Tente novamente."),
  });
  const tested = steps !== null && steps.every((s) => s.ok);

  // ----- power -----
  const power = useServerFn(setPower);
  const powerMutation = useMutation({
    mutationFn: (next: boolean) => power({ data: { enabled: next } }),
    onSuccess: (r) => {
      setEnabled(r.enabled);
      if (r.steps) {
        setSteps(r.steps);
        toast.error("Não foi possível ligar: uma conexão falhou");
      }
      void refreshFeed();
    },
    onError: () => toast.error("Não foi possível alterar o envio automático"),
  });

  const wipe = useServerFn(clearLogs);
  const wipeMutation = useMutation({ mutationFn: () => wipe(), onSuccess: () => refreshFeed() });

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  };

  const logs = feed.data?.logs ?? [];

  // ----- terminal auto-scroll (only while the reader is at the bottom) -----
  const termRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastId = logs.at(-1)?.id;
  useEffect(() => {
    const el = termRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const describe = (id: string, check: Check) => ({ "aria-describedby": `${id}-status`, "aria-invalid": check.state === "bad" });

  return (
    <Shell>
      <header className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <h1 className="text-glow truncate text-lg font-extrabold tracking-tight text-primary sm:text-xl">BACBO//SIGNAL_TERMINAL</h1>
          <p className="truncate text-[11px] text-muted-foreground">operador: {user.email}</p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {enabled ? (
            <span className="hidden items-center gap-2 border border-primary px-3 py-1.5 text-[11px] font-bold tracking-widest text-primary sm:inline-flex">
              <span className="size-2 rounded-full bg-primary shadow-glow" /> TRANSMITINDO
            </span>
          ) : null}
          <TermButton variant="ghost" onClick={signOut}><LogOut className="size-4" /> Sair</TermButton>
        </div>
      </header>

      <HudPanel title="Configuração" tag={<span role="status" className={saveMutation.isError ? "text-destructive" : ""}>{saveState}</span>}>
        <div className="space-y-4 p-4">
          <div className="grid gap-x-5 gap-y-4 md:grid-cols-2">
            <Field id="telegram_token" label="Token do Bot do Telegram" check={checks.telegram_token}>
              <SecretInput id="telegram_token" value={form.telegram_token} onChange={(v) => set("telegram_token", v)} placeholder="123456789:AA..." />
            </Field>
            <Field id="chat_id" label="Chat ID do canal / grupo" check={checks.chat_id}>
              <TermInput id="chat_id" value={form.chat_id} onChange={(e) => set("chat_id", e.target.value)} placeholder="-1001234567890" {...describe("chat_id", checks.chat_id)} />
            </Field>
            <Field id="lynx_endpoint" label="Lynxmetrics: URL do endpoint" check={checks.lynx_endpoint}>
              <TermInput id="lynx_endpoint" type="url" value={form.lynx_endpoint} onChange={(e) => set("lynx_endpoint", e.target.value)} placeholder="https://..." {...describe("lynx_endpoint", checks.lynx_endpoint)} />
            </Field>
            <Field id="lynx_api_key" label="Lynxmetrics: API Key" check={checks.lynx_api_key}>
              <SecretInput id="lynx_api_key" value={form.lynx_api_key} onChange={(v) => set("lynx_api_key", v)} placeholder="chave de acesso" />
            </Field>
            <Field id="elephabet_link" label="Link da plataforma Elephabet" check={checks.elephabet_link}>
              <TermInput id="elephabet_link" type="url" value={form.elephabet_link} onChange={(e) => set("elephabet_link", e.target.value)} placeholder="https://..." {...describe("elephabet_link", checks.elephabet_link)} />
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
                <>
                  <TermInput id="sticker_file_id" aria-label="File ID do sticker" value={form.sticker_file_id} onChange={(e) => set("sticker_file_id", e.target.value)} placeholder="CAACAgI..." {...describe("sticker_file_id", checks.sticker_file_id)} />
                  <p id="sticker_file_id-status" role="status" className={cn("min-h-4 text-[11px]", checks.sticker_file_id.state === "ok" ? "text-primary" : checks.sticker_file_id.state === "bad" ? "text-destructive" : "text-muted-foreground")}>
                    {checks.sticker_file_id.state === "ok" ? "✓ " : checks.sticker_file_id.state === "bad" ? "✗ " : ""}
                    {checks.sticker_file_id.message}
                  </p>
                </>
              ) : (
                <p className="min-h-4 text-[11px] text-primary">✓ Envia o emoji animado no canal a cada Green</p>
              )}
            </div>
          </div>

          <div className="space-y-4 border-t border-border pt-4">
            {readyToTest ? (
              <TermButton className="w-full" disabled={testMutation.isPending} onClick={() => testMutation.mutate()}>
                <Send className="size-4" /> {testMutation.isPending ? "Testando tudo..." : "Testar Conexão"}
              </TermButton>
            ) : (
              <p role="status" className="text-xs text-muted-foreground">
                {complete
                  ? "Salvando as configurações..."
                  : `${done} de ${required.length} campos corretos. O botão Testar Conexão aparece quando todos estiverem certos.`}
              </p>
            )}

            {steps ? (
              <ul aria-label="Resultado do teste" className="space-y-1 border border-border bg-background/70 p-3 text-xs">
                {steps.map((s) => (
                  <li key={s.label} className={cn("break-words", s.ok ? "text-primary" : "text-destructive")}>
                    {s.ok ? "✓" : "✗"} <span className="font-bold">{s.label}:</span> {s.message}
                  </li>
                ))}
              </ul>
            ) : null}

            {tested || enabled ? (
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label="Envio automático de sinais"
                disabled={powerMutation.isPending || (!enabled && !readyToTest)}
                onClick={() => powerMutation.mutate(!enabled)}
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
                  <span className={cn("block text-base font-extrabold tracking-wide sm:text-lg", enabled ? "text-glow text-primary" : "text-foreground")}>
                    {powerMutation.isPending ? "VERIFICANDO..." : enabled ? "SISTEMA ONLINE" : "LIGAR ENVIO AUTOMÁTICO"}
                  </span>
                  <span className="block text-[11px] tracking-widest text-muted-foreground">
                    {enabled ? "TRANSMITINDO SINAIS · toque para desligar" : "Bac Bo Live · máx. G1 · 🟡 Empate protegido · 1 rodada de pausa pós-Green"}
                  </span>
                </span>
              </button>
            ) : null}
            {enabled ? <p className="text-[11px] text-muted-foreground">O robô transmite enquanto este painel estiver aberto.</p> : null}
          </div>
        </div>
      </HudPanel>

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
              &gt; {logs.length === 0 ? "nenhum evento ainda. Preencha a configuração e teste a conexão." : enabled ? "monitorando rodadas" : "em espera"}
              <span className="cursor-blink text-primary">_</span>
            </p>
          ) : null}
        </div>
      </HudPanel>
    </Shell>
  );
}
