import { expect, test } from "./fixtures";
import { navigateMain } from "./navigation-helpers";

// 动的是标记，不是链接；键盘焦点和当前项的下划线始终跟随真实链接。
for (const width of [390, 799, 800, 1440]) {
  for (const reduce of [false, true]) {
    test(`连续跨组只有一个可识别当前项（${width}px，减少动态=${reduce}）`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: reduce ? "reduce" : "no-preference" });
      await page.goto("/");
      for (const [label, group, path] of [
        ["音乐", "收藏", "/music"],
        ["舞萌", "兴趣", "/maimai"],
        ["相册", "日常", "/gallery"],
      ] as const) {
        await navigateMain(page, label, group);
        await expect(page).toHaveURL(path);
        if (width < 800) await page.getByRole("button", { name: "栏目", exact: true }).click();
        const nav = page.getByRole("navigation", {
          name: width < 800 ? "手机全部栏目" : "桌面主导航",
          exact: true,
        });
        const current = nav.getByRole("link", { name: label, exact: true });
        await expect(current).toHaveAttribute("aria-current", "page");
        await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);
        await current.focus();
        await expect(current).toBeInViewport();
        const style = await current.evaluate((node) => ({
          weight: getComputedStyle(node).fontWeight,
          decoration: getComputedStyle(node).textDecorationLine,
          transform: getComputedStyle(node).transform,
          animation: getComputedStyle(node).animationName,
        }));
        expect(Number(style.weight)).toBeGreaterThanOrEqual(600);
        expect(style.decoration).toContain("underline");
        expect(style.transform).toBe("none");
        expect(style.animation).toBe("none");
        const marker = current.locator("[data-nav-highlight]");
        await expect(nav.locator("[data-nav-highlight]")).toHaveCount(1);
        await expect(marker).toBeVisible();
        await expect
          .poll(async () => {
            const target = (await current.boundingBox())!;
            const box = (await marker.boundingBox())!;
            return Math.abs(box.y + box.height / 2 - target.y - target.height / 2);
          })
          .toBeLessThan(1);
        if (reduce) await expect(marker).toHaveCSS("transform", "none");
        if (width < 800) await page.keyboard.press("Escape");
      }
    });
  }
}
