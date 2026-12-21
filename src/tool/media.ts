export type Format = "16:9" | "1:1" | "9:16" | "4:5";

// Only app-authored messages are dictionary keys. Browser exceptions may
// contain implementation details or filenames in an unrelated language.
export class MediaError extends Error {}

export function message(
  error: unknown,
  fallback = "The browser could not process that file.",
) {
  return error instanceof MediaError ? error.message : fallback;
}

export function dimensions(format: Format, size: number) {
  const [x, y] = format.split(":").map(Number);
  const scale = size / Math.min(x, y);
  return { w: Math.round(x * scale), h: Math.round(y * scale) };
}

export async function capturePNG(canvas: Pick<HTMLCanvasElement, "toBlob">) {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob?.size) throw new MediaError("Could not capture the image.");
  return blob;
}

export function download(blob: Blob, name: string) {
  if (!blob.size)
    throw new MediaError(
      "The browser returned an empty file. Try another format.",
    );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n));
export function timeFormatter(lang: string) {
  const minutes = new Intl.NumberFormat(lang);
  const seconds = new Intl.NumberFormat(lang, {
    minimumIntegerDigits: 2,
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (time: number) =>
    minutes.format(Math.floor(time / 60)) +
    ":" +
    seconds.format((Math.floor(time * 10) % 600) / 10);
}
