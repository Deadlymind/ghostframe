"use client";
// Twelve photos from a tripod, as a film that can be pulled by hand.
import { Pause, Play, Video } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { type Layer, melt, type Pen, paper } from "@/engine/draw";
import { covering, type Size, still } from "@/engine/geometry";
import { steps } from "@/engine/timeline";
import { t } from "@/i18n";
import { fileName, save, toast, useCommands } from "@/kit";
import { monthText } from "@/output/words";
import { Film } from "@/ui/Film";
import { sharpen, useSize } from "@/ui/size";
import { useLocale } from "@/use-locale";
import { addressOfSample } from "./sample";
import { useNear } from "./near";

const photo: Size = { width: 1200, height: 800 };
const cut = covering(photo, 1.5);
const months = Array.from({ length: 12 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0");
  return { file: `year-${number}`, day: `2024-${number}-14` };
});
const seconds = 6;

/** December turns into January again, so the year can go round and round. */
const at = (progress: number) => {
  const { from, to, blend } = steps((progress * 12) / 13, 13, true, false);
  return { from: from % 12, to: to % 12, blend };
};

export function Year() {
  const language = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const frames = useRef<(HTMLImageElement | null)[]>([]);
  const stop = useRef<AbortController | null>(null);
  const size = useSize(canvas);
  const [root, near] = useNear<HTMLElement>();
  const [progress, setProgress] = useState(6.25 / 12);
  const [playing, setPlaying] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [making, setMaking] = useState<number | null>(null);

  const paint = useCallback((c: Pen, { width, height }: Size, moment: number) => {
    const layer = (index: number): Layer | undefined => {
      const image = frames.current[index];
      return image?.complete && image.naturalWidth ? { image, size: photo, place: still } : undefined;
    };
    const { from, to, blend } = at(moment);
    const one = layer(from);
    const two = layer(to) ?? one;
    if (one && two) melt(c, cut, width, height, one, two, blend, paper.trim);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: every photo that arrives and every new size needs a new drawing
  useEffect(() => {
    const target = canvas.current;
    const c = target?.getContext("2d");
    if (!target || !c || !size.width) return;
    sharpen(target, size);
    paint(c, target, progress);
  }, [paint, progress, size, loaded]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const passed = Math.max(0, now - last) / 1000;
      last = now;
      setProgress((before) => (before + passed / seconds) % 1);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  useEffect(() => () => stop.current?.abort(), []);

  const make = async () => {
    if (stop.current) return stop.current.abort();
    const control = new AbortController();
    stop.current = control;
    setPlaying(false);
    setMaking(0);
    try {
      await Promise.all(frames.current.map((image) => image?.decode()));
      const { makeVideo } = await import("@/engine/video");
      const { blob, ending } = await makeVideo({ ...photo, rate: 30, seconds }, (c, moment) => paint(c, photo, moment), { report: setMaking, signal: control.signal });
      save(blob, fileName(t("A year at the cabin"), ending));
    } catch (error) {
      if (!control.signal.aborted) toast.error(t("The video could not be made."), { description: t(error instanceof Error && error.name === "Error" ? error.message : "Try again, or use another browser.") });
    } finally {
      stop.current = null;
      setMaking(null);
    }
  };
  const play = () => setPlaying((before) => !before);
  const { from, to, blend } = at(progress);
  const shown = blend > 0.5 ? to : from;
  const keys = (event: KeyboardEvent) => {
    const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (event.key === " ") play();
    else if (way) setProgress(((shown + way + 12) % 12 + 0.25) / 12);
    else return;
    event.preventDefault();
    if (way) setPlaying(false);
  };
  useCommands([{ id: "year-play", title: playing ? t("Pause the year") : t("Play the year"), group: t("This page"), run: play }]);

  return (
    <section ref={root} className="year" aria-labelledby="year-title">
      <div className="year-words">
        <h2 id="year-title">Then let the year go by</h2>
        <p>Twelve photos of the same place, one a month. Pull the film to see the seasons change, or let it run.</p>
        <div className="year-actions">
          <button type="button" className="btn on-red" onClick={play}>
            {playing ? <Pause size={19} strokeWidth={2} aria-hidden="true" /> : <Play size={19} strokeWidth={2} aria-hidden="true" />}
            {playing ? "Pause" : "Play"}
          </button>
          <button type="button" className="btn on-red quiet" onClick={() => void make()}>
            <Video size={19} strokeWidth={2} aria-hidden="true" />
            {making === null ? "Save as video" : t("Stop at {percent} %", { percent: Math.round(making * 100) })}
          </button>
        </div>
        <p className="year-month" data-user-content="" aria-hidden="true">
          {monthText(months[shown].day, language)}
        </p>
      </div>
      <canvas ref={canvas} className="year-picture" role="img" aria-label={t("The cabin in {month}", { month: monthText(months[shown].day, language) })} />
      <Film className="year-film" style={{ "--at": `${(progress * 100).toFixed(2)}%` } as CSSProperties}>
        <div className="year-frames" dir="ltr">
          {months.map(({ file }, index) => (
            <img
              key={file}
              ref={(element) => {
                frames.current[index] = element;
              }}
              src={near ? addressOfSample(file) : undefined}
              alt=""
              width={photo.width}
              height={photo.height}
              data-shown={shown === index || undefined}
              onLoad={() => setLoaded((before) => before + 1)}
            />
          ))}
          <span className="year-needle" aria-hidden="true" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={progress}
            // The value is a name in the language of the page already.
            data-user-content=""
            aria-label={t("Month of the year")}
            aria-valuetext={monthText(months[shown].day, language)}
            onKeyDown={keys}
            onChange={(event) => {
              setPlaying(false);
              setProgress(Math.min(0.9999, Number(event.target.value)));
            }}
          />
        </div>
      </Film>
    </section>
  );
}
