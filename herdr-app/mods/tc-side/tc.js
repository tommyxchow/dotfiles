// tc's own helpers for the spaces and agents lists: the PR badge's colors and words.
// Not part of Herdr's sheet-side.

// The dotfiles badge script, linked into this folder by the dotfiles installer, so the
// spaces list and the pipeline count lines the same way.
export const BADGE = "tc-side/badge.mjs"; // For shared/where.js to start.

// A badge's colors: red for requested changes, which need you, orange for a failed or cancelled check, as all that
// went wrong has, amber while checks run, green once approved.
export function badgeColor(t, text) {
  if (text.includes("changes")) return t.error;
  if (/✗|⊘/.test(text)) return t.wrong;
  if (text.includes("◌")) return t.working_words;
  if (text.includes("approved")) return t.finished;
  // Merged and closed are history, so they fade; an open PR or a CI result reads
  // a step brighter.
  if (/merged|closed/.test(text)) return t.dim;
  return t.muted;
}

// The badge in words for its tooltip: "#12 approved ✓" is pull request #12, with its review approved and CI passed, and
// "CI ✗" is the default branch's.
export function badgeTip(t, text) {
  const [ci, color, icon] =
    {
      "✓": ["passed", t.finished_words, "check-bold"],
      "✗": ["failed", t.wrong, "circle-x"],
      "◌": ["running", t.working_words, "circle-dashed"],
      "⊘": ["cancelled", t.wrong, "circle-slash"],
      "–": ["GitHub had no machine for it", null],
    }[text.match(/[✓✗◌⊘–]/u)?.[0]] ?? [];
  const signed = (name) => name && `mods/tc-side/${name}.svg`,
    run = ci && { label: "CI", value: ci, color, icon: signed(icon) };
  if (text.startsWith("CI")) return { title: "Default branch", rows: [run || { label: "CI", value: "none" }] };
  const [, number, state] = text.match(/^#(\d+)(?: (\w+))?/) ?? [];
  if (!number) return text;
  const review = {
    approved: { value: "approved", color: t.finished_words, icon: signed("check-bold") },
    changes: { value: "changes requested", color: t.error_words, icon: signed("triangle-alert") },
    rereview: { value: "waiting for another look", icon: signed("clock") },
  }[state];
  return {
    title: `Pull request #${number}${state && !review ? ` ${state}` : ""}`,
    rows: [review && { label: "Review", ...review }, run].filter(Boolean),
  };
}

// Each distinct problem is logged once, not on every refresh.
const warned = new Set();
export function warn(what, err) {
  const line = `tc-side: ${what}: ${err}`;
  if (!warned.has(line)) console.log(line);
  warned.add(line);
  return null;
}
