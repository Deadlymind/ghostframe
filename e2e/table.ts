// What the tests of the editor have in common: the film, the numbers, and photos to add.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { settle } from "./site";

export type File = { name: string; mimeType: string; buffer: Buffer };

export const film = (page: Page): Locator => page.getByRole("listbox", { name: "Photos" });
export const frames = (page: Page): Locator => film(page).getByRole("option");
export const match = (page: Page): Locator => page.locator(".match strong").first();
export const value = (page: Page, name: string): Locator => page.getByRole("spinbutton", { name, exact: true });

export async function open(page: Page): Promise<void> {
  await page.goto("/editor/");
  await expect(frames(page)).toHaveCount(6);
  await settle(page);
}
export async function lineUp(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Line up all photos" }).click();
  await expect(page.getByText("5 photos are in place.")).toBeVisible({ timeout: 45_000 });
}
export async function saved(page: Page, act: () => Promise<unknown>): Promise<{ name: string; bytes: Buffer }> {
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), act()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
}
/** Real photographs from the samples, under the names that a phone would give them. */
export const photo = (file: string, name: string): File => ({ name, mimeType: "image/webp", buffer: readFileSync(path.join(__dirname, "../public/samples", `${file}.webp`)) });
export async function add(page: Page, files: File[]): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add photos" }).first().click()]);
  await chooser.setFiles(files);
}

/**
 * Leaves in the browser what the first published version of this design wrote there, in December 2026: a project
 * without the fields that came later, its photos, and their list. One photo was lined up, about another one it was
 * not sure. The page that is open must be one of this site.
 */
export async function leaveEarlierWork(page: Page): Promise<void> {
  const still = { x: 0, y: 0, scale: 1, angle: 0 };
  const place = { x: 0.031, y: -0.012, scale: 0.94, angle: 5.5 };
  const at = Date.now() - 86_400_000;
  const photos = [
    { id: "photo-1", name: "IMG_20230709_101500.webp", label: "", day: "2023-07-09", width: 1500, height: 1000, place: still, found: null, light: null },
    { id: "photo-2", name: "IMG_20231022_091500.webp", label: "Autumn", day: "2023-10-22", width: 1500, height: 1000, place, found: place, light: { red: 0.02, green: 0, blue: -0.01 } },
    { id: "photo-3", name: "2024-05-05 lake.webp", label: "", day: "2024-05-05", width: 1200, height: 800, place: still, found: null, light: null },
  ];
  const project = {
    title: "The cabin",
    photos,
    frame: { shape: "4:3", border: "trim", zoom: 1.2, x: 0, y: 0, angle: -1.5 },
    output: { kind: "video", size: 720, move: "steps", seconds: 9, soft: true, back: true, layout: "side", file: "jpeg", words: true, days: true, count: false },
    light: 0.4,
  };
  const entries = {
    "ghostframe.photos": photos.map(({ id }) => ({ id, at })),
    "ghostframe.project": { version: 1, at, value: project },
  };
  const files = Object.fromEntries(["roll-1", "roll-3", "elsewhere"].map((file, index) => [`ghostframe.photo.photo-${index + 1}`, photo(file, "").buffer.toString("base64")]));
  await page.evaluate(
    async (left) => {
      const request = indexedDB.open("loadout", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("drafts");
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const step = db.transaction("drafts", "readwrite");
      const store = step.objectStore("drafts");
      for (const [key, text] of Object.entries(left.files)) store.put(new Blob([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], { type: "image/webp" }), key);
      for (const [key, entry] of Object.entries(left.entries)) store.put(entry, key);
      await new Promise<void>((resolve, reject) => {
        step.oncomplete = () => resolve();
        step.onerror = () => reject(step.error);
      });
      db.close();
    },
    { entries, files },
  );
}
/** That work is open, with everything that was in it. */
export async function seeEarlierWork(page: Page): Promise<void> {
  await expect(frames(page)).toHaveCount(3);
  await expect(frames(page).nth(0)).toHaveAccessibleName(/Jul 9, 2023, first photo$/);
  await expect(frames(page).nth(1)).toHaveAccessibleName(/Autumn, in place$/);
  await expect(frames(page).nth(2)).toHaveAccessibleName(/May 5, 2024, not lined up yet$/);
  await frames(page).nth(1).click();
  for (const [name, number] of [["Turn", "5.50"], ["Size", "94.0"]]) await expect(value(page, name)).toHaveValue(number);
  await expect(match(page)).toHaveText("100");
  await expect(page.getByRole("slider", { name: "Same light as the first photo" })).toHaveValue("40");
  await page.getByRole("tab", { name: "Output" }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("The cabin");
  await expect(page.getByRole("radio", { name: /^Video/ })).toBeChecked();
  await expect(page.locator(".foot")).toContainText("960 × 720 pixels, 9 seconds");
}
