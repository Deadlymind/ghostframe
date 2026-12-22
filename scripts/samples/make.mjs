// Renders the sample photographs into public/samples. They are part of the
// repository, so this only needs to run again when the scene changes:
//
//   npm install --no-save sharp
//   node --experimental-strip-types scripts/samples/make.mjs
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { photograph } from "./scene.ts";
import { elsewhere, months, roll } from "./roll.ts";

const sharp = createRequire(process.env.SHARP_FROM ?? import.meta.url)("sharp");
const folder = fileURLToPath(new URL("../../public/samples/", import.meta.url));
await mkdir(folder, { recursive: true });

const make = async ({ file, shot }, width, quality, detail = 2) => {
  const height = Math.round((width * 2) / 3);
  const data = photograph({ ...shot, width, height, detail });
  const picture = await sharp(Buffer.from(data.buffer), { raw: { width, height, channels: 4 } })
    .removeAlpha()
    .webp({ quality, effort: 6, smartSubsample: true })
    .toBuffer();
  await writeFile(`${folder}${file}.webp`, picture);
  console.log(`${file}.webp`, width, `${Math.round(picture.length / 1000)} KB`);
};

const only = process.argv.slice(2);
const wanted = (file) => !only.length || only.some((one) => file.startsWith(one));
for (const sample of months) if (wanted(sample.file)) await make(sample, 1200, 70);
for (const sample of roll) if (wanted(sample.file)) await make(sample, 1500, 72);
if (wanted("hero")) for (const [month, file] of [[0, "hero-january"], [6, "hero-july"]]) await make({ file, shot: { month, grain: 0.1 } }, 1920, 66);
if (wanted(elsewhere.file)) await make(elsewhere, 1200, 68);
