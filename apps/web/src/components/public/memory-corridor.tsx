import { ChevronLeft, ChevronRight, GalleryHorizontalEnd, X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { useMotionPreference } from "@/lib/motion-preference";
import { thumb } from "@/lib/thumb";
import type { Corridor } from "./corridor-renderer";
import type { LightboxPhoto } from "./photo-lightbox";
import "./memory-corridor.css";

interface Props {
  items: LightboxPhoto[];
  loadMore?: () => Promise<{ isError: boolean }>;
}

export function MemoryCorridor(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3 flex justify-end">
      <button
        type="button"
        className="inline-flex items-center gap-2 rounded-full bg-soft px-4 py-2 text-sm font-medium hover:text-primary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <GalleryHorizontalEnd className="size-4" aria-hidden />
        记忆长廊
      </button>
      {open && <CorridorDialog {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}

const connection = () =>
  (navigator as Navigator & { connection?: Partial<EventTarget> & { saveData?: boolean } })
    .connection;

function subscribe(notify: () => void) {
  const network = connection();
  network?.addEventListener?.("change", notify);
  document.addEventListener("visibilitychange", notify);
  return () => {
    network?.removeEventListener?.("change", notify);
    document.removeEventListener("visibilitychange", notify);
  };
}

const mode = () => (document.hidden ? "hidden" : connection()?.saveData ? "static" : "active");

function CorridorDialog({ items, loadMore, onClose }: Props & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const reduce = useMotionPreference();
  const preference = useSyncExternalStore(subscribe, mode);
  const current = Math.min(index, items.length - 1);
  const photo = items[current]!;
  const flat = failed || reduce || preference === "static";
  const last = current === items.length - 1;

  // 翻到边界时，刚点的按钮变为 disabled 会失焦；方向键仍要能折返。
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    void move(event.key === "ArrowLeft" ? -1 : 1);
  });

  useEffect(() => {
    const el = dialog.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      el.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function move(step: number) {
    if (loading) return;
    setError(false);
    if (step > 0 && last) {
      if (!loadMore) return;
      setLoading(true);
      const result = await loadMore();
      setLoading(false);
      if (result.isError) {
        setError(true);
        return;
      }
    }
    setIndex(Math.max(0, current + step));
  }

  return (
    <dialog
      ref={dialog}
      aria-label="记忆长廊"
      className="memory-corridor"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="flex items-center justify-between px-5 pt-3">
        <span className="text-sm">记忆长廊{flat && " · 静态浏览"}</span>
        <button type="button" aria-label="关闭记忆长廊" onClick={close}>
          <X />
        </button>
      </div>
      <div className="relative min-h-0">
        {preference === "hidden" ? null : flat ? (
          <img
            key={photo.id}
            alt={photo.title || "照片"}
            src={thumb(photo.thumbUrl || photo.imageUrl, 960)}
            className="size-full object-contain px-4"
          />
        ) : (
          <Stage items={items} index={current} onFail={() => setFailed(true)} />
        )}
      </div>
      <div className="flex items-center justify-center gap-4 px-4 py-4">
        <button
          type="button"
          aria-label="上一张"
          disabled={!current || loading}
          onClick={() => move(-1)}
        >
          <ChevronLeft />
        </button>
        <div className="min-w-0 max-w-xs flex-1 text-center" aria-live="polite" aria-atomic="true">
          <p className="truncate font-medium">{photo.title || "照片"}</p>
          <p className="mt-1 text-xs tabular-nums opacity-80">
            {error
              ? "加载失败，请重试"
              : loading
                ? "加载中…"
                : `${current + 1} / ${items.length}${loadMore ? "+" : ""}`}
          </p>
        </div>
        <button
          type="button"
          aria-label="下一张"
          disabled={(last && !loadMore) || loading}
          onClick={() => move(1)}
        >
          <ChevronRight />
        </button>
      </div>
    </dialog>
  );
}

function Stage({
  items,
  index,
  onFail,
}: {
  items: LightboxPhoto[];
  index: number;
  onFail: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<Corridor | null>(null);
  const [ready, setReady] = useState(false);
  const start = useEffectEvent((corridor: Corridor) => corridor.show(items, index));
  const fallback = useEffectEvent(onFail);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const fail = () => {
      if (!signal.aborted) fallback();
    };
    async function mount() {
      const { createCorridor } = await import("./corridor-renderer");
      if (signal.aborted) return;
      const corridor = await createCorridor(host.current!, signal, () => setReady(true), fail);
      if (!signal.aborted && corridor) {
        scene.current = corridor;
        start(corridor);
      }
    }
    void mount().catch(fail);
    return () => {
      controller.abort();
      scene.current = null;
    };
  }, []);
  useEffect(() => scene.current?.show(items, index), [items, index]);

  return (
    <div ref={host} className="absolute inset-0" aria-busy={!ready}>
      {!ready && <p className="absolute inset-0 grid place-items-center text-sm">正在布展…</p>}
    </div>
  );
}
