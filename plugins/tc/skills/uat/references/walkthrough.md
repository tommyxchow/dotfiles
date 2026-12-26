# Walkthrough video

Record one when a tester or reviewer would follow a short video faster than a list of steps, like a flow across several screens or a fix whose proof is a sequence. `walk.mjs`, beside the skill, drives a headless Chrome of its own: a throwaway profile, its own debugging port, never a visible window or someone's signed-in browser. It needs Node 24 and Chrome (or Edge, or `CHROME_PATH`), and no package. ffmpeg is used only when it is on PATH.

## Write the walk

Put the script outside the repo, like the scratch folder, with each step captioned in the words a user would use:

```js
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// A plain C:/ path isn't an import specifier on Windows, so go through a file URL.
const walkModule = pathToFileURL(path.join(os.homedir(), '.claude/skills/uat/walk.mjs')).href;
const { recordWalk, formatSummary } = await import(walkModule);

const summary = await recordWalk({ out: '<scratch>/walk-signup' }, async (walk) => {
  await walk.step('Open the sign-up page', () => walk.goto('http://localhost:3001/signup'));
  await walk.step('Fill in an email', () => walk.type('#email', 'sam@example.com'));
  await walk.step('Create the account', async () => {
    await walk.click({ text: 'Create account' });
    await walk.waitFor({ text: 'Check your inbox' }, { timeout: 20000 });
  });
});
console.log(formatSummary(summary));
```

Targets are a CSS selector or `{ text }`, the visible label a user would look for. `walk.press('Enter')`, `walk.wait(ms)`, and `walk.evaluate(js)` cover the rest, and `walk.moveTo(target)` and `walk.highlight(target)` point at something without clicking it. A step that only points is never flagged for leaving the page unchanged.

Options, all optional: `width` and `height` (1280x720), `cut: false` for a real-time video when timing is the point (its freeze check is skipped, since a real-time wait always freezes), and `keepFrames: true` to keep the raw frames for debugging.

## Record a Playwright page

When the project already has Playwright, the walk can drive it instead, with its locators, its waits, and its actionability checks. Playwright stays the project's: `loadPlaywright()` loads it from the folder the walk runs in, or the one you pass, and says plainly when it isn't there. The recording, cut, logs, contact sheet, and checks are the same as above, since the frames come from the same screencast, through Playwright's CDP session. Chromium only, so launch Chrome.

```js
const { loadPlaywright, startRecording, clickOn, typeInto, formatSummary } = await import(walkModule);

const { chromium } = loadPlaywright();
const browser = await chromium.launch({ channel: 'chrome' }); // headless unless told otherwise
const rec = await startRecording(browser, { out: '<scratch>/walk-signup' });
const { page } = rec;
try {
  await rec.step('Open the sign-up page', () => page.goto('http://localhost:3001/signup'));
  await rec.step('Fill in an email', () => typeInto(page, page.getByLabel('Email'), 'sam@example.com'));
  await rec.step('Create the account', async () => {
    await clickOn(page, page.getByRole('button', { name: 'Create account' }));
    await page.getByText('Check your inbox').waitFor();
  });
} finally {
  console.log(formatSummary(await rec.finish()));
  await browser.close();
}
```

`clickOn`, `typeInto`, `moveTo`, and `highlight` take the page and a locator, glide the cursor (and box) onto the locator's bounding box, then do the real Playwright action; `typeInto` types real keys, one at a time up to 40 characters. `pressOn(page, 'Tab')` presses a key. Anything else on `page` works as usual and is recorded, with no cursor, but only these helpers count as input when a step is checked for changing the page: a step that only uses `page.keyboard` directly can be flagged, and one that highlights and then calls `page.fill` reads as only pointing and isn't checked. `startRecording` takes `size` (`{ width, height }`) and `contextOptions` for the new context it opens, like `storageState` for a signed-in user or a device from Playwright's `devices`, whose viewport and mobile settings are kept; `finish()` closes that context and leaves the browser to you.

`startPanes(browser, { out, panes: [contextOptions, contextOptions] })` records two or more pages side by side, each in its own context so each can be a different user, and returns `{ pages, step, finish }`. Every pane is the same size, 1280 divided by the pane count wide unless `size` says otherwise, whatever viewport the pane's own options give, the caption runs across the whole frame, and each pane draws its own cursor.

## What it writes

In the `out` folder:

- `walk.mp4` with ffmpeg, or `walk.webm` from Chrome's MediaRecorder without it. Captions, the cursor, a ring on each click, and a box around each click target are drawn into the page, so every player shows them.
- `contact-sheet.png`: the frames where the screen changed, each step's settled last frame, and the moment of each click or highlight with its box on the target, labeled with the step and its time in the video. Read it before sharing the video; it shows every step without watching.
- `steps.log` and `captions.srt`: each step's caption with its time in the video and its raw time.
- `errors.log`: console errors, uncaught exceptions, and failed or 4xx/5xx requests, each with its ISO time, its offset from the start, and the step it happened in. A new line here is a finding, as the skill's step 2 says.
- `walk.json`: all of the above plus raw and cut length and the check results.

## The cut

Stretches where the frame doesn't change are cut down to a short hold, and a spinner counts as unchanged: a frame is motion only when more than 1% of a small greyscale copy of it differs from the last motion frame, or when it falls within a moment of a click, keypress, step, or navigation. Each step's first frame holds long enough to read its caption, and each step's settled last frame always plays, so a small late result like a toast is in the video as it is on the contact sheet.

## The checks

`checks.problems` in the summary is empty when the video is safe to share. Fix the walk or the page and record again rather than sharing one with problems.

- **Blank:** half or more of the video is one flat color.
- **The page didn't change:** a step's markup, form values, URL, and scroll, and its focus in a step that pressed keys, were the same before and after, so the action did nothing.
- **The page changed but the recording didn't:** the capture stalled.
- **With ffmpeg:** `blackdetect` on the picture and on its negative (a blank page is usually white) for a stretch over a second that is nearly empty, and, on a cut video, `freezedetect` for a frozen stretch over five seconds, which the cut never leaves. `run-js walk.mjs check <video>` runs all three on any video and assumes it was cut, so a real-time one will show its waits as frozen.

The video and contact sheet are evidence for the report or the PR, so copy those two into the task's folder, as the skill says. The logs stay in the scratch folder, and all of it stays out of the repo.
