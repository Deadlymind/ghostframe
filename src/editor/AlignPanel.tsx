"use client";
// How well the chosen photo fits, and everything that moves it.
import { ChevronLeft, ChevronRight, Clapperboard, Images, Magnet, Pin, RotateCcw, ScanSearch, Square, Trash2 } from "lucide-react";
import { type CSSProperties, useId } from "react";
import { onto, type Place, still } from "@/engine/geometry";
import { changePhoto } from "@/engine/project";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Value } from "@/ui/Value";
import type { Work } from "./useWork";

/** The number everything turns around, as large as on the home page. */
export function Console({ work, onAdd, onResult }: { work: Work; onAdd: () => void; onResult: () => void }) {
  const language = useLocale();
  const { project, selected, busy, stateOf, measure, align, sample } = work;
  const photo = project.photos[selected];
  const state = stateOf(selected);
  const score = selected && measure && photo ? Math.round(measure(photo.place)) : null;
  const others = project.photos.length - 1;
  const waiting = project.photos.filter((_, index) => stateOf(index) === "waiting").length;
  const verdict = {
    first: others ? t("The first photo stays where it is. The others are lined up with it.") : t("This is the first photo. Add a second one of the same place."),
    placed: t("In place. This is its best match."),
    moved: t("The best match is somewhere else."),
    manual: t("Moved by hand."),
    waiting: t("Not lined up yet."),
    looking: t("Looking for its place."),
    unsure: t("Not sure. No position fits clearly better than all others. Move this photo by hand."),
  }[state];
  const percent = Math.round((busy?.done ?? 0) * 100);
  const aligning = busy?.what === "aligning";
  return (
    <div className="match-box" style={{ "--sharp": score ?? 0 } as CSSProperties}>
      <p className="match">
        <span>{selected ? "Match" : "Photos"}</span>
        <strong className="figures">{(selected ? score : project.photos.length)?.toLocaleString(language) ?? "?"}</strong>
      </p>
      <span className="match-rail" aria-hidden="true" />
      {/* A number that changes many times a second is for the eyes only. */}
      <p className="match-words" role="status" aria-live={busy ? "off" : "polite"}>
        {aligning ? t("Lining up: {percent} %", { percent }) : busy ? t("Opening photos: {percent} %", { percent }) : verdict}
      </p>
      {aligning ? (
        <button type="button" className="btn wide" onClick={align.stop}>
          <Square size={16} strokeWidth={2.4} aria-hidden="true" />
          Stop
        </button>
      ) : waiting > 0 ? (
        <button type="button" className="btn primary wide" disabled={!!busy} onClick={align.all}>
          <ScanSearch size={19} strokeWidth={2} aria-hidden="true" />
          {others > 1 ? "Line up all photos" : "Line up both photos"}
        </button>
      ) : others === 0 ? (
        <button type="button" className="btn primary wide" onClick={onAdd}>
          <Images size={19} strokeWidth={2} aria-hidden="true" />
          Add photos
        </button>
      ) : state === "moved" && photo ? (
        <button type="button" className="btn primary wide" onClick={() => photo.found && work.drop(photo.id, photo.found)}>
          <Magnet size={19} strokeWidth={2} aria-hidden="true" />
          Snap to the best match
        </button>
      ) : state === "unsure" ? null : (
        <button type="button" className="btn wide" onClick={onResult}>
          <Clapperboard size={19} strokeWidth={2} aria-hidden="true" />
          See the result
        </button>
      )}
      {/* Nobody came for the sample. */}
      {sample && others > 0 && !aligning && (
        <button type="button" className="btn wide" onClick={onAdd}>
          <Images size={19} strokeWidth={2} aria-hidden="true" />
          Use your own photos
        </button>
      )}
    </div>
  );
}

export function AlignPanel({ work }: { work: Work }) {
  useLocale();
  const id = useId();
  const { project, selected, stateOf, drop, change, move, remove, align, busy } = work;
  const photo = project.photos[selected];
  if (!photo) return null;
  const { place } = photo;
  const set = (next: Partial<Place>, label: string) => drop(photo.id, { ...place, ...next }, `${label} ${photo.id}`);
  /** Turning and resizing by number happens around the middle of the photo as it lies there. */
  const around = (next: Partial<Place>, label: string) => {
    const middle = onto(place, { x: 0, y: 0 });
    set({ ...next, x: middle.x, y: middle.y }, label);
  };
  const last = project.photos.length - 1;
  return (
    <>
      {selected > 0 && (
        <section className="group" aria-labelledby={`${id}-place`}>
          <h2 id={`${id}-place`}>Position</h2>
          <Value label={t("Left or right")} value={place.x * 100} min={-150} max={150} from={-30} to={30} step={0.05} digits={2} unit="%" onChange={(value) => set({ x: value / 100 }, "x")} />
          <Value label={t("Up or down")} value={place.y * 100} min={-150} max={150} from={-30} to={30} step={0.05} digits={2} unit="%" onChange={(value) => set({ y: value / 100 }, "y")} />
          <Value label={t("Turn")} value={place.angle} min={-180} max={180} from={-30} to={30} step={0.05} digits={2} unit="°" onChange={(value) => around({ angle: value }, "turn")} />
          <Value label={t("Size")} value={place.scale * 100} min={20} max={500} from={50} to={200} step={0.1} digits={1} unit="%" onChange={(value) => around({ scale: value / 100 }, "size")} />
          <div className="group-row">
            <button type="button" className="btn small" disabled={place.x === 0 && place.y === 0 && place.angle === 0 && place.scale === 1} onClick={() => drop(photo.id, still)}>
              <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
              Reset alignment
            </button>
            {stateOf(selected) !== "waiting" && (
              <button type="button" className="btn small" disabled={!!busy} onClick={() => align.one(photo.id)}>
                <ScanSearch size={16} strokeWidth={2} aria-hidden="true" />
                {photo.found || stateOf(selected) === "unsure" ? "Align again" : "Let it align itself"}
              </button>
            )}
          </div>
        </section>
      )}
      <section className="group" aria-labelledby={`${id}-photo`}>
        <h2 id={`${id}-photo`}>{selected ? t("Photo {number}", { number: selected + 1 }) : t("First photo")}</h2>
        <div className="field">
          <label htmlFor={`${id}-label`}>Label</label>
          <input
            id={`${id}-label`}
            type="text"
            maxLength={80}
            value={photo.label}
            placeholder={selected ? t("After") : t("Before")}
            onChange={(event) => change((now) => changePhoto(now, photo.id, { label: event.target.value }), `label ${photo.id}`)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-day`}>Date taken</label>
          <input id={`${id}-day`} type="date" min="1826-01-01" max="9999-12-31" value={photo.day} onChange={(event) => change((now) => changePhoto(now, photo.id, { day: event.target.value }), `day ${photo.id}`)} />
        </div>
        <p className="aside" data-user-content="">
          <span translate="no">{photo.name}</span>, {photo.width} × {photo.height}
        </p>
        <div className="group-row">
          {last > 0 && (
            <>
              <button type="button" className="btn small" disabled={selected === 0} onClick={() => move(photo.id, selected - 1)}>
                <ChevronLeft size={17} strokeWidth={2} aria-hidden="true" />
                Move earlier
              </button>
              <button type="button" className="btn small" disabled={selected === last} onClick={() => move(photo.id, selected + 1)}>
                Move later
                <ChevronRight size={17} strokeWidth={2} aria-hidden="true" />
              </button>
            </>
          )}
          {selected > 0 && (
            <button type="button" className="btn small" onClick={() => move(photo.id, 0)}>
              <Pin size={16} strokeWidth={2} aria-hidden="true" />
              Make it the first photo
            </button>
          )}
          <button type="button" className="btn small" onClick={() => remove(photo.id)}>
            <Trash2 size={16} strokeWidth={2} aria-hidden="true" />
            Remove
          </button>
        </div>
      </section>
      {project.photos.length > 1 && (
        <section className="group" aria-labelledby={`${id}-light`}>
          <h2 id={`${id}-light`}>Light</h2>
          <Value label={t("Same light as the first photo")} value={project.light * 100} min={0} max={100} step={1} unit="%" onChange={(value) => change((now) => ({ ...now, light: value / 100 }), "strength")} />
          <p className="aside">{plural(last, "Gives {count} photo the brightness and the white of the first one.", "Gives {count} photos the brightness and the white of the first one.")}</p>
        </section>
      )}
    </>
  );
}
