// Photos that fit in many places: the engine may give up on them, but it must never
// be sure of the wrong one. Every photo here was taken from a known spot.
import { describe, expect, it, vi } from "vitest";
import { places, wall } from "../../scripts/samples/places";
import { align, study } from "./align";
import { apart, type Place } from "./geometry";

vi.setConfig({ testTimeout: 150_000 });

/** As large as the copies that the app compares. */
const size = { width: 640, height: 427 };
/** The width of the diagonal in a full HD picture. */
const pixels = 2203;
/** How the second photo was held, and how much light it got. */
const holds: [Place, number][] = [
  [{ x: 0.03, y: -0.02, scale: 1.08, angle: 2.5 }, 0.75],
  [{ x: -0.05, y: 0.015, scale: 0.94, angle: -4 }, 1.35],
  [{ x: 0.015, y: 0.04, scale: 1.15, angle: 1 }, 1.1],
];
const kinds: [string, keyof typeof places, number][] = [
  ["a tiled wall", "tiles", 3],
  ["bricks behind ivy", "bricks", 2],
  ["a front with equal windows", "front", 2],
  // Nothing but equal posts in front of the sea: here only doubt is right.
  ["a railing by the sea", "railing", 0],
];

describe.each(kinds)("%s", (_, kind, enough) => {
  it("is found again on another day, or not at all", () => {
    let sure = 0;
    holds.forEach(([held, light], index) => {
      const place = index + 1;
      const match = align(study(wall(places[kind], { ...size, place })), study(wall(places[kind], { ...size, place, day: place, held, light })));
      if (!match.sure) return;
      sure += 1;
      expect(apart(match.place, held) * pixels, `${kind} ${place}`).toBeLessThan(1.5);
    });
    expect(sure).toBeGreaterThanOrEqual(enough);
  });
  it("is not taken for another one", () => {
    holds.forEach(([held, light], index) => {
      const place = index + 1;
      const match = align(study(wall(places[kind], { ...size, place })), study(wall(places[kind], { ...size, place: place + 100, day: place, held, light })));
      expect(match.sure, `${kind} ${place}`).toBe(false);
    });
  });
});
