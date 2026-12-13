import P5 from "p5";
import type { SceneLayer } from "./aincrad-scene";
import { particleColors, watchParticleMotion } from "./particle-preferences";

type Pulse = { x: number; y: number; age: number };
const goldenAngle = 2.39996;

/** 尖端带弧的瓣片，翻转时侧面收窄。 */
function petal(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.bezierCurveTo(-1, -1, 2, -6, 6, -2);
  ctx.bezierCurveTo(5, 2, 1, 4, -6, 0);
  ctx.fill();
}

/** p5 实例模式，只用 2D。气流与碎片各保留最后一次输入，不随事件频率分配粒子。 */
export function mountDust(host: HTMLElement, signal: AbortSignal): Promise<SceneLayer | null> {
  return new Promise((resolve) => {
    const hero = host.closest<HTMLElement>("[data-home-hero]");
    if (signal.aborted || !hero) return resolve(null);
    const life = new AbortController();
    const options = { signal: life.signal, passive: true };
    let running = false;
    let allowed = false;
    let intense = false;
    let time = 0;
    let wind: Pulse | null = null;
    let scatter: Pulse | null = null;
    let colors = particleColors(host);
    let canvas: HTMLCanvasElement;

    function position(event: MouseEvent): Pulse | null {
      if (!running || !allowed) return null;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      if (
        !bounds.width ||
        !bounds.height ||
        x < 0 ||
        x > bounds.width ||
        y < 0 ||
        y > bounds.height
      )
        return null;
      return {
        x: (x * sketch.width) / bounds.width,
        y: (y * sketch.height) / bounds.height,
        age: 0,
      };
    }

    function sync() {
      canvas.style.visibility = allowed ? "" : "hidden";
      if (running && allowed) sketch.loop();
      else {
        wind = scatter = null;
        sketch.noLoop();
      }
    }

    const observer = new ResizeObserver(() => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      if (sketch.width !== width || sketch.height !== height)
        sketch.resizeCanvas(width, height, true);
    });
    function dispose() {
      if (life.signal.aborted) return;
      life.abort();
      observer.disconnect();
      void sketch.remove();
      resolve(null);
    }

    const sketch = new P5((p) => {
      p.setup = () => {
        if (life.signal.aborted) return void p.remove();
        p.noLoop();
        p.frameRate(12);
        canvas = p.createCanvas(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight)).elt;
        p.pixelDensity(1);
        canvas.dataset.frame = "0";
        canvas.setAttribute("aria-hidden", "true");
        canvas.style.pointerEvents = "none";
        observer.observe(host);
        watchParticleMotion(life.signal, (value) => {
          allowed = value;
          sync();
        });
        matchMedia("(prefers-color-scheme: dark)").addEventListener(
          "change",
          () => {
            colors = particleColors(host);
          },
          options,
        );
        hero.addEventListener(
          "pointermove",
          (event) => {
            if (event.pointerType !== "touch") wind = position(event);
          },
          options,
        );
        hero.addEventListener(
          "click",
          (event) => {
            if (
              event.detail &&
              !(event.target instanceof Element && event.target.closest("a,button,input"))
            ) {
              scatter = position(event);
            }
          },
          options,
        );
        resolve({
          setRunning(value) {
            if (life.signal.aborted || running === value) return;
            running = value;
            sync();
          },
          setPerformance(value: boolean) {
            if (life.signal.aborted || intense === value) return;
            intense = value;
            p.frameRate(intense ? 30 : 12);
          },
          dispose,
        });
      };
      p.draw = () => {
        if (!running || !allowed || life.signal.aborted) return;
        const ctx = p.drawingContext as CanvasRenderingContext2D;
        const dt = Math.min(p.deltaTime, 120) / 1000;
        time += dt * (intense ? 1.7 : 1);
        p.clear();
        const count = (p.width < 768 ? 28 : 48) * (intense ? 2 : 1);
        for (let i = 0; i < count; i++) {
          const phase = i * goldenAngle;
          const flower = i % 8 === 0;
          const depth = 0.65 + (i % 7) / 10;
          const progress = (i * 0.213 + time * depth * (flower ? 0.026 : 0.012)) % 1;
          let x = p.width * ((0.53 + i * 0.38197 + time * 0.004) % 1);
          let y = p.height * (flower ? progress : 1 - progress);
          x += Math.sin(time * 0.55 + phase) * (flower ? 26 : 9);
          // 径向推开，加一点沿切线的卷动；风停后回归原轨迹。
          if (wind) {
            const dx = x - wind.x;
            const dy = y - wind.y;
            const force = Math.max(0, 1 - Math.hypot(dx, dy) / 155) * (1 - wind.age);
            x += force * (dx - dy * 0.6);
            y += force * (dy + dx * 0.6);
          }
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(flower ? phase + time * 0.8 : Math.PI / 4);
          const edge = Math.min(1, progress * 10, (1 - progress) * 10);
          ctx.globalAlpha = edge * (intense ? 0.72 : 0.42) * (0.8 + 0.2 * Math.sin(time + phase));
          if (flower) {
            ctx.fillStyle = colors.crimson;
            ctx.scale(depth, depth * (0.65 + 0.35 * Math.cos(phase + time * 1.5)));
            petal(ctx);
          } else {
            ctx.fillStyle = i % 3 ? colors.light : colors.gold;
            const radius = depth * (intense ? 1.7 : 1.35);
            ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
          }
          ctx.restore();
        }
        if (wind) {
          ctx.save();
          ctx.fillStyle = colors.light;
          ctx.globalAlpha = 0.85 * (1 - wind.age ** 2);
          for (let i = 0; i < 9; i++) {
            const angle = i * goldenAngle + wind.age * 1.4;
            const r = 8 + i * 2 + 40 * wind.age;
            ctx.fillRect(wind.x + r * Math.cos(angle), wind.y + r * Math.sin(angle), 2, 2);
          }
          ctx.restore();
          wind.age += dt / 0.75;
          if (wind.age >= 1) wind = null;
        }
        if (scatter) {
          for (let i = 0; i < 16; i++) {
            const r = 10 + (45 + (i % 5) * 11) * (1 - (1 - scatter.age) ** 3);
            ctx.save();
            ctx.translate(scatter.x, scatter.y);
            ctx.rotate(i * goldenAngle);
            ctx.translate(r, 0);
            ctx.rotate(scatter.age * 2);
            ctx.globalAlpha = 0.95 * (1 - scatter.age ** 2);
            ctx.fillStyle = i % 3 ? colors.gold : colors.crimson;
            ctx.beginPath();
            ctx.moveTo(6, 0);
            ctx.lineTo(-3, -2.5);
            ctx.lineTo(-1, 2.5);
            ctx.fill();
            ctx.restore();
          }
          scatter.age += dt / 0.78;
          if (scatter.age >= 1) scatter = null;
        }
        canvas.dataset.frame = String(p.frameCount);
      };
    }, host);
    signal.addEventListener("abort", dispose, { once: true, signal: life.signal });
  });
}
