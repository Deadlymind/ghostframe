import { MediaError } from "./media";

export async function loadImage(file: File) {
  if (!/^image\/(png|jpeg|webp|avif|gif)$/.test(file.type))
    throw new MediaError("Choose PNG, JPEG, WebP, AVIF or GIF images.");
  if (file.size > 35 * 1024 * 1024)
    throw new MediaError("Images must be smaller than 35 MB.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const source = document.createElement("canvas");
    const scale = Math.min(
      1,
      2560 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    source.width = Math.max(1, Math.round(img.naturalWidth * scale));
    source.height = Math.max(1, Math.round(img.naturalHeight * scale));
    source.getContext("2d")!.drawImage(img, 0, 0, source.width, source.height);
    return source;
  } finally {
    URL.revokeObjectURL(url);
  }
}
