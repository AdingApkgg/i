import { useMotionValue, useTransform } from "motion/react";
import type P5 from "p5";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMotionPreference } from "@/lib/motion-preference";
import { spectrumBands } from "./spectrum-bands";

function useVisualActivity() {
  const reduced = useMotionPreference();
  const [target, observe] = useState<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!target || reduced || !window.IntersectionObserver) return;
    const connection = (
      navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }
    ).connection;
    let onscreen = false;
    let disposed = false;
    const update = () => setVisible(onscreen && !document.hidden && !connection?.saveData);
    const observer = new IntersectionObserver(([entry]) => {
      if (disposed) return;
      onscreen = !!entry?.isIntersecting;
      update();
    });
    observer.observe(target);
    document.addEventListener("visibilitychange", update);
    connection?.addEventListener?.("change", update);
    return () => {
      disposed = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      connection?.removeEventListener?.("change", update);
      setVisible(false);
    };
  }, [target, reduced]);
  return { observe, active: visible && !reduced };
}

interface AudioGraph {
  context: AudioContext;
  analyser?: AnalyserNode;
  failed?: boolean;
}

/** 图的寿命跟随原生 audio，而非展开面板或播放状态。关闭已接线的上下文会使该元素永久静音。 */
export function useMusicSpectrum() {
  const graph = useRef<AudioGraph | null>(null);
  const [playing, setPlaying] = useState<HTMLAudioElement | null>(null);
  const [bins, setBins] = useState<Uint8Array | null>(null);
  const { observe, active } = useVisualActivity();
  const glow = useMotionValue(0);
  const glowOpacity = useTransform(glow, [0, 1], [0.12, 0.8]);
  const glowScale = useTransform(glow, [0, 1], [0.95, 1.18]);

  const detach = useCallback(() => {
    setPlaying(null);
    void graph.current?.context.close().catch(() => {});
    graph.current = null;
  }, []);
  const resume = () => {
    const ctx = graph.current?.context;
    if (ctx && ctx.state !== "running") void ctx.resume().catch(() => {});
  };

  useEffect(() => {
    // 只信任实际通过浏览器 CORS 检查的媒体响应，不用独立 HEAD 猜测重定向或权限。
    if (!active || !playing || playing.crossOrigin !== "anonymous" || !playing.currentSrc) return;
    let cancelled = false;
    let frame = 0;
    const start = async () => {
      // 在首次 await 前占用同一个上下文，快速暂停、切歌或开合也不会重复创建。
      graph.current ??= { context: new AudioContext() };
      const current = graph.current;
      const ctx = current.context;
      if (current.failed) return;
      if (ctx.state !== "running") await ctx.resume();
      if (
        cancelled ||
        graph.current !== current ||
        ctx.state !== "running" ||
        playing.paused ||
        playing.crossOrigin !== "anonymous" ||
        playing.error
      )
        return;
      if (!current.analyser) {
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.72;
        const source = ctx.createMediaElementSource(playing);
        source.connect(ctx.destination);
        source.connect(analyser);
        current.analyser = analyser;
      }
      const analyser = current.analyser;
      const data = new Uint8Array(analyser.frequencyBinCount);
      setBins(data);
      let last = -Infinity;
      const tick = (now: number) => {
        if (cancelled || graph.current !== current) return;
        if (!playing.paused && !document.hidden && now - last >= 32) {
          last = now;
          analyser.getByteFrequencyData(data);
          let low = 0;
          for (let i = 0; i < 16; i++) low += data[i] ?? 0;
          glow.set(low / (16 * 255));
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    void start().catch(() => {
      if (!cancelled && graph.current) graph.current.failed = true;
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      setBins(null);
      glow.set(0);
    };
  }, [active, playing, glow]);

  return {
    detach,
    resume,
    setPlaying,
    observe,
    bins: active && playing ? bins : null,
    glowOpacity,
    glowScale,
  };
}

/** 只消费唱片光晕的同一帧数据；画布不拥有、也不控制媒体节点。 */
export function MusicSpectrum({ bins }: { bins: Uint8Array }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let disposed = false;
    let sketch: P5 | undefined;
    const mount = async () => {
      const { default: P5 } = await import("p5");
      if (disposed) return;
      const peaks = new Uint8Array(32);
      sketch = new P5((p) => {
        p.loadingAnimation();
        p.setup = () => {
          if (disposed) {
            void p.remove();
            return;
          }
          p.createCanvas(68, 24);
          p.pixelDensity(Math.min(2, devicePixelRatio));
          p.frameRate(30);
          p.noStroke();
        };
        p.draw = () => {
          if (disposed || document.hidden) return;
          p.clear();
          spectrumBands(bins, peaks);
          const ctx = p.drawingContext as CanvasRenderingContext2D;
          ctx.fillStyle = "currentColor";
          for (const [i, peak] of peaks.entries()) {
            if (!peak) continue;
            const height = (peak / 255) * p.height;
            p.rect(2 + i * 2, (p.height - height) / 2, 1.5, height, 0.75);
          }
        };
      }, node);
    };
    // p5 在 load 前会自行挂全局监听；等页面就绪再构造，确保 remove 能完整释放。
    const start = () => void mount().catch(() => {});
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      disposed = true;
      window.removeEventListener("load", start);
      void sketch?.remove();
    };
  }, [bins]);
  return (
    <div
      ref={host}
      aria-hidden
      className="pointer-events-none h-6 w-[68px] shrink-0 text-primary/80"
    />
  );
}
