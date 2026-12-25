// How a key binding reads: "Ctrl ⇧ T" on Windows, "⌃⇧T" on macOS. The writing out is Herdr's (its menu.js), under the
// Apache License 2.0 (herdr-app/LICENSE).

import { keys, window } from "herdr";
import { HERDRS, SEARCH } from "./search.js";

export const formatShortcut = (keys, mac) =>
  strokesOf(keys, mac)
    .map((stroke) => stroke.join(mac ? "" : " "))
    .join(", ");
// The same as a list of strokes, each a list of its keys.
function strokesOf(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"],
    ["alt", "alt"],
    ["shift", "shift"],
    ["fn", "function"],
    ["cmd", "platform"],
    ["super", "platform"],
    ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([
    ...Object.entries(labels),
    ["escape", "Esc"],
    ["pageup", "Page Up"],
    ["pagedown", "Page Down"],
  ]);
  const lowerAscii = (text) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());

  return (keys ?? "")
    .split(/\p{White_Space}+/u)
    .filter(Boolean)
    .map((stroke) => {
      const parts = stroke.split("-");
      const held = new Set();
      let key;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const lower = lowerAscii(part);
        const mod = modifier.get(lower);
        if (mod) {
          held.add(mod);
        } else if (i === parts.length - 1) {
          if (/^[A-Z]$/.test(part)) held.add("shift");
          key = lower;
        } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
          key = "-";
          break;
        } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
          key = part;
          i++;
        } else {
          return [stroke];
        }
      }
      // A modifier-only stroke presses the first held key in GPUI's priority order.
      if (key === undefined) {
        key = ["shift", "control", "alt", "platform", "function"].find((mod) => held.has(mod));
        if (key === undefined) return [stroke];
        held.delete(key);
      }
      const first = [...key][0] ?? "";
      const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
      return [
        ...Object.keys(labels)
          .filter((mod) => held.has(mod))
          .map((mod) => labels[mod]),
        label,
      ];
    });
}

// A press that leaves what you're on open, as one on a link does in a browser. On a Mac, Ctrl and a click is a right click.
export const isKept = (e) => Boolean(window()?.platform === "macos" ? e?.modifiers?.platform : e?.modifiers?.control);
export const keepKey = () => (window()?.platform === "macos" ? "⌘-click" : "Ctrl+click");
// How the find key reads in a tooltip or a menu, for the pages that listen for it themselves.
export const findKey = () => (window()?.platform === "macos" ? "⌘F" : "Ctrl+F");
export const findKeys = () => (window()?.platform === "macos" ? ["⌘", "F"] : ["Ctrl", "F"]);

// The key that sends what a page holds.
export const sendKeys = () => (window()?.platform === "macos" ? ["⌘", "Enter"] : ["Ctrl", "Enter"]);

// The keys for a command, or "" with none. A binding can name its first argument too, as `pane.split:right` does.
export const shortcutFor = (name, value) => formatShortcut(boundTo(name, value), window()?.platform === "macos");
const boundTo = (name, value) =>
  bindings().find((one) => one.section === "global" && (one.action === name || one.action === `${name}:${value}`))
    ?.keys;
// Herdr copies all its bindings each time it's asked, about half a millisecond, and a row of tabs asks on every draw. So they're
// asked for once in a few seconds, and a key that was just changed shows by then.
const FRESH = 5000;
let bound = null,
  asked = 0;
function bindings() {
  if (!bound || Math.abs(Date.now() - asked) > FRESH) {
    bound = keys();
    asked = Date.now();
  }
  return bound;
}

// The same as a list of keys, for a tooltip's caps (tip-face.js). A binding of two strokes has none, since its caps would read as one.
export function keysFor(name, value) {
  const [stroke, more] = strokesOf(boundTo(name, value), window()?.platform === "macos");
  return more || !stroke ? [] : stroke;
}

// What search says it is, with its keys. Until the installer has pointed the shortcut at our search it opens Herdr's list, and
// is still the one to show.
export function searchTip() {
  const ours = boundTo(SEARCH.name, SEARCH.args.name);
  return { title: "Search or run", keys: ours ? keysFor(SEARCH.name, SEARCH.args.name) : keysFor(HERDRS.name) };
}
