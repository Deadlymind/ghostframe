// Does the searching away from the page, so that nothing stutters.
import { align, everything, type Match, nearby, search, settle, type Study, study, type Tried } from "./align";
import { luma } from "./features";
import type { Place, Size } from "./geometry";
import { type Light, matchLight, type Pixels } from "./tone";

export type Order =
  | { task: number; what: "learn"; key: string; width: number; height: number; data: Uint8ClampedArray<ArrayBuffer>; size: Size; quick: boolean }
  | { task: number; what: "align"; first: string; second: string; how: "usual" | "quick" | "map" }
  | { task: number; what: "settle"; first: string; second: string; place: Place }
  | { task: number; what: "light"; first: string; second: string; place: Place }
  | { task: number; what: "forget"; key: string };
export type Aligned = { match: Match; tried?: Tried };
export type Reply = { task: number; progress: number; line?: number[] } | { task: number; done: Aligned | Light | null } | { task: number; failed: string };

type Known = { study: Study; pixels: Pixels; size: Size };
const known = new Map<string, Known>();
const send = (reply: Reply) => self.postMessage(reply);

const get = (key: string): Known => {
  const found = known.get(key);
  if (!found) throw new Error(`Nothing is known about ${key}`);
  return found;
};

function obey(order: Order): Aligned | Light | null {
  if (order.what === "forget") {
    known.delete(order.key);
    return null;
  }
  if (order.what === "learn") {
    const { width, height, data, size } = order;
    known.set(order.key, { study: study(luma(data, width, height), size, order.quick ? 2 : undefined), pixels: { width, height, data }, size });
    return null;
  }
  const first = get(order.first);
  const second = get(order.second);
  if (order.what === "light") return matchLight(first.pixels, first.size, second.pixels, second.size, order.place);
  let last = 0;
  const report = (done: number) => {
    const now = performance.now();
    if (now - last < 40 && done < 1) return;
    last = now;
    send({ task: order.task, progress: done });
  };
  if (order.what === "settle") return { match: settle(first.study, second.study, order.place, report) };
  if (order.how === "map") return search(first.study, second.study, everything, (done, line) => send({ task: order.task, progress: done, line }));
  if (order.how === "quick") return { match: search(first.study, second.study, nearby).match };
  return { match: align(first.study, second.study, report) };
}

self.onmessage = ({ data }: MessageEvent<Order>) => {
  try {
    send({ task: data.task, done: obey(data) });
  } catch (error) {
    send({ task: data.task, failed: error instanceof Error ? error.message : String(error) });
  }
};
