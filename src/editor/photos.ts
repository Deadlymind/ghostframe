// Where photos come from: files, the samples of this site, this device, or a project file.
import { still } from "@/engine/geometry";
import { blank, check, type Photo, type Project, removePhoto } from "@/engine/project";
import type { Shelf } from "@/engine/shelf";
import { pack, unpack } from "@/engine/zip";
import { addressOfSample, handHeld } from "@/home/sample";
import { keptPhoto } from "./keep";

const samplePrefix = "sample-";
export const sampleId = (file: string): string => samplePrefix + file;
const isSampleId = (id: string): boolean => id.startsWith(samplePrefix);
/** True while there is nothing of the visitor's own in the project. */
export const isSample = (project: Project): boolean => project.photos.length > 0 && project.photos.every(({ id }) => isSampleId(id));
export const ownIds = (project: Project): string[] => project.photos.map(({ id }) => id).filter((id) => !isSampleId(id));

async function sampleBlob(id: string): Promise<Blob> {
  const answer = await fetch(addressOfSample(id.slice(samplePrefix.length)));
  if (!answer.ok) throw new Error(`Sample ${id}: ${answer.status}`);
  return answer.blob();
}
/** A photo of a stored project, from this site or from this device. */
export const storedBlob = (id: string): Promise<Blob | undefined> => (isSampleId(id) ? sampleBlob(id) : keptPhoto(id));

export const newPhoto = (id: string, name: string, size: { width: number; height: number }, day = ""): Photo => ({ id, name, label: "", day, width: size.width, height: size.height, place: still, found: null, guess: null, seeking: false, light: null });

/** Photos of this site as a project. */
export async function samples(shelf: Shelf, list: readonly { file: string; day: string; more?: Partial<Photo> }[]): Promise<Project> {
  const photos = await Promise.all(
    list.map(async ({ file, day, more }) => {
      const id = sampleId(file);
      const blob = shelf.blob(id) ?? (await sampleBlob(id));
      const size = await shelf.restore(id, blob);
      return { ...newPhoto(id, `${file}.webp`, size, day), ...more };
    }),
  );
  return { ...blank(), photos };
}
/** What the editor opens with: six photos that are not lined up yet. */
export async function sampleRoll(shelf: Shelf): Promise<Project> {
  const project = await samples(
    shelf,
    handHeld.map(([file, day]) => ({ file, day })),
  );
  return { ...project, output: { ...project.output, kind: "video", days: true } };
}

/** `lost` are the names of photos that could not be found. */
type Brought = { project: Project; lost: string[] };
/** Puts the photos of a project on the shelf. Those that cannot be found are taken out of it. */
export async function bring(project: Project, shelf: Shelf, blob: (id: string) => Promise<Blob | undefined>): Promise<Brought> {
  const lost: string[] = [];
  for (const { id } of project.photos) {
    if (shelf.has(id)) continue;
    try {
      const data = await blob(id);
      if (data) await shelf.restore(id, data);
      else lost.push(id);
    } catch {
      lost.push(id);
    }
  }
  return { project: lost.reduce(removePhoto, project), lost: project.photos.filter(({ id }) => lost.includes(id)).map(({ name }) => name) };
}

const endings: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif" };
const typeOf = (ending: string): string => Object.keys(endings).find((type) => endings[type] === ending) ?? "image/jpeg";
export const projectEnding = "ghostframe";

/** A project file is a ZIP: the settings as text, and the photos as they are. */
export function packProject(project: Project, shelf: Shelf): Promise<Blob> {
  const photos = project.photos.flatMap(({ id }) => {
    const blob = shelf.blob(id);
    return blob ? [{ name: `photos/${id}.${endings[blob.type] ?? "jpg"}`, blob }] : [];
  });
  const settings = new Blob([JSON.stringify({ app: "ghostframe", version: 1, ...project }, null, 2)], { type: "application/json" });
  return pack([{ name: "project.json", blob: settings }, ...photos], "application/x-ghostframe");
}
/** Reads a project file, or throws. */
export async function unpackProject(file: Blob, shelf: Shelf): Promise<Brought> {
  const files = await unpack(file);
  const project = check(JSON.parse((await files.get("project.json")?.text()) ?? "null"));
  if (!project) throw new RangeError("No project in this file");
  const photos = new Map<string, Blob>();
  for (const [name, blob] of files) {
    const match = /^photos\/([\w-]+)\.(\w+)$/.exec(name);
    if (match) photos.set(match[1], new Blob([blob], { type: typeOf(match[2]) }));
  }
  const brought = await bring(project, shelf, async (id) => photos.get(id));
  if (!brought.project.photos.length) throw new RangeError("No photos in this file");
  return brought;
}
