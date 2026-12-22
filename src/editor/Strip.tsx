"use client";
// The roll: every photo as it will be cut, in order, on one strip of film.
import { ArrowLeftRight, CalendarArrowUp, Camera, Check, CircleQuestionMark, Hand, Images, LoaderCircle, type LucideIcon, Pin, TriangleAlert } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, memo, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { print } from "@/engine/draw";
import { type Cut, clamp, type Size } from "@/engine/geometry";
import { cutOf, inOrder, most, type Photo, type Project, ratioOf } from "@/engine/project";
import type { Shelf } from "@/engine/shelf";
import { t } from "@/i18n";
import { nameOf, noteOf } from "@/output/make";
import { Film } from "@/ui/Film";
import { sharpen } from "@/ui/size";
import { useLocale } from "@/use-locale";
import type { State } from "./useWork";

const icons: Record<State, LucideIcon> = { first: Pin, placed: Check, moved: ArrowLeftRight, manual: Hand, unsure: TriangleAlert, waiting: CircleQuestionMark, looking: LoaderCircle };
const stateNames = (): Record<State, string> => ({ first: t("first photo"), placed: t("in place"), moved: t("moved"), manual: t("moved by hand"), unsure: t("not sure"), waiting: t("not lined up yet"), looking: t("being lined up") });

const Picture = memo(function Picture({ photo, cut, shelf, light, size }: { photo: Photo; cut: Cut; shelf: Shelf; light: number; size: Size }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current;
    const c = target?.getContext("2d");
    const image = shelf.small(photo.id, photo.light, light);
    if (!target || !c || !image) return;
    sharpen(target, size);
    print(c, cut, target.width, target.height, { image, size: photo, place: photo.place }, "#2a1214");
  }, [photo, cut, shelf, light, size]);
  // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas cannot take the focus, and the option around it has a name
  return <canvas ref={canvas} aria-hidden="true" style={{ width: size.width, height: size.height }} />;
});

type Props = {
  project: Project;
  shelf: Shelf;
  selected: number;
  /** The state of every photo, joined with commas, so that it is easy to compare. */
  states: string;
  /** How much of the current task is done, from 0 to 1. */
  done: number | null;
  /** The height of a frame on screen. */
  high: number;
  onSelect: (index: number) => void;
  onMove: (id: string, to: number) => void;
  onRemove: (id: string) => void;
  onSort: () => void;
  onAdd: () => void;
  onCamera: () => void;
};

export const Strip = memo(function Strip({ project, shelf, selected, states, done, high, onSelect, onMove, onRemove, onSort, onAdd, onCamera }: Props) {
  useLocale();
  const { photos } = project;
  const row = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; index: number } | null>(null);
  /** Where a frame that is being dragged would land. */
  const [drag, setDrag] = useState<{ index: number; by: number; to: number } | null>(null);
  const { cut } = useMemo(() => cutOf(project), [project]);
  const wide = Math.round(high * clamp(ratioOf(project), 0.6, 2));
  const size = useMemo<Size>(() => ({ width: wide, height: high }), [wide, high]);
  const state = states.split(",") as State[];

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new photo or size can move the chosen one out of view
  useEffect(() => {
    const frame = list.current?.children[selected];
    if (!row.current || !(frame instanceof HTMLElement)) return;
    // Where there is room, the buttons stay at the end and cover the film below them.
    const covered = more.current && getComputedStyle(more.current).position === "sticky" ? more.current.offsetWidth : 0;
    const wide = row.current.clientWidth - covered;
    const [left, right] = [frame.offsetLeft - 14, frame.offsetLeft + frame.offsetWidth + 14];
    if (left < row.current.scrollLeft) row.current.scrollLeft = left;
    else if (right > row.current.scrollLeft + wide) row.current.scrollLeft = right - wide;
  }, [selected, photos.length, size]);

  const go = (index: number) => {
    const next = clamp(index, 0, photos.length - 1);
    onSelect(next);
    const frame = list.current?.children[next];
    if (frame instanceof HTMLElement) frame.focus({ preventScroll: true });
  };
  const keys = (event: KeyboardEvent) => {
    const photo = photos[selected];
    // The film runs from left to right in every language.
    const way = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (way && event.altKey) {
      onMove(photo.id, selected + way);
      requestAnimationFrame(() => go(selected + way));
    } else if (way) go(selected + way);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(photos.length - 1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const step = size.width + 8;
  const release = () => {
    if (drag && drag.to !== drag.index) onMove(photos[drag.index].id, drag.to);
    press.current = null;
    setDrag(null);
  };
  /** The browser took the pointer away, which is no decision to move the photo. */
  const forgo = () => {
    press.current = null;
    setDrag(null);
  };
  const pull = (event: PointerEvent) => {
    if (!press.current) return;
    // Let go outside the frame, before the frame had caught the pointer.
    if (!event.buttons) return release();
    const by = event.clientX - press.current.x;
    if (!drag && Math.abs(by) < 6) return;
    const { index } = press.current;
    if (!drag) event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ index, by, to: clamp(index + Math.round(by / step), 0, photos.length - 1) });
  };
  /** The others make room for the frame that is being dragged. */
  const shift = (index: number): number => {
    if (!drag) return 0;
    if (index === drag.index) return drag.by;
    if (index > drag.index && index <= drag.to) return -step;
    if (index < drag.index && index >= drag.to) return step;
    return 0;
  };

  return (
    <Film className="strip" style={{ "--step": `${step}px`, "--high": `${high}px`, "--wide": `${wide}px` } as CSSProperties}>
      {done !== null && <span className="strip-done" style={{ transform: `scaleX(${done})` }} />}
      <div ref={row} className="strip-row" dir="ltr">
        <div ref={list} className="strip-frames" role="listbox" aria-label={t("Photos")} aria-orientation="horizontal" onKeyDown={keys} data-dragging={drag ? "" : undefined}>
          {photos.map((photo, index) => {
            const Icon = icons[state[index]] ?? Check;
            const note = noteOf(project, index);
            return (
              <div
                key={photo.id}
                role="option"
                className="strip-frame"
                tabIndex={index === selected ? 0 : -1}
                aria-selected={index === selected}
                aria-label={t("{number}: {name}, {state}", { number: index + 1, name: note, state: stateNames()[state[index]] ?? "" })}
                data-state={state[index]}
                data-held={drag?.index === index || undefined}
                style={shift(index) ? { transform: `translateX(${shift(index)}px)` } : undefined}
                onFocus={() => index !== selected && onSelect(index)}
                onKeyDown={(event) => {
                  if (event.key === "Delete" || event.key === "Backspace") {
                    event.preventDefault();
                    event.stopPropagation();
                    onRemove(photo.id);
                    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus({ preventScroll: true }));
                  }
                }}
                onPointerDown={(event) => {
                  if (event.button) return;
                  onSelect(index);
                  // On a touch screen a pull scrolls the film. There the panel has buttons to move a photo.
                  if (event.pointerType !== "touch") press.current = { x: event.clientX, index };
                }}
                onPointerMove={pull}
                onPointerUp={release}
                onPointerCancel={forgo}
              >
                <Picture photo={photo} cut={cut} shelf={shelf} light={index ? project.light : 0} size={size} />
                <span className="strip-words" data-user-content="" title={nameOf(project, index)}>
                  <Icon size={14} strokeWidth={2.4} aria-hidden="true" />
                  {/* A date in Arabic would come apart in a row that runs from left to right. */}
                  <span dir="auto">{note}</span>
                </span>
                {index === selected && (
                  <svg className="grease" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M20 4.5C48-3.5 90-1 98.5 30c6 40-10 67-48 68.5C12 100-3 78 1.5 45 4.5 15 28 1 64 4" />
                  </svg>
                )}
              </div>
            );
          })}
          <span className="strip-needle" aria-hidden="true" />
        </div>
        <div ref={more} className="strip-more">
          {photos.length < most ? (
            <button type="button" className="strip-button" onClick={onAdd}>
              <Images size={21} strokeWidth={1.9} aria-hidden="true" />
              <span>Add photos</span>
            </button>
          ) : (
            <p className="strip-full">This roll is full.</p>
          )}
          <button type="button" className="strip-button" onClick={onCamera}>
            <Camera size={21} strokeWidth={1.9} aria-hidden="true" />
            <span>Camera</span>
          </button>
          {!inOrder(project) && (
            <button type="button" className="strip-button" onClick={onSort}>
              <CalendarArrowUp size={21} strokeWidth={1.9} aria-hidden="true" />
              <span>Sort by date</span>
            </button>
          )}
        </div>
      </div>
    </Film>
  );
});
