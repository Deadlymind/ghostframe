"use client";
// Everything the editor knows and can do, apart from how it looks: the project
// with its history, the photos, the alignment, and the copy kept on this device.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Aligner } from "@/engine/aligner";
import { luma } from "@/engine/features";
import { apart, type Place, sane, still } from "@/engine/geometry";
import { addPhotos, blank, changePhoto, check, most, movePhoto, type Photo, type Project, removePhoto, sortByDay, usable } from "@/engine/project";
import { gauge, type Meter, meter } from "@/engine/score";
import { type Found, lineUp } from "@/engine/series";
import { open, PhotoError, Shelf } from "@/engine/shelf";
import { type Light, sameLight } from "@/engine/tone";
import { plural, t } from "@/i18n";
import { fileName, save, toast, useDraft, useHistory } from "@/kit";
import { pixelsOf } from "@/home/sample";
import { calm } from "@/ui/size";
import { takeHanded } from "./handover";
import { asideProject, keepPhotos, projectKey, tidy } from "./keep";
import { bring, isSample, newPhoto, ownIds, packProject, projectEnding, sampleId, sampleRoll, samples, storedBlob, unpackProject } from "./photos";

/** `done` runs from 0 to 1. `id` is the photo that is being looked at. */
type Busy = { what: "reading" | "aligning"; done: number; id?: string };
export type State = "first" | "placed" | "moved" | "manual" | "unsure" | "waiting" | "looking";
/** Closer than this, a photo counts as lined up: about four pixels of a full HD picture. */
const close = 0.002;
const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
const sayLost = (count: number) => toast.error(plural(count, "{count} photo of your last project is missing.", "{count} photos of your last project are missing."), { description: t("The browser may have cleared its storage.") });

/** `onPlaced` is called when a search has put photos in their place. */
export function useWork(onPlaced: (count: number) => void) {
  const doc = useHistory<Project>(blank);
  const [shelf] = useState(() => new Shelf(typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 700 ? 1000 : 1440));
  const now = useRef(doc.value);
  const aligner = useRef<Aligner | null>(null);
  const run = useRef(0);
  /** Whether the table shows each photo while its place is being looked for. */
  const following = useRef(false);
  const placed = useRef(onPlaced);
  const meters = useRef(new Map<string, Meter>());
  const stored = useRef<unknown>(null);
  const begun = useRef(false);
  const goOn = useRef<(value: unknown) => void>(() => undefined);
  /** Files are read in the order in which they come, the first ones after the last project. */
  const [opening] = useState(() => {
    let start: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      start = resolve;
    });
    return { done, start };
  });
  const queue = useRef(opening.done);
  const [ready, setReady] = useState(false);
  const [touched, setTouched] = useState(false);
  const [chosen, setChosen] = useState("");
  const chosenNow = useRef("");
  const [busy, setBusy] = useState<Busy | null>(null);
  /** A placement while somebody still holds the photo. It becomes one step of the history when they let go. */
  const [live, setLive] = useState<{ id: string; place: Place } | null>(null);
  const [pending, setPending] = useState<ReadonlyMap<string, Found>>(new Map());
  /** Photos the search was not sure about. */
  const [doubts, setDoubts] = useState<ReadonlySet<string>>(new Set());
  const [full, setFull] = useState(false);
  /** Photos that are written, and whether others are on their way. */
  const written = useRef(new Set<string>());
  const [writing, setWriting] = useState(false);
  const { set, reset } = doc;

  useEffect(() => {
    now.current = doc.value;
  }, [doc.value]);
  useEffect(() => {
    placed.current = onPlaced;
  });

  /** Every change goes through here, so that the next one already knows about it. */
  const change = useCallback(
    (make: (project: Project) => Project, label?: string): Project => {
      const next = make(now.current);
      if (next === now.current) return next;
      now.current = next;
      set(next, label);
      setTouched(true);
      return next;
    },
    [set],
  );

  const draft = useDraft<Project>(
    projectKey,
    ready && touched ? doc.value : null,
    // The one to open with, and later perhaps the one of another tab.
    (value) => {
      if (begun.current) goOn.current(value);
      else stored.current = value;
    },
    1,
  );

  // ------------------------------------------------------------- lining up

  const stop = useCallback(() => {
    run.current += 1;
    setBusy(null);
    setPending(new Map());
  }, []);
  /** Stops at once, even in the middle of a photo. */
  const cancel = useCallback(() => {
    stop();
    aligner.current?.close();
    aligner.current = null;
  }, [stop]);
  useEffect(
    () => () => {
      run.current += 1;
      aligner.current?.close();
      aligner.current = null;
    },
    [],
  );

  const align = useCallback(
    async (project: Project, wanted: readonly string[], back?: string) => {
      const [first] = project.photos;
      const list = project.photos.slice(1).filter(({ id }) => wanted.includes(id));
      if (!first || !list.length) return;
      stop();
      const mine = run.current;
      const active = () => mine === run.current;
      aligner.current ??= new Aligner();
      const tool = aligner.current;
      const others = project.photos.slice(1).filter((photo) => photo.found && !wanted.includes(photo.id));
      const known = new Map(others.map((photo) => [photo.id, photo.found ?? still]));
      const ids = project.photos.map(({ id }) => id).filter((id) => id === first.id || known.has(id) || wanted.includes(id));
      const started = new Map(project.photos.map((photo) => [photo.id, photo.place]));
      const teach = (id: string) => {
        const photo = project.photos.find((one) => one.id === id);
        const view = shelf.view(id);
        return photo && view ? tool.learn(id, view, photo) : Promise.reject(new Error("The photo is gone"));
      };
      const finished = new Set<string>();
      const say = (id: string, part = 0) => {
        if (active()) setBusy({ what: "aligning", done: Math.min(0.99, (finished.size + (finished.has(id) ? 0 : part)) / list.length), id });
      };
      // On a short roll there is time to watch every photo slide into place.
      following.current = list.length > 1;
      const glance = list.length > 10 || calm() ? 0 : 340;
      let seen: Promise<unknown> = Promise.resolve();
      say(list[0].id);
      try {
        const results = await lineUp({
          ids,
          known,
          align: async (one, two) => {
            await seen;
            if (!active()) throw new Error("Stopped");
            if (following.current) setChosen(two);
            say(two);
            await Promise.all([teach(one), teach(two)]);
            return (await tool.align(one, two, "usual", (part) => say(two, part))).match;
          },
          report: (found) => {
            if (!active()) return;
            finished.add(found.id);
            setPending((before) => new Map(before).set(found.id, found));
            seen = pause(glance);
          },
        });
        await seen;
        const lights = new Map<string, Light>();
        for (const { id, place, sure } of results) if (sure && active()) lights.set(id, (await tool.light(first.id, id, place)) ?? sameLight);
        if (!active()) return;
        const by = new Map(results.map((found) => [found.id, found]));
        const put = (photo: Photo): Photo => {
          const found = by.get(photo.id);
          if (!found?.sure) return photo;
          // Whoever moved the photo in the meantime knows better.
          const same = started.get(photo.id) === photo.place;
          return { ...photo, found: found.place, light: lights.get(photo.id) ?? null, place: same ? sane(found.place) : photo.place };
        };
        change((current) => (current.photos[0]?.id === first.id && lights.size ? { ...current, photos: current.photos.map(put) } : current));
        if (following.current && back) setChosen(back);
        const unsure = results.filter(({ sure }) => !sure);
        setDoubts((before) => new Set([...[...before].filter((id) => !by.has(id)), ...unsure.map(({ id }) => id)]));
        if (unsure.length)
          toast(plural(unsure.length, "{count} photo did not find its place.", "{count} photos did not find their place."), {
            id: "aligned",
            description: t("No position was clearly better than all others. Move it by hand, or remove it if it shows something else."),
          });
        else placed.current(results.length);
      } catch {
        if (active()) toast.error(t("The alignment stopped."), { description: t("Try again, or move the photo by hand.") });
      } finally {
        if (active()) stop();
      }
    },
    [change, shelf, stop],
  );
  /** Every photo that has no place yet, or all of them if all have one. */
  const alignAll = useCallback(() => {
    const project = now.current;
    const others = project.photos.slice(1);
    const open = others.filter(({ found }) => !found);
    void align(
      project,
      (open.length ? open : others).map(({ id }) => id),
      chosenNow.current,
    );
  }, [align]);
  const alignOne = useCallback((id: string) => void align(now.current, [id]), [align]);

  // ------------------------------------------------------------- photos in

  const add = useCallback(
    async (files: File[], anew = false) => {
      const packed = files.find((file) => file.name.toLowerCase().endsWith(`.${projectEnding}`));
      if (packed) {
        setBusy({ what: "reading", done: 0 });
        try {
          const { project, lost } = await unpackProject(packed, shelf);
          cancel();
          change(() => project);
          setChosen(project.photos[1]?.id ?? project.photos[0].id);
          if (lost) toast.error(plural(lost, "{count} photo in this project could not be read.", "{count} photos in this project could not be read."));
        } catch {
          setBusy(null);
          toast.error(t("{name} is not a project of this app.", { name: packed.name }), { description: t("Choose a file that was saved here with “Save project”.") });
        }
        return;
      }
      const before = now.current;
      const replace = anew || isSample(before);
      const room = most - (replace ? 0 : before.photos.length);
      const photos: Photo[] = [];
      const failed: { name: string; why: string }[] = [];
      const list = files.slice(0, room);
      for (const [index, file] of list.entries()) {
        setBusy({ what: "reading", done: index / list.length });
        try {
          const { blob, size, day, view } = await open(file, shelf.longest);
          const id = crypto.randomUUID();
          shelf.put(id, blob, size, view);
          photos.push(newPhoto(id, file.name, size, day));
        } catch (error) {
          failed.push({ name: file.name, why: error instanceof PhotoError ? error.message : "The photo could not be read. The file may be damaged." });
        }
      }
      setBusy(null);
      if (failed.length)
        toast.error(failed.length === 1 ? t("{name} could not be opened.", { name: failed[0].name }) : plural(failed.length, "{count} photo could not be opened.", "{count} photos could not be opened."), { description: t(failed[0].why) });
      if (files.length > room) toast.error(t("A project holds {count} photos.", { count: most }), { description: plural(files.length - room, "{count} photo was left out.", "{count} photos were left out.") });
      if (!photos.length) return;
      // Several at once come in any order. The oldest one belongs at the start.
      photos.sort((a, b) => (a.day && b.day ? a.day.localeCompare(b.day) : 0) || a.name.localeCompare(b.name, undefined, { numeric: true }));
      cancel();
      const next = change((current) => {
        if (!replace) return addPhotos(current, photos);
        const fresh = blank();
        return addPhotos({ ...fresh, output: { ...fresh.output, kind: photos.length > 2 ? "video" : "page" } }, photos);
      });
      const first = next.photos[0].id;
      const shown = (photos.find(({ id }) => id !== first) ?? photos[0]).id;
      setChosen(shown);
      void align(
        next,
        photos.map(({ id }) => id),
        shown,
      );
    },
    [align, cancel, change, shelf],
  );
  const take = useCallback(
    (files: File[]) => {
      const next = () => add(files);
      queue.current = queue.current.then(next, next);
    },
    [add],
  );

  const startAgain = useCallback(async () => {
    cancel();
    try {
      const fresh = await sampleRoll(shelf);
      change(() => fresh);
      setChosen(sampleId("roll-3"));
      toast(t("The sample photos are back."), { action: { label: t("Undo"), onClick: doc.undo } });
    } catch {
      toast.error(t("The sample photos did not load."), { description: t("Check your connection and try again.") });
    }
  }, [cancel, change, shelf, doc.undo]);

  // ------------------------------------------------------------- opening

  useEffect(() => {
    if (!draft.ready || begun.current) return;
    begun.current = true;
    const start = async () => {
      const [handed, saved] = [await takeHanded(), check(stored.current)];
      const old = saved ? await bring(saved, shelf, storedBlob) : null;
      const own = old?.project.photos.length ? old.project : null;
      if (own) {
        reset(own);
        now.current = own;
        // Nothing has changed yet, unless a photo is gone.
        setTouched(Boolean(old?.lost));
        setChosen(own.photos[1]?.id ?? own.photos[0].id);
      }
      const madeRoom = () => {
        if (!own || isSample(own)) return;
        // By now the new photos may have been lined up, so one step back would not be enough.
        const back = () => {
          cancel();
          change(() => own);
          setChosen(own.photos[1]?.id ?? own.photos[0].id);
        };
        toast(t("Your earlier project made room."), { description: t("Undo brings it back."), action: { label: t("Undo"), onClick: back }, duration: 20_000 });
      };
      if (old?.lost) sayLost(old.lost);
      if (handed && "samples" in handed) {
        const list = handed.samples.map(({ file, day, place }, index) => ({ file, day, more: index ? { place, found: still } : {} }));
        const fresh = await samples(shelf, list);
        if (own) {
          change(() => fresh);
          madeRoom();
        } else {
          reset(fresh);
          now.current = fresh;
          setTouched(true);
        }
        setChosen(fresh.photos[1].id);
      } else if (!own && !handed) {
        const roll = await sampleRoll(shelf);
        reset(roll);
        now.current = roll;
        setChosen(sampleId("roll-3"));
      }
      setReady(true);
      asideProject()
        .then((value) => tidy([own, check(value)].flatMap((project) => (project ? ownIds(project) : []))))
        .catch(() => undefined);
      if (handed && "files" in handed) {
        await add(handed.files, true);
        madeRoom();
      }
    };
    start()
      .catch(() => {
        setReady(true);
        toast.error(t("The sample photos did not load."), { description: t("You can still add your own.") });
      })
      .finally(opening.start);
  }, [draft.ready, shelf, add, cancel, change, reset, opening]);

  // Two tabs may have changed the project. The kit keeps both versions and offers the other one.
  useEffect(() => {
    goOn.current = (value) => {
      const next = async () => {
        const theirs = check(value);
        if (!theirs) return;
        setBusy({ what: "reading", done: 0 });
        const { project, lost } = await bring(theirs, shelf, storedBlob);
        cancel();
        change(() => project);
        setChosen(project.photos[1]?.id ?? project.photos[0]?.id ?? "");
        if (lost) sayLost(lost);
      };
      queue.current = queue.current.then(next, next);
    };
  }, [cancel, change, shelf]);

  // Photos are written once, the project itself after every change.
  useEffect(() => {
    if (!ready || !touched) return;
    const ids = ownIds(doc.value);
    let active = true;
    if (ids.some((id) => !written.current.has(id))) setWriting(true);
    const timer = setTimeout(() => {
      keepPhotos(ids, (id) => shelf.blob(id))
        .then(
          () => {
            for (const id of ids) written.current.add(id);
            setFull(false);
          },
          () => setFull(true),
        )
        .then(() => {
          if (active) setWriting(false);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [doc.value, ready, touched, shelf]);

  // ------------------------------------------------------------- what is shown

  const { photos } = doc.value;
  useEffect(() => {
    chosenNow.current = chosen;
  }, [chosen]);
  const selected = Math.max(
    0,
    photos.findIndex(({ id }) => id === chosen),
  );
  /** With what the search has found so far. */
  const settled = useMemo<Project>(() => {
    const base = usable(doc.value);
    if (!pending.size) return base;
    return {
      ...base,
      photos: base.photos.map((photo, index) => {
        const found = pending.get(photo.id);
        return index && found?.sure ? { ...photo, place: found.place } : photo;
      }),
    };
  }, [doc.value, pending]);
  /** And with the photo that somebody is holding. */
  const project = useMemo<Project>(() => (live ? changePhoto(settled, live.id, { place: live.place }) : settled), [settled, live]);

  const meterOf = useCallback(
    (photo: Photo): Meter | null => {
      const known = meters.current.get(photo.id);
      if (known) return known;
      const view = shelf.view(photo.id);
      if (!view) return null;
      const { data, width, height } = pixelsOf(view, view, 360);
      const made = meter(luma(data, width, height), photo);
      meters.current.set(photo.id, made);
      return made;
    },
    [shelf],
  );
  const [first] = photos;
  const photo = photos[selected];
  const best = selected ? (pending.get(photo.id)?.sure ? pending.get(photo.id)?.place : photo.found) : null;
  /** Measures the selected photo against its best place. */
  const measure = useMemo(() => {
    if (!best || !first || !photo) return null;
    const [one, two] = [meterOf(first), meterOf(photo)];
    return one && two ? gauge(one, two, best) : null;
  }, [best, first, photo, meterOf]);

  const stateOf = useCallback(
    (index: number): State => {
      const one = project.photos[index];
      if (!index || !one) return "first";
      if (busy?.what === "aligning" && busy.id === one.id) return "looking";
      const found = pending.get(one.id);
      const place = found ? found.sure && found.place : one.found;
      if (place) return apart(place, one.place) < close ? "placed" : "moved";
      // Nobody knows its best place, so what was done by hand counts.
      if (apart(still, one.place) >= close) return "manual";
      return found || doubts.has(one.id) ? "unsure" : "waiting";
    },
    [project, busy, pending, doubts],
  );

  // The light can be asked for before every photo has been measured.
  const { light } = doc.value;
  useEffect(() => {
    if (!light || busy) return;
    const project = now.current;
    const missing = project.photos.slice(1).filter((one) => !one.light);
    const [one] = project.photos;
    if (!missing.length || !one) return;
    aligner.current ??= new Aligner();
    const tool = aligner.current;
    let active = true;
    const measureAll = async () => {
      const found = new Map<string, Light>();
      for (const other of missing) {
        const [a, b] = [shelf.view(one.id), shelf.view(other.id)];
        if (!a || !b) continue;
        await Promise.all([tool.learn(one.id, a, one), tool.learn(other.id, b, other)]);
        found.set(other.id, (await tool.light(one.id, other.id, other.place)) ?? sameLight);
      }
      if (active) change((current) => ({ ...current, photos: current.photos.map((other) => (found.has(other.id) ? { ...other, light: found.get(other.id) ?? null } : other)) }), "light");
    };
    measureAll().catch(() => undefined);
    return () => {
      active = false;
    };
  }, [light, busy, shelf, change]);

  return {
    doc,
    /** What is on screen: the project with whatever is being moved right now. */
    project,
    /** The same without the photo in somebody's hand, for everything that need not follow every pixel. */
    settled,
    shelf,
    ready,
    sample: isSample(doc.value),
    selected,
    select: useCallback((index: number) => {
      following.current = false;
      setChosen(now.current.photos[index]?.id ?? "");
    }, []),
    busy,
    stateOf,
    best,
    measure,
    change,
    /** Moves a photo while it is held. */
    hold: useCallback((id: string, place: Place) => setLive({ id, place: sane(place) }), []),
    /** Lets go of it. */
    drop: useCallback(
      (id: string, place: Place, label?: string) => {
        setLive(null);
        change((current) => (current.photos[0]?.id === id ? current : changePhoto(current, id, { place: sane(place) })), label);
      },
      [change],
    ),
    align: { all: alignAll, one: alignOne, stop: cancel },
    take,
    move: useCallback(
      (id: string, to: number) => {
        cancel();
        change((current) => movePhoto(current, id, to));
      },
      [cancel, change],
    ),
    remove: useCallback(
      (id: string) => {
        cancel();
        const at = now.current.photos.findIndex((one) => one.id === id);
        const next = change((current) => removePhoto(current, id));
        setChosen(next.photos[Math.min(at, next.photos.length - 1)]?.id ?? "");
      },
      [cancel, change],
    ),
    sort: useCallback(() => {
      cancel();
      change(sortByDay);
    }, [cancel, change]),
    startAgain,
    saveProject: useCallback(async () => {
      try {
        save(await packProject(now.current, shelf), fileName(now.current.title || t("Lined up photos"), projectEnding), { next: [] });
      } catch {
        toast.error(t("The project could not be saved."), { description: t("It may be too large for this browser. Remove some photos and try again.") });
      }
    }, [shelf]),
    /** The device does not keep the work. */
    unkept: draft.refused || full,
    savedAt: draft.savedAt,
    saving: draft.pending || writing,
  };
}
export type Work = ReturnType<typeof useWork>;
