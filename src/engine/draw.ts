// Draws placed photos. Everything that ends up in a file or on the preview goes
// through here, so both always look the same.

import { type Cut, corners, half, type Place, radians, type Size } from "./geometry";

export type Pen = CanvasRenderingContext2D;
export type Layer = { image: CanvasImageSource; size: Size; place: Place };
export type Words = { main: string; note: string };
export type Letters = { family: string; rtl: boolean };

export const paper = { trim: "#1f0a0d", black: "#0b0304", white: "#f6f3f1" } as const;

/** From here on, the pen draws in the coordinates of the scene. */
export function aim(c: Pen, cut: Cut, width: number, height: number): void {
  c.translate(width / 2, height / 2);
  c.scale(width / cut.width, height / cut.height);
  c.rotate(-radians(cut.angle));
  c.translate(-cut.x, -cut.y);
}

/** Lays one photo down, with the pen already in the scene. */
export function lay(c: Pen, { image, size, place }: Layer): void {
  const [x, y] = half(size);
  c.save();
  c.translate(place.x, place.y);
  c.rotate(radians(place.angle));
  c.scale(place.scale, place.scale);
  c.drawImage(image, -x, -y, 2 * x, 2 * y);
  c.restore();
}

/** One photo, cut out. */
export function print(c: Pen, cut: Cut, width: number, height: number, layer: Layer, ground: string): void {
  c.save();
  c.beginPath();
  c.rect(0, 0, width, height);
  c.clip();
  c.fillStyle = ground;
  c.fillRect(0, 0, width, height);
  aim(c, cut, width, height);
  c.imageSmoothingQuality = "high";
  lay(c, layer);
  c.restore();
}

/** One photo turning into another. Where the second one does not reach, the ground comes up. */
export function melt(c: Pen, cut: Cut, width: number, height: number, from: Layer, to: Layer, blend: number, ground: string): void {
  if (blend >= 1) return print(c, cut, width, height, to, ground);
  print(c, cut, width, height, from, ground);
  if (blend <= 0) return;
  c.save();
  c.beginPath();
  c.rect(0, 0, width, height);
  c.clip();
  aim(c, cut, width, height);
  c.globalAlpha = blend;
  const reach = Math.hypot(cut.width, cut.height);
  c.save();
  c.beginPath();
  c.rect(cut.x - reach, cut.y - reach, reach * 2, reach * 2);
  corners(to.size, to.place).forEach((spot, index) => {
    if (index) c.lineTo(spot.x, spot.y);
    else c.moveTo(spot.x, spot.y);
  });
  c.closePath();
  c.clip("evenodd");
  c.fillStyle = ground;
  c.fillRect(cut.x - reach, cut.y - reach, reach * 2, reach * 2);
  c.restore();
  c.imageSmoothingQuality = "high";
  lay(c, to);
  c.restore();
}

/** The first photo on the left of the line, the second one on the right. */
export function wipe(c: Pen, cut: Cut, width: number, height: number, before: Layer, after: Layer, split: number, ground: string, line = true): void {
  print(c, cut, width, height, after, ground);
  if (split <= 0) return;
  const x = split * width;
  c.save();
  c.beginPath();
  c.rect(0, 0, x, height);
  c.clip();
  print(c, cut, width, height, before, ground);
  c.restore();
  if (!line || split >= 1) return;
  const wide = Math.max(1, Math.min(width, height) * 0.004);
  c.fillStyle = "#fff";
  c.fillRect(x - wide / 2, 0, wide, height);
}

export type Corner = "start" | "end";
/** Words burned into a lower corner: a dark label that is readable on snow and on soil. */
export function burn(c: Pen, width: number, height: number, { main, note }: Words, corner: Corner, { family, rtl }: Letters, alpha = 1, room = width): void {
  if ((!main && !note) || alpha <= 0) return;
  const unit = Math.min(width, height);
  const size = Math.max(11, unit * 0.034);
  const pad = size * 0.62;
  c.save();
  c.globalAlpha = alpha;
  c.direction = rtl ? "rtl" : "ltr";
  c.textBaseline = "middle";
  c.textAlign = "left";
  const bold = `600 ${size}px ${family}`;
  const plain = `400 ${size}px ${family}`;
  c.font = bold;
  const first = main ? c.measureText(main).width : 0;
  c.font = plain;
  const second = note ? c.measureText(note).width : 0;
  const gap = main && note ? size * 0.7 : 0;
  const most = Math.max(size * 3, room - unit * 0.08);
  const full = first + gap + second + pad * 2;
  const wide = Math.min(most, full);
  const high = size * 1.9;
  const left = corner === "start" ? unit * 0.04 : width - unit * 0.04 - wide;
  const top = height - unit * 0.04 - high;
  c.fillStyle = "rgba(31, 10, 13, 0.86)";
  c.fillRect(left, top, wide, high);
  c.translate(left, top + high / 2 + size * 0.04);
  c.scale(wide / full, 1);
  // The main words come first in the reading direction.
  const start = rtl ? full - pad - first : pad;
  c.font = bold;
  c.fillStyle = "#f6edea";
  if (main) c.fillText(main, start, 0);
  c.font = plain;
  c.fillStyle = "#ffb3a8";
  if (note) c.fillText(note, rtl ? pad : pad + first + gap, 0);
  c.restore();
}
