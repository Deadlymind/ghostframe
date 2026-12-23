// The engine is tested on the sample scene, where the true position of every photo is known.
import { describe, expect, it, vi } from "vitest";
import { elsewhere, months, roll } from "../../scripts/samples/roll";
import { type Hold, photograph, type Shot } from "../../scripts/samples/scene";
import { align, everything, nearby, search, settle, study } from "./align";
import { luma } from "./features";
import { apart, inverse, type Place, still } from "./geometry";
import { tried as shown } from "../home/tried";
import { scoreOf } from "./score";
import { matchLight, relight } from "./tone";

// Drawing the scenes takes longer than finding out where they lie.
vi.setConfig({ testTimeout: 40_000 });

const size = { width: 384, height: 256 };
const pixels = (shot: Partial<Shot>, area = size) => ({ ...area, data: photograph({ month: 6, ...area, ...shot }) });
const seen = (shot: Partial<Shot>, area = size) => {
  const { data } = pixels(shot, area);
  return study(luma(data, area.width, area.height), area);
};
/** Where a photo lies that was held like this. */
const truth = ({ x = 0, y = 0, zoom = 1, turn = 0 }: Hold, area = size): Place => {
  const diagonal = Math.hypot(area.width, area.height) / area.height;
  return inverse({ x: x / diagonal, y: y / diagonal, scale: zoom, angle: turn });
};
const july = seen({});

describe("lining up photos of the same place", () => {
  const cases: [string, Partial<Shot> & { hold: Hold }][] = [
    ["October, crooked and closer", { month: 9, hold: { x: 0.06, y: -0.05, turn: -6.5, zoom: 1.2 } }],
    ["January, under snow", { month: 0, hold: { x: 0.045, y: 0.025, turn: 3.4, zoom: 0.96 } }],
    ["April, darker and warmer", { month: 3, stops: -0.8, warmth: 0.5, hold: { x: -0.03, y: -0.035, turn: -2.2, zoom: 1.1 } }],
    ["the same day, turned by 20 degrees and much closer", { month: 6, hold: { x: 0.02, y: 0, turn: 20, zoom: 1.4 } }],
  ];
  it.each(cases)("%s", (_, shot) => {
    const match = align(july, seen(shot));
    expect(match.sure).toBe(true);
    // A tenth of a percent of the diagonal is less than half a pixel here.
    expect(apart(match.place, truth(shot.hold))).toBeLessThan(0.0011);
  });

  // On small copies another position looks almost as good. The fine outlines know better.
  it("January on July, and much closer", () => {
    const larger = { width: 480, height: 320 };
    const hold = { zoom: 1.65 };
    const match = align(seen({ grain: 0.25 }, larger), seen({ month: 0, grain: 0.25, hold }, larger));
    expect(match.agreement - match.rival).toBeLessThan(0.15);
    expect(match.sure).toBe(true);
    expect(apart(match.place, truth(hold, larger))).toBeLessThan(0.002);
  });

  it("does the whole sample roll", () => {
    for (const { shot, file } of roll.slice(1)) {
      const match = align(july, seen(shot));
      expect(match.sure, file).toBe(true);
      expect(apart(match.place, truth(shot.hold ?? {})), file).toBeLessThan(0.002);
      // It has to know what it is better than.
      expect(match.rival, file).toBeGreaterThan(0.05);
    }
  });

  it("mixes portrait and landscape", () => {
    const upright = { width: 256, height: 384 };
    const hold = { x: 0.02, y: 0.03, turn: 4, zoom: 1.1 };
    const match = align(july, seen({ month: 4, hold }, upright));
    expect(match.sure).toBe(true);
    // Both are measured in parts of their own diagonal, but the scene in heights of the photo.
    const taller = 384 / 256;
    const there = truth(hold, upright);
    expect(match.place.angle).toBeCloseTo(there.angle, 0);
    expect(match.place.scale).toBeCloseTo(there.scale * (Math.hypot(256, 384) / 384 / (Math.hypot(384, 256) / 256)), 1);
    expect(taller).toBeGreaterThan(1);
  });

  it("leaves equal photos where they are", () => {
    const match = align(july, july);
    expect(match.sure).toBe(true);
    expect(match.agreement).toBeGreaterThan(0.99);
    expect(apart(match.place, still)).toBeLessThan(0.0005);
  });
});

describe("saying when it is not sure", () => {
  it.each([3, 4, 6])("a different place (%i)", (place) => {
    expect(align(july, seen({ month: 8.4, place })).sure).toBe(false);
  });
  // Somebody opens the camera and points it anywhere. In the last of these, one summit draws all the good starts to itself.
  it.each([3, 5, 8])("a quick look at a different place (%i)", (place) => {
    const larger = { width: 480, height: 320 };
    const { match } = search(seen({ grain: 0.25 }, larger), seen({ month: 8.4, place, grain: 0.25 }, larger), nearby);
    expect(match.sure).toBe(false);
    expect(match.rival).toBeGreaterThan(0.05);
  });
  it("an empty photo", () => {
    const grey = { ...size, data: new Float32Array(size.width * size.height).fill(0.5) };
    const nothing = study(grey);
    expect(align(nothing, july)).toEqual({ place: still, agreement: 0, rival: 0, sure: false });
    expect(align(july, nothing).sure).toBe(false);
  });
  it("noise", () => {
    let seed = 7;
    const grey = {
      ...size,
      data: Float32Array.from({ length: size.width * size.height }, () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      }),
    };
    expect(align(july, study(grey)).sure).toBe(false);
  });

  // The trunks of a wood in winter, a railing, the horizon: along such lines a photo fits wherever it is pushed.
  describe("lines that all run the same way", () => {
    const lines = (degrees: number, across: number, down: number, marks: boolean) => {
      let seed = 11;
      const next = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const tones = Array.from({ length: 200 }, next);
      const turn = (degrees * Math.PI) / 180;
      return study({
        ...size,
        data: Float32Array.from({ length: size.width * size.height }, (_, at) => {
          const x = (at % size.width) + across;
          const y = Math.floor(at / size.width) + down;
          if (marks && [[90, 60], [250, 170], [300, 50]].some(([mx, my]) => Math.hypot(x - mx, y - my) < 16)) return 0.95;
          return tones[Math.floor((x * Math.cos(turn) + y * Math.sin(turn) + 800) / 11)] * 0.8 + next() * 0.1;
        }),
      });
    };
    it.each([0, 11, 38, 90])("%i degrees", (degrees) => {
      expect(align(lines(degrees, 0, 0, false), lines(degrees, 18, 12, false)).sure).toBe(false);
    });
    it.each([0, 11, 38])("%i degrees, with something that holds the photo", (degrees) => {
      const match = align(lines(degrees, 0, 0, true), lines(degrees, 18, 12, true));
      expect(match.sure).toBe(true);
      const diagonal = Math.hypot(size.width, size.height);
      expect(apart(match.place, { ...still, x: 18 / diagonal, y: 12 / diagonal })).toBeLessThan(0.002);
    });
  });
});

it("reports every line of the map while it works", () => {
  const lines: number[][] = [];
  let last = 0;
  const { match, tried } = search(july, seen({ month: 9, hold: { turn: -6.5, zoom: 1.2 } }), everything, (done, line) => {
    expect(done).toBeGreaterThanOrEqual(last);
    last = done;
    if (line) lines.push(line);
  });
  expect(last).toBe(1);
  expect(lines).toHaveLength(everything.scales);
  expect(lines.flat()).toEqual([...tried.values]);
  // The best dot of the map lies next to the answer.
  const best = tried.values.indexOf(Math.max(...tried.values));
  expect(Math.abs(tried.angles[best % tried.angles.length] - match.place.angle)).toBeLessThan(3);
  expect(Math.abs(Math.log(tried.scales[Math.floor(best / tried.angles.length)] / match.place.scale))).toBeLessThan(0.08);
});

it("would find the maps that the home page shows at first", () => {
  const read = (values: string) => Array.from({ length: everything.angles * everything.scales }, (_, index) => Number(values.slice(index * 2, index * 2 + 2)) / 100);
  for (const [sample, map] of [[roll[2], shown.autumn], [elsewhere, shown.elsewhere]] as const) {
    const { match, tried } = search(july, seen(sample.shot), everything);
    expect(match.sure).toBe(map.sure);
    const values = read(map.values);
    // The page used larger copies of the photos, so the values differ a little.
    const off = tried.values.reduce((sum, value, index) => sum + Math.abs(value - values[index]), 0) / values.length;
    expect(off).toBeLessThan(0.05);
    if (!map.sure) continue;
    expect(map.angle).toBeCloseTo(match.place.angle, 0);
    expect(map.scale).toBeCloseTo(match.place.scale, 1);
  }
});

describe("the number that rises while somebody moves a photo", () => {
  const from: Place = { x: 0.052, y: -0.024, scale: 1.07, angle: -4.6 };
  it("is higher the closer the photo is", () => {
    const values = [1, 0.5, 0.25, 0.1, 0].map((part) => scoreOf({ x: from.x * part, y: from.y * part, scale: 1 + (from.scale - 1) * part, angle: from.angle * part }, still));
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values[0]).toBeLessThan(45);
    expect(values.at(-1)).toBe(100);
  });
  it("rises with every single step in the right direction", () => {
    // Somebody turns it straight, then makes it as large as the other one, then moves it. An earlier version fell in between.
    const steps: Partial<Place>[] = [{}, { angle: 0 }, { angle: 0, scale: 1 }, { angle: 0, scale: 1, x: 0 }, still];
    const values = steps.map((step) => scoreOf({ ...from, ...step }, still));
    for (let index = 1; index < values.length; index += 1) expect(values[index]).toBeGreaterThan(values[index - 1]);
    // Five pixels of a full HD picture are not there yet.
    expect(scoreOf({ ...still, x: 5 / 2203 }, still)).toBeLessThan(98);
  });
});

describe("snapping to the best place near the hand", () => {
  const hold = { x: 0.06, y: -0.05, turn: -6.5, zoom: 1.2 };
  const october = seen({ month: 9, hold });
  const near = truth(hold);
  it.each([
    ["a little beside it", { x: 0.02, y: -0.015, scale: 1, angle: 0 }],
    ["turned and too large", { x: 0.01, y: 0.02, scale: 1.05, angle: 2.5 }],
  ])("%s", (_, off) => {
    const match = settle(july, october, { x: near.x + off.x, y: near.y + off.y, scale: near.scale * off.scale, angle: near.angle + off.angle });
    expect(match.sure).toBe(true);
    expect(apart(match.place, near)).toBeLessThan(0.0011);
  });
  it("does not jump across the whole picture", () => {
    expect(settle(july, october, { ...near, x: near.x + 0.35 }).sure).toBe(false);
  });
});

describe("borders and bars", () => {
  /** The photo as an old print, or with the black bars of a film: the same edge on every one of them. */
  const framed = (shot: Partial<Shot>, across: number, down: number, tone: number) => {
    const { data } = pixels(shot);
    for (let y = 0; y < size.height; y += 1)
      for (let x = 0; x < size.width; x += 1) if (x < across || y < down || x >= size.width - across || y >= size.height - down) data.fill(tone, (y * size.width + x) * 4, (y * size.width + x) * 4 + 3);
    return study(luma(data, size.width, size.height), size);
  };
  const hold = { x: 0.05, y: 0.03, turn: 4, zoom: 1.12 };
  it.each([
    ["a white border", 18, 18, 250],
    ["bars above and below", 0, 34, 0],
    ["bars at the sides", 44, 0, 0],
  ])("%s", (_, across, down, tone) => {
    // The edges fit each other best when nothing has moved. That is not the place in the picture.
    const match = align(framed({}, across, down, tone), framed({ month: 8, hold }, across, down, tone));
    expect(match.sure).toBe(true);
    expect(apart(match.place, truth(hold))).toBeLessThan(0.002);
  });
});

describe("matching the light", () => {
  const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.reduce((sum, value, index) => sum + (index % 4 === 3 ? 0 : Math.abs(value - b[index])), 0) / ((a.length * 3) / 4);
  it.each([
    [0.8, 0.5],
    [-0.9, -0.6],
  ])("%f stops and warmth %f", (stops, warmth) => {
    const first = pixels({});
    const second = pixels({ stops, warmth });
    const light = matchLight(first, size, second, size, still);
    expect(light).not.toBeNull();
    const before = difference(first.data, second.data);
    if (light) relight(second.data, light);
    expect(difference(first.data, second.data)).toBeLessThan(before / 6);
  });
  it("keeps snow white", () => {
    const winter = pixels({ month: 0 });
    const light = matchLight(pixels({}), size, winter, size, still);
    const before = difference(pixels({}).data, winter.data);
    if (light) relight(winter.data, light);
    expect(difference(pixels({}).data, winter.data)).toBeLessThan(before + 1);
    // The lower left corner is a field: white in January, and it stays white.
    const at = ((size.height - 20) * size.width + 30) * 4;
    expect(Math.min(winter.data[at], winter.data[at + 1], winter.data[at + 2])).toBeGreaterThan(150);
  });
  it("gives up when nothing overlaps", () => {
    expect(matchLight(pixels({}), size, pixels({}), size, { ...still, x: 1.4 })).toBeNull();
  });
});

it("has twelve sample months in order", () => {
  expect(months.map(({ day }) => day)).toEqual(months.map(({ day }) => day).sort());
  expect(months).toHaveLength(12);
});
