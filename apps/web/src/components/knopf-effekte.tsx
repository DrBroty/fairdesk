import { type ComponentProps, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "../utils/tw";

// Button effects.
// Ideas from dqnamo.com/lab, own code.

/**
 * Button for final actions: only fires after being held for `duration` ms.
 * While held it fills from the left. Releasing early runs the fill back and nothing happens.
 * Works with mouse, touch and keyboard (hold Enter or Space). Just tapping shows a hint.
 */
export function HoldButton({
  onConfirm,
  duration = 1000,
  hint = "Gedrückt halten zum Bestätigen",
  className,
  children,
  disabled,
  ...props
}: Omit<ComponentProps<"button">, "onClick"> & {
  onConfirm: () => void;
  duration?: number;
  /** appears when the button is only tapped */
  hint?: string;
}) {
  const [progress, setProgress] = useState(0);
  const frame = useRef<number | null>(null);
  const start = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = null;
    start.current = null;
    setProgress(0);
  }, []);
  useEffect(() => stop, [stop]);

  const begin = () => {
    if (disabled || start.current !== null) return;
    start.current = performance.now();
    const tick = (now: number) => {
      if (start.current === null) return;
      const p = Math.min((now - start.current) / duration, 1);
      setProgress(p);
      if (p >= 1) {
        stop();
        navigator.vibrate?.(15);
        onConfirm();
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  const release = () => {
    if (start.current === null) return;
    const heldFor = performance.now() - start.current;
    stop();
    if (heldFor < 300) toast.info(hint, { id: "hold-button-hint" });
  };

  return (
    <button
      type="button"
      {...props}
      disabled={disabled}
      data-holding={progress > 0 ? "" : undefined}
      className={cn("hold-button select-none touch-none", className)}
      style={{ transform: progress > 0 ? `scale(${1 - progress * 0.04})` : undefined }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        begin();
      }}
      onPointerUp={release}
      onPointerCancel={stop}
      onLostPointerCapture={release}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          begin();
        } else if (e.key === "Escape") stop();
      }}
      onKeyUp={(e) => {
        if (e.key === "Enter" || e.key === " ") release();
      }}
      onBlur={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span aria-hidden className="hold-track">
        <span className="hold-fill" style={{ width: `${progress * 100}%` }} />
      </span>
      {children}
    </button>
  );
}

/**
 * Content of a button that changes its state ("Copy link" → "Copied").
 * The width glides along, the new text comes in softly from below. Change `state` = new text.
 */
export function DynamicLabel({ state, children, className }: { state: string; children: ReactNode; className?: string }) {
  const inner = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number | undefined>(undefined);
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const update = () => setWidth(el.getBoundingClientRect().width);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <span className={cn("dyn-width", className)} style={{ width }}>
      <span ref={inner} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <span key={state} className={cn("inline-flex items-center gap-1.5", !first.current && "dyn-label")}>
          {children}
        </span>
      </span>
    </span>
  );
}

/** State for a button that briefly shows "done" (e.g. "Sent") and then returns. */
export function useDone(ms = 1800) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const show = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setDone(true);
    timer.current = setTimeout(() => setDone(false), ms);
  }, [ms]);
  return [done, show] as const;
}
