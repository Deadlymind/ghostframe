export type Format = "16:9" | "1:1" | "9:16" | "4:5";

export function dimensions(format: Format, size: number) {
  const [x, y] = format.split(":").map(Number);
  const scale = size / Math.min(x, y);
  return { w: Math.round(x * scale), h: Math.round(y * scale) };
}

export async function capturePNG(canvas: Pick<HTMLCanvasElement, "toBlob">) {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob?.size) throw Error("Could not capture the image.");
  return blob;
}

export function download(blob: Blob, name: string) {
  if (!blob.size)
    throw Error("The browser returned an empty file. Try another format.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n));
export const timecode = (t: number) =>
  Math.floor(t / 60) +
  ":" +
  String(Math.floor(t) % 60).padStart(2, "0") +
  "." +
  Math.floor((t * 10) % 10);
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "The browser could not process that file.";
