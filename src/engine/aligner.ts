// The page's side of the worker: hand it small copies of the photos, ask where
// one lies on another.
import type { Report } from "./align";
import type { Aligned, Order, Reply } from "./align.worker";
import type { Place, Size } from "./geometry";
import type { Light } from "./tone";

type Unnumbered<One> = One extends unknown ? Omit<One, "task"> : never;
type Task = Unnumbered<Order>;
type Waiting = { resolve: (value: Aligned | Light | null) => void; reject: (error: Error) => void; progress?: Report };

/** The longest side of the copy that is searched. */
const longest = 640;

export class Aligner {
  private worker: Worker | undefined;
  private waiting = new Map<number, Waiting>();
  private known = new Map<string, Promise<unknown>>();
  private last = 0;

  private ask(order: Task, transfer: Transferable[] = [], progress?: Report): Promise<Aligned | Light | null> {
    if (!this.worker) {
      this.worker = new Worker(new URL("./align.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        const task = this.waiting.get(data.task);
        if (!task) return;
        if ("progress" in data) return task.progress?.(data.progress, data.line);
        this.waiting.delete(data.task);
        if ("failed" in data) task.reject(new Error(data.failed));
        else task.resolve(data.done);
      };
      this.worker.onerror = () => this.close();
    }
    this.last += 1;
    const task = this.last;
    return new Promise((resolve, reject) => {
      this.waiting.set(task, { resolve, reject, progress });
      this.worker?.postMessage({ ...order, task }, transfer);
    });
  }

  /** Shows the worker a photo once. `size` is the size of the photo itself, not of this copy. */
  learn(key: string, image: CanvasImageSource, size: Size, quick = false): Promise<unknown> {
    const already = this.known.get(key);
    if (already) return already;
    const scale = Math.min(1, (quick ? 240 : longest) / Math.max(size.width, size.height));
    const width = Math.max(1, Math.round(size.width * scale));
    const height = Math.max(1, Math.round(size.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext("2d", { willReadFrequently: true });
    if (!c) return Promise.reject(new Error("No canvas"));
    c.imageSmoothingQuality = "high";
    c.drawImage(image, 0, 0, width, height);
    const { data } = c.getImageData(0, 0, width, height);
    canvas.width = 0;
    const learned = this.ask({ what: "learn", key, width, height, data, size: { width: size.width, height: size.height }, quick }, [data.buffer]);
    this.known.set(key, learned);
    learned.catch(() => this.known.delete(key));
    return learned;
  }
  forget(key: string): void {
    if (this.known.delete(key)) this.ask({ what: "forget", key }).catch(() => undefined);
  }
  /** Forgets all photos but these. Each of them takes a few megabytes. */
  only(...keys: string[]): void {
    for (const key of [...this.known.keys()]) if (!keys.includes(key)) this.forget(key);
  }

  /** "map" also returns everything that was tried; "quick" is for the live camera. */
  async align(first: string, second: string, how: "usual" | "quick" | "map" = "usual", progress?: Report): Promise<Aligned> {
    return (await this.ask({ what: "align", first, second, how }, [], progress)) as Aligned;
  }
  /** Finds the best placement close to one that somebody has chosen by hand. */
  async settle(first: string, second: string, place: Place, progress?: Report): Promise<Aligned> {
    return (await this.ask({ what: "settle", first, second, place }, [], progress)) as Aligned;
  }
  async light(first: string, second: string, place: Place): Promise<Light | null> {
    return (await this.ask({ what: "light", first, second, place })) as Light | null;
  }

  /** Stops at once. Whoever is still waiting for an answer gets an error. */
  close(): void {
    this.worker?.terminate();
    this.worker = undefined;
    const waiting = [...this.waiting.values()];
    this.waiting.clear();
    this.known.clear();
    for (const task of waiting) task.reject(new Error("The alignment stopped"));
  }
}
