// Where the work in progress is kept on this device: the project under one key,
// and every photo once under its own, so that a small change does not write
// all photos again.
import { readKey, removeKey, writeKey } from "@/kit";

/** The project itself. Written by the kit's draft. */
export const projectKey = "ghostframe.project";
const listKey = "ghostframe.photos";
const photoKey = (id: string) => `ghostframe.photo.${id}`;

const list = async (): Promise<string[]> => {
  const value = await readKey<unknown>(listKey);
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
};

/** Writes the photos that are not there yet. */
export async function keepPhotos(ids: string[], blob: (id: string) => Blob | undefined): Promise<void> {
  const kept = await list();
  const news = ids.filter((id) => !kept.includes(id));
  if (!news.length) return;
  // The list is written first. A photo without an entry could never be found and removed again.
  await writeKey(listKey, [...kept, ...news]);
  for (const id of news) {
    const photo = blob(id);
    if (photo) await writeKey(photoKey(id), photo);
  }
}
export const keptPhoto = (id: string): Promise<Blob | undefined> => readKey<Blob>(photoKey(id));

/** Removes photos that no project needs any more. */
export async function tidy(needed: string[]): Promise<void> {
  const kept = await list();
  const old = kept.filter((id) => !needed.includes(id));
  if (!old.length) return;
  for (const id of old) await removeKey(photoKey(id));
  await writeKey(
    listKey,
    kept.filter((id) => needed.includes(id)),
  );
}

/** How many photos are kept. */
export const countKept = async (): Promise<number> => (await list()).length;
/** Forgets everything. */
export async function clearWork(): Promise<void> {
  await tidy([]);
  await removeKey(listKey);
  await removeKey(projectKey);
}
