"use client";
// Makes the file that was chosen and saves it, with a way to stop.
import { useCallback, useEffect, useRef, useState } from "react";
import { PhotoError } from "@/engine/shelf";
import { VideoError } from "@/engine/video";
import { t } from "@/i18n";
import { save, toast } from "@/kit";
import type { Job, Made } from "@/output/make";
import type { Work } from "./useWork";

const keep = (made: Made | null) => made && save(made.blob, made.name);

export function useSaving(work: Work, split: number) {
  /** How much of the file is done, from 0 to 1. */
  const [making, setMaking] = useState<number | null>(null);
  const running = useRef<AbortController | null>(null);
  const now = useRef({ work, split });
  useEffect(() => {
    now.current = { work, split };
  });
  useEffect(() => () => running.current?.abort(), []);

  /** `quiet` leaves it to somebody else to say that it did not work. */
  const run = useCallback(async (start: (job: Job) => Promise<Made>, quiet = false): Promise<Made | null> => {
    if (running.current) return null;
    const control = new AbortController();
    running.current = control;
    setMaking(0);
    let last = 0;
    const report = (done: number) => {
      // Hundreds of video frames a second would only make the page slower.
      const time = performance.now();
      if (time - last < 60) return;
      last = time;
      setMaking(done);
    };
    try {
      const { project, shelf, selected } = now.current.work;
      return await start({ project, shelf, selected, split: now.current.split, signal: control.signal, report });
    } catch (error) {
      if (control.signal.aborted || quiet) return null;
      const known = error instanceof PhotoError || error instanceof VideoError;
      toast.error(t(known ? error.message : "The file could not be made."), known ? undefined : { description: t("Try a smaller size, or another browser.") });
      return null;
    } finally {
      running.current = null;
      setMaking(null);
    }
  }, []);

  return {
    making,
    stop: useCallback(() => running.current?.abort(), []),
    output: useCallback(async () => {
      const { make } = await import("@/output/make");
      keep(await run((job) => make(job.project.output.kind, job)));
    }, [run]),
    /** One moment of the video. */
    still: useCallback(
      async (progress: number) => {
        const { makeStill } = await import("@/output/make");
        keep(await run((job) => makeStill(job, progress)));
      },
      [run],
    ),
    /** For handing the file to another app. */
    files: useCallback(async (): Promise<File[]> => {
      const { make } = await import("@/output/make");
      const made = await run((job) => make(job.project.output.kind, job), true);
      if (!made) throw new Error("No file");
      return [new File([made.blob], made.name, { type: made.blob.type })];
    }, [run]),
  };
}
export type Saving = ReturnType<typeof useSaving>;
