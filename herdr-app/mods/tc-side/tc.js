// tc's own helpers for the spaces and agents lists: the PR badge's colors and words.
// Not part of Herdr's sheet-side.

import { appHome } from "herdr";

// The dotfiles badge script, linked into this folder by the dotfiles installer, so the
// spaces list and the pipeline count lines the same way.
export const badgeScript = () => `${appHome()}/mods/tc-side/badge.mjs`;

// A badge's colors: red for a failed or cancelled check or requested changes, orange while
// checks run, green once approved.
export function badgeColor(t, text) {
  if (/✗|⊘|changes/.test(text)) return t.error;
  if (text.includes("◌")) return t.working_words;
  if (text.includes("approved")) return t.finished;
  // Merged and closed are history, so they fade; an open PR or a CI result reads
  // a step brighter.
  if (/merged|closed/.test(text)) return t.dim;
  return t.muted;
}

// The badge in words for its tooltip: "#12 approved ✓" reads "Pull request #12:
// approved, CI passed", and "CI ✗" reads "Default branch: CI failed".
export function badgeTip(text) {
  const ci = {
    "✓": "CI passed",
    "✗": "CI failed",
    "◌": "CI running",
    "⊘": "CI cancelled",
    "–": "GitHub had no machine for CI",
  }[text.match(/[✓✗◌⊘–]/u)?.[0]];
  if (text.startsWith("CI")) return `Default branch: ${ci ?? "no CI"}`;
  const [, number, state] = text.match(/^#(\d+)(?: (\w+))?/) ?? [];
  if (!number) return text;
  const words = { changes: "changes requested", rereview: "waiting on re-review" }[state] ?? state;
  return [`Pull request #${number}`, [words, ci].filter(Boolean).join(", ")].filter(Boolean).join(": ");
}

// Each distinct problem is logged once, not on every refresh.
const warned = new Set();
export function warn(what, err) {
  const line = `tc-side: ${what}: ${err}`;
  if (!warned.has(line)) console.log(line);
  warned.add(line);
  return null;
}
