// Makes the files. The preview in the editor draws with the same functions.
import { burn, type Layer, type Letters, melt, type Pen, paper, print, type Words, wipe } from "@/engine/draw";
import { type Cut, clamp, type Size } from "@/engine/geometry";
import { comparisonPage } from "@/engine/page";
import { cutOf, dimensions, type Kind, type Pixel, type Project } from "@/engine/project";
import { contactSheet, looks, type Plan, plan } from "@/engine/sheet";
import { PhotoError, type Shelf, sheetOf, toBlob } from "@/engine/shelf";
import { steps, sway } from "@/engine/timeline";
import { makeVideo, type Work } from "@/engine/video";
import { pack } from "@/engine/zip";
import { locale, rtl, t } from "@/i18n";
import { fileName } from "@/kit";
import { dayNote, dayText, letters, typeset, wordsFor } from "./words";

/** The photo that is compared with the first one. */
export const comparedWith = (project: Project, selected: number): number => (project.photos.length < 2 ? 0 : clamp(selected, 1, project.photos.length - 1));
/** Whether two photos stand next to each other as before and after. */
export const isCompared = ({ output, photos }: Project): boolean => photos.length > 1 && (output.kind === "page" || (output.kind === "picture" && output.layout !== "one") || (output.kind === "video" && output.move !== "steps"));

const penOf = (canvas: HTMLCanvasElement): Pen => {
  const c = canvas.getContext("2d");
  if (!c) throw new PhotoError("This device has no memory left for more pictures. Remove some and try again.");
  return c;
};

// ------------------------------------------------------------------ sizes

/** The gap between two photos in one picture. */
const gapOf = ({ width, height }: Size): number => Math.round(Math.min(width, height) * 0.012);
function pairOf(size: Size, layout: "split" | "side" | "above"): Size {
  if (layout === "split") return size;
  return layout === "side" ? { width: size.width * 2 + gapOf(size), height: size.height } : { width: size.width, height: size.height * 2 + gapOf(size) };
}
/** A contact sheet is measured by its width. */
export const sheetWidths: Record<Pixel, number> = { 720: 1800, 1080: 2600, 1440: 3600, 2160: 3600, 0: 3600 };
export function sheetPlan(project: Project, width = sheetWidths[project.output.size]): Plan {
  const { width: wide, height: high } = dimensions(project, project.output.size);
  const { words, days, count } = project.output;
  return plan(project.photos.length, wide / high, { width, title: !!project.title.trim(), notes: words || days || count });
}
/** The pixels of one photo in the file. */
const photoSize = (project: Project): Size => dimensions(project, project.output.size, project.output.kind === "video" ? 3840 : 4096);
/** The pixels of the whole file. */
export function sizeOf(project: Project): Size {
  const { kind, layout } = project.output;
  if (kind === "sheet") {
    const { width, height } = sheetPlan(project);
    return { width, height };
  }
  const size = photoSize(project);
  return kind === "picture" && layout !== "one" && project.photos.length > 1 ? pairOf(size, layout) : size;
}

// ---------------------------------------------------------------- drawing

type Scene = { project: Project; cut: Cut; ground: string; layer: (index: number) => Layer | undefined; words: Words[]; letters: Letters };
/** Everything needed to draw, with the pictures from wherever the caller has them. */
export function sceneOf(project: Project, layer: Scene["layer"], compared = isCompared(project)): Scene {
  return { project, cut: cutOf(project).cut, ground: paper[project.frame.border], layer, words: project.photos.map((_, index) => wordsFor(project, index, compared)), letters: letters() };
}

/** One photo with its words. */
export function drawOne(c: Pen, { width, height }: Size, scene: Scene, index: number): void {
  const layer = scene.layer(index);
  if (!layer) return;
  print(c, scene.cut, width, height, layer, scene.ground);
  burn(c, width, height, scene.words[index], "start", scene.letters);
}

/** Two photos with a line between them. */
export function drawWipe(c: Pen, { width, height }: Size, scene: Scene, other: number, split: number): void {
  const before = scene.layer(0);
  const after = scene.layer(other);
  if (!before || !after) return;
  wipe(c, scene.cut, width, height, before, after, split, scene.ground);
  const room = Math.min(width, height) * 0.16;
  burn(c, width, height, scene.words[0], "start", scene.letters, clamp((split * width - room) / room), width * split);
  burn(c, width, height, scene.words[other], "end", scene.letters, clamp(((1 - split) * width - room) / room), width * (1 - split));
}

/** One photo turning into another. */
function drawMelt(c: Pen, { width, height }: Size, scene: Scene, from: number, to: number, blend: number): void {
  const one = scene.layer(from);
  const two = scene.layer(to);
  if (!one || !two) return;
  melt(c, scene.cut, width, height, one, two, blend, scene.ground);
  // Words change over in the middle, so two of them are never on top of each other.
  burn(c, width, height, scene.words[from], "start", scene.letters, clamp(1 - blend * 2.4));
  if (to !== from) burn(c, width, height, scene.words[to], "start", scene.letters, clamp(blend * 2.4 - 1.4));
}

/** The video at a moment from 0 to 1. */
export function drawVideo(c: Pen, size: Size, scene: Scene, other: number, progress: number): void {
  const { output, photos } = scene.project;
  if (output.move === "steps") {
    const { from, to, blend } = steps(progress, photos.length, output.soft, output.back);
    drawMelt(c, size, scene, from, to, blend);
  } else if (output.move === "fade") drawMelt(c, size, scene, 0, other, sway(progress, output.back));
  // The line moves from right to left, so the new photo comes in from the right.
  else drawWipe(c, size, scene, other, 1 - sway(progress, output.back));
}
/** The photos a moment of the video needs. */
function neededAt(project: Project, other: number, progress: number): number[] {
  if (project.output.move !== "steps") return [0, other];
  const { from, to } = steps(progress, project.photos.length, project.output.soft, project.output.back);
  return from === to ? [from] : [from, to];
}

/** Before and after in one picture: next to each other, above each other, or cut by a line. `size` is the whole picture. */
export function drawPair(c: Pen, whole: Size, scene: Scene, other: number, layout: "split" | "side" | "above", split: number): void {
  if (layout === "split") {
    drawWipe(c, whole, scene, other, split);
    return;
  }
  const ratio = scene.cut.width / scene.cut.height;
  const size = layout === "side" ? { width: whole.height * ratio, height: whole.height } : { width: whole.width, height: whole.width / ratio };
  c.fillStyle = "#fff";
  c.fillRect(0, 0, whole.width, whole.height);
  for (const [step, index] of [0, other].entries()) {
    c.save();
    // The second photo sits at the far edge, whatever rounding did to the gap.
    c.translate(layout === "side" ? step * (whole.width - size.width) : 0, layout === "above" ? step * (whole.height - size.height) : 0);
    drawOne(c, size, scene, index);
    c.restore();
  }
}

/** The contact sheet, with each photo asked for when it is its turn. */
export async function drawSheet(c: Pen, sheet: Plan, scene: Scene, before: (index: number, width: number) => void | Promise<void> = () => undefined): Promise<void> {
  const { project } = scene;
  const look = { ...looks[project.frame.border === "black" ? "dark" : "light"], ...scene.letters };
  await contactSheet(c, sheet, { title: project.title.trim(), words: scene.words }, look, async (index, box) => {
    await before(index, box.width);
    const layer = scene.layer(index);
    if (!layer) return;
    c.save();
    c.translate(box.x, box.y);
    print(c, scene.cut, box.width, box.height, layer, scene.ground);
    c.restore();
  });
}

// ----------------------------------------------------------------- making

export type Made = { blob: Blob; name: string };
export type Job = Work & { project: Project; shelf: Shelf; selected: number; split: number };

/** Large copies of the photos, only as large as the result needs them to be, and only while they are needed. */
async function gather({ project, shelf, signal }: Pick<Job, "project" | "shelf" | "signal">): Promise<{ scene: Scene; need: (list: number[], width: number) => Promise<void> }> {
  const layers = new Map<number, Layer>();
  const scene = sceneOf(project, (index) => layers.get(index));
  await typeset([project.title, ...scene.words.flatMap(({ main, note }) => [main, note])]);
  const need = async (list: number[], width: number) => {
    for (const index of layers.keys()) if (!list.includes(index)) layers.delete(index);
    for (const index of list) {
      const photo = project.photos[index];
      if (!photo || layers.has(index)) continue;
      const pixels = (width / scene.cut.width) * photo.place.scale * (Math.max(photo.width, photo.height) / Math.hypot(photo.width, photo.height));
      layers.set(index, { image: await shelf.full(photo.id, photo.light, index ? project.light : 0, Math.ceil(pixels * 1.15)), size: photo, place: photo.place });
      signal?.throwIfAborted();
    }
  };
  return { scene, need };
}
const titleOf = (project: Project): string => project.title.trim() || t("Lined up photos");

type Format = readonly [ending: string, type: "image/png" | "image/jpeg" | "text/html" | "video/mp4" | "application/zip"];
const formats: Partial<Record<Kind, Format>> = { page: ["html", "text/html"], video: ["mp4", "video/mp4"], photos: ["zip", "application/zip"] };
const pictures = { png: ["png", "image/png"], jpeg: ["jpg", "image/jpeg"] } as const;
/** The name and type of the file, before it exists. */
export function fileOf(project: Project): { name: string; type: string } {
  const [ending, type] = formats[project.output.kind] ?? pictures[project.output.file];
  return { name: fileName(titleOf(project), ending), type };
}

export async function make(kind: Kind, job: Job): Promise<Made> {
  const { shelf, selected, split, report, signal } = job;
  const project: Project = { ...job.project, output: { ...job.project.output, kind } };
  const { photos, output } = project;
  if (!photos.length) throw new PhotoError("Add a photo first.");
  const other = comparedWith(project, selected);
  const size = photoSize(project);
  const { scene, need } = await gather({ ...job, project });
  const { name, type } = fileOf(project);
  const [ending, picture] = pictures[output.file];

  try {
    if (kind === "page") {
      await need([0, other], size.width);
      const canvas = sheetOf(size.width, size.height);
      const c = penOf(canvas);
      const shot = (index: number) => {
        const layer = scene.layer(index);
        if (layer) print(c, scene.cut, size.width, size.height, layer, scene.ground);
        return canvas.toDataURL("image/jpeg", 0.9);
      };
      const words = (index: number, standard: string) => [scene.words[index].main || standard, scene.words[index].note].filter(Boolean).join(", ");
      const html = comparisonPage({
        title: titleOf(project),
        language: locale(),
        rtl: rtl(),
        ...size,
        before: shot(0),
        after: shot(other),
        words: { before: words(0, t("Before")), after: words(other, t("After")), line: t("Line between the photos") },
      });
      return { blob: new Blob([html], { type }), name };
    }

    if (kind === "video") {
      const film = await makeVideo(
        { ...size, rate: 30, seconds: output.seconds },
        async (c, progress) => {
          await need(neededAt(project, other, progress), size.width);
          drawVideo(c, size, scene, other, progress);
        },
        { report, signal },
      );
      return { blob: film.blob, name: fileName(titleOf(project), film.ending) };
    }

    if (kind === "photos") {
      const canvas = sheetOf(size.width, size.height);
      const c = penOf(canvas);
      const entries: { name: string; blob: Blob }[] = [];
      for (const [index, photo] of photos.entries()) {
        await need([index], size.width);
        drawOne(c, size, scene, index);
        const number = String(index + 1).padStart(String(photos.length).length, "0");
        entries.push({ name: fileName(`${number} ${photo.label || photo.day || photo.name.replace(/\.[a-z0-9]+$/i, "")}`, ending), blob: await toBlob(canvas, picture) });
        report?.((index + 1) / photos.length);
      }
      return { blob: await pack(entries), name };
    }

    if (kind === "sheet") {
      const sheet = sheetPlan(project);
      const canvas = sheetOf(sheet.width, sheet.height);
      await drawSheet(penOf(canvas), sheet, scene, async (index, width) => {
        report?.(index / photos.length);
        await need([index], width);
      });
      return { blob: await toBlob(canvas, picture), name };
    }

    const whole = sizeOf(project);
    const canvas = sheetOf(whole.width, whole.height);
    const c = penOf(canvas);
    if (output.layout === "one" || photos.length < 2) {
      await need([selected], size.width);
      drawOne(c, whole, scene, selected);
    } else {
      await need([0, other], size.width);
      drawPair(c, whole, scene, other, output.layout, split);
    }
    return { blob: await toBlob(canvas, picture), name };
  } finally {
    shelf.rest();
  }
}

/** One moment of the video as a picture. */
export async function makeStill(job: Omit<Job, "split">, progress: number): Promise<Made> {
  const project: Project = { ...job.project, output: { ...job.project.output, kind: "video" } };
  const size = photoSize(project);
  const other = comparedWith(project, job.selected);
  const { scene, need } = await gather({ ...job, project });
  try {
    await need(neededAt(project, other, progress), size.width);
    const canvas = sheetOf(size.width, size.height);
    drawVideo(penOf(canvas), size, scene, other, progress);
    return { blob: await toBlob(canvas, "image/png"), name: fileName(titleOf(project), "png") };
  } finally {
    job.shelf.rest();
  }
}

/** A few words about a photo for lists and screen readers. */
export const nameOf = (project: Project, index: number): string => {
  const photo = project.photos[index];
  return photo ? photo.label || dayText(photo.day) || photo.name || t("Photo {number}", { number: index + 1 }) : "";
};
/** The same in as few letters as possible, for below a small picture. */
export const noteOf = (project: Project, index: number): string => {
  const photo = project.photos[index];
  return photo?.label || dayNote(photo?.day ?? "", project.photos[index - 1]?.day) || nameOf(project, index);
};
