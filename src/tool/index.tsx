"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  FileCode2,
  Images,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { Studio, Formats, Slider, type Format } from "./Studio";
import { clamp, download, message } from "./media";
import {
  fresh,
  interactive,
  layer,
  render,
  type Frame,
  type Mode,
} from "./frame";
import { loadImage } from "./photos";
import "./studio.css";
import "./camera.css";

const demo = ["Summer", "Autumn", "Winter"].map((name, i) => ({
  name,
  sample: i / 2,
  ...fresh,
}));
const midpoint = { time: 2 };
const modes: Mode[] = ["Wipe", "Fade", "Time-lapse"];
function Photo({ item }: { item: Frame }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    c.fillStyle = "#0b0b0d";
    c.fillRect(0, 0, 240, 135);
    layer(c, 240, 135, item);
  }, [item]);
  return <canvas width={240} height={135} ref={ref} />;
}
function CameraPanel({
  reference,
  onSave,
  onExit,
  stream,
  format,
}: {
  reference?: Frame;
  onSave: (data: HTMLCanvasElement) => void;
  onExit: () => void;
  stream: MediaStream;
  format: Format;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [opacity, setOpacity] = useState(42);
  const [ready, setReady] = useState(false);
  const [width, height] = format.split(":").map((v) => Number(v) * 100);
  useEffect(() => {
    if (reference)
      layer(overlay.current!.getContext("2d")!, width, height, reference);
    const v = video.current!;
    v.srcObject = stream;
    return () => {
      v.srcObject = null;
    };
  }, [reference, stream, width, height]);
  function capture() {
    const v = video.current!;
    if (!v.videoWidth) return;
    const source = document.createElement("canvas");
    source.width = v.videoWidth;
    source.height = v.videoHeight;
    source.getContext("2d")!.drawImage(v, 0, 0);
    onSave(source);
  }
  return (
    <div
      className="gf-camera"
      role="dialog"
      aria-label="Camera capture"
      aria-modal="true"
    >
      <div className="cut-player">
        <div className="cut-bar">
          <strong>
            {reference ? "Align with first frame" : "Capture your first frame"}
          </strong>
          <button
            type="button"
            className="cut-icon"
            onClick={onExit}
            aria-label="Close camera"
          >
            <X size={16} />
          </button>
        </div>
        <div
          className="gf-live"
          style={{
            aspectRatio: width + "/" + height,
            width: "min(100%, " + (width / height) * 53 + "vh)",
          }}
        >
          <video
            ref={video}
            muted
            autoPlay
            playsInline
            onLoadedData={() => setReady(true)}
          />
          <canvas
            ref={overlay}
            width={width}
            height={height}
            style={{ opacity: opacity / 100 }}
          />
        </div>
        <div className="cut-bar">
          {reference && (
            <Slider
              label="Guide"
              value={opacity}
              unit="%"
              onChange={setOpacity}
            />
          )}
          <button
            type="button"
            className="cut-action cut-save"
            disabled={!ready}
            onClick={capture}
          >
            <Camera size={16} />
            Capture
          </button>
        </div>
      </div>
    </div>
  );
}

export default function GhostFrame() {
  const file = useRef<HTMLInputElement>(null);
  const [frames, setFrames] = useState<Frame[]>(demo);
  const [index, setIndex] = useState(2);
  const [format, setFormat] = useState<Format>("16:9");
  const [mode, setMode] = useState<Mode>("Wipe");
  const [labels, setLabels] = useState(true);
  const [smooth, setSmooth] = useState(true);
  const [seconds, setSeconds] = useState(4);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [seek, setSeek] = useState(midpoint);
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const sample = frames[0].sample !== undefined;
  const frame = frames[index];
  const full = frames.length >= 18;
  useEffect(() => {
    if (!camera) return;
    function close(e: KeyboardEvent) {
      if (e.key === "Escape") setCamera(null);
    }
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("keydown", close);
      camera.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);
  async function open() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera capture needs a secure connection and a supported browser. You can still import photos.",
      );
      return;
    }
    setReading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 } },
        audio: false,
      });
      setCamera(stream);
    } catch {
      setError(
        "Camera unavailable. Allow camera access in your browser or import photos instead.",
      );
    } finally {
      setReading(false);
    }
  }
  function choose(i: number, list = frames, view = mode, len = seconds) {
    setFrames(list);
    setIndex(i);
    setMode(view);
    setSeek({
      time:
        view === "Time-lapse"
          ? (len * i) / Math.max(1, list.length - 1)
          : len / 2,
    });
  }
  function append(newFrames: Frame[]) {
    const list = (sample ? [] : frames).concat(newFrames);
    choose(list.length - 1, list, "Wipe");
  }
  function update(data: Partial<Frame>) {
    const list = frames.slice();
    list[index] = { ...frame, ...data };
    setFrames(list);
  }
  function move(by: number) {
    const list = frames.slice();
    list.splice(index, 1);
    list.splice(index + by, 0, frame);
    choose(index + by, list);
  }
  function reset() {
    if (!sample && !window.confirm("Replace your photos with the sample?"))
      return;
    choose(2, demo, "Wipe", 4);
    setSeconds(4);
    setFormat("16:9");
    setError("");
    setSmooth(true);
    setLabels(true);
  }
  async function load(files: File[]) {
    if (!files.length) return;
    if ((sample ? 0 : frames.length) + files.length > 18) {
      setError("Keep the sequence to 18 photos or fewer.");
      return;
    }
    setReading(true);
    setError("");
    try {
      const images: Frame[] = [];
      for (const item of files)
        images.push({
          ...fresh,
          name: item.name,
          source: await loadImage(item),
        });
      append(images);
    } catch (e) {
      setError(message(e));
    } finally {
      setReading(false);
    }
  }
  function exportHTML() {
    const [x, y] = format.split(":").map(Number);
    try {
      const html = interactive(frames, index, x * 108, y * 108);
      download(new Blob([html], { type: "text/html" }), "comparison.html");
    } catch (e) {
      setError(message(e));
    }
  }
  const round = (v: number) => Math.round(clamp(v, -75, 75) * 10) / 10;
  return (
    <>
      {camera && (
        <div className="ghostframe cut-studio">
          <CameraPanel
            stream={camera}
            reference={sample ? undefined : frames[0]}
            format={format}
            onSave={(source) => {
              append([
                {
                  ...fresh,
                  source,
                  name: "Camera " + (sample ? 1 : frames.length + 1),
                },
              ]);
              setCamera(null);
            }}
            onExit={() => setCamera(null)}
          />
        </div>
      )}
      <div inert={Boolean(camera)}>
        <Studio
          slug="ghostframe"
          title="Before & after studio"
          subtitle="Match two photos, capture a new angle or animate a whole sequence."
          badge={
            sample
              ? "Season study"
              : frames.length === 1
                ? "Add another photo"
                : mode
          }
          name="ghostframe"
          format={format}
          duration={seconds}
          seek={seek}
          waiting={reading}
          error={error}
          draw={(c, w, h, t) =>
            render(
              c,
              w,
              h,
              frames,
              index,
              mode === "Time-lapse" ? t / seconds : 1 - t / seconds,
              mode,
              labels,
              smooth,
            )
          }
          drag={(_x, _y, dx, dy) =>
            update({
              x: round(frame.x + dx * 100),
              y: round(frame.y + dy * 100),
            })
          }
          actions={
            <>
              <input
                ref={file}
                type="file"
                hidden
                accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                multiple
                onChange={(e) => {
                  void load(Array.from(e.target.files || []));
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="cut-icon"
                title="Reset sample"
                onClick={reset}
                aria-label="Reset sample"
              >
                <RotateCcw size={15} />
              </button>
              <button
                type="button"
                className="cut-action"
                disabled={full}
                onClick={() => void open()}
              >
                <Camera size={16} />
                Camera
              </button>
              <button
                type="button"
                className="cut-action cut-save"
                disabled={full}
                onClick={() => file.current?.click()}
              >
                <Images size={16} />
                {sample ? "Import photos" : "Add photos"}
              </button>
            </>
          }
          timeline={
            <>
              <h2>
                Photo strip{" "}
                <span className="cut-mono">{frames.length} / 18</span>
              </h2>
              <div className="cut-films">
                {frames.map((item, i) => (
                  <button
                    type="button"
                    aria-pressed={index === i}
                    title={item.name}
                    onClick={() => choose(i)}
                    key={i}
                  >
                    <Photo item={item} />
                    <span>
                      {i === 0 ? "Reference" : i + 1} · {item.name}
                    </span>
                  </button>
                ))}
              </div>
              <div className="cut-row">
                <button
                  type="button"
                  className="cut-icon"
                  aria-label="Move earlier"
                  disabled={index === 0}
                  onClick={() => move(-1)}
                >
                  <ArrowLeft size={14} />
                </button>
                <button
                  type="button"
                  className="cut-icon"
                  aria-label="Move later"
                  disabled={index === frames.length - 1}
                  onClick={() => move(1)}
                >
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  className="cut-action"
                  disabled={frames.length === 1}
                  onClick={() =>
                    choose(
                      Math.max(0, index - 1),
                      frames.filter((_, i) => i !== index),
                    )
                  }
                >
                  <Trash2 size={15} />
                  Remove
                </button>
              </div>
              <p className="cut-small" style={{ marginTop: 10 }}>
                The first photo is the reference. Select another to compare it.{" "}
                {sample
                  ? "Import or capture your first photo to replace the demo."
                  : "Use the camera to line up the next shot with a translucent guide."}
              </p>
            </>
          }
          controls={
            <>
              <section>
                <h2>Playback</h2>
                <div className="cut-options">
                  {modes.map((m) => (
                    <button
                      type="button"
                      key={m}
                      aria-pressed={m === mode}
                      onClick={() => choose(index, frames, m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                {mode === "Wipe" && (
                  <label className="cut-check">
                    <input
                      type="checkbox"
                      checked={labels}
                      onChange={(e) => setLabels(e.target.checked)}
                    />
                    Before and after labels
                  </label>
                )}
                {mode === "Time-lapse" && (
                  <label className="cut-check">
                    <input
                      type="checkbox"
                      checked={smooth}
                      onChange={(e) => setSmooth(e.target.checked)}
                    />
                    Blend between frames
                  </label>
                )}
                <Slider
                  label="Duration"
                  value={seconds}
                  unit="s"
                  min={1}
                  max={24}
                  step={0.5}
                  onChange={(s) => {
                    setSeconds(s);
                    choose(index, frames, mode, s);
                  }}
                />
                <Formats value={format} set={setFormat} />
              </section>
              <section>
                <h2>
                  Align photo {index + 1}
                  <button
                    type="button"
                    className="cut-icon"
                    title="Reset alignment"
                    aria-label="Reset alignment"
                    onClick={() => update(fresh)}
                  >
                    <RotateCcw size={15} />
                  </button>
                </h2>
                <p className="cut-small">
                  Drag the canvas to position the selected photo. Use Fade at
                  the midpoint for a translucent overlay.
                </p>
                <Slider
                  label="Zoom"
                  min={50}
                  max={260}
                  value={frame.zoom}
                  unit="%"
                  onChange={(zoom) => update({ zoom })}
                />
                <Slider
                  label="Rotation"
                  min={-180}
                  max={180}
                  step={0.5}
                  unit="°"
                  value={frame.rotate}
                  onChange={(rotate) => update({ rotate })}
                />
                <div className="cut-pair">
                  <Slider
                    label="X"
                    min={-75}
                    max={75}
                    step={0.1}
                    unit="%"
                    value={frame.x}
                    onChange={(x) => update({ x })}
                  />
                  <Slider
                    label="Y"
                    min={-75}
                    max={75}
                    step={0.1}
                    unit="%"
                    value={frame.y}
                    onChange={(y) => update({ y })}
                  />
                </div>
              </section>
              <section>
                <h2>Interactive comparison</h2>
                <p className="cut-small">
                  Export the aligned pair with a draggable slider. The HTML file
                  includes both photos.
                </p>
                <button
                  type="button"
                  className="cut-action"
                  disabled={frames.length < 2}
                  onClick={exportHTML}
                >
                  <FileCode2 size={16} />
                  Download HTML
                </button>
              </section>
            </>
          }
        />
      </div>
    </>
  );
}
