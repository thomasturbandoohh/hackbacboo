import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";

import { HudPanel, TermButton, TermInput } from "@/components/hud";
import { MatrixRain } from "@/components/matrix-rain";
import { supabase } from "@/integrations/supabase/client";
import { claimAccess, getAccessStatus } from "@/lib/access.functions";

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

function AuthPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const claim = useServerFn(claimAccess);
  const fetchStatus = useServerFn(getAccessStatus);
  const status = useQuery({ queryKey: ["access-status"], queryFn: () => fetchStatus() });

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const mail = email.trim().toLowerCase();
    if (!/^[^@\s]+@gmail\.com$/.test(mail)) {
      setError("ACESSO NEGADO: use um endereço @gmail.com");
      return;
    }
    if (password.length < 8) {
      setError("A senha precisa de pelo menos 8 caracteres");
      return;
    }
    setBusy(true);
    try {
      let result = await supabase.auth.signInWithPassword({ email: mail, password });
      if (result.error) {
        // The very first Gmail + password entered becomes the administrator.
        const { created } = await claim({ data: { email: mail, password } });
        if (created) result = await supabase.auth.signInWithPassword({ email: mail, password });
      }
      if (result.error) {
        setError("ACESSO NEGADO: Gmail ou senha incorretos");
        return;
      }
      await navigate({ to: "/dashboard", replace: true });
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };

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

            <form onSubmit={submit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="email" className="text-xs tracking-widest text-muted-foreground">GMAIL</label>
                <TermInput id="email" type="email" inputMode="email" autoComplete="email" placeholder="voce@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="password" className="text-xs tracking-widest text-muted-foreground">SENHA MESTRA</label>
                <TermInput id="password" type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>

              {error ? <p role="alert" className="border border-destructive/60 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}

              <TermButton type="submit" disabled={busy} className="w-full">
                {busy ? "PROCESSANDO..." : "ENTRAR"}
              </TermButton>
            </form>
            {status.data && !status.data.claimed ? (
              <p role="status" className="border border-warn/50 bg-warn/10 px-3 py-2 text-xs leading-relaxed text-warn">
                Painel sem administrador. O Gmail e a senha que você digitar agora ficam definidos como o acesso único e não poderão ser alterados.
              </p>
            ) : null}
          </div>
        </HudPanel>
        <p className="mt-4 text-center text-[11px] text-muted-foreground">
          conexão criptografada :: sessão protegida
        </p>
      </main>
    </div>
  );
}
