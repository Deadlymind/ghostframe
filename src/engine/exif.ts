// Reads the day a photo was taken from a JPEG, PNG, WebP or AVIF file, without
// decoding the picture. Cameras write it as text in a small TIFF directory (EXIF).

const word = (bytes: Uint8Array, at: number, text: string): boolean => {
  if (at < 0 || at + text.length > bytes.length) return false;
  for (let index = 0; index < text.length; index += 1) if (bytes[at + index] !== text.charCodeAt(index)) return false;
  return true;
};

/** The start of the TIFF directory inside a file, or −1. */
function directory(bytes: Uint8Array): number {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    // JPEG: a list of segments, each with its length.
    let at = 2;
    while (at + 4 < bytes.length && bytes[at] === 0xff) {
      const kind = bytes[at + 1];
      const length = (bytes[at + 2] << 8) | bytes[at + 3];
      if (kind === 0xe1 && word(bytes, at + 4, "Exif\0\0")) return at + 10;
      if (kind === 0xda || length < 2) return -1;
      at += 2 + length;
    }
    return -1;
  }
  // The other formats keep it in a chunk with a name. Look for the directory's own signature after it.
  for (const name of ["eXIf", "EXIF", "Exif\0\0"]) {
    for (let at = 0; at < bytes.length - 16; at += 1) {
      if (bytes[at] !== name.charCodeAt(0) || !word(bytes, at, name)) continue;
      for (let next = at + 4; next <= at + 18; next += 1) if (word(bytes, next, "II*\0") || word(bytes, next, "MM\0*")) return next;
    }
  }
  return -1;
}

/** The day as 2024-07-14, or an empty string. A quarter of a megabyte from the start is enough. */
export function dayTaken(bytes: Uint8Array): string {
  const start = directory(bytes);
  if (start < 0 || start + 8 > bytes.length) return "";
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.length - start);
  const little = view.getUint8(0) === 0x49;
  const read = (at: number, wide: 2 | 4): number => {
    if (at < 0 || at + wide > view.byteLength) return 0;
    return wide === 2 ? view.getUint16(at, little) : view.getUint32(at, little);
  };
  const found = new Map<number, string>();
  const look = (at: number, depth: number) => {
    const count = Math.min(200, read(at, 2));
    for (let index = 0; index < count; index += 1) {
      const entry = at + 2 + index * 12;
      const tag = read(entry, 2);
      const value = read(entry + 8, 4);
      if (tag === 0x8769 && depth < 2 && value) look(value, depth + 1);
      // Taken, digitised, changed: in this order of trust.
      if (tag !== 0x9003 && tag !== 0x9004 && tag !== 0x0132) continue;
      if (value + 10 > view.byteLength) continue;
      let text = "";
      for (let letter = 0; letter < 10; letter += 1) text += String.fromCharCode(view.getUint8(value + letter));
      found.set(tag, text);
    }
  };
  look(read(4, 4), 0);
  const text = found.get(0x9003) ?? found.get(0x9004) ?? found.get(0x0132) ?? "";
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})/.exec(text);
  return match ? sound(`${match[1]}-${match[2]}-${match[3]}`) : "";
}

/** The day if it exists in the calendar, else an empty string. */
export function sound(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match || Number(match[1]) < 1826) return "";
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Date(time).toISOString().slice(0, 10) === day ? day : "";
}

/** A day written into a file name, as phones do: IMG_20240714_101500.jpg, 2024-07-14 garden.png. */
export function dayInName(name: string): string {
  const match = /(?:^|\D)((?:19|20)\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?=\D|$)/.exec(name);
  return match ? sound(`${match[1]}-${match[2]}-${match[3]}`) : "";
}

/** Days between two dates, for "Day 12". */
export function daysBetween(from: string, to: string): number | null {
  if (!sound(from) || !sound(to)) return null;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
