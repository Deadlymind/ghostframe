"use client";
// The finished thing, drawn by the same functions that make the file.
import { FileImage, Pause, Play } from "lucide-react";
import { type CSSProperties, type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { degrees, type Size } from "@/engine/geometry";
import type { Kind, Project } from "@/engine/project";
import { sheetOf, small } from "@/engine/shelf";
import { clock, momentOf, steps } from "@/engine/timeline";
import { t } from "@/i18n";
import { useCommands } from "@/kit";
import { comparedWith, drawOne, drawPair, drawSheet, drawVideo, drawWipe, sceneOf, sheetPlan, sizeOf } from "@/output/make";
import { sharpen, useSize } from "@/ui/size";
import { useTypeface } from "@/ui/typeface";
import { useLocale } from "@/use-locale";
import type { Work } from "./useWork";

type Props = {
  work: Work;
  /** Where the line between two photos is, from 0 to 1. */
  split: number;
  onSplit: (split: number) => void;
  /** Somebody is about to draw along the horizon. */
  levelling: boolean;
  /** The turn that makes the drawn line level, or nothing if it was not drawn. */
  onLevel: (turn?: number) => void;
  /** Which photo of the roll is being shown, for the needle on the film. */
  onMoment: (position?: number) => void;
  onStill: (progress: number) => void;
};
const abouts = (): Record<Kind, string> => ({ page: t("Preview of the comparison page"), video: t("Preview of the video"), picture: t("Preview of the picture"), sheet: t("Preview of the contact sheet"), photos: t("Preview of the aligned photo") });

export function Preview({ work, split, onSplit, levelling, onLevel, onMoment, onStill }: Props) {
  const language = useLocale();
  const typeface = useTypeface();
  const { shelf, selected } = work;
  // One photo on its own is easier to draw on.
  const project = useMemo<Project>(() => (levelling ? { ...work.project, output: { ...work.project.output, kind: "photos" } } : work.project), [work.project, levelling]);
  const { output, photos } = project;
  const { kind, layout, move, back, soft, seconds } = output;
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const room = useSize(area);
  const other = comparedWith(project, selected);
  const film = kind === "video";
  const wiping = photos.length > 1 && (kind === "page" || (kind === "picture" && layout === "split"));

  const at = useRef(0);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const seek = useCallback((next: number) => {
    at.current = next;
    setProgress(next);
  }, []);

  const size = useMemo<Size>(() => {
    const shape = sizeOf(project);
    const scale = Math.min(room.width / shape.width, room.height / shape.height);
    return { width: Math.floor(shape.width * scale), height: Math.floor(shape.height * scale) };
  }, [project, room]);
  // On a sheet with a whole roll the photos are small, and there are too many of them for large copies in another light.
  const tiny = kind === "sheet" && (sheetPlan(project, size.width).frames[0]?.width ?? 0) * window.devicePixelRatio < small;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another language brings other words, and letters can arrive late
  const scene = useMemo(
    () =>
      sceneOf(project, (index) => {
        const photo = photos[index];
        const light = index ? project.light : 0;
        const image = photo && (tiny ? shelf.small(photo.id, photo.light, light) : shelf.view(photo.id, photo.light, light));
        return image && { image, size: photo, place: photo.place };
      }),
    [project, photos, shelf, tiny, language, typeface],
  );

  useEffect(() => {
    const target = canvas.current;
    const c = target?.getContext("2d");
    if (!target || !c || size.width < 1) return;
    sharpen(target, size);
    const whole = { width: target.width, height: target.height };
    if (kind === "sheet") {
      // It is drawn photo by photo, so it is prepared out of sight.
      const plan = sheetPlan(project, whole.width);
      const paper = sheetOf(plan.width, plan.height);
      const pen = paper.getContext("2d");
      let active = true;
      if (pen) void drawSheet(pen, plan, scene).then(() => active && c.drawImage(paper, 0, 0, whole.width, whole.height));
      return () => {
        active = false;
      };
    }
    if (film) drawVideo(c, whole, scene, other, progress);
    else if (wiping) drawWipe(c, whole, scene, other, split);
    else if (kind === "picture" && layout !== "one" && photos.length > 1) drawPair(c, whole, scene, other, layout, split);
    else drawOne(c, whole, scene, selected);
  }, [size, scene, project, photos.length, kind, layout, film, wiping, other, selected, split, progress]);

  // A frame chosen on the film is where the video goes. A wipe is best looked at halfway.
  useEffect(() => {
    if (!film) return;
    setPlaying(false);
    seek(move === "steps" ? momentOf(selected, photos.length, back) : 0.5);
  }, [film, move, back, selected, photos.length, seek]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const step = (now: number) => {
      const next = at.current + (now - last) / 1000 / seconds;
      last = now;
      if (next >= 1 && !back) {
        seek(1);
        setPlaying(false);
        return;
      }
      seek(next % 1);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, seconds, back, seek]);
  const toggle = () => {
    if (!playing && at.current >= 1) seek(0);
    setPlaying(!playing);
  };
  useCommands([{ id: "play", title: playing ? t("Pause") : t("Play"), group: t("Output"), keys: "space", run: toggle, when: film }]);

  useEffect(() => {
    if (!film || move !== "steps") return onMoment();
    const { from, to, blend } = steps(progress, photos.length, soft, back);
    onMoment(from + (to - from) * blend);
  }, [film, move, soft, back, photos.length, progress, onMoment]);
  useEffect(() => () => onMoment(), [onMoment]);

  const time = clock(language);
  return (
    <div className="preview">
      <div ref={area} className="preview-area">
        <div className="preview-sheet" style={{ width: size.width, height: size.height }} data-kind={kind}>
          <canvas ref={canvas} role="img" aria-label={abouts()[kind]} />
          {wiping && (
            <div className="preview-wipe" dir="ltr" style={{ "--line": `${split * 100}%` } as CSSProperties}>
              <span aria-hidden="true" />
              <input type="range" min={0} max={100} step={0.5} value={split * 100} aria-label={t("Line between the photos")} aria-valuetext={`${Math.round(split * 100)} %`} onChange={(event) => onSplit(event.target.valueAsNumber / 100)} />
            </div>
          )}
          {levelling && <Level onLine={onLevel} />}
        </div>
      </div>
      {film && (
        // Time runs from left to right in every language, like the film below.
        <div className="transport" dir="ltr">
          <button type="button" className="icon-button" aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? <Pause size={22} strokeWidth={2} aria-hidden="true" /> : <Play size={22} strokeWidth={2} aria-hidden="true" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={progress}
            aria-label={t("Position in the video")}
            aria-valuetext={time(progress * seconds)}
            onChange={(event) => {
              setPlaying(false);
              seek(event.target.valueAsNumber);
            }}
          />
          <span className="figures" data-user-content="">
            {time(progress * seconds)} / {time(seconds)}
          </span>
          <button type="button" className="btn small transport-still" onClick={() => onStill(at.current)}>
            <FileImage size={18} strokeWidth={2} aria-hidden="true" />
            <span>Save frame as PNG</span>
          </button>
        </div>
      )}
      {levelling && (
        <div className="transport">
          <p role="status">Draw a line along something that should be level or upright.</p>
          <button type="button" className="btn small" onClick={() => onLevel()}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

/** A line drawn over the picture. Keyboards have the number field called Straighten. */
function Level({ onLine }: { onLine: (turn?: number) => void }) {
  const [line, setLine] = useState<[number, number, number, number] | null>(null);
  const spot = (event: PointerEvent): [number, number] => {
    const edge = event.currentTarget.getBoundingClientRect();
    return [event.clientX - edge.left, event.clientY - edge.top];
  };
  return (
    <svg
      className="preview-level"
      aria-hidden="true"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const [x, y] = spot(event);
        setLine([x, y, x, y]);
      }}
      onPointerMove={(event) => {
        const [x, y] = spot(event);
        setLine((before) => before && [before[0], before[1], x, y]);
      }}
      onPointerUp={() => {
        setLine(null);
        if (!line) return;
        const [dx, dy] = [line[2] - line[0], line[3] - line[1]];
        if (Math.hypot(dx, dy) < 24) return;
        // The nearest of level and upright, whichever way the line was drawn.
        const turn = degrees(Math.atan2(dy, dx));
        onLine(turn - Math.round(turn / 90) * 90);
      }}
      onPointerCancel={() => setLine(null)}
    >
      {line && <line x1={line[0]} y1={line[1]} x2={line[2]} y2={line[3]} />}
    </svg>
  );
}
