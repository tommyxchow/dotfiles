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
import { fileURLToPath } from "node:url";
import { BEARDED, OUR_THEMES } from "./shared/bearded.js";
import { isDark } from "./shared/look.js";

const here = dirname(fileURLToPath(import.meta.url));
const plain = (name) => name.trim().toLowerCase().replaceAll(/\s+/g, "-");
// Its name as Herdr has it, or nothing when none of ours is called that.
export const themeNamed = (name) => OUR_THEMES.find((one) => plain(one) === plain(name));
// The name as a file's.
export const slugOf = (name) => plain(name).replaceAll("&", "and");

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
