// tc's own helpers for the spaces and agents lists: the PR badge's colors and words.
// Not part of Herdr's sheet-side.

import { appHome } from "herdr";
import { amberText } from "./shared/status.js";

// The dotfiles badge script, linked into this folder by the dotfiles installer, so the
// spaces list and the pipeline count lines the same way.
export const badgeScript = () => `${appHome()}/mods/tc-side/badge.mjs`;

// Amber as words: the theme's brighter amber, which is its darker one in light mode, where
// the plain amber has 3:1 contrast on the sidebar and this has 4.3:1. Marks keep the plain one.
export { amberText };

// A badge's colors: red for a failed or cancelled check or requested changes, orange while
// checks run, green once approved.
export function badgeColor(t, text) {
  if (/✗|⊘|changes/.test(text)) return t.ansi1;
  if (text.includes("◌")) return amberText(t);
  if (text.includes("approved")) return t.ansi2;
  // Merged and closed are history, so they fade; an open PR or a CI result reads
  // a step brighter.
  if (/merged|closed/.test(text)) return t.dim;
  return t.muted;
}

// The badge in words for its tooltip: "#12 approved ✓" reads "Pull request #12:
// approved, CI passed", and "CI ✗" reads "Default branch: CI failed".
export function badgeTip(text) {
  const ci = { "✓": "CI passed", "✗": "CI failed", "◌": "CI running", "⊘": "CI cancelled" }[text.match(/[✓✗◌⊘]/u)?.[0]];
  if (text.startsWith("CI")) return `Default branch: ${ci ?? "no CI"}`;
  const [, number, state] = text.match(/^#(\d+) (\w+)/) ?? [];
  if (!number) return text;
  const words = state === "changes" ? "changes requested" : state;
  return `Pull request #${number}: ${[words, ci].filter(Boolean).join(", ")}`;
}

// Each distinct problem is logged once, not on every refresh.
const warned = new Set();
export function warn(what, err) {
  const line = `tc-side: ${what}: ${err}`;
  if (!warned.has(line)) console.log(line);
  warned.add(line);
  return null;
}
