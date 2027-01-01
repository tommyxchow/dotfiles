import { test } from "node:test";
import assert from "node:assert/strict";
import fs, { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { apart, calmed, contrast, convert, on, put, readable, trueRed } from "./bearded.mjs";
import { themeGaps } from "./check-themes.mjs";
import { BEARDED, OUR_THEMES } from "./shared/bearded.js";
import { QUIET, ROLES, dress, noLouder, lookOf, onLane } from "./shared/look.js";
import { tempFolder } from "./test/temp-folder.mjs";

const tidy = JSON.parse(readFileSync(new URL("./themes/tidy-dark.json", import.meta.url), "utf8"));
// Made up, in the shape of the extension's files, since theirs can't be in this repo. Its colors are as weak as theirs get.
const NAMES = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"];
const scopes = [
  "keyword.control",
  "string",
  "entity.name.function",
  "entity.name.type",
  "constant.numeric",
  "constant",
];
const made = (hues, accent = hues[3]) => {
  const page = "#101214",
    ink = "#c0c4c8";
  return {
    colors: {
      "editor.background": page,
      "editor.foreground": ink,
      "sideBar.background": "#0b0c0d",
      "menu.background": "#1d2023",
      "list.activeSelectionBackground": "#40454a73",
      "textLink.foreground": accent,
      "editor.selectionBackground": `${accent}4d`,
      "editorCursor.foreground": hues[2],
      ...Object.fromEntries(
        [page, ...hues, ink].flatMap((color, i) => [
          [`terminal.ansi${NAMES[i]}`, color],
          [`terminal.ansiBright${NAMES[i]}`, i ? color : "#303438"],
        ]),
      ),
    },
    // One rule names several in a list, one in a single text, as theirs do.
    tokenColors: scopes.map((scope, i) => ({
      scope: i % 2 ? [scope, `${scope}.more`] : `some.other,${scope}`,
      settings: { foreground: [hues[2], hues[1], hues[3], hues[4], "#e08030", hues[0]][i] },
    })),
  };
};
const DARK = made(["#a03030", "#40c060", "#d8b840", "#3060c0", "#a050c0", "#40c0b8"]);
const asHerdr = ({ background, ansi, colors }) => ({
  background,
  ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])),
  ...colors,
});

test("one of theirs sets every color Tidy does, and none that nobody asks for", () => {
  for (const from of [DARK, BLACK]) {
    const theme = convert(from);
    assert.deepEqual(themeGaps(Object.keys(tidy.colors), [], theme), { missing: [], unknown: [], unset: [] });
    assert.deepEqual(Object.keys(theme), Object.keys(tidy));
    for (const color of [theme.background, theme.selection, theme.cursor, ...theme.ansi])
      assert.match(color, /^#[0-9a-f]{6}$/);
    for (const [name, color] of Object.entries(theme.colors)) assert.match(color, /^#[0-9a-f]{6}([0-9a-f]{2})?$/, name);
  }
});

test("everything our panels and a terminal write words in can be read there, and each mark can be seen", () => {
  for (const [kind, from] of [
    ["dark", DARK],
    ["black", BLACK],
  ]) {
    const theme = convert(from),
      t = dress(asHerdr(theme)),
      grounds = [t.background, t.chrome, t.popover];
    const least = (color, on = grounds) => Math.min(...on.map((ground) => contrast(color, ground)));
    for (const name of [
      "foreground",
      "muted",
      "dim",
      "accent",
      "unread",
      "link",
      "removed",
      "wrong",
      "error",
      ...Object.keys(ROLES).filter((role) => role.endsWith("_words")),
    ])
      assert.ok(least(t[name]) >= 4.5, `${kind}: ${name} ${t[name]} is ${least(t[name])}`);
    assert.ok(
      least(t.foreground, [t.chrome]) > 1.2 * least(t.muted, [t.chrome]),
      `${kind}: a name leads over the line under it`,
    );
    assert.ok(least(t.look.faint, [t.chrome]) >= 4.5, `${kind}: ${t.look.faint}`);
    for (const name of ["needs", "working", "finished", "decided", "changed", "match"])
      assert.ok(least(t[name]) >= 3, `${kind}: ${name} ${t[name]}`);
    theme.ansi.forEach((color, i) => {
      if (i) assert.ok(contrast(color, t.background) >= (i === 8 ? 4 : 4.5), `${kind}: terminal color ${i} ${color}`);
    });
    const lines = [on(t.background, `${t.added}2e`), on(t.background, `${t.removed}24`)];
    for (const name of ["keyword", "string", "function", "type", "number", "constant"])
      assert.ok(least(t[`code_${name}`], [t.background, ...lines]) >= 4.45, `${kind}: ${name} in a diff`);
  }
});

// As black as OLED's, with its dimmer words.
const BLACK = made(["#ea7a70", "#66d6a8", "#e6d582", "#7096fa", "#d892d2", "#74cfdc"]);
Object.assign(BLACK.colors, {
  "editor.background": "#000000",
  "sideBar.background": "#000000",
  "menu.background": "#0f0f0f",
  "editor.foreground": "#b6b6b6",
});

test("in a dark one what's raised is as clear as in Tidy, also on black", () => {
  const over = (t) => {
      const { card, lane, line, rim } = lookOf(t),
        step = (color, ground) => contrast(on(ground, color), ground);
      return {
        card: step(card, t.background),
        lane: step(lane.fill, t.background),
        "a card on it": step(lane.card, lane.fill),
        line: step(line, t.background),
        "a menu": step(t.popover, t.background),
        "a menu's edge": step(rim, t.popover),
      };
    },
    want = over(dress(asHerdr(tidy)));
  for (const [kind, from] of [
    ["dark", DARK],
    ["black", BLACK],
  ])
    for (const [name, has] of Object.entries(over(dress(asHerdr(convert(from))))))
      assert.ok(
        has - 1 >= 0.8 * (want[name] - 1),
        `${kind}: ${name} is ${has.toFixed(3)}, and ${want[name].toFixed(3)} in Tidy`,
      );
});

test("Herdr's own fills and lines hold up on black, like a code box in a doc", () => {
  for (const name of ["border", "hover", "selected", "input"]) {
    const [black, ours] = [convert(BLACK), tidy].map(({ background, colors }) =>
      contrast(on(background, colors[name]), background),
    );
    assert.ok(black - 1 >= 0.65 * (ours - 1), `${name} is ${black.toFixed(3)}, and ${ours.toFixed(3)} in Tidy`);
  }
});

test("a dark one's plain words are bright enough to lead the quieter ones, also where the theme has them gray", () => {
  for (const from of [DARK, BLACK]) {
    const { background, colors } = convert(from),
      { foreground } = colors;
    assert.ok(contrast(foreground, background) >= 12, `${foreground} is ${contrast(foreground, background)}`);
    assert.ok(
      contrast(foreground, background) >= 1.35 * contrast(colors.muted, background),
      `${foreground} and ${colors.muted}`,
    );
  }
});

test("how things stand is never louder than the words beside it, and what needs you keeps its red", () => {
  for (const from of [DARK, BLACK]) {
    const t = dress(asHerdr(convert(from))),
      over = (color) => contrast(color, t.background);
    for (const name of ["working", "working_words", "finished", "finished_words", "unread", "link", "changed_words"])
      assert.ok(
        over(t[name]) <= (QUIET + 0.005) * over(t.foreground),
        `${name} ${t[name]} is ${over(t[name])} of ${over(t.foreground)}`,
      );
  }
  assert.equal(convert(BLACK).colors.needs, "#ea7a70");
  assert.equal(convert(BLACK).colors.code_keyword, "#e6d582", "code is as the theme has it");
});

test("a color beside plain words is no louder than they are, and Tidy's are as they were", () => {
  const black = dress(asHerdr(convert(BLACK))),
    ours = dress(asHerdr(tidy)),
    over = (t, color) => contrast(color, t.background);
  for (const name of ["ansi10", "ansi11", "ansi12", "ansi13", "ansi14"]) {
    assert.ok(over(black, noLouder(black, black[name])) <= QUIET * over(black, black.foreground), name);
    assert.equal(noLouder(ours, ours[name]), ours[name], name);
  }
});

test("the second line stands between the first and the details, which can be read on a raised card too", () => {
  for (const from of [DARK, BLACK]) {
    const t = dress(asHerdr(convert(from))),
      { lane, card } = lookOf(t),
      over = (color, ground = t.background) => contrast(color, ground);
    assert.ok(over(t.muted) >= 0.95 * Math.sqrt(over(t.foreground) * over(t.dim)), `${t.muted}`);
    assert.ok(over(t.dim, card) >= 4.5, `${t.dim} on a card is ${over(t.dim, card)}`);
    assert.ok(
      over(onLane(t).dim, lane.loud) >= 4.5,
      `${onLane(t).dim} on what needs you is ${over(onLane(t).dim, lane.loud)}`,
    );
  }
});

test("a color that reads well stays as it is, and one that doesn't only gets lighter or darker", () => {
  const { colors } = convert(DARK);
  assert.deepEqual([colors.code_keyword, colors.code_string], ["#d8b840", "#40c060"]);
  const blue = (c) => parseInt(c.slice(5), 16) > parseInt(c.slice(1, 3), 16);
  assert.ok(blue(readable("#3060c0", ["#101214"], 4.5, true)) && blue(readable("#40b0ff", ["#f4f5f6"], 4.5, false)));
});

test("a dark one stays dark with only a hint of its color, and in each the window's frame is behind the panels", () => {
  const blue = (c) => parseInt(c.slice(5), 16) - parseInt(c.slice(1, 3), 16),
    arc = "#1c2433"; // Arc Reversed's page.
  assert.ok(contrast(calmed(arc), "#000000") < contrast(arc, "#000000"));
  assert.ok(blue(calmed(arc)) > 0 && blue(calmed(arc)) <= 8, calmed(arc));
  assert.equal(calmed("#0f0f0f"), "#0f0f0f", "one that's dark and gray already is left alone");
  const { background, colors } = convert(DARK),
    over = (color) => contrast(color, "#000000");
  assert.ok(over(colors.canvas) < over(colors.chrome) && over(colors.canvas) < over(background));
  assert.ok(over(colors.chrome) <= over(background));
  const black = convert(BLACK);
  assert.notEqual(black.colors.pane_edge, black.background);
});

test("what needs you is red in every theme, never its orange", () => {
  const green = (c) => parseInt(c.slice(3, 5), 16) - parseInt(c.slice(5), 16);
  assert.ok(green("#e35535") > 20);
  assert.ok(green(trueRed("#e35535")) < 12, trueRed("#e35535"));
  assert.equal(trueRed("#c62f52"), "#c62f52", "a red one is as it was");
});

test("of two rules for the same thing in code the later one counts, as in VS Code", () => {
  const from = {
    ...DARK,
    tokenColors: [{ scope: "entity.name.type", settings: { foreground: "#ffffff" } }, ...DARK.tokenColors],
  };
  assert.equal(convert(from).colors.code_type, convert(DARK).colors.code_type);
});

test("what's new is never in the color of what needs you, also where that's the theme's own accent", () => {
  const { colors } = convert(made(["#e05040", "#40c060", "#d8b840", "#40a0e0", "#a050c0", "#40c0b8"], "#d03858"));
  assert.ok(apart(colors.unread, colors.needs) > 0.2);
  assert.ok(apart(colors.accent, "#d03858") < 0.1, "while what you pick keeps it");
  const { colors: violet } = convert(
    made(["#e05040", "#40c060", "#d8b840", "#40a0e0", "#a050c0", "#40c0b8"], "#b090f0"),
  );
  assert.equal(violet.unread, "#b090f0");
});

// The extension's folder with these in it.
const extension = (ids) => {
  const folder = tempFolder("bearded-from-");
  for (const id of ids) writeFileSync(join(folder, `bearded-theme-${id}.json`), JSON.stringify(DARK));
  return folder;
};
const offline = () => Promise.reject(new Error("fetch failed"));
const TWO = [
  ["Bearded One", "one"],
  ["Bearded A & B", "a-&-b"],
];
const themesIn = (dir) =>
  readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();

test("they're made from the extension, and need neither it nor GitHub from then on", async () => {
  const to = join(tempFolder("bearded-"), "themes");
  const first = await put(to, { themes: TWO, folder: extension(["one", "a-&-b"]), ask: offline, by: "1" });
  assert.match(first.join("\n"), /^ {2}WRITE 2 Bearded themes/);
  assert.deepEqual(themesIn(to), ["Bearded A & B.json", "Bearded One.json"]);
  assert.match((await put(to, { themes: TWO, folder: "gone", ask: offline, by: "1" })).join("\n"), /^ {2}OK /);
  // Newer code and nowhere to read: the ones from before stay.
  const later = await put(to, { themes: TWO, folder: "gone", ask: offline, by: "2" });
  assert.equal(later.length, 1);
  assert.match(later[0], /^ {2}SKIP .*Any made before stay/);
  assert.equal(themesIn(to).length, 2);
});

test("with no extension they come from GitHub at one commit, and with neither it's one plain line", async () => {
  const asked = [],
    to = tempFolder("bearded-");
  const ask = async (url) => (asked.push(url), { ok: true, json: async () => DARK });
  await put(to, { themes: TWO, folder: "gone", ask });
  assert.equal(themesIn(to).length, 2);
  for (const url of asked)
    assert.match(
      url,
      /^https:\/\/raw\.githubusercontent\.com\/BeardedBear\/bearded-theme\/[0-9a-f]{40}\/themes\/bearded-theme-/,
    );
  assert.ok(asked.some((url) => url.endsWith("/bearded-theme-a-%26-b.json")));
  const none = tempFolder("bearded-"),
    said = await put(none, { themes: TWO, folder: "gone", ask: async () => ({ ok: false, status: 404 }) });
  assert.equal(said.length, 1);
  assert.match(said[0], /^ {2}SKIP {2}2 Bearded themes, .*GitHub didn't answer .*404/);
  assert.deepEqual(themesIn(none), []);
});

test("edited and personal files keep their picks when other themes leave", async () => {
  const home = tempFolder("bearded-"),
    to = join(home, "themes"),
    folder = extension(["one", "a-&-b"]);
  await put(to, {
    themes: [
      ["Will", "one"],
      ["Arc Reversed", "a-&-b"],
    ],
    folder,
    ask: offline,
  });
  writeFileSync(join(to, "Will.json"), "{}");
  writeFileSync(join(to, "Bearded Light.json"), "mine");
  const settings = join(home, "settings.json");
  const picked = JSON.stringify({ theme: { dark: "Will", light: "Bearded Light" } });
  writeFileSync(settings, picked);
  for (const side of ["dark", "light"]) writeFileSync(join(to, `tidy-${side}.json`), JSON.stringify(tidy));
  const lines = await put(to, { themes: [], folder, ask: offline, by: "1" });
  assert.equal(readFileSync(settings, "utf8"), picked);
  assert.match(lines.join("\n"), /SKIP .*Will.json/);
  assert.deepEqual(themesIn(to), ["Bearded Light.json", "Will.json", "tidy-dark.json", "tidy-light.json"]);
  assert.equal(readFileSync(join(to, "Will.json"), "utf8"), "{}");
  assert.equal(readFileSync(join(to, "Bearded Light.json"), "utf8"), "mine");
});

test("a theme file of your own is left alone, also by the same name, and one you changed", async () => {
  const to = tempFolder("bearded-"),
    folder = extension(["one", "a-&-b"]);
  writeFileSync(join(to, "Bearded One.json"), "{}");
  const said = await put(to, { themes: TWO, folder, ask: offline, by: "1" });
  assert.match(said.join("\n"), /SKIP {2}Bearded One: that theme file is your own/);
  assert.equal(readFileSync(join(to, "Bearded One.json"), "utf8"), "{}");
  writeFileSync(join(to, "Bearded A & B.json"), "{}");
  await put(to, { themes: TWO, folder, ask: offline, by: "2" });
  assert.equal(readFileSync(join(to, "Bearded A & B.json"), "utf8"), "{}");
});

test("a missing theme source retries a dropped download", async () => {
  const to = tempFolder("bearded-");
  let calls = 0;
  await put(to, {
    themes: TWO.slice(0, 1),
    folder: "gone",
    ask: async () => (++calls === 1 ? new Response(null, { status: 503 }) : Response.json(DARK)),
  });
  assert.equal(calls, 2);
  assert.deepEqual(themesIn(to), ["Bearded One.json"]);
});

test("a busy custom theme survives even when the lock clears before writing", async (t) => {
  const to = tempFolder("bearded-"),
    file = join(to, "Bearded One.json"),
    folder = extension(["one", "a-&-b"]),
    read = readFileSync;
  writeFileSync(file, "custom");
  let busy = 2;
  t.mock.method(fs, "readFileSync", (path, ...args) => {
    if (path === file && busy-- > 0) throw Object.assign(new Error("held"), { code: "EBUSY" });
    return read(path, ...args);
  });
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const said = await put(to, { themes: TWO, folder, ask: offline });
  assert.equal(read(file, "utf8"), "custom");
  assert.ok(existsSync(join(to, "Bearded A & B.json")));
  assert.match(said.join("\n"), /SKIP/);
  assert.deepEqual(Object.keys(JSON.parse(read(join(to, "bearded.made"), "utf8"))), ["Bearded A & B"]);
});

test("each name is a file name on every computer, and there once", () => {
  for (const [name] of BEARDED) assert.match(name, /^\w[\w &]+\w$/);
  assert.equal(new Set(BEARDED.flat()).size, 2 * BEARDED.length);
});

test("old picks move to the matching Tidy before cleanup, including the saved layout's original file", async () => {
  const home = tempFolder("bearded-"),
    to = join(home, "themes"),
    folder = extension(["one", "a-&-b"]),
    picks = join(home, "layouts", ".state", "tc.json");
  await put(to, {
    themes: [
      ["Will", "one"],
      ["Vivid Light", "a-&-b"],
    ],
    folder,
    ask: offline,
  });
  mkdirSync(join(home, "layouts", ".state"), { recursive: true });
  const settings = join(home, "settings.json"),
    layout = join(home, "layouts", "tc.json");
  writeFileSync(
    settings,
    JSON.stringify({ theme: "Vivid Light", title: "Will", layouts: { tc: { theme: "Arc Reversed" } } }),
  );
  writeFileSync(layout, JSON.stringify({ theme: "Will" }));
  writeFileSync(
    picks,
    JSON.stringify({
      theme: { light: "Bearded Light", dark: "OLED" },
      file: { theme: { dark: "Will", light: "mine" } },
    }),
  );
  const install = () => put(to, { themes: [], ask: offline });
  await install();
  assert.equal(themesIn(to).length, 2, "no replacement installed yet");
  for (const side of ["dark", "light"]) writeFileSync(join(to, `tidy-${side}.json`), JSON.stringify(tidy));
  await install();
  const read = (file) => JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(read(settings), { theme: "tidy-light", title: "Will", layouts: { tc: { theme: "tidy-dark" } } });
  assert.deepEqual(read(layout), { theme: "tidy-dark" });
  assert.deepEqual(read(picks), {
    theme: { light: "tidy-light", dark: "OLED" },
    file: { theme: { dark: "tidy-dark", light: "mine" } },
  });
  assert.deepEqual(themesIn(to), ["tidy-dark.json", "tidy-light.json"]);
  assert.match((await install()).join(), /^ +OK/);
});

test("the theme you use stays also while one of Herdr's files can't be read", async () => {
  const home = tempFolder("bearded-"),
    to = join(home, "themes"),
    folder = extension(["one", "a-&-b"]),
    state = join(home, "layouts", ".state");
  await put(to, { themes: [["Will", "one"]], folder, ask: offline });
  mkdirSync(join(state, "main.json"), { recursive: true }); // A folder, which no read gets through.
  writeFileSync(join(state, "tc.json"), JSON.stringify({ theme: { dark: "Will" } }));
  writeFileSync(join(to, "tidy-dark.json"), JSON.stringify(tidy));
  assert.match((await put(to, { themes: [], folder, ask: offline })).join(), /WARN/);
  assert.ok(existsSync(join(to, "Will.json")));
});

test("a note that's damaged is made again, and one theme is noted before the next is there", async () => {
  const folder = extension(["one", "a-&-b"]);
  for (const damaged of ['"x"', "5", "[]", "null", "{"]) {
    const to = tempFolder("bearded-");
    writeFileSync(join(to, "bearded.made"), damaged);
    await put(to, { themes: TWO, folder, ask: offline, by: "1" });
    assert.match((await put(to, { themes: TWO, folder, ask: offline, by: "1" })).join(), /^ {2}OK /, damaged);
  }
  const to = tempFolder("bearded-");
  let noted;
  const ask = async () => {
    while (!themesIn(to).length) await new Promise((next) => setImmediate(next));
    noted = JSON.parse(readFileSync(join(to, "bearded.made"), "utf8"));
    return { ok: false, status: 500 };
  };
  await put(to, { themes: TWO, folder: extension(["one"]), ask });
  assert.deepEqual(Object.keys(noted), ["Bearded One"]);
});

test("what went wrong is said as it is", async () => {
  const to = tempFolder("bearded-"),
    folder = extension(["one", "a-&-b"]);
  mkdirSync(join(to, "Bearded One.json"));
  const unwritten = (await put(to, { themes: TWO, folder, ask: offline })).join("\n");
  assert.match(unwritten, /couldn't be written/);
  assert.doesNotMatch(unwritten, /GitHub/);
  const odd = await put(tempFolder("bearded-"), {
    themes: TWO,
    folder: "gone",
    ask: async () => ({ ok: true, json: async () => ({}) }),
  });
  assert.match(odd.join("\n"), /isn't the kind of file/);
  assert.equal(odd.length, 1);
});

test("a broken settings file stops cleanup without printing its contents", async () => {
  const home = tempFolder("bearded-"),
    to = join(home, "themes");
  await put(to, { themes: [["Will", "one"]], folder: extension(["one"]), ask: offline });
  writeFileSync(join(home, "settings.json"), "private text");
  const lines = (await put(to, { themes: [], ask: offline })).join();
  assert.match(lines, /WARN.*settings.json/);
  assert.doesNotMatch(lines, /private text/);
  assert.ok(existsSync(join(to, "Will.json")));
});

test("every Tidy theme and every Bearded one is on the list of what's offered, and nothing else", () => {
  const tidy = readdirSync(new URL("./themes", import.meta.url))
    .filter((file) => file.startsWith("tidy-"))
    .map((file) => file.slice(0, -5));
  assert.deepEqual([...OUR_THEMES].sort(), [...tidy, ...BEARDED.map(([name]) => name)].sort());
});
