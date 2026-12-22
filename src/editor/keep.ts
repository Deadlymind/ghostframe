// Where the work in progress is kept on this device: the project under one key,
// and every photo once under its own, so that a small change does not write
// all photos again.
import { readKey, removeKey, writeKey } from "@/kit";

/** The project itself. Written by the kit's draft. */
export const projectKey = "ghostframe.project";
const listKey = "ghostframe.photos";
const photoKey = (id: string) => `ghostframe.photo.${id}`;

/** One task after the other: two at once would each write a list without the other's photos. */
let last: Promise<unknown> = Promise.resolve();
function queue<T>(task: () => Promise<T>): Promise<T> {
  const next = last.then(task);
  last = next.catch(() => undefined);
  return next;
}

const list = async (): Promise<string[]> => {
  const value = await readKey<unknown>(listKey);
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
};

/** Writes the photos that are not there yet. */
export const keepPhotos = (ids: string[], blob: (id: string) => Blob | undefined): Promise<void> =>
  queue(async () => {
    const kept = await list();
    const news = ids.filter((id) => !kept.includes(id));
    if (!news.length) return;
    // The list is written first. A photo without an entry could never be found and removed again.
    await writeKey(listKey, [...kept, ...news]);
    const stored = [...kept];
    try {
      for (const id of news) {
        const photo = blob(id);
        if (!photo) continue;
        await writeKey(photoKey(id), photo);
        stored.push(id);
      }
    } finally {
      // When the device is full, a photo that was not written must not look as if it were.
      if (stored.length < kept.length + news.length) await writeKey(listKey, stored);
    }
  });
export const keptPhoto = (id: string): Promise<Blob | undefined> => readKey<Blob>(photoKey(id));

/** Removes photos that no project needs any more. */
export const tidy = (needed: string[]): Promise<void> =>
  queue(async () => {
    const kept = await list();
    const old = kept.filter((id) => !needed.includes(id));
    if (!old.length) return;
    for (const id of old) await removeKey(photoKey(id));
    await writeKey(
      listKey,
      kept.filter((id) => needed.includes(id)),
    );
  });

/** How many photos are kept. */
export const countKept = async (): Promise<number> => (await list()).length;
/** Forgets everything. */
export async function clearWork(): Promise<void> {
  await tidy([]);
  await removeKey(listKey);
  await removeKey(projectKey);
}
