// Photos that are open in one design while somebody looks at the other. Runs with both behind the real web server.
import { expect, type Page, test } from "@playwright/test";
import { button, listen, open, press, shows, stored } from "./both/steps";
import { add, frames, leaveEarlierWork, match, photo, seeEarlierWork, value } from "./table";

const garden = [photo("roll-1", "IMG_20230709_101500.webp"), photo("roll-3", "IMG_20231022_091500.webp")];
/** The strip of the classic design. */
const strip = (page: Page) => page.locator(".cut-films button");
const shoot = (page: Page, name: string) => page.screenshot({ path: `../.shots/classic-${name}.jpg`, type: "jpeg", quality: 82 });

test("photos in the classic design stay open there while the new one opens beside it", async ({ page, context }) => {
  test.setTimeout(150_000);
  const faults = listen(page);
  await open(page, "/editor/", "classic");
  await expect(strip(page)).toHaveCount(3);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Import photos" }).click()]);
  await chooser.setFiles(garden);
  await expect(strip(page)).toHaveCount(2);
  const [zoom, turn] = ["Zoom", "Rotation"].map((name) => page.getByRole("slider", { name, exact: true }));
  await zoom.fill("112");
  await turn.fill("-6.5");
  await shoot(page, "1-by-hand");
  // The classic design keeps no photos, so there is nothing here that the new one could lose or mix up.
  expect(await stored(page)).toEqual({});

  const [beside] = await Promise.all([context.waitForEvent("page"), button(page, "classic").filter({ visible: true }).first().click()]);
  const problems = listen(beside);
  await shows(beside, "new");
  await expect(frames(beside)).toHaveCount(6);
  await add(beside, garden);
  await expect(beside.getByText("1 photo is in place.")).toBeVisible({ timeout: 45_000 });
  await shoot(beside, "2-by-itself");
  const place = await value(beside, "Turn").inputValue();
  await expect(strip(page)).toHaveCount(2);
  await expect(zoom).toHaveValue("112");
  await expect(turn).toHaveValue("-6.5");

  // What lies in the new design waits there while somebody looks at the classic one, whatever is done there.
  await beside.waitForTimeout(1200);
  await press(beside, "new");
  await expect(strip(beside)).toHaveCount(3);
  await beside.getByRole("button", { name: "Reset sample" }).click();
  await open(beside, "/editor/", "new");
  await expect(frames(beside)).toHaveCount(2);
  await expect(frames(beside).nth(1)).toHaveAccessibleName(/Oct 22, in place$/);
  await expect(value(beside, "Turn")).toHaveValue(place);
  await expect(match(beside)).toHaveText("100");
  expect(await stored(beside)).toEqual({});

  // Leaving the classic page is what loses photos. So its button must not take the same tab while some are open.
  await open(page, "/editor/", "classic");
  await expect(strip(page)).toHaveCount(3);
  expect([...faults, ...problems]).toEqual([]);
});

test("work from the first days of the new design is found again, although the classic design now comes first", async ({ page }) => {
  const faults = listen(page);
  await page.goto("/editor/");
  await shows(page, "classic");
  await leaveEarlierWork(page);
  await page.reload();
  await expect(strip(page)).toHaveCount(3);
  await page.goto("/privacy/");
  await shows(page, "classic");
  await page.goto("/editor/");
  await press(page, "classic");
  await seeEarlierWork(page);
  await shoot(page, "3-earlier");
  expect(faults).toEqual([]);
});
