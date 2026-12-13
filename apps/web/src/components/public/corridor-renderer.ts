import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  Texture,
  TorusGeometry,
  WebGPURenderer,
} from "three/webgpu";
import { thumb } from "@/lib/thumb";
import type { LightboxPhoto } from "./photo-lightbox";

export interface Corridor {
  show(items: LightboxPhoto[], index: number): void;
}

export async function createCorridor(
  host: HTMLElement,
  signal: AbortSignal,
  ready: () => void,
  fail: () => void,
): Promise<Corridor | null> {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!context) {
    fail();
    return null;
  }
  const renderer = new WebGPURenderer({
    canvas,
    context,
    forceWebGL: true,
    alpha: true,
    antialias: true,
  });
  renderer.onDeviceLost = fail;
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new Scene();
  const camera = new PerspectiveCamera(42, 1, 0.1, 40);
  camera.position.z = 6;
  const style = getComputedStyle(host);
  const tint = (name: string) => style.getPropertyValue(`--corridor-${name}`).trim();
  const paper = new MeshBasicNodeMaterial({ color: tint("paper") });
  const brass = new MeshBasicNodeMaterial({ color: tint("light") });
  const glass = new MeshBasicNodeMaterial({
    color: tint("glass"),
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const plane = new PlaneGeometry();
  const box = new BoxGeometry();
  const arc = new TorusGeometry(1, 0.004, 6, 64, Math.PI);

  // 透视拱券沿纵轴等距排列。两道嵌铜线从前景延伸到消失点。
  const hall = new Group();
  scene.add(hall);
  for (let i = 0; i < 8; i++) {
    const z = 1 - i * 2.2;
    const vault = new Mesh(arc, glass);
    vault.scale.set(1, 2.35, 1);
    vault.position.set(0, -0.17, z);
    hall.add(vault);
    for (const side of [-1, 1]) {
      const post = new Mesh(box, glass);
      post.scale.set(0.008, 1.6, 0.015);
      post.position.set(side, -0.97, z);
      hall.add(post);
    }
  }
  for (const side of [-1, 1]) {
    const rail = new Mesh(box, brass);
    rail.scale.set(0.004, 0.009, 18);
    rail.position.set(side, -1.77, -6);
    hall.add(rail);
  }

  let target = 0;
  let position = 0;
  let frame = 0;
  let lastTime = 0;
  let width = 1;
  let disposed = false;
  let shown = false;
  const prints = new Map<number, ReturnType<typeof makePrint>>();

  function requestDraw() {
    if (!frame && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function makePrint(src: string, index: number) {
    const group = new Group();
    group.visible = false;
    const image = new Image();
    const texture = new Texture(image);
    texture.colorSpace = SRGBColorSpace;
    const ink = new MeshBasicNodeMaterial({ map: texture });
    const reflection = new MeshBasicNodeMaterial({
      map: texture,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
    });
    const mat = new Mesh(box, paper);
    mat.position.z = -0.035;
    const print = new Mesh(plane, ink);
    const mirror = new Mesh(plane, reflection);
    group.add(mat, print, mirror);
    scene.add(group);
    let broken = false;
    image.crossOrigin = "anonymous";
    image.onload = () => {
      texture.needsUpdate = true;
      group.visible = true;
      requestDraw();
    };
    // 外链不允许跨域纹理时，仍可用普通 img 看图。邻图失败不影响当前照片。
    image.onerror = () => {
      broken = true;
      if (target === index) fail();
    };
    image.src = src;
    return {
      src,
      layout() {
        if (broken && target === index) throw new Error("照片纹理不可用");
        if (!group.visible) return;
        const offset = index - position;
        const depth = Math.min(1, Math.abs(offset));
        const ratio = image.naturalWidth / image.naturalHeight;
        const w = Math.min(3 * ratio, width * (width < 4 ? 0.74 : 0.58), 5.4);
        const h = w / ratio;
        mat.scale.set(w + 0.09, h + 0.09, 0.06);
        print.scale.set(w, h, 1);
        mirror.scale.set(w, -h, 1);
        mirror.position.y = -h - 0.28;
        group.position.set(offset * width * 0.54, 0.09, -1.7 * depth);
        group.rotation.y = -offset * 0.82;
        group.scale.setScalar(1 - depth * 0.22);
        if (index === target && !shown) {
          shown = true;
          ready();
        }
      },
      dispose() {
        image.onload = image.onerror = null;
        if (!image.complete) image.removeAttribute("src");
        scene.remove(group);
        texture.dispose();
        ink.dispose();
        reflection.dispose();
      },
    };
  }

  function draw(now: number) {
    frame = 0;
    if (disposed || document.hidden) return;
    const dt = Math.min(now - lastTime, 48);
    lastTime = now;
    position += (target - position) * (1 - Math.exp(-dt / 85));
    if (Math.abs(target - position) < 0.002) position = target;
    try {
      for (const print of prints.values()) print.layout();
      renderer.render(scene, camera);
      if (position !== target) requestDraw();
    } catch {
      fail();
    }
  }

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    width = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    hall.scale.x = width * 0.46;
    requestDraw();
  };
  const observer = new ResizeObserver(resize);
  function dispose() {
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    for (const print of prints.values()) print.dispose();
    for (const resource of [paper, brass, glass, plane, box, arc]) resource.dispose();
    canvas.remove();
    // Three 只自动释放内部创建的 context；这里在传入前已探测过 WebGL2。
    void renderer
      .dispose()
      .catch(() => {})
      .finally(() => {
        if (!context?.isContextLost()) context?.getExtension("WEBGL_lose_context")?.loseContext();
      });
  }
  try {
    await renderer.init();
    if (signal.aborted) {
      dispose();
      return null;
    }
    host.append(canvas);
    resize();
    observer.observe(host);
  } catch {
    dispose();
    fail();
    return null;
  }
  signal.addEventListener("abort", dispose, { once: true });
  return {
    show(items, index) {
      target = index;
      if (!prints.size || Math.abs(position - index) > 1.5) position = index;
      // 常驻纹理不超过三张，与分页总量无关。
      const sources = new Map<number, string>();
      for (const i of [index, index - 1, index + 1]) {
        const photo = items[i];
        if (photo) sources.set(i, thumb(photo.thumbUrl || photo.imageUrl, 960));
      }
      for (const [i, print] of prints) {
        if (sources.get(i) !== print.src) {
          print.dispose();
          prints.delete(i);
        }
      }
      for (const [i, src] of sources) {
        if (!prints.has(i)) prints.set(i, makePrint(src, i));
      }
      requestDraw();
    },
  };
}
