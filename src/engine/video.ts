// Makes a video picture by picture. Where the browser lets us use its H.264
// encoder, that is faster than watching the video, keeps going in a background
// tab, and gives an MP4 file with a known length. Elsewhere the canvas is
// recorded while it plays.

import type { Pen } from "./draw";
import type { Size } from "./geometry";
import { mux, type Shot } from "./mp4";

type Reel = Size & { rate: number; seconds: number };
/** Draws the picture at a point of the video, from 0 to 1. */
type Paint = (c: Pen, progress: number) => void | Promise<void>;
export type Work = { report?: (done: number) => void; signal?: AbortSignal };
export type Video = { blob: Blob; ending: "mp4" | "webm" };
/** Something the visitor can do something about. The message is a sentence for them. */
export class VideoError extends Error {}

/** Lets clicks and paints through. Unlike a timer this is not slowed down in a hidden tab. */
const breathe = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });

/** Enough for grass and gravel, which are hard to compress. */
const bitrate = ({ width, height, rate }: Omit<Reel, "seconds">): number => Math.round(Math.min(60e6, Math.max(2.5e6, width * height * rate * 0.17)));

/** H.264 profiles to ask for, best first, with the lowest level that allows this many pixels. */
function codecs({ width, height }: Size): string[] {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const level = blocks <= 3600 ? "1f" : blocks <= 8192 ? "28" : blocks <= 22_080 ? "32" : "33";
  return [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.4200${level}`];
}

async function encoderFor(reel: Reel): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  for (const codec of codecs(reel)) {
    const config: VideoEncoderConfig = { codec, width: reel.width, height: reel.height, bitrate: bitrate(reel), framerate: reel.rate, avc: { format: "avc" } };
    const answer = await VideoEncoder.isConfigSupported(config).catch(() => null);
    if (answer?.supported) return config;
  }
  return null;
}

const primaries: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const curves: Record<string, number> = { bt709: 1, smpte170m: 6, linear: 8, "iec61966-2-1": 13 };
const matrices: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, "bt2020-ncl": 9 };

const copy = (from: AllowSharedBufferSource): Uint8Array<ArrayBuffer> => {
  const view = ArrayBuffer.isView(from) ? new Uint8Array(from.buffer, from.byteOffset, from.byteLength) : new Uint8Array(from);
  const out = new Uint8Array(view.length);
  out.set(view);
  return out;
};

function canvasFor({ width, height }: Size): { canvas: HTMLCanvasElement; c: Pen } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) throw new VideoError("This device has no memory left for a video of this size. Choose a smaller one.");
  return { canvas, c };
}

async function encode(reel: Reel, config: VideoEncoderConfig, paint: Paint, { report, signal }: Work): Promise<Video> {
  const { canvas, c } = canvasFor(reel);
  const shots: Shot[] = [];
  let setup: Uint8Array<ArrayBuffer> | undefined;
  let colours: readonly [number, number, number, boolean] | undefined;
  let broken: unknown;
  const encoder = new VideoEncoder({
    output: (chunk, info) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      shots.push({ data, key: chunk.type === "key", at: Math.round((chunk.timestamp * reel.rate) / 1e6) });
      const about = info?.decoderConfig;
      if (!about?.description) return;
      setup ??= copy(about.description);
      const { primaries: p, transfer: t, matrix: m, fullRange } = about.colorSpace ?? {};
      if (p && t && m && primaries[p] && curves[t] && matrices[m]) colours ??= [primaries[p], curves[t], matrices[m], !!fullRange];
    },
    error: (error) => {
      broken = error;
    },
  });
  try {
    encoder.configure(config);
    const count = Math.max(2, Math.round(reel.seconds * reel.rate));
    let last = performance.now();
    for (let index = 0; index < count; index += 1) {
      signal?.throwIfAborted();
      if (broken) throw broken;
      await paint(c, index / (count - 1));
      const frame = new VideoFrame(canvas, { timestamp: Math.round((index * 1e6) / reel.rate), duration: Math.round(1e6 / reel.rate) });
      encoder.encode(frame, { keyFrame: index % (reel.rate * 2) === 0 });
      frame.close();
      report?.((index + 1) / count);
      while (encoder.encodeQueueSize > 6 && !broken) await breathe();
      if (performance.now() - last > 30) {
        await breathe();
        last = performance.now();
      }
    }
    await encoder.flush();
    if (broken) throw broken;
    if (!setup || !shots.length) throw new VideoError("The browser returned an empty video. Try a smaller size.");
    return { blob: mux({ ...reel, setup, colours, shots }), ending: "mp4" };
  } finally {
    if (encoder.state !== "closed") encoder.close();
    canvas.width = 0;
  }
}

async function record(reel: Reel, paint: Paint, { report, signal }: Work): Promise<Video> {
  const type =
    typeof MediaRecorder === "undefined" ? undefined : ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find((one) => MediaRecorder.isTypeSupported(one));
  const { canvas, c } = canvasFor(reel);
  if (!type || !canvas.captureStream) throw new VideoError("This browser cannot make videos. A current Chrome, Edge, Firefox or Safari can.");
  await paint(c, 0);
  const stream = canvas.captureStream(reel.rate);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate(reel) });
  const parts: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) parts.push(event.data);
  };
  const finished = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new VideoError("The recording failed. Try a smaller size."));
  });
  try {
    recorder.start(1000);
    const start = performance.now();
    for (;;) {
      signal?.throwIfAborted();
      if (document.hidden) throw new VideoError("The recording stopped because the tab was hidden. Keep it visible until the video is ready.");
      const progress = Math.min(1, (performance.now() - start) / 1000 / reel.seconds);
      await paint(c, progress);
      report?.(progress);
      if (progress >= 1) break;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    recorder.stop();
    await finished;
    const blob = new Blob(parts, { type: type.split(";")[0] });
    if (!blob.size) throw new VideoError("The browser returned an empty video. Try a smaller size.");
    return { blob, ending: type.startsWith("video/mp4") ? "mp4" : "webm" };
  } finally {
    if (recorder.state !== "inactive") recorder.stop();
    for (const track of stream.getTracks()) track.stop();
  }
}

export async function makeVideo(reel: Reel, paint: Paint, work: Work = {}): Promise<Video> {
  const config = await encoderFor(reel);
  if (config) {
    try {
      return await encode(reel, config, paint, work);
    } catch (error) {
      // Some devices promise an encoder and then refuse to use it.
      if (work.signal?.aborted || error instanceof VideoError) throw error;
    }
  }
  return record(reel, paint, work);
}
