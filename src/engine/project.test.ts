import { describe, expect, it } from "vitest";
import { apart, inverse, joined, onto, type Place, still } from "./geometry";
import { addPhotos, blank, changePhoto, check, cutOf, dimensions, inOrder, type Kind, movePhoto, most, type Photo, type Project, ratioOf, removePhoto, sortByDay, usable } from "./project";
import { lineUp } from "./series";
import { plan } from "./sheet";
import { clock, momentOf, sequence, steps, sway } from "./timeline";

const photo = (id: string, place: Place = still, more: Partial<Photo> = {}): Photo => ({ id, name: `${id}.jpg`, label: "", day: "", width: 1500, height: 1000, place, found: null, light: null, ...more });
const b: Place = { x: 0.05, y: 0.02, scale: 1.1, angle: 5 };
const c: Place = { x: -0.04, y: 0, scale: 0.9, angle: -3 };
const three = (): Project => addPhotos(blank(), [photo("a"), photo("b", b, { found: b, light: { red: 0.4, green: 0.2, blue: 0 } }), photo("c", c, { light: { red: 1, green: 1, blue: 1 } })]);
const between = (project: Project, from: string, to: string): Place => {
  const at = (id: string) => (project.photos.find((one) => one.id === id) as Photo).place;
  return joined(inverse(at(from)), at(to));
};

describe("a project", () => {
  it("keeps photos lined up when another one becomes the first", () => {
    const before = three();
    const moved = movePhoto(before, "b", 0);
    expect(moved.photos.map(({ id }) => id)).toEqual(["b", "a", "c"]);
    expect(moved.photos[0].place).toEqual(still);
    for (const [from, to] of [["a", "b"], ["b", "c"], ["a", "c"]]) expect(apart(between(moved, from, to), between(before, from, to))).toBeLessThan(1e-12);
    // The light is measured against the new first photo as well.
    expect(moved.photos[1].light).toEqual({ red: -0.4, green: -0.2, blue: 0 });
    expect(moved.photos[1].found && apart(moved.photos[1].found, moved.photos[1].place)).toBeLessThan(1e-12);
    const back = movePhoto(moved, "b", 1);
    back.photos.forEach((one, index) => expect(apart(one.place, before.photos[index].place)).toBeLessThan(1e-12));
  });
  it("keeps the others in place when the first photo is removed", () => {
    const before = three();
    const less = removePhoto(before, "a");
    expect(less.photos.map(({ id }) => id)).toEqual(["b", "c"]);
    expect(apart(between(less, "b", "c"), between(before, "b", "c"))).toBeLessThan(1e-12);
    expect(removePhoto(removePhoto(less, "b"), "c").photos).toEqual([]);
  });
  it("sorts by day and leaves photos without one behind their neighbour", () => {
    const days = { a: "2024-05-01", b: "", c: "2023-01-01" };
    const project = addPhotos(blank(), Object.entries(days).map(([id, day]) => photo(id, still, { day })));
    expect(inOrder(project)).toBe(false);
    const sorted = sortByDay(project);
    expect(sorted.photos.map(({ id }) => id)).toEqual(["c", "a", "b"]);
    expect(inOrder(sorted)).toBe(true);
  });
  it("does not compare a single photo with nothing", () => {
    const alone = addPhotos(blank(), [photo("a")]);
    const as = (project: Project, kind: Kind) => usable({ ...project, output: { ...project.output, kind, layout: "side" } }).output;
    for (const kind of ["page", "video", "picture"] as const) expect(as(alone, kind)).toMatchObject({ kind: "picture", layout: "one" });
    expect(as(alone, "sheet").kind).toBe("sheet");
    expect(as(alone, "photos").kind).toBe("photos");
    expect(as(three(), "page")).toMatchObject({ kind: "page", layout: "side" });
  });
  it("holds one roll of film", () => {
    expect(addPhotos(blank(), Array.from({ length: 50 }, (_, index) => photo(`p${index}`))).photos).toHaveLength(most);
  });
  it("cuts to the area that all photos cover", () => {
    const { cut, common } = cutOf(three());
    expect(common).toBe(true);
    expect(cut.width).toBeLessThan(Math.hypot(1500, 1000) ** -1 * 1500);
    const apartFrom = changePhoto(three(), "c", { place: { ...still, x: 1.4 } });
    expect(cutOf(apartFrom).common).toBe(false);
    expect(cutOf({ ...apartFrom, frame: { ...apartFrom.frame, border: "black" } }).common).toBe(true);
  });
  it("does not lose the match when the shape of the picture changes", () => {
    // In the old version a placement was a share of the picture, so another shape moved the photos apart.
    const project = three();
    const wide = { ...project, frame: { ...project.frame, shape: "9:16" as const } };
    expect(between(wide, "a", "b")).toEqual(between(project, "a", "b"));
    const { cut } = cutOf(wide);
    expect(cut.width / cut.height).toBeCloseTo(9 / 16, 6);
  });
  it("moves the cut only where there is something to see", () => {
    const project = three();
    const far = cutOf({ ...project, frame: { ...project.frame, zoom: 2, x: 9, y: -9 } }).cut;
    const whole = cutOf(project).cut;
    expect(onto(still, far).x + far.width / 2).toBeCloseTo(whole.x + whole.width / 2, 6);
    expect(far.y - far.height / 2).toBeCloseTo(whole.y - whole.height / 2, 6);
  });
  it("makes even pixels in every shape", () => {
    const project = three();
    for (const shape of ["first", "16:9", "3:2", "4:3", "1:1", "4:5", "9:16"] as const) {
      const framed = { ...project, frame: { ...project.frame, shape } };
      for (const size of [720, 1080, 1440, 2160, 0] as const) {
        const { width, height } = dimensions(framed, size, 3840);
        expect(width % 2 + (height % 2)).toBe(0);
        expect(Math.max(width, height)).toBeLessThanOrEqual(3840);
        expect(Math.abs(width / height / ratioOf(framed) - 1)).toBeLessThan(0.01);
      }
    }
    expect(dimensions({ ...project, frame: { ...project.frame, shape: "16:9" } }, 1080)).toEqual({ width: 1920, height: 1080 });
  });
});

describe("reading a project", () => {
  it("gives back what was written", () => {
    const project = three();
    expect(check(JSON.parse(JSON.stringify(project)))).toEqual(project);
  });
  it("puts nonsense right", () => {
    const found = check({
      title: "x".repeat(500),
      photos: [
        { id: "a", width: 10, height: 10, place: { x: "no", scale: "big" } },
        { id: "a", width: 1, height: 1 },
        { id: "../b", width: 1, height: 1 },
        { id: "c", width: -4, height: 1 },
        { id: "d", width: 30, height: 20, day: "2024-02-31", place: { x: 99, y: 0, scale: -1, angle: 370 } },
      ],
      frame: { shape: "round", zoom: 1e6, angle: "x" },
      output: { kind: "virus", seconds: -5, size: 1081 },
      light: 7,
    });
    expect(found?.photos.map(({ id }) => id)).toEqual(["a", "d"]);
    expect(found?.photos[1]).toMatchObject({ day: "", place: { x: 1.5, scale: 1, angle: 10 } });
    expect(found?.title).toHaveLength(80);
    expect(found?.frame).toMatchObject({ shape: "first", zoom: 4, angle: 0 });
    expect(found?.output).toMatchObject({ kind: "page", seconds: 1, size: 1080 });
    expect(found?.light).toBe(1);
  });
  it("refuses what is no project", () => {
    for (const value of [null, 3, "a", [], {}, { photos: [] }, { photos: [{}] }]) expect(check(value)).toBeNull();
  });
});

describe("lining up a series", () => {
  const sure = { agreement: 0.6, rival: 0.2, sure: true };
  const unsure = { agreement: 0.2, rival: 0.19, sure: false };
  it("asks a neighbour when a photo has nothing in common with the first one", async () => {
    // Every photo fits only the one before it, as on a building site.
    const step: Place = { x: 0.01, y: 0, scale: 1.02, angle: 1 };
    const asked: string[] = [];
    const found = await lineUp({
      ids: ["1", "2", "3", "4"],
      align: async (first, second) => {
        asked.push(`${first}${second}`);
        return Number(second) - Number(first) === 1 ? { ...sure, place: step } : { ...unsure, place: still };
      },
    });
    expect(found.map(({ sure: yes }) => yes)).toEqual([true, true, true]);
    expect(found.map(({ via }) => via)).toEqual([undefined, "2", "3"]);
    expect(apart(found[2].place, joined(step, joined(step, step)))).toBeLessThan(1e-12);
    // Nobody is asked twice.
    expect(new Set(asked).size).toBe(asked.length);
  });
  it("lets photos that lie in place already help a new one", async () => {
    const known = new Map([["2", b]]);
    const found = await lineUp({ ids: ["1", "2", "3"], known, align: async (first) => (first === "2" ? { ...sure, place: c } : { ...unsure, place: still }) });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ id: "3", sure: true, via: "2" });
    expect(apart(found[0].place, joined(b, c))).toBeLessThan(1e-12);
  });
  it("reports photos that fit nowhere", async () => {
    const found = await lineUp({ ids: ["1", "2", "3"], align: async (_, second) => (second === "3" ? { ...unsure, place: still } : { ...sure, place: still }) });
    expect(found.map(({ id, sure: yes }) => [id, yes])).toEqual([["2", true], ["3", false]]);
  });
});

describe("the order of photos in a video", () => {
  it("shows every photo on its own before it changes", () => {
    for (const back of [false, true]) {
      for (let index = 0; index < 4; index += 1) expect(steps(momentOf(index, 4, back), 4, true, back)).toMatchObject({ from: index, blend: 0 });
    }
  });
  it("goes there and back without showing the ends twice", () => {
    expect(sequence(4, true)).toEqual([0, 1, 2, 3, 2, 1]);
    expect(sequence(2, true)).toEqual([0, 1]);
    expect(steps(1, 4, true, true)).toMatchObject({ from: 1, to: 0, blend: 1 });
    expect(steps(1, 4, true, false)).toEqual({ from: 3, to: 3, blend: 0 });
  });
  it("jumps when changes are hard", () => {
    expect(steps(0.49, 2, false, false)).toMatchObject({ from: 0, blend: 0 });
    expect(steps(0.51, 2, false, false)).toMatchObject({ from: 1, blend: 0 });
  });
  it("rests at both ends of a wipe", () => {
    expect([0, 0.5, 1].map((at) => sway(at, false))).toEqual([0, 0.5, 1]);
    expect([0, 0.5, 1].map((at) => Math.round(sway(at, true) * 1e6) / 1e6)).toEqual([0, 1, 0]);
  });
  it("writes the time", () => {
    expect(clock("en")(83.25)).toBe("1:23.2");
    expect(clock("de")(5.96)).toBe("0:05,9");
  });
});

describe("a contact sheet", () => {
  it.each([1, 2, 3, 7, 12, 24, 36])("lays out %i frames without overlaps", (count) => {
    for (const ratio of [1.5, 0.5625, 1]) {
      const sheet = plan(count, ratio, { title: true });
      expect(sheet.frames).toHaveLength(count);
      sheet.frames.forEach((one, index) => {
        expect(one.x).toBeGreaterThanOrEqual(0);
        expect(one.x + one.width).toBeLessThanOrEqual(sheet.width);
        expect(one.y + one.height).toBeLessThanOrEqual(sheet.height);
        expect(one.width / one.height).toBeCloseTo(ratio, 6);
        for (const other of sheet.frames.slice(index + 1)) expect(one.x + one.width <= other.x || other.x + other.width <= one.x || one.y + one.height <= other.y || other.y + other.height <= one.y).toBe(true);
      });
    }
  });
});
