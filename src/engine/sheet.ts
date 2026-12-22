// A contact sheet: strips of film laid on photographic paper, all photos on one
// picture. The sizes are worked out first, without a canvas, so they can be tested.

import type { Words } from "./draw";
import type { Size } from "./geometry";

export type Box = { x: number; y: number; width: number; height: number };
export type Plan = Size & {
  columns: number;
  title: Box | null;
  strips: (Box & { holes: Box[] })[];
  frames: Box[];
  /** The line of words under each frame. */
  notes: Box[];
  unit: number;
};

/** Lays out `count` frames of a shape on a sheet of about this width. */
export function plan(count: number, ratio: number, { width = 2400, title = false, notes = true, wanted = 1.25 } = {}): Plan {
  const shape = (columns: number) => {
    const rows = Math.ceil(count / columns);
    const unit = width / (columns * 1.045 + 0.34);
    const frame = unit;
    const high = unit / ratio;
    const edge = Math.min(unit, high) * 0.15;
    const strip = high + edge * 2;
    const note = notes ? unit * 0.13 : unit * 0.03;
    const margin = unit * 0.14;
    const head = title ? unit * 0.26 : 0;
    const height = margin * 2 + head + rows * (strip + note) + (rows - 1) * unit * 0.05;
    return { columns, rows, unit, frame, high, edge, strip, note, margin, head, height };
  };
  const options = Array.from({ length: Math.min(count, 8) }, (_, index) => shape(index + 1));
  // The shape closest to a sheet of paper, without a lonely frame in the last row if it can be helped.
  const cost = ({ columns, rows, height }: ReturnType<typeof shape>) => Math.abs(Math.log(width / height / wanted)) + ((columns * rows - count) / columns) * 0.35;
  const best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  const { columns, rows, unit, frame, high, edge, strip, note, margin, head, height } = best;
  const step = frame * 1.045;
  const left = (width - (columns * step - frame * 0.045)) / 2;
  const strips: Plan["strips"] = [];
  const frames: Box[] = [];
  const lines: Box[] = [];
  for (let row = 0; row < rows; row += 1) {
    const here = Math.min(columns, count - row * columns);
    const top = margin + head + row * (strip + note + unit * 0.05);
    const long = here * step - frame * 0.045 + frame * 0.09;
    const start = left - frame * 0.045;
    const pitch = edge * 0.72;
    const holes: Box[] = [];
    const number = Math.floor((long - pitch * 0.4) / pitch);
    const lead = (long - (number - 1) * pitch - edge * 0.36) / 2;
    for (const y of [top + edge * 0.24, top + strip - edge * 0.24 - edge * 0.46]) {
      for (let index = 0; index < number; index += 1) holes.push({ x: start + lead + index * pitch, y, width: edge * 0.36, height: edge * 0.46 });
    }
    strips.push({ x: start, y: top, width: long, height: strip, holes });
    for (let column = 0; column < here; column += 1) {
      const x = left + column * step;
      frames.push({ x, y: top + edge, width: frame, height: high });
      lines.push({ x, y: top + strip, width: frame, height: note });
    }
  }
  return { width, height: Math.round(height), columns, title: title ? { x: left, y: margin * 0.8, width: columns * step, height: head } : null, strips, frames, notes: lines, unit };
}

export type Look = { family: string; rtl: boolean; paper: string; ink: string; film: string; faint: string; mark: string };
export const looks: Record<"light" | "dark", Omit<Look, "family" | "rtl">> = {
  light: { paper: "#f1efed", ink: "#2a0e10", film: "#170708", faint: "#7a5f5f", mark: "#c4221b" },
  dark: { paper: "#1f0a0d", ink: "#f6edea", film: "#0b0304", faint: "#d9a9a3", mark: "#ff4b3e" },
};

/**
 * Draws everything but the photos, then asks for each photo. `circled` gets the
 * red grease pencil that photographers mark the good ones with.
 */
export async function contactSheet(
  c: CanvasRenderingContext2D,
  sheet: Plan,
  content: { title: string; words: Words[]; circled?: number },
  look: Look,
  frame: (index: number, box: Box) => void | Promise<void>,
): Promise<void> {
  const { unit } = sheet;
  c.fillStyle = look.paper;
  c.fillRect(0, 0, sheet.width, sheet.height);
  c.direction = look.rtl ? "rtl" : "ltr";
  c.textAlign = look.rtl ? "right" : "left";
  const edge = (box: Box) => (look.rtl ? box.x + box.width : box.x);
  if (sheet.title && content.title) {
    c.fillStyle = look.ink;
    c.textBaseline = "alphabetic";
    c.font = `700 ${unit * 0.15}px ${look.family}`;
    c.fillText(content.title, edge(sheet.title), sheet.title.y + sheet.title.height * 0.62, sheet.title.width);
  }
  for (const strip of sheet.strips) {
    c.fillStyle = look.film;
    c.fillRect(strip.x, strip.y, strip.width, strip.height);
    c.fillStyle = look.paper;
    for (const hole of strip.holes) {
      c.beginPath();
      c.roundRect(hole.x, hole.y, hole.width, hole.height, hole.width * 0.28);
      c.fill();
    }
  }
  for (const [index, box] of sheet.frames.entries()) {
    await frame(index, box);
    const words = content.words[index];
    const line = sheet.notes[index];
    if (!words) continue;
    const size = unit * 0.056;
    c.textBaseline = "middle";
    const y = line.y + line.height * 0.52;
    c.font = `600 ${size}px ${look.family}`;
    c.fillStyle = look.ink;
    const first = words.main ? Math.min(line.width * 0.56, c.measureText(words.main).width) : 0;
    if (words.main) c.fillText(words.main, edge(line), y, line.width * 0.56);
    if (!words.note) continue;
    const gap = first ? size * 0.6 : 0;
    c.font = `400 ${size}px ${look.family}`;
    c.fillStyle = look.faint;
    c.fillText(words.note, look.rtl ? line.x + line.width - first - gap : line.x + first + gap, y, line.width - first - gap);
  }
  const box = content.circled === undefined ? undefined : sheet.frames[content.circled];
  if (box) grease(c, box, look.mark);
}

/** A quick circle by hand: it overshoots and does not quite close. */
function grease(c: CanvasRenderingContext2D, box: Box, mark: string): void {
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  c.save();
  c.strokeStyle = mark;
  c.lineWidth = Math.min(box.width, box.height) * 0.028;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  for (let step = 0; step <= 80; step += 1) {
    const turn = -2.2 + (step / 80) * Math.PI * 2.16;
    const wobble = 1 + 0.02 * Math.sin(turn * 3 + 1) + 0.028 * (step / 80);
    c.lineTo(x + Math.cos(turn) * box.width * 0.505 * wobble, y + Math.sin(turn) * box.height * 0.53 * wobble);
  }
  c.stroke();
  c.restore();
}
