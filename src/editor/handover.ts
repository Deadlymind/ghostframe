// Passes work from the home page to the editor. It waits in the browser's own
// storage until the editor has it in its own place.
import type { Place } from "@/engine/geometry";
import { readKey, removeKeys, writeKey, writeKeys } from "@/kit";

const key = "ghostframe.handover";
const triesKey = "ghostframe.handover.tries";
type Handed = { files: File[] } | { samples: { file: string; day: string; place: Place }[] };

export const hand = (value: Handed): Promise<unknown> =>
  writeKeys([
    [key, value],
    [triesKey, undefined],
  ]);
/** Until the photos are kept elsewhere, this is the only copy, so it stays when somebody reloads the page. */
export async function handed(): Promise<Handed | undefined> {
  try {
    const value = await readKey<Handed>(key);
    if (!value) return undefined;
    const tries = (await readKey<number>(triesKey)) ?? 0;
    // Photos that make the browser give up must not do so on every visit.
    if (tries > 1) await arrived();
    else await writeKey(triesKey, tries + 1);
    return tries > 1 ? undefined : value;
  } catch {
    return undefined;
  }
}
export const arrived = (): Promise<void> => removeKeys([key, triesKey]).catch(() => undefined);
