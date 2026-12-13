import { animate, createScope } from "animejs";
import { motion, useAnimationControls } from "motion/react";
import { type ReactNode, useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/motion-preference";

export function YearMark({ year, active }: { year: string; active: boolean }) {
  const root = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!active || prefersReducedMotion()) return;
    const scope = createScope({ root }).add(() => {
      animate(".journal-rail path", { strokeDashoffset: [1, 0], duration: 960, ease: "out(3)" });
      animate(".journal-node", {
        opacity: [0.25, 1],
        scale: [0.55, 1.25, 1],
        duration: 620,
        ease: "out(2)",
      });
    });
    return () => scope.revert();
  }, [active]);
  return (
    <h2 ref={root}>
      {year}
      <span className="journal-node" aria-hidden="true" />
      <svg
        className="journal-rail"
        aria-hidden="true"
        viewBox="0 0 2 100"
        preserveAspectRatio="none"
      >
        <path
          d="M1 0V100"
          stroke="currentColor"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset="0"
        />
      </svg>
    </h2>
  );
}

// 只增强前几屏，预算跨年份共享；深处的文章仍是普通 HTML，不注册投影或手势。
export const ENTRY_LIMIT = 24;

export function JournalEntry({ index, children }: { index: number; children: ReactNode }) {
  const controls = useAnimationControls();
  const initialIndex = useRef(index);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    void controls.start({
      opacity: [0.4, 1],
      y: [14, 0],
      transition: {
        duration: 0.48,
        delay: Math.min(initialIndex.current, 7) * 0.055,
        ease: [0.22, 1, 0.36, 1],
      },
    });
    return () => controls.stop();
  }, [controls]);
  return (
    <motion.article
      layout="position"
      initial={false}
      animate={controls}
      tabIndex={-1}
      whileHover={{ x: 4 }}
      whileTap={{ scale: 0.99 }}
      transition={{ duration: 0.18, layout: { duration: 0.34, ease: "easeOut" } }}
    >
      {children}
    </motion.article>
  );
}
