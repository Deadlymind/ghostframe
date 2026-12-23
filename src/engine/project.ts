// A project: photos of one place, where each lies on the first one, and what
// should come out. The pictures themselves are kept elsewhere, so a project is
// small, and undoing a step means going back to an older copy of it.

import { sound } from "./exif";
import { clamp, type Cut, covering, inverse, joined, onto, type Place, sane, shared, type Size, still, upright } from "./geometry";
import type { Light } from "./tone";

export type Photo = Size & {
  id: string;
  /** The file it came from. */
  name: string;
  /** The words written on it. Empty means "Before" and "After" where two photos are compared. */
  label: string;
  /** 2024-07-14, or empty. */
  day: string;
  /** Where it lies on the first photo. */
  place: Place;
  /** Where the outlines fit best, once somebody has looked. */
  found: Place | null;
  /** The best of several places that fit about equally well. */
  guess: Place | null;
  /** Its place is to be looked for. This stays until there is an answer, also when the page closes in between. */
  seeking: boolean;
  /** What its light needs to be like the first photo's, once measured. */
  light: Light | null;
};

export const shapes = ["first", "16:9", "3:2", "4:3", "1:1", "4:5", "9:16"] as const;
export type Shape = (typeof shapes)[number];
export const sizes = [720, 1080, 1440, 2160, 0] as const;
/** Pixels on the shorter side. 0 keeps the pixels of the photos. */
export type Pixel = (typeof sizes)[number];
export const kinds = ["page", "video", "picture", "sheet", "photos"] as const;
export type Kind = (typeof kinds)[number];
export const moves = ["steps", "wipe", "fade"] as const;
export type Move = (typeof moves)[number];
export const layouts = ["split", "side", "above", "one"] as const;
export type Layout = (typeof layouts)[number];
const borders = ["trim", "black", "white"] as const;
export type Border = (typeof borders)[number];

/** How the picture is cut out: turned, enlarged and moved, the same for every photo. */
export type Frame = { shape: Shape; border: Border; zoom: number; x: number; y: number; angle: number };
export type Output = {
  kind: Kind;
  size: Pixel;
  move: Move;
  seconds: number;
  /** Photos melt into each other instead of jumping. */
  soft: boolean;
  /** Forwards, then backwards, so that it can repeat without a jump. */
  back: boolean;
  layout: Layout;
  file: "jpeg" | "png";
  /** What is written into the pictures. */
  words: boolean;
  days: boolean;
  count: boolean;
};
export type Project = {
  title: string;
  photos: Photo[];
  frame: Frame;
  output: Output;
  /** Give every photo the light of the first one, from 0 to 1. */
  light: number;
};

/** A roll of film. */
export const most = 36;
export const frameLimits = { zoom: [0.5, 4], trimmed: [1, 4], shift: 0.6 } as const;
export const secondLimits = [1, 60] as const;
/** A video of so many photos is this many seconds long, until somebody chooses otherwise. Half a second is enough to see one. */
export const lengthFor = (count: number): number => clamp(Math.round(count / 2), 6, secondLimits[1]);

export const blank = (): Project => ({
  title: "",
  photos: [],
  frame: { shape: "first", border: "trim", zoom: 1, x: 0, y: 0, angle: 0 },
  output: { kind: "page", size: 1080, move: "steps", seconds: lengthFor(0), soft: true, back: false, layout: "side", file: "jpeg", words: true, days: false, count: false },
  light: 0,
});

const nothing: Light = { red: 0, green: 0, blue: 0 };

const untouched = ({ x, y, scale, angle }: Place): boolean => x === 0 && y === 0 && scale === 1 && angle === 0;

/**
 * After the order changed: whichever photo is first now lies still, and the others
 * keep their position relative to it. `was` is the photo that was first before.
 */
function rebase(photos: Photo[], was?: string): Photo[] {
  const [first, ...others] = photos;
  if (!first) return photos;
  const { place, light, found } = first;
  const centred = untouched(place);
  if (centred && !light && !found && !first.guess && !first.seeking && (first.id === was || !was)) return photos;
  const stays: Photo = { ...first, place: still, found: null, guess: null, seeking: false, light: null };
  // Nobody knows yet where the new first photo lies, so nothing that was found is true for it.
  if (was && first.id !== was && !found && centred) {
    const again = others.some((photo) => photo.found || photo.guess || photo.seeking);
    return [stays, ...others.map((photo) => (again ? { ...photo, found: null, guess: null, seeking: true, light: null } : photo))];
  }
  const back = inverse(place);
  return [
    stays,
    ...others.map((photo) => {
      // The photo that was first is where the outlines of the new one were measured against.
      const old = photo.id === was;
      const own = old ? nothing : photo.light;
      const moved = (one: Place | null) => (one && found ? sane(joined(inverse(found), one)) : null);
      // Without a place of its own there is nothing to keep.
      const lost = !old && !photo.found && untouched(photo.place);
      return {
        ...photo,
        place: lost ? still : sane(joined(back, photo.place)),
        found: moved(old ? still : photo.found),
        guess: moved(photo.guess),
        light: own && light ? { red: own.red - light.red, green: own.green - light.green, blue: own.blue - light.blue } : null,
      };
    }),
  ];
}
const reorder = (project: Project, photos: Photo[]): Project => ({ ...project, photos: rebase(photos, project.photos[0]?.id) });

export const addPhotos = (project: Project, photos: Photo[]): Project => ({ ...project, photos: rebase([...project.photos, ...photos].slice(0, most)) });
export const removePhoto = (project: Project, id: string): Project =>
  reorder(
    project,
    project.photos.filter((photo) => photo.id !== id),
  );
export const changePhoto = (project: Project, id: string, change: Partial<Photo>): Project => ({ ...project, photos: project.photos.map((photo) => (photo.id === id ? { ...photo, ...change } : photo)) });

/** Has these photos looked for. */
export const seekPhotos = (project: Project, ids: readonly string[]): Project => ({ ...project, photos: project.photos.map((photo, index) => (index && ids.includes(photo.id) ? { ...photo, seeking: true } : photo)) });
/** Gives up on whatever has not been found yet. */
export const restPhotos = (project: Project): Project => (project.photos.some(({ seeking }) => seeking) ? { ...project, photos: project.photos.map((photo) => (photo.seeking ? { ...photo, seeking: false } : photo)) } : project);

export function movePhoto(project: Project, id: string, to: number): Project {
  const from = project.photos.findIndex((photo) => photo.id === id);
  const target = clamp(to, 0, project.photos.length - 1);
  if (from < 0 || from === target) return project;
  const photos = [...project.photos];
  const [photo] = photos.splice(from, 1);
  photos.splice(target, 0, photo);
  return reorder(project, photos);
}

/** Oldest first. Photos without a day stay where they are, behind the one before them. */
export function sortByDay(project: Project): Project {
  let last = "";
  const list = project.photos.map((photo, index) => {
    if (photo.day) last = photo.day;
    return { photo, index, day: photo.day || last };
  });
  list.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.index - b.index));
  if (list.every(({ index }, at) => index === at)) return project;
  return reorder(
    project,
    list.map(({ photo }) => photo),
  );
}
export const inOrder = (project: Project): boolean => sortByDay(project) === project;

/** With a single photo there is nothing to compare and nothing to move. */
export function usable(project: Project): Project {
  const { photos, output } = project;
  if (photos.length > 1) return project;
  const kind = output.kind === "page" || output.kind === "video" ? "picture" : output.kind;
  return { ...project, output: { ...output, kind, layout: "one" } };
}

export function ratioOf(project: Pick<Project, "photos" | "frame">): number {
  const [first] = project.photos;
  if (project.frame.shape === "first") return first ? first.width / first.height : 1.5;
  const [x, y] = project.frame.shape.split(":").map(Number);
  return x / y;
}

/** What is cut out of the scene, and whether every photo covers it. */
export function cutOf(project: Pick<Project, "photos" | "frame">): { cut: Cut; common: boolean } {
  const { photos, frame } = project;
  const ratio = ratioOf(project);
  const [first] = photos;
  if (!first) return { cut: { x: 0, y: 0, angle: 0, width: ratio / Math.hypot(ratio, 1), height: 1 / Math.hypot(ratio, 1) }, common: true };
  const trim = frame.border === "trim";
  const common = trim ? shared(photos.map((photo) => ({ size: photo, place: photo.place })), ratio, frame.angle) : null;
  const whole = common ?? covering(first, ratio, frame.angle);
  const [low, high] = trim ? frameLimits.trimmed : frameLimits.zoom;
  const zoom = clamp(frame.zoom, low, high);
  const width = whole.width / zoom;
  const height = whole.height / zoom;
  // Inside the area that all photos share, the cut may move only as far as there is something to see.
  const across = trim ? (whole.width - width) / 2 : frameLimits.shift;
  const down = trim ? (whole.height - height) / 2 : frameLimits.shift;
  const middle = onto({ x: whole.x, y: whole.y, scale: 1, angle: frame.angle }, { x: clamp(frame.x, -across, across), y: clamp(frame.y, -down, down) });
  return { cut: { ...middle, angle: frame.angle, width, height }, common: !trim || !!common };
}

/** The pixels of the finished picture. Videos need even numbers. */
export function dimensions(project: Pick<Project, "photos" | "frame">, size: Pixel, longest = 4096): Size {
  const ratio = ratioOf(project);
  const [first] = project.photos;
  let short: number = size;
  if (!short) {
    const { cut } = cutOf(project);
    // As many pixels as the first photo has in this area.
    const pixels = (first ? Math.hypot(first.width, first.height) : 1920) * Math.min(cut.width, cut.height);
    short = Math.max(240, pixels);
  }
  const long = short * Math.max(ratio, 1 / ratio);
  const scale = Math.min(1, longest / long);
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
  return ratio >= 1 ? { width: even(short * ratio), height: even(short) } : { width: even(short), height: even(short / ratio) };
}

// ---------------------------------------------------------------- checking

type Loose = Record<string, unknown>;
const loose = (value: unknown): Loose => (typeof value === "object" && value !== null ? (value as Loose) : {});
const number = (value: unknown, otherwise: number, low: number, high: number) => (typeof value === "number" && Number.isFinite(value) ? clamp(value, low, high) : otherwise);
const text = (value: unknown, longest: number) => (typeof value === "string" ? value.slice(0, longest) : "");
const one = <T extends string | number>(value: unknown, list: readonly T[], otherwise: T): T => (list.includes(value as T) ? (value as T) : otherwise);
const yes = (value: unknown, otherwise: boolean) => (typeof value === "boolean" ? value : otherwise);
const place = (value: unknown): Place => {
  const from = loose(value);
  return sane({ x: Number(from.x), y: Number(from.y), scale: typeof from.scale === "number" && from.scale > 0 ? from.scale : 1, angle: Number(from.angle) });
};
const light = (value: unknown): Light | null => {
  if (typeof value !== "object" || value === null) return null;
  const from = loose(value);
  return { red: number(from.red, 0, -2, 2), green: number(from.green, 0, -2, 2), blue: number(from.blue, 0, -2, 2) };
};

/** A project read from a file or from this device, with everything out of range put right. Null if it is none. */
export function check(value: unknown): Project | null {
  const from = loose(value);
  if (!Array.isArray(from.photos) || !from.photos.length) return null;
  const standard = blank();
  const seen = new Set<string>();
  const photos = from.photos.slice(0, most).flatMap((entry): Photo[] => {
    const photo = loose(entry);
    const id = text(photo.id, 64);
    const width = number(photo.width, 0, 0, 40_000);
    const height = number(photo.height, 0, 0, 40_000);
    if (!/^[\w-]+$/.test(id) || seen.has(id) || width < 1 || height < 1) return [];
    seen.add(id);
    return [{ id, name: text(photo.name, 200), label: text(photo.label, 80), day: sound(text(photo.day, 10)), width, height, place: place(photo.place), found: photo.found ? place(photo.found) : null, guess: photo.guess ? place(photo.guess) : null, seeking: photo.seeking === true, light: light(photo.light) }];
  });
  if (!photos.length) return null;
  const frame = loose(from.frame);
  const output = loose(from.output);
  return {
    title: text(from.title, 80),
    photos: rebase(photos),
    frame: {
      shape: one(frame.shape, shapes, standard.frame.shape),
      border: one(frame.border, borders, standard.frame.border),
      zoom: number(frame.zoom, 1, frameLimits.zoom[0], frameLimits.zoom[1]),
      x: number(frame.x, 0, -frameLimits.shift, frameLimits.shift),
      y: number(frame.y, 0, -frameLimits.shift, frameLimits.shift),
      angle: upright(number(frame.angle, 0, -180, 180)),
    },
    output: {
      kind: one(output.kind, kinds, standard.output.kind),
      size: one(output.size, sizes, standard.output.size),
      move: one(output.move, moves, standard.output.move),
      seconds: number(output.seconds, standard.output.seconds, secondLimits[0], secondLimits[1]),
      soft: yes(output.soft, standard.output.soft),
      back: yes(output.back, standard.output.back),
      layout: one(output.layout, layouts, standard.output.layout),
      file: one(output.file, ["jpeg", "png"] as const, standard.output.file),
      words: yes(output.words, standard.output.words),
      days: yes(output.days, standard.output.days),
      count: yes(output.count, standard.output.count),
    },
    light: number(from.light, 0, 0, 1),
  };
}
