import type { RouterClient } from "@orpc/server";
import type { AppRouter } from "@/server/router";
import { STORED } from "./thumb";

type Api = RouterClient<AppRouter>;
export type HomePost = Awaited<ReturnType<Api["blog"]["list"]>>[number];
export type HomeMoment = Awaited<ReturnType<Api["moments"]["list"]>>[number];
export type HomeProject = Awaited<ReturnType<Api["project"]["list"]>>[number];

type HomePhoto = Awaited<ReturnType<Api["gallery"]["page"]>>["items"][number];
const ownedImage = (url: string) =>
  url.startsWith(STORED) || url.startsWith("https://gh.saop.cc/img/");

/** 首页只展示自有图片，沿用相册排序；外部缩略图回退至原图。 */
export const previewPhotos = (items: HomePhoto[]) =>
  items
    .filter((item) => ownedImage(item.imageUrl))
    .slice(0, 3)
    .map(({ id, title, imageUrl, thumbUrl }) => ({
      id,
      title,
      imageUrl,
      thumbUrl: thumbUrl && ownedImage(thumbUrl) ? thumbUrl : null,
    }));

export type HomeResult<T> = { status: "ready" | "error"; items: T[] };
export type HomeState<T> = HomeResult<T> | { status: "loading"; items: T[] };
export type HomeContent = {
  posts: HomeResult<HomePost>;
  moments: HomeResult<HomeMoment>;
  projects: HomeResult<HomeProject>;
  photos: HomeResult<ReturnType<typeof previewPhotos>[number]>;
};

/** 保留接口的公开原文顺序，不重排、不修改记录，也不把草稿序列化进首页。 */
export const previewPosts = <T extends { status: string }>(items: T[]) =>
  items.filter((item) => item.status === "published").slice(0, 3);
export const previewShort = <T>(items: T[]) => items.slice(0, 2);
