// The number that rises while somebody moves a photo into place. It comes from
// the same outlines as the automatic search, but small and soft ones, so that
// it already says something while the photo is still far off.

import { agreement } from "./align";
import { type Field, fit, type Grey, outlines, shrink } from "./features";
import type { Place, Size } from "./geometry";

export type Meter = { size: Size; maps: Field[] };
const maps = [
  { side: 64, soft: 3 },
  { side: 96, soft: 2 },
  { side: 176, soft: 1.1 },
];

export const meter = (grey: Grey, size: Size = grey): Meter => ({
  size,
  maps: maps.map(({ side, soft }) => {
    const [width, height] = fit(grey.width, grey.height, side);
    return outlines(shrink(grey, width, height), { fine: 0.8, soft });
  }),
});

const measure = (first: Meter, second: Meter, place: Place): number[] => first.maps.map((map, index) => Math.max(0, agreement(map, first.size, second.maps[index], second.size, place)));

/** Measures a photo against its best placement: 100 is as good as it gets, 0 has nothing in common. */
export function gauge(first: Meter, second: Meter, best: Place): (place: Place) => number {
  const top = measure(first, second, best).map((value) => Math.max(0.05, value));
  return (place) => {
    const now = measure(first, second, place);
    return 100 * Math.min(1, now.reduce((sum, value, index) => sum + value / top[index], 0) / now.length);
  };
}
