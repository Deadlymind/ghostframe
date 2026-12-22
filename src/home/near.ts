"use client";
import { type RefObject, useEffect, useRef, useState } from "react";

/** Becomes true when an element is about to be scrolled into view, so its photos can wait until then. */
export function useNear<E extends HTMLElement>(margin = "700px"): [RefObject<E | null>, boolean] {
  const target = useRef<E>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !target.current) return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: margin });
    observer.observe(target.current);
    return () => observer.disconnect();
  }, [near, margin]);
  return [target, near];
}
