import { describe, expect, it } from "vitest";
import { type Hold, photograph } from "../../scripts/samples/scene";
import { align, study } from "./align";
import { luma } from "./features";
import { still } from "./geometry";
import { mirrored, type Way, wayTo } from "./guide";

describe("where to point the camera", () => {
  const cases: [string, Hold, Way][] = [
    ["pointing too far left", { x: 0.11 }, "right"],
    ["pointing too far right", { x: -0.09, turn: 1 }, "left"],
    ["pointing too low", { y: -0.08, x: 0.02 }, "up"],
    ["pointing too high", { y: 0.08 }, "down"],
    ["too far away", { zoom: 0.8 }, "closer"],
    ["too close", { zoom: 1.3, x: 0.02 }, "back"],
    ["leaning clockwise", { turn: -9 }, "anticlockwise"],
    ["leaning anticlockwise", { turn: 9 }, "clockwise"],
    ["held just right", { x: 0.005, turn: 0.4 }, "hold"],
  ];
  const size = { width: 288, height: 192 };
  const seen = (hold: Hold) => study(luma(photograph({ month: 6, ...size, hold }), size.width, size.height), size);
  const before = seen({});
  it.each(cases)("a camera %s", (_, hold, way) => {
    const match = align(before, seen(hold));
    expect(match.sure).toBe(true);
    expect(wayTo(match.place)).toBe(way);
  });

  it("turns left and right round for a camera that looks at its owner", () => {
    expect((["left", "right", "clockwise", "anticlockwise", "up", "down", "closer", "back", "hold"] as const).map(mirrored)).toEqual(["right", "left", "anticlockwise", "clockwise", "up", "down", "closer", "back", "hold"]);
  });
  it("names only the largest of several mistakes", () => {
    expect(wayTo({ x: 0.03, y: -0.06, scale: 1.05, angle: 1 })).toBe("down");
    expect(wayTo(still)).toBe("hold");
  });
});
