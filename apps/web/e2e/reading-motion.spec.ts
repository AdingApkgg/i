import { expect, test } from "./fixtures";

test("手机栏目展开和键盘图标描线尊重实时减少动态偏好", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator(".scene-controls")).toBeVisible();
  const menu = page.getByRole("button", { name: "栏目", exact: true });
  const dialog = page.locator(".public-menu-dialog");
  const summary = dialog.locator("summary").first();
  const path = summary.locator(".public-nav-icon path").first();
  await menu.click();
  await expect(dialog).not.toHaveCSS("transform", "none");
  await summary.focus();
  await expect(path).not.toHaveCSS("stroke-dashoffset", "0px");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(path).toHaveCSS("stroke-dashoffset", "0px");
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await expect(dialog).toHaveCSS("transform", "none");
  await summary.focus();
  await expect(path).toHaveCSS("stroke-dashoffset", "0px");
});

for (const width of [390, 1440]) {
  test(`阅读态首屏按层入场，滚动有景深，切换减少动态立即复原（${width}px）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // 从水合前开始采样，既不依赖下载耗时，也不靠动画类名断言效果。
    await page.addInitScript(() => {
      const samples = new Map<Element, Set<string>>();
      new MutationObserver((records) => {
        for (const { target } of records) {
          if (
            !(target instanceof HTMLElement) ||
            !target.matches(
              ".reading-identity h1, .reading-gem, .reading-portrait img, #journal .sao-section-rule",
            )
          )
            continue;
          const values = samples.get(target) ?? new Set<string>();
          values.add(target.style.transform);
          samples.set(target, values);
          if (values.size === 3) target.dataset.sampled = "yes";
        }
      }).observe(document, { attributes: true, attributeFilter: ["style"], subtree: true });
    });
    await page.goto("/");
    await expect(page.locator(".reading-stage")).toHaveAttribute("data-scene-mode", "reading");
    await expect(page.locator("[data-sampled=yes]")).toHaveCount(4);
    const far = page.locator(".scene-plane-far");
    const depth = () => far.evaluate((el) => getComputedStyle(el).translate);
    const start = await depth();
    await page.evaluate(() => window.scrollTo(0, 240));
    await expect.poll(depth).not.toBe(start);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(far).toHaveCSS("translate", "none");
    await expect(page.locator(".reading-gem")).toHaveCSS("transform", "none");
    await expect(page.locator(".reading-identity h1")).toHaveCSS("transform", "none");
  });
}
