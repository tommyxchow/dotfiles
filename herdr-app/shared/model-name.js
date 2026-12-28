// What an agent runs, in plain words and always in one order: its model, its effort and its program, like "GPT-6.3 Astra · high · OpenCode".
// The model comes from the labels the dotfiles status line and the OpenCode plugin publish. What isn't known is left out.

const word = (one) => (/^[a-z]/.test(one) ? one[0].toUpperCase() + one.slice(1) : one);
// "Opus 5.6" as it is, and an id in words: "gpt-6.3-astra" is "GPT-6.3 Astra", "claude-opus-5-6" "Opus 5.6" and "vendor/kimi-k3" "Kimi K3".
export function modelName(raw) {
  const id = raw?.trim().split("/").at(-1);
  if (!id || /\s|[A-Z]/.test(id)) return id || null;
  const [, version, rest] = /^gpt-([^-]+)(?:-(.+))?$/.exec(id) ?? [];
  if (version) return [`GPT-${version}`, ...(rest?.split("-").map(word) ?? [])].join(" ");
  return id
    .replace(/^claude-/, "")
    .replace(/-\d{8}$/, "") // The day it came out.
    .replace(/(?<=-\d+)-(?=\d+(?:-|$))/, ".")
    .split("-")
    .map(word)
    .join(" ");
}
export const runsOn = ({ model, effort, program }) =>
  [modelName(model), effort, program].filter(Boolean).join(" · ") || null;
