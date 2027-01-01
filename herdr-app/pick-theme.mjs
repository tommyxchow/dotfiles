// Puts one of our themes on a private window by its name, for win.mjs, photos.sh and the Kitchen sink, which start in Tidy whatever is
// picked in the real one (try.sh), so two sessions' pictures are of the same thing:
//
//   node herdr-app/pick-theme.mjs <the window's app home> "Monokai Black"
//
// `monokai-black` does too, in any capitals. It turns the window dark or light, as the theme is. A Bearded one is made first, by this
// checkout's bearded.mjs, so a change there shows.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { BEARDED, OUR_THEMES } from "./shared/bearded.js";
import {
  THEME,
  UI_FOLDER,
  UI_FONT,
  annotation,
  dress,
  headlineLine,
  inkOn,
  isDark,
  lookOf,
  mix,
  nested,
  tallAt,
  typeSize,
} from "./shared/look.js";

const here = dirname(fileURLToPath(import.meta.url));
const plain = (name) => name.trim().toLowerCase().replaceAll(/\s+/g, "-");
// Its name as Herdr has it, or nothing when none of ours is called that.
export const themeNamed = (name) => OUR_THEMES.find((one) => plain(one) === plain(name));
// The name as a file's.
export const slugOf = (name) => plain(name).replaceAll("&", "and");

// Standalone pages have no Herdr host. Give dress() the same roles the host supplies, including
// the UI foreground (the top-level foreground is the terminal's). Never depend on a local install.
export function pageTheme(side, name = THEME[side], home) {
  for (const dir of [home && join(home, "themes"), join(here, "themes")]) {
    if (!dir) continue;
    try {
      const { background, colors, ansi } = JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
      return dress({ background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors });
    } catch {
      // Not in this folder, or it's one of Herdr's own, which has no file.
    }
  }
  return pageTheme(side);
}

export const FONTS = join(here, "../fonts", UI_FOLDER);
// A file page can't load a sibling font. Embed only the weights the page uses, or fall back as one family.
const weightsByName = { Regular: 400, Medium: 500, SemiBold: 600, Bold: 700 };
export function fontSource(name, dir = FONTS) {
  const file = join(dir, `${UI_FONT.replaceAll(" ", "")}-${name}.ttf`);
  return existsSync(file) ? `url(data:font/ttf;base64,${readFileSync(file).toString("base64")})` : "";
}
export function fontCss(dir = FONTS, weights = Object.values(weightsByName)) {
  const files = Object.entries(weightsByName)
    .filter(([, weight]) => weights.includes(weight))
    .map(([name, weight]) => [fontSource(name, dir), weight]);
  if (files.some(([source]) => !source)) return "";
  return files
    .map(([source, weight]) => `@font-face{font-family:"${UI_FONT}";font-weight:${weight};src:${source}}`)
    .join("\n");
}

// Keep the names old picture specs use. The same rules also work in a phone's automatic color scheme.
function palette(t) {
  const look = lookOf(t);
  return {
    page: t.background,
    ink: t.foreground,
    dim: inkOn(t, look.faint, look.card),
    edge: look.rule,
    card: look.card,
    press: look.cardPress,
    group: look.lane.fill,
    soft: t.dim,
    muted: t.muted,
    grid: look.over,
    main: inkOn(t, t.link, look.card),
    mainOn: t.background,
    // Quiet words on a fill as strong as a rule, like a step's number.
    onRule: inkOn(t, look.faint, look.rule),
    bar: look.rule,
    new: inkOn(t, t.finished_words, look.card),
    newFill: mix(t.background, t.finished, 0.1),
    gone: inkOn(t, t.error_words, look.card),
  };
}

// Reports are also opened away from this computer. Keep the embedded family
// after the local choice. A family name goes into an inline HTML style element.
function family(name, fallback) {
  const use = typeof name === "string" && name !== fallback && /^[\p{L}\p{N} ._()-]+$/u.test(name) && name.trim();
  return use ? `"${name}","${fallback}"` : `"${fallback}"`;
}
export const appHome = () => process.env.HERDR_APP_HOME ?? join(homedir(), ".config/herdr-app");
// One of the app's own files, or nothing: no Herdr here, or it's being saved.
export function fromApp(home, ...name) {
  try {
    return JSON.parse(readFileSync(join(home, ...name), "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return undefined;
  }
}
// The theme picked for each side in the layout that's up, as `app.theme` keeps it.
export function pickedThemes(home = appHome()) {
  const layout = fromApp(home, "shared.json")?.layout ?? "main",
    kept = fromApp(home, "layouts", ".state", `${layout}.json`);
  const named = (side) => {
    const name = kept?.theme?.[side] ?? kept?.file?.theme?.[side];
    return typeof name === "string" && !/[/\\]/.test(name) ? name : THEME[side];
  };
  return { light: named("light"), dark: named("dark") };
}
// Tidy unless `themes` names others, so a picture made on any computer looks the same.
export function pageCss(home = appHome(), themes = THEME) {
  const picked = fromApp(home, "settings.json");
  const dark = pageTheme("dark", themes.dark, home),
    light = pageTheme("light", themes.light, home),
    { corner, box } = lookOf(dark),
    day = palette(light),
    colors = Object.entries(palette(dark)).map(([key, value]) => `--${key}:light-dark(${day[key]},${value})`),
    sizes = Object.entries(typeSize)
      .filter(([, n]) => typeof n === "number")
      .map(([key, n]) => `--${key}:${n}px`),
    // Keep iOS Dynamic Type: scale relative to the phone's reading size.
    phone = ["lead", "summary", "body", "intro", "storyNarrow", "heading"].map(
      (key) => `--phone-${key}:${typeSize[key] / typeSize.intro}rem`,
    ),
    // One line height for each size, in whole pixels: Herdr's own at the phone's usual size, and rounded at any other.
    // Titles go by its ratio for a headline.
    tall = ["lead", "summary", "body", "intro", "storyNarrow", "heading"].map((key) => {
      const size = typeSize[key],
        px = size > typeSize.intro ? Math.round(size * headlineLine) : Number.parseInt(tallAt(size), 10);
      return `--tall-${key}:round(${(px / typeSize.intro).toFixed(4)}rem,1px)`;
    });
  return `:root{color-scheme:dark;--font:${family(picked?.ui_font, UI_FONT)},system-ui,sans-serif;--mono:${family(picked?.font, "JetBrains Mono")},Menlo,Consolas,monospace;
    --corner:${corner}px;--box:${box}px;--inset:${nested(box, 8)}px;--chip:${nested(corner, 4)}px;
    --mark:${annotation};--markInk:${dark.background};
    ${sizes.join(";")};${phone.join(";")};${tall.join(";")};${colors.join(";")}}
    :root[data-theme=light],.view.light{color-scheme:light}
    :root[data-theme=dark],.view.dark{color-scheme:dark}`;
}

export function pickTheme(home, name, program = [process.env.HERDR_APP || "herdr-app"]) {
  const theme = themeNamed(name);
  if (!theme) throw new Error(`no theme of ours is called ${name}, only ${OUR_THEMES.join(", ")}`);
  if (!home) throw new Error("it needs the private window's app home"); // With none, Herdr's own command means the real window.
  const file = join(home, "themes", `${theme}.json`);
  if (BEARDED.some(([one]) => one === theme)) {
    const said = execFileSync(process.execPath, [join(here, "bearded.mjs"), join(home, "themes")], {
      encoding: "utf8",
      windowsHide: true,
    });
    if (!existsSync(file)) throw new Error(`${theme} couldn't be made: ${said.trim()}`);
  }
  const side = isDark(JSON.parse(readFileSync(file, "utf8"))) ? "dark" : "light",
    settings = join(home, "settings.json"),
    was = JSON.parse(readFileSync(settings, "utf8"));
  // This is the half of its own lightness, so the window has to be that way too.
  execFileSync(program[0], [...program.slice(1), "do", "app.theme", "--name", theme], {
    env: { ...process.env, HERDR_APP_HOME: home },
    encoding: "utf8",
    windowsHide: true,
    stdio: "pipe",
  });
  if (was.appearance !== side) writeFileSync(settings, JSON.stringify({ ...was, appearance: side }, null, 2));
  return side;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [home, ...name] = process.argv.slice(2);
  try {
    console.log(pickTheme(home, name.join(" ")));
  } catch (error) {
    console.error(`pick-theme.mjs: ${String(error.stderr || error.message).trim()}`);
    process.exitCode = 1;
  }
}
