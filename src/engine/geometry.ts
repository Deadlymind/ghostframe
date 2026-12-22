// Where a photo lies on the first one.
//
// Every photo is measured from its own middle, in parts of its own diagonal. The
// same camera held upright or sideways then gives the same size, and a placement
// depends neither on the number of pixels nor on the shape that is saved later.

export type Size = { width: number; height: number };
export type Spot = { x: number; y: number };
/** Shift in parts of the first photo's diagonal, size as a factor, turn in degrees clockwise. */
export type Place = { x: number; y: number; scale: number; angle: number };
/** The part of the scene that is saved: its middle, its turn, and its size. */
export type Cut = { x: number; y: number; angle: number; width: number; height: number };

export const still: Place = { x: 0, y: 0, scale: 1, angle: 0 };

export const clamp = (value: number, low = 0, high = 1): number => Math.max(low, Math.min(high, value));
export const radians = (degrees: number): number => (degrees * Math.PI) / 180;
export const degrees = (angle: number): number => (angle * 180) / Math.PI;
/** Any turn as −180 … 180. */
export const upright = (angle: number): number => {
  const turned = ((((angle + 180) % 360) + 360) % 360) - 180;
  return turned === -180 ? 180 : turned;
};

export const diagonal = ({ width, height }: Size): number => Math.hypot(width, height);
/** Half the width and height of a photo in parts of its diagonal. */
export function half(size: Size): [number, number] {
  const whole = diagonal(size) * 2;
  return [size.width / whole, size.height / whole];
}

/** A point of a photo, seen on the first one. */
export function onto(place: Place, spot: Spot): Spot {
  const a = place.scale * Math.cos(radians(place.angle));
  const b = place.scale * Math.sin(radians(place.angle));
  return { x: a * spot.x - b * spot.y + place.x, y: b * spot.x + a * spot.y + place.y };
}

/** First `inner`, then `outer`. */
export function joined(outer: Place, inner: Place): Place {
  const middle = onto(outer, inner);
  return { x: middle.x, y: middle.y, scale: outer.scale * inner.scale, angle: upright(outer.angle + inner.angle) };
}

export function inverse(place: Place): Place {
  const back = { x: 0, y: 0, scale: 1 / place.scale, angle: upright(-place.angle) };
  const middle = onto(back, place);
  return { ...back, x: -middle.x, y: -middle.y };
}

/**
 * How far two placements move a photo apart: the average way of the points on
 * a circle around its middle, in parts of the diagonal.
 */
export function apart(one: Place, two: Place): number {
  const a = radians(one.angle);
  const b = radians(two.angle);
  const x = one.scale * Math.cos(a) - two.scale * Math.cos(b);
  const y = one.scale * Math.sin(a) - two.scale * Math.sin(b);
  return Math.hypot(one.x - two.x, one.y - two.y, Math.hypot(x, y) / 2);
}

/** Turns and resizes a placed photo around a point that stays where it is. */
export function around(place: Place, spot: Spot, factor: number, turn: number): Place {
  const move = { x: 0, y: 0, scale: factor, angle: turn };
  const middle = onto(move, { x: place.x - spot.x, y: place.y - spot.y });
  return { x: middle.x + spot.x, y: middle.y + spot.y, scale: place.scale * factor, angle: upright(place.angle + turn) };
}

/** Two fingers: what they held at the start stays under them. */
export function pinch(place: Place, from: [Spot, Spot], to: [Spot, Spot]): Place {
  const before = { x: from[1].x - from[0].x, y: from[1].y - from[0].y };
  const now = { x: to[1].x - to[0].x, y: to[1].y - to[0].y };
  const length = Math.hypot(before.x, before.y);
  const factor = length ? Math.max(1e-3, Math.hypot(now.x, now.y) / length) : 1;
  const turn = degrees(Math.atan2(now.y, now.x) - Math.atan2(before.y, before.x));
  const turned = around(place, from[0], factor, turn);
  return { ...turned, x: turned.x + to[0].x - from[0].x, y: turned.y + to[0].y - from[0].y };
}

/** The four corners of a placed photo, clockwise. */
export function corners(size: Size, place: Place): Spot[] {
  const [x, y] = half(size);
  return [
    { x: -x, y: -y },
    { x, y: -y },
    { x, y },
    { x: -x, y },
  ].map((spot) => onto(place, spot));
}

export const limits = { shift: 1.5, scale: [0.2, 5] } as const;
/** Keeps a placement where a person can still find the photo. */
export function sane(place: Place): Place {
  const number = (value: number, otherwise: number) => (Number.isFinite(value) ? value : otherwise);
  return {
    x: clamp(number(place.x, 0), -limits.shift, limits.shift),
    y: clamp(number(place.y, 0), -limits.shift, limits.shift),
    scale: clamp(number(place.scale, 1), limits.scale[0], limits.scale[1]),
    angle: upright(number(place.angle, 0)),
  };
}

type Edge = { x: number; y: number; away: number };
/** The four edges of a placed photo as lines, with the photo on the positive side. */
function edges(size: Size, place: Place): Edge[] {
  const list = corners(size, place);
  return list.map((from, index) => {
    const to = list[(index + 1) % 4];
    const long = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const x = -(to.y - from.y) / long;
    const y = (to.x - from.x) / long;
    return { x, y, away: x * from.x + y * from.y };
  });
}

/**
 * The largest upright (or turned) rectangle of a given shape that lies inside
 * every photo, or null if they have no area in common.
 *
 * A rectangle fits when its middle keeps a certain distance from every edge. For
 * one size these distances leave a convex patch for the middle, so the size is
 * found by halving, and the patch by cutting a square with one edge after another.
 */
export function shared(photos: { size: Size; place: Place }[], ratio: number, angle = 0): Cut | null {
  const lines = photos.flatMap(({ size, place }) => edges(size, place));
  const u = { x: Math.cos(radians(angle)), y: Math.sin(radians(angle)) };
  const middles = (height: number): Spot[] => {
    let patch: Spot[] = [
      { x: -8, y: -8 },
      { x: 8, y: -8 },
      { x: 8, y: 8 },
      { x: -8, y: 8 },
    ];
    for (const line of lines) {
      const across = Math.abs(line.x * u.x + line.y * u.y) * ratio + Math.abs(line.y * u.x - line.x * u.y);
      const need = line.away + (across * height) / 2;
      const next: Spot[] = [];
      patch.forEach((spot, index) => {
        const other = patch[(index + 1) % patch.length];
        const a = line.x * spot.x + line.y * spot.y - need;
        const b = line.x * other.x + line.y * other.y - need;
        if (a >= 0) next.push(spot);
        if (a >= 0 !== b >= 0) next.push({ x: spot.x + ((other.x - spot.x) * a) / (a - b), y: spot.y + ((other.y - spot.y) * a) / (a - b) });
      });
      patch = next;
      if (!patch.length) return patch;
    }
    return patch;
  };
  let low = 0;
  let high = 8;
  let best: Spot[] = [];
  for (let round = 0; round < 34; round += 1) {
    const height = (low + high) / 2;
    const patch = middles(height);
    if (patch.length) {
      low = height;
      best = patch;
    } else high = height;
  }
  if (!best.length || low < 0.02) return null;
  return {
    x: best.reduce((sum, spot) => sum + spot.x, 0) / best.length,
    y: best.reduce((sum, spot) => sum + spot.y, 0) / best.length,
    angle,
    width: low * ratio,
    height: low,
  };
}

/** The largest rectangle of a shape inside one photo, whatever the others cover. */
export function covering(size: Size, ratio: number, angle = 0): Cut {
  return shared([{ size, place: still }], ratio, angle) ?? { x: 0, y: 0, angle, width: 0.5 * ratio, height: 0.5 };
}
