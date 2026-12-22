// The photos themselves: the files as they came in, and copies of them in the
// sizes and lights that are needed right now. Only small copies stay in memory,
// so a roll of 36 photos fits on a phone. Full sizes are decoded when a file is
// made, and let go again.

import { dayInName, dayTaken } from "./exif";
import type { Size } from "./geometry";
import { type Colour, levels, type Levels, tint, trace } from "./ink";
import { changes, curves, type Light } from "./tone";

/** Something is wrong with a photo. The message is a sentence for the visitor. */
export class PhotoError extends Error {}
export const accepted = ".png,.jpg,.jpeg,.webp,.avif,.gif,.heic,.heif,image/png,image/jpeg,image/webp,image/avif,image/gif,image/heic,image/heif";
export const heaviest = 35 * 1024 * 1024;
/** Larger photos are kept at this many pixels on the longer side. */
export const largest = 4096;

const pen = (canvas: HTMLCanvasElement, read = false): CanvasRenderingContext2D => {
  const c = canvas.getContext("2d", { willReadFrequently: read });
  if (!c) throw new PhotoError("This device has no memory left for more pictures. Remove some and try again.");
  return c;
};
export function sheetOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** A smaller copy. Halving step by step keeps fine lines from flickering. */
export function reduce(image: CanvasImageSource, { width, height }: Size, longest: number): HTMLCanvasElement {
  const scale = Math.min(1, longest / Math.max(width, height));
  let from = image;
  let [w, h] = [width, height];
  while (w * 0.5 > width * scale * 1.2) {
    const half = sheetOf(w / 2, h / 2);
    const c = pen(half);
    c.imageSmoothingQuality = "high";
    c.drawImage(from, 0, 0, half.width, half.height);
    from = half;
    [w, h] = [half.width, half.height];
  }
  const out = sheetOf(width * scale, height * scale);
  const c = pen(out);
  c.imageSmoothingQuality = "high";
  c.drawImage(from, 0, 0, out.width, out.height);
  return out;
}

export async function toBlob(canvas: HTMLCanvasElement, type: "image/jpeg" | "image/png" | "image/webp", quality = 0.93): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob?.size) throw new PhotoError("The browser could not make the picture. Try a smaller size.");
  return blob;
}

/** The same picture in another light. */
export function relit(image: HTMLCanvasElement, light: Light | null, strength: number): HTMLCanvasElement {
  if (!changes(light) || strength <= 0) return image;
  const out = sheetOf(image.width, image.height);
  const c = pen(out, true);
  c.drawImage(image, 0, 0);
  const area = c.getImageData(0, 0, out.width, out.height);
  const [red, green, blue] = curves(light, strength);
  const { data } = area;
  for (let at = 0; at < data.length; at += 4) {
    data[at] = red[data[at]];
    data[at + 1] = green[data[at + 1]];
    data[at + 2] = blue[data[at + 2]];
  }
  c.putImageData(area, 0, 0);
  return out;
}

export type Ink = { colour: Colour; light: boolean; lines?: boolean; strength?: number; levels?: (rgba: Uint8ClampedArray) => Levels };
/** The picture in one ink: to be added as light, or multiplied as print. */
export function inked(image: CanvasImageSource, size: Size, { colour, light, lines, strength, levels: measure = levels }: Ink): HTMLCanvasElement {
  const out = sheetOf(size.width, size.height);
  const c = pen(out, true);
  c.drawImage(image, 0, 0, out.width, out.height);
  const area = c.getImageData(0, 0, out.width, out.height);
  if (lines) trace(area.data, out.width, out.height, colour, light);
  else tint(area.data, measure(area.data), colour, light, strength);
  c.putImageData(area, 0, 0);
  return out;
}

export type Arrival = { blob: Blob; size: Size; day: string; view: HTMLCanvasElement };

async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob);
  } catch {
    throw new PhotoError(/hei[cf]/.test(blob.type) ? "This browser cannot open HEIC photos. Save it as JPEG first." : "The photo could not be read. The file may be damaged.");
  }
}

/** Checks a file that somebody chose and gets it ready. */
export async function open(file: File, view: number): Promise<Arrival> {
  const kind = file.type || (/\.hei[cf]$/i.test(file.name) ? "image/heic" : "");
  if (kind && !/^image\/(png|jpeg|webp|avif|gif|hei[cf])$/.test(kind)) throw new PhotoError("Choose PNG, JPEG, WebP, AVIF or GIF images.");
  if (file.size > heaviest) throw new PhotoError("Images must be smaller than 35 MB.");
  const day = dayTaken(new Uint8Array(await file.slice(0, 262_144).arrayBuffer())) || dayInName(file.name);
  const image = await decode(kind === file.type ? file : new Blob([file], { type: kind }));
  try {
    const { width, height } = image;
    if (Math.max(width, height) <= largest && !/hei[cf]/.test(kind)) return { blob: file, size: { width, height }, day, view: reduce(image, { width, height }, view) };
    const smaller = reduce(image, { width, height }, largest);
    return { blob: await toBlob(smaller, "image/jpeg"), size: { width: smaller.width, height: smaller.height }, day, view: reduce(smaller, smaller, view) };
  } finally {
    image.close();
  }
}

type Item = { blob: Blob; size: Size; view: HTMLCanvasElement; small?: HTMLCanvasElement };

export class Shelf {
  /** The longer side of the copies on screen. */
  readonly longest: number;
  private items = new Map<string, Item>();
  /** Derived pictures, the most recently used last. */
  private made = new Map<string, HTMLCanvasElement>();
  private sharp = new Map<string, Promise<HTMLCanvasElement>>();

  constructor(longest = 1440) {
    this.longest = longest;
  }

  put(id: string, blob: Blob, size: Size, view: HTMLCanvasElement): void {
    this.drop(id);
    this.items.set(id, { blob, size, view });
  }
  /** Adds a photo from a draft or a project file. */
  async restore(id: string, blob: Blob): Promise<Size> {
    const image = await decode(blob);
    const size = { width: image.width, height: image.height };
    this.put(id, blob, size, reduce(image, size, this.longest));
    image.close();
    return size;
  }
  has(id: string): boolean {
    return this.items.has(id);
  }
  blob(id: string): Blob | undefined {
    return this.items.get(id)?.blob;
  }
  ids(): string[] {
    return [...this.items.keys()];
  }
  drop(id: string): void {
    this.items.delete(id);
    for (const map of [this.made, this.sharp]) for (const key of map.keys()) if (key.startsWith(`${id} `)) map.delete(key);
  }

  private keep(key: string, most: number, make: () => HTMLCanvasElement): HTMLCanvasElement {
    const found = this.made.get(key) ?? make();
    this.made.delete(key);
    this.made.set(key, found);
    for (const old of this.made.keys()) {
      if (this.made.size <= most) break;
      this.made.delete(old);
    }
    return found;
  }

  /** The copy for the screen, in the light of the first photo if wanted. */
  view(id: string, light: Light | null = null, strength = 0): HTMLCanvasElement | undefined {
    const item = this.items.get(id);
    if (!item || !changes(light) || strength <= 0) return item?.view;
    return this.keep(`${id} view ${light.red.toFixed(3)} ${light.green.toFixed(3)} ${light.blue.toFixed(3)} ${strength}`, this.items.size + 14, () => relit(item.view, light, strength));
  }
  /** For the film strip. */
  small(id: string, light: Light | null = null, strength = 0): HTMLCanvasElement | undefined {
    const item = this.items.get(id);
    if (!item) return undefined;
    item.small ??= reduce(item.view, item.view, 320);
    return relit(item.small, light, strength);
  }
  ink(id: string, ink: Ink): HTMLCanvasElement | undefined {
    const item = this.items.get(id);
    return item && this.keep(`${id} ink ${ink.colour} ${ink.light} ${!!ink.lines}`, this.items.size + 14, () => inked(item.view, item.view, ink));
  }

  /** Large enough for a file: decoded now, and forgotten soon. */
  full(id: string, light: Light | null, strength: number, longest = largest): Promise<HTMLCanvasElement> {
    const item = this.items.get(id);
    if (!item) return Promise.reject(new PhotoError("A photo is missing. Add it again."));
    const key = `${id} full ${changes(light) ? `${light.red} ${light.green} ${light.blue} ${strength}` : ""} ${Math.round(longest)}`;
    const found =
      this.sharp.get(key) ??
      decode(item.blob).then((image) => {
        const copy = reduce(image, { width: image.width, height: image.height }, longest);
        image.close();
        return relit(copy, light, strength);
      });
    this.sharp.delete(key);
    this.sharp.set(key, found);
    found.catch(() => this.sharp.delete(key));
    // Two photos melt into each other while the next one is on its way.
    for (const old of this.sharp.keys()) {
      if (this.sharp.size <= 3) break;
      this.sharp.delete(old);
    }
    return found;
  }
  /** Lets go of the large copies. */
  rest(): void {
    this.sharp.clear();
  }
}
