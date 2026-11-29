import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { HudPanel, TermButton, TermInput } from "@/components/hud";
import { MatrixRain } from "@/components/matrix-rain";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Nova senha | Bac Bo Signal Terminal" },
      { name: "description", content: "Defina uma nova senha mestra para o painel do robô Bac Bo Live." },
      { property: "og:title", content: "Nova senha | Bac Bo Signal Terminal" },
      { property: "og:description", content: "Defina uma nova senha mestra para o painel do robô Bac Bo Live." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"checking" | "ready" | "invalid">("checking");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const fromLink = window.location.hash.includes("type=recovery") || window.location.search.includes("code=");
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) setStatus("ready");
    });
    void supabase.auth.getSession().then(({ data: s }) => {
      if (s.session) setStatus("ready");
      else if (!fromLink) setStatus("invalid");
    });
    const timer = window.setTimeout(() => setStatus((cur) => (cur === "checking" ? "invalid" : cur)), 6000);
    return () => {
      data.subscription.unsubscribe();
      window.clearTimeout(timer);
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError("A senha mestra precisa de pelo menos 8 caracteres");
      return;
    }
    setBusy(true);
    setError("");
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) {
      setError(`Não foi possível salvar: ${err.message}`);
      return;
    }
    await navigate({ to: "/dashboard", replace: true });
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <MatrixRain />
      <main className="relative z-10 w-full max-w-md">
        <HudPanel title="Nova senha mestra">
          <div className="space-y-5 p-5">
            <h1 className="text-glow text-2xl font-extrabold text-primary">&gt; REDEFINIR SENHA</h1>
            {status === "checking" ? <p className="text-sm text-muted-foreground">Verificando link...</p> : null}
            {status === "invalid" ? (
              <div className="space-y-4">
                <p role="alert" className="text-sm text-destructive">Link inválido ou expirado. Peça um novo na tela de acesso.</p>
                <Link to="/auth" className="text-xs text-primary underline underline-offset-4">&lt; voltar para o login</Link>
              </div>
            ) : null}
            {status === "ready" ? (
              <form onSubmit={submit} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label htmlFor="new-password" className="text-xs tracking-widest text-muted-foreground">NOVA SENHA MESTRA</label>
                  <TermInput id="new-password" type="password" autoComplete="new-password" placeholder="mín. 8 caracteres" value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                {error ? <p role="alert" className="border border-destructive/60 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}
                <TermButton type="submit" disabled={busy} className="w-full">{busy ? "SALVANDO..." : "SALVAR E ENTRAR"}</TermButton>
              </form>
            ) : null}
          </div>
        </HudPanel>
      </main>
    </div>
  );
}
