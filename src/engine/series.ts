// Lines up a whole series. A photo that has too little in common with the first
// one (a building site in month 1 and month 12) is lined up with a neighbour that
// already lies in place.

import type { Match } from "./align";
import { joined, type Place, still } from "./geometry";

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

export type Series = {
  /** All photos in their order. The first one stays where it is. */
  ids: string[];
  /** Places that are known already. These photos are not looked for, but they can help others. */
  known?: ReadonlyMap<string, Place>;
  align: (first: string, second: string) => Promise<Match>;
  /** Called with every result. A photo can get a better one later on. */
  report?: (found: Found) => void;
};

export async function lineUp({ ids, known = new Map(), align, report }: Series): Promise<Found[]> {
  const [first, ...others] = ids;
  if (first === undefined) return [];
  const wanted = others.filter((id) => !known.has(id));
  const placed = new Map<string, Place>([[first, still], ...known]);
  const results = new Map<string, Found>();
  const note = (found: Found) => {
    results.set(found.id, found);
    if (found.sure) placed.set(found.id, found.place);
    report?.(found);
  };
  for (const id of wanted) {
    const match = await align(first, id);
    note({ id, place: match.place, sure: match.sure, lead: leadOf(match) });
  }
  // Every photo that found its place may help the next one, so go round until nothing changes.
  const asked = new Set<string>();
  let helped = true;
  while (helped) {
    helped = false;
    for (const id of wanted) {
      if (placed.has(id)) continue;
      const at = ids.indexOf(id);
      const near = [...placed.keys()]
        .filter((other) => other !== first && ids.includes(other))
        .sort((a, b) => Math.abs(ids.indexOf(a) - at) - Math.abs(ids.indexOf(b) - at))
        .slice(0, 2);
      for (const other of near) {
        if (asked.has(`${other} ${id}`)) continue;
        asked.add(`${other} ${id}`);
        const match = await align(other, id);
        const under = placed.get(other);
        if (!match.sure || !under) continue;
        note({ id, place: joined(under, match.place), sure: true, lead: leadOf(match), via: other });
        helped = true;
        break;
      }
    }
  }
  return wanted.flatMap((id) => results.get(id) ?? []);
}
