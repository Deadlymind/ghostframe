// Where the work in progress is kept on this device: the project under one key,
// and every photo once under its own, so that a small change does not write
// all photos again.
import { asideOf, readKey, removeKeys, writeKeys } from "@/kit";

/** The project itself. Written by the kit's draft. */
export const projectKey = "ghostframe.project";
/** When two tabs both changed the project, the kit puts the older one here. */
const asideKey = asideOf(projectKey);
const listKey = "ghostframe.photos";
const photoKey = (id: string) => `ghostframe.photo.${id}`;

/** Which photos are kept, and since when. */
type Entry = { id: string; at: number };
/** A photo is written a moment before the project that needs it, and another tab may be between the two. */
const young = 60_000;

let last: Promise<unknown> = Promise.resolve();
/** One task after the other, also between tabs: at once, each would write a list without the other's photos. */
function queue(task: () => Promise<void>): Promise<void> {
  const next = last.then(async () => {
    if (navigator.locks) await navigator.locks.request(listKey, task);
    else await task();
  });
  last = next.catch(() => undefined);
  return next;
}

const list = async (): Promise<Entry[]> => {
  const value = await readKey<unknown>(listKey);
  return Array.isArray(value) ? value.filter((one): one is Entry => typeof one?.id === "string") : [];
};

export const keptPhoto = (id: string): Promise<Blob | undefined> => readKey<Blob>(photoKey(id));
/** Photos that this page has seen in the store. */
const seen = new Set<string>();

/**
 * Writes the photos that are not there yet. Each one goes in together with its entry in the
 * list, so there is never one without the other, whenever the page closes or the device is full.
 */
export const keepPhotos = (ids: string[], blob: (id: string) => Blob | undefined): Promise<void> =>
  queue(async () => {
    let kept = await list();
    for (const id of ids) {
      // An earlier version could leave an entry without its photo.
      if (kept.some((one) => one.id === id) && (seen.has(id) || (await keptPhoto(id)))) {
        seen.add(id);
        continue;
      }
      const photo = blob(id);
      if (!photo) continue;
      const next = [...kept.filter((one) => one.id !== id), { id, at: Date.now() }];
      await writeKeys([
        [photoKey(id), photo],
        [listKey, next],
      ]);
      kept = next;
      seen.add(id);
    }
  });

/** The project of another tab that was put aside, or undefined. */
export const asideProject = async (): Promise<unknown> => (await readKey<{ value?: unknown }>(asideKey))?.value;

/** Removes photos that no project needs any more. */
export const tidy = (needed: string[]): Promise<void> =>
  queue(async () => {
    const kept = await list();
    const old = kept.filter(({ id, at }) => !needed.includes(id) && Date.now() - at > young);
    if (!old.length) return;
    await writeKeys([...old.map(({ id }) => [photoKey(id), undefined] as const), [listKey, kept.filter((one) => !old.includes(one))]]);
    for (const { id } of old) seen.delete(id);
  });

/** How many photos are kept. */
export const countKept = async (): Promise<number> => (await list()).length;
/** Forgets everything at once: the project, the version that another tab put aside, and all photos. */
export const clearWork = (): Promise<void> => queue(async () => removeKeys([projectKey, asideKey, listKey, ...(await list()).map(({ id }) => photoKey(id))]));
