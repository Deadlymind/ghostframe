"use client";
// Why the spot matters: two exposures of one scene, the red one from a step to
// the side. Near things move further than far ones, and no turning undoes that.
import { useId, useState } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";

/** The drawing is 640 wide and shows 60 degrees: 320 / tan(30°). */
const focal = 554;
/** How far away things are, in metres. */
const hills = 600;
const trees = 45;
const cabin = 16;
const fence = 3.2;
/** Chimney and post stand here while nobody has moved. */
const line = 341;
const posts = [-2, -1, 0, 1, 2, 3].map((index) => line + (index * 1.6 * focal) / fence);
const crowns = [
  [26, 194, 22],
  [70, 186, 30],
  [122, 196, 20],
  [176, 190, 26],
  [470, 192, 24],
  [516, 184, 32],
  [574, 194, 22],
  [622, 188, 28],
];

type Kind = "first" | "second";
/** How far something moves in the picture when the camera goes `step` centimetres to the right. */
const shift = (step: number, distance: number) => (-step / 100) * (focal / distance);

function Exposure({ kind, step }: { kind: Kind; step: number }) {
  const by = (distance: number) => `translate(${shift(step, distance).toFixed(2)} 0)`;
  return (
    <g className={`spot-print spot-${kind}`}>
      <path opacity="0.22" transform={by(hills)} d="M-20 196Q60 158 150 184T330 172T500 190T660 166V252H-20Z" />
      <g opacity="0.34" transform={by(trees)}>
        {crowns.map(([x, y, r]) => (
          <path key={x} d={`M${x - r} ${y}a${r} ${r * 0.86} 0 1 1 ${2 * r} 0q0 ${r * 0.8} ${-r + 3} ${r * 0.86}v${246 - y - r * 0.86}h-6v${y + r * 0.86 - 246}Q${x - r} ${y + r * 0.8} ${x - r} ${y}Z`} />
        ))}
      </g>
      <g transform={by(cabin)}>
        <path opacity="0.9" d="M226 194L262 142H326V112H356V142H398L434 194Z" />
        <path opacity="0.72" fillRule="evenodd" d="M240 194H420V262H240ZM256 208V232H288V208ZM298 208V262H320V208ZM370 208V232H402V208Z" />
      </g>
      <g transform={by(fence)}>
        <path opacity="0.42" d="M-900 292H1540V306H-900ZM-900 344H1540V358H-900Z" />
        {posts.map((x) => (
          <path key={x} d={`M${x - 13} 246L${x} 238L${x + 13} 246V400H${x - 13}Z`} />
        ))}
      </g>
    </g>
  );
}

/** From the chimney to the post, as the eye would join them. */
function Sight({ kind, step }: { kind: Kind; step: number }) {
  const [x, y, r] = [line + shift(step, cabin), line + shift(step, fence), 6];
  const d = `M${x} 100L${y} 232M${x - r} 100a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0M${y - r} 232a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  return (
    <g className={`spot-sight spot-${kind}`}>
      <path className="spot-edge" d={d} />
      <path d={d} />
    </g>
  );
}

export function Spot() {
  useLocale();
  const id = useId();
  const [step, setStep] = useState(-45);
  const number = Math.abs(step);
  const where = !step ? t("The same spot") : step < 0 ? t("{number} cm to the left", { number }) : t("{number} cm to the right", { number });
  return (
    <figure className="spot">
      <svg viewBox="0 62 640 330" role="img" aria-label={t("A fence post in front of a cabin, photographed from two spots")}>
        <Exposure kind="first" step={0} />
        <Exposure kind="second" step={step} />
        <Sight kind="first" step={0} />
        <Sight kind="second" step={step} />
      </svg>
      <div className="spot-way">
        <label htmlFor={id}>Where you stand</label>
        <span className="figures">{where}</span>
        <input id={id} type="range" dir="ltr" min={-100} max={100} step={5} value={step} aria-valuetext={where} onChange={(event) => setStep(event.target.valueAsNumber)} />
      </div>
      <figcaption>
        <p role="status">{step ? t("The post has moved further than the cabin. Turning and resizing cannot bring both back.") : t("The post stands below the chimney again. Now everything in both photos fits.")}</p>
      </figcaption>
    </figure>
  );
}
