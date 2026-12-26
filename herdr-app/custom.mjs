// Reads a copy's own `herdr-app/custom.js`, which this repo never has, so a sync has nothing to clash with. docs/mods.md,
// "Customizing", says what it can hold.
//
//   run-js herdr-app/custom.mjs <path to custom.js>
//
// Prints what takes the place of shared/custom.js: only what was understood, written out again, so no mistake in the file can
// stop a panel. What's wrong goes to stderr, a line each, and with a file that can't be read at all it exits 1.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The names `hide` takes, as the sidebar's sections and Home's are called in the code (custom.test.mjs holds them to it).
// What needs you and the agents always show.
export const HIDES = {
  sidebar: ["reviews", "prs", "pushes", "folder", "activity"],
  home: [
    // As they're called in SECTIONS of tc-docs/home-page.js.
    "asked",
    "reviews",
    "loose",
    "wrong",
    "repos",
    "commits",
  ],
};
// Each is the theme's own color behind a kind's word, and the bright one for the word. Red means it needs you, and pink looks the same at this size. Blue is unread.
const COLORS = {
  lime: [
    ["ansi2", "ansi3"],
    ["ansi10", "ansi11"],
  ],
  green: ["ansi2", "ansi10"],
  yellow: ["ansi3", "ansi11"],
  purple: ["ansi5", "ansi13"],
  teal: ["ansi6", "ansi14"],
  gray: ["muted", "muted"],
};
const HEIGHT = 160;

const isRecord = (it) => it !== null && typeof it === "object" && !Array.isArray(it) && !(it instanceof RegExp);
const isWord = (it) => typeof it === "string" && it.trim() !== "";
const list = (names) => names.join(", ");

// { custom, problems }: what can be used of what the file gave, and a line for each thing that can't. `hasPanel` says whether
// a mod has a folder.
export function understood(given, hasPanel) {
  const custom = { kinds: [], hide: { sidebar: [], home: [] }, panels: [] },
    problems = [];
  const wrong = (says) => {
    problems.push(says);
  };
  const only = (it, names, where) => {
    for (const name of Object.keys(it))
      if (!names.includes(name)) wrong(`${where} has no "${name}"; it takes ${list(names)}`);
  };
  const each = (name, take) => {
    const all = given[name] ?? [];
    if (!Array.isArray(all)) return wrong(`${name} has to be a list, in [ ]`);
    all.forEach((one, i) => {
      const where = `${name}, number ${i + 1}`;
      if (isRecord(one)) take(one, where);
      else wrong(`${where} has to be in { }`);
    });
  };
  if (!isRecord(given)) return { custom, problems: ["it has to start with: export default {"] };
  only(given, Object.keys(custom), "custom.js");

  each("kinds", (kind, where) => {
    const { name, many = `${name}s`, color = "lime", when } = kind;
    only(kind, ["name", "many", "color", "when"], where);
    if (!isWord(name) || !isWord(many)) return wrong(`${where} needs a name, like "Runbook"`);
    if (!(when instanceof RegExp)) return wrong(`${name} needs a when, like /runbook/i`);
    if (!Object.hasOwn(COLORS, color))
      return wrong(`${name} can't be ${JSON.stringify(color)}; the colors are ${list(Object.keys(COLORS))}`);
    const [plain, ink] = COLORS[color];
    // With a g or a y it would go on from where the last doc's match ended.
    custom.kinds.push({
      id: `own-${name.toLowerCase()}`,
      one: name,
      many,
      color: plain,
      ink,
      when: new RegExp(when.source, when.flags.replace(/[gy]/g, "")),
    });
  });

  const hide = given.hide ?? {};
  if (!isRecord(hide)) wrong("hide has to be in { }, with sidebar and home");
  else {
    only(hide, Object.keys(HIDES), "hide");
    for (const [place, names] of Object.entries(HIDES)) {
      const asked = hide[place] ?? [];
      if (!Array.isArray(asked)) {
        wrong(`hide.${place} has to be a list, in [ ]`);
        continue;
      }
      for (const name of asked)
        if (names.includes(name)) custom.hide[place].push(name);
        else wrong(`hide.${place} has no ${JSON.stringify(name)}; it takes ${list(names)}`);
    }
  }

  each("panels", (panel, where) => {
    const { mod, at = "bottom", height = HEIGHT } = panel;
    only(panel, ["mod", "at", "height"], where);
    if (typeof mod !== "string" || !/^[a-z][a-z0-9-]*$/.test(mod))
      return wrong(`${where} needs a mod, the name of its folder, like "my-queue"`);
    if (!hasPanel(mod)) return wrong(`${mod} has no herdr-app/mods/${mod}/mod.json`);
    if (custom.panels.some((one) => one.mod === mod)) return wrong(`${mod} is in panels twice`);
    if (!["top", "bottom"].includes(at)) return wrong(`${mod} can be at "top" or "bottom", not ${JSON.stringify(at)}`);
    if (!Number.isInteger(height) || height < 1)
      return wrong(`${mod} needs a whole number for its height, like ${HEIGHT}`);
    custom.panels.push({ mod, at, height });
  });
  return { custom, problems };
}

// As source, since a pattern isn't in JSON.
const written = (it) =>
  it instanceof RegExp
    ? String(it)
    : Array.isArray(it)
      ? `[${it.map(written).join(", ")}]`
      : isRecord(it)
        ? `{ ${Object.entries(it)
            .map(([key, one]) => `${key}: ${written(one)}`)
            .join(", ")} }`
        : JSON.stringify(it);
export const source = (custom) =>
  `// Written by the installer from herdr-app/custom.js, so change it there.\nexport const CUSTOM = ${written(custom)};\n`;

// What the file exports, read out of its text, since Node would take a .js with a mistake in it for the older kind of module.
export async function given(text) {
  try {
    return (await import(`data:text/javascript,${encodeURIComponent(text)}`)).default;
  } catch (error) {
    // Bun says which line by itself, once or for each thing wrong with it. In Node only its own check does.
    const first = error.errors?.[0] ?? error,
      line =
        first.position?.line ??
        (error instanceof SyntaxError &&
          /^\[stdin\]:(\d+)/m.exec(
            spawnSync(process.execPath, [...process.execArgv, "--input-type=module", "--check", "-"], {
              input: text,
              encoding: "utf8",
            }).stderr,
          )?.[1]);
    throw new Error(`${line ? `line ${line}: ` : ""}${first.message.replace(/data:\S+/g, "custom.js")}`);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const path = process.argv[2];
  if (!path) {
    console.error("usage: run-js custom.mjs <path to custom.js>");
    process.exit(2);
  }
  console.log = console.error; // What the file prints would land in the middle of what this writes.
  let it;
  try {
    it = await given(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(`${error.message}. None of it is used until that's fixed`);
    process.exit(1);
  }
  const { custom, problems } = understood(it, (mod) => existsSync(join(dirname(path), "mods", mod, "mod.json")));
  for (const problem of problems) console.error(problem);
  process.stdout.write(source(custom));
}
