// Finds out how the camera was held differently the second time.
//
// 1. Every turn and size within reach is tried on small outlines of the two
//    photos, each with every possible shift at once (that is what the Fourier
//    transform is for).
// 2. The most promising ones are improved on larger and larger outlines, down
//    to a fraction of a pixel.
// 3. The winner is compared with the best placement somewhere else. Only a clear
//    winner counts. Two photos of different places have many mediocre matches.
//
// A house front with equal windows, a tiled wall or a fence looks almost right when
// it is off by one window. So the first photo is asked at which shifts it looks like
// itself, and all of these placements are tried as well.

import { fourier } from "./fft";
import { border, type Field, fit, type Grey, outlines, shrink } from "./features";
import { apart, half, inverse, joined, type Place, radians, type Size, type Spot, still, upright } from "./geometry";

/** A photo prepared for matching: its outlines in several sizes. */
export type Study = { size: Size; levels: Field[] };
export type Match = {
  place: Place;
  /** How well the outlines agree, 0 to 1. Different seasons rarely get beyond 0.5. */
  agreement: number;
  /** The same for the best placement somewhere else. */
  rival: number;
  /** True if this is clearly the right one. */
  sure: boolean;
};
export type Tried = { angles: number[]; scales: number[]; values: Float32Array };
/** Called while it works: how much is done, and the best values of a size that has just been tried with every turn. */
export type Report = (done: number, line?: number[]) => void;
type Reach = { angle: number; angles: number; bigger: number; scales: number; shift: number };

const sides = [96, 176, 320, 640];
/** The most a hand-held second photo differs, and how finely that is searched. */
export const everything: Reach = { angle: 26, angles: 23, bigger: 1.75, scales: 21, shift: 0.36 };
/** Somebody stood in about the same spot. Also for the live camera. */
export const nearby: Reach = { angle: 9.6, angles: 9, bigger: 1.26, scales: 9, shift: 0.3 };

/** Prepares a photo. `grey` may be a smaller copy; `size` is the size of the photo itself. */
export function study(grey: Grey, size: Size = grey, count = sides.length): Study {
  const edge = border(grey);
  const levels = sides.slice(0, count).map((side) => {
    const [width, height] = fit(grey.width, grey.height, side);
    const [x, y] = [width / grey.width, height / grey.height];
    return outlines(shrink(grey, width, height), { border: { left: edge.left * x, right: edge.right * x, top: edge.top * y, bottom: edge.bottom * y } });
  });
  return { size, levels };
}

/** From the pixels of a field to the photo's own coordinates: middle at zero, diagonal of one. */
const ruler = (field: Field, size: Size) => {
  const [x, y] = half(size);
  return { sx: (2 * x) / field.width, sy: (2 * y) / field.height, ox: x, oy: y };
};

/**
 * How well the outlines agree at a placement, −1 to 1, where 1 is the same picture.
 * Outlines that have nothing to be compared with count against it a little.
 */
export function agreement(a: Field, aSize: Size, b: Field, bSize: Size, place: Place, step = 1): number {
  const from = ruler(a, aSize);
  const to = ruler(b, bSize);
  const back = inverse(place);
  const cos = back.scale * Math.cos(radians(back.angle));
  const sin = back.scale * Math.sin(radians(back.angle));
  // Moving one pixel to the right or down in the first photo moves this far in the second.
  const ux = (cos * from.sx) / to.sx;
  const uy = (sin * from.sx) / to.sy;
  const vx = (-sin * from.sy) / to.sx;
  const vy = (cos * from.sy) / to.sy;
  const x0 = (cos * (from.sx / 2 - from.ox) - sin * (from.sy / 2 - from.oy) + back.x + to.ox) / to.sx - 0.5;
  const y0 = (sin * (from.sx / 2 - from.ox) + cos * (from.sy / 2 - from.oy) + back.y + to.oy) / to.sy - 0.5;
  let real = 0;
  let side = 0;
  let mine = 0;
  let yours = 0;
  let whole = 0;
  let inside = 0;
  let seen = 0;
  for (let y = 0; y < a.height; y += step) {
    for (let x = 0; x < a.width; x += step) {
      const at = y * a.width + x;
      const ar = a.re[at];
      const ai = a.im[at];
      const own = ar * ar + ai * ai;
      whole += own;
      seen += 1;
      const bx = x0 + ux * x + vx * y;
      const by = y0 + uy * x + vy * y;
      if (bx < 0 || by < 0 || bx >= b.width - 1 || by >= b.height - 1) continue;
      const left = bx | 0;
      const top = by | 0;
      const s = bx - left;
      const t = by - top;
      const corner = top * b.width + left;
      const w11 = s * t;
      const w10 = s - w11;
      const w01 = t - w11;
      const w00 = 1 - s - w01;
      const br = b.re[corner] * w00 + b.re[corner + 1] * w10 + b.re[corner + b.width] * w01 + b.re[corner + b.width + 1] * w11;
      const bi = b.im[corner] * w00 + b.im[corner + 1] * w10 + b.im[corner + b.width] * w01 + b.im[corner + b.width + 1] * w11;
      real += ar * br + ai * bi;
      side += ai * br - ar * bi;
      mine += own;
      yours += br * br + bi * bi;
      inside += 1;
    }
  }
  if (inside < seen * 0.2 || mine <= 0 || yours <= 0) return 0;
  const turn = 2 * radians(place.angle);
  const alike = real * Math.cos(turn) + side * Math.sin(turn);
  return (alike / Math.sqrt(mine * yours)) * (mine / whole) ** 0.2;
}

type Candidate = { place: Place; value: number };

/** Every turn and size with its best shifts, on the smallest outlines. */
function sweep(a: Study, b: Study, reach: Reach, report?: Report): { list: Candidate[]; tried: Tried } {
  const side = 128;
  // How much of the outlines overlaps changes slowly with the shift, so a coarse grid does.
  const cell = 4;
  const few = side / cell;
  const first = a.levels[0];
  const second = b.levels[0];
  const fine = fourier(side);
  const rough = fourier(few);
  const grid = (count = side) => new Float32Array(count * count);
  const from = ruler(first, a.size);
  const to = ruler(second, b.size);

  // The first photo: its outlines, their strength, and the area it covers.
  const are = grid();
  const aim = grid();
  const power = grid(few);
  const area = grid(few);
  const left = (side - first.width) >> 1;
  const top = (side - first.height) >> 1;
  let whole = 0;
  for (let y = 0; y < first.height; y += 1) {
    for (let x = 0; x < first.width; x += 1) {
      const at = (y + top) * side + x + left;
      const i = y * first.width + x;
      const own = first.re[i] ** 2 + first.im[i] ** 2;
      are[at] = first.re[i];
      aim[at] = first.im[i];
      const block = ((y + top) >> 2) * few + ((x + left) >> 2);
      power[block] += own;
      area[block] += 1 / (cell * cell);
      whole += own;
    }
  }
  const powerIm = grid(few);
  const areaIm = grid(few);
  fine.forward(are, aim);
  rough.forward(power, powerIm);
  rough.forward(area, areaIm);

  const angles = Array.from({ length: reach.angles }, (_, index) => reach.angle * ((2 * index) / (reach.angles - 1) - 1));
  const scales = Array.from({ length: reach.scales }, (_, index) => reach.bigger ** ((2 * index) / (reach.scales - 1) - 1));
  const values = new Float32Array(angles.length * scales.length);
  const list: Candidate[] = [];
  const bre = grid();
  const bim = grid();
  const cover = grid(few);
  const force = grid(few);
  const sre = grid();
  const sim = grid();
  const ere = grid(few);
  const eim = grid(few);
  const cx = left + first.width / 2;
  const cy = top + first.height / 2;
  const far = Math.round(reach.shift / from.sx);
  const span = 2 * far + 3;
  const scores = new Float32Array(span * span);

  scales.forEach((scale, row) => {
    angles.forEach((angle, column) => {
      const cos = Math.cos(radians(angle)) / scale;
      const sin = -Math.sin(radians(angle)) / scale;
      const c2 = Math.cos(2 * radians(angle));
      const s2 = Math.sin(2 * radians(angle));
      cover.fill(0);
      force.fill(0);
      const ux = (cos * from.sx) / to.sx;
      const uy = (sin * from.sx) / to.sy;
      for (let y = 0; y < side; y += 1) {
        const py = (y + 0.5 - cy) * from.sy;
        const px = (0.5 - cx) * from.sx;
        let bx = (cos * px - sin * py + to.ox) / to.sx - 0.5;
        let by = (sin * px + cos * py + to.oy) / to.sy - 0.5;
        for (let at = y * side; at < (y + 1) * side; at += 1, bx += ux, by += uy) {
          if (bx < 0 || by < 0 || bx >= second.width - 1 || by >= second.height - 1) {
            bre[at] = 0;
            bim[at] = 0;
            continue;
          }
          const l = bx | 0;
          const t = by | 0;
          const s = bx - l;
          const u = by - t;
          const corner = t * second.width + l;
          const w11 = s * u;
          const w10 = s - w11;
          const w01 = u - w11;
          const w00 = 1 - s - w01;
          const r = second.re[corner] * w00 + second.re[corner + 1] * w10 + second.re[corner + second.width] * w01 + second.re[corner + second.width + 1] * w11;
          const i = second.im[corner] * w00 + second.im[corner + 1] * w10 + second.im[corner + second.width] * w01 + second.im[corner + second.width + 1] * w11;
          // Turning a photo turns its outlines too.
          bre[at] = r * c2 - i * s2;
          bim[at] = r * s2 + i * c2;
          const block = (y >> 2) * few + ((at & (side - 1)) >> 2);
          cover[block] += 1 / (cell * cell);
          force[block] += r * r + i * i;
        }
      }
      fine.forward(bre, bim);
      for (let at = 0; at < side * side; at += 1) {
        sre[at] = are[at] * bre[at] + aim[at] * bim[at];
        sim[at] = aim[at] * bre[at] - are[at] * bim[at];
      }
      fine.backward(sre, sim);
      rough.forward(cover, force);
      for (let v = 0; v < few; v += 1) {
        for (let u = 0; u < few; u += 1) {
          // Two real pictures went through one transform. Here they are taken apart again.
          const at = v * few + u;
          const other = ((few - v) % few) * few + ((few - u) % few);
          const cr = (cover[at] + cover[other]) / 2;
          const ci = (force[at] - force[other]) / 2;
          const fr = (force[at] + force[other]) / 2;
          const fi = (cover[other] - cover[at]) / 2;
          ere[at] = power[at] * cr + powerIm[at] * ci - (areaIm[at] * fr - area[at] * fi);
          eim[at] = powerIm[at] * cr - power[at] * ci + area[at] * fr + areaIm[at] * fi;
        }
      }
      rough.backward(ere, eim);

      for (let y = -far - 1; y <= far + 1; y += 1) {
        const v = (y + side) / cell;
        const v0 = Math.floor(v);
        const t = v - v0;
        const upper = (v0 % few) * few;
        const lower = ((v0 + 1) % few) * few;
        for (let x = -far - 1; x <= far + 1; x += 1) {
          const u = (x + side) / cell;
          const u0 = Math.floor(u);
          const s = u - u0;
          const i = u0 % few;
          const j = (u0 + 1) % few;
          const mine = (ere[upper + i] * (1 - s) + ere[upper + j] * s) * (1 - t) + (ere[lower + i] * (1 - s) + ere[lower + j] * s) * t;
          const yours = (eim[upper + i] * (1 - s) + eim[upper + j] * s) * (1 - t) + (eim[lower + i] * (1 - s) + eim[lower + j] * s) * t;
          const at = ((y + side) % side) * side + ((x + side) % side);
          scores[(y + far + 1) * span + x + far + 1] = mine < whole * 0.16 || yours < whole * 1e-3 ? 0 : (sre[at] / Math.sqrt(mine * yours)) * Math.min(1, mine / whole) ** 0.2;
        }
      }
      let best = 0;
      const peaks: Candidate[] = [];
      for (let y = 1; y < span - 1; y += 1) {
        for (let x = 1; x < span - 1; x += 1) {
          const at = y * span + x;
          const value = scores[at];
          if (value < 0.04 || value < best * 0.6) continue;
          if (value < scores[at - 1] || value < scores[at + 1] || value < scores[at - span] || value < scores[at + span]) continue;
          best = Math.max(best, value);
          peaks.push({ place: { x: (x - far - 1) * from.sx, y: (y - far - 1) * from.sy, scale, angle }, value });
        }
      }
      values[row * angles.length + column] = best;
      peaks.sort((p, q) => q.value - p.value);
      list.push(...peaks.slice(0, 3));
    });
    report?.((row + 1) / scales.length, [...values.subarray(row * angles.length, (row + 1) * angles.length)]);
  });
  list.sort((p, q) => q.value - p.value);
  return { list, tried: { angles, scales, values } };
}

/** Climbs to the nearest summit: one direction after the other, with smaller and smaller steps. */
function climb(value: (place: Place) => number, start: Candidate, unit: number, until: number): Candidate {
  let { place } = start;
  let top = value(place);
  let step = unit;
  const move = (from: Place, way: number, by: number): Place => {
    if (way === 0) return { ...from, x: from.x + by };
    if (way === 1) return { ...from, y: from.y + by };
    // A turn or a size is measured by how far it moves a point half way to the corner.
    if (way === 2) return { ...from, angle: upright(from.angle + (by * 180) / Math.PI / 0.3) };
    return { ...from, scale: from.scale * Math.exp(by / 0.3) };
  };
  while (step > until) {
    const before = place;
    let better = false;
    for (let way = 0; way < 4; way += 1) {
      const up = value(move(place, way, step));
      const down = value(move(place, way, -step));
      // The top of the parabola through three values.
      const bend = up + down - 2 * top;
      const guess = bend < 0 ? Math.max(-1, Math.min(1, (down - up) / (2 * bend))) : up > down ? 1 : -1;
      const options = [
        { by: 1, value: up },
        { by: -1, value: down },
      ];
      if (Math.abs(guess) > 0.08 && Math.abs(guess) < 0.96) options.push({ by: guess, value: value(move(place, way, step * guess)) });
      const winner = options.reduce((one, two) => (two.value > one.value ? two : one));
      if (winner.value > top) {
        if (Math.abs(winner.by) === 1) better = true;
        place = move(place, way, step * winner.by);
        top = winner.value;
      }
    }
    // Going on in the same direction is often right, since turn and shift depend on each other.
    if (better) {
      const further = joined(joined(place, inverse(before)), place);
      const there = value(further);
      if (there > top) {
        place = further;
        top = there;
      }
    } else step /= 2.5;
  }
  return { place, value: top };
}

/** Improves a placement on one level after another. */
function refine(a: Study, b: Study, start: Candidate, first: number, last: number): Candidate {
  let found = start;
  for (let level = first; level <= last; level += 1) {
    const one = a.levels[level];
    const two = b.levels[level];
    const pixel = 1 / Math.hypot(one.width, one.height);
    const step = level === 3 ? 2 : 1;
    found = climb((place) => agreement(one, a.size, two, b.size, place, step), found, pixel * (level === first ? 1.5 : 0.8), pixel * (level === sides.length - 1 ? 0.05 : 0.2));
  }
  return found;
}

/** The level on which scores are compared: large enough to be exact, small enough to forgive a season. */
const judge = 1;
/** Closer than this, two placements are the same answer. */
const same = 0.012;

const known = new WeakMap<Study, Spot[]>();
/** The shifts at which a photo looks like itself. Most photos have none. */
export function repeats(one: Study): Spot[] {
  const already = known.get(one);
  if (already) return already;
  const field = one.levels[judge];
  const side = 256;
  const { sx, sy } = ruler(field, one.size);
  const { forward, backward } = fourier(side);
  const re = new Float32Array(side * side);
  const im = new Float32Array(side * side);
  for (let y = 0; y < field.height; y += 1) {
    re.set(field.re.subarray(y * field.width, (y + 1) * field.width), y * side);
    im.set(field.im.subarray(y * field.width, (y + 1) * field.width), y * side);
  }
  // Every shift at once: how much of the picture is found again at that distance.
  forward(re, im);
  for (let at = 0; at < re.length; at += 1) {
    re[at] = re[at] ** 2 + im[at] ** 2;
    im[at] = 0;
  }
  backward(re, im);
  const whole = re[0];
  if (whole <= 0) return [];
  const value = (x: number, y: number) => {
    const both = (1 - Math.abs(x) / field.width) * (1 - Math.abs(y) / field.height);
    return both < 0.2 ? 0 : re[((y + side) % side) * side + ((x + side) % side)] / (whole * both);
  };
  const across = Math.min(Math.round(everything.shift / sx), side - field.width - 1);
  const down = Math.min(Math.round(everything.shift / sy), side - field.height - 1);
  const found: { spot: Spot; value: number }[] = [];
  for (let y = 0; y <= down; y += 1) {
    for (let x = -across; x <= across; x += 1) {
      const own = value(x, y);
      const spot = { x: x * sx, y: y * sy };
      if (own < 0.25 || Math.hypot(spot.x, spot.y) < same * 1.5) continue;
      if ([-1, 0, 1].some((v) => [-1, 0, 1].some((u) => value(x + u, y + v) > own))) continue;
      // What fits to the right fits to the left as well.
      found.push({ spot, value: own }, { spot: { x: -spot.x, y: -spot.y }, value: own });
    }
  }
  const list = found
    .sort((p, q) => q.value - p.value)
    .slice(0, 240)
    .map(({ spot }) => spot);
  known.set(one, list);
  return list;
}

/** The summits that the most promising placements lead to, the highest one first. */
function ascend(a: Study, b: Study, list: Candidate[], report: Report): Candidate[] {
  const value = (place: Place) => agreement(a.levels[judge], a.size, b.levels[judge], b.size, place);
  const pixel = 1 / Math.hypot(a.levels[judge].width, a.levels[judge].height);
  const summits: Candidate[] = [];
  const climbFrom = (start: Candidate) => {
    const found = climb(value, start, pixel * 1.5, pixel * 0.4);
    const twin = summits.findIndex((other) => apart(found.place, other.place) < same);
    if (twin < 0) summits.push(found);
    else if (summits[twin].value < found.value) summits[twin] = found;
    summits.sort((one, two) => two.value - one.value);
  };
  // Neighbours lead to the same summit, so only different ones are looked at closely.
  const choose = (count: number, gap: number, fits: (place: Place) => boolean = () => true): Candidate[] => {
    const chosen: Candidate[] = [];
    for (const { place } of list) {
      if (chosen.length >= count) break;
      if (fits(place) && chosen.every((other) => apart(place, other.place) > gap)) chosen.push({ place, value: value(place) });
    }
    return chosen.sort((one, two) => two.value - one.value);
  };
  choose(48, 0.03)
    .slice(0, 12)
    .forEach((start, index, { length }) => {
      climbFrom(start);
      report((0.6 * (index + 1)) / length);
    });
  if (!summits.length) return summits;
  // A steep summit draws all of these to itself, and then nothing is known about the rest.
  // So the best placements far away from it get their turn.
  const top = summits[0].place;
  choose(24, 0.05, (place) => apart(place, top) > 0.1)
    .slice(0, 6)
    .forEach((start, index, { length }) => {
      climbFrom(start);
      report(0.6 + (0.25 * (index + 1)) / length);
    });
  // One window further, one row lower. Should one of them be better, its neighbours get their turn too.
  for (let round = 0; round < 3; round += 1) {
    const { place: best } = summits[0];
    const further = repeats(a)
      .map((by) => ({ ...best, x: best.x + by.x, y: best.y + by.y }))
      .filter((place) => summits.every((other) => apart(place, other.place) > same))
      .map((place) => ({ place, value: value(place) }))
      .sort((one, two) => two.value - one.value)
      .slice(0, 5);
    further.forEach(climbFrom);
    if (summits[0].place === best) break;
  }
  report(1);
  return summits;
}

/** Outlines that agree less than this are no proof, however much worse all other placements are. */
const least = 0.3;
/** By how much the winner has to be better. Between different places with equal tiles or windows it is 0.03 at most. */
const lead = 0.06;

/** How far a photo is pushed to find out whether something holds it, and how much agreement that has to cost. */
const push = 0.02;
const grip = 0.07;

/**
 * Whether the photo is held where it lies. Tree trunks, a railing or the horizon let it slide
 * along, and in a tiny or very noisy photo no outline is sharp enough to hold it. Then the
 * place is a guess, even if nothing else comes close.
 */
function held(a: Study, b: Study, place: Place): boolean {
  const last = a.levels.length - 1;
  const value = (one: Place) => agreement(a.levels[last], a.size, b.levels[last], b.size, one, 2);
  const limit = value(place) - grip;
  let easiest = 0;
  let most = -1;
  const pushed = (angle: number) => {
    const there = value({ ...place, x: place.x + push * Math.cos(angle), y: place.y + push * Math.sin(angle) });
    if (there <= most) return;
    most = there;
    easiest = angle;
  };
  for (let way = 0; way < 12; way += 1) pushed((way * Math.PI) / 6);
  // Lines may run in any direction, and a push across them says nothing.
  for (let by = Math.PI / 12; by > 0.02; by /= 2) {
    const from = easiest;
    pushed(from - by);
    pushed(from + by);
  }
  return most < limit;
}

/**
 * Places the photo on the highest summit, and says whether that is clearly the right one.
 *
 * Whatever comes close is compared at its very best and on all outlines, the coarse and the
 * fine ones: a placement one window further is no worse than the right one until the curtains
 * are looked at, and one brick further no worse until the stains on the wall are.
 */
function decide(a: Study, b: Study, summits: Candidate[]): Match {
  const nothing = { place: still, agreement: 0, rival: 0, sure: false };
  const [top] = summits;
  // An empty picture fits everywhere and nowhere.
  if (!top || top.value <= 0) return nothing;
  const last = a.levels.length - 1;
  const answer = (place: Place, by: (alike: number, rival: number) => boolean): Match => {
    const alike = agreement(a.levels[judge], a.size, b.levels[judge], b.size, place);
    const rival = summits.find((other) => apart(other.place, place) > same)?.value ?? 0;
    return { place, agreement: alike, rival, sure: by(alike, rival) };
  };
  // The live camera has no finer outlines that could be asked.
  if (last <= judge) return answer(refine(a, b, top, judge, last).place, (alike, rival) => alike > least && alike > rival + 0.15);
  if (top.value > 0.35 && top.value > (summits[1]?.value ?? 0) + 0.15) {
    const { place } = refine(a, b, top, judge, last);
    return answer(place, () => held(a, b, place));
  }
  const closer: Candidate[] = [];
  for (const summit of summits.slice(0, 7)) {
    if (summit.value < top.value * 0.7) break;
    const found = refine(a, b, summit, judge, last - 1);
    // Two summits may turn out to be one.
    if (closer.every((other) => apart(other.place, found.place) > same / 2)) closer.push(found);
  }
  const most = Math.max(...closer.map(({ value }) => value));
  const finest = closer
    .filter(({ value }) => value > most - 0.12)
    .map((one) => refine(a, b, one, last, last))
    .map((one) => ({ ...one, whole: a.levels.reduce((sum, level, at) => sum + agreement(level, a.size, b.levels[at], b.size, one.place), 0) / a.levels.length }))
    .sort((one, two) => two.whole - one.whole);
  const [winner] = finest;
  const others = finest.filter((other) => apart(other.place, winner.place) > same / 2);
  const ahead = winner.whole - Math.max(0, ...others.map(({ whole }) => whole));
  const sharper = winner.value - Math.max(0, ...others.map(({ value }) => value));
  return answer(
    winner.place,
    // Nowhere behind, and somewhere clearly ahead.
    (alike) => alike > least && winner.value > least && ahead > lead / 2 && sharper > -0.01 && Math.max(ahead, sharper) > lead && held(a, b, winner.place),
  );
}

/** What somebody lays on top of each other by hand is off by less than this. */
const byHand = 0.07;

/**
 * Finds the best placement close to the one that somebody has chosen by hand. They know which
 * window of the front it is, so an equally good one further away does not matter.
 */
export function settle(a: Study, b: Study, chosen: Place, report?: Report): Match {
  const { list } = sweep(a, b, everything, (done) => report?.(done * 0.7));
  const value = (place: Place) => agreement(a.levels[judge], a.size, b.levels[judge], b.size, place);
  const pixel = 1 / Math.hypot(a.levels[judge].width, a.levels[judge].height);
  const starts: Candidate[] = [{ place: chosen, value: 0 }];
  for (const one of list) {
    if (starts.length > 12) break;
    if (apart(one.place, chosen) < byHand && starts.every((other) => apart(one.place, other.place) > same)) starts.push(one);
  }
  const summits: Candidate[] = [];
  for (const start of starts) {
    const found = climb(value, start, pixel * 1.5, pixel * 0.4);
    if (apart(found.place, chosen) < byHand && summits.every((other) => apart(found.place, other.place) > same)) summits.push(found);
  }
  summits.sort((one, two) => two.value - one.value);
  report?.(0.85);
  // Of several that fit equally well, the closest one is meant.
  const worth = ({ place, value: alike }: Candidate) => alike - apart(place, chosen);
  const [winner] = summits
    .slice(0, 4)
    .map((summit) => refine(a, b, summit, judge, a.levels.length - 1))
    .sort((one, two) => worth(two) - worth(one));
  report?.(1);
  if (!winner) return { place: chosen, agreement: 0, rival: 0, sure: false };
  const alike = value(winner.place);
  return { place: winner.place, agreement: alike, rival: 0, sure: alike > least };
}

/** One search within a reach. */
export function search(a: Study, b: Study, reach: Reach, report?: Report): { match: Match; tried: Tried } {
  const { list, tried } = sweep(a, b, reach, (done, line) => report?.(done * 0.75, line));
  const match = decide(
    a,
    b,
    ascend(a, b, list, (done) => report?.(0.75 + done * 0.15)),
  );
  report?.(1);
  return { match, tried };
}

/** Finds the placement of the second photo on the first. Most differ little, so that is tried first. */
export function align(a: Study, b: Study, report?: Report): Match {
  const { match } = search(a, b, nearby, (done) => report?.(done * 0.25));
  if (match.sure) return match;
  return search(a, b, everything, (done) => report?.(0.25 + done * 0.75)).match;
}
