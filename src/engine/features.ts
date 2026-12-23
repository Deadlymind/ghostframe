// What two photos of the same place have in common, whatever the season.
//
// Brightness is no help: a roof is dark in July and white in January. What stays
// is where the outlines run. So every pixel becomes a small arrow that says in
// which direction an outline passes and how clearly. The arrow is stored with its
// angle doubled, so an outline from dark to light and one from light to dark are
// the same thing, and the thousand directions of grass cancel each other out.

export type Grey = { width: number; height: number; data: Float32Array };
export type Field = { width: number; height: number; re: Float32Array; im: Float32Array };

/** How bright each pixel is to the eye, 0 to 1. Transparent pixels count as white. */
export function luma(rgba: Uint8ClampedArray, width: number, height: number): Grey {
  const data = new Float32Array(width * height);
  for (let index = 0, at = 0; index < data.length; index += 1, at += 4) {
    const cover = rgba[at + 3] / 255;
    data[index] = ((0.2126 * rgba[at] + 0.7152 * rgba[at + 1] + 0.0722 * rgba[at + 2]) / 255) * cover + 1 - cover;
  }
  return { width, height, data };
}

/** Smaller, with every pixel the average of the area it covers. */
export function shrink(from: Grey, width: number, height: number): Grey {
  if (width === from.width && height === from.height) return from;
  const across = (source: Float32Array, long: number, rows: number, short: number): Float32Array => {
    // Shrinks along the rows and turns the picture on its side.
    const out = new Float32Array(short * rows);
    const ratio = long / short;
    for (let index = 0; index < short; index += 1) {
      const start = index * ratio;
      const end = Math.min(long, start + ratio);
      const first = Math.floor(start);
      const last = Math.min(long - 1, Math.ceil(end) - 1);
      for (let row = 0; row < rows; row += 1) {
        let sum = 0;
        for (let at = first; at <= last; at += 1) sum += source[row * long + at] * (Math.min(end, at + 1) - Math.max(start, at));
        out[index * rows + row] = sum / (end - start);
      }
    }
    return out;
  };
  const sideways = across(from.data, from.width, from.height, width);
  return { width, height, data: across(sideways, from.height, width, height) };
}

/** Soft blur. Outside the picture there is nothing, not black. */
function blur(data: Float32Array, width: number, height: number, sigma: number): Float32Array {
  if (sigma <= 0) return data;
  const reach = Math.max(1, Math.ceil(sigma * 2.6));
  const weights = new Float32Array(reach + 1);
  for (let index = 0; index <= reach; index += 1) weights[index] = Math.exp((-index * index) / (2 * sigma * sigma));
  const across = (source: Float32Array, long: number, rows: number): Float32Array => {
    const out = new Float32Array(source.length);
    for (let index = 0; index < long; index += 1) {
      const from = Math.max(0, index - reach);
      const to = Math.min(long - 1, index + reach);
      let whole = 0;
      for (let at = from; at <= to; at += 1) whole += weights[Math.abs(at - index)];
      for (let row = 0; row < rows; row += 1) {
        let sum = 0;
        for (let at = from; at <= to; at += 1) sum += source[row * long + at] * weights[Math.abs(at - index)];
        out[index * rows + row] = sum / whole;
      }
    }
    return out;
  };
  return across(across(data, width, height), height, width);
}

/** The average of a wide square around each pixel, by running sums. */
function wide(data: Float32Array, width: number, height: number, reach: number): Float32Array {
  const across = (source: Float32Array, long: number, rows: number): Float32Array => {
    const out = new Float32Array(source.length);
    for (let row = 0; row < rows; row += 1) {
      let sum = 0;
      for (let at = 0; at < Math.min(reach, long); at += 1) sum += source[row * long + at];
      for (let index = 0; index < long; index += 1) {
        if (index + reach < long) sum += source[row * long + index + reach];
        if (index - reach - 1 >= 0) sum -= source[row * long + index - reach - 1];
        out[index * rows + row] = sum / (Math.min(long - 1, index + reach) - Math.max(0, index - reach) + 1);
      }
    }
    return out;
  };
  return across(across(data, width, height), height, width);
}

/** How far an even border reaches into the picture on each side, in pixels. */
export type Border = { left: number; right: number; top: number; bottom: number };
const none: Border = { left: 0, right: 0, top: 0, bottom: 0 };

/**
 * The white edge of an old print, the black bars of a film. They lie at the same
 * place on every photo of a series, and so would hold the photos together there.
 */
export function border({ width, height, data }: Grey): Border {
  const reach = (at: (line: number, index: number) => number, lines: number, long: number): number => {
    const ground = data[at(0, long >> 1)];
    const most = lines / 4;
    for (let line = 0; line < most; line += 1) {
      let other = 0;
      for (let index = 0; index < long; index += 1) if (Math.abs(data[at(line, index)] - ground) > 0.035) other += 1;
      // A few specks of dust are allowed.
      if (other > long * 0.004) return line;
    }
    // This much of the same colour is no border, but the wall or the sky.
    return 0;
  };
  return {
    left: reach((line, index) => index * width + line, width, height),
    right: reach((line, index) => index * width + width - 1 - line, width, height),
    top: reach((line, index) => line * width + index, height, width),
    bottom: reach((line, index) => (height - 1 - line) * width + index, height, width),
  };
}

export type Look = {
  /** Blur before looking for outlines, in pixels. */
  fine?: number;
  /** Blur of the arrows: how far off a match may be and still count. */
  soft?: number;
  /** This much of the edges is no part of the picture. */
  border?: Border;
};

/** The outlines of a picture as arrows of length 0 to 1. */
export function outlines(grey: Grey, { fine = 0.8, soft = 1.1, border = none }: Look = {}): Field {
  const { width, height } = grey;
  const data = blur(grey.data, width, height, fine);
  const count = width * height;
  const re = new Float32Array(count);
  const im = new Float32Array(count);
  const force = new Float32Array(count);
  let all = 0;
  // The blur has carried the edge of a border a little further.
  const [left, right, top, bottom] = [border.left, border.right, border.top, border.bottom].map((edge) => (edge ? Math.ceil(edge) + 3 : 1));
  for (let y = top; y < height - bottom; y += 1) {
    for (let x = left; x < width - right; x += 1) {
      const at = y * width + x;
      const a = data[at - width - 1];
      const b = data[at - width];
      const c = data[at - width + 1];
      const d = data[at - 1];
      const e = data[at + 1];
      const f = data[at + width - 1];
      const g = data[at + width];
      const h = data[at + width + 1];
      // Scharr's weights measure all directions equally well.
      const gx = (3 * (c - a) + 10 * (e - d) + 3 * (h - f)) / 32;
      const gy = (3 * (f - a) + 10 * (g - b) + 3 * (h - c)) / 32;
      re[at] = gx * gx - gy * gy;
      im[at] = 2 * gx * gy;
      force[at] = gx * gx + gy * gy;
      all += force[at];
    }
  }
  all /= count;
  const r = blur(re, width, height, soft);
  const i = blur(im, width, height, soft);
  const strength = blur(force, width, height, soft);
  const reach = Math.max(3, Math.round(Math.max(width, height) / 10));
  const near = wide(force, width, height, reach);
  // A quiet corner counts as much as a contrasty one, but noise in the sky does not.
  const noise = all * 0.12 + 2e-6;
  for (let at = 0; at < count; at += 1) {
    const weight = 1 / (strength[at] + 0.6 * near[at] + noise);
    re[at] = r[at] * weight;
    im[at] = i[at] * weight;
  }
  // What looks the same everywhere (grass, rain, bricks) says nothing about the position.
  const meanRe = wide(re, width, height, reach);
  const meanIm = wide(im, width, height, reach);
  for (let at = 0; at < count; at += 1) {
    re[at] -= meanRe[at];
    im[at] -= meanIm[at];
  }
  return { width, height, re, im };
}

/** The size of a picture whose longer side has this many pixels. */
export function fit(width: number, height: number, longest: number): [number, number] {
  const scale = Math.min(1, longest / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}
