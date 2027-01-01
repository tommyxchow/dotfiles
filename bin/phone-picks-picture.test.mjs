import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { onPhone, phonePicks, PHONES, report, tryPage } from "./phone-picks.mjs";
import { browser, home, test } from "./phone-picks.fixture.mjs";

// A real picture file with too much in it to be light.
async function photo(file, wide, high) {
  const { cdp } = await browser.newPage();
  const data = await cdp.evaluate(
    `(() => { const c = document.createElement("canvas"); c.width = ${wide}; c.height = ${high}; const d = c.getContext("2d"), all = d.createImageData(${wide}, ${high}); for (let i = 0, n = 7; i < all.data.length; i++) { n = (n * 48271) % 2147483647; all.data[i] = i % 4 === 3 ? 255 : 90 + (n & 15); } d.putImageData(all, 0, 0); return c.toDataURL("image/png"); })()`,
  );
  cdp.close();
  fs.writeFileSync(file, Buffer.from(data.split(",")[1], "base64"));
}

test("a picture opens as its whole file, zooms under two fingers, and says so when only the small copy is there", async () => {
  const docs = path.join(home, "big"),
    doc = path.join(docs, "Picks.md");
  fs.mkdirSync(docs, { recursive: true });
  await photo(path.join(docs, "wide.png"), 2400, 1500);
  fs.writeFileSync(doc, "# Picks\n\n## 3. Which?\n\n![Both](wide.png)\n\n- **a. One.**\n- **b. Two.**");
  const made = await phonePicks(doc, { docs, folder: docs }),
    whole = fs.readFileSync(path.join(docs, "wide.png"));
  assert.deepEqual([made.wrong, made.warnings, made.files.length], [[], [], 1]);
  assert.ok(whole.equals(fs.readFileSync(made.files[0].file)), "the file itself, not a copy made worse");
  assert.match(report(made, "none"), new RegExp(`^attach: .+ as ${made.files[0].as}$`, "m"));

  const page = await onPhone(browser, made.to, PHONES[0], { still: true }),
    { js, press, until, cdp } = page,
    state = 'document.getElementById("pan").dataset.sharp',
    wide = () => js('document.querySelector("#pan img").getBoundingClientRect().width');
  assert.equal(await js('document.querySelector(".pic img").naturalWidth'), 1320);
  await press(".pic");
  await until(`${state} === "yes"`);
  assert.equal(await js('document.querySelector("#pan img").naturalWidth'), 2400);
  assert.equal(await js('document.querySelector("#pan img").getBoundingClientRect().top'), 60, "it opens at its top");

  const touch = (type, ...at) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  // What's under the middle of the fingers, as a part of the picture.
  const under = (x, y) =>
    js(
      `(() => { const b = document.querySelector("#pan img").getBoundingClientRect(); return [(${x} - b.left) / b.width, (${y} - b.top) / b.height]; })()`,
    );
  // A wide picture opens at twice the screen or more, so there is less room to grow than to shrink.
  const before = await wide(),
    spot = await under(220, 400);
  await touch("touchStart", [190, 400], [250, 400]);
  await touch("touchMove", [187, 400], [253, 400]);
  await touch("touchMove", [182.5, 400], [257.5, 400]);
  assert.ok(Math.abs((await wide()) - before * 1.25) < 2, `${await wide()} from ${before}`);
  (await under(220, 400)).forEach((part, i) => assert.ok(Math.abs(part - spot[i]) < 0.01, `${part} from ${spot[i]}`));
  await touch("touchMove", [218, 400], [222, 400]);
  assert.equal(await wide(), 440, "back to the width of the screen");
  await touch("touchMove", [120, 400], [320, 400]);
  // The finger that stays down after a pinch carries on moving the picture.
  const scrolled = () => js('document.getElementById("pan").scrollLeft'),
    from = await scrolled();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [{ x: 320, y: 400, id: 1 }] });
  await touch("touchMove", [100, 400]);
  await touch("touchMove", [70, 400]);
  assert.ok(Math.abs((await scrolled()) - from - 50) < 2, `${await scrolled()} from ${from}`);
  await touch("touchEnd");
  await press("#shut");

  fs.rmSync(made.files[0].file);
  await page.load();
  await press(".pic");
  await until(`${state} === "no"`);
  assert.match(await js('document.getElementById("sharp").textContent'), /didn't load/);
  assert.ok((await tryPage(browser, made.to, made, [PHONES[0]])).some((what) => /whole file doesn't open/.test(what)));
});
