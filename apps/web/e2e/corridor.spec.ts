import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { expect, test } from "./fixtures";

// seed 的照片顺序有 id 兜底，按瀑布流读取顺序。用不同色块验证纹理而非只检查标题。
const colors = { umi: "red", sakura: "lime", machi: "blue" };

async function album(page: Page) {
  await page.route("https://picsum.photos/**", (route) => {
    const seed = new URL(route.request().url()).pathname.split("/")[2] as keyof typeof colors;
    return route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="${colors[seed]}"/></svg>`,
    });
  });
  await page.goto("/gallery/旅行记录");
  const trigger = page.getByRole("button", { name: /记忆长廊/ });
  await expect(trigger).toBeVisible();
  const photos = await page
    .locator("figure button img")
    .evaluateAll((imgs) =>
      imgs.map((img) => ({ title: img.getAttribute("alt")!, src: img.getAttribute("src")! })),
    );
  expect(photos.length).toBeGreaterThanOrEqual(2);
  return { trigger, photos, dialog: page.getByRole("dialog", { name: "记忆长廊" }) };
}

async function centerColor(canvas: Locator) {
  const image = sharp(await canvas.screenshot());
  const { width, height } = await image.metadata();
  const [r, g, b] = await image
    .extract({ left: Math.floor(width / 2), top: Math.floor(height / 2), width: 1, height: 1 })
    .raw()
    .toBuffer();
  if (r! > 220 && g! < 40 && b! < 40) return "red";
  if (g! > 220 && r! < 40 && b! < 40) return "lime";
  if (b! > 220 && r! < 40 && g! < 40) return "blue";
  return null;
}

test("按需进入长廊，方向键切换真实纹理，退出释放上下文并归还焦点", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (req) => {
    if (/\/(?:corridor-renderer|three)[.-].*\.js/.test(req.url())) scripts.push(req.url());
  });
  const { trigger, photos, dialog } = await album(page);
  expect(scripts).toEqual([]);
  await trigger.click();
  const canvas = dialog.locator("canvas");
  await expect(canvas).toBeVisible();
  const context = await canvas.evaluateHandle((el: HTMLCanvasElement) => el.getContext("webgl2")!);
  for (const [i, key] of [
    [0, null],
    [1, "ArrowRight"],
    [0, "ArrowLeft"],
  ] as const) {
    if (key) await page.keyboard.press(key);
    const photo = photos[i]!;
    const seed = new URL(photo.src).pathname.split("/")[2] as keyof typeof colors;
    await expect(dialog.getByText(photo.title, { exact: true })).toBeVisible();
    await expect.poll(() => centerColor(canvas)).toBe(colors[seed]);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect.poll(() => context.evaluate((gl) => gl.isContextLost())).toBe(true);
  await page.getByRole("button", { name: "查看海边", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "海边" })).toBeVisible();
});

test("切到后台卸载画布，恢复后切换减少动态保留当前位置", async ({ page }) => {
  const { trigger, photos, dialog } = await album(page);
  await trigger.click();
  const canvas = dialog.locator("canvas");
  await expect(canvas).toBeVisible();
  await page.keyboard.press("ArrowRight");
  const hidden = (value: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, value);
  await hidden(true);
  await expect(canvas).toHaveCount(0);
  await hidden(false);
  await expect(canvas).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveCount(0);
  await expect(dialog.getByRole("img", { name: photos[1]!.title })).toBeVisible();
  await dialog.getByRole("button", { name: "上一张" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("img", { name: photos[1]!.title })).toBeVisible();
});

for (const mode of ["reduce", "saveData", "noWebGL"] as const) {
  test(`${mode} 下静态看图，保留切换与关闭`, async ({ page }) => {
    if (mode === "reduce") await page.emulateMedia({ reducedMotion: "reduce" });
    if (mode === "saveData") {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "connection", {
          value: Object.assign(new EventTarget(), { saveData: true }),
        });
      });
    }
    if (mode === "noWebGL") {
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args) {
          if (String(args[0]).startsWith("webgl")) return null;
          return Reflect.apply(original, this, args);
        } as typeof original;
      });
    }
    const { trigger, photos, dialog } = await album(page);
    await trigger.click();
    await expect(dialog.getByRole("img", { name: photos[0]!.title })).toBeVisible();
    await dialog.getByRole("button", { name: "下一张" }).click();
    await expect(dialog.getByRole("img", { name: photos[1]!.title })).toBeVisible();
    await expect(dialog.locator("canvas")).toHaveCount(0);
    await dialog.getByRole("button", { name: "关闭记忆长廊" }).click();
    await expect(trigger).toBeFocused();
  });
}
