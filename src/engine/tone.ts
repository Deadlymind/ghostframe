// Gives a photo the light of the first one: exposure and white balance.
//
// A camera draws brightness as an S-shaped curve. On such a curve a longer
// exposure is a constant added to log(v / (1 − v)), in every tone from shadow to
// highlight. So that constant is measured, for red, green and blue, and applied
// the same way. White stays white and black stays black.

import { half, inverse, onto, type Place, type Size } from "./geometry";

/** Constants for red, green and blue. Zero changes nothing. */
export type Light = { red: number; green: number; blue: number };
export type Pixels = { width: number; height: number; data: Uint8ClampedArray };

export const sameLight: Light = { red: 0, green: 0, blue: 0 };
const logit = Array.from({ length: 256 }, (_, value) => {
  const v = Math.max(1, Math.min(254, value)) / 255;
  return Math.log(v / (1 - v));
});
const strongest = 1.6;
const step = 0.05;
const bins = 161;

/** The value most of the numbers gather around, and the share of them that does. */
function crowd(values: Float32Array, weights: Float32Array, reach: number): { at: number; share: number } {
  const count = new Float32Array(bins);
  let whole = 0;
  values.forEach((value, index) => {
    const bin = Math.round(value / step) + (bins >> 1);
    if (bin >= 0 && bin < bins) count[bin] += weights[index];
    whole += weights[index];
  });
  const wide = Math.round(reach / step);
  let best = 0;
  let at = bins >> 1;
  for (let bin = 0; bin < bins; bin += 1) {
    let sum = 0;
    for (let other = Math.max(0, bin - wide); other <= Math.min(bins - 1, bin + wide); other += 1) sum += count[other] * (1 - Math.abs(other - bin) / (wide + 1));
    // Of two equally good answers, the one that changes less.
    sum *= 1 - Math.abs(bin - (bins >> 1)) / (bins * 2);
    if (sum > best) {
      best = sum;
      at = bin;
    }
  }
  const middle = (at - (bins >> 1)) * step;
  let sum = 0;
  let weight = 0;
  values.forEach((value, index) => {
    if (Math.abs(value - middle) > reach) return;
    sum += value * weights[index];
    weight += weights[index];
  });
  return { at: weight ? sum / weight : 0, share: whole ? weight / whole : 0 };
}

/**
 * What the second photo needs to look like the first one, or null if too little
 * of the picture is still the same to tell. Small copies of the photos are enough.
 */
export function matchLight(first: Pixels, firstSize: Size, second: Pixels, secondSize: Size, place: Place): Light | null {
  const back = inverse(place);
  const [ax, ay] = half(firstSize);
  const [bx, by] = half(secondSize);
  const most = first.width * first.height;
  const red = new Float32Array(most);
  const green = new Float32Array(most);
  const blue = new Float32Array(most);
  const weights = new Float32Array(most);
  let count = 0;
  for (let y = 0; y < first.height; y += 1) {
    for (let x = 0; x < first.width; x += 1) {
      const spot = onto(back, { x: (((x + 0.5) / first.width) * 2 - 1) * ax, y: (((y + 0.5) / first.height) * 2 - 1) * ay });
      const u = Math.floor(((spot.x / bx + 1) / 2) * second.width);
      const v = Math.floor(((spot.y / by + 1) / 2) * second.height);
      if (u < 0 || v < 0 || u >= second.width || v >= second.height) continue;
      const a = (y * first.width + x) * 4;
      const b = (v * second.width + u) * 4;
      // Burnt-out and black areas have no information about the light.
      const high = Math.max(first.data[a], first.data[a + 1], first.data[a + 2], second.data[b], second.data[b + 1], second.data[b + 2]);
      const low = Math.min(first.data[a], first.data[a + 1], first.data[a + 2], second.data[b], second.data[b + 1], second.data[b + 2]);
      if (high > 250 || low < 6) continue;
      red[count] = logit[first.data[a]] - logit[second.data[b]];
      green[count] = logit[first.data[a + 1]] - logit[second.data[b + 1]];
      blue[count] = logit[first.data[a + 2]] - logit[second.data[b + 2]];
      // Something that was grey-green and is orange now has changed itself, not its light.
      const tint = Math.abs(red[count] - green[count]) + Math.abs(blue[count] - green[count]);
      weights[count] = 1 / (1 + tint * tint);
      count += 1;
    }
  }
  if (count < most * 0.06) return null;
  const weight = weights.subarray(0, count);
  const all = green.subarray(0, count);
  const middle = crowd(all, weight, 0.35);
  if (middle.share < 0.16) return null;
  // Red and blue are measured where green says that the subject is still the same.
  for (let index = 0; index < count; index += 1) if (Math.abs(green[index] - middle.at) > 0.35) weight[index] = 0;
  const warm = crowd(red.subarray(0, count), weight, 0.35);
  const cold = crowd(blue.subarray(0, count), weight, 0.35);
  const limit = (value: number) => Math.max(-strongest, Math.min(strongest, value));
  return { red: limit(warm.at), green: limit(middle.at), blue: limit(cold.at) };
}

/** What becomes of each of the 256 values of red, green and blue. */
export function curves(light: Light, strength = 1): [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] {
  return [light.red, light.green, light.blue].map((amount) => {
    const gain = Math.exp(amount * strength);
    return Uint8ClampedArray.from({ length: 256 }, (_, value) => {
      const v = value / 255;
      return (255 * gain * v) / (1 + (gain - 1) * v);
    });
  }) as [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray];
}

export function relight(data: Uint8ClampedArray, light: Light, strength = 1): void {
  const [red, green, blue] = curves(light, strength);
  for (let at = 0; at < data.length; at += 4) {
    data[at] = red[data[at]];
    data[at + 1] = green[data[at + 1]];
    data[at + 2] = blue[data[at + 2]];
  }
}

export const changes = (light: Light | null | undefined): light is Light => !!light && Math.max(Math.abs(light.red), Math.abs(light.green), Math.abs(light.blue)) > 0.01;
