// Makes the files. The preview in the editor draws with the same functions.
import { locale, rtl, t } from "@/i18n";
import { burn, type Layer, type Letters, melt, type Pen, paper, print, type Words, wipe } from "@/engine/draw";
import { type Cut, clamp, type Size } from "@/engine/geometry";
import { comparisonPage } from "@/engine/page";
import { cutOf, dimensions, type Kind, type Project } from "@/engine/project";
import { contactSheet, looks, plan } from "@/engine/sheet";
import { PhotoError, type Shelf, sheetOf, toBlob } from "@/engine/shelf";
import { steps, sway } from "@/engine/timeline";
import { makeVideo, type Work } from "@/engine/video";
import { pack } from "@/engine/zip";
import { fileName } from "@/kit";
import { dayText, letters, wordsFor } from "./words";

/** The photo that is compared with the first one. */
export const comparedWith = (project: Project, selected: number): number => (project.photos.length < 2 ? 0 : clamp(selected, 1, project.photos.length - 1));

const penOf = (canvas: HTMLCanvasElement): Pen => {
  const c = canvas.getContext("2d");
  if (!c) throw new PhotoError("This device has no memory left for more pictures. Remove some and try again.");
  return c;
};

export type Scene = { project: Project; cut: Cut; ground: string; layer: (index: number) => Layer | undefined; words: Words[]; letters: Letters };
/** Everything needed to draw, with the pictures from wherever the caller has them. */
export function sceneOf(project: Project, layer: Scene["layer"], compared: boolean): Scene {
  return { project, cut: cutOf(project).cut, ground: paper[project.frame.border], layer, words: project.photos.map((_, index) => wordsFor(project, index, compared)), letters: letters() };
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
export function drawMelt(c: Pen, { width, height }: Size, scene: Scene, from: number, to: number, blend: number): void {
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
export function neededAt(project: Project, other: number, progress: number): number[] {
  if (project.output.move !== "steps") return [0, other];
  const { from, to } = steps(progress, project.photos.length, project.output.soft, project.output.back);
  return from === to ? [from] : [from, to];
}

export type Made = { blob: Blob; name: string };
export type Job = Work & { project: Project; shelf: Shelf; selected: number; split: number };

export async function make(kind: Kind, { project, shelf, selected, split, report, signal }: Job): Promise<Made> {
  const { photos, output, frame } = project;
  const [first] = photos;
  if (!first) throw new PhotoError("Add a photo first.");
  const other = comparedWith(project, selected);
  const size = dimensions(project, output.size, kind === "video" ? 3840 : 4096);
  const title = project.title.trim() || t("Lined up photos");
  const compared = kind === "page" || (kind === "picture" && output.layout !== "one") || (kind === "video" && output.move !== "steps");

  // Large copies are only as large as the result needs them to be.
  const { cut } = cutOf(project);
  const layers = new Map<number, Layer>();
  const need = async (list: number[]) => {
    for (const index of layers.keys()) if (!list.includes(index)) layers.delete(index);
    for (const index of list) {
      const photo = photos[index];
      if (!photo || layers.has(index)) continue;
      const pixels = (size.width / cut.width) * photo.place.scale * (Math.max(photo.width, photo.height) / Math.hypot(photo.width, photo.height));
      layers.set(index, { image: await shelf.full(photo.id, photo.light, index ? project.light : 0, Math.ceil(pixels * 1.15)), size: photo, place: photo.place });
      signal?.throwIfAborted();
    }
  };
  const scene = sceneOf(project, (index) => layers.get(index), compared);
  const type = output.file === "png" ? "image/png" : "image/jpeg";
  const ending = output.file === "png" ? "png" : "jpg";

  try {
    if (kind === "page") {
      await need([0, other]);
      const canvas = sheetOf(size.width, size.height);
      const c = penOf(canvas);
      const shot = (index: number) => {
        const layer = layers.get(index);
        if (layer) print(c, cut, size.width, size.height, layer, scene.ground);
        return canvas.toDataURL("image/jpeg", 0.9);
      };
      const html = comparisonPage({
        title,
        language: locale(),
        rtl: rtl(),
        ...size,
        before: shot(0),
        after: shot(other),
        words: { before: [scene.words[0].main || t("Before"), scene.words[0].note].filter(Boolean).join(", "), after: [scene.words[other].main || t("After"), scene.words[other].note].filter(Boolean).join(", "), line: t("Line between the photos") },
      });
      return { blob: new Blob([html], { type: "text/html" }), name: fileName(title, "html") };
    }

    if (kind === "video") {
      const { blob, ending: film } = await makeVideo(
        { ...size, rate: 30, seconds: output.seconds },
        async (c, progress) => {
          await need(neededAt(project, other, progress));
          drawVideo(c, size, scene, other, progress);
        },
        { report, signal },
      );
      return { blob, name: fileName(title, film) };
    }

    if (kind === "picture") {
      if (output.layout === "one") {
        await need([selected]);
        const canvas = sheetOf(size.width, size.height);
        const layer = layers.get(selected);
        if (layer) print(penOf(canvas), cut, size.width, size.height, layer, scene.ground);
        burn(penOf(canvas), size.width, size.height, scene.words[selected], "start", scene.letters);
        return { blob: await toBlob(canvas, type), name: fileName(title, ending) };
      }
      await need([0, other]);
      const canvas = drawPair(size, scene, other, output.layout, split);
      return { blob: await toBlob(canvas, type), name: fileName(title, ending) };
    }

    if (kind === "photos") {
      const canvas = sheetOf(size.width, size.height);
      const c = penOf(canvas);
      const entries: { name: string; blob: Blob }[] = [];
      for (const [index, photo] of photos.entries()) {
        await need([index]);
        const layer = layers.get(index);
        if (layer) print(c, cut, size.width, size.height, layer, scene.ground);
        burn(c, size.width, size.height, scene.words[index], "start", scene.letters);
        const number = String(index + 1).padStart(String(photos.length).length, "0");
        entries.push({ name: fileName(`${number} ${photo.label || photo.day || photo.name.replace(/\.[a-z0-9]+$/i, "")}`, ending), blob: await toBlob(canvas, type) });
        report?.((index + 1) / photos.length);
      }
      return { blob: await pack(entries), name: fileName(title, "zip") };
    }

    const sheet = plan(photos.length, size.width / size.height, { width: output.size === 720 ? 1800 : output.size === 1080 ? 2600 : 3600, title: !!project.title.trim(), notes: output.words || output.days || output.count });
    const canvas = sheetOf(sheet.width, sheet.height);
    const c = penOf(canvas);
    const look = { ...looks[frame.border === "black" ? "dark" : "light"], ...scene.letters };
    await contactSheet(c, sheet, { title: project.title.trim(), words: scene.words }, look, async (index, box) => {
      const photo = photos[index];
      const pixels = (box.width / cut.width) * photo.place.scale * 1.15;
      const image = await shelf.full(photo.id, photo.light, index ? project.light : 0, Math.ceil(pixels));
      signal?.throwIfAborted();
      c.save();
      c.translate(box.x, box.y);
      print(c, cut, box.width, box.height, { image, size: photo, place: photo.place }, scene.ground);
      c.restore();
      report?.((index + 1) / photos.length);
    });
    return { blob: await toBlob(canvas, type), name: fileName(title, ending) };
  } finally {
    shelf.rest();
  }
}

/** Before and after in one picture: next to each other, above each other, or cut by a line. */
export function drawPair(size: Size, scene: Scene, other: number, layout: "split" | "side" | "above", split: number): HTMLCanvasElement {
  const gap = layout === "split" ? 0 : Math.round(Math.min(size.width, size.height) * 0.012);
  const canvas = sheetOf(size.width * (layout === "side" ? 2 : 1) + (layout === "side" ? gap : 0), size.height * (layout === "above" ? 2 : 1) + (layout === "above" ? gap : 0));
  const c = penOf(canvas);
  if (layout === "split") {
    drawWipe(c, size, scene, other, split);
    return canvas;
  }
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  for (const [step, index] of [0, other].entries()) {
    const layer = scene.layer(index);
    if (!layer) continue;
    c.save();
    c.translate(layout === "side" ? step * (size.width + gap) : 0, layout === "above" ? step * (size.height + gap) : 0);
    print(c, scene.cut, size.width, size.height, layer, scene.ground);
    burn(c, size.width, size.height, scene.words[index], "start", scene.letters);
    c.restore();
  }
  return canvas;
}

/** A few words about a photo for lists and screen readers. */
export const nameOf = (project: Project, index: number): string => {
  const photo = project.photos[index];
  return photo ? photo.label || dayText(photo.day) || photo.name || t("Photo {number}", { number: index + 1 }) : "";
};
