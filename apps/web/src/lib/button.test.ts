import { Button } from "@i/ui";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

describe("共享按钮", () => {
  it("默认不提交表单，显式提交按钮保留原生禁用状态", () => {
    const action = renderToStaticMarkup(createElement(Button, null, "预览"));
    expect(action).toContain('type="button"');
    const submit = renderToStaticMarkup(
      createElement(Button, { type: "submit", disabled: true }, "保存"),
    );
    expect(submit).toContain('type="submit"');
    expect(submit).toContain(' disabled=""');
  });

  it("组合自定义按钮时只生成一个控件，按状态合并样式且允许覆盖尺寸", () => {
    const html = renderToStaticMarkup(
      createElement(Button, {
        render: createElement("button", { type: "button", title: "导出" }),
        disabled: true,
        size: "sm",
        variant: "outline",
        className: ({ disabled }) => (disabled ? "h-10" : "h-9"),
      }),
    );
    expect(html.match(/<button\b/g)).toHaveLength(1);
    expect(html).toContain('title="导出"');
    expect(html).toContain("border-border");
    expect(html).toContain("h-10");
    expect(html).not.toContain("h-8");
  });
});
