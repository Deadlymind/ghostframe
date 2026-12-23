// Lines up a whole series, one question at a time: which two photos should be
// compared next, and what follows from the answers so far?
//
// Every photo is compared with the first one. A photo that has too little in common
// with it (a building site in month 1 and month 12) is compared with neighbours that
// already lie in place.
//
// What is still to be done is noted on the photos themselves. So nothing has to start
// from the beginning when a photo is added, moved or removed in the middle of it, after
// a step back, or when the page was closed.

import type { Match } from "./align";
import { joined, type Place, sane } from "./geometry";
import type { Photo, Project } from "./project";

/** What the search said about two photos, under `between(first, second)`. It would always say the same, so it is asked once. */
export type Answers = ReadonlyMap<string, Match>;
export const between = (first: string, second: string): string => `${first} ${second}`;

type Onward = {
  /** With everything that follows from the answers. The same object if nothing does. */
  project: Project;
  /** The next two photos to compare: where does the second one lie on the first? Nothing if all is done. */
  ask?: readonly [first: string, second: string];
};

export function onward(project: Project, answers: Answers): Onward {
  const photos = [...project.photos];
  const [first] = photos;
  const open = () => photos.filter((photo, index) => index > 0 && photo.seeking);
  let changed = false;
  const settle = (photo: Photo, change: Partial<Photo>) => {
    photos[photos.indexOf(photo)] = { ...photo, seeking: false, ...change };
    changed = true;
  };
  const put = (photo: Photo, place: Place) => settle(photo, { place: sane(place), found: sane(place), guess: null });
  const result = (ask?: Onward["ask"]): Onward => ({ project: changed ? { ...project, photos } : project, ask });

  for (const photo of open()) {
    const answer = answers.get(between(first.id, photo.id));
    if (!answer) return result([first.id, photo.id]);
    if (answer.sure) put(photo, answer.place);
  }
  /** Lets a neighbour help one of those that are left. */
  const help = (): Onward["ask"] | "helped" | undefined => {
    for (const photo of open()) {
      const at = photos.indexOf(photo);
      const near = photos
        .map((other, index) => ({ ...other, away: Math.abs(index - at) }))
        .filter(({ found }, index) => index > 0 && found)
        .sort((one, two) => one.away - two.away)
        .slice(0, 2);
      for (const { id, found } of near) {
        const answer = answers.get(between(id, photo.id));
        if (!answer) return [id, photo.id];
        if (!answer.sure || !found) continue;
        put(photo, joined(found, answer.place));
        return "helped";
      }
    }
    return undefined;
  };
  // Every photo that found its place may help the next one, so go round until nothing changes.
  for (;;) {
    const next = help();
    if (next === "helped") continue;
    if (next) return result(next);
    break;
  }
  for (const photo of open()) settle(photo, { found: null, guess: sane(answers.get(between(first.id, photo.id))?.place ?? photo.place) });
  return result();
}
