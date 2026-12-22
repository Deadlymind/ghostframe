"use client";
// What lies beside the enlarger: undo, the ways to look at two photos, the grid, the magnifier.
import { Blend, Eye, Grid3x3, Layers2, type LucideIcon, Maximize, Redo2, Search, Spline, SquaresExclude, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { type ReactNode, type RefObject, useId } from "react";
import { clamp, type Spot } from "@/engine/geometry";
import { t } from "@/i18n";
import { type Look, lookNames, looks } from "@/ui/looks";
import { useLocale } from "@/use-locale";
import { type View, wholeView, zoomLimits } from "./Stage";
import type { Work } from "./useWork";

/** How the table is set up. It belongs to the visitor, not to the project. */
export type Desk = { look: Look; opacity: number; grid: boolean; lens: boolean; view: View };
export const tidyDesk: Desk = { look: "inks", opacity: 0.42, grid: false, lens: false, view: wholeView };
export type SetDesk = (change: (desk: Desk) => Partial<Desk>) => void;

const lookIcons: Record<Look, LucideIcon> = { inks: Blend, lines: Spline, through: Layers2, difference: SquaresExclude, blink: Eye };
/** Closer to the ring, or further away from the picture. */
export function zoomed(view: View, factor: number, ring: Spot): View {
  const zoom = clamp(view.zoom * factor, ...zoomLimits);
  if (zoom <= 1) return { ...wholeView, zoom };
  return factor > 1 ? { zoom, x: ring.x, y: ring.y } : { ...view, zoom };
}

type Props = { work: Work; desk: Desk; setDesk: SetDesk; ring: RefObject<Spot>; table: boolean; children: ReactNode };

/** `table` is off while the finished picture is shown: then there is nothing to lay over each other. */
export function Tools({ work, desk, setDesk, ring, table, children }: Props) {
  const language = useLocale();
  const name = useId();
  const { doc, selected } = work;
  const why = selected ? undefined : t("For this you need a second photo. Choose it on the film.");
  return (
    <section className="tools" aria-label="Tools">
      {children}
      <div className="tools-pair">
        <button type="button" className="icon-button" aria-label="Undo" title="Undo" disabled={!doc.canUndo} onClick={doc.undo}>
          <Undo2 size={21} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <button type="button" className="icon-button" aria-label="Redo" title="Redo" disabled={!doc.canRedo} onClick={doc.redo}>
          <Redo2 size={21} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>
      {table && (
        <>
          <fieldset className="tools-looks" disabled={!selected} title={why}>
            <legend className="unseen">How to look at both photos</legend>
            {looks.map((look) => {
              const Icon = lookIcons[look];
              return (
                <label key={look} className="tool">
                  <input type="radio" name={name} checked={desk.look === look} onChange={() => setDesk(() => ({ look }))} />
                  <Icon size={21} strokeWidth={1.9} aria-hidden="true" />
                  <span>{lookNames[look]}</span>
                </label>
              );
            })}
          </fieldset>
          <button type="button" className="tool" aria-pressed={desk.grid} onClick={() => setDesk(({ grid }) => ({ grid: !grid }))}>
            <Grid3x3 size={21} strokeWidth={1.9} aria-hidden="true" />
            <span>Grid</span>
          </button>
          <button type="button" className="tool" aria-pressed={desk.lens} disabled={!selected} title={why} onClick={() => setDesk(({ lens }) => ({ lens: !lens }))}>
            <Search size={21} strokeWidth={1.9} aria-hidden="true" />
            <span>Magnifier</span>
          </button>
          <div className="tools-zoom">
            <button type="button" className="icon-button" aria-label="Zoom in" title="Zoom in" onClick={() => setDesk(({ view }) => ({ view: zoomed(view, 1.4, ring.current) }))}>
              <ZoomIn size={20} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <button type="button" className="icon-button tools-whole" aria-label="Show the whole picture" title="Show the whole picture" onClick={() => setDesk(() => ({ view: wholeView }))}>
              {desk.view.zoom === 1 ? <Maximize size={19} strokeWidth={1.9} aria-hidden="true" /> : <span className="figures">{Math.round(desk.view.zoom * 100).toLocaleString(language)}</span>}
            </button>
            <button type="button" className="icon-button" aria-label="Zoom out" title="Zoom out" onClick={() => setDesk(({ view }) => ({ view: zoomed(view, 1 / 1.4, ring.current) }))}>
              <ZoomOut size={20} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/** Lies on the picture itself, because it is about the photo that lies on top. */
export function Opacity({ desk, setDesk }: { desk: Desk; setDesk: SetDesk }) {
  return (
    <label className="stage-opacity" onPointerDown={(event) => event.stopPropagation()}>
      <span>Opacity</span>
      <input type="range" min={0} max={100} value={Math.round(desk.opacity * 100)} aria-valuetext={`${Math.round(desk.opacity * 100)} %`} onChange={(event) => setDesk(() => ({ opacity: event.target.valueAsNumber / 100 }))} />
    </label>
  );
}
