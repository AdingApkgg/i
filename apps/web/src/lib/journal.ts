export const LANG_LABEL: Record<string, string> = { zh: "中文", ja: "日本語", en: "English" };

export function journalPath(lang: string, tag = "", q = "") {
  const params = new URLSearchParams();
  if (lang !== "zh") params.set("lang", lang);
  if (tag) params.set("tag", tag);
  if (q) params.set("q", q);
  return params.size ? `/blog?${params}` : "/blog";
}
