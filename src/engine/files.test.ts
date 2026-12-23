// Everything that is written to disk or read from it.
import { describe, expect, it } from "vitest";
import { dayInName, daysBetween, dayTaken, sound } from "./exif";
import { mux } from "./mp4";
import { comparisonPage } from "./page";
import { checksum, pack, unpack } from "./zip";

const bytes = (text: string) => new TextEncoder().encode(text);
const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0));

describe("ZIP", () => {
  it("knows the usual checksum", () => {
    expect(checksum(bytes("123456789"))).toBe(0xcbf43926);
  });
  it("gives back what it packed", async () => {
    const files = [
      { name: "project.json", blob: new Blob(["{}"]) },
      { name: "photos/été ☀.jpg", blob: new Blob([new Uint8Array([1, 2, 3, 255])]) },
      { name: "empty", blob: new Blob([]) },
    ];
    const packed = await pack(files, "application/x-ghostframe");
    expect(packed.type).toBe("application/x-ghostframe");
    const found = await unpack(packed);
    expect([...found.keys()]).toEqual(files.map(({ name }) => name));
    expect(new Uint8Array(await (found.get("photos/été ☀.jpg") as Blob).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 255]));
  });
  it("refuses other files", async () => {
    await expect(unpack(new Blob(["not a zip file at all, but long enough to look at"]))).rejects.toThrow(RangeError);
    const packed = await pack([{ name: "a", blob: new Blob(["hello"]) }]);
    await expect(unpack(packed.slice(3))).rejects.toThrow(RangeError);
  });
});

/** A TIFF directory with a link to a second one that holds the day the photo was taken. */
function exif(day: string, little: boolean): number[] {
  const u16 = (value: number) => (little ? [value & 255, value >> 8] : [value >> 8, value & 255]);
  const u32 = (value: number) => (little ? [...u16(value & 65535), ...u16(value >>> 16)] : [...u16(value >>> 16), ...u16(value & 65535)]);
  const entry = (tag: number, type: number, count: number, value: number) => [...u16(tag), ...u16(type), ...u32(count), ...u32(value)];
  const text = letters(`${day} 10:15:00\0`);
  const second = 8 + 2 + 24 + 4;
  const words = second + 2 + 12 + 4;
  return [
    ...letters(little ? "II" : "MM"),
    ...u16(42),
    ...u32(8),
    ...u16(2),
    ...entry(0x0132, 2, 20, words + 20),
    ...entry(0x8769, 4, 1, second),
    ...u32(0),
    ...u16(1),
    ...entry(0x9003, 2, 20, words),
    ...u32(0),
    ...text,
    ...letters("2025:01:01 00:00:00\0"),
  ];
}
const jpeg = (day: string, little = true) => {
  const body = [...letters("Exif\0\0"), ...exif(day, little)];
  const length = body.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xe1, length >> 8, length & 255, ...body, 0xff, 0xda, 0, 2]);
};

describe("the day a photo was taken", () => {
  it("is read from a JPEG, in both byte orders", () => {
    expect(dayTaken(jpeg("2024:07:14"))).toBe("2024-07-14");
    expect(dayTaken(jpeg("2024:07:14", false))).toBe("2024-07-14");
  });
  it("is read from a WebP and a PNG", () => {
    expect(dayTaken(new Uint8Array([...letters("RIFF....WEBPVP8X"), ...letters("EXIF"), 90, 0, 0, 0, ...exif("2023:10:22", true)]))).toBe("2023-10-22");
    expect(dayTaken(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 90, ...letters("eXIf"), ...exif("2023:10:22", false)]))).toBe("2023-10-22");
  });
  it("is empty when there is none, or an impossible one", () => {
    expect(dayTaken(new Uint8Array())).toBe("");
    expect(dayTaken(jpeg("2024:02:31"))).toBe("");
    expect(dayTaken(jpeg("0000:00:00"))).toBe("");
    expect(dayTaken(jpeg("2024:07:14").slice(0, 60))).toBe("");
  });
  it("is found in the names phones give", () => {
    expect(dayInName("IMG_20240714_101500.jpg")).toBe("2024-07-14");
    expect(dayInName("2024-07-14 garden.png")).toBe("2024-07-14");
    expect(dayInName("DSC_12345678.jpg")).toBe("");
    expect(dayInName("20241301.jpg")).toBe("");
  });
  it("counts the days in between", () => {
    expect(daysBetween("2024-02-28", "2024-03-01")).toBe(2);
    expect(daysBetween("2024-03-01", "")).toBeNull();
    expect(sound("2023-02-29")).toBe("");
  });
});

describe("MP4", () => {
  type Box = { name: string; at: number; size: number };
  const holders = ["moov", "trak", "edts", "mdia", "minf", "stbl"];
  /** Pictures of these many bytes, each filled with its own number. */
  const read = async (shots: { length: number; at?: number }[]) => {
    const film = mux({
      width: 640,
      height: 360,
      rate: 30,
      setup: new Uint8Array([1, 100, 0, 31]),
      colours: [1, 1, 1, false],
      shots: shots.map(({ length, at }, index) => ({ data: new Uint8Array(length).fill(index + 1), key: index === 0, at })),
    });
    const view = new DataView(await film.arrayBuffer());
    const boxes = (start: number, end: number): Box[] => {
      const list: Box[] = [];
      for (let at = start; at < end; ) {
        const size = view.getUint32(at);
        list.push({ name: String.fromCharCode(...[4, 5, 6, 7].map((index) => view.getUint8(at + index))), at, size });
        expect(size).toBeGreaterThanOrEqual(8);
        at += size;
      }
      return list;
    };
    const top = boxes(0, view.byteLength);
    const find = (...path: string[]): number | undefined => {
      let list = top;
      let found: Box | undefined;
      for (const name of path) {
        found = list.find((one) => one.name === name);
        list = found && holders.includes(name) ? boxes(found.at + 8, found.at + found.size) : [];
      }
      return found?.at;
    };
    const number = (path: string[], away: number) => view.getUint32((find(...path) ?? Number.NaN) + away);
    return { view, top, find, number };
  };
  const stbl = ["moov", "trak", "mdia", "minf", "stbl"];

  it("knows where every picture lies and how long the video is", async () => {
    const { view, top, find, number } = await read([{ length: 5 }, { length: 3 }, { length: 4 }]);
    expect(top.map(({ name }) => name)).toEqual(["ftyp", "moov", "mdat"]);
    // Three pictures at 30 a second are a tenth of a second.
    expect(number(["moov", "mvhd"], 24) / number(["moov", "mvhd"], 20)).toBeCloseTo(0.1, 6);
    expect([0, 1, 2].map((index) => number([...stbl, "stsz"], 20 + index * 4))).toEqual([5, 3, 4]);
    const start = number([...stbl, "stco"], 16);
    expect(start).toBe(top[2].at + 8);
    expect(view.getUint8(start)).toBe(1);
    expect(view.getUint8(start + 5)).toBe(2);
    expect(number([...stbl, "stss"], 16)).toBe(1);
    // They come in their order, so nothing has to say so.
    expect(find(...stbl, "ctts")).toBeUndefined();
    expect(find("moov", "trak", "edts")).toBeUndefined();
  });
  it("shows pictures in their order when the encoder hands them over in another one", async () => {
    // Some encoders finish the fourth picture first, because the two before it are drawn from it.
    const order = [0, 3, 1, 2];
    const { number } = await read(order.map((at) => ({ length: 2, at })));
    const tick = number([...stbl, "stts"], 20);
    const waits = order.map((_, index) => number([...stbl, "ctts"], 20 + index * 8));
    const begins = number(["moov", "trak", "edts", "elst"], 20);
    expect(order.map((_, index) => (index * tick + waits[index] - begins) / tick)).toEqual(order);
    // Nothing is shown before it has been read.
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(0);
  });
});

describe("the comparison page", () => {
  const pixel = "data:image/png;base64,iVBORw0KGgo=";
  const make = (more = {}) => comparisonPage({ title: "Garden <1>", language: "en", rtl: false, width: 1500, height: 1000, before: pixel, after: pixel, words: { before: "Before", after: "After & later", line: "Line" }, ...more });
  it("holds both photos and nothing from elsewhere", () => {
    const html = make();
    expect(html.match(/data:image\/png/g)).toHaveLength(2);
    expect(html).not.toMatch(/https?:|<script/);
    expect(html).toContain('type="range"');
  });
  it("cannot be broken by the words in it", () => {
    const html = make();
    expect(html).toContain("Garden &#60;1&#62;");
    expect(html).toContain("After &#38; later");
    expect(html).not.toContain("<1>");
  });
  it("takes pictures only", () => {
    expect(() => make({ before: "javascript:alert(1)" })).toThrow(RangeError);
    expect(() => make({ after: 'data:image/png;base64,AA" onload="x' })).toThrow(RangeError);
  });
  it("runs from right to left in Arabic, but keeps the photos in place", () => {
    const html = make({ language: "ar", rtl: true });
    expect(html).toContain('<html lang="ar" dir="rtl">');
    expect(html).toContain('<div dir="ltr">');
  });
});
