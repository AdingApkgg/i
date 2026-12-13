import type P5 from "p5";
import { useEffect, useRef } from "react";
import { particleColors, watchParticleMotion } from "./particle-preferences";

/** 页首细线碎成两束菱片，错峰飞散后在新页面合拢。只画窄带，不截取页面。 */
function play(Sketch: typeof P5, host: HTMLElement, life: AbortController) {
  const { signal } = life;
  const colors = particleColors(host);
  let elapsed = 0;
  const sketch = new Sketch((p) => {
    p.setup = () => {
      if (signal.aborted) return void p.remove();
      p.frameRate(30);
      const canvas = p.createCanvas(host.clientWidth, host.clientHeight).elt;
      p.pixelDensity(1);
      canvas.style.pointerEvents = "none";
      canvas.style.width = "100%";
    };
    p.draw = () => {
      if (signal.aborted) return;
      const t = elapsed / 720;
      if (t >= 1) {
        life.abort();
        return;
      }
      p.clear();
      const ctx = p.drawingContext as CanvasRenderingContext2D;
      const count = p.width < 500 ? 32 : 56;
      for (let i = 0; i < count; i++) {
        const u = i / (count - 1) - 0.5;
        const phase = i * 2.39996;
        const progress = Math.max(0, Math.min(1, (t - Math.abs(u) * 0.2) / 0.9));
        const spread = Math.sin(Math.PI * progress) ** 2;
        const x = p.width * (0.5 + u * (0.54 + spread * 0.32));
        const y = p.height / 2 + spread * Math.sin(phase) * (56 - Math.abs(u) * 64);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4 + spread * Math.cos(phase));
        ctx.globalAlpha = Math.min(0.9, 0.4 + t * 4, (1 - t) * 5) * (1 - Math.abs(u));
        ctx.fillStyle = i % 7 === 0 ? colors.crimson : i % 3 ? colors.light : colors.gold;
        const r = (i % 4 === 0 ? 2.6 : 1.6) + spread;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      }
      elapsed += Math.min(p.deltaTime, 64);
    };
  }, host);
  signal.addEventListener("abort", () => void sketch.remove(), { once: true });
}

/** 放在按路径重挂的 PageTransition 外面；首访、水合、锚点与筛选均不触发。 */
export function RouteParticles({ pathname }: { pathname: string }) {
  const previous = useRef(pathname);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = host.current;
    if (!node || previous.current === pathname) return;
    previous.current = pathname;
    const life = new AbortController();
    watchParticleMotion(life.signal, (allowed) => {
      if (!allowed) life.abort();
    });
    if (life.signal.aborted) return;
    void import("p5")
      .then(({ default: P5 }) => {
        if (!life.signal.aborted) play(P5, node, life);
      })
      .catch(() => life.abort());
    return () => life.abort();
  }, [pathname]);

  return (
    <div
      ref={host}
      data-route-particles
      aria-hidden="true"
      style={{
        position: "fixed",
        pointerEvents: "none",
        top: 12,
        insetInline: 0,
        marginInline: "auto",
        width: "min(100%, 720px)",
        height: 128,
        zIndex: 30,
      }}
    />
  );
}
