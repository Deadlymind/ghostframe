"use client";
import { useEffect, useState } from "react";

/** Counts how often letters have arrived. Whatever is drawn with them needs to be drawn again then. */
export function useTypeface(): number {
  const [arrived, setArrived] = useState(0);
  useEffect(() => {
    const again = () => setArrived((before) => before + 1);
    document.fonts.addEventListener("loadingdone", again);
    return () => document.fonts.removeEventListener("loadingdone", again);
  }, []);
  return arrived;
}
