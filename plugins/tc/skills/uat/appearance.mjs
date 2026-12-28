import { existsSync } from "node:fs";

// The marketplace ships tc alone. Use system fonts and a plain palette there, and Herdr's own look in dotfiles.
export const hasHerdr = existsSync(new URL("../../../../herdr-app/pick-theme.mjs", import.meta.url));
const sizes = { small: 12, ui: 13, lead: 14, body: 16, feature: 20, shortTitle: 24, title: 30 };
const night = { background: "#181818", foreground: "#eeeeee", rule: "#555555", corner: 8 };
export const { UI_FONT, annotation, lookOf, typeSize, chartSize } = hasHerdr
  ? await import("../../../../herdr-app/shared/look.js")
  : { UI_FONT: "system-ui", annotation: "#9055ee", lookOf: (t) => t, typeSize: sizes };
export const { FONTS, fontCss, fontSource, pageTheme, pageCss } = hasHerdr
  ? await import("../../../../herdr-app/pick-theme.mjs")
  : { fontCss: () => "", fontSource: () => "", pageTheme: () => night, pageCss: plainCss };

function plainCss() {
  return `:root{color-scheme:dark;--font:system-ui,sans-serif;--mono:monospace;
    ${Object.entries(sizes)
      .map(([key, n]) => `--${key}:${n}px`)
      .join(";")};
    --corner:${night.corner}px;--box:12px;--inset:4px;--chip:4px;--mark:${annotation};--markInk:white;
    --page:light-dark(white,${night.background});--ink:light-dark(#181818,${night.foreground});
    --dim:light-dark(#555,#bbb);--muted:var(--dim);--soft:var(--dim);
    --edge:light-dark(#ccc,${night.rule});--bar:var(--edge);--grid:var(--edge);
    --card:light-dark(#f4f4f4,#282828);--group:var(--card);--press:var(--edge);
    --main:light-dark(#1854a0,#91beff);--mainOn:var(--page);
    --new:light-dark(#166431,#82da93);--newFill:light-dark(#def5df,#173322);--gone:light-dark(#a52020,#ff9191)}
    :root[data-theme=light],.view.light{color-scheme:light}
    :root[data-theme=dark],.view.dark{color-scheme:dark}`;
}
