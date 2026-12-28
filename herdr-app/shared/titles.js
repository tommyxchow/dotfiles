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
const FRONT = /^(?:[A-Z][A-Z0-9]*-\d+:? )?([a-z]+)(?:\(([^)]*)\))?!?: /;
export const bare = (title) => capital(title.replace(FRONT, ""));

// What kind of change such a title is of: the mark a pull request has in front of its name wherever one is listed, in this order, and what
// each word is called where there's room to say it. The marks differ by shape alone, since a row's color is how it stands. What isn't a fix,
// a feature, a test or a build is rare enough that one mark does for all of it. To change one, change it here, and to have
// another kind, add its words with an icon of tc-side's.
export const CHANGES = [
  { id: "feature", icon: "mods/tc-side/star.svg", words: { feat: "Feature", feature: "Feature" } },
  { id: "fix", icon: "mods/tc-side/wrench.svg", words: { fix: "Fix", bugfix: "Fix", hotfix: "Fix" } },
  { id: "test", icon: "mods/tc-side/flask.svg", words: { test: "Test", tests: "Test" } },
  { id: "build", icon: "mods/tc-side/box.svg", words: { build: "Build", ci: "CI", deps: "Build" } },
  {
    id: "rest",
    icon: "mods/tc-side/broom.svg",
    words: { chore: "Upkeep", docs: "Docs", perf: "Speed", refactor: "Cleanup", revert: "Undo", style: "Style" },
  },
];
// { icon, order, part, says } for "fix(chat): …", where `part` is "chat" and `says` "Fix in chat". Null where the title starts with no word
// of those, as most people write one, and that keeps the mark of a pull request.
export function changeIn(title) {
  const [, word, scope] = FRONT.exec(title ?? "") ?? [],
    order = CHANGES.findIndex(({ words }) => Object.hasOwn(words, word ?? "")),
    change = CHANGES[order];
  if (!change) return null;
  const part = (scope ?? "")
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean)
    .map((one) => writtenAs(one) ?? one)
    .join(", ");
  return { icon: change.icon, order, part, says: `${change.words[word]}${part ? ` in ${part}` : ""}` };
}
// The ones with no kind come after the rest.
export const NO_CHANGE = CHANGES.length;
const PULL = "mods/tc-side/git-pull-request";
export const pullMark = ({ title, state = null }) =>
  changeIn(title)?.icon ?? `${PULL}${state === "draft" ? "-draft" : ""}.svg`;

// Status lines are read one under another, so each starts with a capital. A name like "hc" or "iPhone" is left as it's written.
export const spoken = (says) =>
  says?.replace(
    /^(?!(?:p?npm|git|node)\b)(?:[a-z]{3,}|an?|at|by|in|is|it|no|on|re(?=-)|to|up|we)(?=[ ,:;'’…!?-]|\.(?!\w)|$)/,
    capital,
  ) ?? null;

// A session's name in plain words, for people: "calm-antivirus" reads "Calm antivirus". Only one in small letters with dashes is a name
// for commands; anything someone wrote as words, a ticket's number and a terminal's address stay as they are. The name itself is still what's sent, searched
// and matched, so this is only ever for showing it.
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
  // A page has presses and tabs, but a home folder and saved docs are ordinary words.
  return name
    .split("-")
    .map((word, i, words) => {
      const before = words[i - 1],
        after = words[i + 1];
      if (word === "san" && after === "francisco") return "San";
      if (word === "francisco" && before === "san") return "Francisco";
      if (word === "windows" && (["on", "for", "from"].includes(before) || after === "ci")) return "Windows";
      if (
        (word === "home" || word === "docs") &&
        (["on", "in", "to"].includes(before) ||
          ["page", "tab", "button", "presses", "keyboard", "sidebar", "cards", "layout"].includes(after))
      )
        return capital(word);
      return writtenAs(word) ?? (i ? word : capital(word));
    })
    .join(" ");
}

// What a session is called: its own name, else HQ's for it, else what its title says it does.
export const nameOf = (k) => k.name || k.labels?.["tc.agent"] || ownTitle(k.title, k.program, k.address);

// An agent with no name or title yet is a new session. Other programs keep their names.
export const fallbackName = (program) => (program?.agent ? "New session" : (program?.name ?? null));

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
