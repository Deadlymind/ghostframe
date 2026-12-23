// The camera, with a made-up one: it shows the cabin, but points a little too far to the left.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { roll } from "../scripts/samples/roll";
import { photograph } from "../scripts/samples/scene";
import { settle, shoot, sizes, watch } from "./site";

const [width, height] = [960, 640];
const film = path.join(tmpdir(), `ghostframe-camera-${width}.y4m`);
if (!existsSync(film)) {
  // Several workers may want it at the same time. None of them may see half a file.
  const draft = `${film}.${process.pid}`;
  writeFileSync(draft, picture());
  renameSync(draft, film);
}

/** One uncompressed frame of video, which the browser repeats for ever. */
function picture(): Buffer {
  const rgba = photograph({ ...roll[5].shot, hold: { x: 0.11 }, width, height });
  const light = Buffer.alloc(width * height);
  const [blue, red] = [Buffer.alloc(light.length / 4), Buffer.alloc(light.length / 4)];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const [r, g, b] = [rgba[at], rgba[at + 1], rgba[at + 2]];
      light[y * width + x] = 16 + 0.257 * r + 0.504 * g + 0.098 * b;
      if (y % 2 || x % 2) continue;
      const small = (y / 2) * (width / 2) + x / 2;
      blue[small] = 128 - 0.148 * r - 0.291 * g + 0.439 * b;
      red[small] = 128 + 0.439 * r - 0.368 * g - 0.071 * b;
    }
  }
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F30:1 Ip A1:1 C420mpeg2\nFRAME\n`), light, blue, red]);
}

test.use({
  permissions: ["camera"],
  launchOptions: { args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${film}`] },
});

for (const size of ["desktop", "phone"] as const) {
  test(`says where to point the camera, then takes the photo on a ${size}`, async ({ page }) => {
    const problems = watch(page);
    await page.setViewportSize(sizes[size]);
    await page.goto("/editor/");
    const frames = page.getByRole("listbox", { name: "Photos" }).getByRole("option");
    await expect(frames).toHaveCount(6);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add photos" }).first().click()]);
    await chooser.setFiles({ name: "2023-07-09 cabin.webp", mimeType: "image/webp", buffer: readFileSync("public/samples/roll-1.webp") });
    await expect(frames).toHaveCount(1);

    await page.getByRole("button", { name: "Camera" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Take it from the same spot" });
    await expect(dialog.getByText("Point the camera further to the right.")).toBeVisible({ timeout: 25_000 });
    await settle(page, 400);
    await shoot(page, `ghostframe-camera-${size}`);
    await dialog.getByRole("button", { name: "Capture" }).click();
    await expect(dialog).toBeHidden();
    await expect(frames).toHaveCount(2);
    await expect(page.getByText("1 photo is in place.")).toBeVisible({ timeout: 30_000 });
    await expect(frames.nth(1)).toHaveAccessibleName(/in place$/);
    expect(problems).toEqual([]);
  });
}

/** The camera behaves as a test needs it. Where it works, it is the made-up one from above. */
type Say = "refused" | "none" | "busy" | "works" | "front" | "second fails";
const pretend = (page: Page, say: Say): Promise<unknown> =>
  page.addInitScript((how) => {
    const { mediaDevices } = navigator;
    const ask = mediaDevices.getUserMedia.bind(mediaDevices);
    const failures: Record<string, string> = { refused: "NotAllowedError", none: "NotFoundError", busy: "NotReadableError" };
    const asked: string[] = [];
    Object.assign(window, { asked });
    mediaDevices.getUserMedia = async (wish) => {
      const { deviceId } = (wish?.video ?? {}) as { deviceId?: { exact: string } };
      asked.push(deviceId?.exact ?? "");
      if (failures[how]) throw new DOMException("", failures[how]);
      if (how === "second fails" && deviceId?.exact === "second") throw new DOMException("", "NotReadableError");
      const stream = await ask({ video: true });
      for (const track of stream.getVideoTracks()) {
        const settings = track.getSettings();
        track.getSettings = () => ({ ...settings, deviceId: "first", facingMode: how === "front" ? "user" : "environment" });
        Object.assign(window, { track });
      }
      return stream;
    };
    if (how !== "second fails") return;
    mediaDevices.enumerateDevices = async () => ["first", "second"].map((deviceId) => ({ deviceId, kind: "videoinput" as const, label: deviceId, groupId: "", toJSON: () => "" }));
  }, say);
const asked = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { asked: string[] }).asked);
async function openCamera(page: Page, say: Say) {
  await pretend(page, say);
  await page.goto("/editor/");
  const frames = page.getByRole("listbox", { name: "Photos" }).getByRole("option");
  await expect(frames).toHaveCount(6);
  await settle(page);
  if (say === "front") {
    await page.locator('input[type="file"][multiple]').setInputFiles({ name: "2023-07-09 cabin.webp", mimeType: "image/webp", buffer: readFileSync("public/samples/roll-1.webp") });
    await expect(frames).toHaveCount(1);
  }
  await page.getByRole("button", { name: "Camera" }).first().click();
  return page.getByRole("dialog");
}

for (const [say, words] of [
  ["refused", "Camera unavailable. Allow camera access in your browser or import photos instead."],
  ["none", "This device has no camera that the page can use. Add photos from your files instead."],
  ["busy", "The camera does not answer. Another app may be using it. Close that app and try again."],
] as const) {
  test(`says what helps when the camera is ${say}`, async ({ page }) => {
    const dialog = await openCamera(page, say);
    await expect(dialog.getByRole("alert")).toHaveText(words);
    if (say === "none") await shoot(page, "ghostframe-no-camera");
    // Another try asks again, and photos from files are always possible.
    await dialog.getByRole("button", { name: "Try again" }).click();
    await expect.poll(async () => (await asked(page)).length).toBe(2);
    await expect(dialog.getByRole("alert")).toHaveText(words);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), dialog.getByRole("button", { name: "Add photos" }).click()]);
    expect(chooser.isMultiple()).toBe(true);
    await expect(dialog).toHaveCount(0);
  });
}

test("starts again when another app takes the camera away, and lets go of it at the end", async ({ page }) => {
  const dialog = await openCamera(page, "works");
  const capture = dialog.getByRole("button", { name: "Capture" });
  await expect(capture).toBeEnabled();
  const state = () => page.evaluate(() => (window as unknown as { track: MediaStreamTrack }).track.readyState);
  expect(await state()).toBe("live");
  await page.evaluate(() => {
    const { track } = window as unknown as { track: MediaStreamTrack };
    track.stop();
    track.dispatchEvent(new Event("ended"));
  });
  await expect.poll(async () => (await asked(page)).length).toBe(2);
  await expect(capture).toBeEnabled();
  expect(await state()).toBe("live");
  await dialog.getByRole("button", { name: "Close camera" }).click();
  await expect(dialog).toHaveCount(0);
  // The light beside the camera goes out.
  expect(await state()).toBe("ended");
});

test("a camera that does not start is left out, and the one before comes back", async ({ page }) => {
  const dialog = await openCamera(page, "second fails");
  const capture = dialog.getByRole("button", { name: "Capture" });
  await expect(capture).toBeEnabled();
  await dialog.getByRole("button", { name: "Next camera" }).click();
  await expect(page.getByText("This camera did not start.")).toBeVisible();
  await expect(capture).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Next camera" })).toHaveCount(0);
  expect(await asked(page)).toEqual(["", "second", ""]);
});

test("the camera that looks at its owner works like a mirror", async ({ page }) => {
  const dialog = await openCamera(page, "front");
  // The same picture as above, but whoever stands in front of the camera has to go the other way.
  await expect(dialog.getByText("Point the camera further to the left.")).toBeVisible({ timeout: 25_000 });
  expect(await dialog.locator(".camera-picture").evaluate((element) => getComputedStyle(element).transform)).toBe("matrix(-1, 0, 0, 1, 0, 0)");
});
