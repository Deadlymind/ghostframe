"use client";
// What is made of the photos.
import { Clapperboard, Columns2, FileCode2, FileImage, Grid3x3, Image as ImageIcon, type LucideIcon, PencilRuler, Rows2, SquareSplitHorizontal, Images, RotateCcw } from "lucide-react";
import { useId } from "react";
import { type Border, cutOf, frameLimits, type Kind, kinds, type Layout, type Move, type Output, type Pixel, secondLimits, type Shape, shapes, sizes } from "@/engine/project";
import { sequence } from "@/engine/timeline";
import { t } from "@/i18n";
import { isCompared, sheetWidths } from "@/output/make";
import { secondsText } from "@/output/words";
import { Choice } from "@/ui/Choice";
import { Value } from "@/ui/Value";
import { useLocale } from "@/use-locale";
import type { Work } from "./useWork";

const kindIcons: Record<Kind, LucideIcon> = { page: FileCode2, video: Clapperboard, picture: SquareSplitHorizontal, sheet: Grid3x3, photos: Images };
const kindNames: Record<Kind, string> = { page: "Comparison page", video: "Video", picture: "Picture", sheet: "Contact sheet", photos: "Aligned photos" };
/** The same words on the button, in the menu and in the shortcuts. */
export const saveNames: Record<Kind, string> = { page: "Save page", video: "Save video", picture: "Save picture", sheet: "Save contact sheet", photos: "Save photos" };
const aboutKinds: Record<Kind, string> = {
  page: "One HTML file with a line to pull between two photos. It works offline.",
  video: "A time-lapse of all photos, or two photos turning into each other.",
  picture: "Before and after in one picture, or one photo on its own.",
  sheet: "All photos on one picture, as strips of film.",
  photos: "Every photo cut to the same frame, in one ZIP file.",
};
const shapeNames: Record<Shape, string> = { first: "As the first photo", "16:9": "16:9", "3:2": "3:2", "4:3": "4:3", "1:1": "1:1", "4:5": "4:5", "9:16": "9:16" };

type Props = { work: Work; levelling: boolean; onLevel: () => void };

/** Below this nobody sees a photo, in seconds. */
const glimpse = 0.1;

export function OutputPanel({ work, levelling, onLevel }: Props) {
  const language = useLocale();
  const id = useId();
  const { project, change } = work;
  const { output, frame } = project;
  const set = (next: Partial<Output>, label?: string) => change((now) => ({ ...now, output: { ...now.output, ...next } }), label);
  const cut = (next: Partial<typeof frame>, label?: string) => change((now) => ({ ...now, frame: { ...now.frame, ...next } }), label);
  const several = project.photos.length > 1;
  const offered = kinds.filter((kind) => several || (kind !== "page" && kind !== "video"));
  const two = isCompared(project);
  const { common } = cutOf(project);
  const trimmed = frame.border === "trim";
  const [low, high] = trimmed ? frameLimits.trimmed : frameLimits.zoom;
  const room = !trimmed || frame.zoom > 1;
  /** How long a time-lapse shows each photo. */
  const turns = sequence(project.photos.length, output.back).length;
  const each = output.seconds / turns;
  return (
    <>
      <fieldset className="kinds">
        <legend className="unseen">What to save</legend>
        {offered.map((kind) => {
          const Icon = kindIcons[kind];
          return (
            <label key={kind}>
              <input type="radio" name={`${id}-kind`} checked={output.kind === kind} onChange={() => set({ kind })} />
              <Icon size={21} strokeWidth={1.9} aria-hidden="true" />
              <span>
                <strong>{kindNames[kind]}</strong>
                <small>{aboutKinds[kind]}</small>
              </span>
            </label>
          );
        })}
      </fieldset>

      {output.kind === "video" && (
        <section className="group" aria-labelledby={`${id}-video`}>
          <h2 id={`${id}-video`}>Movement</h2>
          <Choice<Move>
            label="Movement"
            bare
            value={output.move}
            onChange={(move) => set({ move })}
            options={[
              { value: "steps", label: "Time-lapse" },
              { value: "wipe", label: "Wipe" },
              { value: "fade", label: "Fade" },
            ]}
          />
          <Value label={t("Duration")} value={output.seconds} min={secondLimits[0]} max={secondLimits[1]} from={1} to={24} step={0.5} digits={1} unit="s" onChange={(seconds) => set({ seconds }, "seconds")} />
          {output.move === "steps" &&
            (each < glimpse ? (
              <p className="aside warn">{t("Too short to see every photo. From {time} on, all of them are shown.", { time: secondsText(Math.ceil(turns * glimpse * 2) / 2, language) })}</p>
            ) : (
              <p className="aside">{t("Every photo is shown for {time}.", { time: secondsText(each, language) })}</p>
            ))}
          {output.move === "steps" && (
            <label className="check">
              <input type="checkbox" checked={output.soft} onChange={(event) => set({ soft: event.target.checked })} />
              <span>Blend between photos</span>
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={output.back} onChange={(event) => set({ back: event.target.checked })} />
            <span>There and back, for a loop without a jump</span>
          </label>
        </section>
      )}
      {output.kind === "picture" && several && (
        <section className="group" aria-labelledby={`${id}-layout`}>
          <h2 id={`${id}-layout`}>Layout</h2>
          <Choice<Layout>
            label="Layout"
            bare
            className="choice-two"
            value={output.layout}
            onChange={(layout) => set({ layout })}
            options={[
              { value: "side", label: "Side by side", icon: Columns2 },
              { value: "above", label: "Above each other", icon: Rows2 },
              { value: "split", label: "Cut by a line", icon: SquareSplitHorizontal },
              { value: "one", label: "This photo only", icon: ImageIcon },
            ]}
          />
        </section>
      )}
      {two && project.photos.length > 2 && <p className="aside">{t("The first photo is compared with the one you choose on the film.")}</p>}

      <section className="group" aria-labelledby={`${id}-frame`}>
        <h2 id={`${id}-frame`}>Frame</h2>
        <div className="field">
          <label htmlFor={`${id}-shape`}>Shape</label>
          <select id={`${id}-shape`} value={frame.shape} onChange={(event) => cut({ shape: event.target.value as Shape })}>
            {shapes.map((shape) => (
              <option key={shape} value={shape}>
                {shapeNames[shape]}
              </option>
            ))}
          </select>
        </div>
        <Choice<Border>
          label="Edges"
          value={frame.border}
          onChange={(border) => cut({ border })}
          options={[
            { value: "trim", label: "Cut off" },
            { value: "black", label: "Black" },
            { value: "white", label: "White" },
          ]}
        />
        {trimmed && !common && <p className="aside warn">These photos have no area in common, so their edges show. Line them up first.</p>}
        <Value label={t("Enlarge")} value={frame.zoom * 100} min={low * 100} max={high * 100} from={low * 100} to={300} step={1} unit="%" onChange={(value) => cut({ zoom: value / 100 }, "zoom")} />
        {room && (
          <>
            <Value label={t("Picture left or right")} value={frame.x * 100} min={-frameLimits.shift * 100} max={frameLimits.shift * 100} from={-30} to={30} step={0.1} digits={1} unit="%" onChange={(value) => cut({ x: value / 100 }, "cut x")} />
            <Value label={t("Picture up or down")} value={frame.y * 100} min={-frameLimits.shift * 100} max={frameLimits.shift * 100} from={-30} to={30} step={0.1} digits={1} unit="%" onChange={(value) => cut({ y: value / 100 }, "cut y")} />
          </>
        )}
        <Value label={t("Straighten")} value={frame.angle} min={-45} max={45} from={-15} to={15} step={0.05} digits={2} unit="°" onChange={(angle) => cut({ angle }, "level")} />
        <div className="group-row">
          <button type="button" className="btn small" aria-pressed={levelling} onClick={onLevel}>
            <PencilRuler size={16} strokeWidth={2} aria-hidden="true" />
            Draw along the horizon
          </button>
          <button type="button" className="btn small" disabled={frame.zoom === 1 && !frame.x && !frame.y && !frame.angle} onClick={() => cut({ zoom: 1, x: 0, y: 0, angle: 0 })}>
            <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
            Reset frame
          </button>
        </div>
      </section>

      <section className="group" aria-labelledby={`${id}-words`}>
        <h2 id={`${id}-words`}>Words in the picture</h2>
        <label className="check">
          <input type="checkbox" checked={output.words} onChange={(event) => set({ words: event.target.checked })} />
          <span>{two ? "Before and after labels" : "Labels"}</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={output.days} onChange={(event) => set({ days: event.target.checked })} />
          <span>Dates</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={output.count} onChange={(event) => set({ count: event.target.checked })} />
          <span>Days since the first photo</span>
        </label>
        {(output.days || output.count) && project.photos.some(({ day }) => !day) && <p className="aside">Some photos have no date. You can add it under “Line up”.</p>}
        <div className="field">
          <label htmlFor={`${id}-title`}>Title</label>
          <input id={`${id}-title`} type="text" maxLength={80} value={project.title} placeholder={t("Lined up photos")} onChange={(event) => change((now) => ({ ...now, title: event.target.value }), "title")} />
        </div>
      </section>

      <section className="group" aria-labelledby={`${id}-file`}>
        <h2 id={`${id}-file`}>File</h2>
        <div className="field">
          <label htmlFor={`${id}-size`}>{output.kind === "sheet" ? "Width" : "Shorter side"}</label>
          {output.kind === "sheet" ? (
            <select id={`${id}-size`} value={sheetWidths[output.size] === 3600 ? 1440 : output.size} onChange={(event) => set({ size: Number(event.target.value) as Pixel })}>
              {([720, 1080, 1440] as const).map((size) => (
                <option key={size} value={size}>
                  {t("{number} pixels", { number: sheetWidths[size] })}
                </option>
              ))}
            </select>
          ) : (
            <select id={`${id}-size`} value={output.size} onChange={(event) => set({ size: Number(event.target.value) as Pixel })}>
              {sizes.map((size) => (
                <option key={size} value={size}>
                  {size ? t("{number} pixels", { number: size }) : t("As the first photo")}
                </option>
              ))}
            </select>
          )}
        </div>
        {output.kind !== "video" && output.kind !== "page" && (
          <Choice<Output["file"]>
            label={t("Format")}
            value={output.file}
            onChange={(file) => set({ file })}
            options={[
              { value: "jpeg", label: "JPEG", icon: FileImage },
              { value: "png", label: "PNG", icon: FileImage },
            ]}
          />
        )}
      </section>
    </>
  );
}
