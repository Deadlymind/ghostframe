import { expect, it } from "vitest";
import { crop, phase } from "./frame";
it("fits by covering the frame with both portrait and landscape sources", () => {
  expect(crop(360, 720, 100, 100, 100)).toEqual({ width: 100, height: 200 });
  expect(crop(1920, 1080, 160, 90, 150)).toEqual({ width: 240, height: 135 });
});
it("reaches the last frame, interpolates and handles one photo", () => {
  expect(phase(0.75, 3)).toEqual({ first: 1, next: 2, blend: 0.5 });
  expect(phase(1, 5)).toEqual({ first: 4, next: 4, blend: 0 });
  expect(phase(0.5, 1)).toEqual({ first: 0, next: 0, blend: 0 });
});
