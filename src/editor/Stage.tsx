"use client";
// The enlarger table: the first photo, the chosen one on top of it, and the ring to move it by.
import { type CSSProperties, type MouseEvent, type PointerEvent, type RefObject, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Layer, Pen } from "@/engine/draw";
import { apart, clamp, corners, type Cut, half, inverse, onto, type Place, radians, type Size, type Spot, still } from "@/engine/geometry";
import { colour } from "@/engine/ink";
import { cutOf, type Photo } from "@/engine/project";
import { t } from "@/i18n";
import { isWriting } from "@/kit";
import { nameOf } from "@/output/make";
import { expose, needsInk } from "@/ui/looks";
import { nudge, useGrip } from "@/ui/grip";
import { RingMark } from "@/ui/Ring";
import { calm, inkOf, sharpen, useSize } from "@/ui/size";
import type { Desk, SetDesk } from "./Tools";
import type { Work } from "./useWork";

/** How the table is looked at: enlarged, and which point of the scene is in the middle. */
export type View = { zoom: number; x: number; y: number };
export const wholeView: View = { zoom: 1, x: 0, y: 0 };
export const zoomLimits = [0.5, 8] as const;

/** The part of the scene that fills the stage, with a little room around the first photo. */
function viewOf(size: Size, first: Size, { zoom, x, y }: View): Cut {
  const [hx, hy] = half(first);
  const room = size.width < 700 ? 16 : 32;
  const k = Math.max(1, Math.min((size.width - room) / (hx * 2), (size.height - room) / (hy * 2))) * zoom;
  return { x, y, angle: 0, width: size.width / k, height: size.height / k };
}
const lensPower = 4;

type Props = {
  work: Work;
  desk: Desk;
  setDesk: SetDesk;
  /** Where the ring is, for the zoom buttons. */
  centre: RefObject<Spot>;
};

export function Stage({ work, desk, setDesk, centre }: Props) {
  const { look, opacity, grid, lens, view } = desk;
  const setView = useCallback((change: (view: View) => View) => setDesk((before) => ({ view: change(before.view) })), [setDesk]);
  const { project, shelf, selected, best, hold, drop } = work;
  const hint = useId();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const pins = useRef(new Map<string, Spot>());
  /** What is drawn right now, which on the way to a new place is not where the photo will be. */
  const drawn = useRef<{ id: string; place: Place } | null>(null);
  const mine = useRef(false);
  const frame = useRef(0);
  const pan = useRef<{ id: number; from: View; x: number; y: number } | null>(null);
  const [pinned, setPinned] = useState(0);
  const [on, setOn] = useState(true);
  const [touching, setTouching] = useState(false);
  const [first] = project.photos;
  const second: Photo | undefined = selected ? project.photos[selected] : undefined;
  const seen = useMemo(() => viewOf(size, first, view), [size, first, view]);
  const { cut } = useMemo(() => cutOf(project), [project]);
  const pinOf = useCallback((id: string): Spot => pins.current.get(id) ?? { x: 0, y: 0 }, []);
  const showLens = lens || touching;
  const lensSize = size.width < 700 ? 124 : 176;

  const paint = useCallback(
    (place: Place) => {
      const target = canvas.current;
      const element = box.current;
      const c = target?.getContext("2d");
      const base = shelf.view(first.id);
      if (!target || !element || !c || !base || !size.width) return;
      const scale = sharpen(target, size);
      const ink = inkOf(element);
      const view = second && shelf.view(second.id, second.light, project.light);
      const layers: { first: Layer; second?: Layer } = { first: { image: base, size: first, place: still }, second: second && view ? { image: view, size: second, place } : undefined };
      const inked = (photo: Photo, hex: string, at: Place): Layer[] => {
        const image = shelf.ink(photo.id, { colour: colour(hex), light: ink.meet === "lighter", lines: look === "lines" });
        return image ? [{ image, size: photo, place: at }] : [];
      };
      const tray = second && needsInk(look) ? { key: "", layers: [...inked(first, ink.first, still), ...inked(second, ink.second, place)] } : null;
      const exposure = { look, ...layers, tray, opacity, on };
      expose(c, target, seen, exposure, element);

      // On colours the lines need an edge of their own. Where equal parts turn black, only pale ones can be seen.
      const pale = look === "difference" ? "#f6edea" : ink.first;
      const edge = tray ? null : look === "difference" ? "#0b0304" : ink.ground;
      const at = ({ x, y }: Spot): [number, number] => [((x - seen.x) / seen.width + 0.5) * size.width, ((y - seen.y) / seen.height + 0.5) * size.height];
      c.save();
      c.setTransform(scale, 0, 0, scale, 0, 0);
      const outline = (photo: Photo, where: Place, hex: string, alpha: number) => {
        c.beginPath();
        for (const spot of corners(photo, where)) c.lineTo(...at(spot));
        c.closePath();
        c.strokeStyle = hex;
        c.globalAlpha = alpha;
        c.lineWidth = 1.5;
        c.stroke();
      };
      outline(first, still, pale, 0.45);
      if (second) outline(second, place, ink.second, 0.9);
      c.globalAlpha = 1;
      guides(c, cut, at, pale, edge, grid);
      c.restore();

      const style = element.style;
      centre.current = second ? onto(place, pinOf(second.id)) : { x: 0, y: 0 };
      if (!second) return;
      const pin = pinOf(second.id);
      const [px, py] = at(centre.current);
      style.setProperty("--pin-x", `${px}px`);
      style.setProperty("--pin-y", `${py}px`);
      style.setProperty("--pin", `rotate(${place.angle}deg)`);
      if (best) {
        const [bx, by] = at(onto(best, pin));
        style.setProperty("--base-x", `${bx}px`);
        style.setProperty("--base-y", `${by}px`);
      }
      // The magnifier lies in the corner the ring is not in, so it never covers its own subject.
      const pane = glass.current;
      const g = pane?.getContext("2d");
      if (!pane || !g) return;
      pane.dataset.side = px > size.width / 2 ? "left" : "right";
      sharpen(pane, { width: lensSize, height: lensSize });
      const wide = (seen.width / size.width) * (lensSize / lensPower);
      expose(g, pane, { ...centre.current, angle: 0, width: wide, height: wide }, exposure, element);
      g.save();
      g.strokeStyle = ink.first;
      g.globalAlpha = 0.7;
      g.lineWidth = scale;
      g.beginPath();
      for (const [x1, y1, x2, y2] of [[0, 0.5, 0.42, 0.5], [0.58, 0.5, 1, 0.5], [0.5, 0, 0.5, 0.42], [0.5, 0.58, 0.5, 1]]) {
        g.moveTo(x1 * pane.width, y1 * pane.height);
        g.lineTo(x2 * pane.width, y2 * pane.height);
      }
      g.stroke();
      g.restore();
    },
    [shelf, first, second, project.light, size, seen, cut, look, opacity, on, grid, best, pinOf, centre, lensSize],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new pin or an opened magnifier needs a new drawing
  useEffect(() => {
    cancelAnimationFrame(frame.current);
    const place = second?.place ?? still;
    const before = drawn.current;
    const jump = !second || before?.id !== second.id || mine.current || calm() || apart(before.place, place) < 0.008;
    if (jump) {
      drawn.current = second ? { id: second.id, place } : null;
      mine.current = false;
      paint(place);
      return;
    }
    // Moved by the search, by undo or by a number: show the way.
    const { place: from, id } = before;
    const start = performance.now();
    const step = (now: number) => {
      const e = 1 - (1 - clamp((now - start) / 240)) ** 3;
      const between = { x: from.x + (place.x - from.x) * e, y: from.y + (place.y - from.y) * e, scale: from.scale + (place.scale - from.scale) * e, angle: from.angle + (place.angle - from.angle) * e };
      drawn.current = { id, place: between };
      paint(e < 1 ? between : place);
      if (e < 1) frame.current = requestAnimationFrame(step);
      else drawn.current = { id, place };
    };
    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [paint, second, pinned, showLens]);
  useEffect(() => {
    // The theme is a class on the root element.
    const observer = new MutationObserver(() => paint(drawn.current?.place ?? still));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [paint]);
  const blinking = look === "blink" && !!second;
  useEffect(() => {
    if (!blinking) return setOn(true);
    const timer = setInterval(() => setOn((before) => !before), 1000);
    return () => clearInterval(timer);
  }, [blinking]);

  // -------------------------------------------------------------- pointers

  const spotAt = useCallback(
    (x: number, y: number): Spot => {
      const edge = box.current?.getBoundingClientRect();
      return edge ? { x: seen.x + ((x - edge.left) / edge.width - 0.5) * seen.width, y: seen.y + ((y - edge.top) / edge.height - 0.5) * seen.height } : { x: 0, y: 0 };
    },
    [seen],
  );
  const held = useRef<Place>(still);
  const grip = useGrip({
    spot: spotAt,
    place: () => held.current,
    pivot: () => (second ? onto(held.current, pinOf(second.id)) : { x: 0, y: 0 }),
    begin: () => {
      held.current = second?.place ?? still;
    },
    change: (place) => {
      if (!second) return;
      mine.current = true;
      held.current = place;
      hold(second.id, place);
    },
    end: () => {
      setTouching(false);
      if (!second) return;
      mine.current = true;
      drop(second.id, held.current);
    },
  });
  const grab = (event: PointerEvent, part: "move" | "turn") => {
    event.stopPropagation();
    // The middle button, or a first photo that stays where it is: look around instead.
    if (event.button === 1 || !second) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      pan.current = { id: event.pointerId, from: view, x: event.clientX, y: event.clientY };
      return;
    }
    if (event.button > 1) return;
    if (event.pointerType === "touch") setTouching(true);
    if (!grip.held()) held.current = second.place;
    grip[part].onPointerDown(event);
    ring.current?.setAttribute("data-by-hand", "");
    ring.current?.focus({ preventScroll: true });
    if (event.pointerType !== "touch") event.preventDefault();
  };
  const follow = (event: PointerEvent) => {
    const start = pan.current;
    if (start?.id !== event.pointerId) return grip.move.onPointerMove(event);
    const k = seen.width / size.width;
    setView(({ zoom }) => ({ zoom, x: clamp(start.from.x - (event.clientX - start.x) * k, -1, 1), y: clamp(start.from.y - (event.clientY - start.y) * k, -1, 1) }));
  };
  const release = (event: PointerEvent) => {
    if (pan.current?.id === event.pointerId) pan.current = null;
    else grip.move.onPointerUp(event);
  };
  const pinHere = (event: MouseEvent) => {
    if (!second) return;
    const spot = onto(inverse(second.place), spotAt(event.clientX, event.clientY));
    const [hx, hy] = half(second);
    pins.current.set(second.id, { x: clamp(spot.x, -hx, hx), y: clamp(spot.y, -hy, hy) });
    setPinned((before) => before + 1);
  };

  // The wheel zooms with Ctrl held, as a pinch on a touchpad does, and looks around when zoomed in.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const turn = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const spot = spotAt(event.clientX, event.clientY);
        setView((before) => {
          const zoom = clamp(before.zoom * Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.004)), ...zoomLimits);
          const part = before.zoom / zoom;
          return { zoom, x: clamp(spot.x + (before.x - spot.x) * part, -1, 1), y: clamp(spot.y + (before.y - spot.y) * part, -1, 1) };
        });
      } else if (view.zoom > 1) {
        event.preventDefault();
        const k = seen.width / Math.max(1, size.width);
        setView((before) => ({ ...before, x: clamp(before.x + event.deltaX * k, -1, 1), y: clamp(before.y + event.deltaY * k, -1, 1) }));
      }
    };
    element.addEventListener("wheel", turn, { passive: false });
    return () => element.removeEventListener("wheel", turn);
  }, [spotAt, setView, view.zoom, seen, size]);

  // Arrow keys belong to the photo wherever the focus is, except in fields, sliders and lists.
  useEffect(() => {
    if (!second) return;
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isWriting(event.target) || document.querySelector("dialog:modal")) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, select, [role=listbox], [role=tablist]")) return;
      const next = nudge(event, second.place, onto(second.place, pinOf(second.id)), seen.width / Math.max(1, size.width));
      if (!next) return;
      event.preventDefault();
      mine.current = true;
      drop(second.id, next, `nudge ${second.id}`);
    };
    window.addEventListener("keydown", press, true);
    return () => window.removeEventListener("keydown", press, true);
  }, [second, drop, pinOf, seen, size]);

  return (
    <div
      ref={box}
      className="stage"
      data-still={!second || undefined}
      data-inks={needsInk(look) || undefined}
      onPointerDown={(event) => grab(event, "move")}
      onPointerMove={follow}
      onPointerUp={release}
      onPointerCancel={release}
      onDoubleClick={pinHere}
      style={{ "--lens": `${lensSize}px` } as CSSProperties}
    >
      <canvas ref={canvas} role="img" aria-label={second ? t("{second} on top of {first}", { second: nameOf(project, selected), first: nameOf(project, 0) }) : nameOf(project, 0)} />
      {second && (
        <>
          {best && (
            <div className="mark mark-first">
              <RingMark kind="first" />
            </div>
          )}
          <div
            ref={ring}
            className="mark mark-second"
            role="application"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: this is a control of its own, moved with the arrow keys
            tabIndex={0}
            aria-label={t("Move {name}", { name: nameOf(project, selected) })}
            aria-describedby={hint}
            onKeyDown={(event) => event.currentTarget.removeAttribute("data-by-hand")}
            onBlur={(event) => event.currentTarget.removeAttribute("data-by-hand")}
            onPointerDown={(event) => grab(event, "move")}
          >
            <RingMark kind="second" />
            <span className="mark-knob" onPointerDown={(event) => grab(event, "turn")} />
          </div>
          <p className="unseen" id={hint}>
            {t("Arrow keys move it, comma and full stop turn it, plus and minus change its size. With Shift the steps are larger.")}
          </p>
        </>
      )}
      {second && showLens && <canvas ref={glass} className="stage-lens" role="img" aria-label={t("Magnified point under the ring")} />}
    </div>
  );
}

/** The corners of what will be cut out, and on request a grid inside. `edge` is the colour around the lines, if they need one. */
function guides(c: Pen, cut: Cut, at: (spot: Spot) => [number, number], ink: string, edge: string | null, grid: boolean): void {
  const turn = radians(cut.angle);
  const point = (u: number, v: number): [number, number] => {
    const x = (u - 0.5) * cut.width;
    const y = (v - 0.5) * cut.height;
    return at({ x: cut.x + x * Math.cos(turn) - y * Math.sin(turn), y: cut.y + x * Math.sin(turn) + y * Math.cos(turn) });
  };
  c.strokeStyle = ink;
  if (grid) {
    for (let step = 1; step < 12; step += 1) {
      const part = step / 12;
      c.globalAlpha = step % 4 ? 0.22 : 0.7;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(...point(part, 0));
      c.lineTo(...point(part, 1));
      c.moveTo(...point(0, part));
      c.lineTo(...point(1, part));
      c.stroke();
    }
  }
  c.globalAlpha = 1;
  c.lineWidth = 3;
  const [ax, ay] = point(0, 0);
  const [bx, by] = point(1, 0);
  const [dx, dy] = point(0, 1);
  const across = Math.min(0.4, 22 / Math.max(1, Math.hypot(bx - ax, by - ay)));
  const down = Math.min(0.4, 22 / Math.max(1, Math.hypot(dx - ax, dy - ay)));
  c.beginPath();
  for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    c.moveTo(...point(u + (u ? -across : across), v));
    c.lineTo(...point(u, v));
    c.lineTo(...point(u, v + (v ? -down : down)));
  }
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = 6;
    c.stroke();
    c.strokeStyle = ink;
    c.lineWidth = 3;
  }
  c.stroke();
}
