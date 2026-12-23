import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Camera,
  Clapperboard,
  Play,
  Pause,
  Square,
  Download,
} from "lucide-react";
import { type WipeCaptions, wipeCaptions } from "./frame";
import {
  capturePNG,
  clamp,
  dimensions,
  download,
  type Format,
  MediaError,
  message,
  timeFormatter,
} from "./media";

export type Ctx = CanvasRenderingContext2D;
export type Draw = (
  c: Ctx,
  w: number,
  h: number,
  time: number,
  captions?: WipeCaptions,
) => void;
type Playback =
  | { mode: "ready" | "playing"; captions?: never }
  | { mode: "exporting"; captions: WipeCaptions };

export function Formats({
  value,
  set,
}: {
  value: Format;
  set: (v: Format) => void;
}) {
  return (
    <div className="cut-options">
      {(["16:9", "1:1", "9:16", "4:5"] as const).map((f) => (
        <button
          type="button"
          key={f}
          aria-pressed={value === f}
          onClick={() => set(f)}
        >
          {f}
        </button>
      ))}
    </div>
  );
}
export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const lang = useLocale();
  const [display, spoken] = useMemo(() => {
    if (unit === "s" || unit === "°") {
      const name = unit === "s" ? "second" : "degree";
      const format = (unitDisplay: "narrow" | "short" | "long") =>
        new Intl.NumberFormat(lang, { style: "unit", unit: name, unitDisplay })
          .format(value);
      return [
        format(unit === "s" && lang !== "en" ? "short" : "narrow"),
        format("long"),
      ];
    }
    const text =
      unit === "%"
        ? new Intl.NumberFormat(lang, {
            style: "percent",
            maximumFractionDigits: 1,
          }).format(value / 100)
        : value.toLocaleString(lang) + unit;
    return [text, text];
  }, [lang, unit, value]);
  return (
    <label className="cut-slider" htmlFor={id}>
      <span>
        {label}{" "}
        <output translate="no">{display}</output>
      </span>
      <input
        id={id}
        translate="no"
        aria-label={t(label)}
        aria-valuetext={spoken}
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}

type Props = {
  slug: string;
  title: ReactNode;
  subtitle: string;
  name: string;
  actions: ReactNode;
  controls: ReactNode;
  timeline?: ReactNode;
  badge: string;
  draw: Draw;
  duration: number;
  format: Format;
  audio?: AudioBuffer | null;
  audioStart?: number;
  audioLoop?: boolean;
  error: string;
  setError: (value: string) => void;
  size: number;
  setSize: (size: number) => void;
  cameraPending: boolean;
  seek?: { time: number };
  waiting?: boolean;
  beforePreview?: ReactNode;
  overlay?: ReactNode;
  drag: (dx: number, dy: number) => void;
};

function recordingFormat(hasSound: boolean) {
  const choices = hasSound
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
        "video/mp4",
      ]
    : [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4",
      ];
  return typeof MediaRecorder === "undefined"
    ? ""
    : choices.find((v) => MediaRecorder.isTypeSupported(v));
}

export function Studio({
  slug,
  title,
  subtitle,
  name,
  actions,
  controls,
  timeline,
  badge,
  draw,
  duration,
  format,
  audio,
  audioStart = 0,
  audioLoop = false,
  error: fault,
  setError: setFault,
  size,
  setSize,
  cameraPending,
  seek,
  waiting,
  beforePreview,
  overlay,
  drag,
}: Props) {
  const lang = useLocale();
  const timecode = useMemo(() => timeFormatter(lang), [lang]);
  const percent = useMemo(
    () => new Intl.NumberFormat(lang, { style: "percent" }),
    [lang],
  );
  const spokenTime = useMemo(
    () =>
      new Intl.NumberFormat(lang, {
        style: "unit",
        unit: "second",
        unitDisplay: "long",
        maximumFractionDigits: 1,
      }),
    [lang],
  );
  const ref = useRef<HTMLCanvasElement>(null);
  const stop = useRef<((abort?: boolean) => void) | null>(null);
  const [{ mode, captions }, setPlayback] = useState<Playback>({ mode: "ready" });
  const [time, setTime] = useState(0);
  const exporting = mode === "exporting";
  const { w, h } = dimensions(format, size);
  const movable = !exporting && !waiting;
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  function endDrag(e: React.PointerEvent<HTMLCanvasElement>) {
    if (pointer.current?.id === e.pointerId) pointer.current = null;
  }
  const displayTime = clamp(time, 0, duration);
  const progress = Math.floor((100 * displayTime) / duration);
  const playAction = t(
    exporting ? "Cancel export" : mode === "ready" ? "Play" : "Pause",
  );

  // The preview follows the live locale. A recording keeps its starting captions.
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    function paint() {
      c.save();
      try {
        draw(c, w, h, displayTime, captions);
      } finally {
        c.restore();
      }
    }
    paint();
    if (lang === "en" || mode !== "ready") return;
    document.fonts?.addEventListener("loadingdone", paint);
    return () => document.fonts?.removeEventListener("loadingdone", paint);
  }, [draw, w, h, displayTime, captions, mode, lang]);
  useEffect(() => {
    const cancel = () => {
      if (document.hidden && stop.current) {
        stop.current(true);
        setFault("Playback stopped. Keep this tab visible while recording.");
      }
    };
    document.addEventListener("visibilitychange", cancel);
    return () => {
      document.removeEventListener("visibilitychange", cancel);
      stop.current?.(true);
    };
  }, [
    duration,
    seek,
    audio,
    audioStart,
    format,
    draw,
    waiting,
    cameraPending,
    setFault,
  ]);
  useEffect(() => {
    if (!seek) return;
    const frame = requestAnimationFrame(() => setTime(seek.time));
    return () => cancelAnimationFrame(frame);
  }, [seek]);

  async function run(record: boolean) {
    if (stop.current) {
      stop.current(true);
      return;
    }
    setFault("");
    let stream: MediaStream | undefined, rec: MediaRecorder | undefined;
    let ctx: AudioContext | undefined;
    let frame = 0,
      ended = false,
      discard = false;
    const chunks: Blob[] = [];
    const startAt = record || displayTime >= duration - 0.005 ? 0 : displayTime;
    function cleanup() {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") void ctx.close();
    }
    function done(abort = false) {
      if (ended) return;
      discard = abort;
      ended = true;
      stop.current = null;
      cancelAnimationFrame(frame);
      if (rec && rec.state !== "inactive") rec.stop();
      else cleanup();
      setPlayback({ mode: "ready" });
    }
    stop.current = done;
    try {
      const canvas = ref.current!;
      const session: Playback = record
        ? { mode: "exporting", captions: wipeCaptions() }
        : { mode: "playing" };
      setPlayback(session);
      setTime(startAt);
      if (record) {
        const mime = recordingFormat(Boolean(audio));
        if (!mime || !canvas.captureStream)
          throw new MediaError(
            "Video export needs canvas recording. Try a current Chrome, Edge, Firefox or Safari browser.",
          );
        stream = canvas.captureStream(30);
      }
      let src: AudioBufferSourceNode | undefined;
      if (audio) {
        ctx = new AudioContext();
        await ctx.resume();
        if (ended) return;
        src = ctx.createBufferSource();
        src.buffer = audio;
        src.loop = audioLoop;
        if (stream) {
          const destination = ctx.createMediaStreamDestination();
          src.connect(destination);
          destination.stream
            .getAudioTracks()
            .forEach((track) => stream!.addTrack(track));
        } else {
          src.connect(ctx.destination);
        }
      }
      if (stream) {
        rec = new MediaRecorder(stream, {
          mimeType: recordingFormat(Boolean(audio)),
          videoBitsPerSecond: size === 720 ? 6000000 : 11000000,
        });
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        rec.onerror = () => {
          discard = true;
          done(true);
          setFault("Recording failed. Try 720p or another browser.");
        };
        rec.onstop = () => {
          cleanup();
          if (discard) return;
          try {
            const mime = rec!.mimeType || chunks[0]?.type || "video/webm";
            download(
              new Blob(chunks, { type: mime }),
              name + (mime.includes("mp4") ? ".mp4" : ".webm"),
            );
          } catch (e) {
            setFault(
              message(e, "Recording failed. Try 720p or another browser."),
            );
          }
        };
        rec.start();
      }
      const c = canvas.getContext("2d")!;
      c.save();
      try {
        draw(c, w, h, startAt, session.captions);
      } finally {
        c.restore();
      }
      src?.start(0, audioStart + startAt);
      const began = performance.now();
      function tick(now: number) {
        if (ended) return;
        const t = startAt + Math.max(0, (now - began) / 1000);
        setTime(Math.min(duration, t));
        if (t >= duration) {
          done();
          return;
        }
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    } catch (e) {
      done(true);
      setFault(
        message(
          e,
          record
            ? "Recording failed. Try 720p or another browser."
            : "Playback failed. Try another browser.",
        ),
      );
    }
  }

  async function image() {
    setFault("");
    try {
      const blob = await capturePNG(ref.current!);
      if (ref.current) download(blob, name + ".png");
    } catch {
      setFault("Could not capture the image.");
    }
  }

  return (
    <div className={slug + " cut-studio"}>
      <div className="cut-head">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <fieldset disabled={exporting || waiting} className="cut-row">
          {actions}
        </fieldset>
      </div>
      {fault && (
        <div className="cut-error" role="alert">
          <span translate="no">{t(fault)}</span>
          <button type="button" onClick={() => setFault("")}>
            Dismiss
          </button>
        </div>
      )}
      <div className="cut-grid">
        <section className="cut-main">
          <div className="cut-player">
            <div className="cut-bar">
              <span className="cut-badge" translate="no">
                <i />
                {t(exporting ? "Recording" : badge)}
              </span>
              <div className="cut-row">
                <span className="cut-dims">
                  {w} × {h}
                </span>
                <select
                  className="cut-resolution"
                  aria-label="Export resolution"
                  disabled={mode !== "ready"}
                  value={size}
                  onChange={(e) => setSize(+e.target.value)}
                >
                  <option value={720}>720p</option>
                  <option value={1080}>1080p</option>
                </select>
                <button
                  type="button"
                  className="cut-icon"
                  aria-label="Save current frame as PNG"
                  title="Save frame as PNG"
                  disabled={exporting || waiting}
                  onClick={image}
                >
                  <Camera size={16} />
                </button>
              </div>
            </div>
            {beforePreview}
            <div className="cut-shell">
              <div
                className="cut-screen"
                style={{ width: "min(100%, " + (w / h) * 59 + "vh)" }}
              >
                <canvas
                  ref={ref}
                  width={w}
                  height={h}
                  translate="no"
                  aria-label={t(name + " video preview")}
                  aria-describedby="gf-alignment"
                  tabIndex={movable ? 0 : -1}
                  onKeyDown={(e) => {
                    if (!movable || e.altKey || e.ctrlKey || e.metaKey) return;
                    const step = e.shiftKey ? 1 : 0.1;
                    const dx =
                      e.key === "ArrowLeft"
                        ? -step
                        : e.key === "ArrowRight"
                          ? step
                          : 0;
                    const dy =
                      e.key === "ArrowUp"
                        ? -step
                        : e.key === "ArrowDown"
                          ? step
                          : 0;
                    if (dx || dy) {
                      e.preventDefault();
                      drag(dx, dy);
                    }
                  }}
                  style={{
                    touchAction: movable ? "none" : "auto",
                    cursor: movable ? "move" : "default",
                  }}
                  onPointerDown={(e) => {
                    if (!movable || e.button !== 0 || !e.isPrimary) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    pointer.current = {
                      id: e.pointerId,
                      x: e.clientX,
                      y: e.clientY,
                    };
                  }}
                  onPointerCancel={endDrag}
                  onPointerUp={endDrag}
                  onLostPointerCapture={endDrag}
                  onPointerMove={(e) => {
                    const last = pointer.current;
                    if (!movable || last?.id !== e.pointerId) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    if (!r.width || !r.height) return;
                    // Keep sub-step movement for slow drags and scaled touch screens.
                    const dx =
                      Math.round(((e.clientX - last.x) * 1000) / r.width) / 10;
                    const dy =
                      Math.round(((e.clientY - last.y) * 1000) / r.height) / 10;
                    last.x += (dx * r.width) / 100;
                    last.y += (dy * r.height) / 100;
                    if (dx || dy) drag(dx, dy);
                  }}
                />
                {overlay}
              </div>
            </div>
            <div className="cut-transport" dir="ltr">
              <button
                type="button"
                className="cut-icon cut-play"
                disabled={waiting || cameraPending}
                translate="no"
                title={playAction}
                aria-label={playAction}
                onClick={() => void run(false)}
              >
                {exporting ? (
                  <Square size={16} />
                ) : mode === "ready" ? (
                  <Play size={16} fill="currentColor" />
                ) : (
                  <Pause size={16} fill="currentColor" />
                )}
              </button>
              <span>{timecode(displayTime)}</span>
              <input
                type="range"
                translate="no"
                aria-label={t("Seek preview")}
                aria-valuetext={spokenTime.format(Math.floor(displayTime * 10) / 10)}
                min={0}
                max={duration}
                step={0.01}
                value={displayTime}
                disabled={exporting}
                onChange={(e) => {
                  stop.current?.(true);
                  setTime(+e.target.value);
                }}
              />
              <span>{timecode(duration)}</span>
              <button
                type="button"
                className="cut-action cut-save"
                dir="auto"
                disabled={waiting || cameraPending || mode === "playing"}
                onClick={() => void run(true)}
              >
                {exporting ? (
                  <>
                    <Square size={15} />
                    <span translate="no">
                      {t("Cancel")} <bdi>{percent.format(progress / 100)}</bdi>
                    </span>
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    Export video
                  </>
                )}
              </button>
            </div>
          </div>
          <p className="cut-hint" role="status" translate="no">
            <Clapperboard size={14} />{" "}
            {t(
              waiting
                ? "Reading your file…"
                : exporting
                  ? "Keep this tab visible until your video downloads."
                  : "Your browser records video in real time as WebM or MP4. Use the camera icon above the preview to save a frame as PNG.",
            )}
          </p>
          {timeline && (
            <fieldset className="cut-timeline" disabled={exporting || waiting}>
              {timeline}
            </fieldset>
          )}
        </section>
        <fieldset className="cut-controls" disabled={exporting || waiting}>
          {controls}
        </fieldset>
      </div>
    </div>
  );
}
