"use client";
// The first screen is the product at work: two exposures of the same place, one
// of them out of register. The headline is exposed twice as well.
import { Images, RotateCcw, ScanSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { hand } from "@/editor/handover";
import { Aligner } from "@/engine/aligner";
import { type Layer, lay } from "@/engine/draw";
import { onto, type Place, type Spot, still } from "@/engine/geometry";
import { colour, levels } from "@/engine/ink";
import { scoreOf } from "@/engine/score";
import { accepted, inked } from "@/engine/shelf";
import { t } from "@/i18n";
import { toast, useCommands, useIntake } from "@/kit";
import { monthText } from "@/output/words";
import { nudge, useGrip } from "@/ui/grip";
import { RingMark } from "@/ui/Ring";
import { calm, inkOf, sharpen, useSize } from "@/ui/size";
import { letters } from "@/ui/Title";
import { useLocale } from "@/use-locale";
import { iris } from "./iris";
import { sample, sizeOf } from "./sample";

const first = { file: "hero-july", day: "2023-07-14" };
const second = { file: "hero-january", day: "2024-01-14" };
/** How the second photo lies there at the beginning. */
const apart: Place = { x: 0.052, y: -0.024, scale: 1.07, angle: -4.6 };
/** The register mark sits on the house, on both photos. */
const mark: Spot = { x: -0.052, y: 0.058 };
/**
 * When the two rings lie on each other within this many pixels, the rest is done for the visitor:
 * the last pixels, and what is left of the turn and the size. A finger covers the ring it moves.
 */
const onTop = 18;
/** Who has turned the photo far away wants to go on playing. */
const about = ({ scale, angle }: Place): boolean => Math.abs(angle) < 12 && Math.abs(Math.log(scale)) < 0.2;
/** The headline goes all the way from blunt to sharp, whatever number it starts with. */
const sharpness = (score: number): number => Math.max(0, Math.min(100, ((score - scoreOf(apart, still)) / (100 - scoreOf(apart, still))) * 100));

type State = "loading" | "apart" | "searching" | "matched";
type Look = { width: number; height: number; k: number; x: number; y: number; sky: number };
/** Width and height of the photos in parts of their diagonal. */
const [across, down] = [0.83205, 0.5547];
/** Where the roof begins, in parts of the height of the photo. */
const roof = 0.475;
/**
 * How the photo fills the stage: its sky behind the headline, which ends at
 * `words`, with house and tree in view below it. On a narrow screen the headline
 * needs more sky than the photo has, so the photo starts further down. `sky` is
 * what is missing above it.
 */
function lookAt({ width, height }: { width: number; height: number }, words: number): Look {
  const narrow = width < height * 1.1;
  const k = Math.max(width / across, (height * (narrow ? 0.8 : 1)) / down);
  const high = down * k;
  const above = narrow ? high - height : Math.max(0, Math.min((high - height) * 0.88, high * roof - words - 14));
  const y = high / 2 - above;
  return { width, height, k, x: (across * k) / 2 - (across * k - width) * (narrow ? 0.6 : 0.5), y, sky: Math.max(0, -above) };
}

/** The sky ends softly, for when the headline needs more of it than the photo has. */
function soften(image: HTMLCanvasElement): HTMLCanvasElement {
  const c = image.getContext("2d");
  if (!c) return image;
  const high = image.height * 0.12;
  const fade = c.createLinearGradient(0, 0, 0, high);
  fade.addColorStop(0, "#000");
  fade.addColorStop(1, "transparent");
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = fade;
  c.fillRect(0, 0, image.width, high);
  return image;
}

type Pictures = { layers: [Layer, Layer] };

export function Hero() {
  const language = useLocale();
  const router = useRouter();
  const hint = useId();
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const pictures = useRef<Pictures | null>(null);
  const inks = useRef<{ key: string; layers: [Layer, Layer]; ground: string; meet: GlobalCompositeOperation } | null>(null);
  const place = useRef<Place>(still);
  const strength = useRef(0);
  const shutter = useRef(1);
  const colours = useRef(false);
  const split = useRef(0.5);
  const run = useRef(0);
  const aligner = useRef<Aligner | null>(null);
  const size = useSize(stage);
  const [state, setState] = useState<State>("loading");
  /** The same, known at once: a key or a finger may come before the page is drawn anew. */
  const now = useRef<State>("loading");
  const turnTo = useCallback((next: State) => {
    now.current = next;
    setState(next);
  }, []);
  const [score, setScore] = useState(0);
  const [line, setLine] = useState(50);
  const [progress, setProgress] = useState(0);
  const [missing, setMissing] = useState(false);

  const view = useCallback((): Look | null => {
    const box = stage.current;
    const words = title.current;
    return box?.clientWidth ? lookAt({ width: box.clientWidth, height: box.clientHeight }, words ? words.offsetTop + words.offsetHeight : 0) : null;
  }, []);

  const draw = useCallback(() => {
    const target = canvas.current;
    const box = stage.current;
    const c = target?.getContext("2d");
    const look = view();
    if (!target || !box || !c || !look) return;
    const scale = sharpen(target, look);
    const ink = inkOf(box);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    c.fillStyle = ink.ground;
    c.fillRect(0, 0, target.width, target.height);
    const source = pictures.current;
    if (source) {
      const scene = () => c.setTransform(look.k * scale, 0, 0, look.k * scale, look.x * scale, look.y * scale);
      if (colours.current) {
        const [before, after] = source.layers;
        const show = (layer: Layer) => {
          scene();
          lay(c, layer);
          if (look.sky <= 0) return;
          // The uppermost rows of the photo go on to the top. They are sky.
          c.setTransform(scale, 0, 0, scale, 0, 0);
          c.drawImage(layer.image, 0, 0, layer.size.width, 8, look.x - (across * look.k) / 2, 0, across * look.k, look.sky + 1);
        };
        show({ ...after, place: place.current });
        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.beginPath();
        c.rect(0, 0, target.width * split.current, target.height);
        c.clip();
        show(before);
        c.restore();
      } else {
        const key = `${ink.first} ${ink.second}`;
        if (inks.current?.key !== key) {
          const light = ink.meet === "lighter";
          const sky = (rgba: Uint8ClampedArray) => levels(rgba, 0.6);
          const make = (layer: Layer, hex: string): Layer => ({ ...layer, image: soften(inked(layer.image, { width: 1600, height: Math.round((1600 * layer.size.height) / layer.size.width) }, { colour: colour(hex), light, levels: sky, strength: light ? 0.9 : 0.94 })) });
          inks.current = { key, layers: [make(source.layers[0], ink.first), make(source.layers[1], ink.second)], ground: ink.ground, meet: ink.meet };
        }
        c.globalCompositeOperation = ink.meet;
        c.globalAlpha = strength.current;
        scene();
        lay(c, inks.current.layers[0]);
        lay(c, { ...inks.current.layers[1], place: place.current });
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = 1;
      }
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    iris(c, target.width, target.height, shutter.current);

    // The marks and the second copy of the headline move exactly like the photo.
    const { x, y, scale: zoom, angle } = place.current;
    const pin = onto(place.current, mark);
    const style = root.current?.style;
    style?.setProperty("--base-x", `${look.x + mark.x * look.k}px`);
    style?.setProperty("--base-y", `${look.y + mark.y * look.k}px`);
    style?.setProperty("--pin-x", `${look.x + pin.x * look.k}px`);
    style?.setProperty("--pin-y", `${look.y + pin.y * look.k}px`);
    style?.setProperty("--pin", `rotate(${angle}deg) scale(${zoom})`);
    if (title.current) {
      style?.setProperty("--copy-origin", `${look.x - title.current.offsetLeft}px ${look.y - title.current.offsetTop}px`);
      style?.setProperty("--copy", `translate(${x * look.k}px, ${y * look.k}px) rotate(${angle}deg) scale(${zoom})`);
    }
  }, [view]);

  /** Moves the photo there, measures how well it fits, and shows both. */
  const put = useCallback(
    (next: Place) => {
      place.current = next;
      const value = pictures.current ? scoreOf(next, still) : 0;
      root.current?.style.setProperty("--score", String(Math.round(value)));
      root.current?.style.setProperty("--sharp", String(Math.round(sharpness(value))));
      setScore(value);
      draw();
    },
    [draw],
  );

  /** One animation at a time; starting another one stops it. */
  const animate = useCallback((long: number, step: (t: number) => void): Promise<boolean> => {
    run.current += 1;
    const mine = run.current;
    return new Promise((resolve) => {
      if (calm() || long <= 0) {
        step(1);
        resolve(true);
        return;
      }
      const began = performance.now();
      const tick = (now: number) => {
        if (mine !== run.current) return resolve(false);
        const t = Math.min(1, Math.max(0, now - began) / long);
        step(t);
        if (t < 1) requestAnimationFrame(tick);
        else resolve(true);
      };
      requestAnimationFrame(tick);
    });
  }, []);
  const glide = useCallback(
    (to: Place, long: number) => {
      const from = place.current;
      return animate(long, (t) => {
        const e = 1 - (1 - t) ** 3;
        put({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, scale: from.scale + (to.scale - from.scale) * e, angle: from.angle + (to.angle - from.angle) * e });
      });
    },
    [animate, put],
  );

  const develop = useCallback(async () => {
    const [before, after] = await Promise.all([sample(first.file), sample(second.file)]);
    const layers: [Layer, Layer] = [
      { image: before, size: sizeOf(before), place: still },
      { image: after, size: sizeOf(after), place: still },
    ];
    pictures.current = { layers };
    // The one big moment: the print develops in place, then slips.
    put(calm() ? apart : still);
    await animate(420, (t) => {
      strength.current = t;
      draw();
    });
    turnTo("apart");
    await glide(apart, 620);
  }, [animate, draw, glide, put, turnTo]);

  useEffect(() => {
    setMissing(false);
    develop().catch(() => setMissing(true));
    return () => {
      run.current += 1;
      aligner.current?.close();
      aligner.current = null;
    };
  }, [develop]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new size needs a new drawing
  useEffect(draw, [draw, size]);
  useEffect(() => {
    // The theme is a class on the root element.
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [draw]);

  // One finger may scroll the page. Two of them turn the photo, and the page must not take that for scrolling.
  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const hold = (event: TouchEvent) => {
      if (event.touches.length > 1 && event.cancelable) event.preventDefault();
    };
    box.addEventListener("touchstart", hold, { passive: false });
    box.addEventListener("touchmove", hold, { passive: false });
    return () => {
      box.removeEventListener("touchstart", hold);
      box.removeEventListener("touchmove", hold);
    };
  }, []);

  const shut = useCallback(async () => {
    // The line waits in the middle. From now on it belongs to whoever takes it, even before the shutter opens again.
    split.current = 0.5;
    setLine(50);
    turnTo("matched");
    if (!(await animate(190, (t) => {
      shutter.current = 1 - t * t;
      draw();
    }))) return;
    colours.current = true;
    await animate(300, (t) => {
      shutter.current = 1 - (1 - t) ** 2;
      draw();
    });
  }, [animate, draw, turnTo]);

  const settle = useCallback(async () => {
    const look = view();
    if (now.current !== "apart" || !pictures.current || !look || !about(place.current)) return;
    const pin = onto(place.current, mark);
    if (Math.hypot(pin.x - mark.x, pin.y - mark.y) * look.k > onTop) return;
    // Slow enough to see how the last turn makes the headline sharp. Another key in the meantime means that somebody is still at it.
    if (await glide(still, 200 + 10 * (100 - scoreOf(place.current, still)))) await shut();
  }, [glide, shut, view]);

  const takeApart = () => {
    colours.current = false;
    shutter.current = 1;
    turnTo("apart");
    void glide(apart, 420);
  };

  const search = async () => {
    const source = pictures.current;
    if (!source || now.current !== "apart") return;
    // The photo may still be on its way.
    run.current += 1;
    turnTo("searching");
    setProgress(0);
    try {
      aligner.current ??= new Aligner();
      const [before, after] = source.layers;
      void aligner.current.learn(first.file, before.image, before.size);
      void aligner.current.learn(second.file, after.image, after.size);
      const { match } = await aligner.current.align(first.file, second.file, "usual", setProgress);
      if (await glide(match.place, 520)) await shut();
    } catch {
      turnTo("apart");
      toast.error(t("The alignment stopped."), { description: t("Try again, or move the photo by hand.") });
    }
  };

  const spot = (x: number, y: number): Spot => {
    const edge = stage.current?.getBoundingClientRect();
    const look = view();
    return edge && look ? { x: (x - edge.left - look.x) / look.k, y: (y - edge.top - look.y) / look.k } : { x: 0, y: 0 };
  };
  const grip = useGrip({
    spot,
    place: () => place.current,
    pivot: () => onto(place.current, mark),
    begin: () => {
      run.current += 1;
    },
    // A finger may still be down when the search is started with the other hand.
    change: (next) => {
      if (now.current === "apart") put(next);
    },
    end: () => void settle(),
  });
  const free = state === "apart";
  const grab = (event: PointerEvent, part: "move" | "turn") => {
    if (now.current !== "apart") return;
    event.stopPropagation();
    grip[part].onPointerDown(event);
    // From now on the keys belong to the photo.
    ring.current?.setAttribute("data-by-hand", "");
    ring.current?.focus({ preventScroll: true });
    event.preventDefault();
  };

  const press = (event: KeyboardEvent) => {
    event.currentTarget.removeAttribute("data-by-hand");
    const look = view();
    if (now.current !== "apart" || !look) return;
    const next = nudge(event, place.current, onto(place.current, mark), 2 / look.k);
    if (!next) return;
    event.preventDefault();
    run.current += 1;
    put(next);
  };

  const intake = useIntake({
    accept: accepted,
    multiple: true,
    dropText: t("Drop to line them up"),
    onFiles: async (files) => {
      try {
        await hand({ files });
        router.push("/editor/");
      } catch {
        toast.error(t("This browser does not let the page keep files."), { description: t("Open the editor and add your photos there.") });
      }
    },
  });
  const takeAlong = async () => {
    await hand({ samples: [{ ...first, place: still }, { ...second, place: place.current }] }).catch(() => undefined);
    router.push("/editor/");
  };
  useCommands([
    { id: "add", title: t("Line up your own photos"), group: t("Photos"), keys: "mod+o", run: intake.pick },
    { id: "align", title: t("Let it align itself"), group: t("Photos"), run: () => void search(), when: free },
  ]);

  const shown = Math.round(score);
  const matched = state === "matched";
  const [july, january] = [monthText(first.day, language), monthText(second.day, language)];
  return (
    <section ref={root} className="hero" data-state={state} aria-labelledby="hero-title" style={{ "--sharp": 0, "--score": 0, "--letters": letters(t("Before and after, lined up.")) } as CSSProperties}>
      {intake.field}
      <div
        ref={stage}
        className="hero-stage"
        onPointerDown={(event) => grab(event, "move")}
        onPointerMove={grip.move.onPointerMove}
        onPointerUp={grip.move.onPointerUp}
        onPointerCancel={grip.move.onPointerCancel}
      >
        {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas cannot take the focus, and the ring speaks for it */}
        <canvas ref={canvas} aria-hidden="true" />
        <div className="hero-copy" aria-hidden="true" data-user-content="">
          <span>{t("Before and after, lined up.")}</span>
        </div>
        <h1 id="hero-title" ref={title}>
          Before and after, lined up.
        </h1>
        {!matched && (
          <>
            <div className="mark mark-first">
              <RingMark kind="first" />
            </div>
            <div
              ref={ring}
              className="mark mark-second"
              role="application"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: this is a control of its own, moved with the arrow keys
              tabIndex={0}
              aria-label="Red photo"
              aria-describedby={hint}
              onKeyDown={press}
              onBlur={(event) => event.currentTarget.removeAttribute("data-by-hand")}
              onKeyUp={() => void settle()}
              onPointerDown={(event) => grab(event, "move")}
            >
              <RingMark kind="second" />
              <span
                className="mark-knob"
                onPointerDown={(event) => grab(event, "turn")}
              />
            </div>
          </>
        )}
        {matched && (
          <div className="hero-wipe" dir="ltr" style={{ "--line": `${line}%` } as CSSProperties}>
            <span className="hero-line" aria-hidden="true" />
            <span className="hero-month" data-user-content="" data-gone={line < 16 || undefined}>
              {july}
            </span>
            <span className="hero-month" data-user-content="" data-gone={line > 84 || undefined}>
              {january}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={0.5}
              value={line}
              aria-label={t("Line between the photos")}
              aria-valuetext={`${Math.round(line)} %`}
              onChange={(event) => {
                const next = Number(event.target.value);
                split.current = next / 100;
                setLine(next);
                draw();
              }}
            />
          </div>
        )}
      </div>

      <div className="console">
        <span className="console-rail" aria-hidden="true" />
        <p className="console-score">
          <span>Match</span> <strong className="figures">{shown.toLocaleString(language)}</strong>
        </p>
        <p className="unseen" id={hint}>
          {t("Arrow keys move it, comma and full stop turn it, plus and minus change its size. With Shift the steps are larger.")}
        </p>
        {missing || state === "searching" || matched ? (
          <p className="console-hint">
            {missing
              ? t("The sample photos did not load. You can still line up your own.")
              : matched
                ? t("They match. Pull the line to go from {first} to {second}.", { first: july, second: january })
                : t("Trying every turn and size: {percent} %", { percent: Math.round(progress * 100) })}
          </p>
        ) : (
          <>
            <p className="console-hint for-mouse">{t("Drag the red photo until both are one. Pull the knob on its ring to turn it.")}</p>
            <p className="console-hint for-touch">{t("Drag the red ring onto the other one. Two fingers turn and resize the photo.")}</p>
          </>
        )}
        <div className="console-actions">
          {matched ? (
            <>
              <button type="button" className="btn plain" onClick={takeApart}>
                <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
                Take them apart
              </button>
              <button type="button" className="btn" onClick={() => void takeAlong()}>
                Open this in the editor
              </button>
            </>
          ) : (
            <button type="button" className="btn" aria-disabled={!free} onClick={() => void search()}>
              <ScanSearch size={19} strokeWidth={2} aria-hidden="true" />
              Let it align itself
            </button>
          )}
          <button type="button" className="btn primary" onClick={intake.pick}>
            <Images size={19} strokeWidth={2} aria-hidden="true" />
            Line up your own photos
          </button>
        </div>
      </div>
      <Spoken score={shown} matched={matched} />
    </section>
  );
}

/** Says the score once the photo has come to rest. */
function Spoken({ score, matched }: { score: number; matched: boolean }) {
  const [text, setText] = useState("");
  const early = useRef(true);
  useEffect(() => {
    const timer = setTimeout(() => {
      // The first number is on screen anyway. Only changes are worth saying.
      if (early.current) early.current = false;
      else setText(matched ? t("The photos match.") : t("Match {score}", { score }));
    }, 900);
    return () => clearTimeout(timer);
  }, [score, matched]);
  return (
    <p className="unseen" aria-live="polite">
      {text}
    </p>
  );
}
