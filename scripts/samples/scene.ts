// Draws the sample photographs: a small red house and an apple tree, on any day
// of the year, seen by a camera that somebody holds by hand.
//
// There is no canvas and no library here, only numbers. So the same scene can be
// rendered in Node for the pictures in public/samples and, much smaller, in the
// unit tests, where the alignment has to find out how the camera was held.
//
// The world is in metres: x to the right, y up, z away from the camera.
// Pictures are measured in picture heights, so a 3:2 photo runs from 0 to 1.5.

export type Hold = {
  /** Shift of the picture in parts of its height. */
  x?: number;
  y?: number;
  /** 1.1 is a step closer. */
  zoom?: number;
  /** Degrees, clockwise. */
  turn?: number;
};
export type Shot = {
  /** 0 is mid January, 6.5 is the end of July. */
  month: number;
  width: number;
  height: number;
  hold?: Hold;
  /** What the camera did with the light: stops, and warm (+) or cold (−) from −1 to 1. */
  stops?: number;
  warmth?: number;
  grain?: number;
  /** Pixels are averaged from this many squared. 1 is quick, 2 is clean. */
  detail?: number;
  /** Another place altogether, for tests that must not find a match. */
  place?: number;
};
type Colour = [number, number, number];
type Point = [number, number, number];

const focal = 1.35;
const eye = 1.6;
const horizon = 0.64;
const middle = 0.75;

// Colours are mixed as light, not as sRGB numbers.
const channel = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const ink = (hex: string): Colour => [1, 3, 5].map((at) => channel(Number.parseInt(hex.slice(at, at + 2), 16) / 255)) as Colour;
const mix = (a: Colour, b: Colour, t: number): Colour => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const times = (a: Colour, by: number): Colour => [a[0] * by, a[1] * by, a[2] * by];
const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export function dice(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Gradient noise, 0 to 1.
const order = new Uint8Array(512);
{
  const roll = dice(2024);
  const list = Array.from({ length: 256 }, (_, index) => index);
  for (let index = 255; index > 0; index -= 1) {
    const other = Math.floor(roll() * (index + 1));
    [list[index], list[other]] = [list[other], list[index]];
  }
  for (let index = 0; index < 512; index += 1) order[index] = list[index & 255];
}
const slopes = Array.from({ length: 16 }, (_, index) => [Math.cos((index * Math.PI) / 8), Math.sin((index * Math.PI) / 8)]);
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
function noise(x: number, y: number): number {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const u = x - left;
  const v = y - top;
  const a = left & 255;
  const b = top & 255;
  const corner = (i: number, j: number) => {
    const slope = slopes[order[order[(a + i) & 255] + ((b + j) & 255)] & 15];
    return slope[0] * (u - i) + slope[1] * (v - j);
  };
  const s = fade(u);
  const t = fade(v);
  const upper = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * s;
  const lower = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * s;
  return clamp(0.5 + (upper + (lower - upper) * t) * 0.72);
}
function cloudy(x: number, y: number, octaves: number): number {
  let sum = 0;
  let weight = 0;
  let amount = 1;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += noise(x + octave * 17.3, y - octave * 9.1) * amount;
    weight += amount;
    amount *= 0.5;
    x *= 2.03;
    y *= 2.03;
  }
  return sum / weight;
}

// The year, month by month. Values between two months are blended.
const year = {
  leaves: [0, 0, 0.02, 0.4, 0.86, 1, 1, 1, 0.96, 0.7, 0.14, 0],
  blossom: [0, 0, 0, 0.62, 0.3, 0, 0, 0, 0, 0, 0, 0],
  apples: [0, 0, 0, 0, 0, 0, 0.1, 0.6, 1, 0.45, 0.05, 0],
  snow: [1, 0.9, 0.2, 0, 0, 0, 0, 0, 0, 0, 0, 0.62],
  flowers: [0, 0, 0.05, 0.35, 1, 0.9, 0.6, 0.35, 0.12, 0, 0, 0],
  litter: [0, 0, 0, 0, 0, 0, 0, 0, 0.12, 1, 0.8, 0.2],
  height: [0.35, 0.3, 0.35, 0.5, 0.8, 1, 1.05, 0.95, 0.8, 0.65, 0.5, 0.4],
  sun: [15, 22, 32, 43, 52, 57, 55, 48, 38, 27, 18, 13],
  shine: [1.55, 1.3, 1.05, 1, 1.05, 1.08, 1.1, 1.08, 1.05, 1.1, 0.72, 0.62],
  cloud: [0.3, 0.24, 0.45, 0.4, 0.3, 0.22, 0.26, 0.2, 0.32, 0.3, 0.72, 0.8],
  lamp: [0.9, 0.6, 0.15, 0, 0, 0, 0, 0, 0, 0.15, 0.75, 1],
  smoke: [1, 0.9, 0.5, 0.1, 0, 0, 0, 0, 0, 0.3, 0.8, 1],
  haze: [0.55, 0.42, 0.4, 0.34, 0.3, 0.28, 0.32, 0.36, 0.42, 0.5, 0.66, 0.62],
  grass: ["#8d8361", "#8f8559", "#87864f", "#6f8a42", "#5f853a", "#5f8139", "#6b8040", "#8b8648", "#7d8246", "#777843", "#746c47", "#7f7550"],
  dry: ["#a5986f", "#a5966a", "#a09a64", "#8d9c58", "#7f9b50", "#879a54", "#9c9c5c", "#b5a768", "#a29d5f", "#988c56", "#918459", "#998b63"],
  leaf: ["#6f7a3a", "#6f7a3a", "#8c9c4a", "#93ab50", "#769646", "#587b3a", "#4b6c36", "#506b36", "#747c36", "#c98a2e", "#a0622e", "#8a5a30"],
  other: ["#6f7a3a", "#6f7a3a", "#a5b45c", "#b4c46c", "#92ac58", "#728f4a", "#638344", "#6d8446", "#a3943a", "#bd512b", "#8a4a28", "#7a4c2a"],
  far: ["#5d6466", "#5f675f", "#66704f", "#62794a", "#56763f", "#4d6f3b", "#4c6c3a", "#56703c", "#6d7440", "#93733a", "#6e6248", "#5d6060"],
  top: ["#bfcddc", "#a9c5e2", "#b2c8de", "#a3c4e6", "#9cc0e8", "#98bee9", "#9dc1e9", "#a2c3e6", "#abc6e0", "#b5c8d8", "#c2c9cf", "#bfc8d2"],
  low: ["#eeedee", "#ebf0f3", "#ecf1f1", "#e8f2f8", "#e6f3fa", "#e6f3fa", "#ebf4f6", "#f3f2e6", "#f4f0e1", "#f6ebd5", "#e8e6e2", "#e9e8e9"],
  ray: ["#ffe2c4", "#ffe6cc", "#ffecd6", "#fff1df", "#fff4e4", "#fff5e6", "#fff2df", "#ffebcf", "#ffe3bf", "#ffd5a4", "#ffdcba", "#ffdcc0"],
} as const;
type Year = typeof year;
type Season = { [Key in keyof Year]: Year[Key] extends readonly string[] ? Colour : number };

function season(month: number): Season {
  const turn = ((month % 12) + 12) % 12;
  const from = Math.floor(turn);
  const to = (from + 1) % 12;
  const part = turn - from;
  const entries = Object.entries(year).map(([key, list]) => {
    const a = list[from];
    const b = list[to];
    return [key, typeof a === "string" ? mix(ink(a), ink(b as string), part) : (a as number) + ((b as number) - (a as number)) * part];
  });
  return Object.fromEntries(entries) as Season;
}

// ---------------------------------------------------------------- the tree

type Branch = { from: Point; to: Point; thick: number; thin: number };
type Leaf = { at: Point; size: number; angle: number; luck: number; tone: number };
type Tree = { branches: Branch[]; leaves: Leaf[]; centre: Point; reach: Point };

/**
 * Grows a tree the way real ones fill their crown: points of light are scattered
 * inside a round shape, and every twig reaches for the ones closest to it until
 * none are left. (Known as space colonisation; Runions, Lane and Prusinkiewicz, 2007.)
 */
function grow(foot: Point, tall: number, seed: number): Tree {
  const roll = dice(seed);
  const heart: Point = [foot[0] + tall * 0.03, tall * 0.62, foot[2]];
  const lights: Point[] = [];
  while (lights.length < 2500) {
    const p: Point = [(roll() * 2 - 1) * 0.42 * tall, (roll() * 2 - 1) * 0.38 * tall, (roll() * 2 - 1) * 0.42 * tall];
    const way = Math.atan2(p[1], p[0]);
    const bump = 0.86 + 0.3 * noise(way * 1.5 + 7, seed * 0.37 + p[2] * 0.35);
    // Flat below, round above.
    const low = p[1] < 0 ? 1.28 : 1;
    if (Math.hypot(p[0] / (0.4 * tall), (p[1] * low) / (0.37 * tall), p[2] / (0.4 * tall)) < bump) lights.push([heart[0] + p[0], heart[1] + p[1], heart[2] + p[2]]);
  }

  type Knot = { at: Point; parent: number; radius: number };
  const knots: Knot[] = [{ at: foot, parent: -1, radius: 0 }];
  const step = 0.115;
  while (knots[knots.length - 1].at[1] < tall * 0.235) {
    const last = knots[knots.length - 1].at;
    knots.push({ at: [last[0] + step * (0.1 + 0.1 * Math.sin(last[1] * 3)), last[1] + step, last[2] + step * 0.05 * Math.cos(last[1] * 4)], parent: knots.length - 1, radius: 0 });
  }
  const nearest = lights.map(() => ({ knot: -1, away: Infinity }));
  const meetKnots = (first: number) => {
    lights.forEach((light, index) => {
      const mine = nearest[index];
      if (mine.away < 0) return;
      for (let knot = first; knot < knots.length; knot += 1) {
        const { at } = knots[knot];
        const away = Math.hypot(light[0] - at[0], light[1] - at[1], light[2] - at[2]);
        if (away < mine.away) nearest[index] = Object.assign(mine, { knot, away });
      }
      if (mine.away < 0.21) mine.away = -1;
    });
  };
  meetKnots(0);
  for (let round = 0; round < 90; round += 1) {
    const pull = new Map<number, Point>();
    lights.forEach((light, index) => {
      const { knot, away } = nearest[index];
      if (away < 0 || knot < 0) return;
      const { at } = knots[knot];
      const sum = pull.get(knot) ?? [0, 0, 0];
      for (let axis = 0; axis < 3; axis += 1) sum[axis] += (light[axis] - at[axis]) / away;
      pull.set(knot, sum);
    });
    if (!pull.size) break;
    const first = knots.length;
    for (const [knot, sum] of pull) {
      const way: Point = [sum[0] + (roll() - 0.5) * 0.7, sum[1] + (roll() - 0.5) * 0.7 + 0.12, sum[2] + (roll() - 0.5) * 0.7];
      const size = Math.hypot(...way) || 1;
      const { at } = knots[knot];
      knots.push({ at: [at[0] + (way[0] / size) * step, at[1] + (way[1] / size) * step, at[2] + (way[2] / size) * step], parent: knot, radius: 0 });
    }
    meetKnots(first);
  }

  // Every branch is as thick as the twigs it carries.
  const power = 2.08;
  const carried = new Float64Array(knots.length);
  for (let knot = knots.length - 1; knot > 0; knot -= 1) {
    if (!carried[knot]) carried[knot] = 0.0044 ** power;
    knots[knot].radius = carried[knot] ** (1 / power);
    carried[knots[knot].parent] += carried[knot];
  }
  knots[0].radius = carried[0] ** (1 / power) * 1.3;

  const branches: Branch[] = [];
  const leaves: Leaf[] = [];
  const spread = (amount: number) => (roll() + roll() - 1) * amount;
  knots.forEach(({ at, parent, radius }, knot) => {
    if (!knot) return;
    branches.push({ from: knots[parent].at, to: at, thick: Math.min(knots[parent].radius, radius * 1.25), thin: radius });
    if (radius > 0.021) return;
    // Short twigs, only seen when the leaves are gone.
    if (radius < 0.012) branches.push({ from: at, to: [at[0] + spread(0.24), at[1] + spread(0.2) + 0.05, at[2] + spread(0.24)], thick: 0.0036, thin: 0.0018 });
    for (let index = 0; index < 11; index += 1) {
      leaves.push({ at: [at[0] + spread(0.25), at[1] + spread(0.22) - 0.02, at[2] + spread(0.25)], size: 0.026 + roll() * 0.018, angle: roll() * Math.PI, luck: roll(), tone: roll() });
    }
  });
  const box = [0, 1, 2].map((axis) => {
    const list = leaves.map((leaf) => leaf.at[axis]).sort((a, b) => a - b);
    return [list[Math.floor(list.length * 0.02)], list[Math.floor(list.length * 0.98)]];
  });
  return {
    branches,
    leaves,
    centre: box.map(([low, high]) => (low + high) / 2) as Point,
    reach: box.map(([low, high]) => (high - low) / 2 + 0.15) as Point,
  };
}

let apple: Tree | undefined;
const appleTree = (): Tree => {
  apple ??= grow([2.42, 0, 16], 6.6, 41);
  return apple;
};

// ---------------------------------------------------------------- the house

const house = { at: [-2.75, 0, 35] as Point, yaw: 0.47, wide: 6.6, deep: 4.7, wall: 2.55, ridge: 4.75, eaves: 0.42 };
const yawCos = Math.cos(house.yaw);
const yawSin = Math.sin(house.yaw);
const inward = (p: Point, move: boolean): Point => {
  const x = p[0] - (move ? house.at[0] : 0);
  const z = p[2] - (move ? house.at[2] : 0);
  return [x * yawCos - z * yawSin, p[1], x * yawSin + z * yawCos];
};
const outward = (p: Point): Point => [p[0] * yawCos + p[2] * yawSin, p[1], -p[0] * yawSin + p[2] * yawCos];
type Hit = { far: number; part: "front" | "gable" | "roof" | "chimney"; u: number; v: number; normal: Point };

/** Where a ray meets the house. `from` and `way` are in the house's own directions. */
function meet(from: Point, way: Point): Hit | undefined {
  let best: Hit | undefined;
  const offer = (far: number, part: Hit["part"], u: number, v: number, normal: Point) => {
    if (far > 1e-3 && (!best || far < best.far)) best = { far, part, u, v, normal };
  };
  const x = house.wide / 2;
  const z = house.deep / 2;
  const slope = (house.ridge - house.wall) / z;
  for (const side of [-1, 1]) {
    if (way[2]) {
      const far = (side * z - from[2]) / way[2];
      const u = from[0] + far * way[0];
      const v = from[1] + far * way[1];
      if (Math.abs(u) <= x && v >= -0.3 && v <= house.wall) offer(far, "front", u * -side, v, [0, 0, side]);
    }
    if (way[0]) {
      const far = (side * x - from[0]) / way[0];
      const u = from[2] + far * way[2];
      const v = from[1] + far * way[1];
      if (Math.abs(u) <= z && v >= -0.3 && v <= house.ridge - Math.abs(u) * slope) offer(far, "gable", u * side, v, [side, 0, 0]);
    }
    const steep = way[1] + slope * side * way[2];
    if (steep) {
      const top = house.ridge + 0.14;
      const far = (top - from[1] - slope * side * from[2]) / steep;
      const u = from[0] + far * way[0];
      const across = (from[2] + far * way[2]) * side;
      const size = Math.hypot(1, slope);
      if (Math.abs(u) <= x + house.eaves && across >= 0 && across <= z + house.eaves) offer(far, "roof", u, across * size, [0, 1 / size, (slope * side) / size]);
    }
  }
  // The chimney is a plain box.
  const low: Point = [1.1, 3.4, 0.1];
  const high: Point = [1.72, 5.65, 0.72];
  let near = -Infinity;
  let away = Infinity;
  let axis = 0;
  for (let one = 0; one < 3; one += 1) {
    const a = (low[one] - from[one]) / way[one];
    const b = (high[one] - from[one]) / way[one];
    if (Math.min(a, b) > near) {
      near = Math.min(a, b);
      axis = one;
    }
    away = Math.min(away, Math.max(a, b));
  }
  if (near < away && near > 1e-3) {
    const normal: Point = [0, 0, 0];
    normal[axis] = way[axis] > 0 ? -1 : 1;
    const p = [0, 1, 2].map((one) => from[one] + near * way[one]);
    offer(near, "chimney", axis === 0 ? p[2] : p[0], p[1], normal);
  }
  return best;
}

// ---------------------------------------------------------------- the picture

export function photograph(shot: Shot): Uint8ClampedArray<ArrayBuffer> {
  const { month, hold = {}, stops = 0, warmth = 0, grain = 0.5, detail = 1, place = 0 } = shot;
  const width = Math.round(shot.width * detail);
  const height = Math.round(shot.height * detail);
  const now = season(month);
  const light = new Float32Array(width * height * 3);

  // How the camera is held: picture coordinates to pixels and back.
  const zoom = hold.zoom ?? 1;
  const turn = ((hold.turn ?? 0) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const centre = [width / height / 2 + (hold.x ?? 0), 0.5 + (hold.y ?? 0)];
  const scale = zoom * height;
  const toPixel = (sx: number, sy: number): [number, number] => {
    const x = (sx - middle) * zoom;
    const y = (sy - 0.5) * zoom;
    return [(centre[0] + x * cos - y * sin) * height, (centre[1] + x * sin + y * cos) * height];
  };
  const toPicture = (px: number, py: number): [number, number] => {
    const x = px / height - centre[0];
    const y = py / height - centre[1];
    return [middle + (x * cos + y * sin) / zoom, 0.5 + (y * cos - x * sin) / zoom];
  };
  const seen = (p: Point): [number, number, number] => {
    const far = Math.max(0.5, p[2]);
    const [px, py] = toPixel(middle + (focal * p[0]) / far, horizon - (focal * (p[1] - eye)) / far);
    return [px, py, (focal * scale) / far];
  };

  const put = (x: number, y: number, colour: Colour, cover: number) => {
    const at = (y * width + x) * 3;
    light[at] += (colour[0] - light[at]) * cover;
    light[at + 1] += (colour[1] - light[at + 1]) * cover;
    light[at + 2] += (colour[2] - light[at + 2]) * cover;
  };
  /** A soft-edged ellipse. */
  const dab = (px: number, py: number, rx: number, ry: number, angle: number, colour: Colour, cover: number, edge = 1) => {
    // What is smaller than a pixel gets fainter instead.
    const small = Math.min(1, rx / 0.6) * Math.min(1, ry / 0.6);
    const a = Math.max(0.6, rx);
    const b = Math.max(0.6, ry);
    const wide = Math.max(a, b) + edge;
    if (px + wide < 0 || py + wide < 0 || px - wide >= width || py - wide >= height) return;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const soft = Math.min(a, b) / edge;
    for (let y = Math.max(0, Math.floor(py - wide)); y <= Math.min(height - 1, Math.ceil(py + wide)); y += 1) {
      for (let x = Math.max(0, Math.floor(px - wide)); x <= Math.min(width - 1, Math.ceil(px + wide)); x += 1) {
        const dx = x + 0.5 - px;
        const dy = y + 0.5 - py;
        const away = Math.hypot((dx * c + dy * s) / a, (dy * c - dx * s) / b);
        const part = clamp((1 - away) * soft + 0.5);
        if (part) put(x, y, colour, part * cover * small);
      }
    }
  };
  /** A line that gets thinner on its way. */
  const stroke = (ax: number, ay: number, ar: number, bx: number, by: number, br: number, colour: Colour, cover = 1, other?: Colour) => {
    const wide = Math.max(ar, br, 0.5) + 1;
    const left = Math.max(0, Math.floor(Math.min(ax, bx) - wide));
    const right = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + wide));
    const top = Math.max(0, Math.floor(Math.min(ay, by) - wide));
    const bottom = Math.min(height - 1, Math.ceil(Math.max(ay, by) + wide));
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy || 1;
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right; x += 1) {
        const t = clamp(((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / length);
        const ox = x + 0.5 - ax - dx * t;
        const oy = y + 0.5 - ay - dy * t;
        const radius = ar + (br - ar) * t;
        const real = Math.max(0.5, radius);
        const part = clamp(real - Math.hypot(ox, oy) + 0.5) * Math.min(1, radius / 0.5);
        if (part <= 0) continue;
        // Round things are lit from one side.
        const side = other ? clamp(0.5 + (0.5 * (dx * oy - dy * ox)) / (Math.sqrt(length) * real)) : 0;
        put(x, y, other ? mix(colour, other, side) : colour, part * cover);
      }
    }
  };

  // ---- light
  const high = (now.sun * Math.PI) / 180;
  const sun: Point = [-0.82 * Math.cos(high), Math.sin(high), -0.57 * Math.cos(high)];
  const direct = times(now.ray, 2.5 * now.shine * (1 - now.cloud * 0.5));
  const ambient = times(mix(now.top, now.low, 0.55), 0.62 + now.snow * 0.24);
  const tree = appleTree();
  const shaded = place === 0;
  const sunHouse = inward(sun, false);
  const crownLeaves = now.leaves * (1 - now.blossom * 0.4);

  /** How much sun reaches a point on the ground, 0 to 1. */
  const sunlight = (p: Point): number => {
    if (!shaded) return 1;
    let open = 1;
    if (Math.hypot(p[0] - house.at[0], p[2] - house.at[2]) < 24 && meet(inward(p, true), sunHouse)) open = 0.04;
    // The crown is an ellipsoid with holes in it.
    const { centre: c, reach: r } = tree;
    const o = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]];
    const d = [sun[0] / r[0], sun[1] / r[1], sun[2] / r[2]];
    const along = -(o[0] * d[0] + o[1] * d[1] + o[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
    if (along > 0) {
      const miss = Math.hypot(o[0] + d[0] * along, o[1] + d[1] * along, o[2] + d[2] * along);
      if (miss < 1.15) {
        const holes = cloudy(p[0] * 1.9, p[2] * 1.3, 3);
        const thick = smooth(1.12, 0.55, miss) * (0.24 + 0.76 * crownLeaves);
        open *= 1 - thick * smooth(0.28, 0.5, holes + thick * 0.16) * 0.88;
      }
    }
    return open;
  };

  // ---- sky, hills and meadow, pixel by pixel
  const cloudColour = mix(ink("#ffffff"), now.low, 0.25);
  const hills = [
    { rise: 0.15, wide: 1.35, seed: 3 + place * 50, veil: 0.72, rough: 0.0006 },
    { rise: 0.105, wide: 2.1, seed: 11 + place * 50, veil: 0.5, rough: 0.0018 },
    { rise: 0.066, wide: 3.1, seed: 23 + place * 50, veil: 0.3, rough: 0.0036 },
  ];
  const veil = times(mix(now.low, now.top, 0.45), 0.94);
  const sky = (sx: number, sy: number): Colour => {
    const t = clamp(sy / horizon);
    const colour = mix(now.top, now.low, t ** 1.5);
    const far = 1 / (0.74 - Math.min(sy, horizon));
    const field = cloudy((sx - middle) * far * 0.62 + 7.7 + month * 3.1, far * 1.15 + month * 1.7, 5);
    const cover = smooth(0.62 - now.cloud * 0.3, 0.82 - now.cloud * 0.2, field);
    return times(mix(colour, cloudColour, cover * (0.42 + 0.4 * now.cloud)), 1.55);
  };
  const grassLight = now.grass;
  const pathColour = ink("#b7a283");
  const white: Colour = [0.86, 0.89, 0.95];
  const slot = 1 / (scale * 2);
  /** Where the middle of the footpath is at this distance. */
  const trail = (far: number): number => {
    const way = clamp((far - 5) / 27);
    return 1.75 - 4.6 * way + 1.15 * Math.sin(way * Math.PI) + 0.2 * Math.sin(far * 0.7);
  };
  const ridge = (hill: (typeof hills)[number], sx: number) =>
    horizon + 0.004 - hill.rise * (0.18 + 0.95 * cloudy(sx * hill.wide + hill.seed, hill.seed * 1.7, 3)) - hill.rough * noise(sx * 210 + hill.seed, 5.5) - hill.rough * 0.7 * noise(sx * 520, hill.seed);

  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const [sx, sy] = toPicture(px + 0.5, py + 0.5);
      const at = (py * width + px) * 3;
      let colour: Colour;
      if (sy < horizon + 0.004) {
        colour = sky(sx, sy);
        for (const hill of hills) {
          const line = ridge(hill, sx);
          const cover = smooth(line - slot, line + slot, sy);
          if (!cover) continue;
          const wood = cloudy(sx * 74 + hill.seed, sy * 210, 3);
          const slope = cloudy(sx * 9 + hill.seed * 2, sy * 24, 3);
          const lit = 0.62 + 0.5 * smooth(0.3, 0.7, wood) + 0.35 * smooth(0.35, 0.65, slope);
          const base = mix(mix(now.far, now.leaf, 0.25 * now.leaves), white, now.snow * (0.3 + 0.16 * smooth(0.4, 0.62, wood) + 0.2 * smooth(0.45, 0.6, slope)));
          colour = mix(colour, mix(times(base, lit), veil, clamp(hill.veil * (0.62 + now.haze * 0.7), 0, 0.93)), cover);
        }
      } else {
        const far = Math.min(170, (focal * eye) / (sy - horizon));
        const x = ((sx - middle) * far) / focal;
        const point: Point = [x, 0, far];
        // One pixel covers more ground far away: fine texture fades out there.
        const step = (far * far) / (focal * eye * scale);
        const fine = clamp(0.35 / (0.35 + step));
        const patch = cloudy(x * 0.11 + 40 + place * 9, far * 0.075, 3);
        const tuft = noise(x * 1.5, far * 0.62);
        const blade = noise(x * 9 + tuft, far * 3.4);
        let ground = mix(grassLight, now.dry, clamp(smooth(0.3, 0.72, patch) * 0.75 + (tuft - 0.5) * 0.5 * fine + (blade - 0.5) * 0.7 * fine));
        ground = times(ground, 0.84 + 0.3 * (tuft - 0.5) * fine + 0.3 * blade * fine);
        // A footpath from the camera to the door.
        const off = Math.abs(x - trail(far)) / 0.52 + (noise(x * 3.2, far * 1.5) - 0.5) * 0.55;
        const trodden = place === 0 && far < 33 ? 1 - smooth(0.72, 1.12, off) : 0;
        ground = mix(ground, times(pathColour, 0.72 + 0.5 * noise(x * 8, far * 3.4) * fine), trodden * 0.86);
        // Snow lies in the hollows first.
        if (now.snow) {
          const lies = cloudy(x * 0.42 + 9, far * 0.3 + 3, 4);
          const cover = smooth(1.02 - now.snow, 1.2 - now.snow, lies * 0.62 + 0.19);
          const wave = 0.9 + 0.2 * (cloudy(x * 0.5, far * 0.42, 3) - 0.5);
          ground = mix(ground, times(white, wave * (1 - trodden * (0.1 + 0.16 * noise(x * 7, far * 4)))), cover * (1 - trodden * 0.1));
        }
        const open = sunlight(point);
        const day = sun[1] * open;
        colour = [ground[0] * (direct[0] * day + ambient[0]), ground[1] * (direct[1] * day + ambient[1]), ground[2] * (direct[2] * day + ambient[2])];
        colour = mix(colour, veil, clamp((1 - Math.exp(-far / (260 - now.haze * 190))) * 0.94));
      }
      light[at] = colour[0];
      light[at + 1] = colour[1];
      light[at + 2] = colour[2];
    }
  }

  // ---- trees and bushes made of dabs
  const roll = dice(77 + place * 1000);

  const lit = (albedo: Colour, amount: number, open: number): Colour => [
    albedo[0] * (direct[0] * amount + ambient[0] * open),
    albedo[1] * (direct[1] * amount + ambient[1] * open),
    albedo[2] * (direct[2] * amount + ambient[2] * open),
  ];
  const clump = (at: Point, reach: Point, count: number, size: number, tint: number, evergreen = false) => {
    const [cx, cy, unit] = seen([at[0], at[1] + reach[1], at[2]]);
    const leafy = evergreen ? 1 : Math.max(0.16, now.leaves);
    const fog = clamp((1 - Math.exp(-at[2] / (260 - now.haze * 190))) * 0.94);
    const bare = evergreen ? 0 : smooth(0.35, 0.1, now.leaves);
    const total = Math.round(count * (leafy + bare * 1.1));
    const body = evergreen ? ink("#3a5236") : now.leaves > 0.1 ? mix(now.leaf, now.other, tint) : ink("#5c5046");
    for (let index = 0; index < total; index += 1) {
      const angle = roll() * Math.PI * 2;
      const away = Math.sqrt(roll());
      const u = Math.cos(angle) * away;
      const v = Math.sin(angle) * away;
      const bump = Math.sqrt(Math.max(0, 1 - away * away));
      const facing = clamp(-u * 0.62 + -v * 0.55 + bump * 0.35 + (roll() - 0.5) * 0.7);
      const snowy = now.snow * smooth(0.1, -0.7, v + (roll() - 0.5) * 0.7);
      const colour = mix(times(body, 0.7 + roll() * 0.6), white, snowy * 0.85);
      const long = size * unit * (0.6 + roll() * 0.8);
      const slim = size * unit * (0.4 + roll() * 0.5) * (1 - bare * 0.72);
      const way = bare ? Math.atan2(v - 1.2, u) + (roll() - 0.5) * 0.9 : roll() * 3.2;
      dab(cx + u * reach[0] * unit * cos - v * reach[1] * unit * sin, cy + v * reach[1] * unit * cos + u * reach[0] * unit * sin, long * (1 + bare * 0.5), slim, way, mix(lit(colour, facing * 0.72, 0.42 + 0.5 * facing), veil, fog), 0.94 - bare * 0.3);
    }
  };
  const grove = Array.from({ length: 74 }, (_, index) => {
    const far = 74 + roll() * 70;
    const across = (index / 73 - 0.5) * 2.5 + (roll() - 0.5) * 0.05;
    const tall = 2.4 + roll() * 2.7;
    return { at: [(across * far) / focal, -0.2, far] as Point, reach: [tall * (0.5 + roll() * 0.5), tall * 0.56, 1] as Point, tint: roll(), dark: roll() < 0.3 };
  }).sort((a, b) => b.at[2] - a.at[2]);
  for (const one of grove) {
    // A gap in the row behind the house lets it stand out.
    if (place === 0 && Math.abs(one.at[0] / one.at[2] + 0.07) < 0.052) continue;
    clump(one.at, one.dark ? [one.reach[0] * 0.45, one.reach[1] * 1.25, 1] : one.reach, one.dark ? 420 : 640, 0.17, one.tint, one.dark);
  }

  // ---- the house
  if (place === 0) {
    const inkWall = ink("#a03426");
    const inkTrim = ink("#f1ebe0");
    const inkRoof = ink("#55474a");
    const inkStone = ink("#8f8982");
    const inkBrick = ink("#8c5644");
    const inkDoor = ink("#2f5148");
    const glow = ink("#ffb452");
    const from = inward([0, eye, 0], true);
    const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [0, 5.9].map((y) => outward([x * (house.wide / 2 + 0.6), y, z * (house.deep / 2 + 0.6)]))));
    const spots = corners.map((p) => seen([p[0] + house.at[0], p[1], p[2] + house.at[2]]));
    const left = Math.max(0, Math.floor(Math.min(...spots.map(([x]) => x))));
    const right = Math.min(width - 1, Math.ceil(Math.max(...spots.map(([x]) => x))));
    const top = Math.max(0, Math.floor(Math.min(...spots.map(([, y]) => y))));
    const bottom = Math.min(height - 1, Math.ceil(Math.max(...spots.map(([, y]) => y))));
    const window = (u: number, v: number, mu: number, mv: number, w: number, h: number): Colour | undefined => {
      const du = Math.abs(u - mu);
      const dv = Math.abs(v - mv);
      if (du > w / 2 + 0.1 || dv > h / 2 + 0.1) return undefined;
      if (du > w / 2 || dv > h / 2 || du < 0.03 || Math.abs(v - mv - h * 0.12) < 0.025) return inkTrim;
      const shine = 0.1 + 0.22 * smooth(0, 1, (v - mv) / h + 0.5);
      return mix(mix([0.012, 0.014, 0.018], now.low, shine), times(glow, 1.5), now.lamp * 0.92);
    };
    const paint = (hit: Hit, p: Point): Colour => {
      const outside = outward(hit.normal);
      const facing = Math.max(0, outside[0] * sun[0] + outside[1] * sun[1] + outside[2] * sun[2]);
      const start: Point = [p[0] + hit.normal[0] * 0.02, p[1] + hit.normal[1] * 0.02, p[2] + hit.normal[2] * 0.02];
      const open = facing > 0 && !meet(start, sunHouse) ? 1 : 0;
      const shade = (albedo: Colour, sheltered = 1) => lit(albedo, facing * open, sheltered * (0.62 + 0.38 * Math.max(0, hit.normal[1]) + (now.snow ? 0.16 : 0.05)));
      const { u, v } = hit;
      if (hit.part === "chimney") return shade(v > 5.56 && now.snow > 0.3 ? white : times(inkBrick, 0.8 + 0.3 * noise(u * 9, v * 14)));
      if (hit.part === "roof") {
        const row = (v / 0.31) % 1;
        const tile = (((u / 0.24) % 1) + 1) % 1;
        const slate = times(inkRoof, 0.72 + 0.34 * row + 0.16 * Math.sin(tile * Math.PI) + 0.4 * (noise(u * 1.3, v * 1.9) - 0.5));
        const lies = smooth(1.05 - now.snow, 1.22 - now.snow, cloudy(u * 0.55 + 3, v * 0.7, 3) * 0.7 + 0.16);
        return shade(mix(slate, white, lies));
      }
      const across = hit.part === "front" ? house.wide / 2 : house.deep / 2;
      const under = hit.part === "front" ? house.wall : house.ridge - Math.abs(u) * ((house.ridge - house.wall) / (house.deep / 2));
      const sheltered = 1 - 0.42 * smooth(0.55, 0, under - v);
      if (v < 0.28) return shade(times(inkStone, 0.75 + 0.4 * noise(u * 5, v * 7)), sheltered);
      const pane = hit.part === "front" ? (window(u, v, -1.95, 1.52, 1.12, 1.12) ?? window(u, v, 1.98, 1.52, 1.12, 1.12)) : (window(u, v, 0, 1.52, 1.12, 1.12) ?? window(u, v, 0, 3.35, 0.62, 0.72));
      if (pane) return pane === inkTrim ? shade(inkTrim, sheltered) : mix(pane, shade(pane, sheltered), 0.25);
      if (hit.part === "front" && Math.abs(u - 0.02) < 0.58 && v < 2.28) {
        if (Math.abs(u - 0.02) > 0.47 || v > 2.17) return shade(inkTrim, sheltered);
        if (v > 1.5 && Math.abs(u - 0.02) < 0.3 && v < 2) return mix([0.02, 0.02, 0.025], times(glow, 1.4), now.lamp * 0.9);
        return shade(times(inkDoor, Math.abs(((u * 4.4) % 1) - 0.5) < 0.06 ? 0.7 : 1), sheltered);
      }
      if (across - Math.abs(u) < 0.15 || under - v < 0.09) return shade(inkTrim, sheltered);
      const board = Math.floor(u / 0.17);
      const gap = Math.abs(u / 0.17 - board - 0.5) > 0.42 ? 0.62 : 1;
      return shade(times(inkWall, gap * (0.84 + 0.3 * noise(board * 7.7, 1.5)) * (0.9 + 0.2 * noise(u * 6, v * 1.6))), sheltered);
    };
    const parts = 3;
    for (let py = top; py <= bottom; py += 1) {
      for (let px = left; px <= right; px += 1) {
        const sum: Colour = [0, 0, 0];
        let count = 0;
        for (let part = 0; part < parts * parts; part += 1) {
          const [sx, sy] = toPicture(px + ((part % parts) + 0.5) / parts, py + (Math.floor(part / parts) + 0.5) / parts);
          const way = inward([(sx - middle) / focal, (horizon - sy) / focal, 1], false);
          const hit = meet(from, way);
          if (!hit) continue;
          const p: Point = [from[0] + way[0] * hit.far, from[1] + way[1] * hit.far, from[2] + way[2] * hit.far];
          if (p[1] < 0) continue;
          const colour = paint(hit, p);
          sum[0] += colour[0];
          sum[1] += colour[1];
          sum[2] += colour[2];
          count += 1;
        }
        if (count) put(px, py, mix(times(sum, 1 / count), veil, 0.06 + now.haze * 0.08), count / (parts * parts));
      }
    }
    // Smoke drifts off to the right.
    if (now.smoke > 0.05) {
      const mouth = outward([1.4, 5.7, 0.4]);
      for (let index = 0; index < 60; index += 1) {
        const t = index / 60;
        const p: Point = [mouth[0] + house.at[0] + t * 5.2 + Math.sin(t * 9) * 0.25 * t, mouth[1] + t ** 0.7 * 3.1, mouth[2] + house.at[2]];
        const [x, y, unit] = seen(p);
        const wide = (0.2 + t * 1.15) * unit;
        dab(x, y, wide, wide * 0.8, 0, times(ink("#f0eeee"), 0.86), 0.085 * now.smoke * (1 - t) ** 0.8, wide);
      }
    }
    for (const [x, z, w, tint] of [[-7.1, 33.4, 1.1, 0.7], [-5.9, 32.6, 0.8, 0.2], [1.6, 34.4, 1.2, 0.9], [2.9, 35.2, 1, 0.4]]) clump([x, 0, z], [w, w * 0.62, 1], 1500, 0.045, tint);
  }

  // ---- the fence
  if (place === 0) {
    const wood = ink("#8b8178");
    const posts = Array.from({ length: 17 }, (_, index) => [-13.5 + index * 1.62, 25.4 - Math.sin(index * 0.42) * 0.7 - index * 0.14] as const);
    posts.forEach(([x, z], index) => {
      const next = posts[index + 1];
      const day = 0.42 * sunlight([x, 0.6, z]);
      const tone = lit(wood, day, 0.8);
      const lean = Math.sin(index * 5.1) * 0.05;
      // The path goes through a gap.
      const gate = Math.abs(x + 0.9) < 1.3;
      if (next && !gate && Math.abs(next[0] + 0.9) >= 1.3) {
        for (const tall of [0.48, 0.86]) {
          const [ax, ay, unit] = seen([x, tall + Math.sin(index * 3.3) * 0.03, z]);
          const [bx, by] = seen([next[0], tall + Math.sin(index * 3.3 + 3.3) * 0.03, next[1]]);
          stroke(ax, ay, 0.042 * unit, bx, by, 0.042 * unit, times(tone, 0.92));
          if (now.snow > 0.35) stroke(ax, ay - 0.05 * unit, 0.026 * unit, bx, by - 0.05 * unit, 0.026 * unit, lit(white, 0.7 * day, 0.95), now.snow);
        }
      }
      if (gate) return;
      const [ax, ay, unit] = seen([x, -0.05, z]);
      const [bx, by] = seen([x + lean, 1.12, z]);
      stroke(ax, ay, 0.062 * unit, bx, by, 0.055 * unit, tone, 1, times(tone, 0.55));
      if (now.snow > 0.35) dab(bx, by - 0.03 * unit, 0.09 * unit, 0.055 * unit, 0, lit(white, 0.8, 1), now.snow);
    });
  }

  // ---- the shadow of the bare branches
  if (place === 0 && now.leaves < 0.6 && now.blossom < 0.2) {
    const fall = (p: Point): Point => [p[0] - (sun[0] * p[1]) / sun[1], 0, p[2] - (sun[2] * p[1]) / sun[1]];
    const dark = (1 - now.leaves) * 0.34 * (1 - now.cloud * 0.9);
    const shadow = times(ambient, now.snow > 0.4 ? 0.8 : 0.12);
    for (const branch of tree.branches) {
      if (branch.thick < 0.006) continue;
      const a = fall(branch.from);
      const b = fall(branch.to);
      if (a[2] < 5 || b[2] < 5) continue;
      const [ax, ay, unit] = seen(a);
      const [bx, by] = seen(b);
      stroke(ax, ay, Math.max(0.35, branch.thick * unit * 0.7), bx, by, Math.max(0.3, branch.thin * unit * 0.7), shadow, dark);
    }
  }

  // ---- on the ground: somebody walked to the door, and the tree let go of its leaves
  if (place === 0 && now.snow > 0.5) {
    for (let far = 32; far > 5.4; far -= 0.37) {
      const side = Math.round(far / 0.37) % 2 ? 1 : -1;
      const [x, y, unit] = seen([trail(far) + side * 0.14 + (roll() - 0.5) * 0.05, 0, far + (roll() - 0.5) * 0.06]);
      const deep = 0.15 * (eye / far) * unit;
      dab(x, y, 0.062 * unit, deep, side * 0.12, lit(times(white, 0.62), 0.05, 0.86), 0.85 * now.snow);
      dab(x + 0.012 * unit, y + deep * 0.75, 0.05 * unit, deep * 0.3, 0, lit(white, 0.4, 1), 0.55 * now.snow);
    }
  }
  if (place === 0 && now.litter > 0.05) {
    for (let index = 0; index < 5200 * now.litter; index += 1) {
      const angle = roll() * Math.PI * 2;
      const away = Math.abs(roll() + roll() + roll() - 1.5) * 3.9;
      const far = tree.centre[2] + 0.6 + Math.sin(angle) * away * 0.92;
      const across = tree.centre[0] + 0.75 + Math.cos(angle) * away * 1.15;
      if (far < 6) continue;
      const [x, y, unit] = seen([across, 0.03 + roll() * 0.05, far]);
      const size = (0.028 + roll() * 0.02) * unit;
      const colour = mix(mix(now.leaf, now.other, roll()), ink("#6b4427"), roll() * 0.6);
      dab(x, y, size, size * (0.3 + roll() * 0.4), (roll() - 0.5) * 1.6, lit(times(colour, 0.7 + roll() * 0.6), 0.5 * sunlight([across, 0, far]), 0.72), 0.94);
    }
  }

  // ---- the apple tree
  if (place === 0) {
    const bark = ink("#6d5d52");
    const { centre: c, reach: r } = tree;
    /** Leaves inside the crown get less light. */
    const depth = (p: Point): number => {
      const o = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]];
      const d = [sun[0] / r[0], sun[1] / r[1], sun[2] / r[2]];
      const a = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2];
      const rest = b * b - a * (o[0] * o[0] + o[1] * o[1] + o[2] * o[2] - 1);
      return rest <= 0 ? 0 : Math.max(0, (-b + Math.sqrt(rest)) / a);
    };
    type Item = { far: number; draw: () => void };
    const items: Item[] = [];
    for (const branch of tree.branches) {
      const far = (branch.from[2] + branch.to[2]) / 2;
      items.push({
        far,
        draw: () => {
          const [ax, ay, unit] = seen(branch.from);
          const [bx, by] = seen(branch.to);
          const day = Math.exp(-depth(branch.from) * 0.55 * now.leaves);
          const low = smooth(c[1] - r[1] * 0.4, 0, branch.from[1]);
          const tone = lit(times(bark, 0.85 + 0.3 * noise(branch.from[1] * 7, branch.from[0] * 9)), 0.62 * Math.max(day, low * 0.45), 0.5 + 0.4 * Math.max(day, low));
          stroke(ax, ay, branch.thick * unit, bx, by, branch.thin * unit, tone, 1, times(tone, 0.46));
          const flat = 1 - Math.abs(branch.to[1] - branch.from[1]) / Math.hypot(...[0, 1, 2].map((axis) => branch.to[axis] - branch.from[axis]));
          if (now.snow > 0.3 && flat > 0.3) stroke(ax, ay - branch.thick * unit * 0.8, branch.thick * unit * 0.62, bx, by - branch.thin * unit * 0.8, branch.thin * unit * 0.62, lit(white, 0.62, 0.92), clamp(now.snow * flat * 1.15));
        },
      });
    }
    const petal = ink("#fdeef0");
    const fruit = ink("#c8321e");
    for (const leaf of tree.leaves) {
      const out = Math.hypot((leaf.at[0] - c[0]) / r[0], (leaf.at[1] - c[1]) / r[1], (leaf.at[2] - c[2]) / r[2]);
      // Leaves come and go one by one, the outer ones first.
      const stays = leaf.luck * 0.8 + 0.2 * clamp(out) < now.leaves * 1.02;
      const blooms = leaf.tone * 0.999 < now.blossom * 0.9 && leaf.luck < 0.82;
      if (!stays && !blooms) continue;
      items.push({
        far: leaf.at[2],
        draw: () => {
          const [x, y, unit] = seen(leaf.at);
          const inside = depth(leaf.at);
          const day = Math.exp(-inside * 0.72);
          const below = clamp(0.62 + ((leaf.at[1] - c[1]) / r[1]) * 0.38);
          const base = blooms ? times(petal, 0.9 + leaf.luck * 0.1) : times(mix(now.leaf, now.other, smooth(0.25, 0.85, leaf.tone)), 0.74 + leaf.luck * 0.5);
          // Leaves let light through, so the shaded side is not black.
          const tone = lit(base, (0.16 + 0.8 * day) * (0.6 + 0.4 * Math.sin(leaf.angle * 3)), (0.3 + 0.62 * day) * below);
          dab(x, y, leaf.size * unit * (blooms ? 0.85 : 1.05), leaf.size * unit * (blooms ? 0.8 : 0.58), leaf.angle, tone, 0.97);
        },
      });
      if (now.apples > 0.08 && leaf.tone > 0.9975 - now.apples * 0.004 && leaf.luck < 0.62) {
        items.push({
          far: leaf.at[2] - 0.05,
          draw: () => {
            const [x, y, unit] = seen(leaf.at);
            const day = Math.exp(-depth(leaf.at) * 0.72);
            const size = 0.044 * unit * clamp(now.apples + 0.3);
            const skin = mix(fruit, ink("#d9a03a"), leaf.luck * 0.7);
            dab(x, y + size, size, size, 0, lit(times(skin, 0.5), 0.5 * day, 0.55), 1);
            dab(x - size * 0.2, y + size * 0.75, size * 0.68, size * 0.68, 0, lit(skin, 0.75 * day, 0.6), 0.9);
          },
        });
      }
    }
    items.sort((a, b) => b.far - a.far);
    for (const item of items) item.draw();
    if (now.snow > 0.3) {
      const [x, y, unit] = seen([2.42, 0, 15.9]);
      dab(x + 0.03 * unit, y + 0.03 * unit, 0.42 * unit, 0.075 * unit, 0, lit(white, 0.3, 0.98), now.snow, 0.05 * unit);
    }
  }

  // ---- grass and flowers in front, back to front
  {
    const blades = 46_000;
    const list = Array.from({ length: blades }, () => {
      // Even on screen, so more of them stand far away.
      const sy = horizon + 0.075 + roll() ** 0.8 * 0.5;
      const far = (focal * eye) / (sy - horizon);
      return { far, x: ((roll() * 2.3 - 0.4 - middle) * far) / focal, a: roll(), b: roll(), c: roll() };
    }).sort((p, q) => q.far - p.far);
    const petals = [ink("#f7f3ea"), ink("#e7432f"), ink("#f3c93a"), ink("#f7f3ea"), ink("#c3a1d6")];
    const stalk = ink("#a3926c");
    for (const { far, x, a, b, c } of list) {
      if (place === 0 && Math.abs(x - trail(far)) < 0.46 + 0.16 * c) continue;
      if (now.snow > 0.3 && c < now.snow * 0.982) continue;
      const patch = noise(x * 0.5 + 3, far * 0.4);
      const tall = (0.05 + 0.16 * a * a + 0.05 * patch) * now.height;
      const lean = (b - 0.45) * tall * 0.85;
      const open = 0.3 + 0.7 * (c < 0.5 ? sunlight([x, 0, far]) : 1 - 0.7 * smooth(1.3, 0.5, Math.hypot((x - tree.centre[0] - 1.6) / 3.2, (far - 17.4) / 2.6)) * now.leaves);
      const tone = lit(times(now.snow > 0.3 ? stalk : mix(now.grass, now.dry, c), 0.72 + 0.62 * b), 0.72 * open, 0.55);
      const [ax, ay, unit] = seen([x, 0, far]);
      const [mx, my] = seen([x + lean * 0.35, tall * 0.62, far]);
      const [bx, by] = seen([x + lean, tall, far]);
      const wide = (0.0042 + 0.004 * c) * unit;
      stroke(ax, ay, wide, mx, my, wide * 0.8, times(tone, 0.66), 0.9);
      stroke(mx, my, wide * 0.8, bx, by, wide * 0.2, tone, 0.95);
      const bed = noise(x * 0.32 + 21, far * 0.24 + 5);
      if (now.flowers > 0.03 && a > 0.62 && c * 0.9 < now.flowers * smooth(0.42, 0.72, bed) * 0.62) {
        const petalColour = petals[Math.floor(b * 4.99)];
        const size = (0.008 + 0.009 * a) * unit;
        dab(bx, by, size, size * 0.66, lean * 4, lit(petalColour, 0.85 * open, 0.75), 0.95);
        if (petalColour === petals[0]) dab(bx, by, size * 0.36, size * 0.28, 0, lit(petals[2], 0.8 * open, 0.7), 1);
      }
    }
  }

  // ---- what is in the air
  if (now.snow > 0.55 && place === 0) {
    for (let index = 0; index < 520 * now.snow; index += 1) {
      const near = roll() ** 3;
      const size = (0.0011 + near * 0.0042) * scale;
      const [x, y] = toPixel(-0.4 + roll() * 2.3, -0.3 + roll() * 1.6);
      dab(x, y, size, size, 0, [0.95, 0.96, 1], 0.75 - near * 0.4, 1 + size * near * 1.6);
    }
  }
  if (now.litter > 0.7 && place === 0) {
    for (let index = 0; index < 46; index += 1) {
      const p: Point = [tree.centre[0] + (roll() - 0.3) * 7, 0.2 + roll() * 4.6, 14.5 + roll() * 3];
      const [x, y, unit] = seen(p);
      dab(x, y, 0.06 * unit, 0.03 * unit, roll() * 3, lit(mix(now.leaf, now.other, roll()), 0.6 + roll() * 0.4, 0.6), 0.95);
    }
  }

  return develop(light, width, height, shot, { stops, warmth, grain, detail });
}

/** From light to a photograph: exposure, white balance, a film curve, falling-off corners and grain. */
function develop(light: Float32Array, width: number, height: number, shot: Shot, { stops, warmth, grain, detail }: { stops: number; warmth: number; grain: number; detail: number }): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(shot.width * shot.height * 4);
  const gain = 0.6 * 2 ** stops;
  const balance: Colour = [gain * (1 + warmth * 0.24), gain, gain * (1 - warmth * 0.3)];
  const roll = dice(Math.round(shot.month * 97) + 5);
  const film = (value: number) => {
    const x = Math.max(0, value);
    const bent = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    return bent <= 0.0031308 ? bent * 12.92 : 1.055 * Math.min(1, bent) ** (1 / 2.4) - 0.055;
  };
  // Grain comes in clumps a little larger than a pixel.
  const coarse = Math.max(1, Math.round(shot.height / 900));
  const row = Math.ceil(shot.width / coarse) + 1;
  const speck = Float32Array.from({ length: row * (Math.ceil(shot.height / coarse) + 1) }, () => (roll() + roll() + roll() - 1.5) / 1.5);
  const whole = detail * detail;
  for (let y = 0; y < shot.height; y += 1) {
    for (let x = 0; x < shot.width; x += 1) {
      const sum = [0, 0, 0];
      for (let j = 0; j < detail; j += 1) {
        for (let i = 0; i < detail; i += 1) {
          const from = ((y * detail + j) * width + x * detail + i) * 3;
          sum[0] += Math.min(4, light[from]);
          sum[1] += Math.min(4, light[from + 1]);
          sum[2] += Math.min(4, light[from + 2]);
        }
      }
      const dx = (x / shot.width - 0.5) * 2;
      const dy = (y / shot.height - 0.5) * 2;
      const corner = 1 - 0.1 * (dx * dx + dy * dy) ** 1.2;
      const at = (y * shot.width + x) * 4;
      const a = speck[Math.floor(y / coarse) * row + Math.floor(x / coarse)];
      const flicker = (a * 0.75 + (roll() - 0.5) * 0.5) * grain * 0.05;
      for (let one = 0; one < 3; one += 1) {
        const value = film((sum[one] / whole) * balance[one] * corner);
        out[at + one] = 255 * (value + flicker * (0.35 + value * (1 - value) * 2.4));
      }
      out[at + 3] = 255;
    }
  }
  void height;
  return out;
}
