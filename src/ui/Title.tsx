"use client";
import type { CSSProperties } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";

/**
 * How many letters the longest word has. The style sheet makes a headline so small that this
 * word stays in one piece on a phone: "Privacy" has 7 letters, in Russian it has 18. Chinese and
 * Japanese can change lines nearly everywhere, and Korean letters are wider.
 */
export const letters = (text: string): number =>
  Math.max(1, ...text.split(/\s+/).map((word) => (/[\u3040-\u30ff\u4e00-\u9fff]/.test(word) ? 1 : [...word].length * (/[\uac00-\ud7af]/.test(word) ? 1.6 : 1))));

// The headline of a page, exposed twice like everything here. `apart` leaves the
// second exposure where it fell.
export function Title({ children, apart = false }: { children: string; apart?: boolean }) {
  useLocale();
  return (
    <div className="title" data-apart={apart || undefined} style={{ "--letters": letters(t(children)) } as CSSProperties}>
      <span aria-hidden="true">{children}</span>
      <h1>{children}</h1>
    </div>
  );
}
