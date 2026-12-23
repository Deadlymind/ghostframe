"use client";
// The enlarger table: picture, tools beside it, film below, panel at the end.
import { Camera as CameraIcon, FileUp, Images, Square, TriangleAlert } from "lucide-react";
import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { type Spot, upright } from "@/engine/geometry";
import { accepted } from "@/engine/shelf";
import { plural, rtl, t } from "@/i18n";
import { SendMenu, toast, useCommands, useIntake } from "@/kit";
import { fileOf, sizeOf } from "@/output/make";
import { secondsText } from "@/output/words";
import { Film } from "@/ui/Film";
import { type Look, lookNames, looks } from "@/ui/looks";
import { RingMark } from "@/ui/Ring";
import { useSize } from "@/ui/size";
import { useLocale } from "@/use-locale";
import { AlignPanel, Console } from "./AlignPanel";
import { Camera } from "./Camera";
import { OutputPanel, saveNames } from "./OutputPanel";
import { ProjectMenu } from "./ProjectMenu";
import { Preview } from "./Preview";
import { projectEnding } from "./photos";
import { Stage, wholeView } from "./Stage";
import { Strip } from "./Strip";
import { type Desk, Opacity, type SetDesk, tidyDesk, Tools, zoomed } from "./Tools";
import { type Saving, useSaving } from "./useSaving";
import { useWork, type Work } from "./useWork";
import "./editor.css";

type Tab = "align" | "output";
const tabNames: Record<Tab, string> = { align: "Line up", output: "Output" };
const tabs = ["align", "output"] as const;

export function Editor() {
  useLocale();
  const root = useRef<HTMLDivElement>(null);
  const room = useSize(root);
  const [tab, setTab] = useState<Tab>("align");
  const [desk, change] = useState<Desk>(tidyDesk);
  const setDesk = useCallback<SetDesk>((next) => change((before) => ({ ...before, ...next(before) })), []);
  const [split, setSplit] = useState(0.5);
  const [levelling, setLevelling] = useState(false);
  const [camera, setCamera] = useState(false);
  const ring = useRef<Spot>({ x: 0, y: 0 });
  const show = useCallback((next: Tab) => {
    setLevelling(false);
    // Whoever is there needs no message that leads there.
    if (next === "output") toast.dismiss("aligned");
    setTab(next);
  }, []);
  const work = useWork((count) =>
    toast.success(plural(count, "{count} photo is in place.", "{count} photos are in place."), {
      id: "aligned",
      // On a narrow screen the same button stands right below the picture, and a small message does not cover the tools.
      action: tab === "output" || window.innerWidth < 1024 ? undefined : { label: t("See the result"), onClick: () => show("output") },
    }),
  );
  const { doc, project, settled, selected, select, stateOf } = work;
  const { photos } = project;
  const saving = useSaving(work, split);
  const intake = useIntake({ accept: `${accepted},.${projectEnding}`, multiple: true, dropText: t("Drop to add the photos"), onFiles: work.take });
  const openCamera = useCallback(() => setCamera(true), []);
  const moment = useCallback((position?: number) => {
    root.current?.toggleAttribute("data-running", position !== undefined);
    if (position !== undefined) root.current?.style.setProperty("--needle", position.toFixed(3));
  }, []);
  const level = useCallback(
    (turn?: number) => {
      setLevelling(false);
      if (turn !== undefined) work.change((now) => ({ ...now, frame: { ...now.frame, angle: Math.max(-45, Math.min(45, upright(now.frame.angle + turn))) } }));
    },
    [work.change],
  );

  const some = photos.length > 0;
  const { unkept, sample, saveProject } = work;
  const alarm = unkept && some && !sample;
  useEffect(() => {
    if (!alarm) return;
    toast.error(t("This browser does not keep your work. Save the project before you close the page."), { id: "unkept", action: { label: t("Save project"), onClick: () => void saveProject() } });
    const leave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [alarm, saveProject]);
  // Photos are still on their way into the storage of this device.
  const hurried = work.writing || work.busy?.what === "reading";
  useEffect(() => {
    if (!hurried) return;
    const leave = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [hurried]);
  const table = tab === "align";
  const second = table && selected > 0;
  const photosGroup = t("Photos");
  const lining = t("Line up");
  useCommands([
    { id: "add", title: t("Add photos"), group: photosGroup, keys: "mod+o", also: "open import", run: intake.pick },
    { id: "camera", title: t("Take a photo"), group: photosGroup, run: openCamera },
    { id: "previous", title: t("Previous photo"), group: photosGroup, keys: "PageUp", when: selected > 0, run: () => select(selected - 1) },
    { id: "next", title: t("Next photo"), group: photosGroup, keys: "PageDown", when: selected < photos.length - 1, run: () => select(selected + 1) },
    { id: "remove", title: t("Remove this photo"), group: photosGroup, keys: "delete", when: some, run: () => work.remove(photos[selected].id) },
    { id: "sort", title: t("Sort by date"), group: photosGroup, when: photos.length > 1, run: work.sort },
    { id: "align-all", title: t("Line up all photos"), group: lining, when: photos.length > 1 && !work.busy, run: work.align.all },
    { id: "stop", title: t("Stop"), group: lining, keys: "escape", onlyKeys: true, when: work.busy?.what === "aligning" || levelling || saving.making !== null, run: () => (levelling ? setLevelling(false) : saving.making !== null ? saving.stop() : work.align.stop()) },
    // The stage listens for these itself. Here they are only for the list of shortcuts.
    { id: "nudge", title: t("Move the photo"), group: lining, keys: ["arrowleft", "arrowup", "arrowdown", "arrowright"], when: second },
    { id: "nudge-turn", title: t("Turn the photo"), group: lining, keys: [",", "."], when: second },
    { id: "nudge-size", title: t("Smaller or larger"), group: lining, keys: ["-", "plus"], when: second },
    ...looks.map((look: Look, index) => ({ id: `look-${look}`, title: t(lookNames[look]), group: t("View"), keys: String(index + 1), when: second, run: () => setDesk(() => ({ look })) })),
    { id: "grid", title: t("Grid"), group: t("View"), keys: "g", when: table && some, run: () => setDesk(({ grid }) => ({ grid: !grid })) },
    { id: "lens", title: t("Magnifier"), group: t("View"), keys: "m", when: second, run: () => setDesk(({ lens }) => ({ lens: !lens })) },
    { id: "whole", title: t("Show the whole picture"), group: t("View"), keys: "0", when: table && some, run: () => setDesk(() => ({ view: wholeView })) },
    { id: "zoom-in", title: t("Zoom in"), group: t("View"), when: table && some, run: () => setDesk(({ view }) => ({ view: zoomed(view, 1.4, ring.current) })) },
    { id: "zoom-out", title: t("Zoom out"), group: t("View"), when: table && some, run: () => setDesk(({ view }) => ({ view: zoomed(view, 1 / 1.4, ring.current) })) },
    { id: "undo", title: t("Undo"), group: t("Project"), keys: "mod+z", when: doc.canUndo, run: doc.undo },
    { id: "redo", title: t("Redo"), group: t("Project"), keys: ["mod+shift+z", "mod+y"], when: doc.canRedo, run: doc.redo },
    { id: "save", title: t(saveNames[project.output.kind]), group: t("Project"), keys: "mod+s", when: some && saving.making === null, run: () => void saving.output() },
    { id: "save-project", title: t("Save project"), group: t("Project"), keys: "mod+shift+s", when: some, run: () => void work.saveProject() },
    { id: "again", title: t("Start again with the sample photos"), group: t("Project"), run: () => void work.startAgain() },
  ]);

  const high = room.width < 700 || room.height < 740 ? 62 : 84;
  const states = settled.photos.map((_, index) => stateOf(index)).join();
  return (
    <div ref={root} className="editor" data-tab={tab} data-empty={(work.ready && !some) || undefined}>
      <h1 className="unseen">Editor</h1>
      {intake.field}
      {some ? (
        <>
          <Tools work={work} desk={desk} setDesk={setDesk} ring={ring} table={table}>
            <ProjectMenu work={work} onAdd={intake.pick} />
          </Tools>
          {table ? (
            <div className="table">
              <Stage work={work} desk={desk} setDesk={setDesk} centre={ring} />
              {second && desk.look === "through" && <Opacity desk={desk} setDesk={setDesk} />}
            </div>
          ) : (
            <Preview work={work} split={split} onSplit={setSplit} levelling={levelling} onLevel={level} onMoment={moment} onStill={(progress) => void saving.still(progress)} />
          )}
          <Strip project={settled} shelf={work.shelf} selected={selected} states={states} done={work.busy?.done ?? null} high={high} onSelect={select} onMove={work.move} onRemove={work.remove} onSort={work.sort} onAdd={intake.pick} onCamera={openCamera} />
          <Panel work={work} tab={tab} setTab={show} saving={saving} levelling={levelling} onLevel={() => setLevelling((before) => !before)} onAdd={intake.pick} />
        </>
      ) : work.ready && work.busy?.what !== "reading" ? (
        <Empty work={work} onAdd={intake.pick} onCamera={openCamera} />
      ) : (
        <Opening done={work.ready ? work.busy?.done : undefined} />
      )}
      {camera && <Camera work={work} onClose={() => setCamera(false)} onPhoto={(file) => work.take([file])} onAdd={intake.pick} />}
    </div>
  );
}

type PanelProps = { work: Work; tab: Tab; setTab: (tab: Tab) => void; saving: Saving; levelling: boolean; onLevel: () => void; onAdd: () => void };

function Panel({ work, tab, setTab, saving, levelling, onLevel, onAdd }: PanelProps) {
  const id = useId();
  const states = work.settled.photos.map((_, index) => work.stateOf(index));
  const open = states.flatMap((state, index) => (state === "waiting" || state === "unsure" ? [index] : []));
  const body = useRef<HTMLDivElement>(null);
  const turn = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    const next = tab === "align" ? "output" : "align";
    setTab(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };
  return (
    <aside className="panel" aria-label="Settings">
      <div className="tabs" role="tablist" aria-label="Settings" onKeyDown={turn}>
        {tabs.map((one) => (
          <button
            key={one}
            type="button"
            role="tab"
            id={`${id}-${one}`}
            aria-selected={tab === one}
            aria-controls={`${id}-body`}
            tabIndex={tab === one ? 0 : -1}
            onClick={() => {
              setTab(one);
              if (body.current) body.current.scrollTop = 0;
            }}
          >
            {tabNames[one]}
          </button>
        ))}
      </div>
      <div ref={body} className="panel-body" role="tabpanel" id={`${id}-body`} aria-labelledby={`${id}-${tab}`}>
        {tab === "align" ? (
          <>
            <Console work={work} onAdd={onAdd} onResult={() => setTab("output")} />
            <AlignPanel work={work} />
          </>
        ) : (
          <OutputPanel work={work} levelling={levelling} onLevel={onLevel} />
        )}
      </div>
      <Foot
        work={work}
        saving={saving}
        main={tab === "output" || (states.length > 1 && !open.length)}
        // Before anybody has asked for it, the button above says the same.
        open={tab === "output" || states.includes("unsure") ? open.length : 0}
        onOpen={() => {
          setTab("align");
          work.select(open.find((index) => states[index] === "unsure") ?? open[0]);
        }}
      />
    </aside>
  );
}

/** Always in the same place: what will be saved, and the button that does it. */
function Foot({ work, saving, main, open, onOpen }: { work: Work; saving: Saving; main: boolean; open: number; onOpen: () => void }) {
  const language = useLocale();
  const { project } = work;
  const { kind, seconds } = project.output;
  const { width, height } = sizeOf(project);
  // From right to left, the two numbers would change places.
  const [from, to] = rtl() ? ["\u2066", "\u2069"] : ["", ""];
  const pixels = { width: `${from}${width.toLocaleString(language)}`, height: `${height.toLocaleString(language)}${to}` };
  const facts =
    kind === "video"
      ? t("{width} × {height} pixels, {time}", { ...pixels, time: secondsText(seconds, language) })
      : kind === "photos"
        ? plural(project.photos.length, "{count} photo with {width} × {height} pixels", "{count} photos, each {width} × {height} pixels", pixels)
        : t("{width} × {height} pixels", pixels);
  const { making } = saving;
  return (
    <div className="foot">
      {making === null ? (
        <>
          <button type="button" className={main ? "btn primary big foot-main" : "btn big foot-main"} onClick={() => void saving.output()}>
            {saveNames[kind]}
          </button>
          <SendMenu like={fileOf(project)} make={saving.files} className="btn big foot-send" />
        </>
      ) : (
        <>
          <span className="foot-done" style={{ transform: `scaleX(${making})` }} />
          <p className="foot-making" role="progressbar" aria-label={saveNames[kind]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(making * 100)}>
            {t("Making it: {percent} %", { percent: Math.round(making * 100) })}
          </p>
          <button type="button" className="btn big" onClick={saving.stop}>
            <Square size={16} strokeWidth={2.4} aria-hidden="true" />
            Stop
          </button>
        </>
      )}
      {open > 0 && (
        <button type="button" className="foot-open" onClick={onOpen}>
          <TriangleAlert size={16} strokeWidth={2.2} aria-hidden="true" />
          {plural(open, "{count} photo is not in place yet.", "{count} photos are not in place yet.")}
        </button>
      )}
      <p className="foot-facts figures">{facts}</p>
    </div>
  );
}

/** Before the photos are there. This is also what the page shows without scripts. */
function Opening({ done }: { done?: number }) {
  return (
    <>
      <div className="tools" />
      <div className="table table-opening">
        <RingMark kind="first" />
        <p role="status">{done === undefined ? "Opening your photos" : t("Opening photos: {percent} %", { percent: Math.round(done * 100) })}</p>
      </div>
      <Film className="strip">
        <div className="strip-frames strip-blank" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6].map((number) => (
            <span key={number} />
          ))}
        </div>
      </Film>
      <aside className="panel" aria-label="Settings" />
    </>
  );
}

function Empty({ work, onAdd, onCamera }: { work: Work; onAdd: () => void; onCamera: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className="empty">
      <div className="empty-marks" aria-hidden="true">
        <RingMark kind="first" />
        <RingMark kind="second" />
      </div>
      <h2>Two photos of the same place</h2>
      <p>Take them weeks or years apart, by hand, from about the same spot. They will be turned, moved and resized until they lie on top of each other.</p>
      <div className="empty-actions">
        <button type="button" className="btn primary big" onClick={onAdd}>
          <Images size={21} strokeWidth={2} aria-hidden="true" />
          Add photos
        </button>
        <button type="button" className="btn big" onClick={onCamera}>
          <CameraIcon size={21} strokeWidth={2} aria-hidden="true" />
          Camera
        </button>
        <button type="button" className="btn big" onClick={() => file.current?.click()}>
          <FileUp size={21} strokeWidth={2} aria-hidden="true" />
          Open project
        </button>
        <button type="button" className="btn big plain" onClick={() => void work.startAgain()}>
          Use the sample photos
        </button>
      </div>
      <input
        ref={file}
        type="file"
        hidden
        accept={`.${projectEnding}`}
        aria-label="Open project"
        onChange={(event) => {
          const files = [...(event.currentTarget.files ?? [])];
          event.currentTarget.value = "";
          if (files.length) work.take(files);
        }}
      />
    </div>
  );
}
