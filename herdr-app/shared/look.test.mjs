import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  LOOKS,
  ROLES,
  SPACES,
  buttonSide,
  codeColors,
  distance,
  dress,
  inkOn,
  lookOf,
  named,
  onLane,
  onSelected,
  stepsBack,
} from "./look.js";

// Our themes as Herdr hands them over, and what a see-through color comes out as on a solid one.
const themes = ["tidy-dark", "tidy-light"].map((name) => {
  const { background, ansi, colors } = JSON.parse(
    readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"),
  );
  return [name, { background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors }];
});
const channels = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const on = (under, color) => {
  const alpha = color.length > 7 ? parseInt(color.slice(7), 16) / 255 : 1;
  return `#${channels(under)
    .map((a, i) =>
      Math.round(a + (channels(color)[i] - a) * alpha)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};
const light = (c) =>
  channels(c)
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

const contrast = (a, b) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

test("every role has a color, in our themes and in one that names none of them", () => {
  for (const [name, theme] of themes) {
    const { ansi } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8")),
      plain = { ...theme, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])) };
    for (const role of Object.keys(ROLES)) delete plain[role];
    for (const t of [dress(theme), dress(plain)])
      for (const role of Object.keys(ROLES)) assert.match(t[role], /^#[0-9a-f]{6}$/, `${name}: ${role}`);
  }
});

test("Finished can be read as a heading, in our themes too", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme);
    for (const under of ["chrome", "background"])
      assert.ok(
        contrast(t.look.done_words, t[under]) >= 4.5,
        `${name}: ${contrast(t.look.done_words, t[under])} on ${under}`,
      );
    assert.ok(
      contrast(t.look.done_words, t.chrome) <= contrast(t.finished_words, t.chrome),
      "never louder than what's live",
    );
  }
});

// Bearded's are held to the same in bearded.test.mjs, where one is made.
test("a name leads over the line under it in the sidebar, and that over what's beside the name", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme),
      steps = [t.foreground, t.muted, t.look.faint].map((color) => contrast(color, t.chrome));
    assert.ok(steps[0] > 1.4 * steps[1] && steps[1] > steps[2], `${name}: ${steps}`);
    assert.ok(steps[2] >= 4.5, `${name}: ${steps}`);
  }
});

test("a row pointed at, selected, both, and pressed each look different, each clearer than the one before", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme),
      { over, on: selected, onOver, press } = t.look;
    for (const under of ["background", "chrome", "popover"]) {
      const steps = [theme[under], ...[over, selected, onOver, press].map((fill) => on(theme[under], fill))].map((c) =>
        channels(c).reduce((sum, v) => sum + v, 0),
      );
      for (let i = 1; i < steps.length; i++) {
        const more = (steps[i] - steps[i - 1]) * (name === "tidy-dark" ? 1 : -1);
        assert.ok(more >= 12, `${name}, on ${under}: step ${i} is ${more} of 765`);
      }
    }
    assert.equal(t.pressed, press);
  }
});

test("code can be read on the lighter card it's peeked at in, with its colors made to", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme);
    for (const [kind, color] of Object.entries(codeColors(t))) {
      const seen = contrast(inkOn(t, color, t.popover), t.popover);
      assert.ok(seen >= 4.5, `${name}: ${kind} is ${seen}`);
    }
  }
});

test("the colors that words have can be read in the sidebar, on a page and on what floats", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme);
    for (const role of [
      "foreground",
      "muted",
      "dim",
      "link",
      "removed",
      ...Object.keys(ROLES).filter((role) => role.endsWith("_words")),
    ])
      for (const under of ["chrome", "background", "popover"])
        assert.ok(contrast(t[role], t[under]) >= 4.5, `${name}: ${role} on ${under} is ${contrast(t[role], t[under])}`);
    // A count in the sidebar that's pointed at, and one on the window's frame. On a picked row it's `faint`.
    for (const [where, ground] of Object.entries({ frame: t.canvas, hover: on(t.chrome, t.hover) }))
      assert.ok(contrast(t.dim, ground) >= 4.5, `${name}: a count on ${where} is ${contrast(t.dim, ground)}`);
  }
});

test("a card on the board is a step off its column and that off the page, and the words on each can be read", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme),
      { fill, card, over, press, loud } = lookOf(t).lane;
    assert.equal(new Set([t.background, fill].map(light)).size, 2);
    // Up from the column to a card, and on to one that needs you: each lighter than the one before, in both themes.
    const steps = [fill, card, loud].map(light);
    assert.deepEqual(
      steps.toSorted((a, b) => a - b),
      steps,
      name,
    );
    assert.ok(contrast(card, loud) >= 1.06, `${name}: one that needs you is ${contrast(card, loud)} off the rest`);
    for (const role of ["foreground", "muted", "dim", "needs_words", "working_words", "finished_words"])
      assert.ok(contrast(onLane(t)[role], fill) >= 4.5, `${name}: ${role} on a column`);
    const { foreground, muted, dim } = onLane(t);
    for (const [role, color] of Object.entries({ foreground, muted, dim }))
      for (const [where, under] of Object.entries({ card, over, press, loud }))
        assert.ok(contrast(color, under) >= 4.5, `${name}: ${role} on ${where} is ${contrast(color, under)}`);
  }
});

test("a theme that names its own colors for code, for fills and for what's new has them, and Tidy keeps the terminal's", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme);
    assert.deepEqual(
      [codeColors(t).keyword, codeColors(t).string, codeColors(t, true).string, codeColors(t).comment],
      [theme.ansi5, theme.ansi2, theme.added_words, theme.dim],
      name,
    );
    const own = dress({
      ...theme,
      tint: "#808890",
      unread_wash: "#604080",
      code_keyword: "#123456",
      code_string: "#654321",
    });
    assert.deepEqual(
      [codeColors(own).keyword, codeColors(own).string, codeColors(own, true).string],
      ["#123456", "#654321", "#654321"],
    );
    assert.equal(own.look.over, "#80889010");
    assert.notEqual(own.look.fresh, t.look.fresh);
  }
});

test("a theme that names some of our colors keeps those, and another theme never gets the last one's", () => {
  const [[, dark], [, other]] = themes;
  assert.equal(dress({ ...dark, link: "#ffffff" }).link, "#ffffff");
  assert.notEqual(dress(dark).link, "#ffffff");
  assert.notEqual(dress(dark).dim, dress(other).dim);
  assert.equal(dress(dress(dark)).dim, dress(dark).dim);
});

// The names of what's moved over, so a plain number there is a slip. One that's measured or set by eye keeps its number, with why beside it on the same
// line. Every other panel's files come in here as they're moved.
const NAMED =
  /^(shared\/charts|mods\/(tc-ask\/[^/]+|tc-side\/[^/]+|tc-changes\/[^/]+|tc-files\/[^/]+|tc-docs\/(activity-[a-z]+|agents-extra|analytics-[a-z]+|answers|answer-rows|ask-page|asked-one|asked-timeline|board-view|changes|clip|comments|day-recap|doc-chart|docs-skeleton|home-(asked|board|crew|ideas|loose|needs|opened|page|parts|repos|reviews|side|skeleton|style|table|today|top-line|wrong)|image-view|main|replies|story-rows|turn-card|was-view)))\.js$/;
const AROUND = { set: "gap", near: "gap", icon: "gap", next: "gap", blocks: "gap", groups: "gap" };
test("a distance in a screen that's moved over has the name of its job, or says beside it why it's a number", () => {
  const at = (path) => new URL(path, import.meta.url),
    typed = /\.(p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap_x|gap_y)\(-?(\d+)\)/g,
    nearest = (way, px) =>
      Object.entries(distance)
        .filter(([name]) => !way.startsWith("gap") || name in AROUND)
        .map(([name, its]) => [Math.abs(its - px), name])
        .sort(([a], [b]) => a - b)
        .slice(0, 2)
        .map(([, name]) => `distance.${name}`)
        .join(" or "),
    files = readdirSync(at("../"), { recursive: true })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => NAMED.test(file)),
    plain = files.flatMap((file) =>
      readFileSync(at(`../${file}`), "utf8")
        .split("\n")
        .flatMap((line, i) =>
          line.includes(" // ")
            ? []
            : [...line.matchAll(typed)]
                .filter(([, , px]) => Number(px) > 1)
                .map(([says, way, px]) => `${file}:${i + 1} ${says}, which is maybe ${nearest(way, Number(px))}`),
        ),
    );
  assert.ok(files.length > 50, "it reads them all");
  assert.deepEqual(plain, [], "what each name is for is in look.js, at `distance`");
});
test("each named distance is a step of the scale, and around a group is at least twice what's in one", () => {
  for (const [name, px] of Object.entries({ ...distance, ...buttonSide })) assert.ok(SPACES.includes(px), name);
  assert.ok(distance.groups >= 2 * distance.next && distance.blocks >= 2 * distance.icon);
});

// Those from before the scale, mostly a step less the line around a box. Lower it as they go, and never raise it.
const OFF_SCALE = 77;
test("a distance typed in a panel is one of the steps in SPACES", () => {
  const at = (path) => new URL(path, import.meta.url),
    files = readdirSync(at("../"), { recursive: true })
      .map((file) => file.replaceAll("\\", "/"))
      .filter((file) => /^(shared|mods\/[^/]+)\/[^/]+\.js$/.test(file)),
    typed = /\.(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap_x|gap_y)\(-?(\d+)\)/g,
    off = files.flatMap((file) =>
      readFileSync(at(`../${file}`), "utf8")
        .split("\n")
        .flatMap((line, i) =>
          [...line.matchAll(typed)]
            .filter(([, px]) => !SPACES.includes(Number(px)))
            .map(([says]) => `${file}:${i + 1} ${says}`),
        ),
    );
  assert.ok(files.length > 200, "it reads them all");
  assert.ok(
    off.length <= OFF_SCALE,
    `${off.length} distances are off the scale, and ${OFF_SCALE} were. A new one is among these: \n${off.join("\n")}`,
  );
});

// Every view of every panel asks for it at each draw, half a millisecond each in Herdr's engine (2026-12-31), and it's the same till a color changes.
test("the look is worked out once for as long as no color changes, and is right for each that does", () => {
  const [[, dark], [, light]] = themes,
    bare = Object.fromEntries(Object.entries(light).filter(([name]) => !(name in ROLES))); // Names no role, as Herdr's own.
  for (const base of [dark, light, bare]) eachColor(base);
});
test("a theme that doesn't list its colors never wears another's look", () => {
  const [[, dark], [, light]] = themes,
    silent = (t) => new Proxy({}, { get: (_all, name) => (name === "look" ? undefined : t[name]) });
  for (const t of [dark, light]) assert.equal(dress(silent(t)).hover, dress(t, LOOKS.approved(named(t))).hover);
});
function eachColor(base) {
  const motion = { own: "a view's" },
    on = (t) => Object.assign(Object.create(t), { motion }),
    fresh = (t) => dress(t, LOOKS.approved(named(t))), // One that's handed its look is never kept.
    same = (t, says) => {
      const [is, was] = [dress(t), fresh(t)];
      assert.deepEqual({ ...is, motion: null }, { ...was, motion: null }, says);
      assert.deepEqual([is.hover, is.selected, is.pressed], [is.look.over, is.look.on, is.look.press], says);
    };
  assert.equal(dress(on(base)).look, dress(on({ ...base })).look, "kept");
  assert.notEqual(dress(on(base)), dress(on(base)), "but each view has a theme of its own");
  assert.equal(dress(on(base)).motion, motion);
  const names = new Set([...Object.keys(base), ...Object.keys(ROLES), "tint", "unread_wash"]);
  for (const name of names) {
    if (typeof (base[name] ?? "") !== "string") continue;
    same(on({ ...base, [name]: "#3f7a12" }), name);
    same(on(base), `${name} is back`);
    same(Object.assign(on(base), { [name]: "#a01255" }), `${name}, put on over the theme`);
  }
  same(dress(on(base)), "one that's dressed already");
}

test("words that step back, and a state's words on a picked row, can still be read", () => {
  for (const [name, theme] of themes) {
    const t = dress(theme),
      { onOver, card } = lookOf(t);
    for (const under of ["chrome", "background"]) {
      const row = on(t[under], onOver);
      for (const role of [
        "foreground",
        "muted",
        "dim",
        "needs_words",
        "working_words",
        "changed_words",
        "changed",
        "added_words",
        "removed",
        "renamed",
        "nearly_full_words",
        "finished_words",
      ])
        assert.ok(
          contrast(onSelected(t)[role], row) >= 4.5,
          `${name}: ${role} on a picked row on ${under} is ${contrast(onSelected(t)[role], row)}`,
        );
      for (const [where, ground] of Object.entries({ page: t[under], card: on(t[under], card), row }))
        for (const role of ["foreground", "muted", "dim", "added_words", "removed", "changed"])
          assert.ok(
            contrast(stepsBack(t)[role], ground) >= 4.5,
            `${name}: ${role} stepped back on ${under}'s ${where} is ${contrast(stepsBack(t)[role], ground)}`,
          );
    }
    assert.ok(
      contrast(t.foreground, t.background) > 1.4 * contrast(stepsBack(t).foreground, t.background),
      `${name}: it's quieter`,
    );
  }
});

const sources = () =>
  readdirSync(new URL("../", import.meta.url), { recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /^(shared|mods\/[^/]+)\/[^/]+\.js$/.test(file) && file !== "shared/look.js")
    .flatMap((file) =>
      readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
        .split("\n")
        .map((line, i) => [`${file}:${i + 1}`, line]),
    );

test("no screen draws a main button of its own", () => {
  const BY_HAND = /^(shared\/|mods\/tc-side\/inbox\.js:)/, // The Inbox's is as low as its line, and says in the row that a press came too soon.
    own = sources().filter(([at, line]) => /\b(metal|faced)\(t,/.test(line) && !BY_HAND.test(at));
  assert.deepEqual(
    own.map(([at]) => `${at}: take solidButton, textButton or iconButton (shared/buttons.js)`),
    [],
  );
});
test("a fade and the height of a line have a name in look.js", () => {
  // The marks between a file's lines, and the bars that stand for words, are lines and boxes, with no words in them.
  const DRAWN = /^(mods\/tc-files\/code-view|shared\/page)\.js:/,
    typed = sources().filter(
      ([at, line]) =>
        (/\.opacity\((?:[^()]*\? )?0?\.\d|\.opacity\([^()]*: 0\.\d/.test(line) && !DRAWN.test(at)) ||
        /\.line_height\((?:"\d+px"|\d+\.\d|\d+ \/ \d+)/.test(line),
    );
  assert.deepEqual(
    typed.map(([at, line]) => `${at} ${line.trim()}`),
    [],
  );
});
test("facts on one line have no dot or other mark between them", () => {
  // Words read from elsewhere: a request started from Ideas was saved with one, and it's how wide each letter is.
  const READ = /^shared\/lines\.js:|said === `/,
    marked = sources().filter(
      ([at, line]) =>
        !READ.test(at + line) &&
        !/^\s*\/\//.test(line) &&
        /(["`])(?:(?!\1).)*(?:Â·|â€¢|\\u00b7|\\u2022)(?:(?!\1).)*\1/i.test(line),
    );
  assert.deepEqual(
    marked.map(([at, line]) => `${at} ${line.trim()}`),
    [],
  );
});
