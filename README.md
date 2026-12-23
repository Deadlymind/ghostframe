![Two photos of the same cabin, in July and in October, laid over each other in white and red ink and lined up](.github/screenshot.jpg)

# GhostFrame

Lines up before and after photos, or a whole series taken over months, so that every photo shows exactly the same view. Then it makes a comparison page, a time-lapse, a picture or a contact sheet of them. It runs in the browser, and no photo leaves the device.

[Open GhostFrame](https://ghostframe.deadlymind.com)

## What it can do

- **Line up photos by itself.** Shift, turn and size are found from the outlines in the photos, so another season or another camera does not matter. A photo with too little in common with the first one is lined up by way of its neighbours. When no position is clearly the best, as on a wall of equal tiles, the app says so and leaves the photo alone. Its best guess is one click away.
- **Line up by hand.** Drag the photo, turn it by the knob of its register mark, use two fingers, the arrow keys or exact numbers. A number from 0 to 100 shows how close it is to its place. Five ways to look at both photos: two inks, outlines, fade, difference and blink, with a grid and a magnifier.
- **Take the next photo from the same spot.** The camera view shows an earlier photo over the live picture and says which way to point, turn or step.
- **Cut, level and match.** The frame is cut to the area that all photos share, or keeps everything with black or white edges. A line drawn along the horizon levels all photos at once. One slider gives them the light of the first photo.
- **Save** a comparison page (one HTML file with a line to pull), a video from 1 to 60 seconds (time-lapse, wipe or fade), a picture with both photos, a contact sheet on strips of film, or all photos cut alike in a ZIP file. Labels, dates and the number of days can be written into the pictures.
- **Keep the work.** Undo and redo for everything, a draft with all photos on the device, and a project file to move or archive.

Up to 36 photos of 35 MB each, as PNG, JPEG, WebP, AVIF, GIF, and HEIC where the browser can read it. 20 languages, light and dark, installable, works offline.

## Privacy

There is no server that could receive a photo, no account and no tracking. The current project stays in this browser's storage until it is cleared on the privacy page. Files that are saved are drawn anew and hold none of the data a camera writes into its photos. Only a project file contains the original photos.

## How it is built

Next.js as a static export, React, TypeScript, and no libraries for the picture work:

- `src/engine/align.ts` finds how two photos fit. Both are reduced to their outlines, each with its direction, and compared in the frequency domain (`fft.ts`): 23 turns times 21 sizes, each with every possible shift at once. The best candidates then climb to the nearest summit on larger and larger copies, in steps down to a twentieth of a pixel. Where a photo looks like itself one window or one tile further, those placements are climbed too, and all of them are compared on coarse and fine outlines alike. The answer is sure when the best one is clearly ahead of the next, and when pushing the photo away from there in any direction costs agreement. Along tree trunks or a railing it does not. All of it runs in a worker (`align.worker.ts`).
- `src/engine/geometry.ts` measures every photo from its own middle, in parts of its own diagonal. So a match holds when the frame changes shape, and portrait and landscape can be mixed.
- `src/engine/draw.ts` and `src/output/make.ts` draw the preview and the files with the same functions.
- `src/engine/video.ts` encodes frame by frame with WebCodecs and writes the MP4 file itself (`mp4.ts`), faster than real time where the computer can. `zip.ts`, `exif.ts` and `page.ts` do the same for the other files.
- `scripts/samples` draws the cabin, the apple tree and the seasons with nothing but arithmetic. The tests use the same scene, because there the true position of every photo is known. `places.ts` adds walls, bricks and railings that look the same everywhere.

`src/editor` is the workspace, `src/home` the first page, `src/kit` the parts that all [Loadout](https://deadlymind.com/en/loadout) apps share.

## Development

Node.js 26 and npm 12.

```
npm ci
npm run dev        # http://localhost:3000
npm run check      # lint, types, unit tests and the static build in out/
npm run e2e        # the built site in Chrome, with pictures in e2e/.shots
```

A push to `main` publishes the site. Every other branch is checked in the same way without publishing.
