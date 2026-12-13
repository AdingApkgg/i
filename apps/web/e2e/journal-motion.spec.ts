import { expect, test } from "./fixtures";

test("博文首访能看到金线、年节点和条目入场，搜索保留同一页面", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // 从水合前开始采样，不依赖 goto 返回时动画还在播放。
  await page.addInitScript(() => {
    const sample = () => {
      const line = document.querySelector(".journal-rail path");
      const node = document.querySelector(".journal-node");
      const row = document.querySelector(".journal-year article");
      if (line && node && row) {
        const offset = Number.parseFloat(getComputedStyle(line).strokeDashoffset);
        if (
          offset > 0 &&
          offset < 1 &&
          Number(getComputedStyle(node).opacity) < 1 &&
          Number(getComputedStyle(row).opacity) < 1
        ) {
          performance.mark("journal-entered");
          return;
        }
      }
      if (performance.now() < 10000) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.goto("/blog");
  const entered = () => page.evaluate(() => performance.getEntriesByName("journal-entered").length);
  await expect.poll(entered).toBe(1);
  await expect(page.locator(".journal-head [data-title-flourish] path")).toBeVisible();
  await expect(page.locator(".journal-rail path").first()).toHaveCSS(
    "stroke-dashoffset",
    /^0(px)?$/,
  );
  await expect(page.locator(".journal-node").first()).toHaveCSS("opacity", "1");
  const entry = page.locator('.journal-year a[href="/blog/hello-world"]');
  const original = await entry.elementHandle();
  const input = page.getByRole("searchbox", { name: "搜索博文" });
  await input.fill("你好");
  await input.press("Enter");
  await expect(page).toHaveURL((url) => url.searchParams.get("q") === "你好");
  await expect(entry).toBeVisible();
  expect(await entry.evaluate((link, previous) => link === previous, original)).toBe(true);
});

test("运行中开启减少动态后，悬停复位，金线和标题刻线保持完整", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/blog");
  const row = page.locator(".journal-year article").first();
  const shift = () =>
    row.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
  await expect(async () => {
    await page.mouse.move(0, 0);
    await row.hover();
    await expect.poll(shift, { timeout: 1000 }).toBeGreaterThan(0);
  }).toPass({ timeout: 5000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(row).toHaveCSS("transform", "none");
  await expect(row).toHaveCSS("opacity", "1");
  for (const selector of [".journal-rail path", ".journal-head [data-title-flourish] path"]) {
    await expect(page.locator(selector).first()).toHaveCSS("stroke-dashoffset", /^0(px)?$/);
  }
  await page.mouse.move(0, 0);
  await row.hover();
  await row.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await expect(row).toHaveCSS("transform", "none");
});

test.describe("无脚本时间轴", () => {
  test.use({ javaScriptEnabled: false });
  test("初始输出包含完整的刻线、年份和可读文章", async ({ page }) => {
    await page.goto("/blog");
    await expect(page.locator(".journal-year h2").first()).toBeVisible();
    await expect(page.locator(".journal-year article").first()).toHaveCSS("opacity", "1");
    await expect(page.locator('.journal-year a[href="/blog/hello-world"]')).toBeVisible();
    for (const selector of [".journal-rail path", ".journal-head [data-title-flourish] path"]) {
      await expect(page.locator(selector).first()).toHaveCSS("stroke-dashoffset", /^0(px)?$/);
    }
  });
});
