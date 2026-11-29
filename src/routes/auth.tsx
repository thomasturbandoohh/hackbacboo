import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { HudPanel, TermButton, TermInput } from "@/components/hud";
import { MatrixRain } from "@/components/matrix-rain";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Acesso | Bac Bo Signal Terminal" },
      { name: "description", content: "Entre com seu Gmail e senha mestra para controlar o robô de sinais Bac Bo Live." },
      { property: "og:title", content: "Acesso | Bac Bo Signal Terminal" },
      { property: "og:description", content: "Entre com seu Gmail e senha mestra para controlar o robô de sinais Bac Bo Live." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Mode = "login" | "signup" | "forgot";

const GoogleLogo = () => (
  <svg aria-hidden="true" width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
  </svg>
);

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    setNotice("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    const mail = email.trim().toLowerCase();
    if (!/^[^@\s]+@gmail\.com$/.test(mail)) {
      setError("ACESSO NEGADO: use um endereço @gmail.com");
      return;
    }
    if (mode !== "forgot" && password.length < 8) {
      setError("A senha mestra precisa de pelo menos 8 caracteres");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({ email: mail, password });
        if (err) {
          setError(
            err.message.toLowerCase().includes("confirm")
              ? "Gmail ainda não confirmado. Abra o link que enviamos para sua caixa de entrada."
              : "ACESSO NEGADO: Gmail ou senha incorretos",
          );
          return;
        }
        await navigate({ to: "/dashboard", replace: true });
      } else if (mode === "signup") {
        const { data, error: err } = await supabase.auth.signUp({
          email: mail,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth` },
        });
        if (err) {
          setError(err.message.toLowerCase().includes("registered") ? "Este Gmail já tem acesso. Use ENTRAR." : `Falha no cadastro: ${err.message}`);
          return;
        }
        if (data.session) {
          await navigate({ to: "/dashboard", replace: true });
        } else {
          setNotice(`Link de confirmação enviado para ${mail}. Abra o e-mail para liberar o acesso.`);
        }
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(mail, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (err) {
          setError(`Não foi possível enviar: ${err.message}`);
          return;
        }
        setNotice(`Se ${mail} tiver acesso, o link para trocar a senha chegará em instantes.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError("");
    setBusy(true);
    const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: `${window.location.origin}/auth` });
    if (result.error) {
      setError("Não foi possível entrar com o Google. Tente novamente.");
      setBusy(false);
      return;
    }
    if (result.redirected) return;
    await navigate({ to: "/dashboard", replace: true });
  };

  const submitLabel = mode === "login" ? "ACESSAR TERMINAL" : mode === "signup" ? "CRIAR ACESSO" : "ENVIAR LINK";

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <MatrixRain />
      <main className="relative z-10 w-full max-w-md">
        <p className="mb-3 text-center text-xs tracking-[0.3em] text-muted-foreground">BAC BO LIVE // SIGNAL TERMINAL</p>
        <HudPanel title="Autenticação" tag="v1.0">
          <div className="space-y-5 p-5">
            <h1 className="text-glow text-2xl font-extrabold tracking-tight text-primary">
              &gt; ACESSO RESTRITO<span className="cursor-blink">_</span>
            </h1>

            {mode !== "forgot" ? (
              <div role="tablist" className="grid grid-cols-2 border border-border text-xs font-bold tracking-widest">
                {(["login", "signup"] as const).map((m) => (
                  <button
                    key={m}
                    role="tab"
                    type="button"
                    aria-selected={mode === m}
                    onClick={() => switchMode(m)}
                    className={`h-10 ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-primary"}`}
                  >
                    {m === "login" ? "ENTRAR" : "PRIMEIRO ACESSO"}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Informe seu Gmail para receber o link de troca da senha mestra.</p>
            )}

            <form onSubmit={submit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="email" className="text-xs tracking-widest text-muted-foreground">GMAIL</label>
                <TermInput id="email" type="email" inputMode="email" autoComplete="email" placeholder="voce@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              {mode !== "forgot" ? (
                <div className="space-y-1.5">
                  <label htmlFor="password" className="text-xs tracking-widest text-muted-foreground">SENHA MESTRA</label>
                  <TermInput
                    id="password"
                    type="password"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder={mode === "signup" ? "defina sua senha (mín. 8 caracteres)" : "••••••••"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
              ) : null}

              {error ? <p role="alert" className="border border-destructive/60 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}
              {notice ? <p role="status" className="border border-primary/50 bg-primary/10 px-3 py-2 text-xs text-primary">{notice}</p> : null}

              <TermButton type="submit" disabled={busy} className="w-full">
                {busy ? "PROCESSANDO..." : submitLabel}
              </TermButton>
            </form>

            {mode === "forgot" ? (
              <button type="button" onClick={() => switchMode("login")} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-primary">
                &lt; voltar para o login
              </button>
            ) : (
              <>
                <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                  <span className="h-px flex-1 bg-border" /> OU <span className="h-px flex-1 bg-border" />
                </div>
                <button
                  type="button"
                  onClick={google}
                  disabled={busy}
                  className="flex h-10 w-full items-center justify-center border pr-3 pl-3 text-sm font-medium disabled:opacity-50"
                  style={{ backgroundColor: "#131314", borderColor: "#8E918F", color: "#E3E3E3", gap: 10 }}
                >
                  <GoogleLogo />
                  Continuar com o Google
                </button>
                {mode === "login" ? (
                  <button type="button" onClick={() => switchMode("forgot")} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-primary">
                    Esqueci a senha mestra
                  </button>
                ) : (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    No primeiro acesso você define a sua própria senha mestra. Cada Gmail tem um painel separado, com suas próprias chaves.
                  </p>
                )}
              </>
            )}
          </div>
        </HudPanel>
        <p className="mt-4 text-center text-[11px] text-muted-foreground">
          conexão criptografada :: sessão protegida
        </p>
      </main>
    </div>
  );
}
