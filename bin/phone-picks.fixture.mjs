import { after, afterEach, test as nodeTest } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { launchChrome } from "../plugins/tc/skills/uat/walk.mjs";
import { htmlFor, onPhone, PHONES, picksIn } from "./phone-picks.mjs";
import { ownTemp } from "../herdr-app/test/temp-folder.mjs";
import { PATIENCE } from "../herdr-app/test/patience.mjs";

const home = ownTemp("phone picks, test-");
// No Herdr settings, so the pages are in the repo's own font and colors whatever is picked on this computer.
process.env.HERDR_APP_HOME = home;
// A frozen Chrome answers nothing, and three such waits once held a run for five minutes each.
const test = (says, run) => nodeTest(says, { timeout: 2 * PATIENCE }, run);
let chrome;
const tabs = [];
const browser = {
  async newPage() {
    chrome ??= await launchChrome(PHONES[0]);
    const tab = await chrome.newPage();
    tabs.push(tab);
    return tab;
  },
};
afterEach(async () => {
  // Disconnecting the debugger leaves the page and all its timers running.
  for (const { id, cdp } of tabs.splice(0)) {
    cdp.close();
    await chrome.closePage(id);
  }
});
after(async () => {
  await chrome?.close();
});

const SQUARE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="teal"/></svg>';
const shot = (src, alt) => ({
  src: `data:image/svg+xml;base64,${Buffer.from(src.includes("broken") ? "<svg" : SQUARE).toString("base64")}`,
  alt,
});
const read = (text) => picksIn(`# Picks for the trip\n\n${text}`, shot);
const TRIP = `## 12. Which train?

The early one is quieter.

- **a. The 8:10am.** Recommended: it leaves an hour spare.
- **b. The 9:40am.**

## 13. Which map?

![Two maps](maps.svg)

- **a. The big one.** Recommended: it's readable.
- **b. The folding one.**

## 14. Drop the second hotel?

**Takes away:** the pool.

- **a. Cancel it.** Recommended: nobody swims.
- **b. Keep both.**

## Settled

- **10a:** Thursday.
`;
let made = 0;
let trip;
async function open(text, { round = "this round", phone = PHONES[0], ...options } = {}) {
  // Reuse only the static file. Each device still gets a fresh tab and session storage.
  const usual = text === TRIP && round === "this round";
  let file = usual && trip;
  if (!file) {
    file = path.join(home, `page ${++made}.html`);
    fs.writeFileSync(file, htmlFor({ ...read(text), round }));
    if (usual) trip = file;
  }
  const page = await onPhone(browser, file, phone, options);
  const type = (words) =>
    page.js(
      `(() => { const n = document.getElementById("note"); n.value = ${JSON.stringify(words)}; n.dispatchEvent(new Event("input", { bubbles: true })); })()`,
    );
  const says = (what) => page.js(`document.querySelector(${JSON.stringify(what)})?.textContent ?? null`);
  const pick = (letter) => page.press(`[data-l=${letter}] .head`),
    next = () => page.press("#next");
  const copy = async () => {
    await page.press("#copy");
    await page.until(
      'document.getElementById("copy").textContent.startsWith("Copied") || document.getElementById("said").textContent !== ""',
    );
    return page.js("window.copied ?? null");
  };
  const kept = (words) => page.until(`(sessionStorage.getItem("picks/now") ?? "").includes(${JSON.stringify(words)})`);
  const saved = () => page.until('document.getElementById("next").textContent.startsWith("Saved")'),
    record = () => page.js('JSON.parse(sessionStorage.getItem("picks/now"))');
  return { ...page, type, says, pick, next, copy, kept, saved, record };
}

// A record whose answer comes when the test says: `arrive` with more to add to that answer, and `elsewhere` for what another device saves,
// each of its answers changed right then unless it says when.
const LATE = (old) =>
  `window.kept = null; window.claude = { use: async (name) => name === "db" ? { doc: () => ({ onSnapshot: (next, fail) => { window.arrive = (more) => next({ exists: true, data: () => (${JSON.stringify(old)}), metadata: { fromCache: false }, ...more }); window.elsewhere = (data) => { const at = [Date.now() + 1, "other"], e = data.e ?? Object.fromEntries([...["p", "w"].flatMap((f) => Object.keys(data[f] ?? {}).map((key) => [f + key, at])), ...(data.done ? [["done", at]] : [])]); next({ exists: true, data: () => ({ ...data, e }), metadata: { fromCache: false } }); }; window.unread = () => fail({ code: "unavailable" }); }, get: async () => { if (window.unreadable) throw new Error("no"); const now = window.kept; if (window.holding) await new Promise((done) => { window.letRead = done; }); return { exists: now !== null, data: () => now, metadata: { fromCache: false } }; }, set: async (v) => { (window.tried ??= []).push(v); if (window.failing) throw new Error("no"); if (window.hanging) await new Promise((done, fail) => { window.landSave = done; window.refuseSave = () => fail(new Error("no")); }); window.kept = v; window.landsAfter?.(); } }) } : null }`;

// The page's own limit on waiting for a save, cut short, so a test needn't sit it out.
const SOON =
  "const wait = setTimeout; window.setTimeout = (run, ms, ...more) => wait(run, ms === 10000 ? 60 : ms, ...more)";

export { browser, home, LATE, open, read, SOON, test, TRIP };
