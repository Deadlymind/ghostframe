// The main journeys: the photo in your hand on the first page, a roll that lines
// itself up, photos of one's own, every kind of file, and all of it on a phone.
import { expect, type Page, test } from "@playwright/test";
import { overflow, settle, shoot, sizes, watch } from "./site";
import { add, frames, lineUp, match, open, photo, saved, value } from "./table";

/** Lets a page believe that so many days have passed. */
const daysLater = (page: Page, days: number): Promise<unknown> =>
  page.addInitScript((time) => {
    const now = Date.now;
    Date.now = () => now() + time;
  }, days * 86_400_000);
/** How many photos this browser keeps. */
const keptPhotos = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const opening = indexedDB.open("loadout", 1);
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const keys = opening.result.transaction("drafts").objectStore("drafts").getAllKeys();
          keys.onsuccess = () => {
            opening.result.close();
            resolve(keys.result.filter((key) => String(key).startsWith("ghostframe.photo.")).length);
          };
        };
      }),
  );
/** What a browser makes of a video. */
const played = (page: Page, { name, bytes }: { name: string; bytes: Buffer }): Promise<{ size: number[]; duration: number }> =>
  page.evaluate(
    async (source) => {
      const video = document.createElement("video");
      video.muted = true;
      video.src = source;
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error(video.error?.message));
      });
      return { size: [video.videoWidth, video.videoHeight], duration: video.duration };
    },
    `data:video/${name.split(".").at(-1)};base64,${bytes.toString("base64")}`,
  );
/** Width and height written in a JPEG file. */
function jpegSize(bytes: Buffer): [number, number] {
  let at = 2;
  while (at < bytes.length) {
    const kind = bytes[at + 1];
    if (kind >= 0xc0 && kind <= 0xc3) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  throw new Error("No size in this file");
}
function zipNames(bytes: Buffer): string[] {
  const names: string[] = [];
  for (let at = bytes.indexOf("PK\x01\x02", 0, "latin1"); at >= 0; at = bytes.indexOf("PK\x01\x02", at + 4, "latin1")) names.push(bytes.subarray(at + 46, at + 46 + bytes.readUInt16LE(at + 28)).toString("utf8"));
  return names;
}

test.describe("the first page", () => {
  test("two exposures become one with the keyboard alone", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    const ring = page.getByRole("application", { name: "Red photo" });
    const hero = page.locator(".hero");
    await expect(hero).toHaveAttribute("data-state", "apart");
    await settle(page, 700);
    const score = async () => Number(await page.locator(".console-score strong").textContent());
    expect(await score()).toBeLessThan(50);
    await ring.focus();
    // Turned by 4.6 degrees and 7 percent too large.
    for (let step = 0; step < 4; step += 1) await page.keyboard.press("Shift+Period");
    for (let step = 0; step < 6; step += 1) await page.keyboard.press(".");
    for (let step = 0; step < 34; step += 1) await page.keyboard.press("-");
    await shoot(page, "ghostframe-home-almost");
    const away = () =>
      hero.evaluate((element) => {
        const at = (name: string) => Number.parseFloat((element as HTMLElement).style.getPropertyValue(name));
        return [at("--pin-x") - at("--base-x"), at("--pin-y") - at("--base-y")];
      });
    for (let step = 0; step < 90; step += 1) {
      if ((await hero.getAttribute("data-state")) !== "apart") break;
      const [x, y] = await away();
      const key = Math.abs(x) > Math.abs(y) ? (x > 0 ? "ArrowLeft" : "ArrowRight") : y > 0 ? "ArrowUp" : "ArrowDown";
      await page.keyboard.press(Math.max(Math.abs(x), Math.abs(y)) > 24 ? `Shift+${key}` : key);
    }
    await expect(hero).toHaveAttribute("data-state", "matched");
    await expect(page.locator(".console-score strong")).toHaveText("100");
    const line = page.getByRole("slider", { name: "Line between the photos" });
    await line.focus();
    await page.keyboard.press("End");
    await expect(line).toHaveValue("100");
    expect(problems).toEqual([]);
  });

  test("what was lined up there goes on in the editor", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".hero")).toHaveAttribute("data-state", "apart");
    await page.getByRole("button", { name: "Let it align itself" }).click();
    await expect(page.locator(".hero")).toHaveAttribute("data-state", "matched", { timeout: 30_000 });
    await settle(page, 600);
    await shoot(page, "ghostframe-home-matched");
    await page.getByRole("button", { name: "Open this in the editor" }).click();
    await page.waitForURL("**/editor/");
    await expect(frames(page)).toHaveCount(2);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/Jan 14, 2024, in place/);
    await expect(match(page)).toHaveText("100");
  });
});

test("two harder photos align themselves, and a different place is left alone", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/");
  await settle(page);
  const section = page.getByRole("region", { name: "Or let it align itself" });
  const verdict = section.getByRole("status");
  const align = section.getByRole("button", { name: "Align these two" });
  await align.click();
  // Held at an angle of 6.5 degrees, and 1.2 times closer.
  await expect(verdict).toHaveText(/^Found in .+: turned by 6\.5° and scaled to 83 %\. This fits [2-5](\.\d)? times as well as any other position\.$/, { timeout: 45_000 });
  await section.evaluate((element) => element.scrollIntoView());
  await settle(page, 700);
  await shoot(page, "ghostframe-home-itself");
  const picture = (): Promise<string> => section.locator("canvas").first().evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL());
  const choose = async (name: string) => {
    await section.getByRole("radio", { name }).check({ force: true });
    await settle(page, 500);
  };
  await choose("A different place");
  await choose("Same place in October");
  const october = await picture();
  await choose("A different place");
  await align.click();
  await expect(verdict).toHaveText(/^Not sure, so nothing was moved\./, { timeout: 45_000 });
  await settle(page, 300);
  // Neither photo has moved, and it is the other one that is shown.
  expect(await picture()).not.toBe(october);
  await shoot(page, "ghostframe-home-not-sure");
  expect(problems).toEqual([]);
});

test("the first page plays the year and makes all five files on the spot", async ({ page }) => {
  test.setTimeout(180_000);
  const problems = watch(page);
  await page.goto("/");
  await settle(page);
  const year = page.getByRole("region", { name: "Then let the year go by" });
  const month = year.getByRole("slider", { name: "Month of the year" });
  await expect(month).toHaveAttribute("aria-valuetext", "July");
  await month.focus();
  await page.keyboard.press("ArrowRight");
  await expect(month).toHaveAttribute("aria-valuetext", "August");
  await year.getByRole("button", { name: "Play" }).click();
  await expect(month).not.toHaveAttribute("aria-valuetext", "August");
  await year.getByRole("button", { name: "Pause" }).click();
  const film = await saved(page, () => year.getByRole("button", { name: "Save as video" }).click());
  expect(film.name).toBe("A year at the cabin.mp4");
  expect((await played(page, film)).duration).toBeCloseTo(6, 1);

  const files = page.getByRole("region", { name: "Take it with you" });
  const make = async (name: string): Promise<{ name: string; bytes: Buffer }> => {
    const file = await saved(page, () => files.getByRole("button", { name }).click());
    await expect(files.getByRole("button", { name: /^Making it/ })).toHaveCount(0);
    return file;
  };
  const html = await make("Save page");
  expect(html.name).toBe("A year at the cabin.html");
  expect(html.bytes.toString("utf8")).toContain("<!doctype html>");
  const video = await make("Save video");
  expect(video.name).toBe("A year at the cabin.mp4");
  expect((await played(page, video)).duration).toBeCloseTo(6, 1);
  expect(jpegSize((await make("Save picture")).bytes)[0]).toBeGreaterThan(2000);
  expect(jpegSize((await make("Save contact sheet")).bytes)[0]).toBeGreaterThan(2000);
  const names = zipNames((await make("Save photos")).bytes);
  expect(names).toHaveLength(12);
  expect(names[6]).toContain("July");
  expect(problems).toEqual([]);
});

test.describe("the editor", () => {
  test("lines up the sample, and takes it back", async ({ page }) => {
    const problems = watch(page);
    await open(page);
    await expect(match(page)).toHaveText("?");
    await shoot(page, "ghostframe-table");
    await page.getByRole("button", { name: "Line up all photos" }).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(frames(page).nth(2)).toHaveAccessibleName(/being lined up/, { timeout: 20_000 });
    await shoot(page, "ghostframe-searching");
    await expect(page.getByText("5 photos are in place.")).toBeVisible({ timeout: 45_000 });
    for (const index of [1, 2, 3, 4, 5]) await expect(frames(page).nth(index)).toHaveAccessibleName(/in place$/);
    await settle(page, 400);
    expect(Number(await match(page).textContent())).toBeGreaterThanOrEqual(99);
    // The third photo was taken with the camera held crooked, by 6.5 degrees.
    expect(Number(await value(page, "Turn").inputValue())).toBeCloseTo(6.5, 0);
    await shoot(page, "ghostframe-aligned");
    await page.setViewportSize(sizes.desktop);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.getByRole("button", { name: "Close" }).first().click();
    await settle(page, 400);
    await shoot(page, "ghostframe-aligned-dark");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(frames(page).nth(2)).toHaveAccessibleName(/not lined up yet$/);
    await expect(match(page)).toHaveText("?");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(frames(page).nth(2)).toHaveAccessibleName(/in place$/);
    await page.getByRole("tabpanel").getByRole("button", { name: "See the result" }).click();
    await expect(page.getByRole("img", { name: "Preview of the video" })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("moves a photo with the mouse, by numbers and with the keys", async ({ page }) => {
    await open(page);
    const ring = page.getByRole("application", { name: /^Move / });
    const box = await ring.boundingBox();
    if (!box) throw new Error("There is no ring");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y - 30, { steps: 6 });
    await page.mouse.up();
    const across = Number(await value(page, "Left or right").inputValue());
    expect(across).toBeGreaterThan(3);
    expect(Number(await value(page, "Up or down").inputValue())).toBeCloseTo(-across / 2, 0);
    // Whoever does it by hand is not told that it still has to be done.
    await expect(frames(page).nth(2)).toHaveAccessibleName(/moved by hand$/);
    // The knob on the ring turns it.
    await page.mouse.move(x + 60 + 46, y - 30);
    await page.mouse.down();
    await page.mouse.move(x + 60, y - 30 + 46, { steps: 8 });
    await page.mouse.up();
    expect(Number(await value(page, "Turn").inputValue())).toBeCloseTo(90, 0);
    await value(page, "Turn").fill("-12.5");
    await value(page, "Turn").press("Enter");
    await expect(value(page, "Turn")).toHaveValue("-12.5");
    await ring.focus();
    await page.keyboard.press("Shift+Period");
    await expect(value(page, "Turn")).toHaveValue("-11.50");
    for (const step of [1, 2, 3, 4]) await test.step(`undo ${step}`, () => page.keyboard.press("ControlOrMeta+z"));
    await expect(value(page, "Turn")).toHaveValue("0.00");
    await expect(frames(page).nth(2)).toHaveAccessibleName(/not lined up yet$/);
    await expect(value(page, "Left or right")).toHaveValue("0.00");
    await expect(page.getByRole("button", { name: "Undo" }).first()).toBeDisabled();
    // A slider has the arrow keys to itself. The photo does not move along.
    await page.getByRole("slider", { name: "Turn", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(value(page, "Turn")).not.toHaveValue("0.00");
    await expect(value(page, "Left or right")).toHaveValue("0.00");
  });

  test("shows both photos in five ways, with grid and magnifier", async ({ page }) => {
    await open(page);
    await lineUp(page);
    for (const [key, name] of [["2", "Outlines"], ["3", "Fade"], ["4", "Difference"], ["5", "Blink"]]) {
      await page.keyboard.press(key);
      await expect(page.getByRole("radio", { name })).toBeChecked();
      await settle(page, 150);
      if (key !== "5") await shoot(page, `ghostframe-look-${name.toLowerCase()}`);
    }
    await page.keyboard.press("1");
    await page.keyboard.press("g");
    await page.keyboard.press("m");
    await expect(page.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("img", { name: "Magnified point under the ring" })).toBeVisible();
    await settle(page, 200);
    await shoot(page, "ghostframe-grid-magnifier");
  });

  test("changes the order on the film", async ({ page }) => {
    await open(page);
    await expect(frames(page).nth(3)).toHaveAccessibleName(/Jan 14, 2024/);
    // Below the frames the year stands only where a new one begins.
    await expect(frames(page)).toHaveText(["Jul 9, 2023", "Sep 24", "Oct 22", "Jan 14, 2024", "Apr 21", "Jun 16"]);
    await frames(page).nth(3).focus();
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(frames(page).nth(2)).toHaveAccessibleName(/Jan 14, 2024/);
    await expect(frames(page).nth(2)).toBeFocused();
    await page.getByRole("button", { name: "Sort by date" }).click();
    await expect(frames(page).nth(3)).toHaveAccessibleName(/Jan 14, 2024/);
    // By hand: the last frame goes to the front.
    const [from, to] = [await frames(page).nth(5).boundingBox(), await frames(page).nth(0).boundingBox()];
    if (!from || !to) throw new Error("There is no film");
    await page.mouse.move(from.x + from.width / 2, from.y + 30);
    await page.mouse.down();
    await page.mouse.move(to.x + 20, to.y + 30, { steps: 10 });
    await page.mouse.up();
    await expect(frames(page).nth(0)).toHaveAccessibleName(/Jun 16, 2024, first photo/);
    // Pulled away at once and let go outside: afterwards nothing hangs on the mouse.
    await page.mouse.move(from.x + 20, from.y + 30);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y - 240);
    await page.mouse.up();
    await page.mouse.move(from.x + 20, from.y + 30);
    await page.mouse.move(from.x + 60, from.y + 30, { steps: 4 });
    await expect(page.locator("[data-held]")).toHaveCount(0);
    await frames(page).nth(0).focus();
    await page.keyboard.press("Delete");
    await expect(frames(page)).toHaveCount(5);
  });

  test("reads photos that come shortly after each other in their order", async ({ page }) => {
    await open(page);
    const field = page.locator('input[type="file"][multiple]');
    await field.setInputFiles([photo("roll-1", "IMG_20230709_101500.webp")]);
    await field.setInputFiles([photo("roll-4", "IMG_20240114_120000.webp")]);
    await expect(page.getByText("1 photo is in place.")).toBeVisible({ timeout: 45_000 });
    await expect(frames(page)).toHaveText(["Jul 9, 2023", "Jan 14, 2024"]);
  });

  test("takes photos of one's own, keeps them, and packs them into a project file", async ({ page }) => {
    const problems = watch(page);
    await open(page);
    await add(page, [photo("roll-3", "IMG_20231022_091500.webp"), photo("roll-1", "IMG_20230709_101500.webp"), photo("roll-4", "IMG_20240114_120000.webp")]);
    await expect(page.getByText("2 photos are in place.")).toBeVisible({ timeout: 45_000 });
    await expect(frames(page)).toHaveCount(3);
    await expect(frames(page).nth(0)).toHaveAccessibleName(/Jul 9, 2023, first photo/);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/Oct 22, in place/);
    await page.getByRole("textbox", { name: "Label" }).fill("Autumn");
    await expect(frames(page).nth(1)).toHaveAccessibleName(/Autumn, in place/);
    const turn = await value(page, "Turn").inputValue();
    expect(Number(turn)).toBeCloseTo(6.5, 0);
    await page.getByRole("button", { name: "Project" }).click();
    await expect(page.getByText(/^Kept on this device since/)).toBeVisible();
    await shoot(page, "ghostframe-project-menu");
    await page.keyboard.press("Escape");

    // A second after the last change, the page can be closed.
    await page.waitForTimeout(1000);
    await page.reload();
    await expect(frames(page)).toHaveCount(3);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/Autumn, in place/);
    await expect(value(page, "Turn")).toHaveValue(turn);

    const file = await saved(page, () => page.keyboard.press("ControlOrMeta+Shift+s"));
    expect(file.name).toBe("Lined up photos.ghostframe");
    expect(zipNames(file.bytes)[0]).toBe("project.json");
    expect(zipNames(file.bytes)).toHaveLength(4);
    await page.getByRole("button", { name: "Project" }).click();
    await page.getByRole("button", { name: "Start again with the sample photos" }).click();
    await expect(frames(page)).toHaveCount(6);
    await page.locator('input[type="file"][accept=".ghostframe"]').setInputFiles({ name: "garden.ghostframe", mimeType: "application/octet-stream", buffer: file.bytes });
    await expect(frames(page)).toHaveCount(3);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/Autumn, in place/);
    expect(problems).toEqual([]);
  });

  test("says so when a photo shows another place, and when a file is no photo", async ({ page }) => {
    await open(page);
    await add(page, [photo("roll-1", "2023-07-09 cabin.webp"), photo("elsewhere", "2024-05-05 lake.webp"), { name: "2024-06-01 broken.png", mimeType: "image/png", buffer: Buffer.from("This is not a picture.") }]);
    await expect(page.getByText("2024-06-01 broken.png could not be opened.")).toBeVisible();
    await expect(page.getByText("1 photo did not find its place.")).toBeVisible({ timeout: 45_000 });
    await expect(frames(page)).toHaveCount(2);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/not sure$/);
    await expect(page.locator(".match-words")).toContainText("Not sure. No position fits clearly better than all others.");
    await shoot(page, "ghostframe-not-sure");
  });

  test("says so when the device has no room for the photos", async ({ page }) => {
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (String(key).startsWith("ghostframe.photo.")) throw new DOMException("Full", "QuotaExceededError");
        return put.call(this, value, key);
      };
    });
    await open(page);
    await add(page, [photo("roll-1", "IMG_20230709_101500.webp"), photo("roll-3", "IMG_20231022_091500.webp")]);
    const alarm = "This browser does not keep your work. Save the project before you close the page.";
    await expect(page.locator(".k-toasts").getByText(alarm)).toBeVisible();
    await expect(page.getByText("1 photo is in place.")).toBeVisible({ timeout: 45_000 });
    // The next change must not make it look as if everything were safe.
    await value(page, "Turn").fill("2");
    await value(page, "Turn").press("Enter");
    await settle(page, 1200);
    await page.getByRole("button", { name: "Project", exact: true }).click();
    await expect(page.locator(".sheet-menu [data-alarm]")).toHaveText(alarm);
    await page.keyboard.press("Escape");
    // Whoever leaves now would lose them, so the browser asks first.
    const asked = page.waitForEvent("dialog").then(async (dialog) => {
      await dialog.dismiss();
      return dialog.type();
    });
    await page.getByRole("link", { name: "How it works" }).first().click();
    expect(await asked).toBe("beforeunload");
    await expect(frames(page)).toHaveCount(2);
  });

  test("keeps the work until somebody clears it", async ({ page }) => {
    await open(page);
    await add(page, [photo("roll-1", "IMG_20230709_101500.webp"), photo("roll-3", "IMG_20231022_091500.webp")]);
    await expect(page.getByText("1 photo is in place.")).toBeVisible({ timeout: 45_000 });
    await settle(page, 1200);
    await page.getByRole("link", { name: "Privacy" }).first().click();
    const kept = page.getByText("A project with 2 photos of yours is kept on this device.");
    await expect(kept).toBeVisible();
    const clear = page.getByRole("button", { name: "Clear saved work" });
    await clear.click();
    await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Clear it for good" })).toBeInViewport({ ratio: 1 });
    await shoot(page, "ghostframe-privacy-clear");
    await page.keyboard.press("Enter");
    await expect(clear).toBeFocused();
    await expect(kept).toBeVisible();
    // A double click opens the question and does not answer it.
    await clear.dblclick();
    await page.getByRole("button", { name: "Clear it for good" }).click();
    await expect(page.getByText("Your saved work is gone from this device.")).toBeFocused();
    await page.getByRole("link", { name: "Editor", exact: true }).first().click();
    await expect(frames(page)).toHaveCount(6);
    await page.reload();
    await expect(frames(page)).toHaveCount(6);
  });

  test("takes photos from the first page, and brings the earlier project back", async ({ page }) => {
    const problems = watch(page);
    await open(page);
    await add(page, [photo("roll-1", "IMG_20230709_101500.webp"), photo("roll-3", "IMG_20231022_091500.webp")]);
    await expect(page.getByText("1 photo is in place.")).toBeVisible({ timeout: 45_000 });
    await page.getByRole("textbox", { name: "Label" }).fill("Autumn");
    await settle(page, 1200);
    await page.goto("/");
    await settle(page);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Line up your own photos" }).first().click()]);
    await chooser.setFiles([photo("roll-6", "IMG_20240616_120000.webp"), photo("roll-4", "IMG_20240114_120000.webp"), photo("roll-5", "IMG_20240421_120000.webp")]);
    await page.waitForURL("**/editor/");
    await expect(frames(page)).toHaveCount(3);
    await expect(page.getByText("2 photos are in place.")).toBeVisible({ timeout: 45_000 });
    await expect(frames(page).nth(0)).toHaveAccessibleName(/Jan 14, 2024, first photo/);
    // The new photos have been lined up meanwhile. That is one more step, and still one click brings everything back.
    await page.locator(".k-toasts").getByRole("button", { name: "Undo" }).click();
    await expect(frames(page)).toHaveCount(2);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/Autumn, in place/);
    expect(problems).toEqual([]);
  });

  test("keeps the work of two tabs, with the photos of both", async ({ page, context }) => {
    test.setTimeout(120_000);
    await open(page);
    await add(page, [photo("roll-1", "IMG_20230709_101500.webp"), photo("roll-3", "IMG_20231022_091500.webp")]);
    await expect(page.getByText("1 photo is in place.")).toBeVisible({ timeout: 45_000 });
    await settle(page, 1200);
    const second = await context.newPage();
    await second.goto("/editor/");
    await expect(frames(second)).toHaveCount(2);
    await settle(second, 1200);
    await add(second, [photo("roll-4", "IMG_20240114_120000.webp")]);
    await expect(second.getByText("1 photo is in place.")).toBeVisible({ timeout: 45_000 });
    await settle(second, 1200);
    // The first tab goes on without knowing about the third photo.
    await page.getByRole("textbox", { name: "Label" }).fill("Autumn");
    await settle(page, 1200);
    await page.close();
    await second.close();

    const later = await context.newPage();
    const problems = watch(later);
    await daysLater(later, 1);
    await later.goto("/editor/");
    await expect(frames(later)).toHaveCount(2);
    await expect(frames(later).nth(1)).toHaveAccessibleName(/Autumn/);
    const message = later.locator(".k-toasts");
    await message.getByRole("button", { name: "Show the other one" }).click();
    await expect(frames(later)).toHaveCount(3);
    await expect(frames(later).nth(2)).toHaveAccessibleName(/Jan 14, 2024, in place/);
    await shoot(later, "ghostframe-other-tab");
    await message.getByRole("button", { name: "Switch back" }).click();
    await expect(frames(later)).toHaveCount(2);
    await expect(frames(later).nth(1)).toHaveAccessibleName(/Autumn/);
    await settle(later, 1200);
    expect(await keptPhotos(later)).toBe(3);
    await later.close();

    // After two weeks the other version is given up, and with it the photo that only it needed.
    const last = await context.newPage();
    await daysLater(last, 16);
    await last.goto("/editor/");
    await expect(frames(last)).toHaveCount(2);
    await expect(frames(last).nth(1)).toHaveAccessibleName(/Autumn/);
    await expect.poll(() => keptPhotos(last)).toBe(2);
    expect(problems).toEqual([]);
  });

  test("levels the horizon with a line, and undoes it", async ({ page }) => {
    await open(page);
    await page.getByRole("tab", { name: "Output" }).click();
    await page.getByRole("button", { name: "Draw along the horizon" }).click();
    const sheet = page.locator(".preview-level");
    const box = await sheet.boundingBox();
    if (!box) throw new Error("There is nothing to draw on");
    // Ten to one is a slope of 5.71 degrees.
    await page.mouse.move(box.x + 100, box.y + 200);
    await page.mouse.down();
    await page.mouse.move(box.x + 500, box.y + 240, { steps: 5 });
    await shoot(page, "ghostframe-horizon");
    await page.mouse.up();
    await expect(sheet).toBeHidden();
    expect(Number(await value(page, "Straighten").inputValue())).toBeCloseTo(5.71, 1);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(value(page, "Straighten")).toHaveValue("0.00");
  });

  test("starts from nothing", async ({ page }) => {
    await open(page);
    for (let left = 5; left >= 0; left -= 1) {
      await page.keyboard.press("Delete");
      if (left) await expect(frames(page)).toHaveCount(left);
    }
    await expect(page.getByRole("heading", { name: "Two photos of the same place" })).toBeVisible();
    await shoot(page, "ghostframe-empty");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(frames(page)).toHaveCount(1);
    await expect(page.getByText("This is the first photo. Add a second one of the same place.")).toBeVisible();
    await shoot(page, "ghostframe-one-photo");
  });
});

test.describe("what comes out", () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    await lineUp(page);
    await page.locator(".k-toasts").getByRole("button", { name: "See the result" }).click();
  });
  const choose = (page: Page, name: RegExp) => page.getByRole("radio", { name }).check({ force: true });

  test("a video with a known length", async ({ page }) => {
    test.setTimeout(120_000);
    await expect(page.getByRole("img", { name: "Preview of the video" })).toBeVisible();
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
    await shoot(page, "ghostframe-output-video");
    const still = await saved(page, () => page.getByRole("button", { name: "Save frame as PNG" }).click());
    expect(still.bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect([still.bytes.readUInt32BE(16), still.bytes.readUInt32BE(20)]).toEqual([1620, 1080]);
    await value(page, "Duration").fill("2");
    await page.getByRole("combobox", { name: "Shorter side" }).selectOption("720");
    await expect(page.getByText("1,080 × 720 pixels, 2 seconds")).toBeVisible();
    const film = await saved(page, () => page.getByRole("button", { name: "Save video" }).click());
    expect(film.name).toBe("Lined up photos.mp4");
    expect(film.bytes.subarray(4, 8).toString("latin1")).toBe("ftyp");
    const at = film.bytes.indexOf("mvhd", 0, "latin1");
    expect(at).toBeGreaterThan(0);
    expect(film.bytes.readUInt32BE(at + 20) / film.bytes.readUInt32BE(at + 16)).toBeCloseTo(2, 1);
    // And a browser can play it.
    const { size, duration } = await played(page, film);
    expect(size).toEqual([1080, 720]);
    expect(duration).toBeCloseTo(2, 1);
  });

  test("a video where the browser has no encoder to offer", async ({ page }) => {
    await page.evaluate(() => Reflect.deleteProperty(window, "VideoEncoder"));
    await value(page, "Duration").fill("1");
    await page.getByRole("combobox", { name: "Shorter side" }).selectOption("720");
    await expect(page.getByText("1,080 × 720 pixels, 1 second", { exact: true })).toBeVisible();
    const film = await saved(page, () => page.getByRole("button", { name: "Save video" }).click());
    expect(film.name).toMatch(/^Lined up photos\.(webm|mp4)$/);
    expect((await played(page, film)).size).toEqual([1080, 720]);
  });

  test("a comparison page, a picture, a contact sheet and all photos", async ({ page, context }) => {
    test.setTimeout(120_000);
    await choose(page, /^Comparison page/);
    await expect(page.getByRole("img", { name: "Preview of the comparison page" })).toBeVisible();
    await settle(page);
    await shoot(page, "ghostframe-output-page");
    const html = await saved(page, () => page.keyboard.press("ControlOrMeta+s"));
    expect(html.name).toBe("Lined up photos.html");
    const other = await context.newPage();
    await other.setContent(html.bytes.toString("utf8"));
    await other.getByRole("slider", { name: "Line between the photos" }).fill("20");
    expect(await other.evaluate(() => [...document.images].map((image) => [image.naturalWidth, image.naturalHeight]))).toEqual([[1620, 1080], [1620, 1080]]);
    expect(await other.locator("div").first().evaluate((element) => element.style.getPropertyValue("--at"))).toBe("20%");
    await shoot(other, "ghostframe-saved-page");
    await other.close();

    await choose(page, /^Picture/);
    await page.getByRole("checkbox", { name: "Dates" }).check();
    await settle(page);
    await shoot(page, "ghostframe-output-picture");
    const picture = await saved(page, () => page.getByRole("button", { name: "Save picture" }).click());
    // Twice 1620 pixels and the gap.
    expect(jpegSize(picture.bytes)).toEqual([3253, 1080]);

    await choose(page, /^Contact sheet/);
    await page.getByRole("textbox", { name: "Title" }).fill("Cabin");
    await settle(page);
    await shoot(page, "ghostframe-output-sheet");
    const sheet = await saved(page, () => page.getByRole("button", { name: "Save contact sheet" }).click());
    expect(sheet.name).toBe("Cabin.jpg");
    expect(jpegSize(sheet.bytes)[0]).toBe(2600);

    await choose(page, /^Aligned photos/);
    await settle(page);
    await shoot(page, "ghostframe-output-photos");
    const zip = await saved(page, () => page.getByRole("button", { name: "Save photos" }).click());
    expect(zip.name).toBe("Cabin.zip");
    expect(zipNames(zip.bytes)).toEqual(["1 2023-07-09.jpg", "2 2023-09-24.jpg", "3 2023-10-22.jpg", "4 2024-01-14.jpg", "5 2024-04-21.jpg", "6 2024-06-16.jpg"]);
  });
});

test.describe("on a later visit, without a connection", () => {
  test.use({ serviceWorkers: "allow" });
  test("lines up and saves as always", async ({ page, context }) => {
    await open(page);
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    await context.setOffline(true);
    await page.reload();
    await expect(frames(page)).toHaveCount(6);
    const problems = watch(page);
    await lineUp(page);
    const video = await saved(page, () => page.getByRole("button", { name: "Save video" }).click());
    expect((await played(page, video)).duration).toBeCloseTo(6, 1);
    // The first page has a worker of its own.
    await page.goto("/");
    await settle(page);
    await page.getByRole("button", { name: "Align these two" }).click();
    await expect(page.getByText(/^Found in /)).toBeVisible({ timeout: 45_000 });
    expect(problems).toEqual([]);
  });
});

test("the guide shows what a step to the side does", async ({ page }) => {
  await page.goto("/guide/");
  const where = page.getByRole("slider", { name: "Where you stand" });
  await expect(where).toHaveAttribute("aria-valuetext", "45 cm to the left");
  await where.focus();
  for (let step = 0; step < 9; step += 1) await page.keyboard.press("ArrowRight");
  await expect(where).toHaveAttribute("aria-valuetext", "The same spot");
  await expect(page.getByText("The post stands below the chimney again. Now everything in both photos fits.")).toBeVisible();
  await shoot(page, "ghostframe-guide-spot");
});

test.describe("on a phone", () => {
  test.use({ viewport: sizes.phone, hasTouch: true, isMobile: true });

  test("lines up, compares and saves", async ({ page }) => {
    const problems = watch(page);
    await open(page);
    await shoot(page, "ghostframe-phone-table");
    // Every tool has a place of its own, the last ones after a swipe.
    const places = await page.locator(".tools :is(.tool, .icon-button)").evaluateAll((tools) => tools.map((tool) => tool.getBoundingClientRect()).map(({ left, right }) => [left, right]));
    expect(places.length).toBeGreaterThan(8);
    for (let index = 1; index < places.length; index += 1) expect(places[index][0]).toBeGreaterThanOrEqual(places[index - 1][1] - 0.5);
    await lineUp(page);
    await settle(page, 300);
    await shoot(page, "ghostframe-phone-aligned");
    // The picture stays while the settings below it are scrolled.
    await page.getByRole("heading", { name: "Light" }).scrollIntoViewIfNeeded();
    await settle(page, 200);
    await expect(page.locator(".stage")).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByRole("button", { name: "Save video" })).toBeInViewport({ ratio: 0.99 });
    await shoot(page, "ghostframe-phone-settings");
    await page.getByRole("tab", { name: "Output" }).tap();
    await page.getByRole("radio", { name: /^Picture/ }).check({ force: true });
    await settle(page, 200);
    await shoot(page, "ghostframe-phone-output");
    const picture = await saved(page, () => page.getByRole("button", { name: "Save picture" }).tap());
    expect(jpegSize(picture.bytes)).toEqual([3253, 1080]);
    expect(await overflow(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("a finger pulls the photo on the first page into place, and the headline gets sharp", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    const hero = page.locator(".hero");
    await expect(hero).toHaveAttribute("data-state", "apart");
    await settle(page, 900);
    await expect(page.getByText("Drag the red ring onto the other one. Two fingers turn and resize the photo.")).toBeVisible();
    const numbers = () =>
      hero.evaluate((element) => {
        const { style } = element as HTMLElement;
        const at = (name: string) => Number.parseFloat(style.getPropertyValue(name));
        const { left, top } = (element.querySelector(".hero-stage") as HTMLElement).getBoundingClientRect();
        return { score: at("--score"), sharp: at("--sharp"), base: [left + at("--base-x"), top + at("--base-y")], pin: [left + at("--pin-x"), top + at("--pin-y")] };
      });
    const start = await numbers();
    expect(start.sharp).toBe(0);
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    // Not on the ring, but anywhere on the photo, sideways first: up and down the page scrolls.
    const [x, y] = [start.pin[0] - 90, start.pin[1] + 60];
    const [across, down] = [start.base[0] - start.pin[0], start.base[1] - start.pin[1]];
    await send("touchStart", [[x, y]]);
    const seen: number[] = [start.score];
    for (let step = 1; step <= 10; step += 1) {
      await send("touchMove", [[x + (across * step) / 10, y + (down * step) / 10]]);
      await page.waitForTimeout(40);
      seen.push((await numbers()).score);
    }
    await shoot(page, "ghostframe-phone-home-almost");
    const near = await numbers();
    // Every step nearer has raised the number, and the headline with it.
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(near.sharp).toBeGreaterThan(10);
    await send("touchEnd", []);
    // One ring lies on the other. What is left of the turn and the size happens by itself.
    await expect(hero).toHaveAttribute("data-state", "matched");
    await expect(page.locator(".console-score strong")).toHaveText("100");
    expect((await numbers()).sharp).toBe(100);
    await settle(page, 700);
    await shoot(page, "ghostframe-phone-home-matched");
    expect(problems).toEqual([]);
  });

  test("the first page still scrolls under a finger, and two fingers turn the photo", async ({ page }) => {
    await page.goto("/");
    const hero = page.locator(".hero");
    await expect(hero).toHaveAttribute("data-state", "apart");
    await settle(page, 900);
    const box = await page.locator(".hero-stage").boundingBox();
    if (!box) throw new Error("There is no stage");
    const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.6];
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })) });
    const turned = () => hero.evaluate((element) => Number.parseFloat((element as HTMLElement).style.getPropertyValue("--pin").replace("rotate(", "")));
    const before = await turned();
    await send("touchStart", [[x - 70, y], [x + 70, y]]);
    // One finger goes up, the other one down: anticlockwise, by about 16 degrees.
    for (let step = 1; step <= 8; step += 1) await send("touchMove", [[x - 70, y + step * 2.5], [x + 70, y - step * 2.5]]);
    await send("touchEnd", []);
    expect((await turned()) - before).toBeLessThan(-10);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.reload();
    await expect(hero).toHaveAttribute("data-state", "apart");
    await settle(page, 900);
    await touch.send("Input.synthesizeScrollGesture", { x, y, yDistance: -300, speed: 900 });
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(150);
    await expect(hero).toHaveAttribute("data-state", "apart");
  });

  test("two fingers move, turn and resize the photo", async ({ page }) => {
    await open(page);
    const box = await page.locator(".stage").boundingBox();
    if (!box) throw new Error("There is no stage");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })) });
    await send("touchStart", [[x - 60, y], [x + 60, y]]);
    for (let step = 1; step <= 6; step += 1) await send("touchMove", [[x - 60 - step * 5, y], [x + 60 + step * 5, y]]);
    await shoot(page, "ghostframe-phone-two-fingers");
    await send("touchEnd", []);
    // From 120 to 180 pixels apart.
    expect(Number(await value(page, "Size").inputValue())).toBeCloseTo(150, 0);
    await page.getByRole("button", { name: "Undo" }).first().tap();
    await expect(value(page, "Size")).toHaveValue("100.0");
  });
});
