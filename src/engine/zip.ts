// A ZIP file without compression. Photos are compressed already, so packing them
// again would only take time. The bytes of the photos are never copied: the
// result is a list of parts for a Blob.

const table = new Uint32Array(256).map((_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

export function checksum(bytes: Uint8Array, start = 0): number {
  let value = ~start;
  for (let index = 0; index < bytes.length; index += 1) value = table[(value ^ bytes[index]) & 255] ^ (value >>> 8);
  return ~value >>> 0;
}

export type Entry = { name: string; blob: Blob };
/** The first moment a ZIP can write down. A fixed time makes equal projects equal files. */
const dosDate = (1 << 5) | 1;

export async function pack(entries: Entry[], type = "application/zip"): Promise<Blob> {
  const parts: BlobPart[] = [];
  const list: BlobPart[] = [];
  let at = 0;
  let listed = 0;
  for (const { name, blob } of entries) {
    const label = new TextEncoder().encode(name);
    const sum = checksum(new Uint8Array(await blob.arrayBuffer()));
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 0x0800, true);
    head.setUint16(12, dosDate, true);
    head.setUint32(14, sum, true);
    head.setUint32(18, blob.size, true);
    head.setUint32(22, blob.size, true);
    head.setUint16(26, label.length, true);
    parts.push(head.buffer, label, blob);
    const note = new DataView(new ArrayBuffer(46));
    note.setUint32(0, 0x02014b50, true);
    note.setUint16(4, 20, true);
    note.setUint16(6, 20, true);
    note.setUint16(8, 0x0800, true);
    note.setUint16(14, dosDate, true);
    note.setUint32(16, sum, true);
    note.setUint32(20, blob.size, true);
    note.setUint32(24, blob.size, true);
    note.setUint16(28, label.length, true);
    note.setUint32(42, at, true);
    list.push(note.buffer, label);
    at += 30 + label.length + blob.size;
    listed += 46 + label.length;
  }
  if (at + listed > 0xffff_ffff) throw new RangeError("Too large for a ZIP file");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, listed, true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...list, end], { type });
}

/** Opens a ZIP whose files are stored as they are, such as the ones made above. */
export async function unpack(file: Blob): Promise<Map<string, Blob>> {
  const wrong = () => new RangeError("Not a readable ZIP file");
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66_000)).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw wrong();
  const count = tail.getUint16(end + 10, true);
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  if (start + size > file.size) throw wrong();
  const list = new DataView(await file.slice(start, start + size).arrayBuffer());
  const files = new Map<string, Blob>();
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== 0x02014b50) throw wrong();
    const method = list.getUint16(at + 10, true);
    const long = list.getUint32(at + 24, true);
    const label = list.getUint16(at + 28, true);
    const more = list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
    const from = list.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, label));
    const head = new DataView(await file.slice(from, from + 30).arrayBuffer());
    if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50 || method !== 0) throw wrong();
    const data = from + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    if (data + long > file.size) throw wrong();
    files.set(name, file.slice(data, data + long));
    at += 46 + label + more;
  }
  return files;
}
