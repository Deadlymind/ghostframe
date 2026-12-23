"use client";
// What comes out: one contact sheet drawn on the page, and five files to take away.
import { Images } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { print } from "@/engine/draw";
import { still } from "@/engine/geometry";
import { blank, cutOf, type Kind, type Project } from "@/engine/project";
import { contactSheet, looks, plan } from "@/engine/sheet";
import type { Shelf } from "@/engine/shelf";
import { t } from "@/i18n";
import { runCommand, save, toast } from "@/kit";
import { sceneOf } from "@/output/make";
import { letters, monthText, yearText } from "@/output/words";
import { useTypeface } from "@/ui/typeface";
import { useLocale } from "@/use-locale";
import { useNear } from "./near";
import { addressOfSample } from "./sample";

const files: { kind: Kind; name: string; about: string; button: string }[] = [
  { kind: "page", name: "Comparison page", about: "One file with a line to pull between two photos. It opens in every browser, offline too.", button: "Save page" },
  { kind: "video", name: "Video", about: "A time-lapse, a wipe or a fade, with soft or hard changes.", button: "Save video" },
  { kind: "picture", name: "Picture", about: "Before and after side by side, above each other, or cut by a line.", button: "Save picture" },
  { kind: "sheet", name: "Contact sheet", about: "The whole roll on one picture, with your words and dates.", button: "Save contact sheet" },
  { kind: "photos", name: "Aligned photos", about: "Every photo, cut to the part they all share, in one ZIP file.", button: "Save photos" },
];
const days = Array.from({ length: 12 }, (_, index) => `2024-${String(index + 1).padStart(2, "0")}-14`);
/** July. It gets the red circle, and it is what January is compared with. */
const chosen = 6;

/** The twelve photos of the year as a project. */
async function work(): Promise<{ project: Project; shelf: Shelf }> {
  const { Shelf } = await import("@/engine/shelf");
  const shelf = new Shelf(480);
  const photos = await Promise.all(
    days.map(async (day, index) => {
      const file = `year-${String(index + 1).padStart(2, "0")}`;
      const answer = await fetch(addressOfSample(file));
      if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
      const size = await shelf.restore(file, await answer.blob());
      return { id: file, name: `${file}.webp`, label: "", day, ...size, place: still, found: null, guess: null, seeking: false, light: null };
    }),
  );
  const project = blank();
  return { project: { ...project, photos, output: { ...project.output, words: true } }, shelf };
}
/** With the words of the language that is chosen now. */
const spoken = (project: Project, language: string): Project => ({ ...project, title: t("A year at the cabin"), photos: project.photos.map((photo) => ({ ...photo, label: monthText(photo.day, language) })) });

export function Outcome() {
  const language = useLocale();
  const typeface = useTypeface();
  const [root, near] = useNear<HTMLElement>("500px");
  const canvas = useRef<HTMLCanvasElement>(null);
  const stop = useRef<AbortController | null>(null);
  const loading = useRef<ReturnType<typeof work> | null>(null);
  const [ready, setReady] = useState<{ project: Project; shelf: Shelf } | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState<{ kind: Kind; done: number } | null>(null);

  /** Loads the photos once. After a failure, the next click tries again. */
  const load = useCallback(() => {
    loading.current ??= work().then(
      (made) => {
        setReady(made);
        setMissing(false);
        return made;
      },
      (error) => {
        loading.current = null;
        setMissing(true);
        throw error;
      },
    );
    return loading.current;
  }, []);
  useEffect(() => {
    if (near) load().catch(() => undefined);
  }, [near, load]);
  useEffect(() => () => stop.current?.abort(), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: letters can arrive late
  useEffect(() => {
    const target = canvas.current;
    const c = target?.getContext("2d");
    if (!target || !c || !ready) return;
    const project = spoken(ready.project, language);
    const sheet = plan(project.photos.length, 1.5, { width: 1500, title: true, notes: true, wanted: 1.12 });
    target.width = sheet.width;
    target.height = sheet.height;
    const { cut } = cutOf(project);
    const scene = sceneOf(project, () => undefined, false);
    void contactSheet(c, sheet, { title: `${project.title}, ${yearText(days[0], language)}`, words: scene.words, circled: chosen }, { ...looks.light, ...letters() }, (index, box) => {
      const photo = project.photos[index];
      const image = ready.shelf.view(photo.id);
      if (!image) return;
      c.save();
      c.translate(box.x, box.y);
      print(c, cut, box.width, box.height, { image, size: photo, place: photo.place }, scene.ground);
      c.restore();
    });
  }, [ready, language, typeface]);

  const make = async (kind: Kind) => {
    if (busy) return;
    const control = new AbortController();
    stop.current = control;
    setBusy({ kind, done: 0 });
    try {
      // Somebody may be faster than the photos.
      const { project, shelf } = await load();
      const { make: start } = await import("@/output/make");
      const { blob, name } = await start(kind, { project: spoken(project, language), shelf, selected: chosen, split: 0.5, signal: control.signal, report: (done) => setBusy({ kind, done }) });
      save(blob, name);
    } catch {
      if (!control.signal.aborted) toast.error(t("The file could not be made."), { description: t("Try again, or use another browser.") });
    } finally {
      if (!control.signal.aborted) setBusy(null);
    }
  };

  return (
    <section ref={root} className="outcome" aria-labelledby="outcome-title">
      <div className="outcome-head">
        <h2 id="outcome-title">Take it with you</h2>
        <p>{missing ? t("The sample photos did not load. Reload the page to try again.") : t("These files are made from the twelve photos above, right now and on your device. Save one and have a look.")}</p>
      </div>
      <canvas ref={canvas} className="outcome-sheet" width={1500} height={1340} role="img" aria-label="Contact sheet with twelve photos of the cabin, July circled in red" />
      <ul className="outcome-files">
        {files.map(({ kind, name, about, button }) => (
          <li key={kind}>
            <h3>{name}</h3>
            <p>{about}</p>
            <button type="button" className="btn" aria-disabled={!!busy && busy.kind !== kind} onClick={() => void make(kind)}>
              {busy?.kind === kind ? t("Making it: {percent} %", { percent: Math.round(busy.done * 100) }) : button}
            </button>
          </li>
        ))}
      </ul>
      <div className="outcome-start">
        <p className="outcome-call">Two photos are enough to start.</p>
        <button type="button" className="btn primary big" onClick={() => runCommand("add")}>
          <Images size={21} strokeWidth={2} aria-hidden="true" />
          Line up your own photos
        </button>
        <p>They are never uploaded. There is no account and no watermark.</p>
      </div>
    </section>
  );
}
