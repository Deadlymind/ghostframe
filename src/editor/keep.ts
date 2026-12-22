// Where the work in progress is kept on this device: the project under one key,
// and every photo once under its own, so that a small change does not write
// all photos again.
import { asideOf, readKey, removeKeys, writeKey } from "@/kit";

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

/** Writes the photos that are not there yet. */
export const keepPhotos = (ids: string[], blob: (id: string) => Blob | undefined): Promise<void> =>
  queue(async () => {
    const kept = await list();
    const news = ids.filter((id) => !kept.some((one) => one.id === id)).map((id) => ({ id, at: Date.now() }));
    if (!news.length) return;
    // The list is written first. A photo without an entry could never be found and removed again.
    await writeKey(listKey, [...kept, ...news]);
    const stored = [...kept];
    try {
      for (const one of news) {
        const photo = blob(one.id);
        if (!photo) continue;
        await writeKey(photoKey(one.id), photo);
        stored.push(one);
      }
    } finally {
      // When the device is full, a photo that was not written must not look as if it were.
      if (stored.length < kept.length + news.length) await writeKey(listKey, stored);
    }
  });
export const keptPhoto = (id: string): Promise<Blob | undefined> => readKey<Blob>(photoKey(id));

/** The project of another tab that was put aside, or undefined. */
export const asideProject = async (): Promise<unknown> => (await readKey<{ value?: unknown }>(asideKey))?.value;

/** Removes photos that no project needs any more. */
export const tidy = (needed: string[]): Promise<void> =>
  queue(async () => {
    const kept = await list();
    const old = kept.filter(({ id, at }) => !needed.includes(id) && Date.now() - at > young);
    if (!old.length) return;
    await removeKeys(old.map(({ id }) => photoKey(id)));
    await writeKey(
      listKey,
      kept.filter((one) => !old.includes(one)),
    );
  });

/** How many photos are kept. */
export const countKept = async (): Promise<number> => (await list()).length;
/** Forgets everything at once: the project, the version that another tab put aside, and all photos. */
export const clearWork = (): Promise<void> => queue(async () => removeKeys([projectKey, asideKey, listKey, ...(await list()).map(({ id }) => photoKey(id))]));
