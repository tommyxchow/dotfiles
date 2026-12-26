// Checks our themes against the panel colors the installed Herdr reads.
//
//   run-js herdr-app/check-themes.mjs <app home> <app version> <theme.json>...
//
// Our themes set every panel color themselves, so a color Herdr adds or renames
// would otherwise fall back to Herdr's derived one without a sound. The list comes
// from theme()'s comment in <app home>/herdr.d.ts, which the app rewrites on every
// start. They also set a color for each role our mods ask for, which are the names
// in shared/look.js's ROLES. Prints one installer line per gap; install.sh shows them as they are.

import { readFileSync, existsSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OPTIONAL, ROLES } from "./shared/look.js";

const OURS = Object.keys(ROLES);

// background and selection are the terminal's and live at the top of a theme
// file, like ansi. foreground is both: the top one is terminal text, colors'
// one is panel text.
const TOP_LEVEL = new Set(["background", "selection"]);

export function documentedColors(dts) {
  const comment = dts.match(/\/\*\*\s*Every theme color by name:([\s\S]*?)\*\/\s*export function theme\(/);
  if (!comment) return null;
  const list = comment[1]
    .replace(/^\s*\*/gm, " ")
    .replace(/\([^)]*\)/g, "")
    .split(/\.(?:\s|$)/)[0];
  const names = list
    .split(/,|\band\b/)
    .map((name) => name.trim())
    .filter((name) => /^[a-z][a-z0-9_]*$/.test(name));
  return names.length ? names : null;
}

export function themeGaps(documented, extraKnown, theme, ours = OURS) {
  const set = Object.keys(theme.colors ?? {});
  const known = new Set([...documented, ...extraKnown, ...ours, ...OPTIONAL]);
  return {
    missing: documented.filter((name) => !TOP_LEVEL.has(name) && !set.includes(name)),
    unknown: set.filter((name) => !known.has(name)),
    unset: ours.filter((name) => !set.includes(name)),
  };
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function main([appHome, version, ...themeFiles]) {
  const dtsPath = join(appHome, "herdr.d.ts");
  const documented = existsSync(dtsPath) ? documentedColors(readFileSync(dtsPath, "utf8")) : null;
  if (!documented) {
    console.log(`  WARN  herdr-app themes not checked: no color list in theme()'s comment in ${dtsPath}`);
    return;
  }
  // herdr.d.ts leaves out ring, which Herdr's own shipped win98 theme sets, so
  // that theme's names count as known too.
  const shipped = join(appHome, "themes", "win98.json");
  const shippedTheme = existsSync(shipped) ? readJson(shipped) : null;
  const extraKnown = Object.keys(shippedTheme?.colors ?? {});
  let gaps = 0;
  for (const file of themeFiles) {
    const name = basename(file);
    const theme = readJson(file);
    if (!theme) {
      console.log(`  WARN  herdr-app theme ${name} is not valid JSON`);
      gaps++;
      continue;
    }
    const { missing, unknown, unset } = themeGaps(documented, extraKnown, theme);
    for (const color of missing)
      console.log(
        `  WARN  herdr-app theme ${name} has no colors.${color}, which Herdr ${version} reads; it falls back to Herdr's derived color`,
      );
    for (const color of unknown)
      console.log(
        `  WARN  herdr-app theme ${name} sets colors.${color}, which Herdr ${version} doesn't list in herdr.d.ts and our mods don't ask for; it was renamed or dropped`,
      );
    for (const role of unset)
      console.log(
        `  WARN  herdr-app theme ${name} has no colors.${role}, which our mods ask for; they use the nearest color Herdr has`,
      );
    gaps += missing.length + unknown.length + unset.length;
  }
  if (!gaps)
    console.log(`  OK    herdr-app themes set each panel color Herdr ${version} lists and each one our mods ask for`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  main(process.argv.slice(2));
