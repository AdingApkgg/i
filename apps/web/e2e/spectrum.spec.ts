import { readFile } from "node:fs/promises";
import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

test.use({ reducedMotion: "no-preference" });

test.beforeEach(async ({ page }) => {
  const tone = await readFile(new URL("./media/tone.wav", import.meta.url));
  const silence = Buffer.from(tone);
  silence.fill(0, silence.indexOf("data") + 8);
  const songs = [1, 2].map((n) => ({
    name: `音轨 ${n}`,
    artist: "测试",
    url: `/spectrum-${n}.wav`,
    pic: "",
  }));
  await page.route("https://api.injahow.cn/meting/**", (route) => route.fulfill({ json: songs }));
  // 默认歌单会打乱顺序。第一首为 440 Hz，切歌后为同长度的静音 PCM。
  let first: string | undefined;
  await page.route("**/spectrum-*.wav", (route) => {
    first ??= route.request().url();
    return route.fulfill({
      body: route.request().url() === first ? tone : silence,
      contentType: "audio/wav",
    });
  });
  await page.addInitScript(() => {
    const stats = { contexts: 0, sources: 0, reads: 0 };
    Object.assign(window, { spectrumStats: stats });
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        stats.contexts++;
      }
      override createMediaElementSource(audio: HTMLMediaElement) {
        stats.sources++;
        return super.createMediaElementSource(audio);
      }
    };
    const read = AnalyserNode.prototype.getByteFrequencyData;
    AnalyserNode.prototype.getByteFrequencyData = function (bins) {
      stats.reads++;
      read.call(this, bins);
    };
  });
});

// 读独立画布，不改变 p5 的绘制上下文，也不靠帧计数判断是否画出了声音。
function hasInk(canvas: Locator) {
  return canvas.evaluate((el: HTMLCanvasElement) => {
    const copy = document.createElement("canvas");
    copy.width = el.width;
    copy.height = el.height;
    const ctx = copy.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(el, 0, 0);
    return ctx.getImageData(0, 0, el.width, el.height).data.some((v, i) => i % 4 === 3 && v > 0);
  });
}

const stats = () =>
  (
    window as Window &
      typeof globalThis & {
        spectrumStats: { contexts: number; sources: number; reads: number };
      }
  ).spectrumStats;

test("展开时绘制真实频谱，切换到静音音轨清空画布，始终复用音频节点", async ({ page }) => {
  await page.goto("/gallery");
  const player = page.locator(".music-player");
  const button = (name: string) => player.getByRole("button", { name, exact: true });
  const audio = player.locator("audio");
  const canvas = player.locator("canvas");
  await button("播放").click();
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(0.1);
  const original = await audio.elementHandle();
  await expect(canvas).toHaveCount(0);
  await button("展开音乐播放器").click();
  await expect(canvas).toBeVisible();
  await expect.poll(() => hasInk(canvas)).toBe(true);
  expect((await page.evaluate(stats)).reads).toBeGreaterThan(0);
  await button("收起音乐播放器").click();
  await expect(canvas).toHaveCount(0);
  await button("展开音乐播放器").click();
  await button("暂停").click();
  await expect(canvas).toHaveCount(0);
  await button("播放").click();
  await expect.poll(() => hasInk(canvas)).toBe(true);
  const src = await audio.getAttribute("src");
  await button("下一首").click();
  await expect(audio).not.toHaveAttribute("src", src!);
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(0.3);
  await expect.poll(() => hasInk(canvas)).toBe(false);
  expect(
    await original.evaluate((el) => el instanceof HTMLAudioElement && el.isConnected && !el.paused),
  ).toBe(true);
  expect(await page.evaluate(stats)).toMatchObject({ contexts: 1, sources: 1 });
});

test("离屏、减少动态和节省流量时停止采样，不暂停音乐", async ({ page }) => {
  await page.goto("/gallery");
  const player = page.locator(".music-player");
  const canvas = player.locator("canvas");
  await player.getByRole("button", { name: "展开音乐播放器" }).click();
  await player.getByRole("button", { name: "播放", exact: true }).click();
  await expect(canvas).toBeVisible();
  await page.setViewportSize({ width: 390, height: 840 });
  await expect(canvas).toHaveCount(0);
  const reads = (await page.evaluate(stats)).reads;
  const time = () => player.locator("audio").evaluate((el: HTMLAudioElement) => el.currentTime);
  const before = await time();
  await expect.poll(time).toBeGreaterThan(before + 0.2);
  expect((await page.evaluate(stats)).reads).toBe(reads);
  await page.setViewportSize({ width: 1280, height: 840 });
  await expect(canvas).toBeVisible();
  for (const hidden of [true, false]) {
    await page.evaluate((value) => {
      Object.defineProperty(document, "hidden", { configurable: true, value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    if (hidden) await expect(canvas).toHaveCount(0);
    else await expect(canvas).toBeVisible();
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(canvas).toBeVisible();
  await page.evaluate(() => {
    const connection = (navigator as Navigator & { connection: EventTarget }).connection;
    Object.defineProperty(connection, "saveData", { value: true });
    connection.dispatchEvent(new Event("change"));
  });
  await expect(canvas).toHaveCount(0);
  await expect(player.locator("audio")).toHaveJSProperty("paused", false);
  expect(await page.evaluate(stats)).toMatchObject({ contexts: 1, sources: 1 });
});

test("跨域请求失败降级后只保留原生播放，不接入 Web Audio", async ({ page }) => {
  const url = "https://media.invalid/unsafe.wav";
  await page.route("https://api.injahow.cn/meting/**", (route) =>
    route.fulfill({ json: [{ name: "降级", artist: "测试", url, pic: "" }] }),
  );
  const body = await readFile(new URL("./media/tone.wav", import.meta.url));
  await page.route(url, async (route) =>
    (await route.request().allHeaders()).origin
      ? route.abort("failed")
      : route.fulfill({ body, contentType: "audio/wav" }),
  );
  await page.goto("/gallery");
  const player = page.locator(".music-player");
  await player.getByRole("button", { name: "展开音乐播放器" }).click();
  await player.getByRole("button", { name: "播放", exact: true }).click();
  const audio = player.locator("audio");
  await expect(audio).toHaveJSProperty("crossOrigin", null);
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
    .toBeGreaterThan(0.2);
  await expect(player.locator("canvas")).toHaveCount(0);
  expect(await page.evaluate(stats)).toEqual({ contexts: 0, sources: 0, reads: 0 });
});
