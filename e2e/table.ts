// What the tests of the editor have in common: the film, the numbers, and photos to add.
import { readFileSync } from "node:fs";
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
export const photo = (file: string, name: string): File => ({ name, mimeType: "image/webp", buffer: readFileSync(`public/samples/${file}.webp`) });
export async function add(page: Page, files: File[]): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add photos" }).first().click()]);
  await chooser.setFiles(files);
}
