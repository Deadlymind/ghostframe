// Places that repeat themselves: tiles, bricks, a railing, a house front with equal
// windows. Laid one window too far, such a photo still fits almost everywhere. These
// are the photos where an alignment is wrong and sounds sure, so the tests ask for them.
//
// Like the sample scene, they are only numbers: a tone for every point. Points are
// measured from the middle of the first photo in parts of its diagonal, as in the app,
// so the camera is simply a placement.

import { diagonal, onto, type Place, type Size, still } from "../../src/engine/geometry";

/** A number from 0 to 1, always the same one for the same four numbers. */
function chance(a: number, b: number, c = 0, d = 0): number {
  let state = 2166136261;
  for (const part of [a, b, c, d]) {
    state = Math.imul(state ^ (part | 0), 16777619);
    state = Math.imul(state ^ (state >>> 13), 0x5bd1e995);
    state ^= state >>> 15;
  }
  return (state >>> 0) / 4294967296;
}
const mix = (from: number, to: number, part: number) => from + (to - from) * part;
const ease = (t: number) => t * t * (3 - 2 * t);
/** Soft blotches, 0 to 1. */
function blotch(seed: number, x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [ease(x - i), ease(y - j)];
  return mix(mix(chance(seed, i, j), chance(seed, i + 1, j), u), mix(chance(seed, i, j + 1), chance(seed, i + 1, j + 1), u), v);
}
const between = (value: number, from: number, to: number) => value > from && value < to;

/** The tone of a point, from 0 to 1. `place` is which wall it is. On another `day` it has other light, dirt and cars. */
type Scene = (x: number, y: number, place: number, day: number) => number;

const tiles: Scene = (x, y, place, day) => {
  const step = 0.031 * mix(0.85, 1.15, chance(place, 1));
  const [i, j] = [Math.floor(x / step), Math.floor(y / step)];
  const [u, v] = [x / step - i, y / step - j];
  let tone = between(u, 0.035, 0.965) && between(v, 0.035, 0.965) ? 0.76 + 0.05 * chance(place, 2, i, j) : 0.6;
  // A tap, a drain, a broken tile: all that tells one part of the wall from another.
  for (let mark = 0; mark < 3; mark += 1) if (Math.hypot(x - mix(-0.36, 0.36, chance(place, 3, mark)), y - mix(-0.22, 0.22, chance(place, 4, mark))) < 0.007 + 0.01 * chance(place, 5, mark)) tone = 0.45;
  return tone - 0.25 * Math.max(0, blotch(place * 100 + day, x * 6, y * 6) - 0.55);
};

const bricks: Scene = (x, y, place, day) => {
  const [across, down] = [0.048, 0.0177];
  const j = Math.floor(y / down);
  const left = x / across + (j % 2 ? 0.5 : 0);
  const i = Math.floor(left);
  const [u, v] = [left - i, y / down - j];
  const tone = between(u, 0.04, 0.96) && between(v, 0.1, 0.9) ? 0.36 + 0.16 * chance(place, 2, i, j) : 0.68;
  const ivy = day ? blotch(day * 7 + 1, x * 9 + blotch(day, 0, y * 14), y * 2) : 0;
  return ivy > 0.72 ? 0.3 + 0.15 * blotch(day, x * 150, y * 150) : tone - 0.2 * Math.max(0, blotch(place, x * 5, y * 5) - 0.6);
};

const railing: Scene = (x, y, place, day) => {
  const step = mix(0.027, 0.043, chance(place, 1));
  const post = x / step + chance(place, 2);
  if (between(y, -0.075, -0.06) || between(y, 0.19, 0.198)) return 0.2;
  if (y > -0.06 && post - Math.floor(post) < 0.22) return 0.2;
  // The sea is another one every day.
  if (y > -0.01) return 0.5 + 0.25 * blotch(place * 100 + day, x * 12, y * 90);
  return 0.78 + 0.12 * blotch(place * 100 + day + 50, x * 5, y * 9);
};

const front: Scene = (x, y, place, day) => {
  const [across, down] = [0.0925, 0.076];
  // The roof above, the street with its cars below.
  if (y < -0.225) return 0.8;
  if (y < -0.21) return 0.3;
  if (y > 0.17) {
    const car = Math.floor(x / 0.15);
    const parked = chance(place, day + 60, car) < 0.6 && between(x / 0.15 - car, 0.1, 0.85) && between(y, 0.2, 0.245);
    return parked ? mix(0.15, 0.85, chance(place, day + 70, car)) : y > 0.21 ? 0.42 : 0.5;
  }
  const [i, j] = [Math.floor(x / across), Math.floor((y + 0.21) / down)];
  const [u, v] = [x / across - i, (y + 0.21) / down - j];
  const [wide, high] = [mix(0.21, 0.28, chance(place, 1)), mix(0.27, 0.33, chance(place, 2))];
  const [a, b] = [Math.abs(u - 0.5) / wide, Math.abs(v - 0.5) / high];
  if (a > 1.12 || b > 1.12) return 0.62 + 0.08 * blotch(place, x * 25, y * 25);
  if (a > 1 || b > 1 || a < 0.05 || Math.abs(v - 0.42) < 0.02) return 0.9;
  // Some curtains belong to the house, others are drawn on one day only.
  const [own, today] = [chance(place, 3, i, j), chance(place, day + 4, i, j)];
  if (own < 0.22 && u < 0.4) return 0.78;
  if (own > 0.75 && v < mix(0.3, 0.7, chance(place, 5, i, j))) return 0.68;
  if (today < 0.15 && u > 0.6) return 0.82;
  if (today > 0.85) return 0.75;
  return 0.25;
};

export const places = { tiles, bricks, railing, front };

/** A photo of such a place, taken so that it has to be laid at `held` to fit the first one. As tones, the way the search sees it. */
export function wall(scene: Scene, { place = 1, day = 0, held = still, light = 1, ...size }: Size & { place?: number; day?: number; held?: Place; light?: number }) {
  const data = new Float32Array(size.width * size.height);
  const whole = diagonal(size);
  // Four looks at every pixel, or the joints would flicker.
  const looks = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  for (let row = 0, at = 0; row < size.height; row += 1) {
    for (let column = 0; column < size.width; column += 1, at += 1) {
      let sum = 0;
      for (const [right, below] of looks) {
        const { x, y } = onto(held, { x: (column + right - size.width / 2) / whole, y: (row + below - size.height / 2) / whole });
        sum += scene(x, y, place, day);
      }
      const grain = 0.03 * (chance(day + 90, column, row) - 0.5);
      data[at] = Math.max(0, Math.min(1, (sum / 4) ** light + grain));
    }
  }
  return { ...size, data };
}
