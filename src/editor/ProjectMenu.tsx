"use client";
import { FolderOpen, Images, Package, RotateCcw, Save } from "lucide-react";
import { useId, useRef } from "react";
import { t } from "@/i18n";
import { Keys } from "@/kit";
import { useLocale } from "@/use-locale";
import { projectEnding } from "./photos";
import type { Work } from "./useWork";

/** Files in and out, and what this device keeps. */
export function ProjectMenu({ work, onAdd }: { work: Work; onAdd: () => void }) {
  const language = useLocale();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const { saveProject, startAgain, take, savedAt, unkept, project } = work;
  const empty = !project.photos.length;
  const kept = unkept
    ? t("This browser does not keep your work. Save the project before you close the page.")
    : savedAt
      ? t("Kept on this device since {time}.", { time: new Date(savedAt).toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" }) })
      : t("Changes are kept on this device.");
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    const sheet = menu.current;
    if (!box || !sheet) return;
    const right = getComputedStyle(sheet).direction === "rtl" ? box.right - sheet.offsetWidth : box.left;
    sheet.style.left = `${Math.max(8, Math.min(right, window.innerWidth - sheet.offsetWidth - 8))}px`;
    sheet.style.top = `${Math.max(8, Math.min(box.bottom + 6, window.innerHeight - sheet.offsetHeight - 8))}px`;
  };
  const act = (run: () => void) => () => {
    menu.current?.hidePopover();
    run();
  };
  return (
    <>
      <button ref={button} type="button" className="tool" popoverTarget={id}>
        <Package size={21} strokeWidth={1.9} aria-hidden="true" />
        <span>Project</span>
      </button>
      <div ref={menu} id={id} popover="auto" className="sheet-menu" onToggle={(event) => event.newState === "open" && place()}>
        <button type="button" onClick={act(onAdd)}>
          <Images size={19} strokeWidth={1.9} aria-hidden="true" />
          <span>Add photos</span>
          <Keys combination="mod+o" />
        </button>
        <button type="button" onClick={act(() => file.current?.click())}>
          <FolderOpen size={19} strokeWidth={1.9} aria-hidden="true" />
          <span>Open project</span>
        </button>
        <button type="button" disabled={empty} onClick={act(() => void saveProject())}>
          <Save size={19} strokeWidth={1.9} aria-hidden="true" />
          <span>Save project</span>
          <Keys combination="mod+shift+s" />
        </button>
        <button type="button" onClick={act(() => void startAgain())}>
          <RotateCcw size={19} strokeWidth={1.9} aria-hidden="true" />
          <span>Start again with the sample photos</span>
        </button>
        <p data-alarm={unkept || undefined}>{kept}</p>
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
          if (files.length) take(files);
        }}
      />
    </>
  );
}
