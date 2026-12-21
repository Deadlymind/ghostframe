import { expect, it } from "vitest";
import { crop, phase } from "./frame";
import { capturePNG, dimensions } from "./media";

it("uses the selected short side for every preview and export", () => {
  for (const size of [720, 1080]) {
    const long = (size * 16) / 9;
    expect(dimensions("16:9", size)).toEqual({ w: long, h: size });
    expect(dimensions("1:1", size)).toEqual({ w: size, h: size });
    expect(dimensions("4:5", size)).toEqual({ w: size, h: size * 1.25 });
    expect(dimensions("9:16", size)).toEqual({ w: size, h: long });
  }
});

it("rejects thrown, empty and missing image encodes and allows retry", async () => {
  const canvas: Pick<HTMLCanvasElement, "toBlob"> = {
    toBlob() {
      throw Error("encode failed");
    },
  };
  await expect(capturePNG(canvas)).rejects.toThrow("encode failed");
  for (const value of [null, new Blob()]) {
    canvas.toBlob = (callback) => callback(value);
    await expect(capturePNG(canvas)).rejects.toThrow("Could not capture");
  }
  const result = new Blob(["png"], { type: "image/png" });
  canvas.toBlob = (callback, mime) => {
    expect(mime).toBe("image/png");
    callback(result);
  };
  await expect(capturePNG(canvas)).resolves.toBe(result);
});

it("fits by covering the frame with both portrait and landscape sources", () => {
  expect(crop(360, 720, 100, 100, 100)).toEqual({ width: 100, height: 200 });
  expect(crop(1920, 1080, 160, 90, 150)).toEqual({ width: 240, height: 135 });
});
it("reaches the last frame, interpolates and handles one photo", () => {
  expect(phase(0.75, 3)).toEqual({ first: 1, next: 2, blend: 0.5 });
  expect(phase(1, 5)).toEqual({ first: 4, next: 4, blend: 0 });
  expect(phase(0.5, 1)).toEqual({ first: 0, next: 0, blend: 0 });
});
