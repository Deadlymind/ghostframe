"use client";
import { type RefObject, useEffect, useState } from "react";
import type { Size } from "@/engine/geometry";

/** How large an element is on screen, and again whenever that changes. */
export function useSize(target: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    const look = () => setSize((before) => (before.width === element.clientWidth && before.height === element.clientHeight ? before : { width: element.clientWidth, height: element.clientHeight }));
    look();
    const observer = new ResizeObserver(look);
    observer.observe(element);
    return () => observer.disconnect();
  }, [target]);
  return size;
}

/** Gives a canvas the pixels of the screen it is on. */
export function sharpen(canvas: HTMLCanvasElement, { width, height }: Size, most = 2): number {
  const scale = Math.min(most, window.devicePixelRatio || 1);
  const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  return scale;
}

/** The colours of the page for things that are drawn. Read again when the theme changes. */
export function inkOf(element: Element): { ground: string; first: string; second: string; meet: GlobalCompositeOperation } {
  const style = getComputedStyle(element);
  const get = (name: string) => style.getPropertyValue(name).trim();
  return { ground: get("--ground"), first: get("--first"), second: get("--second"), meet: get("--meet") === "multiply" ? "multiply" : "lighter" };
}

export const calm = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
