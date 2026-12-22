"use client";
// Two photos laid over each other, each in its own ink, in the colours of the page.
import type { Pen } from "@/engine/draw";
import { type Layer, lay } from "@/engine/draw";
import { type Cut, covering, type Size } from "@/engine/geometry";
import { colour } from "@/engine/ink";
import { inked } from "@/engine/shelf";
import { inkOf } from "./size";

export type Tray = { inks: string; photos: Layer["image"][]; layers: Layer[] };

/** The photos in ink. Made again only when a photo or the theme changes. */
export function inTray(before: Tray | null, layers: Layer[], element: Element, longest: number, lines = false): Tray {
  const ink = inkOf(element);
  const inks = `${ink.first} ${ink.second} ${lines}`;
  const photos = layers.map(({ image }) => image);
  if (before?.inks === inks && photos.every((image, index) => image === before.photos[index])) return { ...before, layers: before.layers.map((layer, index) => ({ ...layer, place: layers[index].place })) };
  const make = (layer: Layer, hex: string): Layer => {
    const scale = Math.min(1, longest / Math.max(layer.size.width, layer.size.height));
    return { ...layer, image: inked(layer.image, { width: Math.round(layer.size.width * scale), height: Math.round(layer.size.height * scale) }, { colour: colour(hex), light: ink.meet === "lighter", lines }) };
  };
  return { inks, photos, layers: layers.map((layer, index) => make(layer, index ? ink.second : ink.first)) };
}

/** Fills a canvas with the ground of the page and adds the inks. */
export function exposeInks(c: Pen, size: Size, cut: Cut, layers: Layer[], element: Element, aimAt: (c: Pen, cut: Cut, width: number, height: number) => void): void {
  const ink = inkOf(element);
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.fillStyle = ink.ground;
  c.fillRect(0, 0, size.width, size.height);
  aimAt(c, cut, size.width, size.height);
  c.globalCompositeOperation = ink.meet;
  for (const layer of layers) lay(c, layer);
  c.restore();
}

/** The part of a photo that fills an area of this shape. */
export const filling = (photo: Size, area: Size): Cut => covering(photo, area.width / Math.max(1, area.height));
