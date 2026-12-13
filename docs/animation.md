# 个人空间的动效分工

首页默认是阅读态。标题、人物、金线和绯红菱形在水合后依次入场，往下滚动时面片产生景深，章节线条和有照片的胶片进入视口时展开。不必点「演出模式」才能看到动画。演出模式才会开启面片呼吸、加强视点偏移并提高远景帧率。两档都能暂停。

## GSAP：首页时间轴和滚动

- `apps/web/src/components/public/scene-performance.tsx` 判断运行条件，按需加载 `reading-motion.ts`。动态分包不可用时保留静态页面；不锁滚动、不固定页面，不改变历史滚动位置。进入页面时已滚过首屏则跳过开场。
- `reading-motion.ts` 用时间轴编排署名、静帧人物、简介和行动入口。正文从可见状态开始，完成后释放行内透明度和变换。ScrollTrigger 改变浮岛外层的位移和缩放，以及三层 CSS3D 面片的 `--scroll-shift`，通过独立的 `translate` 与面片构图、视点和呼吸叠加。
- 章节分隔线和相片各自触发一次。GSAP 控制胶片里的图片，Motion 控制外层 `figure`，避免争抢同一个 `transform`。
- 减少动态、省流量、强制色彩或缺少 CSS3D 时保持静态。暂停、切到后台或离开首页会释放 GSAP 上下文与 Anime.js 作用域。持续演出离开首屏也会停下，但滚到正文仍能触发章节动画。

## Anime.js：线条和图形

- `reading-motion.ts` 绘制署名金线、转入绯红菱形；`site-header.tsx` 在指针进入或键盘聚焦时重描当前分组图标。切换目标先复原上一个图标，不移动焦点。
- `title-flourish.tsx` 绘制公共栏目的细剑刻线，`apps/web/src/routes/site/journal-motion.tsx` 绘制博文年轴金线并点亮年份节点。SVG 在服务端已经完整，装饰图形不参与辅助技术朗读。

## Motion：导航、博文与媒体

- `components/motion.tsx` 的 `PageTransition` 按路径切换；首屏跳过隐藏初态。`site-header.tsx` 用独立的 `LayoutGroup` 隔离桌面和手机导航的共享高亮。手机菜单保留原生 `dialog` 的焦点、Escape 和无脚本后备入口。
- 首页行动入口、作品和相册提供悬停或按压反馈。博文按年分组，前 24 篇共用一个入场预算，筛选时保留相同文章的位置过渡；其余文章直接输出 HTML，避免长列表逐条注册手势和布局测量。
- `photo-waterfall.tsx` 和 `photo-lightbox.tsx` 以照片 ID 共享布局。大图解码前沿用缩略图和原比例；切图方向过渡在外层，缩放和拖动在内层。`player/music-player.tsx` 让唱片和展开封面共享位置，不重建音频节点。
- `routes/site/shell.tsx` 保留 `MotionConfig reducedMotion="user"`；需要实时撤销的交互通过 `lib/motion-preference.ts` 订阅系统偏好。共享按钮和导出菜单直接使用 `motion-safe` CSS 和 Base UI 的进入、退出状态，不让额外的动画组件接管焦点或下载事件。

## Three.js 和 p5.js：按需绘制

- 首页可见、允许动态且通过准入才分别加载浮岛与光尘。关闭准入的测试栈直接使用 WebGL2，不请求 WebGPU 适配器。生产准入失败仍显示闸门，进站后设备或管线初始化失败才回退 WebGL2；上下文丢失回到 SVG 底图。光尘、CSS3D 和正文不依赖浮岛绘制成功。
- `aincrad-renderer.ts` 程序生成层台、窗灯、塔楼与浮石；`aincrad-dust.ts` 响应指针和点击。阅读态目标 12 FPS，演出态 30 FPS，窄屏降低分辨率或粒子数。离屏和暂停时停止提交，减少动态时移除画布。
- 相册详情页点击「记忆长廊」才加载三维展厅，保留当前与相邻照片。键盘方向键换图、Esc 返回；纹理不可用、减少动态或省流量时直接浏览图片。
- `route-particles.tsx` 只在前台路径变化时短暂绘制，锚点、博文筛选不触发。展开播放器并播放通过 CORS 的音源才启用真实频谱，32 个频段与唱片光晕共用分析器；不可见时停止采样，不打断音乐。

## 加载边界

p5 2.4.0 的错误提示模块在导入时就会请求相对路径的语言包，失败后还会向外部 CDN 请求。生产开关 `IS_MINIFIED` 不会阻止这个副作用。用 Bun 的 `patches/p5@2.4.0.patch` 保留内置提示、去掉自动翻译请求。升级时先复测 `graphics-scene.spec.ts`；上游不再发请求后即可移除补丁。

CSS3D 与看板娘独立运行；`packages/live2d` 提供 Cubism 2 封装及 `/live2d/` 本地资源，模型不进入 JS 包。资产、校验和许可见 [包说明](../packages/live2d/README.md)。无脚本时正文、链接、博文搜索和标签仍可用。

## 验证

执行 `bun run lint`、`bun run typecheck`、`bun run test`、`bun run build`，再使用 [固定浏览器环境](../README.md) 对生产构建跑 Playwright。重点看 `apps/web/e2e/` 下的用例：

- `reading-motion.spec.ts`：采样桌面和手机入场的多个中间帧，滚动景深、菜单与图标响应实时偏好。
- `journal-motion.spec.ts`：年轴、条目、搜索、减少动态与无脚本首屏。
- `media-motion.spec.ts`：共享过渡的实际几何位置、音频连续性、缩放与焦点归还。
- `particles.spec.ts`、`corridor.spec.ts`、`spectrum.spec.ts`：读取画布像素，核验聚散、切图纹理、音轨静音和资源释放。
- `content-export.spec.ts`：两种动态偏好下真实菜单和文件下载。
- `animation.spec.ts`、`navigation-motion.spec.ts`、`graphics-scene.spec.ts`、`home-performance.spec.ts`、`live2d.spec.ts`：跨页、离屏暂停、资源降级、布局和交互回归。WebGPU 准入单独运行，软件环境不能代替真实硬件验收。

官方参考：[Motion](https://motion.dev/docs/react-layout-animations)、[GSAP](https://gsap.com/docs/v3/GSAP/gsap.context/)、[Anime.js](https://animejs.com/documentation/getting-started/using-with-react)。
