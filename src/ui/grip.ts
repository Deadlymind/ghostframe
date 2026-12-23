"use client";
// Moving a photo with the mouse, a finger or two, or a pen. Everything happens
// in the coordinates of the scene, so it feels the same at every size.
import { type PointerEvent, useRef } from "react";
import { around, degrees, type Place, pinch, type Spot } from "@/engine/geometry";

type Start = { place: Place; pivot: Spot; from: Map<number, Spot>; part: "move" | "turn" };
type Grip = {
  /** Where on the scene a point of the screen is. */
  spot: (x: number, y: number) => Spot;
  place: () => Place;
  /** The point that a turn goes around. */
  pivot: () => Spot;
  change: (place: Place) => void;
  begin?: () => void;
  end: () => void;
};

export function useGrip(grip: Grip) {
  const down = useRef(new Map<number, Spot>());
  const start = useRef<Start | null>(null);
  /** Where the photo lay before anybody touched it. */
  const origin = useRef<Place | null>(null);
  const again = (part: Start["part"]) => {
    start.current = { place: grip.place(), pivot: grip.pivot(), from: new Map(down.current), part };
  };

  const press = (event: PointerEvent, part: Start["part"]) => {
    if (event.button > 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (!down.current.size) {
      grip.begin?.();
      origin.current = grip.place();
    }
    down.current.set(event.pointerId, grip.spot(event.clientX, event.clientY));
    again(part);
  };
  const move = (event: PointerEvent) => {
    if (!down.current.has(event.pointerId) || !start.current) return;
    down.current.set(event.pointerId, grip.spot(event.clientX, event.clientY));
    const { place, pivot, from, part } = start.current;
    const [one, two] = [...down.current.entries()];
    const [a, now] = [from.get(one[0]), one[1]];
    if (!a) return;
    if (two) {
      const b = from.get(two[0]);
      if (b) grip.change(pinch(place, [a, b], [now, two[1]]));
    } else if (part === "turn") {
      const before = { x: a.x - pivot.x, y: a.y - pivot.y };
      const here = { x: now.x - pivot.x, y: now.y - pivot.y };
      const factor = event.shiftKey ? 1 : Math.max(0.05, Math.hypot(here.x, here.y) / (Math.hypot(before.x, before.y) || 1));
      grip.change(around(place, pivot, factor, degrees(Math.atan2(here.y, here.x) - Math.atan2(before.y, before.x))));
    } else grip.change({ ...place, x: place.x + now.x - a.x, y: place.y + now.y - a.y });
  };
  const release = (event: PointerEvent) => {
    if (!down.current.delete(event.pointerId)) return;
    if (down.current.size) again("move");
    else {
      start.current = null;
      grip.end();
    }
  };
  /** The browser took the gesture for itself, to scroll the page. So nobody wanted to move the photo. */
  const forgo = (event: PointerEvent) => {
    if (!down.current.has(event.pointerId)) return;
    down.current.clear();
    start.current = null;
    if (origin.current) grip.change(origin.current);
    grip.end();
  };
  const handlers = (part: Start["part"]) => ({ onPointerDown: (event: PointerEvent) => press(event, part), onPointerMove: move, onPointerUp: release, onPointerCancel: forgo });
  return { move: handlers("move"), turn: handlers("turn"), held: () => down.current.size > 0 };
}

/** Arrow keys, comma and full stop, plus and minus. Returns nothing for any other key. */
export function nudge(key: { key: string; shiftKey: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }, place: Place, pivot: Spot, pixel: number): Place | undefined {
  if (key.ctrlKey || key.metaKey || key.altKey) return undefined;
  const step = pixel * (key.shiftKey ? 10 : 1);
  const turn = key.shiftKey ? 1 : 0.1;
  const size = key.shiftKey ? 1.01 : 1.002;
  switch (key.key) {
    case "ArrowLeft":
      return { ...place, x: place.x - step };
    case "ArrowRight":
      return { ...place, x: place.x + step };
    case "ArrowUp":
      return { ...place, y: place.y - step };
    case "ArrowDown":
      return { ...place, y: place.y + step };
    case ",":
    case "<":
    case ";":
      return around(place, pivot, 1, -turn);
    case ".":
    case ">":
    case ":":
      return around(place, pivot, 1, turn);
    // On many keyboards the plus sits above the equals sign, and the underscore above the minus.
    case "+":
    case "=":
      return around(place, pivot, size, 0);
    case "-":
    case "_":
      return around(place, pivot, 1 / size, 0);
    default:
      return undefined;
  }
}
