// A photo as an exposure in one ink: the darker the subject, the more ink. Two of
// them laid over each other show at once where they do not match.

export type Colour = readonly [number, number, number];
/** Where ink starts and where it is full, in brightness from 0 to 1. */
export type Levels = { paper: number; full: number };

export const colour = (hex: string): Colour => {
  const value = Number.parseInt(hex.trim().replace("#", "").slice(0, 6), 16);
  return Number.isNaN(value) ? [255, 75, 62] : [value >> 16, (value >> 8) & 255, value & 255];
};

/**
 * Uses the whole range of ink for the tones a photo has. `bright` is the share of
 * the picture that lies below paper white: with 0.62 a large sky becomes bare paper.
 */
export function levels(rgba: Uint8ClampedArray, bright = 0.965, dark = 0.015): Levels {
  const count = new Uint32Array(256);
  let whole = 0;
  for (let at = 0; at < rgba.length; at += 4) {
    if (rgba[at + 3] < 128) continue;
    count[(rgba[at] * 54 + rgba[at + 1] * 183 + rgba[at + 2] * 19) >> 8] += 1;
    whole += 1;
  }
  const reach = (share: number) => {
    let sum = 0;
    for (let value = 0; value < 256; value += 1) {
      sum += count[value];
      if (sum >= whole * share) return value / 255;
    }
    return 1;
  };
  const full = reach(dark);
  return { full, paper: Math.max(full + 0.12, reach(bright) - 0.02) };
}

/** Film grain: small differences in brightness, in quarters of a step. The same every time. */
function grainOf(count: number, most: number): Int8Array {
  let seed = 20_24;
  const next = () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed / 2 ** 32;
  };
  return Int8Array.from({ length: count }, () => Math.round((next() - next()) * most));
}
let grain: Int8Array | undefined;

/**
 * Turns the pixels into one ink, in place. On paper the result is meant to be
 * multiplied with what lies below; as light it is meant to be added. A little
 * grain hides the blocks that compression leaves in a clear sky.
 */
export function tint(rgba: Uint8ClampedArray, { paper, full }: Levels, ink: Colour, light: boolean, strength = 0.95): void {
  grain ??= grainOf(65_521, 14);
  const amount = Float32Array.from({ length: 1024 }, (_, value) => Math.max(0, Math.min(1, (paper - value / 1020) / (paper - full))) ** 0.9 * strength);
  for (let at = 0; at < rgba.length; at += 4) {
    const bright = ((rgba[at] * 54 + rgba[at + 1] * 183 + rgba[at + 2] * 19) >> 6) + grain[(at >> 2) % grain.length];
    const density = amount[bright < 0 ? 0 : bright > 1023 ? 1023 : bright] * (rgba[at + 3] / 255);
    for (let one = 0; one < 3; one += 1) rgba[at + one] = light ? ink[one] * density : 255 - (255 - ink[one]) * density;
    rgba[at + 3] = 255;
  }
}

/** Only the outlines, drawn in one ink. This is roughly what the alignment looks at. */
export function trace(rgba: Uint8ClampedArray, width: number, height: number, ink: Colour, light: boolean): void {
  const grey = new Float32Array(width * height);
  for (let index = 0; index < grey.length; index += 1) grey[index] = rgba[index * 4] * 0.2126 + rgba[index * 4 + 1] * 0.7152 + rgba[index * 4 + 2] * 0.0722;
  const force = new Float32Array(width * height);
  let sum = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const at = y * width + x;
      const gx = grey[at + 1] - grey[at - 1] + (grey[at + 1 - width] - grey[at - 1 - width] + grey[at + 1 + width] - grey[at - 1 + width]) / 2;
      const gy = grey[at + width] - grey[at - width] + (grey[at + width - 1] - grey[at - width - 1] + grey[at + width + 1] - grey[at - width + 1]) / 2;
      force[at] = Math.hypot(gx, gy);
      sum += force[at];
    }
  }
  const usual = Math.max(2, sum / force.length);
  for (let index = 0; index < force.length; index += 1) {
    const density = Math.max(0, Math.min(1, (force[index] / usual - 1.1) / 4.2)) ** 0.8;
    for (let one = 0; one < 3; one += 1) rgba[index * 4 + one] = light ? ink[one] * density : 255 - (255 - ink[one]) * density;
    rgba[index * 4 + 3] = 255;
  }
}
