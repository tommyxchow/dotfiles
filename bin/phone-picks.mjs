#!/usr/bin/env node
// phone-picks: the questions in a picks doc as one page to tap through on a phone.
//
//   phone-picks <doc.md> [<folder>]   writes picks.html there, tries it at phone size, and says how to put it up
//
// The folder is ~/docs/phone unless named. A session names its own scratchpad, since Claude Code attaches only files from
// folders it may read, and ~/docs isn't one.
//
// The doc is the only place the questions are written, so the page can't say something else than the PC does. A question
// is what Docs reads as one (herdr-app/shared/questions.js), and it needs a number. A paragraph that opens with
// "**Takes away:**" says what goes, in red. One that says it can't be undone needs an answer of its own, so the button
// that takes every recommended pick leaves it open. phone-picks.html is the page.
//
// The page holds a small copy of each picture, so it opens fast. The whole file goes in picks-pictures beside it, and
// loads when the picture is tapped. A picture above the options whose caption starts with an option's letter, like
// "a. Floating controls", goes under that option.
//
// The page is in the fonts and themes picked in Herdr. A phone has none of the fonts installed here, so the page carries
// them, cut to the letters it uses (phone-fonts.mjs).
//
// Done on the page keeps the picks in the page's own record, picks/now, under the round this prints, for a session to read
// once "done" is typed in the chat. .claude/references/next-block.md says how.
//
// One private page is used for every round, under one name, so a round never shows as a page of its own. Its address is
// the one line in ~/.local/state/hq/picks-page.
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { hash, pageOf, plain, wordCount } from "../herdr-app/shared/markdown.js";
import { missedSome, questionsIn } from "../herdr-app/shared/questions.js";
import { choiceLines, NOTE, OWN, RECOMMENDED } from "../herdr-app/shared/choice-row.js";
import { UI_FONT } from "../herdr-app/shared/look.js";
import { appHome, fromApp, pageCss, pageTheme, pickedThemes } from "../herdr-app/pick-theme.mjs";
import { isMain, launchChrome } from "../plugins/tc/skills/uat/walk.mjs";
import { facesCss } from "./phone-fonts.mjs";
import { inline, picture, prose, table } from "./phone-doc.mjs";

const TEMPLATE = new URL("./phone-picks.html", import.meta.url),
  TITLE = "Phone picks";
export const ADDRESS = path.join(os.homedir(), ".local", "state", "hq", "picks-page");
const SETTLED = /^(?:already )?settled$/i;
// `top` is what the Claude app's own bar takes, `cut` the camera's cutout as [x, y, width, height], `home` the home bar's room,
// `keys` about what the keyboard covers, and `text` the text size set on the phone. All but the first are the hard cases.
export const PHONES = [
  {
    name: "a large iPhone",
    width: 440,
    height: 956,
    top: 136,
    corner: 62,
    home: 34,
    cut: [157, 14, 126, 37],
    keys: 350,
  },
  { name: "a small iPhone", width: 375, height: 812, top: 106, corner: 44, home: 34, cut: [83, 0, 209, 30], keys: 340 },
  { name: "a short iPhone", width: 375, height: 667, top: 107, corner: 0, home: 0, keys: 260 },
  {
    name: "a large iPhone sideways",
    width: 956,
    height: 440,
    top: 56,
    corner: 62,
    home: 21,
    cut: [14, 157, 37, 126],
    keys: 215,
  },
  {
    name: "a small iPhone sideways",
    width: 812,
    height: 375,
    top: 56,
    corner: 44,
    home: 21,
    cut: [0, 83, 30, 209],
    keys: 215,
  },
  {
    name: "a small iPhone with larger text",
    width: 375,
    height: 812,
    top: 106,
    corner: 44,
    home: 34,
    cut: [83, 0, 209, 30],
    keys: 340,
    text: 28,
  },
  { name: "a desktop window", width: 1280, height: 800, desktop: true },
];

const unstopped = (text) => text.trim().replace(/(?<!\.)\.$/, "");
const isPicture = (block) => block?.kind === "image";
// Whether a picture's caption opens with this option's letter, as in "a. Floating controls", "3a. Floating controls" or only "a".
const isOf = (block, id, { letter }) => {
  const [, number, own] = /^\W*([A-Z]{0,2}\d+)?([a-z])(?:[.):](?:\s|$)|$)/i.exec(block.alt ?? "") ?? [];
  return isPicture(block) && own?.toLowerCase() === letter && (!number || number === id);
};

// The page's data and what was wrong with the doc. `shot` turns a picture's path into { src, alt }, or null.
export function picksIn(text, shot) {
  const { blocks } = pageOf(text),
    doc = { blocks },
    warnings = [],
    asked = questionsIn(doc);
  if (!asked.length)
    throw new Error(
      "no questions here. One is a heading like `## 20. Which font?` with its options under it as `- **a. Name.** Recommended: why.`",
    );
  if (missedSome(doc))
    warnings.push(
      "some lettered choices couldn't be read as a question, so they aren't on the page. Letters run a, b, c under one numbered heading",
    );
  const drawn = (block) => {
    if (block.kind === "code" || block.kind === "text")
      return prose(block.text).replace(
        /(<p>)?<b>(takes away:?)<\/b>/i,
        (_all, p, words) => `${p ? '<p class="take">' : ""}<b class="cost">${words}</b>`,
      );
    if (block.kind === "table") return `<div class="wide">${table(block, (_src, alt) => inline(alt ?? ""))}</div>`;
    return /^h[1-6]$/.test(block.kind) ? `<p><b>${inline(block.text)}</b></p>` : "";
  };
  const shots = (list) => list.map((block) => shot(block.src, block.alt ?? "")).filter(Boolean);
  const questions = asked.map(({ id, key, title: name, options, at, alone }) => {
    if (!id) throw new Error(`"${name}" has no number. Write it as "## 20. ${name}"`);
    const first = options[0].at,
      last = options.at(-1).at;
    // Two numbered sets can share a heading, so each starts after the one before it and stops at the next.
    const about = blocks.slice(
      Math.max(at, ...asked.map((q) => q.options.at(-1).at).filter((n) => n < first)) + 1,
      first,
    );
    // What's between two options belongs to the one above it. After the last, code does too, and pictures only where the
    // others have theirs. The rest, up to the next question or a heading as big as this one's, goes under them all, so nothing in the doc is lost.
    const level = Number(/^h([1-6])$/.exec(blocks[at].kind)?.[1] ?? 6);
    const end = blocks.findIndex(
      (block, i) =>
        i > last &&
        ((/^h[1-6]$/.test(block.kind) && (Number(block.kind[1]) <= level || SETTLED.test(block.text.trim()))) ||
          asked.some((q) => q.at === i || q.options[0].at === i)),
    );
    const under = options.map((o, n) => blocks.slice(o.at + 1, options[n + 1]?.at ?? (end < 0 ? blocks.length : end))),
      tail = under.at(-1);
    const theirs = under.slice(0, -1).every((list) => list.some(isPicture)),
      cut = tail.findIndex((block) => !(block.kind === "code" || (theirs && isPicture(block)))),
      rest = cut < 0 ? [] : tail.splice(cut);
    return {
      // What's said about it counts too, since "1. Push it?" is another question the next day.
      id,
      key: hash([key, ...about.map((block) => block.src ?? block.text)].join("|")),
      title: inline(name),
      alone,
      why: about.map(drawn).join(""),
      pictures: shots(about.filter((block) => isPicture(block) && !options.some((o) => isOf(block, id, o)))),
      options: options.map((o, n) => ({
        letter: o.letter,
        name: inline(unstopped(o.label.text || o.shows || "")),
        said: prose(o.body.text),
        recommended: o.recommended,
        more: under[n].map(drawn).join(""),
        pictures: shots([...about.filter((block) => isOf(block, id, o)), ...under[n].filter(isPicture)]),
      })),
      after: rest.map(drawn).join(""),
      afterPictures: shots(rest.filter(isPicture)),
      words: wordCount(
        plain(
          [name, ...blocks.slice(at + 1, end < 0 ? blocks.length : end).map((block) => block.text ?? "")].join(" "),
        ),
      ),
    };
  });
  const repeat = questions.find((q, i) => questions.some((other, n) => n < i && other.id === q.id));
  if (repeat) throw new Error(`two questions are numbered ${repeat.id}`);
  const from = blocks.findIndex((block) => /^h[2-6]$/.test(block.kind) && SETTLED.test(block.text.trim())),
    settled = [];
  for (let i = from + 1; from >= 0 && i < blocks.length && !/^h[1-6]$/.test(blocks[i].kind); i++)
    if (blocks[i].kind === "text")
      settled.push(
        prose(blocks[i].text)
          .replace(/^<ul><li>([\s\S]*)<\/li><\/ul>$/, "$1")
          .replace(/^<p>([\s\S]*)<\/p>$/, "$1"),
      );
  return { questions, settled, warnings };
}

// About how long it takes: reading at 220 words a minute, and 8 seconds a question to decide and tap.
export function minutes(questions) {
  return Math.max(1, Math.round(questions.reduce((sum, q) => sum + q.words / 220 + 8 / 60, 0)));
}
export function linkFor(questions, url) {
  const n = questions.length,
    long = minutes(questions);
  return `**[Answer ${n} question${n === 1 ? "" : "s"} (about ${long === 1 ? "a minute" : `${long} minutes`})](${url})**`;
}

export function htmlFor({ questions, settled, round, warnings = [] }, { home = appHome(), dirs } = {}) {
  // Lay out the same lines before packing the page, so it still works offline.
  const option = ({ said, ...o }) => ({
    ...o,
    ...(!o.name && { said }),
    lines: choiceLines(
      {
        names: [`<b>${o.name}</b>`],
        tag: o.recommended && `<span class="rec">${RECOMMENDED}</span>`,
        reasons: said ? [`<div class="said">${said}</div>`] : [],
      },
      // A space that disappears where the line wraps, unlike a margin.
      (name, tag) => `${name}\u2002${tag}`,
    ).join(""),
  });
  const said = JSON.stringify({
    questions: questions.map(({ words, options, ...q }) => ({ ...q, options: options.map(option) })),
    settled,
    round,
    OWN,
    NOTE,
  });
  const template = fs.readFileSync(TEMPLATE, "utf8");
  // The pictures are most of what's said and hold no character the page's own words don't.
  const text = template + said.replace(/data:image\/[^"\\]+/g, "");
  const settings = fromApp(home, "settings.json"),
    face = (picked, instead, weights) =>
      facesCss(picked, instead, weights, { text, dirs, warn: (why) => warnings.push(why) });
  // Only the weights the page uses, and code's family only where there's code.
  const fonts = [
    face(settings?.ui_font ?? UI_FONT, UI_FONT, [400, 600]),
    /<(?:code|pre)[ >]/.test(said) ? face(settings?.font, "JetBrains Mono", [400]) : "",
  ].join("\n");
  const fill = { TITLE, FONTS: fonts + pageCss(home, pickedThemes(home)), DATA: said.replace(/</g, "\\u003c") };
  return template.replace(/__(TITLE|FONTS|DATA)__/g, (_all, name) => fill[name]);
}

// Runs in the page before its own script: stand-ins for the saved data, kept so a reload finds it, and for copying, which
// would otherwise replace what this computer's clipboard holds. `refuse` is "new" or "both", for an app that won't copy.
export const STAND_IN = `window.claude ??= { use: async (name) => name === "db" ? { doc: (at) => ({
  onSnapshot: (next) => { setTimeout(() => { const kept = sessionStorage.getItem(at); next({ exists: kept !== null, data: () => JSON.parse(kept), metadata: { fromCache: false } }); }); },
  get: async () => { const kept = sessionStorage.getItem(at); return { exists: kept !== null, data: () => JSON.parse(kept), metadata: { fromCache: false } }; },
  set: async (value) => { if (window.hanging) await new Promise((done) => { window.land = done; }); if (window.failing) throw new Error("no"); sessionStorage.setItem(at, JSON.stringify(value)); } }) } : null };
Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { if (window.refuse) throw new Error("no"); window.copied = text; } } });
document.execCommand = () => { if (window.refuse === "both") return false; const e = new ClipboardEvent("copy", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }); document.dispatchEvent(e); window.copied = e.clipboardData.getData("text/plain"); return true; };`;

// The page in a browser as a phone shows it. Nothing here reaches the real one.
export async function onPhone(
  browser,
  file,
  { width, height, top = 0, desktop = false, text } = PHONES[0],
  { theme = "dark", before = "", still = false } = {},
) {
  const { cdp } = await browser.newPage(),
    errors = [];
  cdp.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) => errors.push(d.exception?.description ?? d.text));
  await cdp.send("Runtime.enable");
  await cdp.send("Page.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: height - top,
    deviceScaleFactor: 2,
    mobile: !desktop,
  });
  if (!desktop) await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: theme },
      { name: "prefers-reduced-motion", value: still ? "reduce" : "" },
    ],
  });
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `${before};${STAND_IN}` });
  const js = (code) => cdp.evaluate(code, 60_000);
  const until = async (code) => {
    for (const end = Date.now() + 60_000; !(await js(code)); await new Promise((done) => setTimeout(done, 50)))
      if (Date.now() > end) throw new Error(`waited too long for ${code}`);
  };
  const load = async () => {
    const loaded = cdp.once("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: pathToFileURL(file).href });
    await loaded;
    await until('Boolean(document.querySelector("#main h1"))');
    if (text) await js(`document.documentElement.style.fontSize = "${text}px"`);
  };
  await load();
  return {
    cdp,
    errors,
    js,
    until,
    load,
    press: (what) =>
      js(
        `(() => { const el = document.querySelector(${JSON.stringify(what)}); if (!el) throw new Error("nothing at " + ${JSON.stringify(what)}); el.click(); })()`,
      ),
  };
}

// Runs in the page: what touches the phone's round corners, cutout or home bar, or doesn't fit. A corner is cleared by 8px,
// since a button that only just misses it still looks cut off.
function looksAt({ width, height, top = 0, corner = 0, home = 0, cut }) {
  const main = document.getElementById("main").getBoundingClientRect(),
    dialog = document.querySelector("dialog[open]"),
    wrong = [];
  for (const el of (dialog ?? document).querySelectorAll("button,textarea,summary,#text")) {
    let { left, right, top: up, bottom: down } = el.getBoundingClientRect(),
      r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, (down - up) / 2);
    if (!dialog && el.closest("dialog")) continue;
    if (el.closest("#main")) {
      if (up < main.top || down > main.bottom) r = 0;
      up = Math.max(up, main.top);
      down = Math.min(down, main.bottom);
    }
    if (right - left < 1 || down - up < 1) continue;
    const name = `“${(el.getAttribute("aria-label") ?? el.textContent ?? el.placeholder).trim().slice(0, 40)}”`;
    up += top;
    down += top;
    if (left < 0 || right > width || down > height) wrong.push(`${name} runs off the screen`);
    if (down > height - home) wrong.push(`${name} touches the home bar`);
    if (cut && left < cut[0] + cut[2] + 8 && right > cut[0] - 8 && up < cut[1] + cut[3] + 8 && down > cut[1] - 8)
      wrong.push(`${name} touches the cutout`);
    for (const x of [left + r, width - right + r])
      for (const y of [up + r, height - down + r])
        if (corner && x < corner && y < corner && Math.hypot(corner - x, corner - y) + r > corner - 8)
          wrong.push(`${name} touches a round corner`);
  }
  if (Math.max(document.getElementById("main").scrollWidth, document.documentElement.scrollWidth) > innerWidth)
    wrong.push("something is wider than the screen");
  if (!dialog && main.height < 90) wrong.push(`only ${Math.round(main.height)}px is left for the question`);
  return [...new Set(wrong)];
}
// The page as that phone shows it, with its corners, cutout, home bar and keyboard drawn on top.
export async function drawn(
  { cdp, js },
  { width, height, top = 0, corner = 0, home = 0, cut, keys = 0 },
  typing = false,
) {
  const bar = home && [width / 2 - 70, height - 13, 140, 5],
    box = ([x, y, w, h], fill) =>
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) / 2}" fill="${fill}"/>`;
  const svg = `<svg id="phone" viewBox="0 ${top} ${width} ${height - top}" style="position:fixed;inset:0;width:100%;height:100%;z-index:9;fill:none;stroke:none;pointer-events:none">${typing ? `<rect y="${height - keys}" width="${width}" height="${keys}" fill="#8a8a8a"/>` : ""}<path fill-rule="evenodd" fill="#f0f" d="M0 0H${width}V${height}H0ZM${corner} 0H${width - corner}A${corner} ${corner} 0 0 1 ${width} ${corner}V${height - corner}A${corner} ${corner} 0 0 1 ${width - corner} ${height}H${corner}A${corner} ${corner} 0 0 1 0 ${height - corner}V${corner}A${corner} ${corner} 0 0 1 ${corner} 0Z"/>${cut ? box(cut, "#f0f") : ""}${bar ? box(bar, "#f0f") : ""}</svg>`;
  await js(
    `(document.querySelector("dialog[open]") ?? document.body).insertAdjacentHTML("beforeend", ${JSON.stringify(svg)})`,
  );
  const { data } = await cdp.send("Page.captureScreenshot", {});
  await js('document.getElementById("phone").remove()');
  return Buffer.from(data, "base64");
}

const NEXT = 'document.getElementById("next").textContent',
  SAID = 'document.getElementById("said").textContent';
// Answers every question the way a thumb would, on each phone, and returns what went wrong. The first thing that does is
// saved as a picture beside the page.
export async function tryPage(browser, file, { questions }, phones = PHONES) {
  const wrong = [],
    shot = file.replace(/\.html$/, "-wrong.png");
  fs.rmSync(shot, { force: true });
  for (const phone of phones) {
    const page = await onPhone(browser, file, phone, { still: true }),
      { js, until, press, errors, cdp } = page;
    const say = async (where, found, typing) => {
      if (!found.length) return;
      if (!fs.existsSync(shot)) fs.writeFileSync(shot, await drawn(page, phone, typing));
      wrong.push(...found.map((what) => `${where} on ${phone.name}: ${what}`));
    };
    const looks = async (where) => {
      await js("(async () => { await document.fonts.ready; document.getAnimations().forEach((a) => a.finish()); })()");
      await say(where, await js(`(${looksAt})(${JSON.stringify(phone)})`));
    };
    for (const q of questions) {
      await looks(q.id);
      if (await js('Boolean(document.querySelector(".pic"))')) {
        if (
          await js(
            "(async () => (await Promise.all([...document.querySelectorAll('.pic img')].map((i) => i.decode().then(() => 0, () => 1)))).includes(1))()",
          )
        )
          await say(q.id, ["has a picture that doesn't open"]);
        // Every one is opened on the first phone, to see that its whole file is there.
        const count = phone === PHONES[0] ? await js('document.querySelectorAll(".pic").length') : 1;
        for (let n = 0; n < count; n++) {
          await js(`document.querySelectorAll(".pic")[${n}].click()`);
          await until('document.getElementById("pan").dataset.sharp !== "wait"');
          if (await js('document.getElementById("pan").dataset.sharp === "no"'))
            await say(q.id, ["has a picture whose whole file doesn't open"]);
          await looks(`${q.id}'s picture`);
          await press("#shut");
        }
      }
      await press(".head");
      await looks(`${q.id} once picked`);
      // One that can't be undone takes no note.
      if (q.alone) {
        if (questions.length > 1) await press("#next");
        continue;
      }
      if (
        await js(
          'document.getElementById("note").getBoundingClientRect().bottom > document.getElementById("main").getBoundingClientRect().bottom + 1',
        )
      )
        await say(q.id, ["the note opens out of sight"]);
      if (phone.keys) {
        await js('document.getElementById("note").focus()');
        const where = () =>
          js(
            '(() => { const n = document.getElementById("note").getBoundingClientRect(); return { up: n.top, down: n.bottom, from: document.getElementById("main").getBoundingClientRect().top }; })()',
          );
        const floor = phone.height - phone.top - phone.keys,
          { up, down, from } = await where();
        if (up < from - 1 || down > floor) await say(q.id, ["the keyboard covers the note"], true);
        if (q === questions.find((one) => !one.alone)) {
          await js(`(async () => { const n = document.getElementById("note"), type = (words) => { n.value = words; n.dispatchEvent(new Event("input", { bubbles: true })); };
            for (let i = 1; i <= 30; i++) { type("four words at once ".repeat(i)); await new Promise(requestAnimationFrame); } })()`);
          const long = await where();
          if (long.down < long.from + 20 || long.down > floor)
            await say(q.id, ["a long note runs out of sight as you type"], true);
          await js(
            '(() => { const n = document.getElementById("note"); n.value = ""; n.dispatchEvent(new Event("input", { bubbles: true })); })()',
          );
        }
        await js('document.getElementById("note").blur()');
      }
      if (questions.length > 1) await press("#next");
    }
    await until('!document.documentElement.classList.contains("typing")');
    await looks("the last screen");
    const picked = (list) => list.map((q) => `${q.id}A`).join(" "),
      check = (what, got, should) => {
        if (got !== should) wrong.push(`${what} were ${got} instead of ${should} on ${phone.name}`);
      };
    // Done and Copy sit where they sat once pressed. Larger text wraps what Saved says, and so does a long list to type.
    const still = !phone.text && !questions.some((q) => q.alone),
      foot = () =>
        js(
          '[document.querySelector("footer").offsetHeight, document.getElementById("next").getBoundingClientRect().left]',
        ),
      moved = async (what, from) => {
        const now = await foot();
        if (still && `${now}` !== `${from}`)
          wrong.push(`${what} moves the buttons from ${from} to ${now} on ${phone.name}`);
      };
    const unsaved = await foot();
    await press("#next");
    await until(`${NEXT}.startsWith("Saved") || /^(Couldn|Your)/.test(${SAID})`);
    await moved("Done", unsaved);
    await looks("the last screen once saved");
    const kept = await js('JSON.parse(sessionStorage.getItem("picks/now"))?.done ?? {}');
    check("the saved answers", kept.picks, picked(questions.filter((q) => !q.alone)));
    check("the ones left for the chat", kept.inChat ?? "", picked(questions.filter((q) => q.alone)));
    const uncopied = await foot();
    await press("#copy");
    await until(`document.getElementById("copy").textContent.startsWith("Copied") || ${SAID} !== ""`);
    await moved("Copy", uncopied);
    check("the copied answers", await js("window.copied ?? null"), picked(questions));
    await js("window.failing = true");
    if (questions.length > 1) await press(".row");
    await press(".opt:not(.picked) .head");
    await until(`${SAID}.startsWith("Couldn't")`);
    await looks("a question when saving fails");
    if (questions.length > 1) {
      await press("#list");
      await looks("the last screen when saving fails");
    }
    wrong.push(...errors);
    cdp.close();
  }
  if (fs.existsSync(shot)) wrong.push(`a picture of the first one: ${shot}`);
  return wrong;
}

// The copy the page holds is as sharp as a large iPhone's screen is wide, and a light picture is its own copy.
const COPY = 1320,
  LIGHT = 300e3,
  PICTURES = "picks-pictures";
// What one publish takes, with room left for the page (publish_files of the claude-artifacts tools: 64 MiB, 32 a file).
const MOST = 55e6,
  MOST_EACH = 32e6;
async function smaller(browser, data, ground) {
  if (data.length < LIGHT || data.startsWith("data:image/svg")) return null;
  const { id, cdp } = await browser.newPage();
  try {
    return await cdp.evaluate(
      `(async () => { const img = new Image(); img.src = ${JSON.stringify(data)}; await img.decode();
      const by = Math.min(1, ${COPY} / img.naturalWidth), c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * by); c.height = Math.round(img.naturalHeight * by);
      const draw = c.getContext("2d"); draw.fillStyle = "${ground}"; draw.fillRect(0, 0, c.width, c.height); draw.drawImage(img, 0, 0, c.width, c.height); const src = c.toDataURL("image/jpeg", 0.85); return src.length < img.src.length ? { src, wide: img.naturalWidth } : null; })()`,
      60000,
    );
  } finally {
    cdp.close();
    await browser.closePage(id);
  }
}
// Gives each picture its small copy as `src`, and its whole file as `full` with how wide that is. One used twice is one file.
async function split(browser, pictures, folder, ground) {
  const files = new Map(),
    warnings = [];
  let bytes = 0;
  fs.rmSync(path.join(folder, PICTURES), { recursive: true, force: true });
  for (const p of pictures) {
    const [, kind, code] = /^data:image\/([a-z]+)[^,]*,([\s\S]*)$/.exec(p.src) ?? [],
      copy = await smaller(browser, p.src, ground);
    if (!copy) continue;
    const whole = Buffer.from(code, "base64"),
      as = `${PICTURES}/${createHash("sha256").update(whole).digest("hex").slice(0, 16)}.${kind}`;
    if (!files.has(as)) {
      if (whole.length > MOST_EACH || bytes + whole.length > MOST) {
        warnings.push(`only a small copy of a picture is on the page, since it takes more room than is left: ${p.alt}`);
        Object.assign(p, copy, { small: true });
        continue;
      }
      bytes += whole.length;
      files.set(as, path.join(folder, as));
      fs.mkdirSync(path.join(folder, PICTURES), { recursive: true });
      fs.writeFileSync(files.get(as), whole);
    }
    Object.assign(p, copy, { full: as });
  }
  return { files: [...files].map(([as, file]) => ({ as, file })), warnings };
}

// Makes the page and tries it. `docs` and `chrome` are for the tests.
export async function phonePicks(
  file,
  {
    docs = path.join(os.homedir(), "docs"),
    folder = path.join(os.homedir(), "docs", "phone"),
    chrome,
    phones,
    home = appHome(),
    dirs,
  } = {},
) {
  const full = path.resolve(file),
    out = path.join(path.resolve(folder), "picks.html"),
    left = [];
  const picks = picksIn(fs.readFileSync(full, "utf8"), (src, alt) => {
    const { data, why } = picture(src, full, docs);
    if (data) return { src: data, alt };
    left.push(`left out a picture, ${why}: ${src}`);
    return null;
  });
  picks.warnings.push(...left);
  // One per page made, so a Done from the page before never counts for this one.
  picks.round = `${new Date().toISOString().slice(0, 16)} ${randomBytes(3).toString("hex")}`;
  const browser = await launchChrome(PHONES[0], chrome);
  try {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const all = picks.questions.flatMap((q) => [
      ...q.pictures,
      ...q.options.flatMap((o) => o.pictures),
      ...q.afterPictures,
    ]);
    const ground = pageTheme("dark", pickedThemes(home).dark, home).background;
    const { files, warnings } = await split(browser, all, path.dirname(out), ground);
    picks.warnings.push(...warnings);
    fs.writeFileSync(out, htmlFor(picks, { home, dirs }));
    return { ...picks, to: out, files, wrong: await tryPage(browser, out, picks, phones) };
  } finally {
    await browser.close();
  }
}

// What HQ needs to put the page up and send its link.
export function report({ to, files = [], questions, round }, address = ADDRESS) {
  let url = null;
  try {
    url = fs.readFileSync(address, "utf8").trim() || null;
  } catch {}
  return [
    `attach: ${to} as index.html`,
    ...files.map(({ file, as }) => `attach: ${file} as ${as}`),
    `title: ${TITLE}`,
    url ? `update: ${url}` : `new: no page yet. Publish one with {"db":{}}, then save its address in ${address}`,
    `read: once “done” is typed in the chat, get_artifact on that address gives the slug db_get needs for picks/now, and done.round there has to be ${round}`,
    `link: ${linkFor(questions, url ?? "<its address>")}`,
  ].join("\n");
}

if (isMain(import.meta.url)) {
  const [file, folder, ...more] = process.argv.slice(2);
  if (!file || more.length || !/\.(?:md|markdown)$/i.test(file)) {
    console.error("usage: phone-picks <doc.md> [<folder>]");
    process.exit(2);
  }
  try {
    const made = await phonePicks(file, { folder });
    for (const warning of made.warnings) console.error(`WARN ${warning}`);
    if (made.wrong.length) throw new Error(`don't send this one:\n  ${[...new Set(made.wrong)].join("\n  ")}`);
    console.log(report(made));
  } catch (error) {
    console.error(`phone-picks: ${error.message}`);
    process.exit(1);
  }
}
