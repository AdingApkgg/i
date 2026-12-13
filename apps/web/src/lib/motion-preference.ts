import { useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";
export const prefersReducedMotion = () => window.matchMedia(query).matches;

function subscribe(notify: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

// Motion 15 的 useReducedMotion 只返回挂载时的偏好。常驻外壳也需要响应系统实时切换。
export function useMotionPreference() {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}
