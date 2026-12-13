// 只在客户端挂载时读取；换页过渡先检查偏好，再决定是否下载 p5。
export function watchParticleMotion(signal: AbortSignal, update: (allowed: boolean) => void) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const forced = matchMedia("(forced-colors: active)");
  const connection = (
    navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }
  ).connection;
  const sync = () =>
    update(
      document.visibilityState === "visible" &&
        !reduced.matches &&
        !forced.matches &&
        !connection?.saveData,
    );
  reduced.addEventListener("change", sync, { signal });
  forced.addEventListener("change", sync, { signal });
  connection?.addEventListener?.("change", sync, { signal });
  document.addEventListener("visibilitychange", sync, { signal });
  sync();
}

export function particleColors(host: HTMLElement) {
  const style = getComputedStyle(host);
  return {
    gold: style.getPropertyValue("--sao-gold").trim(),
    light: style.getPropertyValue("--sao-selection").trim(),
    crimson: style.getPropertyValue("--sao-crimson").trim(),
  };
}
