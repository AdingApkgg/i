import { fileURLToPath } from "node:url";
import type { Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

// 点击与采样在页面内连续执行，避免 Playwright 往返错过起始帧。唱片旋转不影响中心点。
async function traceImage(trigger: Locator, target: string, axis: "centerY" | "width") {
  await trigger.focus();
  return trigger.evaluate(
    async (button, { target, axis }) => {
      const measure = (image: Element) => {
        const rect = image.getBoundingClientRect();
        return axis === "width" ? rect.width : rect.top + rect.height / 2;
      };
      const start = measure(button.querySelector("img")!);
      (button as HTMLElement).click();
      const samples: number[] = [];
      const until = performance.now() + 700;
      do {
        await new Promise(requestAnimationFrame);
        const image = document.querySelector(target);
        if (image?.clientWidth) samples.push(measure(image));
      } while (performance.now() < until);
      const end = samples.at(-1)!;
      return {
        distance: Math.abs(end - start),
        progress: samples.map((x) => (x - start) / (end - start)),
      };
    },
    { target, axis },
  );
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test.describe(`媒体共享过渡 ${reducedMotion}`, () => {
    test.use({ reducedMotion });
    test.beforeEach(async ({ page }) => {
      await page.route("https://picsum.photos/**", (route) =>
        route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="pink"/></svg>',
        }),
      );
    });

    function expectPath({ distance, progress }: Awaited<ReturnType<typeof traceImage>>) {
      expect(distance).toBeGreaterThan(60);
      if (reducedMotion === "reduce") {
        expect(progress.every((p) => Math.abs(p - 1) < 0.02)).toBe(true);
      } else {
        expect(progress.some((p) => p > 0.05 && p < 0.75)).toBe(true);
      }
    }

    test("播放中展开唱片，封面从原位置移动且音频不中断", async ({ page }) => {
      await page.route("https://api.injahow.cn/meting/**", (route) =>
        route.fulfill({
          json: [
            { name: "旋律", artist: "测试", url: "/tone.wav", pic: "https://picsum.photos/cover" },
          ],
        }),
      );
      await page.route("**/tone.wav", (route) =>
        route.fulfill({
          path: fileURLToPath(new URL("./media/tone.wav", import.meta.url)),
          contentType: "audio/wav",
        }),
      );
      await page.goto("/gallery");
      const player = page.locator(".music-player");
      await player.getByRole("button", { name: "播放", exact: true }).click();
      const audio = player.locator("audio");
      await expect
        .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
        .toBeGreaterThan(0.1);
      const original = await audio.elementHandle();
      const expand = player.getByRole("button", { name: "展开音乐播放器" });
      expectPath(await traceImage(expand, ".music-player-dock img:not(button img)", "centerY"));
      await player.getByRole("button", { name: "收起音乐播放器" }).click();
      await expect(expand).toBeVisible();
      expect(
        await original.evaluate(
          (el) => el instanceof HTMLAudioElement && el.isConnected && !el.paused,
        ),
      ).toBe(true);
    });

    test("从缩略图放大到灯箱，支持点击缩放和焦点归还", async ({ page }) => {
      await page.goto("/gallery/旅行记录");
      await page.waitForLoadState("networkidle");
      const trigger = page.getByRole("button", { name: "查看海边", exact: true });
      expectPath(await traceImage(trigger, '[role="dialog"] img', "width"));
      const dialog = page.getByRole("dialog", { name: "海边" });
      await dialog.getByRole("img").click();
      await expect(dialog.getByText("250%", { exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });
  });
}
