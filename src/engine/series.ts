// Lines up a whole series. A photo that has too little in common with the first
// one (a building site in month 1 and month 12) is lined up with a neighbour that
// already lies in place.

import type { Match } from "./align";
import { after, type Place } from "./geometry";

export type Found = {
  id: string;
  place: Place;
  sure: boolean;
  /** How many times better this fits than any other position. */
  lead: number;
  /** The photo it was compared with, if that was not the first one. */
  via?: string;
};

export const leadOf = ({ agreement, rival }: Pick<Match, "agreement" | "rival">): number => Math.min(20, agreement / Math.max(0.03, rival));

export async function lineUp(ids: string[], align: (first: string, second: string) => Promise<Match>, report?: (found: Found, done: number) => void): Promise<Found[]> {
  const [first, ...others] = ids;
  const placed = new Map<string, Place>([[first, { x: 0, y: 0, scale: 1, angle: 0 }]]);
  const results = new Map<string, Found>();
  const note = (found: Found, done: number) => {
    results.set(found.id, found);
    if (found.sure) placed.set(found.id, found.place);
    report?.(found, done);
  };
  for (const [index, id] of others.entries()) {
    const match = await align(first, id);
    note({ id, place: match.place, sure: match.sure, lead: leadOf(match) }, (index + 1) / others.length);
  }
  // Every photo that found its place may help the next one, so go round until nothing changes.
  let helped = true;
  while (helped) {
    helped = false;
    for (const id of others) {
      if (placed.has(id)) continue;
      const at = ids.indexOf(id);
      const near = [...placed.keys()]
        .filter((other) => other !== first)
        .sort((a, b) => Math.abs(ids.indexOf(a) - at) - Math.abs(ids.indexOf(b) - at))
        .slice(0, 2);
      for (const other of near) {
        const match = await align(other, id);
        const under = placed.get(other);
        if (!match.sure || !under) continue;
        note({ id, place: after(under, match.place), sure: true, lead: leadOf(match), via: other }, 1);
        helped = true;
        break;
      }
    }
  }
  return others.flatMap((id) => results.get(id) ?? []);
}
