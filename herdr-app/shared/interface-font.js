// A native Settings change redraws the window. Read the family once in that
// draw, including for a label that has to leave the code or serif around it.
import { div } from "gpui-kit";
import { checking, notify, settings } from "herdr";
import { MEASURE_EM, UI_FONT } from "./look.js";
import { codeFont, installedFamily, monoFont } from "./code-font.js";
import { onceADraw, usesNote } from "./one-read.js";
import { wakeReaders } from "./lists.js";
import { useWidths } from "./lines.js";

export function uiFont() {
  return onceADraw(uiFont, () => installedFamily(onceADraw(settings, settings).ui_font_family, UI_FONT));
}

// Only the sidebar's top row measures. All panels share the same script engine,
// but each copy of lines.js keeps its own breaks for the current family.
const measured = (globalThis.tcFontWidths ??= new Map());
const letters = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const changed = "font widths";
function families() {
  const { font_weight: weight, zoom = 1 } = onceADraw(settings, settings),
    mono = monoFont();
  return { sans: uiFont(), mono, key: mono && `${mono}|${weight ?? 400}`, zoom };
}
export function useFonts() {
  const { sans, key } = families();
  if (sans !== UI_FONT && !measured.has(sans)) usesNote(changed);
  useWidths(measured.get(sans), measured.get(key)?.get("M"));
}

let warned;
export function measureFonts() {
  if (checking()) return [];
  const { sans, mono, key, zoom } = families();
  const { ui_font_family, font_family } = onceADraw(settings, settings);
  const warning = [
    ui_font_family && sans !== ui_font_family && `Can't find ${ui_font_family}. Using Allo for labels.`,
    font_family && mono !== font_family && `Can't find ${font_family}. Using ${mono} for code.`,
  ]
    .filter(Boolean)
    .join(" ");
  if (warning !== warned) {
    warned = warning;
    if (warning) notify({ title: warning, level: "info" });
  }
  const measure = (id, family, chars) => {
    if (!family || measured.has(id)) return [];
    const widths = new Map(),
      apply = chars === letters ? (el) => el.font_family(family) : codeFont();
    return chars.map((c) =>
      div()
        .id(`measure-${id}-${c.codePointAt(0)}`)
        .absolute()
        .left(-10000)
        .opacity(0)
        .map(apply)
        .text_size(MEASURE_EM)
        .whitespace_nowrap()
        .child(c === " " ? "\u00a0" : c)
        .on_size_change(({ width }, cx) => {
          if (width <= 0 || measured.has(id)) return;
          // Leave the same few percent for a heavier weight as in the Allo table.
          widths.set(c, (width / (MEASURE_EM * zoom)) * (chars === letters ? 1.045 : 1));
          if (widths.size !== chars.length) return;
          if (chars === letters) widths.set("\u00a0", widths.get(" "));
          measured.set(id, widths);
          wakeReaders(changed);
          cx.notify();
        }),
    );
  };
  return [...(sans === UI_FONT ? [] : measure(sans, sans, letters)), ...measure(key, mono, ["M"])];
}
