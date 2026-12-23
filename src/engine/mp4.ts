// Puts finished H.264 pictures into an MP4 file.
//
// An MP4 file is a tree of boxes. Each box starts with its length and a name of
// four letters. The tables at the front say where every picture lies in the data
// behind them, so a player knows the length of the video and can jump anywhere.

/** `at` is its number in the film. Some encoders hand over a later picture first, because others are drawn from it. */
export type Shot = { data: Uint8Array<ArrayBuffer>; key: boolean; at?: number };
export type Film = {
  width: number;
  height: number;
  /** Pictures per second. */
  rate: number;
  /** How to set up the decoder, as the encoder describes it (avcC). */
  setup: Uint8Array<ArrayBuffer>;
  /** How colours are written down: primaries, curve, matrix, full range. Players guess without it. */
  colours?: readonly [number, number, number, boolean];
  shots: Shot[];
};

type Part = number[] | Uint8Array<ArrayBuffer>;
const u16 = (value: number) => [(value >>> 8) & 255, value & 255];
const u32 = (value: number) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const text = (value: string) => [...value].map((letter) => letter.charCodeAt(0));
const zeros = (count: number) => new Array<number>(count).fill(0);

function box(name: string, ...parts: Part[]): Uint8Array<ArrayBuffer> {
  const size = 8 + parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  out.set([...u32(size), ...text(name)]);
  let at = 8;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
const table = (values: number[]) => values.flatMap(u32);
/** No turn, no stretch. */
const straight = table([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]);

export function mux({ width, height, rate, setup, colours, shots }: Film): Blob {
  const scale = 90_000;
  const tick = Math.round(scale / rate);
  const length = tick * shots.length;
  const sizes = shots.map((shot) => shot.data.length);
  const keys = shots.flatMap((shot, index) => (shot.key ? [index + 1] : []));
  const ahead = shots.map(({ at }, index) => (at ?? index) - index);
  // A picture cannot be shown before it is decoded, so all of them wait for the one that is latest.
  const late = Math.max(0, ...ahead.map((by) => -by));
  const mixed = ahead.some((by) => by !== 0);

  const picture = box(
    "avc1",
    zeros(6),
    u16(1),
    zeros(16),
    u16(width),
    u16(height),
    u32(0x480000),
    u32(0x480000),
    zeros(4),
    u16(1),
    zeros(32),
    u16(24),
    [255, 255],
    box("avcC", setup),
    ...(colours ? [box("colr", text("nclx"), u16(colours[0]), u16(colours[1]), u16(colours[2]), [colours[3] ? 128 : 0])] : []),
  );
  const build = (start: number) =>
    box(
      "moov",
      box("mvhd", zeros(12), u32(scale), u32(length), u32(0x10000), u16(0x100), zeros(10), straight, zeros(24), u32(2)),
      box(
        "trak",
        box("tkhd", u32(3), zeros(8), u32(1), zeros(4), u32(length), zeros(16), straight, u16(width), u16(0), u16(height), u16(0)),
        ...(late ? [box("edts", box("elst", zeros(4), u32(1), u32(length), u32(late * tick), u32(0x10000)))] : []),
        box(
          "mdia",
          box("mdhd", zeros(12), u32(scale), u32(length), u16(0x55c4), zeros(2)),
          box("hdlr", zeros(8), text("vide"), zeros(12), text("Pictures"), [0]),
          box(
            "minf",
            box("vmhd", u32(1), zeros(8)),
            box("dinf", box("dref", zeros(4), u32(1), box("url ", u32(1)))),
            box(
              "stbl",
              box("stsd", zeros(4), u32(1), picture),
              box("stts", zeros(4), table([1, shots.length, tick])),
              ...(mixed ? [box("ctts", zeros(4), u32(shots.length), table(ahead.flatMap((by) => [1, (by + late) * tick])))] : []),
              box("stss", zeros(4), u32(keys.length), table(keys)),
              // All pictures lie one after another in a single piece.
              box("stsc", zeros(4), table([1, 1, shots.length, 1])),
              box("stsz", zeros(8), u32(shots.length), table(sizes)),
              box("stco", zeros(4), table([1, start])),
            ),
          ),
        ),
      ),
    );
  const type = box("ftyp", text("isom"), u32(512), text("isomiso2avc1mp41"));
  const front = build(0).length + type.length;
  const data = new Uint8Array([...u32(8 + sizes.reduce((sum, size) => sum + size, 0)), ...text("mdat")]);
  return new Blob([type, build(front + 8), data, ...shots.map((shot) => shot.data)], { type: "video/mp4" });
}
