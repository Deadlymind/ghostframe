// The built-in photographs. They are drawn by scripts/samples and lie in public/samples.
import type { Size } from "@/engine/geometry";
import type { Pixels } from "@/engine/tone";

const loaded = new Map<string, Promise<HTMLImageElement>>();
export const addressOfSample = (file: string): string => `/samples/${file}.webp`;

export function sample(file: string): Promise<HTMLImageElement> {
  const found = loaded.get(file);
  if (found) return found;
  const image = new Image();
  image.src = addressOfSample(file);
  const ready = image.decode().then(() => image);
  loaded.set(file, ready);
  ready.catch(() => loaded.delete(file));
  return ready;
}
export const sizeOf = (image: HTMLImageElement): Size => ({ width: image.naturalWidth, height: image.naturalHeight });

/** The pixels of a small copy, for measuring. */
export function pixelsOf(image: CanvasImageSource, size: Size, longest: number): Pixels {
  const scale = Math.min(1, longest / Math.max(size.width, size.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("No canvas");
  c.imageSmoothingQuality = "high";
  c.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data: c.getImageData(0, 0, canvas.width, canvas.height).data };
}

/** Six photos taken by hand from about the same spot, with the day of each. The editor opens with them. */
export const handHeld = [
  ["roll-1", "2023-07-09"],
  ["roll-2", "2023-09-24"],
  ["roll-3", "2023-10-22"],
  ["roll-4", "2024-01-14"],
  ["roll-5", "2024-04-21"],
  ["roll-6", "2024-06-16"],
] as const;
