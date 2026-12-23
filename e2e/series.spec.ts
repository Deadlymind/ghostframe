// A series that is lined up while other things happen: photos come and go, somebody
// goes back a step, closes the page, or wants to know what is not in place yet.
// None of that may lose a photo or a place that was found.
import { expect, type Page, test } from "@playwright/test";
import { png } from "./samples";
import { report, settle, shoot, sizes, watch } from "./site";
import { add, frames, leaveEarlierWork, match, open, photo, saved, seeEarlierWork, value } from "./table";

const garden = [photo("roll-1", "IMG_20230709_101500.webp"), photo("roll-3", "IMG_20231022_091500.webp"), photo("roll-4", "IMG_20240114_120000.webp"), photo("roll-5", "IMG_20240421_120000.webp")];
const june = photo("roll-6", "IMG_20240616_120000.webp");
const lake = photo("elsewhere", "2024-05-05 lake.webp");
/** Gives every comparison so much more time that there is a middle to do something in. */
const slowly = (page: Page, time = 900): Promise<unknown> =>
  page.addInitScript((wait) => {
    const post = Worker.prototype.postMessage;
    Reflect.set(Worker.prototype, "postMessage", function (this: Worker, ...order: unknown[]) {
      const { what } = order[0] as { what?: string };
      if (what === "align") setTimeout(() => Reflect.apply(post, this, order), wait);
      else Reflect.apply(post, this, order);
    });
  }, time);
const add4 = async (page: Page) => {
  await add(page, garden);
  await expect(frames(page)).toHaveCount(4);
  // One of them has found its place, the others have not.
  await expect(frames(page).nth(1)).toHaveAccessibleName(/in place$/, { timeout: 30_000 });
  await expect(frames(page).nth(3)).toHaveAccessibleName(/not lined up yet$/);
};
const calm = async (page: Page) => {
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0);
  // Nothing comes afterwards either.
  await page.waitForTimeout(2500);
};

test.describe("in the middle of lining up", () => {
  test.beforeEach(({ page }) => slowly(page));

  test("another photo comes in, and all of them find their place", async ({ page }) => {
    const problems = watch(page);
    await open(page);
    await add4(page);
    await add(page, [june]);
    await expect(frames(page)).toHaveCount(5);
    await expect(page.getByText("4 photos are in place.")).toBeVisible({ timeout: 45_000 });
    for (const index of [1, 2, 3, 4]) await expect(frames(page).nth(index)).toHaveAccessibleName(/in place$/);
    expect(problems).toEqual([]);
  });

  test("whoever stops keeps what was found, and goes on from there", async ({ page }) => {
    await open(page);
    await add4(page);
    await page.getByRole("button", { name: "Stop" }).click();
    await calm(page);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/in place$/);
    await expect(frames(page).nth(3)).toHaveAccessibleName(/not lined up yet$/);
    await page.getByRole("button", { name: "Line up all photos" }).click();
    await expect(page.getByText(/^[12] photos? (is|are) in place\.$/)).toBeVisible({ timeout: 45_000 });
    for (const index of [1, 2, 3]) await expect(frames(page).nth(index)).toHaveAccessibleName(/in place$/);
  });

  test("a photo is removed, and the others go on", async ({ page }) => {
    await open(page);
    await add4(page);
    await frames(page).nth(2).focus();
    await page.keyboard.press("Delete");
    await expect(frames(page)).toHaveCount(3);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/Oct 22, in place$/);
    await expect(frames(page).nth(2)).toHaveAccessibleName(/Apr 21.*, in place$/, { timeout: 30_000 });
  });

  test("a step back stops it, and nothing is said about photos that are not there", async ({ page }) => {
    const problems = watch(page);
    await open(page);
    await page.getByRole("button", { name: "Line up all photos" }).click();
    await expect(frames(page).nth(1)).toHaveAccessibleName(/in place$/, { timeout: 30_000 });
    await page.keyboard.press("ControlOrMeta+z");
    await calm(page);
    for (const index of [1, 2, 3, 4, 5]) await expect(frames(page).nth(index)).toHaveAccessibleName(/not lined up yet$/);
    await expect(page.locator(".k-toasts").getByText("in place")).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("the page is closed, and the next visit goes on where it stopped", async ({ page }) => {
    const problems = watch(page);
    await open(page);
    await add4(page);
    // Long enough for the browser to write down the first result, and too short for the last one.
    await page.waitForTimeout(800);
    await page.reload();
    await expect(frames(page)).toHaveCount(4);
    await expect(frames(page).nth(1)).toHaveAccessibleName(/in place$/);
    for (const index of [2, 3]) await expect(frames(page).nth(index)).toHaveAccessibleName(/in place$/, { timeout: 45_000 });
    expect(problems).toEqual([]);
  });
});

test("doubt is remembered, stands beside the button that saves, and can be looked at", async ({ page }) => {
  const problems = watch(page);
  await open(page);
  await add(page, [garden[0], garden[1], lake]);
  await expect(page.getByText("1 photo did not find its place.")).toBeVisible({ timeout: 45_000 });
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(frames(page).nth(2)).toHaveAccessibleName(/not sure$/);
  await page.getByRole("tab", { name: "Output" }).click();
  const note = page.getByRole("button", { name: "1 photo is not in place yet." });
  await expect(note).toBeVisible();
  await settle(page);
  await shoot(page, "ghostframe-open-photo");
  // It leads to the photo.
  await note.click();
  await expect(frames(page).nth(2)).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Show the best guess" }).click();
  await expect(page.locator(".match-words")).toHaveText("This is only the best guess. If it does not fit, move the photo by hand.");
  await expect(note).toHaveCount(0);
  await settle(page);
  await shoot(page, "ghostframe-best-guess");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(frames(page).nth(2)).toHaveAccessibleName(/not sure$/);
  expect(problems).toEqual([]);
});

test("a photo moved by hand snaps to the closest match, and a mere touch is no step", async ({ page }) => {
  await slowly(page, 5000);
  await open(page);
  await add(page, garden.slice(0, 2));
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(frames(page).nth(1)).toHaveAccessibleName(/not lined up yet$/);
  await page.getByRole("application", { name: /^Move / }).click();
  await expect(frames(page).nth(1)).toHaveAccessibleName(/not lined up yet$/);
  // One step back is the moment before the photos came.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(frames(page)).toHaveCount(6);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(frames(page)).toHaveCount(2);
  await calm(page);
  // The second photo was held crooked, by 6.5 degrees. Somebody has turned it, and it is a little beside its place.
  for (const [name, number] of [["Turn", "5.5"], ["Size", "85"], ["Left or right", "-3.5"]]) {
    await value(page, name).fill(number);
    await value(page, name).press("Enter");
  }
  await expect(frames(page).nth(1)).toHaveAccessibleName(/moved by hand$/);
  await page.getByRole("button", { name: "Snap to the closest match" }).click();
  await expect(frames(page).nth(1)).toHaveAccessibleName(/in place$/, { timeout: 30_000 });
  await expect(match(page)).toHaveText("100");
  expect(Number(await value(page, "Turn").inputValue())).toBeCloseTo(6.5, 0);
  // Far away from every place nothing happens.
  await value(page, "Left or right").fill("60");
  await value(page, "Left or right").press("Enter");
  await expect(page.getByRole("button", { name: "Snap to the best match" })).toBeVisible();
});

test("a project file replaces the open work, and one click brings that back", async ({ page }) => {
  await open(page);
  await add(page, garden.slice(0, 2));
  await expect(page.getByText("1 photo is in place.")).toBeVisible({ timeout: 45_000 });
  const file = await saved(page, () => page.keyboard.press("ControlOrMeta+Shift+s"));
  await add(page, [garden[2]]);
  await expect(frames(page)).toHaveCount(3);
  await expect(frames(page).nth(2)).toHaveAccessibleName(/in place$/, { timeout: 30_000 });
  await page.getByRole("textbox", { name: "Label" }).fill("Winter");
  await page.locator('input[type="file"][multiple]').setInputFiles({ name: "garden.ghostframe", mimeType: "application/octet-stream", buffer: file.bytes });
  await expect(frames(page)).toHaveCount(2);
  const message = page.locator(".k-toasts");
  await expect(message.getByText("Your earlier project made room.")).toBeVisible();
  await message.getByRole("button", { name: "Undo" }).click();
  await expect(frames(page)).toHaveCount(3);
  await expect(frames(page).nth(2)).toHaveAccessibleName(/Winter, in place$/);
  // With its photos, also tomorrow.
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(frames(page)).toHaveCount(3);
  await expect(frames(page).nth(2)).toHaveAccessibleName(/Winter, in place$/);
});

test("work that the first version of this design has saved opens as it was", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/guide/");
  await leaveEarlierWork(page);
  await page.goto("/editor/");
  await seeEarlierWork(page);
  // It goes on from here, and stays saved.
  await page.getByRole("tab", { name: "Line up" }).click();
  await page.getByRole("button", { name: "Line up all photos" }).click();
  await expect(page.getByText("1 photo did not find its place.")).toBeVisible({ timeout: 45_000 });
  await expect(frames(page).nth(1)).toHaveAccessibleName(/Autumn, in place$/);
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(frames(page).nth(1)).toHaveAccessibleName(/Autumn, in place$/);
  await expect(frames(page).nth(2)).toHaveAccessibleName(/not sure$/);
  expect(problems).toEqual([]);
});

test("a photo and its entry in the list are written in one step", async ({ page }) => {
  await page.addInitScript(() => {
    const steps: IDBTransaction[] = [];
    const written: [string, number][] = [];
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (entry, key) {
      if (!steps.includes(this.transaction)) steps.push(this.transaction);
      written.push([String(key), steps.indexOf(this.transaction)]);
      return put.call(this, entry, key);
    };
    Object.assign(window, { written });
  });
  await open(page);
  await add(page, garden.slice(0, 3));
  await expect(page.getByText("2 photos are in place.")).toBeVisible({ timeout: 45_000 });
  const written = await page.evaluate(() => (window as unknown as { written: [string, number][] }).written);
  const photos = written.filter(([key]) => key.startsWith("ghostframe.photo."));
  expect(photos).toHaveLength(3);
  for (const [, step] of photos) expect(written.some(([key, other]) => key === "ghostframe.photos" && other === step)).toBe(true);
});

test("see-through pictures lie on white paper", async ({ page }) => {
  await open(page);
  // A drawing on nothing, once small and once so large that the app keeps a smaller copy.
  const drawing = (width: number, height: number, name: string) => png(width, height, (x, y) => (Math.hypot(x / width - 0.5, y / height - 0.5) < 0.3 ? [20, 60, 160, 255] : [0, 0, 0, 0]), name);
  await add(page, [drawing(600, 400, "2024-01-01 small.png"), drawing(4200, 2800, "2024-02-01 large.png")]);
  await expect(frames(page)).toHaveCount(2, { timeout: 45_000 });
  await settle(page, 600);
  const corners = await frames(page).evaluateAll((list) =>
    list.map((frame) => {
      const canvas = frame.querySelector("canvas") as HTMLCanvasElement;
      return [...(canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(canvas.width >> 1, 4, 1, 1).data];
    }),
  );
  expect(corners).toEqual([[255, 255, 255, 255], [255, 255, 255, 255]]);
});

test.describe("a whole roll of film on a phone", () => {
  test.use({ viewport: sizes.phone, hasTouch: true, isMobile: true });

  test("36 photos of 12 megapixels find their place, and the memory is enough", async ({ page }) => {
    test.setTimeout(400_000);
    const problems = watch(page);
    // Every canvas that the page still has, and how large it is.
    await page.addInitScript(() => {
      const all: WeakRef<HTMLCanvasElement>[] = [];
      const make = Document.prototype.createElement;
      Reflect.set(Document.prototype, "createElement", function (this: Document, ...order: unknown[]) {
        const made: unknown = Reflect.apply(make, this, order);
        if (made instanceof HTMLCanvasElement) all.push(new WeakRef(made));
        return made;
      });
      Object.assign(window, { megabytes: () => all.reduce((sum, ref) => sum + ((ref.deref()?.width ?? 0) * (ref.deref()?.height ?? 0) * 4) / 1e6, 0) });
    });
    await open(page);
    const began = Date.now();
    // Made in the page: the six samples as large as a phone takes them, each time held a little differently.
    await page.evaluate(async () => {
      const files = new DataTransfer();
      const samples = await Promise.all([1, 2, 3, 4, 5, 6].map(async (index) => createImageBitmap(await (await fetch(`/samples/roll-${index}.webp`)).blob())));
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [4000, 3000];
      const c = canvas.getContext("2d") as CanvasRenderingContext2D;
      for (let index = 0; index < 36; index += 1) {
        const image = samples[index % 6];
        const scale = Math.max(canvas.width / image.width, canvas.height / image.height) * (1.04 + (index % 5) * 0.012);
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.translate(canvas.width / 2 + ((index * 37) % 60) - 30, canvas.height / 2 + ((index * 53) % 40) - 20);
        c.rotate((((index * 7) % 9) - 4) * 0.004);
        c.scale(scale, scale);
        c.drawImage(image, -image.width / 2, -image.height / 2);
        const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made as Blob), "image/jpeg", 0.85));
        files.items.add(new File([blob], `IMG_2024${String(1 + Math.floor(index / 28)).padStart(2, "0")}${String(1 + (index % 28)).padStart(2, "0")}_120000.jpg`, { type: "image/jpeg" }));
      }
      canvas.width = 0;
      const field = document.querySelector<HTMLInputElement>('input[type="file"][multiple]') as HTMLInputElement;
      field.files = files.files;
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const made = Date.now();
    await expect(frames(page)).toHaveCount(36, { timeout: 120_000 });
    const read = Date.now();
    await expect(page.getByText("35 photos are in place.")).toBeVisible({ timeout: 240_000 });
    const found = Date.now();
    const tool = await page.context().newCDPSession(page);
    const memory = async () => {
      await tool.send("HeapProfiler.collectGarbage");
      return Math.round(await page.evaluate(() => (window as unknown as { megabytes: () => number }).megabytes()));
    };
    const table = await memory();
    await shoot(page, "ghostframe-phone-36");
    // Through all of them, in another light and in both inks.
    await page.getByRole("slider", { name: "Same light as the first photo" }).fill("100");
    for (const index of [4, 12, 20, 28, 35, 2, 9]) {
      await frames(page).nth(index).focus();
      await page.waitForTimeout(250);
    }
    await settle(page, 500);
    const seen = await memory();
    // How long one picture takes while a finger pulls the photo.
    const box = await page.locator(".stage").boundingBox();
    if (!box) throw new Error("There is no stage");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.evaluate(() => {
      const times: number[] = [];
      let last = performance.now();
      const step = (now: number) => {
        times.push(now - last);
        last = now;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      Object.assign(window, { times });
    });
    const send = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) => tool.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([px, py], id) => ({ x: px, y: py, id })) });
    await send("touchStart", [[x, y]]);
    for (let step = 1; step <= 40; step += 1) await send("touchMove", [[x + step, y + step / 2]]);
    await send("touchEnd", []);
    const times = await page.evaluate(() => (window as unknown as { times: number[] }).times.slice(1).sort((a, b) => a - b));
    const tell = (sheet?: number) =>
      report("roll-of-36", {
        makingThePhotos: `${((made - began) / 1000).toFixed(1)} s`,
        readingThem: `${((read - made) / 1000).toFixed(1)} s`,
        liningThemUp: `${((found - read) / 1000).toFixed(1)} s`,
        megabytesOfCanvas: { atTheTable: table, afterLookingThrough: seen, onTheContactSheet: sheet },
        millisecondsForOnePictureWhileDragging: { middle: times[times.length >> 1], slowest: times.at(-1) },
      });
    tell();
    await page.getByRole("tab", { name: "Output" }).tap();
    const choice = page.getByRole("radio", { name: /^Contact sheet/ });
    await page.locator("label").filter({ has: choice }).tap();
    await expect(choice).toBeChecked();
    await settle(page, 800);
    await shoot(page, "ghostframe-phone-36-sheet");
    const sheet = await memory();
    tell(sheet);
    // 36 views of 1,000 pixels take 108 of them. Phones give a page 256 to 384 megabytes.
    for (const size of [table, seen, sheet]) expect(size).toBeLessThan(200);
    expect(problems).toEqual([]);
  });
});
