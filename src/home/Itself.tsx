"use client";
// The automatic alignment on a harder pair, with everything it tries on show.
import { ScanSearch } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { everything, type Match } from "@/engine/align";
import { Aligner } from "@/engine/aligner";
import { aim, type Layer } from "@/engine/draw";
import { type Place, still } from "@/engine/geometry";
import { t } from "@/i18n";
import { secondsText } from "@/output/words";
import { exposeInks, filling, inTray, type Tray } from "@/ui/Inks";
import { calm, inkOf, sharpen, useSize } from "@/ui/size";
import { useLocale } from "@/use-locale";
import { useNear } from "./near";
import { sample, sizeOf } from "./sample";
import { tried as before } from "./tried";

const first = "roll-1";
const others = { autumn: "roll-3", elsewhere: "elsewhere" } as const;
type Which = keyof typeof others;
type Phase = "apart" | "searching" | "found" | "unsure" | "failed";
type Found = Match & { seconds: number };
const { angles: columns, scales: rows } = everything;
const cells = columns * rows;
/** The pair, from the network or from memory. */
const load = async (which: Which): Promise<Layer[]> => (await Promise.all([sample(first), sample(others[which])])).map((image) => ({ image, size: sizeOf(image), place: still }));
/** What the search found for these pairs when the page was made. Pressing the button does it again, live. */
const finished = (which: Which): number[] => Array.from({ length: cells }, (_, index) => Number(before[which].values.slice(index * 2, index * 2 + 2)) / 100);

export function Itself() {
  const language = useLocale();
  const [root, near] = useNear<HTMLElement>();
  const frame = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLCanvasElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  const size = useSize(frame);
  const mapSize = useSize(map);
  const photos = useRef<Layer[]>([]);
  const tray = useRef<Tray | null>(null);
  const place = useRef<Place>(still);
  const values = useRef<number[]>(finished("autumn"));
  const aligner = useRef<Aligner | null>(null);
  const turn = useRef(0);
  const [which, setWhich] = useState<Which>("autumn");
  const [phase, setPhase] = useState<Phase>("apart");
  const [tried, setTried] = useState(cells);
  const [found, setFound] = useState<Found | null>(null);

  const draw = useCallback(() => {
    const target = picture.current;
    const box = frame.current;
    const c = target?.getContext("2d");
    if (!target || !box || !c || !box.clientWidth || photos.current.length < 2) return;
    sharpen(target, { width: box.clientWidth, height: box.clientHeight });
    const [one, two] = photos.current;
    tray.current = inTray(tray.current, which, [one, { ...two, place: place.current }], box, 1100);
    exposeInks(c, target, filling(one.size, target), tray.current.layers, box, aim);
  }, [which]);

  const drawMap = useCallback(() => {
    const target = map.current;
    const c = target?.getContext("2d");
    if (!target || !c || !target.clientWidth) return;
    sharpen(target, { width: target.clientWidth, height: target.clientHeight });
    const ink = inkOf(target);
    c.clearRect(0, 0, target.width, target.height);
    const [w, h] = [target.width / columns, target.height / rows];
    const top = Math.max(0.16, ...values.current);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const value = values.current[row * columns + column];
        const strength = value === undefined ? 0 : (value / top) ** 2;
        c.globalAlpha = value === undefined ? 0.35 : 1;
        c.fillStyle = ink.second;
        // Each dot is a turn and a size. The better the outlines fit, the larger it is.
        const radius = (Math.min(w, h) / 2) * (0.16 + 0.8 * strength);
        c.beginPath();
        c.arc((column + 0.5) * w, (row + 0.5) * h, radius, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    // The ring marks the winner, if there is one.
    const best = phase === "apart" ? before[which] : phase === "found" && found ? { sure: found.sure, ...found.place } : null;
    if (!best?.sure) return;
    const x = ((best.angle / everything.angle + 1) / 2) * (columns - 1) + 0.5;
    const y = ((Math.log(best.scale) / Math.log(everything.bigger) + 1) / 2) * (rows - 1) + 0.5;
    c.strokeStyle = ink.first;
    c.lineWidth = Math.max(2, target.width / 170);
    c.beginPath();
    c.arc(x * w, y * h, Math.min(w, h) * 1.5, 0, Math.PI * 2);
    c.stroke();
  }, [found, phase, which]);

  useEffect(() => {
    if (!near) return;
    let active = true;
    load(which)
      .then((pair) => {
        if (!active) return;
        photos.current = pair;
        draw();
      })
      .catch(() => active && setPhase("failed"));
    return () => {
      active = false;
    };
  }, [near, which, draw]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new size needs a new drawing
  useEffect(draw, [draw, size]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: every new line of the map needs a new drawing
  useEffect(drawMap, [drawMap, mapSize, tried]);
  useEffect(() => {
    const observer = new MutationObserver(() => {
      draw();
      drawMap();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [draw, drawMap]);
  useEffect(
    () => () => {
      turn.current += 1;
      aligner.current?.close();
      aligner.current = null;
    },
    [],
  );

  const reset = (next: Which) => {
    turn.current += 1;
    place.current = still;
    values.current = finished(next);
    setWhich(next);
    setTried(cells);
    setFound(null);
    setPhase("apart");
    draw();
  };

  const search = async () => {
    if (phase === "searching") return;
    turn.current += 1;
    const mine = turn.current;
    place.current = still;
    values.current = [];
    setTried(0);
    setFound(null);
    setPhase("searching");
    draw();
    try {
      // Somebody may be faster than the photos.
      const [one, two] = await load(which);
      if (mine !== turn.current) return;
      photos.current = [one, two];
      draw();
      aligner.current ??= new Aligner();
      const other = others[which];
      await Promise.all([aligner.current.learn(first, one.image, one.size), aligner.current.learn(other, two.image, two.size)]);
      const began = performance.now();
      const { match } = await aligner.current.align(first, other, "map", (_, line) => {
        if (!line || mine !== turn.current) return;
        values.current = [...values.current, ...line];
        setTried(values.current.length);
      });
      if (mine !== turn.current) return;
      setFound({ ...match, seconds: (performance.now() - began) / 1000 });
      setPhase(match.sure ? "found" : "unsure");
      if (!match.sure) return;
      const start = performance.now();
      const long = calm() ? 0 : 700;
      const move = (now: number) => {
        if (mine !== turn.current) return;
        const e = long ? 1 - (1 - Math.min(1, Math.max(0, now - start) / long)) ** 3 : 1;
        place.current = { x: match.place.x * e, y: match.place.y * e, scale: 1 + (match.place.scale - 1) * e, angle: match.place.angle * e };
        draw();
        if (e < 1) requestAnimationFrame(move);
      };
      move(start);
    } catch {
      if (mine === turn.current) setPhase("failed");
    }
  };

  const number = (value: number, digits = 1) => value.toLocaleString(language, { maximumFractionDigits: digits });
  /** How many times better the winner fits than any other position. */
  const lead = found ? Math.min(20, found.agreement / Math.max(0.03, found.rival)) : 0;
  const verdict = {
    apart: t("Every dot is one of {count} combinations of turn and size, each tried with every shift. The larger the dot, the better the outlines fit.", { count: number(cells) }),
    searching: t("{done} of {count} tried", { done: number(tried), count: number(cells) }),
    found: found
      ? t("Found in {time}: turned by {angle}° and scaled to {percent} %. This fits {lead} times as well as any other position.", { time: secondsText(Math.max(0.1, found.seconds), language), angle: number(found.place.angle), percent: number(found.place.scale * 100, 0), lead: number(lead) })
      : "",
    unsure: t("Not sure, so nothing was moved. The best position fits hardly better than the next one. These look like two different places."),
    failed: t("That did not work. Reload the page and try again."),
  }[phase];

  return (
    <section ref={root} className="itself" aria-labelledby="itself-title">
      <div className="itself-picture" ref={frame}>
        <canvas ref={picture} role="img" aria-label={which === "autumn" ? "The cabin in July and in October, laid over each other" : "The cabin and a different place, laid over each other"} />
      </div>
      <div className="itself-words">
        <h2 id="itself-title">Or let it align itself</h2>
        <p>Held crooked, stood closer, other light, half the leaves gone: it compares the outlines, not the colours. When there is no clear winner it says so and leaves your photo alone.</p>
        <fieldset className="switch">
          <legend>Second photo</legend>
          <label>
            <input type="radio" name="itself" checked={which === "autumn"} onChange={() => reset("autumn")} />
            <span>Same place in October</span>
          </label>
          <label>
            <input type="radio" name="itself" checked={which === "elsewhere"} onChange={() => reset("elsewhere")} />
            <span>A different place</span>
          </label>
        </fieldset>
        <button type="button" className="btn primary big" aria-disabled={phase === "searching"} onClick={() => void search()}>
          <ScanSearch size={20} strokeWidth={2} aria-hidden="true" />
          Align these two
        </button>
        <figure className="map">
          <canvas ref={map} role="img" aria-label="Every turn and size, with a larger dot where the outlines fit better" />
          <figcaption>
            <span className="figures">−{everything.angle}°</span>
            <span>Turn</span>
            <span className="figures">{everything.angle}°</span>
          </figcaption>
          <div className="map-size">
            <span className="figures">{number(1 / everything.bigger, 2)}×</span>
            <span>Size</span>
            <span className="figures">{number(everything.bigger, 2)}×</span>
          </div>
        </figure>
        <p className="verdict" data-phase={phase} role="status">
          {verdict}
        </p>
      </div>
    </section>
  );
}
