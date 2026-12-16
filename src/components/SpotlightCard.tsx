"use client";

import type { ComponentProps, PointerEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

interface SpotlightCardProps extends ComponentProps<"div"> {
  color?: string;
  size?: number;
}

/**
 * Adapted from 21st.dev Spotlight Card (ID 47560, MIT).
 * Renders a pointer-following subtle radial glow without extra runtime dependencies.
 */
export function SpotlightCard({
  color = "rgba(245, 158, 11, 0.14)",
  size = 340,
  className = "",
  children,
  onPointerMove,
  onPointerEnter,
  onPointerLeave,
  ...props
}: SpotlightCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const updatePointer = useCallback((clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setCoords({
      x: clientX - rect.left,
      y: clientY - rect.top,
    });
  }, []);

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    onPointerMove?.(e);
    if (reducedMotion || e.pointerType === "touch") return;
    updatePointer(e.clientX, e.clientY);
  }

  function handlePointerEnter(e: PointerEvent<HTMLDivElement>) {
    onPointerEnter?.(e);
    if (reducedMotion || e.pointerType === "touch") return;
    updatePointer(e.clientX, e.clientY);
    setActive(true);
  }

  function handlePointerLeave(e: PointerEvent<HTMLDivElement>) {
    onPointerLeave?.(e);
    setActive(false);
  }

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className={`surface-card relative isolate overflow-hidden ${className}`}
      {...props}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-200"
        style={{
          opacity: active ? 1 : 0,
          background: `radial-gradient(${size}px circle at ${coords.x}px ${coords.y}px, ${color}, transparent 68%)`,
        }}
      />
      {children}
    </div>
  );
}
