import { useEffect, useRef } from "react";

const GLYPHS = "アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF<>/{}[]$#";

/** Matrix code rain behind the whole screen. Drops speed up near the pointer; still frame for reduced motion. */
export function MatrixRain() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = 16;
    let drops: number[] = [];
    let pointerX = -1;
    let frame = 0;
    let last = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      drops = Array.from({ length: Math.ceil(canvas.width / size) }, () => Math.random() * -50);
    };
    const paint = () => {
      ctx.fillStyle = "rgba(6, 9, 7, 0.09)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = `${size}px "JetBrains Mono", monospace`;
      drops.forEach((y, i) => {
        const x = i * size;
        const near = pointerX >= 0 && Math.abs(pointerX - x) < 90;
        ctx.fillStyle = near ? "#b6ffd0" : Math.random() > 0.97 ? "#00ff66" : "#0f9d58";
        const glyph = GLYPHS[Math.floor(Math.random() * GLYPHS.length)] ?? "0";
        ctx.fillText(glyph, x, y * size);
        drops[i] = y * size > canvas.height && Math.random() > 0.975 ? 0 : y + (near ? 1.8 : 1);
      });
    };
    const loop = (t: number) => {
      if (t - last > 55) {
        paint();
        last = t;
      }
      frame = requestAnimationFrame(loop);
    };
    const move = (e: PointerEvent) => {
      pointerX = e.clientX;
    };

    resize();
    window.addEventListener("resize", resize);
    if (reduced) {
      for (let i = 0; i < 40; i++) paint();
    } else {
      window.addEventListener("pointermove", move);
      frame = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
    };
  }, []);

  return (
    <>
      <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 opacity-45" />
      <div aria-hidden="true" className="scanlines pointer-events-none fixed inset-0 z-0" />
    </>
  );
}
