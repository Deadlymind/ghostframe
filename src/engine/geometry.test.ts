import { describe, expect, it } from "vitest";
import { apart, around, corners, covering, half, inverse, joined, onto, type Place, pinch, sane, shared, still, upright } from "./geometry";

const one: Place = { x: 0.05, y: -0.02, scale: 1.2, angle: 7 };
const two: Place = { x: -0.03, y: 0.04, scale: 0.8, angle: -12 };
const landscape = { width: 1500, height: 1000 };
const portrait = { width: 800, height: 1200 };

describe("placements", () => {
  it("undo each other", () => {
    expect(apart(joined(one, inverse(one)), still)).toBeLessThan(1e-12);
    expect(apart(joined(inverse(one), joined(one, two)), two)).toBeLessThan(1e-12);
  });
  it("follow a point", () => {
    const spot = { x: 0.1, y: 0.2 };
    const there = onto(joined(one, two), spot);
    const steps = onto(one, onto(two, spot));
    expect(there.x).toBeCloseTo(steps.x, 12);
    expect(there.y).toBeCloseTo(steps.y, 12);
  });
  it("turn around a point that stays", () => {
    const pivot = { x: 0.2, y: 0.1 };
    const held = onto(inverse(one), pivot);
    const now = onto(around(one, pivot, 1.3, 25), held);
    expect(now.x).toBeCloseTo(pivot.x, 12);
    expect(now.y).toBeCloseTo(pivot.y, 12);
  });
  it("stay under two fingers", () => {
    const from: [{ x: number; y: number }, { x: number; y: number }] = [
      { x: -0.1, y: 0 },
      { x: 0.2, y: 0.05 },
    ];
    const to: typeof from = [
      { x: -0.2, y: 0.1 },
      { x: 0.25, y: -0.1 },
    ];
    const next = pinch(one, from, to);
    from.forEach((finger, index) => {
      const now = onto(next, onto(inverse(one), finger));
      expect(now.x).toBeCloseTo(to[index].x, 10);
      expect(now.y).toBeCloseTo(to[index].y, 10);
    });
  });
  it("are put right when they make no sense", () => {
    expect(sane({ x: Number.NaN, y: 9, scale: 0, angle: 725 })).toEqual({ x: 0, y: 1.5, scale: 0.2, angle: 5 });
    expect(upright(-190)).toBe(170);
    expect(upright(180)).toBe(180);
  });
});

describe("the area all photos share", () => {
  const inside = (cut: { x: number; y: number; angle: number; width: number; height: number }, size: typeof landscape, place: Place) => {
    const [x, y] = half(size);
    const c = Math.cos((cut.angle * Math.PI) / 180);
    const s = Math.sin((cut.angle * Math.PI) / 180);
    return [-1, 1].every((u) =>
      [-1, 1].every((v) => {
        const spot = onto(inverse(place), { x: cut.x + (u * cut.width * c - v * cut.height * s) / 2, y: cut.y + (u * cut.width * s + v * cut.height * c) / 2 });
        return Math.abs(spot.x) <= x + 1e-6 && Math.abs(spot.y) <= y + 1e-6;
      }),
    );
  };
  it.each([
    [1.5, 0],
    [16 / 9, 3],
    [0.5625, -4],
    [1, 0],
  ])("lies inside every photo (shape %f, turn %f)", (ratio, angle) => {
    const photos = [
      { size: landscape, place: still },
      { size: landscape, place: one },
      { size: portrait, place: two },
    ];
    const cut = shared(photos, ratio, angle);
    expect(cut).not.toBeNull();
    if (!cut) return;
    expect(cut.width / cut.height).toBeCloseTo(ratio, 6);
    for (const { size, place } of photos) expect(inside(cut, size, place)).toBe(true);
    // Any larger and it would stick out somewhere, wherever it was put.
    const grown = { ...cut, width: cut.width * 1.01, height: cut.height * 1.01 };
    expect(photos.every(({ size, place }) => inside(grown, size, place))).toBe(false);
  });
  it("is the whole photo when there is only one", () => {
    const cut = shared([{ size: landscape, place: still }], 1.5);
    expect(cut?.width).toBeCloseTo(half(landscape)[0] * 2, 5);
    expect(corners(landscape, still)[2].x).toBeCloseTo(half(landscape)[0], 12);
  });
  it("is nothing when two photos do not touch", () => {
    expect(
      shared(
        [
          { size: landscape, place: still },
          { size: landscape, place: { ...still, x: 1.2 } },
        ],
        1.5,
      ),
    ).toBeNull();
  });
  it("fills one photo when asked to", () => {
    expect(covering(landscape, 1).height).toBeCloseTo(half(landscape)[1] * 2, 5);
  });
});
