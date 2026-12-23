import { locale, rtl, t } from "../i18n";
import { clamp, MediaError } from "./media";
export const fresh = { x: 0, y: 0, zoom: 100, rotate: 0 };
export type Frame = typeof fresh & {
  name: string | { camera: number };
  sample?: number;
  source?: HTMLCanvasElement;
};
export type Mode = "Wipe" | "Fade" | "Time-lapse";
type C = CanvasRenderingContext2D;
export function crop(
  iw: number,
  ih: number,
  w: number,
  h: number,
  zoom: number,
) {
  const r = (Math.max(w / iw, h / ih) * zoom) / 100;
  return { width: iw * r, height: ih * r };
}
export function phase(progress: number, n: number) {
  const pos = clamp(progress) * (n - 1);
  const first = Math.floor(pos);
  return { first, next: Math.min(n - 1, first + 1), blend: pos - first };
}

function season(c: C, f: number) {
  const blend = (a: string, b: string) => {
    const channels = [0, 2, 4].map((i) => {
      const u = parseInt(a.slice(i, i + 2), 16),
        v = parseInt(b.slice(i, i + 2), 16);
      return Math.round(u + (v - u) * f);
    });
    return "rgb(" + channels.join(",") + ")";
  };
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  function shape(color: string, ...points: number[]) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < points.length; i += 2)
      c.lineTo(points[i], points[i + 1]);
    c.closePath();
    c.fill();
  }
  function disc(x: number, y: number, r: number, color: string) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }
  const sky = c.createLinearGradient(0, 0, 0, 500);
  sky.addColorStop(0, blend("88bbd4", "4d62ad"));
  sky.addColorStop(0.85, blend("ffebba", "e7b8cd"));
  c.fillStyle = sky;
  c.fillRect(0, 0, 1200, 675);
  disc(782, 152, 80, blend("fffbc4", "ffddc5"));
  const rock = blend("7da8aa", "8788b1"),
    face = blend("487c86", "565c8c"),
    snow = blend("fffbdc", "fff4ff");
  for (const [x, y, k] of [
    [180, 124, 1.2],
    [868, 87, 1.3],
    [406, 59, 1.12],
    [612, 175, 1.18],
    [1103, 169, 1],
  ]) {
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    shape(rock, -325, 360, -128, 116, -99, 112, 0, 0, 44, 60, 61, 54, 336, 377);
    shape(
      face,
      0,
      0,
      44,
      60,
      61,
      54,
      336,
      377,
      124,
      355,
      120,
      227,
      59,
      193,
      55,
      151,
      18,
      118,
    );
    const ht = 1 + f * 1.3;
    c.save();
    c.scale(ht, ht);
    shape(
      snow,
      -95,
      107,
      0,
      0,
      44,
      60,
      61,
      54,
      98,
      99,
      57,
      81,
      63,
      105,
      16,
      60,
      7,
      71,
      -6,
      44,
      -47,
      105,
      -35,
      71,
    );
    c.restore();
    c.restore();
  }
  const meadow = blend("6d9b77", "a9c1d9");
  shape(
    meadow,
    0,
    299,
    380,
    356,
    530,
    333,
    774,
    364,
    1200,
    318,
    1200,
    675,
    0,
    675,
  );
  function tree(x: number, y: number, z: number, tint: string) {
    c.save();
    c.translate(x, y);
    c.scale(z, z);
    const opacity = c.globalAlpha;
    rect("#392f33", -3, -94, 6, 94);
    for (let n = 0; n < 4; n++) {
      const w = 50 - 6 * n,
        t = -21 - 27 * n;
      shape(tint, -w, t, 0, t - 80, w, t);
      c.globalAlpha *= f * 0.9;
      shape(
        "#e9effc",
        -w,
        t,
        0,
        t - 80,
        w,
        t,
        w * 0.1,
        t - 27,
        -w * 0.22,
        t - 13,
        -w * 0.4,
        t - 20,
      );
      c.globalAlpha = opacity;
    }
    c.restore();
  }
  for (let i = 0; i < 80; i++) {
    tree(
      i * 16 - 20,
      398 + Math.sin(i * 0.35) * 16,
      0.3 + 0.32 * Math.sin(i * 7.6) ** 2,
      blend("377569", "505e88"),
    );
  }
  shape(
    blend("adc572", "dce3f4"),
    0,
    470,
    572,
    392,
    1200,
    454,
    1200,
    675,
    0,
    675,
  );
  for (const [x, y, z] of [
    [103, 496, 2.44],
    [210, 471, 1.41],
    [1013, 470, 1.94],
    [897, 424, 1.15],
    [305, 472, 1.19],
    [740, 416, 1],
  ]) {
    tree(x, y, z, blend("164940", "293d67"));
  }
  shape("#1a243777", 385, 545, 805, 493, 1074, 601, 614, 583);
  rect("#29292e", 389, 403, 438, 125);
  shape("#b57d50", 413, 402, 550, 241, 695, 405, 695, 530, 413, 530);
  for (let i = 0; i < 30; i++) rect("#603d3266", 417 + i * 9, 408, 4, 120);
  rect("#8b6250", 739, 264, 34, 96);
  shape(
    "#201e26",
    373,
    411,
    550,
    208,
    709,
    209,
    863,
    404,
    684,
    415,
    551,
    253,
    411,
    411,
  );
  shape("#47464d", 553, 215, 711, 215, 861, 395, 715, 398);
  for (let i = 0; i < 8; i++)
    shape(
      "#383741",
      560 + i * 20,
      217,
      563 + i * 20,
      217,
      717 + i * 20,
      397,
      714 + i * 20,
      397,
    );
  const opacity = c.globalAlpha;
  c.globalAlpha *= f;
  shape("#fff5fe", 368, 411, 548, 198, 719, 200, 864, 394, 708, 394, 547, 224);
  c.globalAlpha = opacity;
  const glass = blend("ffbb70", "ffcc81");
  shape("#312e31", 457, 399, 550, 278, 645, 399, 645, 532, 457, 532);
  shape(glass, 469, 402, 550, 297, 633, 402, 633, 524, 469, 524);
  rect("#392831", 469, 400, 164, 8);
  rect("#392831", 547, 286, 8, 247);
  for (let i = 0; i < 3; i++) rect(glass, 700 + i * 43, 425, 32, 61);
  rect("#422f2d", 383, 522, 460, 15);
  const field = blend("8db55c", "f3f4fb");
  shape(field, 0, 533, 232, 551, 479, 602, 1200, 500, 1200, 675, 0, 675);
  shape(
    blend("efce96", "c3d3e8"),
    507,
    537,
    612,
    537,
    770,
    578,
    602,
    675,
    391,
    675,
    638,
    581,
  );
  tree(30, 605, 2.07, blend("174133", "273455"));
  tree(1156, 582, 2.61, blend("173e39", "273455"));
  c.save();
  c.globalAlpha *= 1 - f;
  for (let i = 0; i < 191; i++) {
    const x = (i * 213.2) % 1200,
      y = 569 + Math.sin(i * 71) ** 2 * 102;
    if (x < 402 || x > 773)
      disc(x, y, 2 + (i % 3), ["#f6df71", "#fffbe8", "#f49f6e"][i % 3]);
  }
  c.restore();
  c.save();
  c.globalAlpha *= f;
  for (let i = 0; i < 208; i++)
    disc((i * 367.37) % 1200, (i * 157.89) % 675, 0.8 + (i % 3), "#fff");
  c.restore();
}
export function layer(c: C, w: number, h: number, frame: Frame) {
  const { source, sample } = frame;
  const { width, height } = crop(
    source?.width || 1200,
    source?.height || 675,
    w,
    h,
    frame.zoom,
  );
  c.save();
  c.translate(w * (0.5 + frame.x / 100), h * (0.5 + frame.y / 100));
  c.rotate((frame.rotate * Math.PI) / 180);
  if (source) c.drawImage(source, -width / 2, -height / 2, width, height);
  else if (sample !== undefined) {
    c.translate(-width / 2, -height / 2);
    c.scale(width / 1200, height / 675);
    season(c, sample);
  }
  c.restore();
}

function paint(c: C, w: number, h: number, frame: Frame) {
  c.fillStyle = "#111219";
  c.fillRect(0, 0, w, h);
  layer(c, w, h, frame);
}

// Composite the whole frame, including its matte, at one opacity. Reuse the
// scratch canvas during playback instead of allocating a new one every tick.
const buffers = new WeakMap<C, HTMLCanvasElement>();
function dissolve(
  c: C,
  w: number,
  h: number,
  from: Frame,
  to: Frame,
  p: number,
) {
  if (p >= 1) return paint(c, w, h, to);
  paint(c, w, h, from);
  if (p <= 0 || from === to) return;
  let buffer = buffers.get(c);
  if (!buffer) {
    buffer = document.createElement("canvas");
    buffers.set(c, buffer);
  }
  if (buffer.width !== w) buffer.width = w;
  if (buffer.height !== h) buffer.height = h;
  paint(buffer.getContext("2d")!, w, h, to);
  c.save();
  c.globalAlpha = p;
  c.drawImage(buffer, 0, 0);
  c.restore();
}

export function wipeCaptions() {
  const lang = locale();
  return {
    before: t("Before").toLocaleUpperCase(lang),
    after: t("After").toLocaleUpperCase(lang),
    direction: rtl() ? "rtl" : "ltr",
  } as const;
}
export type WipeCaptions = ReturnType<typeof wipeCaptions>;

export function render(
  c: C,
  w: number,
  h: number,
  frames: Frame[],
  index: number,
  p: number,
  mode: Mode,
  labels: boolean,
  smooth: boolean,
  captions?: WipeCaptions,
) {
  if (frames.length === 1) return paint(c, w, h, frames[0]);
  const unit = Math.min(w, h);
  if (mode === "Time-lapse") {
    const { first, next, blend } = phase(p, frames.length);
    if (smooth) {
      dissolve(c, w, h, frames[first], frames[next], blend);
    } else
      paint(
        c,
        w,
        h,
        frames[Math.min(frames.length - 1, Math.floor(p * frames.length))],
      );
    return;
  }
  const target = frames[index || 1];
  if (mode === "Fade") return dissolve(c, w, h, target, frames[0], p);
  paint(c, w, h, target);
  c.save();
  c.beginPath();
  c.rect(0, 0, p * w, h);
  c.clip();
  paint(c, w, h, frames[0]);
  c.restore();
  if (p > 0 && p < 1) {
    c.fillStyle = "white";
    c.fillRect(w * p - unit * 0.002, 0, unit * 0.004, h);
  }
  if (labels) {
    const { before, after, direction } = captions ?? wipeCaptions();
    function label(x: number, text: string) {
      c.fillStyle = "#07101eba";
      c.beginPath();
      c.roundRect(
        x - unit * 0.09,
        h - unit * 0.098,
        unit * 0.18,
        unit * 0.06,
        unit * 0.015,
      );
      c.fill();
      c.fillStyle = "#fff";
      c.font = `bold ${unit * 0.022}px "Loadout Script", Arial, sans-serif`;
      c.direction = direction;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(text, x, h - unit * 0.068, unit * 0.158);
    }
    if (w * p > unit * 0.225) label(unit * 0.13, before);
    if ((1 - p) * w > unit * 0.225) label(w - unit * 0.13, after);
  }
}

function escapeHTML(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function interactive(
  frames: Frame[],
  index: number,
  w: number,
  h: number,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!;
  function snapshot(f: Frame) {
    paint(c, w, h, f);
    const url = canvas.toDataURL("image/jpeg", 0.94);
    if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(url))
      throw new MediaError("Could not capture the image.");
    return url;
  }
  const before = escapeHTML(t("Before"));
  const after = escapeHTML(t("After"));
  const split = escapeHTML(t("Before and after split"));
  // Keep the range and its captions aligned to the physical edges of the photos.
  return `<!doctype html><html lang="${escapeHTML(locale())}" dir="${rtl() ? "rtl" : "ltr"}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHTML(t("Before & after"))}</title>
<style>
body{margin:0;display:grid;place-items:center;min-height:100svh;background:#13141a;color:white;font:16px system-ui}
main{width:min(94vw,${(w / h) * 80}vh)}
section{position:relative;--split:50%;overflow:hidden;border-radius:10px}
img{display:block;width:100%}
#overlay{position:absolute;inset:0;clip-path:inset(0 calc(100% - var(--split)) 0 0)}
section:after{content:"";position:absolute;inset:0 auto 0 var(--split);width:2px;background:white;pointer-events:none}
span{position:absolute;left:var(--split);top:50%;transform:translate(-50%,-50%);padding:7px;border-radius:50%;background:white;color:#13141a;font-size:22px;line-height:1;box-shadow:0 1px 8px #0007;z-index:1;pointer-events:none}
input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize;touch-action:none}
section:focus-within{outline:3px solid white;outline-offset:4px}
p{display:flex;justify-content:space-between}
</style><main><section>
<img alt="${after}" src="${snapshot(frames[index || 1])}">
<img id="overlay" alt="${before}" src="${snapshot(frames[0])}">
<span aria-hidden="true">↔</span>
<input dir="ltr" aria-label="${split}" type="range" min="0" max="100" value="50"
oninput="this.parentElement.style.setProperty('--split',this.value+'%')">
</section><p dir="ltr"><b dir="auto">${before}</b><b dir="auto">${after}</b></p></main></html>`;
}
