"use client";
import { useEffect, useRef, useState } from "react";
import type { Layer } from "@/engine/draw";
import { inverse, type Place, still } from "@/engine/geometry";
import { useNear } from "@/home/near";
import { sample, sizeOf } from "@/home/sample";
import { Film } from "@/ui/Film";
import { filling, inTray } from "@/ui/Inks";
import { expose, type Look, lookNames, looks, needsInk } from "@/ui/looks";
import { calm, sharpen, useSize } from "@/ui/size";

/** Where the September photo really belongs, and then a little beside it. */
const right = inverse({ x: -0.05 / 1.803, y: 0.03 / 1.803, scale: 1.06, angle: 2.6 });
const nearly: Place = { ...right, x: right.x + 0.011, y: right.y - 0.004 };

const about: Record<Look, string> = {
  inks: "Best for the start. Red edges show where the second photo is, and which way it has to go.",
  lines: "For very different light or seasons, when only the shapes are the same.",
  through: "Both photos in their own colours, with a slider for how much of the second one you see.",
  difference: "What is equal turns black. Good for the last few pixels.",
  blink: "Changes between both once a second. Whatever jumps is not in place yet.",
};

function One({ look, layers }: { look: Look; layers: [Layer, Layer] | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useSize(canvas);
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (look !== "blink" || calm()) return;
    const timer = setInterval(() => setOn((before) => !before), 1000);
    return () => clearInterval(timer);
  }, [look]);
  useEffect(() => {
    const target = canvas.current;
    const c = target?.getContext("2d");
    if (!target || !c || !layers || !size.width) return;
    const draw = () => {
      sharpen(target, size);
      const [first, second] = layers;
      const tray = needsInk(look) ? inTray(null, look, layers, target, 620, look === "lines") : null;
      expose(c, target, filling(first.size, target), { look, first, second, tray, opacity: 0.5, on }, target);
    };
    draw();
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [look, layers, size, on]);
  // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas cannot take the focus, and the text below says the same
  return <canvas ref={canvas} aria-hidden="true" />;
}

export function Looks() {
  const [root, near] = useNear<HTMLDivElement>();
  const [layers, setLayers] = useState<[Layer, Layer] | null>(null);
  useEffect(() => {
    if (!near) return;
    let active = true;
    Promise.all([sample("roll-1"), sample("roll-2")])
      .then(([one, two]) => {
        if (active)
          setLayers([
            { image: one, size: sizeOf(one), place: still },
            { image: two, size: sizeOf(two), place: nearly },
          ]);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [near]);
  return (
    <Film ref={root} className="guide-film">
      <ul>
        {looks.map((look) => (
          <li key={look}>
            <One look={look} layers={layers} />
            <h3>{lookNames[look]}</h3>
            <p>{about[look]}</p>
          </li>
        ))}
      </ul>
    </Film>
  );
}
