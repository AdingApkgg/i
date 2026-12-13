import { expect, test } from "./fixtures";

test("博文按年收录，能从正文跳到同标签并在结果中检索", async ({ page }) => {
  await page.goto("/blog/hello-world");
  await page.getByRole("link", { name: "随笔", exact: true }).click({ timeout: 5000 });
  await expect(page).toHaveURL(
    (url) => url.pathname === "/blog" && url.searchParams.get("tag") === "随笔",
  );
  const search = page.getByRole("searchbox", { name: "搜索博文" });
  await search.fill("找不到这篇随笔");
  await search.press("Enter");
  await expect(page.getByText("没有匹配的博文")).toBeVisible();
  await search.fill("你好");
  await search.press("Enter");
  const entry = page.locator('main article a[href="/blog/hello-world"]');
  await expect(entry).toBeVisible();
  await page.reload();
  await expect(search).toHaveValue("你好");
  expect(new URL(page.url()).searchParams.get("tag")).toBe("随笔");
  await expect(page.getByRole("heading", { level: 2, name: /^\d{4}年$/ })).toBeVisible();
  await entry.click();
  await expect(page).toHaveURL("/blog/hello-world");
});

test("无脚本仍可搜索摘要，按语言清除筛选", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    await context.route(
      (url) => url.origin !== new URL(baseURL!).origin,
      (route) => route.abort(),
    );
    const page = await context.newPage();
    await page.goto("/blog?lang=en&q=test&tag=note");
    await page.getByRole("link", { name: "清除筛选" }).click({ timeout: 5000 });
    await expect(page).toHaveURL("/blog?lang=en");
    await page.getByRole("link", { name: "中文" }).click();
    const input = page.getByRole("searchbox", { name: "搜索博文" });
    await input.fill("DRIZZLE");
    await input.press("Enter");
    await expect(page.locator('main article a[href="/blog/hello-world"]')).toBeVisible();
  } finally {
    await context.close();
  }
});
