"use client";
// The ways to look at two photos on top of each other.
import { aim, type Layer, lay, type Pen } from "@/engine/draw";
import type { Cut, Size } from "@/engine/geometry";
import type { Tray } from "./Inks";
import { inkOf } from "./size";

export const looks = ["inks", "lines", "through", "difference", "blink"] as const;
export type Look = (typeof looks)[number];
export const lookNames: Record<Look, string> = { inks: "Two inks", lines: "Outlines", through: "Fade", difference: "Difference", blink: "Blink" };

type Exposure = {
  look: Look;
  first: Layer;
  /** The photo that is being moved. Missing while only the first one is looked at. */
  second?: Layer;
  /** The same photos in ink, for the looks that need them. */
  tray?: Pick<Tray, "layers"> | null;
  opacity: number;
  /** Which of the two is shown while blinking. */
  on: boolean;
};

export const needsInk = (look: Look): boolean => look === "inks" || look === "lines";

/** Draws the photos into a view of the scene. `element` gives the colours of the page. */
export function expose(c: Pen, size: Size, view: Cut, { look, first, second, tray, opacity, on }: Exposure, element: Element): void {
  const ink = inkOf(element);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = 1;
  c.fillStyle = ink.ground;
  c.fillRect(0, 0, size.width, size.height);
  aim(c, view, size.width, size.height);
  c.imageSmoothingQuality = "high";
  if (second && needsInk(look) && tray) {
    c.globalCompositeOperation = ink.meet;
    for (const layer of tray.layers) lay(c, layer);
  } else if (second && look === "difference") {
    // Where both are equal, nothing is left. The ground must not take part in it.
    c.fillStyle = "#000";
    c.fillRect(view.x - view.width, view.y - view.height, view.width * 2, view.height * 2);
    lay(c, first);
    c.globalCompositeOperation = "difference";
    lay(c, second);
  } else if (second && look === "blink") lay(c, on ? second : first);
  else {
    lay(c, first);
    if (second) {
      c.globalAlpha = opacity;
      lay(c, second);
    }
  }
  c.restore();
}
