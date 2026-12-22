// Passes work from the home page to the editor. It waits in the browser's own
// storage for the moment between the two pages.
import type { Place } from "@/engine/geometry";
import { readKey, removeKey, writeKey } from "@/kit";

const key = "ghostframe.handover";
export type Handed = { files: File[] } | { samples: { file: string; day: string; place: Place }[] };

export const hand = (value: Handed): Promise<unknown> => writeKey(key, value);
export async function takeHanded(): Promise<Handed | undefined> {
  const value = await readKey<Handed>(key).catch(() => undefined);
  if (value) await removeKey(key).catch(() => undefined);
  return value;
}
