import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

test.use({ reducedMotion: "no-preference", viewport: { width: 1280, height: 900 } });

const dust = "[data-dust-layer] canvas";
const transition = "[data-route-particles] canvas";

async function openHome(page: Page) {
  await page.goto("/");
  const canvas = page.locator(dust);
  await expect(canvas).toBeVisible({ timeout: 15000 });
  await expect.poll(async () => Number(await canvas.getAttribute("data-frame"))).toBeGreaterThan(1);
  return canvas;
}

// 读副本，避免在 p5 的绘制上下文反复 getImageData 触发读回降级。
function sample(canvas: Locator) {
  return canvas.evaluate((source: HTMLCanvasElement) => {
    const { width, height } = source;
    const ctx = new OffscreenCanvas(width, height).getContext("2d")!;
    ctx.drawImage(source, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let gold = 0;
    let petals = 0;
    let wake = 0;
    let shards = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const alpha = pixels[i + 3]!;
      if (alpha < 24) continue;
      const red = pixels[i + 2]! > pixels[i + 1]!;
      if (red) petals++;
      else gold++;
      const x = (i / 4) % width;
      const y = Math.floor(i / 4 / width);
      if (alpha > 145 && Math.hypot(x - width / 2, y - height / 2) < 100) {
        if (red) shards++;
        else wake++;
      }
    }
    return { gold, petals, wake, shards };
  });
}

test("阅读态实绘金尘和花瓣，指针掀起气流，点击散出绯红碎片", async ({ page }) => {
  const canvas = await openHome(page);
  await expect(canvas).toHaveCSS("pointer-events", "none");
  const idle = await sample(canvas);
  expect(idle.gold).toBeGreaterThan(30);
  expect(idle.petals).toBeGreaterThan(10);
  const box = (await canvas.boundingBox())!;
  const clientX = box.x + box.width / 2;
  const clientY = box.y + box.height / 2;
  await page.mouse.move(clientX - 60, clientY);
  await page.mouse.move(clientX, clientY, { steps: 4 });
  await expect.poll(async () => (await sample(canvas)).wake).toBeGreaterThan(idle.wake + 5);
  // 不依赖首屏中央恰好没有链接。
  await page.locator("[data-home-hero]").dispatchEvent("click", { clientX, clientY, detail: 1 });
  await expect.poll(async () => (await sample(canvas)).shards).toBeGreaterThan(idle.shards + 15);
});

test("演出态加强粒子，切换减少动态后停止，恢复偏好重新绘制", async ({ page }) => {
  const canvas = await openHome(page);
  const idle = await sample(canvas);
  await page.getByRole("button", { name: "演出模式", exact: true }).click();
  await expect.poll(async () => (await sample(canvas)).gold).toBeGreaterThan(idle.gold * 1.4);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toBeHidden();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(canvas).toBeVisible();
  await expect.poll(async () => (await sample(canvas)).petals).toBeGreaterThan(10);
});

test("客户端换页才出现粒子，实绘范围先扩散再收拢，结束移除画布", async ({ page }) => {
  await openHome(page);
  await expect(page.locator(transition)).toHaveCount(0);
  // 在点击前开始逐帧采样，避免 Playwright 往返错过短暂的聚散。
  const [spans] = await Promise.all([
    page.evaluate(async (selector) => {
      const spans: number[] = [];
      let ctx: OffscreenCanvasRenderingContext2D | undefined;
      const deadline = performance.now() + 6000;
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame);
        const source = document.querySelector<HTMLCanvasElement>(selector);
        if (!source) {
          if (spans.length) break;
          continue;
        }
        if (getComputedStyle(source).pointerEvents !== "none") throw Error("粒子拦截点击");
        const { width, height } = source;
        ctx ??= new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(source, 0, 0);
        const pixels = ctx.getImageData(0, 0, width, height).data;
        let low = height;
        let high = 0;
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i]! < 20) continue;
          const y = Math.floor(i / 4 / width);
          low = Math.min(low, y);
          high = Math.max(high, y);
        }
        if (high > low) spans.push(high - low);
      }
      return spans;
    }, transition),
    page.locator("#journal article").first().getByRole("link").click(),
  ]);
  await expect(page).toHaveURL(/\/blog\/[^/]+$/);
  const peak = Math.max(...spans);
  expect(peak).toBeGreaterThan(40);
  expect(spans[0]).toBeLessThan(peak * 0.6);
  expect(spans.at(-1)).toBeLessThan(peak * 0.6);
  await expect(page.locator(transition)).toHaveCount(0);
});

test("强制颜色和页面隐藏停绘，换页中打开省流量立即撤除粒子", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      value: Object.assign(new EventTarget(), { saveData: false }),
    });
  });
  const canvas = await openHome(page);
  await page.emulateMedia({ forcedColors: "active" });
  await expect(canvas).toBeHidden();
  await page.emulateMedia({ forcedColors: "none" });
  await expect(canvas).toBeVisible();
  const visibility = (state: DocumentVisibilityState) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", { value, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await visibility("hidden");
  await expect(canvas).toBeHidden();
  await visibility("visible");
  await expect(canvas).toBeVisible();
  // 在浏览器内部切换，确保不是 720ms 过渡自然结束后才断言。
  const [interrupted] = await Promise.all([
    page.evaluate(async (selector) => {
      const deadline = performance.now() + 6000;
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame);
        const layer = document.querySelector(selector);
        if (!layer) continue;
        const { connection } = navigator as Navigator & {
          connection: EventTarget & { saveData: boolean };
        };
        connection.saveData = true;
        connection.dispatchEvent(new Event("change"));
        await new Promise(requestAnimationFrame);
        return !layer.isConnected;
      }
      return false;
    }, transition),
    page.locator("#journal article").first().getByRole("link").click(),
  ]);
  expect(interrupted).toBe(true);
});
