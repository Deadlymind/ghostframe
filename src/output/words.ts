// What gets written into the pictures, in the language of the page.
import { locale, rtl, t } from "@/i18n";
import type { Letters, Words } from "@/engine/draw";
import { daysBetween } from "@/engine/exif";
import type { Project } from "@/engine/project";

/** 14 July 2024, as people write it in this language. */
export function dayText(day: string, language = locale()): string {
  return day ? new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`)) : "";
}
/** 14 Jul, with the year only where a new one begins. For places with little room. */
export function dayNote(day: string, before: string | undefined, language = locale()): string {
  if (!day) return "";
  const year = before?.slice(0, 4) === day.slice(0, 4) ? undefined : "numeric";
  return new Intl.DateTimeFormat(language, { day: "numeric", month: "short", year, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}
/** 6 seconds, 1 second, 1.5 seconds. */
export const secondsText = (seconds: number, language = locale()): string => new Intl.NumberFormat(language, { style: "unit", unit: "second", unitDisplay: "long", maximumFractionDigits: 1 }).format(seconds);
export function monthText(day: string, language = locale()): string {
  return new Intl.DateTimeFormat(language, { month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}

/** The words for one photo. `compared` means that two photos stand next to each other as before and after. */
export function wordsFor(project: Project, index: number, compared: boolean): Words {
  const { photos, output } = project;
  const photo = photos[index];
  if (!photo) return { main: "", note: "" };
  const main = output.words ? photo.label || (compared ? t(index ? "After" : "Before") : "") : "";
  const first = photos.find((one) => one.day)?.day ?? "";
  const passed = output.count ? daysBetween(first, photo.day) : null;
  const notes = [output.days ? dayText(photo.day) : "", passed === null ? "" : t("Day {number}", { number: (passed + 1).toLocaleString(locale()) })];
  return { main, note: notes.filter(Boolean).join(", ") };
}

/** The typeface of the page, for words that are drawn. */
export const letters = (): Letters => ({ family: getComputedStyle(document.body).fontFamily || "sans-serif", rtl: rtl() });
/** Waits for the letters these words need. Each script is a file of its own, and a drawing does not wait for it. */
export async function typeset(words: string[]): Promise<void> {
  const { family } = letters();
  await Promise.allSettled([400, 600, 700].map((weight) => document.fonts.load(`${weight} 20px ${family}`, words.join(" "))));
}
export const yearText = (day: string, language = locale()): string => new Intl.DateTimeFormat(language, { year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
