// How tc names an agent from its terminal's title, so tc-side's agents list and the
// panels' session chips call a session the same thing.

// Keep the same title rules as the shipped Agents list.
const clean = s => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

// The terminal's title when it names the work, like Claude Code's own session title;
// null when it only repeats the program, its terminal's address, a path, or user@host.
// An OpenCode title drops OpenCode's leading "OC | ", since its icon says so.
export function ownTitle(raw, program, address) {
  let live = clean(raw);
  if (program?.key === "opencode") live = live.replace(/^OC \| /, "");
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((raw ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== address && live !== program?.name && !path && !live.includes("@") && live.toLowerCase() !== program?.key;
  return telling ? live : null;
}
