// 按短语保留首页窄屏断行位置，分享卡片和订阅源仍使用完整文案。
const intro = ["独属于某个", "变态的后花园"] as const;
const subtitle = ["用 Hono 和 ", "React Router ", "慢慢长大的地方"] as const;
const tagline = `${intro.join("")} · ${subtitle.join("")}`;

/** Global site metadata — used by layout, nav, footer, SEO. */
export const siteConfig = {
  name: "i",
  title: "Asuna",
  handle: "@AdingApkgg",
  intro,
  subtitle,
  description: tagline,
  tagline,
  // Default origin; the app overrides with NEXT_PUBLIC_SITE_URL where needed.
  url: "http://localhost:3000",
  locale: "zh-CN",
  socials: {
    github: "https://github.com/AdingApkgg",
    bilibili: "https://space.bilibili.com/1198037522",
    telegram: "https://t.me/AsunaNarusaka",
    email: "mailto:i@saop.cc",
    rss: "/rss.xml",
  },
} as const;

export type SiteConfig = typeof siteConfig;
