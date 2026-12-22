// Runs the search on the two pairs of the home page and writes down what it tried,
// so that the page can show a finished map before anybody presses the button.
//
//   node --experimental-strip-types --no-warnings scripts/samples/map.mjs
import { writeFileSync } from "node:fs";
import { register } from "node:module";

// Node wants file endings in imports, the app leaves them out.
register(`data:text/javascript,${encodeURIComponent('export const resolve = (name, about, next) => next(/^\\.{1,2}\\//.test(name) && !/\\.[a-z]+$/.test(name) ? name + ".ts" : name, about);')}`);
const { everything, search, study } = await import("../../src/engine/align.ts");
const { luma } = await import("../../src/engine/features.ts");
const { photograph } = await import("./scene.ts");
const { elsewhere, roll } = await import("./roll.ts");

const size = { width: 640, height: 427 };
const see = ({ shot }) => study(luma(photograph({ ...shot, ...size }), size.width, size.height), size);
const first = see(roll[0]);
const map = (sample) => {
  const { match, tried } = search(first, see(sample), everything);
  const values = [...tried.values].map((value) => String(Math.min(99, Math.round(value * 100))).padStart(2, "0")).join("");
  const { place, sure } = match;
  return { values, sure, angle: Number(place.angle.toFixed(2)), scale: Number(place.scale.toFixed(3)) };
};
const pairs = { autumn: map(roll[2]), elsewhere: map(elsewhere) };
writeFileSync(
  new URL("../../src/home/tried.ts", import.meta.url),
  `// Written by scripts/samples/map.mjs. Two digits for every turn and size: how well the outlines fit there, in percent.
export const tried = ${JSON.stringify(pairs, null, 2).replace(/"(\w+)":/g, "$1:")} as const;
`,
);
console.log(Object.fromEntries(Object.entries(pairs).map(([name, { values, ...rest }]) => [name, { ...rest, cells: values.length / 2 }])));
