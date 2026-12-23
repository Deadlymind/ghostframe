"use client";
// Takes the next photo from the same spot: an earlier one lies over the live
// picture, and the same search that lines up photos says which way to go.
import { Aperture, CameraOff, Images, RotateCcw, SwitchCamera, X } from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useId, useRef, useState } from "react";
import { type Pen, print } from "@/engine/draw";
import { Aligner } from "@/engine/aligner";
import { inverse, onto, type Place, type Size, still } from "@/engine/geometry";
import { mirrored, type Way, wayTo } from "@/engine/guide";
import { scoreOf } from "@/engine/score";
import { sheetOf, toBlob } from "@/engine/shelf";
import { iris } from "@/home/iris";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { nameOf } from "@/output/make";
import { RingMark } from "@/ui/Ring";
import { calm, sharpen, useSize } from "@/ui/size";
import { useLocale } from "@/use-locale";
import type { Work } from "./useWork";

type Props = { work: Work; onClose: () => void; onPhoto: (file: File) => void; onAdd: () => void };
type Live = { place: Place; score: number };

const directions = (): Record<Way, string> => ({
  left: t("Point the camera further to the left."),
  right: t("Point the camera further to the right."),
  up: t("Point the camera higher."),
  down: t("Point the camera lower."),
  closer: t("Step closer."),
  back: t("Step back."),
  anticlockwise: t("Turn the camera a little anticlockwise."),
  clockwise: t("Turn the camera a little clockwise."),
  hold: t("Hold still and take the photo."),
});
/** Why there is no picture, in words that say what to do about it. */
const problems = {
  refused: () => t("Camera unavailable. Allow camera access in your browser or import photos instead."),
  none: () => t("This device has no camera that the page can use. Add photos from your files instead."),
  busy: () => t("The camera does not answer. Another app may be using it. Close that app and try again."),
  old: () => t("Camera capture needs a secure connection and a supported browser. You can still import photos."),
};
type Problem = keyof typeof problems;
function reasonOf(error: unknown): Problem {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "none";
  return name === "NotReadableError" || name === "AbortError" ? "busy" : "refused";
}
const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
/** Today, where the visitor is. */
function stamp(date = new Date()): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}.${two(date.getMinutes())}.${two(date.getSeconds())}`;
}

/** Mounted while the camera is open. */
export function Camera({ work, onClose, onPhoto, onAdd }: Props) {
  const language = useLocale();
  const id = useId();
  const { project, shelf, selected, sample } = work;
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const room = useSize(area);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [device, setDevice] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  /** Cameras that did not start. Phones list some that only their own camera app can use. */
  const broken = useRef(new Set<string>());
  const [problem, setProblem] = useState<Problem | null>(null);
  const [taking, setTaking] = useState(false);
  /** Counts how often somebody has asked for the camera. */
  const [turn, setTurn] = useState(0);
  const [frame, setFrame] = useState<Size | null>(null);
  const [opacity, setOpacity] = useState(42);
  const [guide, setGuide] = useState(selected);
  const [live, setLive] = useState<Live | null>(null);
  // The sample photos leave as soon as a photo of one's own arrives. Nobody can stand where they were taken.
  const photo = sample ? undefined : (project.photos[guide] ?? project.photos[0]);
  const guideId = photo?.id;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  // Closing the dialog itself gives the focus back to the button that opened it.
  const close = useCallback(() => dialog.current?.close(), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new turn is another try with the same camera
  useEffect(() => {
    let active = true;
    let mine: MediaStream | null = null;
    const again = () => setTurn((before) => before + 1);
    const begin = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setProblem("old");
      mine = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(device ? { deviceId: { exact: device } } : { facingMode: "environment" }), width: { ideal: 2560 }, height: { ideal: 1440 } } });
      if (!active) return;
      setProblem(null);
      setStream(mine);
      // Another app has taken the camera, the phone was locked, or a cable was pulled.
      for (const track of mine.getVideoTracks()) track.addEventListener("ended", () => active && again());
      const list = await navigator.mediaDevices.enumerateDevices();
      if (active) setDevices(list.filter(({ kind, deviceId }) => kind === "videoinput" && !broken.current.has(deviceId)));
    };
    begin()
      .catch((error: unknown) => {
        if (!active) return;
        const reason = reasonOf(error);
        if (!device || reason === "refused") return setProblem(reason);
        // The one that worked before is better than none.
        broken.current.add(device);
        setDevices((before) => before.filter(({ deviceId }) => deviceId !== device));
        setDevice("");
        toast(t("This camera did not start."), { id: "camera", description: t("The one before is back.") });
      })
      .finally(() => {
        // Closed before the permission was given.
        if (!active) stop(mine);
      });
    return () => {
      active = false;
      stop(mine);
      setStream(null);
      setFrame(null);
    };
  }, [device, turn]);
  useEffect(() => {
    const picture = video.current;
    if (!picture) return;
    picture.srcObject = stream;
    // After a look at another app some phones show the last picture and wait.
    const wake = () => {
      if (document.visibilityState === "visible" && stream) picture.play().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", wake);
    return () => document.removeEventListener("visibilitychange", wake);
  }, [stream]);

  // Twice a second: where does the live picture lie on the photo?
  useEffect(() => {
    const view = guideId ? shelf.view(guideId) : undefined;
    if (!frame || !view) return;
    const tool = new Aligner();
    let active = true;
    const size = { width: view.width, height: view.height };
    const watch = async () => {
      await tool.learn("guide", view, size, true);
      while (active && video.current) {
        const began = performance.now();
        tool.forget("live");
        await tool.learn("live", video.current, frame, true);
        const { match } = await tool.align("guide", "live", "quick");
        if (!active) return;
        setLive(match.sure ? { place: match.place, score: scoreOf(match.place, still) } : null);
        await pause(Math.max(140, 480 - (performance.now() - began)));
      }
    };
    watch().catch(() => undefined);
    return () => {
      active = false;
      tool.close();
      setLive(null);
    };
  }, [frame, guideId, shelf]);

  const scale = frame ? Math.min(room.width / frame.width, room.height / frame.height) : 0;
  const width = frame ? Math.floor(frame.width * scale) : 0;
  const height = frame ? Math.floor(frame.height * scale) : 0;
  // The photo lies over the live picture the way it will be compared: middle on middle, diagonal on diagonal.
  useEffect(() => {
    const target = over.current;
    const c = target?.getContext("2d");
    const image = photo && shelf.view(photo.id);
    if (!target || !c || !image || !width) return;
    sharpen(target, { width, height });
    const long = Math.hypot(width, height);
    c.clearRect(0, 0, target.width, target.height);
    print(c, { x: 0, y: 0, angle: 0, width: width / long, height: height / long }, target.width, target.height, { image, size: photo, place: still }, "transparent");
  }, [photo, shelf, width, height]);

  const capture = useCallback(async () => {
    const source = video.current;
    if (!source || !frame) return;
    setTaking(true);
    const canvas = sheetOf(frame.width, frame.height);
    canvas.getContext("2d")?.drawImage(source, 0, 0);
    try {
      const blob = await toBlob(canvas, "image/jpeg", 0.95);
      const target = over.current;
      const c = target?.getContext("2d");
      if (target && c && !calm()) await shut(target, c);
      onPhoto(new File([blob], `${t("Camera")} ${stamp()}.jpg`, { type: "image/jpeg" }));
      close();
    } catch {
      setTaking(false);
      toast.error(t("The photo could not be taken."), { description: t("Try again, or take it with your camera app and add the file.") });
    }
  }, [frame, onPhoto, close]);

  const pin = live && onto(inverse(live.place), { x: 0, y: 0 });
  const long = Math.hypot(width, height);
  // Whoever looks at the camera from the front sees left and right the other way round.
  const front = stream?.getVideoTracks()[0]?.getSettings().facingMode === "user";
  const way = live && (front ? mirrored(wayTo(live.place)) : wayTo(live.place));
  return (
    <dialog ref={dialog} className="camera" aria-labelledby={`${id}-title`} onClose={onClose}>
      <header className="camera-head">
        <h2 id={`${id}-title`}>{photo ? "Take it from the same spot" : "Take the first photo"}</h2>
        <button type="button" className="icon-button" aria-label="Close camera" onClick={close}>
          <X size={24} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </header>
      <div ref={area} className="camera-area">
        {problem ? (
          <div className="camera-problem">
            <CameraOff size={52} strokeWidth={1.75} aria-hidden="true" />
            <p role="alert">{problems[problem]()}</p>
            <div className="camera-ways">
              <button
                type="button"
                className="btn primary big"
                onClick={() => {
                  close();
                  onAdd();
                }}
              >
                <Images size={21} strokeWidth={2} aria-hidden="true" />
                Add photos
              </button>
              <button
                type="button"
                className="btn big"
                onClick={() => {
                  setProblem(null);
                  setTurn((before) => before + 1);
                }}
              >
                <RotateCcw size={20} strokeWidth={2} aria-hidden="true" />
                Try again
              </button>
            </div>
          </div>
        ) : (
          <div className="camera-picture" data-front={front || undefined} style={frame ? { width, height } : undefined}>
            {!frame && <p className="camera-problem">Waiting for the camera. Your browser may ask whether it is allowed.</p>}
            {/* biome-ignore lint/a11y/useMediaCaption: this is the picture of the visitor's own camera, without sound */}
            <video
              ref={video}
              muted
              autoPlay
              playsInline
              onLoadedMetadata={(event) => setFrame({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })}
              onResize={(event) => setFrame({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })}
            />
            {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas cannot take the focus, and the words below say what it shows */}
            <canvas ref={over} aria-hidden="true" style={{ opacity: opacity / 100 }} />
            {photo && frame && (
              <div className="mark" style={{ left: "50%", top: "50%" }}>
                <RingMark kind="first" />
              </div>
            )}
            {pin && live && (
              <div className="mark camera-pin" style={{ left: width / 2 + pin.x * long, top: height / 2 + pin.y * long, transform: `rotate(${-live.place.angle}deg)` }}>
                <RingMark kind="second" />
              </div>
            )}
          </div>
        )}
      </div>
      <div className="camera-foot" hidden={problem !== null}>
        {photo ? (
          <div className="camera-match" style={{ "--sharp": live?.score ?? 0 } as CSSProperties}>
            <p className="match">
              <span>Match</span>
              <strong className="figures">{live ? Math.round(live.score).toLocaleString(language) : "?"}</strong>
            </p>
            <p className="camera-way" role="status">
              {way ? directions()[way] : t("Point the camera at the same place.")}
            </p>
          </div>
        ) : (
          <p className="camera-way">{t("Choose a spot that you can find again.")}</p>
        )}
        <button type="button" className="btn primary big camera-button" disabled={!frame || taking} onClick={() => void capture()}>
          <Aperture size={24} strokeWidth={2} aria-hidden="true" />
          Capture
        </button>
        <div className="camera-options">
          {photo && (
            <>
              <label className="camera-option">
                <span>Guide opacity</span>
                <input type="range" min={0} max={90} value={opacity} aria-valuetext={`${opacity} %`} onChange={(event) => setOpacity(event.target.valueAsNumber)} />
              </label>
              {project.photos.length > 1 && (
                <label className="camera-option">
                  <span>Guide photo</span>
                  <select value={guide} onChange={(event) => setGuide(Number(event.target.value))} data-user-content="">
                    {project.photos.map((one, index) => (
                      <option key={one.id} value={index}>
                        {nameOf(project, index)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {devices.length > 1 && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                const current = stream?.getVideoTracks()[0]?.getSettings().deviceId;
                const at = devices.findIndex(({ deviceId }) => deviceId === current);
                setDevice(devices[(at + 1) % devices.length].deviceId);
              }}
            >
              <SwitchCamera size={18} strokeWidth={2} aria-hidden="true" />
              Next camera
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

const stop = (stream: MediaStream | null) => {
  for (const track of stream?.getTracks() ?? []) track.stop();
};

/** The shutter closes over the picture. */
function shut(target: HTMLCanvasElement, c: Pen): Promise<void> {
  target.style.opacity = "1";
  const began = performance.now();
  return new Promise((resolve) => {
    const step = (now: number) => {
      const done = Math.min(1, (now - began) / 170);
      c.clearRect(0, 0, target.width, target.height);
      iris(c, target.width, target.height, 1 - done * done);
      if (done < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}
