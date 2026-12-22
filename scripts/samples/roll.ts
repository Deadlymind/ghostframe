// How the sample photographs were taken. The tests and the pages share this list.
import type { Hold, Shot } from "./scene";

export type Sample = { file: string; label: string; day: string; shot: Omit<Shot, "width" | "height"> };

/** Twelve photos of one year, taken from a tripod. */
export const months: Sample[] = Array.from({ length: 12 }, (_, month) => ({
  file: `year-${String(month + 1).padStart(2, "0")}`,
  label: "",
  day: `2024-${String(month + 1).padStart(2, "0")}-14`,
  shot: { month, grain: 0.12 },
}));

const held = (month: number, day: string, file: string, hold: Hold, stops = 0, warmth = 0): Sample => ({ file, label: "", day, shot: { month, hold, stops, warmth, grain: 0.25 } });
/** Six photos taken by hand, from about the same spot and with whatever the camera made of the light. */
export const roll: Sample[] = [
  held(6, "2023-07-09", "roll-1", {}),
  held(8, "2023-09-24", "roll-2", { x: -0.05, y: 0.03, turn: 2.6, zoom: 1.06 }, -0.35, 0.35),
  held(9, "2023-10-22", "roll-3", { x: 0.06, y: -0.05, turn: -6.5, zoom: 1.2 }, 0.3, -0.45),
  held(0, "2024-01-14", "roll-4", { x: 0.045, y: 0.025, turn: 3.4, zoom: 0.96 }, -0.45, -0.2),
  held(3, "2024-04-21", "roll-5", { x: -0.03, y: -0.035, turn: -2.2, zoom: 1.1 }, 0.35, 0.3),
  held(5, "2024-06-16", "roll-6", { x: 0.02, y: 0.045, turn: 4.4, zoom: 1.03 }, -0.25, -0.35),
];
/** Somewhere else. Nothing here can be lined up with the house. */
export const elsewhere: Sample = { file: "elsewhere", label: "", day: "2024-05-05", shot: { month: 8.4, place: 4, grain: 0.25, hold: { turn: 1.5 } } };
