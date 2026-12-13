import { Button } from "@i/ui";
import { LayoutGroup } from "motion/react";
import { Form, Link } from "react-router";
import { TitleFlourish } from "@/components/public/title-flourish";
import { degradeTo } from "@/lib/degrade.server";
import { formatDate } from "@/lib/format";
import { journalPath, LANG_LABEL } from "@/lib/journal";
import { useMotionPreference } from "@/lib/motion-preference";
import { serverApi } from "@/lib/orpc/api.server";
import { seo } from "@/lib/seo";
import { thumbProps } from "@/lib/thumb";
import type { Route } from "./+types/blog";
import { ENTRY_LIMIT, JournalEntry, YearMark } from "./journal-motion";
import "./journal.css";

const LANGS = ["zh", "ja", "en"] as const;

export async function loader({ request }: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams;
  const lang = LANGS.find((l) => l === params.get("lang")) ?? "zh";
  const q = params.get("q")?.trim() ?? "";
  const tag = params.get("tag") ?? "";
  const query = q.toLowerCase();
  const posts = await serverApi(request).blog.list({ lang }).catch(degradeTo(null));
  const years = new Map<string, NonNullable<typeof posts>>();
  const tags = new Set<string>();
  let count = 0;
  for (const post of posts ?? []) {
    const labels = post.tags ?? [];
    for (const t of labels) tags.add(t);
    if (tag && !labels.includes(tag)) continue;
    if (
      query &&
      ![post.title, post.excerpt, ...labels].some((s) => s?.toLowerCase().includes(query))
    )
      continue;
    const year = formatDate(post.publishedAt ?? post.createdAt, { year: "numeric" });
    const group = years.get(year);
    if (group) group.push(post);
    else years.set(year, [post]);
    count++;
  }
  return { years: [...years], tags: [...tags], count, lang, q, tag, failed: posts === null };
}

export const meta: Route.MetaFunction = (args) =>
  seo(args, {
    title: "博文",
    path: journalPath(args.loaderData?.lang ?? "zh"),
    noindex: Boolean(args.loaderData?.q || args.loaderData?.tag),
    alternates: LANGS.map((lang) => ({ lang, path: journalPath(lang) })),
  });

export default function BlogPage({ loaderData }: Route.ComponentProps) {
  const { years, tags, count, lang, q, tag, failed } = loaderData;
  const reduce = useMotionPreference();
  let offset = 0;
  return (
    <div className="journal">
      <header className="journal-head">
        <div>
          <h1>博文</h1>
          <TitleFlourish />
        </div>
        {!failed && <span>{count} 篇</span>}
        <nav aria-label="语言" className="journal-languages">
          {LANGS.map((l) => (
            <Link key={l} to={journalPath(l)} aria-current={lang === l ? "page" : undefined}>
              {LANG_LABEL[l]}
            </Link>
          ))}
        </nav>
        {lang === "zh" && (
          <a href="/rss.xml" aria-label="订阅中文博文 RSS">
            RSS
          </a>
        )}
      </header>
      <div className="journal-tools">
        <search>
          <Form action="/blog" method="get">
            {lang !== "zh" && <input type="hidden" name="lang" value={lang} />}
            {tag && <input type="hidden" name="tag" value={tag} />}
            <input
              key={q}
              type="search"
              name="q"
              defaultValue={q}
              aria-label="搜索博文"
              placeholder="标题、摘要或标签"
            />
            <Button type="submit" variant="ghost">
              搜索
            </Button>
          </Form>
        </search>
        {tags.length > 0 && (
          <details key={tag}>
            <summary>{tag ? <strong>#{tag}</strong> : "按标签浏览"}</summary>
            <div className="journal-tags">
              {tags.map((t) => (
                <Link
                  key={t}
                  to={journalPath(lang, t, q)}
                  aria-current={tag === t ? "true" : undefined}
                >
                  {t}
                </Link>
              ))}
            </div>
          </details>
        )}
        {(q || tag) && <Link to={journalPath(lang)}>清除筛选</Link>}
      </div>
      {failed ? (
        <p>博文暂时无法读取，请稍后再试。</p>
      ) : (
        count === 0 && <p>{q || tag ? "没有匹配的博文" : "这个语言还没有博文。"}</p>
      )}
      <LayoutGroup>
        {years.map(([year, posts]) => {
          const start = offset;
          offset += posts.length;
          return (
            <section className="journal-year" key={year}>
              <YearMark year={year} active={!reduce && start < ENTRY_LIMIT} />
              <div lang={lang}>
                {posts.map((post, i) => {
                  const date = post.publishedAt ?? post.createdAt;
                  const index = start + i;
                  const content = (
                    <>
                      <time dateTime={new Date(date).toISOString()}>
                        {formatDate(date, { month: "2-digit", day: "2-digit" })}
                      </time>
                      <div>
                        <h3>
                          <Link prefetch="intent" to={`/blog/${post.slug}`}>
                            {post.title}
                          </Link>
                        </h3>
                        {post.excerpt && <p className="line-clamp-2">{post.excerpt}</p>}
                        {post.tags && post.tags.length > 0 && (
                          <div className="journal-tags">
                            {post.tags.map((t) => (
                              <Link key={t} to={journalPath(lang, t, q)}>
                                {t}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                      {post.coverUrl && (
                        <img
                          {...thumbProps(post.coverUrl, [320, 640], "150px")}
                          alt=""
                          loading="lazy"
                        />
                      )}
                    </>
                  );
                  return !reduce && index < ENTRY_LIMIT ? (
                    <JournalEntry key={post.slug} index={index}>
                      {content}
                    </JournalEntry>
                  ) : (
                    <article key={post.slug}>{content}</article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </LayoutGroup>
    </div>
  );
}
