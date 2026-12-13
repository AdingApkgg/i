import { animate, createScope } from "animejs";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/** 只在水合后按需加载。正文不从透明开始，站内锚点和历史滚动位置优先。 */
export function startReadingMotion(root: HTMLElement, firstVisit: boolean) {
  const field = root.querySelector<HTMLElement>(".scene-field");
  if (!field) return;
  const enter = firstVisit && field.getBoundingClientRect().top >= 0;
  const graphics = createScope({ root });
  if (enter) {
    graphics.add(() => {
      animate(".reading-hairline", { scaleX: [0, 1], duration: 680, ease: "out(3)" });
      animate(".reading-gem", {
        scale: [0.15, 1],
        rotate: ["-180deg", "0deg"],
        delay: 320,
        duration: 920,
        ease: "outBack",
      });
    });
  }
  const scene = gsap.context(() => {
    if (enter) {
      gsap
        .timeline({ defaults: { ease: "power3.out", clearProps: "opacity,transform" } })
        .from(".reading-identity h1", { x: -18, opacity: 0.55, duration: 0.9 })
        .from(".reading-portrait img", { scale: 0.94, opacity: 0.68, duration: 1.25 }, 0)
        .from(
          ".reading-intro, .reading-description",
          { x: -12, opacity: 0.6, stagger: 0.12, duration: 0.7 },
          0.18,
        )
        .from(".reading-actions", { opacity: 0.7, duration: 0.5 }, 0.42);
    }

    // 视差使用独立的 translate，保留面片翻转、视点和呼吸各自的 transform。
    const depth = gsap.timeline({
      scrollTrigger: { trigger: field, start: "top top", end: "bottom top", scrub: true },
    });
    depth.fromTo(
      "[data-castle-layer]",
      { yPercent: 0, scale: 1 },
      { yPercent: 16, scale: 1.12, ease: "none" },
      0,
    );
    root.querySelectorAll(".scene-plane").forEach((plane, index) => {
      depth.fromTo(
        plane,
        { "--scroll-shift": "0%" },
        {
          "--scroll-shift": `${[16, 8, -20][index]}%`,
          ease: "none",
        },
        0,
      );
    });
    for (const rule of root.querySelectorAll(".sao-section-rule")) {
      gsap.from(rule, {
        scaleX: 0,
        transformOrigin: "left",
        duration: 0.95,
        ease: "power2.inOut",
        scrollTrigger: { trigger: rule, start: "top 98%", once: true },
      });
    }
    const film = root.querySelector(".sao-memory-film");
    if (film) {
      gsap.from(film.querySelectorAll(".sao-memory img"), {
        scale: 1.12,
        opacity: 0.55,
        stagger: 0.13,
        duration: 1,
        ease: "power3.out",
        clearProps: "opacity,transform",
        scrollTrigger: { trigger: film, start: "top 95%", once: true },
      });
    }
  }, root);
  return () => {
    scene.revert();
    graphics.revert();
  };
}
