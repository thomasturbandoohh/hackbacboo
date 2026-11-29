import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Terminal HUD frame: bracketed corners plus a title bar. */
export function HudPanel({ title, tag, children, className }: { title: string; tag?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("hud-frame relative border border-border bg-card/85 backdrop-blur-sm", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
        <h2 className="min-w-0 truncate text-xs font-bold tracking-[0.2em] text-primary uppercase">
          <span className="text-muted-foreground">//</span> {title}
        </h2>
        {tag ? <div className="shrink-0 text-[11px] text-muted-foreground">{tag}</div> : null}
      </header>
      {children}
    </section>
  );
}

export function TermInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      spellCheck={false}
      autoComplete="off"
      className={cn(
        "h-10 w-full min-w-0 border border-input bg-background/80 px-3 text-sm text-foreground placeholder:text-muted-foreground/60 focus-visible:border-primary focus-visible:outline-hidden focus-visible:shadow-glow",
        className,
      )}
      {...props}
    />
  );
}

export function TermButton({ className, variant = "solid", ...props }: ComponentProps<"button"> & { variant?: "solid" | "ghost" }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-10 items-center justify-center gap-2 border px-4 text-xs font-bold tracking-widest uppercase transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50",
        variant === "solid"
          ? "border-primary bg-primary text-primary-foreground shadow-glow hover:bg-primary-glow"
          : "border-border bg-transparent text-primary hover:border-primary hover:bg-primary/10",
        className,
      )}
      {...props}
    />
  );
}
