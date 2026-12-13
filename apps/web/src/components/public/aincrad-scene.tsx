import { useContext, useEffect, useRef, useState } from "react";
import { SceneBackend } from "./webgpu-gate";
import "./aincrad-scene.css";

export type SceneLayer = {
  setRunning: (running: boolean) => void;
  setPerformance?: (active: boolean) => void;
  dispose: () => void;
};

type Props = { running: boolean; performance: boolean };

/** SVG 是静态底图。只在可见时启动，离屏不重建画布，切换静态偏好则由父层卸载。 */
export function AincradScene({ running, performance }: Props) {
  const backend = useContext(SceneBackend);
  const castle = useRef<HTMLDivElement>(null);
  const dust = useRef<HTMLDivElement>(null);
  const [renderer, setRenderer] = useState("static");
  const layers = useRef<SceneLayer[]>([]);
  const state = useRef({ running, performance });
  const [started, setStarted] = useState(false);

  useEffect(() => {
    state.current = { running, performance };
    for (const layer of layers.current) {
      layer.setPerformance?.(performance);
      layer.setRunning(running);
    }
    if (running && backend) setStarted(true);
  }, [running, performance, backend]);

  useEffect(() => {
    if (!backend || !started || !castle.current || !dust.current) return;
    const city = castle.current;
    const sky = dust.current;
    const controller = new AbortController();
    const { signal } = controller;
    const accept = (layer: SceneLayer | null) => {
      if (!layer) return;
      if (signal.aborted) return layer.dispose();
      layers.current.push(layer);
      layer.setPerformance?.(state.current.performance);
      layer.setRunning(state.current.running);
    };
    const update = (name: string) => {
      if (!signal.aborted) setRenderer(name);
    };
    // 两个分包独立失败；任一加载失败时保留 CSS 底景、另一层及正文。
    void import("./aincrad-renderer")
      .then(({ mountCastle }) =>
        signal.aborted ? null : mountCastle(city, signal, update, backend === "webgl"),
      )
      .then(accept)
      .catch(() => update("static"));
    void import("./aincrad-dust")
      .then(({ mountDust }) => (signal.aborted ? null : mountDust(sky, signal)))
      .then(accept)
      .catch(() => {});
    return () => {
      controller.abort();
      for (const layer of layers.current) layer.dispose();
      layers.current = [];
      setRenderer("static");
    };
  }, [backend, started]);

  return (
    <div className="aincrad-scene" data-aincrad-scene data-renderer={renderer} aria-hidden="true">
      <div className="aincrad-horizon" />
      <svg
        aria-hidden="true"
        data-castle-fallback
        className="aincrad-fallback"
        viewBox="0 0 640 640"
        fill="none"
      >
        <g className="aincrad-orbit">
          <ellipse cx="320" cy="350" rx="267" ry="62" transform="rotate(-16 320 350)" />
          <path d="M47 319h32m482 0h32M320 52v24m0 484v24" />
          <circle cx="92" cy="403" r="4" />
          <circle cx="548" cy="276" r="3" />
        </g>
        <g className="aincrad-silhouette">
          <path d="M309 181v-46l11-39 11 39v46m-43 2v-29l-8-18-8 18v34m80 0v-34l8-18 8 18v29M205 209v-32l9-17 9 17v26m194 6v-32l9-17 9 17v33" />
          <path d="M166 235q154-74 308 0l-17 37q-137 62-274 0zM185 285q135 61 270 0l-19 36q-116 51-232 0zM207 333q113 49 226 0l-22 34q-91 40-182 0zM233 379q87 36 174 0l-25 32q-62 26-124 0zM263 422q57 22 114 0l-28 32q-29 13-58 0zM296 465l24 44 24-44" />
          <ellipse cx="320" cy="234" rx="154" ry="38" />
          <path d="M199 237q121-52 242 0M230 228v-28m38 20v-27m104 27v-27m38 35v-28" />
        </g>
      </svg>
      <div ref={castle} data-castle-layer className="aincrad-castle" />
      <div ref={dust} data-dust-layer className="aincrad-dust" />
    </div>
  );
}
