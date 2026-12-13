import {
  AmbientLight,
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardNodeMaterial,
  Object3D,
  OctahedronGeometry,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  WebGPURenderer,
} from "three/webgpu";
import type { SceneLayer } from "./aincrad-scene";

/** 程序化浮空城，不下载模型或纹理；画布不接管人物、导航或 GSAP 的包装层。 */
export async function mountCastle(
  host: HTMLElement,
  signal: AbortSignal,
  onBackend: (backend: "webgpu" | "webgl" | "static") => void,
  forceWebGL = false,
): Promise<SceneLayer | null> {
  const canvas = document.createElement("canvas");
  const availableAdapter = forceWebGL
    ? null
    : await navigator.gpu?.requestAdapter({ powerPreference: "low-power" }).catch(() => null);
  // 软件 adapter 不走 WebGPU：无硬件收益，且无头 SwiftShader 存在原生错误域异常。
  const adapter = availableAdapter?.info?.isFallbackAdapter ? null : availableAdapter;
  if (signal.aborted) return null;
  // 把同一 adapter 创建的设备直接交给 Three，不再重复请求 adapter。
  const device = await adapter
    ?.requestDevice({
      requiredFeatures: adapter.features.has("core-features-and-limits")
        ? ["core-features-and-limits"]
        : [],
    })
    .catch(() => undefined);
  if (signal.aborted) {
    device?.destroy();
    return null;
  }
  const context = device
    ? undefined
    : canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!device && !context) return null;
  const renderer = new WebGPURenderer({
    canvas,
    ...(device ? { device } : {}),
    ...(context ? { context } : {}),
    forceWebGL: !device,
    alpha: true,
    antialias: true,
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 800 ? 1 : 1.5));
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const castle = new Group();
  scene.add(castle, new AmbientLight(0xffffff, 2.2));
  const sun = new DirectionalLight(0xffffff, 3.5);
  sun.position.set(-4, 7, 5);
  scene.add(sun);
  const camera = new OrthographicCamera(-4, 4, 4, -4, 0.1, 50);
  camera.position.set(7, 4.5, 11);
  camera.lookAt(0, 0.25, 0);

  const stone = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0.12 });
  const gold = new MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.45 });
  const crimson = new MeshStandardNodeMaterial({ roughness: 0.7 });
  const lantern = new MeshStandardNodeMaterial();
  const geometries = new Set<BufferGeometry>();
  const mesh = (
    geometry: BufferGeometry,
    material: MeshStandardNodeMaterial,
    x: number,
    y: number,
    z = 0,
  ) => {
    geometries.add(geometry);
    const object = new Mesh(geometry, material);
    object.position.set(x, y, z);
    castle.add(object);
    return object;
  };
  for (let floor = 0; floor < 7; floor++) {
    const radius = 0.46 + floor * 0.31;
    const y = -1.65 + floor * 0.43;
    mesh(new CylinderGeometry(radius + 0.11, radius - 0.05, 0.25, 48), stone, 0, y);
    const rim = mesh(new TorusGeometry(radius + 0.09, 0.018, 4, 64), gold, 0, y + 0.13);
    rim.rotation.x = Math.PI / 2;
  }
  mesh(new ConeGeometry(0.33, 0.65, 6), gold, 0, -2.08).rotation.x = Math.PI;
  mesh(new CylinderGeometry(2.57, 2.45, 0.18, 64), stone, 0, 1.24);
  const topRim = mesh(new TorusGeometry(2.55, 0.024, 4, 64), gold, 0, 1.34);
  topRim.rotation.x = Math.PI / 2;
  // 共享塔身与屋顶几何，保持物件数量与 GPU 内存有界。
  const tower = new CylinderGeometry(0.12, 0.16, 0.5, 8);
  const roof = new ConeGeometry(0.18, 0.28, 8);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const x = Math.cos(angle) * 1.85;
    const z = Math.sin(angle) * 1.85;
    mesh(tower, stone, x, 1.57, z);
    mesh(roof, i % 3 === 0 ? crimson : gold, x, 1.96, z);
  }
  mesh(new CylinderGeometry(0.29, 0.4, 1.25, 8), stone, 0, 1.95);
  mesh(new ConeGeometry(0.43, 0.85, 8), crimson, 0, 3);
  const orbit = mesh(new TorusGeometry(3.15, 0.008, 4, 96), gold, 0, -0.1);
  orbit.rotation.set(Math.PI / 2 + 0.13, 0, -0.1);

  // 一圈窗格共用一次提交；夜晚提高自发光强度，不需要全屏后处理。
  const pane = new BoxGeometry(0.055, 0.085, 0.025);
  geometries.add(pane);
  const windows = new InstancedMesh(pane, lantern, 96);
  const stamp = new Object3D();
  for (let i = 0; i < windows.count; i++) {
    const row = Math.floor(i / 32);
    const angle = (i * Math.PI) / 16;
    const radius = 2.37 - row * 0.31;
    stamp.position.set(radius * Math.sin(angle), 0.93 - row * 0.43, radius * Math.cos(angle));
    stamp.rotation.y = angle;
    stamp.updateMatrix();
    windows.setMatrixAt(i, stamp.matrix);
  }
  castle.add(windows);
  const rock = new OctahedronGeometry(1);
  const islands = Array.from({ length: 7 }, (_, i) => {
    const shard = mesh(rock, i % 3 === 0 ? gold : stone, 0, 0);
    const r = 0.08 + (i % 3) * 0.06;
    shard.scale.set(r, r * 1.65, r * 0.8);
    return shard;
  });
  let intense = false;
  let submissions = 0;
  let disposed = false;
  let frame = 0;
  let last = 0;
  let elapsed = 0;
  let pointerX = 0;
  let pointerY = 0;
  let running = false;

  const hero = host.closest<HTMLElement>("[data-home-hero]")!;
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const theme = () => {
    const style = getComputedStyle(host);
    stone.color.set(style.getPropertyValue("--muted").trim());
    gold.color.set(style.getPropertyValue("--sao-gold").trim());
    crimson.color.set(style.getPropertyValue("--sao-crimson").trim());
    lantern.color.copy(gold.color);
    lantern.emissive.set(style.getPropertyValue("--sao-selection").trim());
    sun.intensity = dark.matches ? 1.8 : 3.5;
  };
  const resize = () => {
    if (disposed) return;
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const aspect = width / height;
    const span = Math.max(3.9, 3.7 / aspect);
    camera.left = -span * aspect;
    camera.right = span * aspect;
    camera.top = span;
    camera.bottom = -span;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };
  const point = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || !running) return;
    const bounds = (host.closest(".scene-field") ?? hero).getBoundingClientRect();
    pointerX = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
    pointerY = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
  };
  const resetPointer = () => {
    pointerX = 0;
    pointerY = 0;
  };
  const observer = new ResizeObserver(resize);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    running = false;
    cancelAnimationFrame(frame);
    observer.disconnect();
    dark.removeEventListener("change", theme);
    hero.removeEventListener("pointermove", point);
    hero.removeEventListener("pointerleave", resetPointer);
    canvas.removeEventListener("webglcontextlost", lost);
    signal.removeEventListener("abort", dispose);
    for (const geometry of geometries) geometry.dispose();
    windows.dispose();
    for (const material of [stone, gold, crimson, lantern]) material.dispose();
    // Three 不负责销毁外部传入的 device 或画布上下文，避免路由往返耗尽 GPU 配额。
    void renderer
      .dispose()
      .catch(() => {})
      .finally(() => {
        device?.destroy();
        if (context && !context.isContextLost())
          context.getExtension("WEBGL_lose_context")?.loseContext();
      });
    canvas.remove();
  };
  const fail = () => {
    onBackend("static");
    dispose();
  };
  const lost = (event: Event) => {
    event.preventDefault();
    fail();
  };
  const draw = (now: number) => {
    if (!running || disposed) return;
    frame = requestAnimationFrame(draw);
    if (now - last < 1000 / (intense ? 30 : 12) - 1) return;
    elapsed += (Math.min(now - last, 120) / 1000) * (intense ? 1.9 : 1);
    last = now;
    const follow = intense ? 0.38 : 0.12;
    castle.rotation.y +=
      (-0.3 + Math.sin(elapsed * 0.17) * 0.22 + pointerX * follow - castle.rotation.y) * 0.12;
    castle.rotation.x += (pointerY * follow * 0.32 - castle.rotation.x) * 0.12;
    castle.position.y = Math.sin(elapsed * 0.75) * 0.1;
    orbit.rotation.x = Math.PI / 2 + Math.cos(elapsed * 0.34) * 0.22;
    orbit.rotation.y = Math.sin(elapsed * 0.25) * 0.27;
    lantern.emissiveIntensity = dark.matches ? 1.9 + Math.sin(elapsed * 1.7) * 0.6 : 0.15;
    islands.forEach((shard, i) => {
      const angle = i * 2.4 + elapsed * 0.13;
      shard.position.set(
        Math.sin(angle) * 3.1,
        -0.55 + Math.sin(elapsed + i) * 0.22 + (i % 3) * 0.44,
        Math.cos(angle) * 3.1,
      );
      shard.rotation.set(angle, angle * 2, 0.23);
    });
    try {
      renderer.render(scene, camera);
      canvas.dataset.frame = String(++submissions);
    } catch {
      fail();
    }
  };
  const layer: SceneLayer = {
    setPerformance(value) {
      intense = value;
    },
    setRunning(value) {
      if (disposed || value === running) return;
      running = value;
      cancelAnimationFrame(frame);
      if (running) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    },
    dispose,
  };
  signal.addEventListener("abort", dispose, { once: true });
  try {
    await renderer.init();
    if (signal.aborted) {
      dispose();
      return null;
    }
    resize();
    theme();
    await renderer.compileAsync(scene, camera);
    if (signal.aborted) {
      dispose();
      return null;
    }
    canvas.dataset.frame = "0";
    renderer.onDeviceLost = fail;
    canvas.dataset.renderer = "isWebGPUBackend" in renderer.backend ? "webgpu" : "webgl";
    canvas.addEventListener("webglcontextlost", lost);
    hero.addEventListener("pointermove", point, { passive: true });
    hero.addEventListener("pointerleave", resetPointer);
    dark.addEventListener("change", theme);
    observer.observe(host);
    host.append(canvas);
    onBackend(canvas.dataset.renderer as "webgpu" | "webgl");
    return layer;
  } catch {
    dispose();
    // adapter 存在不等于设备和管线一定可用，初始化失败后再尝试 WebGL。
    if (device && !signal.aborted) return mountCastle(host, signal, onBackend, true);
    return null;
  }
}
