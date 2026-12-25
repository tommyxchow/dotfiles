// How tc names an agent from its terminal's title, so tc-side's agents list and the
// panels' session picker call a session the same thing.

// Keep the same title rules as the shipped Agents list.
const clean = (s) =>
  (s ?? "")
    .replace(
      /^(?:\[ [!.] \] |[✋⏳]️?(?=\s)|(?!(?:\p{Emoji}️|[#*]⃣))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u,
      "",
    )
    .trim();

const capital = (says) => says.charAt(0).toUpperCase() + says.slice(1);

// "feat(files): show a page" reads "Show a page", and so does "ABC-123 feat(files): show a page": the kind of change is for
// a repo's history, and the ticket is no part of what changed. Alone in front, "UTF-8" isn't a ticket.
export const bare = (title) => {
  const says = title.replace(/^(?:[A-Z][A-Z0-9]*-\d+:? )?[a-z]+(\([^)]*\))?!?: /, "");
  return capital(says);
};

// Status lines are read one under another, so each starts with a capital. A name like "hc" or "iPhone" is left as it's written.
export const spoken = (says) =>
  says?.replace(
    /^(?!(?:p?npm|git|node)\b)(?:[a-z]{3,}|an?|at|by|in|is|it|no|on|re(?=-)|to|up|we)(?=[ ,:;'’…!?-]|\.(?!\w)|$)/,
    capital,
  ) ?? null;

// A session's name in plain words, for people: "calm-antivirus" reads "Calm antivirus". Only one in small letters with dashes is a name
// for commands; anything someone wrote as words, a ticket's number and a terminal's address stay as they are. The name itself is still what's sent, searched
// and matched, so this is only ever for showing it. WRITTEN are the words with capitals of their own, without any that's an ordinary word too,
// like windows or node.
const WRITTEN = new Map(
  `AI API CI CLI CPU CSS CSV DB DNS FAQ FPS GPU HDR HQ HTML HTTP HTTPS ID IDE JS JSON MCP PC PCs PDF PR PRs RAM SDK SEO SQL SSD SSH
  SVG TS UAT UI URL USB UX VPN VRAM WSL
  Android Bun Claude Frosty GitHub Herdr iOS JavaScript Linux Mac macOS Mobbin OAuth OpenCode Twitch TypeScript`
    .split(/\s+/)
    .map((word) => [word.toLowerCase(), word]),
);
// One word of a name or a commit's area as it's written, or null for an ordinary one.
export const writtenAs = (word) => WRITTEN.get(word) ?? null;
const FOR_COMMANDS = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/,
  NO_WORDS = /^(?:[a-z]\d+$|[a-z]{2,}-\d{2,}(?:-|$))/;
export function plainly(name) {
  if (!name || !FOR_COMMANDS.test(name) || NO_WORDS.test(name)) return name;
  const words = name.split("-").map((word) => WRITTEN.get(word) ?? word);
  return [WRITTEN.has(name.split("-")[0]) ? words[0] : capital(words[0]), ...words.slice(1)].join(" ");
}

// What a session is called: its own name, else HQ's for it, else what its title says it does.
export const nameOf = (k) => k.name || k.labels?.["tc.agent"] || ownTitle(k.title, k.program, k.address);

// The terminal's title when it names the work, like Claude Code's own session title;
// null when it only repeats the program, its terminal's address, a path, or user@host.
// An OpenCode title drops OpenCode's leading "OC | ", since its icon says so.
export function ownTitle(raw, program, address) {
  // clean() would strip a path's leading ~ or /: the path test reads the title with only its status glyph gone.
  const glyphless = (s) => s.replace(/^[^\p{L}\p{N}~/]+/u, "");
  let title = raw ?? "";
  // The prefix goes first, so a title that is only "OC | ", or a path after it, names nothing.
  if (program?.key === "opencode") title = glyphless(title).replace(/^OC \|(?: |$)/, "");
  const live = clean(title);
  const path = /^[~/]|^[A-Za-z]:\\/.test(glyphless(title));
  const telling =
    live &&
    live !== address &&
    live !== program?.name &&
    !path &&
    !live.includes("@") &&
    live.toLowerCase() !== program?.key;
  return telling ? live : null;
}
