"use client";
// Everything the editor knows and can do, apart from how it looks: the project
// with its history, the photos, the alignment, and the copy kept on this device.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Match } from "@/engine/align";
import { Aligner } from "@/engine/aligner";
import { apart, type Place, sane, still } from "@/engine/geometry";
import { addPhotos, blank, changePhoto, check, lengthFor, most, movePhoto, type Photo, type Project, removePhoto, restPhotos, seekPhotos, sortByDay, usable } from "@/engine/project";
import { scoreOf } from "@/engine/score";
import { between, onward } from "@/engine/series";
import { open, PhotoError, Shelf } from "@/engine/shelf";
import { type Light, sameLight } from "@/engine/tone";
import { plural, t } from "@/i18n";
import { fileName, save, toast, useDraft, useHistory } from "@/kit";
import { calm } from "@/ui/size";
import { arrived, handed as waiting } from "./handover";
import { asideProject, keepPhotos, projectKey, tidy } from "./keep";
import { bring, isSample, newPhoto, ownIds, packProject, projectEnding, sampleId, sampleRoll, samples, storedBlob, unpackProject } from "./photos";

/** `done` runs from 0 to 1. `id` is the photo that is being looked at. */
type Busy = { what: "reading" | "aligning"; done: number; id?: string };
export type State = "first" | "placed" | "moved" | "manual" | "unsure" | "waiting" | "looking";
/** Closer than this, a photo counts as lined up: about four pixels of a full HD picture. */
export const close = 0.002;
const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
const sayLost = (names: string[]) =>
  toast.error(plural(names.length, "{count} photo of your last project is missing.", "{count} photos of your last project are missing."), {
    description: t("Missing: {names}. Either the page was closed too early, or this browser has cleared its storage.", { names: names.length > 4 ? `${names.slice(0, 3).join(", ")} …` : names.join(", ") }),
    duration: 20_000,
  });

/** `onPlaced` is called when a search has put photos in their place. */
export function useWork(onPlaced: (count: number) => void) {
  const doc = useHistory<Project>(blank);
  const [shelf] = useState(() => new Shelf(typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 700 ? 1000 : 1440));
  const now = useRef(doc.value);
  const aligner = useRef<Aligner | null>(null);
  /** What the search has said during this visit. */
  const answers = useRef(new Map<string, Match>());
  /** Whether the table shows each photo while its place is being looked for. */
  const following = useRef(false);
  const placed = useRef(onPlaced);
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
  /** How much of the new files is read, and of the search. */
  const [reading, setReading] = useState<number | null>(null);
  const [looking, setLooking] = useState<{ done: number; id: string } | null>(null);
  const [settling, setSettling] = useState(false);
  /** How many searches have come to their end. */
  const [rounds, setRounds] = useState(0);
  const busy = useMemo<Busy | null>(() => (reading !== null ? { what: "reading", done: reading } : looking && { what: "aligning", ...looking }), [reading, looking]);
  /** A placement while somebody still holds the photo. It becomes one step of the history when they let go. */
  const [live, setLive] = useState<{ id: string; place: Place } | null>(null);
  const [full, setFull] = useState(false);
  /** How often photos are being written right now. */
  const writers = useRef(0);
  const [writing, setWriting] = useState(false);
  const { set, amend, reset } = doc;

  useEffect(() => {
    now.current = doc.value;
  }, [doc.value]);
  // Up here, because the search below begins in the same moment and comes back to this photo.
  useEffect(() => {
    chosenNow.current = chosen;
  }, [chosen]);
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
  /** Puts in what the page has found out by itself. That is no step to undo. */
  const fill = useCallback(
    (make: (project: Project) => Project): void => {
      const before = now.current;
      const next = make(before);
      if (next === before) return;
      now.current = next;
      // Somebody may have gone back a step at this very moment. Then it no longer applies.
      amend((current) => (current === before ? next : current));
      setTouched(true);
    },
    [amend],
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

  const teach = useCallback(
    (tool: Aligner, ...ids: string[]) => {
      tool.only(...ids);
      return Promise.all(
        ids.map((id) => {
          const photo = now.current.photos.find((one) => one.id === id);
          const view = shelf.view(id);
          return photo && view ? tool.learn(id, view, photo) : Promise.reject(new Error("The photo is gone"));
        }),
      );
    },
    [shelf],
  );
  /** Stops at once, even in the middle of a photo. What has been found stays. */
  const stop = useCallback(() => {
    fill(restPhotos);
    aligner.current?.close();
    aligner.current = null;
  }, [fill]);
  useEffect(
    () => () => {
      aligner.current?.close();
      aligner.current = null;
    },
    [],
  );

  // Whatever is to be looked for is noted in the project. So this goes on by itself after a
  // step back or forward, in the next visit, and with photos that come or go in between.
  const seeking = doc.value.photos.some((photo) => photo.seeking);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a photo that comes just as a search ends needs another one
  useEffect(() => {
    if (!ready || !seeking || settling) return;
    aligner.current ??= new Aligner();
    const tool = aligner.current;
    let active = true;
    let asking = false;
    const halted = () => !active || aligner.current !== tool;
    const run = async () => {
      const asked = new Set<string>();
      const back = chosenNow.current;
      const say = (id: string, part: number) => {
        if (halted()) return;
        const [first] = now.current.photos;
        const share = (photo: Photo) => (!photo.seeking ? 1 : answers.current.has(between(first.id, photo.id)) ? 0.6 : photo.id === id ? part * 0.6 : 0);
        const all = now.current.photos.filter((photo) => asked.has(photo.id));
        setLooking({ done: Math.min(0.99, all.reduce((sum, photo) => sum + share(photo), 0) / Math.max(1, all.length)), id });
      };
      const many = now.current.photos.filter((photo) => photo.seeking).length;
      following.current = many > 1;
      // On a short roll there is time to watch every photo slide into place.
      const glance = many > 10 || calm() ? 0 : 340;
      const lights = new Map<string, Light>();
      for (;;) {
        for (const photo of now.current.photos) if (photo.seeking) asked.add(photo.id);
        // The light is measured before a photo counts as found. After the last one nobody waits any more.
        const soon = onward(now.current, answers.current).project.photos;
        for (const { id, found, light } of soon) {
          const pair = between(soon[0].id, id);
          if (!asked.has(id) || !found || light || lights.has(pair)) continue;
          asking = true;
          await teach(tool, soon[0].id, id);
          lights.set(pair, (await tool.light(soon[0].id, id, found)) ?? sameLight);
          asking = false;
          if (halted()) return;
        }
        const before = now.current;
        const { project: next, ask } = onward(before, answers.current);
        const [first] = next.photos;
        fill(() => (next === before ? next : { ...next, photos: next.photos.map((photo) => (photo.found && !photo.light ? { ...photo, light: lights.get(between(first.id, photo.id)) ?? null } : photo)) }));
        if (next !== before) await pause(glance);
        if (!ask) {
          if (now.current.photos.some((photo) => photo.seeking)) continue;
          break;
        }
        if (halted()) return;
        const [one, two] = ask;
        if (following.current) setChosen(two);
        say(two, 0);
        asking = true;
        await teach(tool, ...new Set([first.id, one, two]));
        const { match } = await tool.align(one, two, "usual", (part) => say(two, part));
        asking = false;
        answers.current.set(between(one, two), match);
        if (halted()) return;
      }
      setRounds((before) => before + 1);
      const { photos } = now.current;
      if (following.current && photos.some(({ id }) => id === back)) setChosen(back);
      const mine = photos.filter(({ id }) => asked.has(id));
      const unsure = mine.filter(({ found, guess }) => !found && guess).length;
      if (unsure)
        toast(plural(unsure, "{count} photo did not find its place.", "{count} photos did not find their place."), {
          id: "aligned",
          description: t("No position was clearly better than all others. Move it by hand, or remove it if it shows something else."),
        });
      else if (mine.some(({ found }) => found)) placed.current(mine.filter(({ found }) => found).length);
    };
    run()
      .catch(() => {
        if (halted()) return;
        toast.error(t("The alignment stopped."), { description: t("Try again, or move the photo by hand.") });
        stop();
      })
      .finally(() => {
        if (active) setLooking(null);
      });
    return () => {
      active = false;
      setLooking(null);
      if (!asking) return;
      tool.close();
      if (aligner.current === tool) aligner.current = null;
    };
  }, [ready, seeking, settling, rounds, fill, stop, teach]);

  /** Every photo that has no place yet, or all of them if all have one. */
  const alignAll = useCallback(() => {
    const others = now.current.photos.slice(1);
    const open = others.filter(({ found, place }) => !found && apart(still, place) < close);
    change((current) =>
      seekPhotos(
        current,
        (open.length ? open : others).map(({ id }) => id),
      ),
    );
  }, [change]);
  const alignOne = useCallback((id: string) => void change((current) => seekPhotos(current, [id])), [change]);
  /** Somebody has laid the photo about where it belongs. This does the last few pixels. */
  const alignHere = useCallback(
    async (id: string) => {
      const [first, ...others] = now.current.photos;
      const photo = others.find((one) => one.id === id);
      if (!photo) return;
      aligner.current ??= new Aligner();
      const tool = aligner.current;
      setSettling(true);
      setLooking({ done: 0, id });
      try {
        await teach(tool, first.id, id);
        const { match } = await tool.settle(first.id, id, photo.place, (part) => setLooking({ done: part * 0.95, id }));
        const light = photo.light ?? (await tool.light(first.id, id, match.place)) ?? sameLight;
        const there = now.current.photos;
        // Whoever moved it in the meantime knows better.
        if (there[0]?.id !== first.id || there.find((one) => one.id === id)?.place !== photo.place) return;
        const place = sane(match.place);
        if (match.sure) change((current) => changePhoto(current, id, { place, found: place, guess: null, light }));
        else toast(t("Nothing fits well close to this position."), { id: "aligned", description: t("Move the photo closer to its place and try again.") });
      } catch {
        if (aligner.current === tool) toast.error(t("The alignment stopped."), { description: t("Try again, or move the photo by hand.") });
      } finally {
        setLooking(null);
        setSettling(false);
      }
    },
    [change, teach],
  );

  // ------------------------------------------------------------- photos in

  const show = useCallback((project: Project) => setChosen(project.photos[1]?.id ?? project.photos[0]?.id ?? ""), []);
  /** Says that own work was replaced, and how it comes back. */
  const madeRoom = useCallback(
    (before: Project) => {
      if (!before.photos.length || isSample(before)) return;
      // By now the new photos may have been moved, so one step back would not be enough.
      const back = () => {
        change(() => before);
        show(before);
      };
      toast(t("Your earlier project made room."), { id: "room", description: t("Undo brings it back."), action: { label: t("Undo"), onClick: back }, duration: 20_000 });
    },
    [change, show],
  );

  const add = useCallback(
    async (files: File[], anew = false) => {
      const packed = files.find((file) => file.name.toLowerCase().endsWith(`.${projectEnding}`));
      if (packed) {
        setReading(0);
        try {
          const { project, lost } = await unpackProject(packed, shelf);
          const before = now.current;
          change(() => project);
          show(project);
          madeRoom(before);
          if (lost.length) toast.error(plural(lost.length, "{count} photo in this project could not be read.", "{count} photos in this project could not be read."), { description: lost.join(", ") });
        } catch {
          toast.error(t("{name} is not a project of this app.", { name: packed.name }), { description: t("Choose a file that was saved here with “Save project”.") });
        } finally {
          setReading(null);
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
        setReading(index / list.length);
        try {
          const { blob, size, day, view } = await open(file, shelf.longest);
          const id = crypto.randomUUID();
          shelf.put(id, blob, size, view);
          photos.push({ ...newPhoto(id, file.name, size, day), seeking: true });
        } catch (error) {
          failed.push({ name: file.name, why: error instanceof PhotoError ? error.message : "The photo could not be read. The file may be damaged." });
        }
      }
      setReading(null);
      if (failed.length)
        toast.error(failed.length === 1 ? t("{name} could not be opened.", { name: failed[0].name }) : plural(failed.length, "{count} photo could not be opened.", "{count} photos could not be opened."), { description: t(failed[0].why) });
      if (files.length > room) toast.error(t("A project holds {count} photos.", { count: most }), { description: plural(files.length - room, "{count} photo was left out.", "{count} photos were left out.") });
      if (!photos.length) return;
      // Several at once come in any order. The oldest one belongs at the start.
      photos.sort((a, b) => (a.day && b.day ? a.day.localeCompare(b.day) : 0) || a.name.localeCompare(b.name, undefined, { numeric: true }));
      const next = change((current) => {
        const { photos: old, output } = replace ? blank() : current;
        // As long as nobody has chosen a length, there is time for every photo.
        const seconds = output.seconds === lengthFor(old.length) ? lengthFor(old.length + photos.length) : output.seconds;
        if (!replace) return addPhotos({ ...current, output: { ...output, seconds } }, photos);
        return addPhotos({ ...blank(), output: { ...output, kind: photos.length > 2 ? "video" : "page", seconds } }, photos);
      });
      const first = next.photos[0].id;
      setChosen((photos.find(({ id }) => id !== first) ?? photos[0]).id);
      if (anew) madeRoom(before);
    },
    [change, madeRoom, shelf, show],
  );
  const take = useCallback(
    (files: File[]) => {
      const next = () => add(files);
      queue.current = queue.current.then(next, next);
    },
    [add],
  );

  const startAgain = useCallback(async () => {
    try {
      const fresh = await sampleRoll(shelf);
      const before = now.current;
      change(() => fresh);
      setChosen(sampleId("roll-3"));
      const back = () => {
        change(() => before);
        show(before);
      };
      toast(t("The sample photos are back."), { id: "room", action: { label: t("Undo"), onClick: back }, duration: 12_000 });
    } catch {
      toast.error(t("The sample photos did not load."), { description: t("Check your connection and try again.") });
    }
  }, [change, shelf, show]);

  // ------------------------------------------------------------- opening

  useEffect(() => {
    if (!draft.ready || begun.current) return;
    begun.current = true;
    const start = async () => {
      const [handed, saved] = [await waiting(), check(stored.current)];
      const old = saved ? await bring(saved, shelf, storedBlob) : null;
      const own = old?.project.photos.length ? old.project : null;
      if (own) {
        reset(own);
        now.current = own;
        // Nothing has changed yet, unless a photo is gone.
        setTouched(Boolean(old?.lost.length));
        show(own);
      }
      if (old?.lost.length) sayLost(old.lost);
      if (handed && "samples" in handed) {
        const list = handed.samples.map(({ file, day, place }, index) => ({ file, day, more: index ? { place, found: still } : {} }));
        const fresh = await samples(shelf, list);
        if (own) {
          change(() => fresh);
          madeRoom(own);
        } else {
          reset(fresh);
          now.current = fresh;
          setTouched(true);
        }
        setChosen(fresh.photos[1].id);
        await arrived();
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
        // Until the photos lie in their own place, this was the only copy of them.
        await keepPhotos(ownIds(now.current), (id) => shelf.blob(id)).then(arrived, () => undefined);
      }
    };
    start()
      .catch(() => {
        setReady(true);
        toast.error(t("The sample photos did not load."), { description: t("You can still add your own.") });
      })
      .finally(opening.start);
  }, [draft.ready, shelf, add, change, madeRoom, reset, show, opening]);

  // Two tabs may have changed the project. The kit keeps both versions and offers the other one.
  useEffect(() => {
    goOn.current = (value) => {
      const next = async () => {
        const theirs = check(value);
        if (!theirs) return;
        setReading(0);
        try {
          const { project, lost } = await bring(theirs, shelf, storedBlob);
          change(() => project);
          show(project);
          if (lost.length) sayLost(lost);
        } finally {
          setReading(null);
        }
      };
      queue.current = queue.current.then(next, next);
    };
  }, [change, shelf, show]);

  // Photos are written once and right away, the project itself after every change.
  const own = ownIds(doc.value).join();
  // When there was no room for them, every change is another chance.
  const again = full ? doc.value : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another chance after a change
  useEffect(() => {
    if (!ready || !touched || !own) return;
    writers.current += 1;
    setWriting(true);
    keepPhotos(own.split(","), (id) => shelf.blob(id))
      .then(
        () => setFull(false),
        () => setFull(true),
      )
      .then(() => {
        writers.current -= 1;
        setWriting(writers.current > 0);
      });
  }, [own, again, ready, touched, shelf]);

  // ------------------------------------------------------------- what is shown

  const { photos } = doc.value;
  const selected = Math.max(
    0,
    photos.findIndex(({ id }) => id === chosen),
  );
  const settled = useMemo<Project>(() => usable(doc.value), [doc.value]);
  /** With the photo that somebody is holding. */
  const project = useMemo<Project>(() => (live ? changePhoto(settled, live.id, { place: live.place }) : settled), [settled, live]);

  const photo = photos[selected];
  const best = selected ? photo.found : null;
  /** How close a placement of the selected photo is to its best one. */
  const measure = useMemo(() => best && ((place: Place) => scoreOf(place, best)), [best]);

  const stateOf = useCallback(
    (index: number): State => {
      const one = project.photos[index];
      if (!index || !one) return "first";
      if (looking?.id === one.id) return "looking";
      if (one.found) return apart(one.found, one.place) < close ? "placed" : "moved";
      // Nobody knows its best place, so what was done by hand counts.
      if (apart(still, one.place) >= close) return "manual";
      return one.guess && !one.seeking ? "unsure" : "waiting";
    },
    [project, looking],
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
        if (!active) return;
        await teach(tool, one.id, other.id);
        found.set(other.id, (await tool.light(one.id, other.id, other.place)) ?? sameLight);
      }
      if (active) fill((current) => ({ ...current, photos: current.photos.map((other) => (found.has(other.id) ? { ...other, light: found.get(other.id) ?? null } : other)) }));
    };
    measureAll().catch(() => undefined);
    return () => {
      active = false;
    };
  }, [light, busy, fill, teach]);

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
    hold: useCallback((id: string, place: Place) => {
      // From now on the table shows this photo, whatever is being looked for.
      following.current = false;
      setLive({ id, place: sane(place) });
    }, []),
    /** Lets go of it. */
    drop: useCallback(
      (id: string, place: Place, label?: string) => {
        setLive(null);
        change((current) => {
          const at = current.photos.findIndex((one) => one.id === id);
          if (at < 1) return current;
          const [old, to] = [current.photos[at].place, sane(place)];
          // Whoever only touches it has not moved it.
          if (old.x === to.x && old.y === to.y && old.scale === to.scale && old.angle === to.angle) return current;
          return changePhoto(current, id, { place: to, seeking: false });
        }, label);
      },
      [change],
    ),
    align: { all: alignAll, one: alignOne, here: alignHere, stop },
    take,
    move: useCallback((id: string, to: number) => void change((current) => movePhoto(current, id, to)), [change]),
    remove: useCallback(
      (id: string) => {
        const at = now.current.photos.findIndex((one) => one.id === id);
        const next = change((current) => removePhoto(current, id));
        setChosen(next.photos[Math.min(at, next.photos.length - 1)]?.id ?? "");
      },
      [change],
    ),
    sort: useCallback(() => void change(sortByDay), [change]),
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
    /** Photos are on their way into the storage. Whoever leaves now loses them. */
    writing,
  };
}
export type Work = ReturnType<typeof useWork>;
