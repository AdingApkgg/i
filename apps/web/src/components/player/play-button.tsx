import { useButton } from "@videojs/react";
import { usePlayer } from "@videojs/react/audio";
import { motion } from "motion/react";
import type { ReactNode, Ref } from "react";
import { useMotionPreference } from "@/lib/motion-preference";

/** 在 Video.js 统一的鼠标/键盘激活点记录意图，早于异步媒体 pause/error 事件。 */
export function MusicPlayButton({
  children,
  className,
  label,
  onIntent,
}: {
  children: ReactNode;
  className: string;
  label: string;
  onIntent: (play: boolean) => void;
}) {
  const player = usePlayer();
  const reduce = useMotionPreference();
  const { getButtonProps, buttonRef } = useButton({
    displayName: "MusicPlayButton",
    isDisabled: () => !player.target,
    onActivate: () => {
      const play = player.state.paused;
      onIntent(play);
      if (play) void player.play().catch(() => {});
      else player.pause();
    },
  });
  return (
    <button
      {...getButtonProps()}
      ref={buttonRef as Ref<HTMLButtonElement>}
      type="button"
      aria-label={label}
      className={`${className} motion-safe:transition-transform motion-safe:active:scale-90`}
    >
      <motion.span
        key={label}
        initial={reduce ? false : { scale: 0.75, opacity: 0.6 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 480, damping: 24 }}
        className="grid"
      >
        {children}
      </motion.span>
    </button>
  );
}
