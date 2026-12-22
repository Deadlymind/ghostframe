// Which photos are on screen at a moment of the video, and how much of each.

import { clamp } from "./geometry";

/** Two photos and how far one has turned into the other, 0 to 1. */
export type Moment = { from: number; to: number; blend: number };

const ease = (value: number): number => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};

/** The order in which photos appear. There and back, the ends are not shown twice. */
export function sequence(count: number, back: boolean): number[] {
  const list = Array.from({ length: count }, (_, index) => index);
  return back && count > 2 ? [...list, ...list.slice(1, -1).reverse()] : list;
}

/**
 * A time-lapse gives every photo the same time. With soft changes, the second
 * half of that time is spent turning into the next photo, so each one is also
 * seen on its own.
 */
export function steps(progress: number, count: number, soft: boolean, back: boolean): Moment {
  const list = sequence(count, back);
  // On the way back the last photo turns into the first one again.
  const position = clamp(progress) * list.length;
  const index = Math.min(list.length - 1, Math.floor(position));
  const next = back ? (index + 1) % list.length : Math.min(list.length - 1, index + 1);
  const blend = soft ? ease((position - index - 0.5) / 0.5) : 0;
  return { from: list[index], to: list[next], blend: list[index] === list[next] ? 0 : blend };
}

/** Where the line of a wipe is, or how far a fade has come: a short rest at both ends. */
export function sway(progress: number, back: boolean): number {
  const t = clamp(progress);
  if (back) return ease((1 - Math.cos(2 * Math.PI * t)) / 2);
  return ease((t - 0.08) / 0.84);
}

/** The moment at which a photo is seen on its own, for jumping to it. */
export function momentOf(index: number, count: number, back: boolean): number {
  const long = sequence(count, back).length;
  return clamp((index + 0.25) / long);
}

/** 83.25 as 1:23.2, in the numerals of the language. */
export function clock(language: string): (seconds: number) => string {
  const minutes = new Intl.NumberFormat(language);
  const rest = new Intl.NumberFormat(language, { minimumIntegerDigits: 2, minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (seconds) => {
    const tenths = Math.floor(seconds * 10 + 1e-6);
    return `${minutes.format(Math.floor(tenths / 600))}:${rest.format((tenths % 600) / 10)}`;
  };
}
