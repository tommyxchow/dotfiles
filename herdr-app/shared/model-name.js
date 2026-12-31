// What an agent runs, in plain words and always in one order: its model, its effort and its program, like "GPT-6.3 Astra", "high" and "OpenCode".
// The model comes from the labels the dotfiles status line and the OpenCode plugin publish. What isn't known is left out.

const word = (one) => (/^[a-z]/.test(one) ? one[0].toUpperCase() + one.slice(1) : one);
// By its maker's own name, whole: "Opus 5.6" and "claude-opus-5-6" are "Claude Opus 5.6", "gpt-6.3-astra" is "GPT-6.3 Astra" and "vendor/kimi-k3" "Kimi K3".
const CLAUDE = /^(?=(?:opus|sonnet|haiku|fable|mythos)\b)/i;
export function modelName(raw) {
  const id = raw?.trim().split("/").at(-1);
  if (!id || /\s|[A-Z]/.test(id)) return id?.replace(CLAUDE, "Claude ") || null;
  const [, version, rest] = /^gpt-([^-]+)(?:-(.+))?$/.exec(id) ?? [];
  if (version) return [`GPT-${version}`, ...(rest?.split("-").map(word) ?? [])].join(" ");
  return id
    .replace(CLAUDE, "claude-")
    .replace(/-\d{8}$/, "") // The day it came out.
    .replace(/(?<=-\d+)-(?=\d+(?:-|$))/, ".")
    .split("-")
    .map(word)
    .join(" ");
}
export const runsOn = ({ model, effort, program }) =>
  model || effort || program ? { model: modelName(model), effort: effort || null, program: program || null } : null;
// Whose it is, as the icon Herdr has of that company's own program, or null for one with none.
export const makerIcon = (name) =>
  /^Claude /.test(name ?? "")
    ? { icon: "icons/claude.svg" }
    : /^GPT-/.test(name ?? "")
      ? { icon: "icons/codex.svg" }
      : null;
