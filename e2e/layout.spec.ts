// The layout at sizes between the usual ones, and with longer words in both
// reading directions, long before all translations exist.
import { readdirSync, readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { nameOf, overflow, settle, shoot, sizes } from "./site";

const pages = ["/", "/editor/", "/guide/"];

/** Every text in the source, with each longer word made 40 percent longer. */
function stretched(): Record<string, string> {
  const words: Record<string, string> = {};
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name) && !/^kit|\.test\./.test(name));
  for (const name of files) {
    for (const [, quoted, between] of readFileSync(`src/${name}`, "utf8").matchAll(/"([^"\n]*[a-z][^"\n]*)"|>\s*([^<>{}]*[a-z][^<>{}]*?)\s*</g)) {
      const text = quoted ?? between;
      words[text] = text.replace(/(?<![{\w])[A-Za-z]{4,}(?![}\w])/g, (word) => word + word.slice(-Math.ceil(word.length * 0.4)));
    }
  }
  return words;
}
/** Buttons and tabs whose words stick out. */
const cramped = (page: Page): Promise<string[]> =>
  page.locator(".btn, .tool, .strip-button, [role=tab]").evaluateAll((all) => all.filter((one) => one.clientWidth > 0 && one.scrollWidth > one.clientWidth + 2).map((one) => `${one.className}: ${one.textContent}`));

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

const copies = ".hero-copy, .hero h1, .title span, .title h1";

test("sets both copies of a headline alike in every script", async ({ page }) => {
  for (const lang of ["ar", "hi", "ja", "vi"]) {
    for (const path of ["/", "/guide/"]) {
      await page.goto(`${path}?lang=${lang}`);
      await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
      const [one, two, ...others] = await page.locator(copies).evaluateAll((all) =>
        all.map((element) => {
          const { fontFamily, fontSize, lineHeight, letterSpacing } = getComputedStyle(element);
          return [fontFamily, fontSize, lineHeight, letterSpacing, (element as HTMLElement).offsetWidth];
        }),
      );
      expect(two, `${path} in ${lang}`).toEqual(one);
      expect(others).toEqual([]);
    }
  }
});

test("keeps the longest word of a headline in one piece on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const [lang, path] of [
    ["ru", "/privacy/"],
    ["uk", "/privacy/"],
    ["fr", "/guide/"],
  ]) {
    await page.goto(`${path}?lang=${lang}`);
    await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
    await settle(page);
    // One word, so one line, in both copies.
    const lines = await page.locator(copies).evaluateAll((all) => all.map((element) => Math.round((element as HTMLElement).offsetHeight / Number.parseFloat(getComputedStyle(element).lineHeight))));
    expect(lines, `${path} in ${lang}`).toEqual([1, 1]);
    expect(await overflow(page), `${path} in ${lang}`).toEqual([]);
  }
});

test("shows what to press first, without scrolling", async ({ page }) => {
  for (const size of [sizes.phone, { width: 360, height: 740 }, sizes.tablet, { width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(size);
    await page.goto("/editor/");
    await settle(page);
    const [button, foot] = await Promise.all([page.getByRole("button", { name: "Line up all photos" }).boundingBox(), page.locator(".foot").boundingBox()]);
    if (!button || !foot) throw new Error("Something is missing");
    expect(button.y + button.height, JSON.stringify(size)).toBeLessThanOrEqual(foot.y);
  }
});

for (const [width, height] of [
  [1024, 768],
  [768, 1024],
  [360, 740],
] as const) {
  test(`fits ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const path of pages) {
      await page.goto(path);
      await settle(page, 700);
      expect(await overflow(page), path).toEqual([]);
      expect(await cramped(page), path).toEqual([]);
      await shoot(page, `ghostframe-${width}-${nameOf(path)}`);
    }
  });
}

for (const lang of ["de", "ar"] as const) {
  for (const size of ["desktop", "phone"] as const) {
    test(`holds longer words ${lang === "ar" ? "from right to left " : ""}on a ${size}`, async ({ page }) => {
      const words = stretched();
      await page.route(`**/locales/${lang}.json*`, (route) => route.fulfill({ json: words }));
      await page.setViewportSize(sizes[size]);
      for (const path of pages) {
        await page.goto(`${path}?lang=${lang}`);
        await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
        await settle(page, 900);
        expect(await overflow(page), path).toEqual([]);
        await shoot(page, `ghostframe-long-${lang}-${size}-${nameOf(path)}`);
        expect(await cramped(page), path).toEqual([]);
        if (path !== "/editor/") continue;
        await page.getByRole("tab").nth(1).click();
        await settle(page, 400);
        expect(await overflow(page), "the output").toEqual([]);
        await shoot(page, `ghostframe-long-${lang}-${size}-output`);
        expect(await cramped(page), "the output").toEqual([]);
      }
    });
  }
}
