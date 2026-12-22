// The camera, with a made-up one: it shows the cabin, but points a little too far to the left.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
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
