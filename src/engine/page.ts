// One HTML file that holds both photos and a line to pull between them. It works
// without this app, without a connection, and with the keyboard.

const safe = (text: string): string => text.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);

export type Comparison = {
  title: string;
  language: string;
  rtl: boolean;
  width: number;
  height: number;
  /** Data addresses of the two pictures. */
  before: string;
  after: string;
  words: { before: string; after: string; line: string };
};

const picture = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

export function comparisonPage({ title, language, rtl, width, height, before, after, words }: Comparison): string {
  if (!picture.test(before) || !picture.test(after)) throw new RangeError("The photos could not be read");
  // Photos keep their sides in every language, so the page inside stays left to right.
  return `<!doctype html>
<html lang="${safe(language)}" dir="${rtl ? "rtl" : "ltr"}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(title)}</title>
<style>
:root { color-scheme: dark light; --ground: #1f0a0d; --ink: #f6edea; --line: #ff4b3e }
@media (prefers-color-scheme: light) { :root { --ground: #e8e6e4; --ink: #2a0e10; --line: #c4221b } }
* { box-sizing: border-box }
body { margin: 0; min-height: 100svh; display: grid; place-content: center; background: var(--ground); color: var(--ink); font: 600 17px/1.4 system-ui, sans-serif }
main { width: min(96vw, calc(88svh * ${(width / height).toFixed(4)})) }
div { --at: 50%; position: relative; overflow: hidden; touch-action: pan-y }
img { display: block; width: 100%; height: auto }
img + img { position: absolute; inset: 0; clip-path: inset(0 calc(100% - var(--at)) 0 0) }
i { position: absolute; inset-block: 0; left: var(--at); width: 2px; margin-left: -1px; background: #fff; pointer-events: none }
i::after { content: ""; position: absolute; top: 50%; left: 50%; width: 34px; height: 34px; margin: -17px; border: 2px solid #fff; border-radius: 50%; background: linear-gradient(#fff, #fff) center / 18px 2px no-repeat, rgb(31 10 13 / .55) }
input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: ew-resize }
div:focus-within { outline: 3px solid var(--line); outline-offset: 4px }
p { display: flex; justify-content: space-between; gap: 1em; margin: .7em 0 0 }
</style>
<main>
<div dir="ltr">
<img src="${after}" alt="${safe(words.after)}" width="${width}" height="${height}">
<img src="${before}" alt="${safe(words.before)}" width="${width}" height="${height}">
<i></i>
<input type="range" min="0" max="100" step="0.1" value="50" aria-label="${safe(words.line)}" oninput="this.parentNode.style.setProperty('--at', this.value + '%')">
</div>
<p dir="ltr"><span dir="auto">${safe(words.before)}</span><span dir="auto">${safe(words.after)}</span></p>
</main>
</html>
`;
}
