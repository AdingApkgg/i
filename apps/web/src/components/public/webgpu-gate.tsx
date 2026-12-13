import { createContext, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { checkWebGpu, type GateReason } from "@/lib/webgpu-gate";
import "./webgpu-gate.css";

const DETECTED: Record<GateReason, string> = {
  "no-api": "这个浏览器没有提供 WebGPU 接口。",
  "no-adapter": "浏览器有 WebGPU 接口，但没给出可用的 GPU 适配器。",
  software: "只拿到软件渲染的适配器（SwiftShader 一类），没有硬件加速。",
  error: "检测 WebGPU 时出错，多半是 GPU 进程或驱动不可用。",
};

// 通过准入才启动首屏绘制；验证环境直接走 WebGL，不向软件适配器申请设备。
export const SceneBackend = createContext<"webgpu" | "webgl" | null>(null);

/** 准入失败只显示闸门，`html[data-webgpu-gate]` 也只在不通过时挂上。
 */
export function WebGpuGate({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [verdict, setVerdict] = useState<{ ok: boolean; reason?: GateReason } | null>(null);
  const retryRef = useRef<HTMLButtonElement>(null);

  // 检测本身是可重入的：首屏跑一次，点“重新检测”再跑一次，结果没回来之前保持现状。
  const check = useCallback(() => {
    let live = true;
    void checkWebGpu().then((next) => {
      if (live) setVerdict(next);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    return check();
  }, [enabled, check]);

  const reason = enabled && verdict && !verdict.ok ? verdict.reason : undefined;
  const blocked = reason !== undefined;

  useEffect(() => {
    const root = document.documentElement;
    if (blocked) root.dataset.webgpuGate = "blocked";
    else delete root.dataset.webgpuGate;
    return () => {
      delete root.dataset.webgpuGate;
    };
  }, [blocked]);

  useEffect(() => {
    if (blocked) retryRef.current?.focus({ preventScroll: true });
  }, [blocked]);

  const backend = !enabled ? "webgl" : verdict?.ok ? "webgpu" : null;
  return (
    <SceneBackend value={backend}>
      {children}
      {reason && <Blocked reason={reason} check={check} retryRef={retryRef} />}
    </SceneBackend>
  );
}

function Blocked({
  reason,
  check,
  retryRef,
}: {
  reason: GateReason;
  check: () => void;
  retryRef: React.RefObject<HTMLButtonElement | null>;
}) {
  // 挂到 body 下，才能用 CSS 把其余节点一起藏掉（否则闸门自己也跟着消失）。
  return createPortal(
    <div
      className="webgpu-gate"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="webgpu-gate-title"
      aria-describedby="webgpu-gate-lead"
      data-webgpu-gate-reason={reason}
    >
      <section className="webgpu-gate-card">
        <p className="webgpu-gate-eyebrow">SAO · WebGPU</p>
        <h1 className="webgpu-gate-title" id="webgpu-gate-title">
          这台设备暂时进不来
        </h1>
        <p className="webgpu-gate-lead" id="webgpu-gate-lead">
          本站要求设备支持硬件加速的 WebGPU。检测没通过，请换一个支持 WebGPU
          的浏览器或设备再打开，不会让你看到半截页面。
        </p>
        <p className="webgpu-gate-detected">检测结果：{DETECTED[reason]}</p>
        <p className="webgpu-gate-section">目前可用</p>
        <ul className="webgpu-gate-list">
          <li>Chrome / Edge 113 及以上（Windows、macOS、ChromeOS）</li>
          <li>Safari 26 及以上（macOS 26、iOS 26、iPadOS 26）</li>
          <li>Firefox 141 及以上（Windows；Apple 芯片的 Mac 需要 147 及以上）</li>
          <li>Android 上的 Chrome 121 及以上（Android 12+，高通或 ARM 显卡）</li>
        </ul>
        <p className="webgpu-gate-section">可以试试</p>
        <ul className="webgpu-gate-list">
          <li>在浏览器设置里打开「使用图形加速 / 硬件加速」，然后重开浏览器</li>
          <li>
            Chrome、Edge 打开 <code>chrome://gpu</code>，看 WebGPU 是否标为 Hardware accelerated
          </li>
          <li>更新显卡驱动；远程桌面、虚拟机和部分无头环境拿不到硬件 GPU</li>
        </ul>
        <div className="webgpu-gate-actions">
          <button className="webgpu-gate-retry" onClick={check} ref={retryRef} type="button">
            重新检测
          </button>
        </div>
        <p className="webgpu-gate-foot">
          不想换浏览器的话，用一台支持 WebGPU 的电脑或手机打开本站也可以。
        </p>
      </section>
    </div>,
    document.body,
  );
}
