// Cuts docs/mods.md into the pages of herdr-app/guide, by what each paragraph starts with, and leaves a list of the pages in its place.
//
//   node herdr-app/split-guide.mjs [commit]         reads the guide as that commit has it (origin/main), writes the pages and checks them
//   node herdr-app/split-guide.mjs check [commit]   only checks that every line of it is in exactly one page
//
// It's for the session that lands the split: many sessions edit docs/mods.md, so it's cut from main as it is on that day. A paragraph that's
// new there stops it, by its line, until its first words are in PAGES. Once the split is on main, this file and its test go.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.join(import.meta.dirname, "..");
const OLD = "docs/mods.md",
  FOLDER = "herdr-app/guide";

// The pages in their order. `says` is what one has, `parts` its headings, each with the first words of its paragraphs in the order they
// stand there. A `## ` in one takes that whole part of the old guide.
export const PAGES = [
  {
    file: "trying",
    title: "Trying a change",
    says: "The windows a change is looked at in, the pictures, the timing and the tests.",
    parts: {
      "Where to look at a change": [
        "A small look change, one spot's size",
        "Everything else is tried in a private window first",
        "For the before and after of a screen",
        "For every part at once there's the Kitchen sink",
        "For how one thing looks on each real screen",
        "For a screen on a Mac",
      ],
      "How fast it is, and random presses": ["For how fast a change is", "`node herdr-app/presses.mjs` presses"],
      Tests: ["The Node tests stand in for Herdr", "A test's folder comes from `tempFolder`"],
      "The private window itself": [
        "Under it is `herdr-app/try.sh`",
        "A private window closes by itself",
        "`try.sh down` doesn't delete",
        "Never loop on your own background job's log",
      ],
    },
  },
  {
    file: "cloud-session",
    title: "Herdr in a cloud session",
    says: "Opening and photographing Herdr on a Linux computer with no screen.",
    parts: { "": ["## In a cloud session"] },
  },
  {
    file: "look",
    title: "The look",
    says: "Sizes, colors, corners, depth, words, icons and themes, and the shared parts that have them.",
    parts: {
      "One set of parts": [
        "Our mods look like one set",
        "Every color and corner of the approved look",
        "Build a mod so changing it is cheap",
      ],
      "Shapes and depth": [
        "A thing inside a rounded box",
        "Only the main button has depth",
        "A shadow says how high",
        "A round thing with a line around it",
        "Herdr's border color is see-through",
      ],
      "Colors and themes": [
        "Ask for a color by what it's for",
        "Only our own themes are supported",
        "The Bearded themes are made",
      ],
      Words: ["A name is medium", "Words of ours that can wrap", "An empty list says which kind"],
      Icons: [
        "Every icon is Phosphor's",
        "Icons have a gutter",
        "A line that folds has its arrow",
        "The mark in front of a pull request",
      ],
    },
  },
  {
    file: "motion",
    title: "Motion",
    says: "What may move, what a mark that turns costs, and how something opens, slides or lights up.",
    parts: {
      "What Herdr can move": [
        "Herdr can animate opacity",
        "The sidebar's fold has no motion",
        "A window that isn't in front",
      ],
      "What goes on by itself": [
        "A mark that turns is cheap in one place only",
        "`spin` is the only motion",
        "To have something small change brightness",
      ],
      "What slides or arrives": [
        "What slides starts after the draw",
        "What a press brings in moves",
        "An element Herdr already knows",
      ],
    },
  },
  {
    file: "window",
    title: "The window's frame and light",
    says: "The light behind the window, the raised sidebar, Pane gaps, panes as cards and the edges that drag.",
    parts: {
      "The light": [
        "One light stands behind",
        "The light runs up to the first pane",
        "Nothing is drawn on an edge for the light",
      ],
      "The frame": [
        "With Pane gaps on, the sidebar is one raised panel",
        "Everything filled along the window's top",
        "Herdr says how tall a block is with no gaps",
        "A pane is a card with no outline",
        "A double click on any edge",
      ],
    },
  },
  {
    file: "cards",
    title: "Tooltips, cards, menus and links",
    says: "What opens over a panel, where it opens, what goes in it, and what a link does.",
    parts: {
      Tooltips: ["A few words that name an icon button"],
      "Hover cards": [
        "A hover card is a `top`",
        "Anything a hover opens",
        "A popup draws nothing in its first frame",
        "Words in a hover card are `selectable`",
      ],
      "Where one opens": ["Where a tooltip, a card or a menu opens"],
      "Menus and dialogs": ["`tc-menu` is every small menu", "A question in the middle of the window"],
      Links: [
        "A link goes through shared parts",
        "A link in a Claude Code chat",
        "A pull request pressed anywhere",
        "`shared/link-spots.js` stands in",
      ],
      Copying: ["Words copied for a chat", "Copy only copies"],
    },
  },
  {
    file: "agents",
    title: "How an agent is shown",
    says: "Its steps, state, names, icon, animal, doc and what it used, wherever it's drawn.",
    parts: {
      "Its steps and state": [
        "A step of the work has one set of names",
        "How long an agent has been on its step",
        "How an agent stands is said one way",
        '"Quiet 22m" on an agent',
        "An agent that finishes has a moment",
      ],
      "Its name, icon and animal": [
        "A session's name is in plain words",
        "A name in the sidebar has one brightness",
        "A session has its program's icon",
        "A session's name has its animal",
        "Who each one is",
        "How an animal is drawn",
        "Resting on an agent has its animal do its move once",
      ],
      "What it's for, its doc and its session": [
        "What an agent is for",
        "An agent has one doc",
        "A session with no tab opens",
        "What an agent used, and when",
      ],
    },
  },
  {
    file: "pages",
    title: "The pages, and what they all have",
    says: "How Home, Agents, Docs, Activity and Analytics open and move, and loading, scrolling, pasting and projects on any of them.",
    parts: {
      "The five pages": ["`tc-docs` is ours from scratch"],
      "On every page": [
        "What shows while a page is first read",
        "A list that scrolls gets `scrollBar`",
        "A scrolled page melts into its row",
        "A page that takes the keyboard",
        "Which project a thing is from",
        "A project is in a lane",
        "The dot on a part that changed",
      ],
    },
  },
  {
    file: "home",
    title: "Home and Agents",
    says: "The two pages about today: what each section is and which file draws it.",
    parts: {
      "What's on them": ["Its Home and Agents parts"],
      "Facts Home shares": [
        '"You can go"',
        "What shipped",
        'The card behind "N shipped today"',
        "A day with more than yesterday",
        "A count of today comes from one place",
        "A small request is one quiet line",
      ],
    },
  },
  {
    file: "board",
    title: "Your requests as a board",
    says: "The board on Home, and a second list of work beside it.",
    parts: { "": ["## The board on Home"] },
  },
  {
    file: "docs",
    title: "Docs",
    says: "The doc reader: its list, comments, pictures, videos, marks, and the doc called Today.",
    parts: {
      "The reader and its list": [
        "Its Docs part",
        "A comment in Docs is one thing",
        "What may have arrived goes again",
        "The row of open docs",
        '"Reads"',
      ],
      "The doc called Today": ["The doc called Today pins itself", "Today is drawn as a front page"],
      "Pictures and videos": [
        "A picture in a doc has its room",
        "Pictures on touching lines",
        "A before and an after",
        "A video in a doc",
      ],
      "Marks and older words": ["A mark behind words is ours", "What a doc said before"],
    },
  },
  {
    file: "activity",
    title: "Activity and Analytics",
    says: "The day, the week and the month, what an entry says, and the charts.",
    parts: {
      "The day, the week and the month": [
        "A day in Activity is its stories",
        "Activity's Day is one whole day",
        "Activity's week and month",
        "The day in a few words",
        "A day's recap",
      ],
      "An entry": [
        "What an Activity entry says at a glance",
        "A row in Activity has its card's headline",
        "Every row of Activity has its kind's icon",
        '"New since 10:02am"',
      ],
      Analytics: ["Analytics is five questions", "Three notes nothing else keeps"],
    },
  },
  {
    file: "sidebar",
    title: "The sidebar",
    says: "Its sections, their room and order, the rings and the card at its foot, and how it folds.",
    parts: {
      "Sections and their room": ["No section takes more of the sidebar", "By priority an agent's row"],
      "Reviews, PRs and the cloud": [
        '"Reviews" is the pull requests',
        "The PRs list covers",
        '"Cloud" is the sessions that run in the cloud',
        "A push or a pull request CI failed",
      ],
      "The rings and the card at its foot": [
        "The three rings at the sidebar's foot",
        "The sessions in that card",
        "Leftover programs in that card",
        '"Close finished"',
      ],
      Folded: ["The folded sidebar's sizes", "A folded section says"],
    },
  },
  {
    file: "hills",
    title: "The hills at the sidebar's bottom",
    says: "The Bay, its light, who stands there and what moves.",
    parts: {
      "": [
        "The Bay's hills",
        "It's made ahead",
        "Each hour has a light",
        "Who stands there",
        "The animals live on all of the hills",
        "The miniatures are drawn in the land's own cells",
        "They're pets in three small ways",
        "Now and then one says what it's doing",
        "It has a place of its own under the list",
        "Something small always goes on in them",
        "The cars, the fog's edge",
        "All of it is livelier",
      ],
    },
  },
  {
    file: "answers",
    title: "Questions, answers and what you type",
    says: "The Inbox, what needs you, sending to a session, and keeping every word you type.",
    parts: {
      "What needs you": [
        "Which questions need me",
        "What needs you, when a session has stopped",
        "A question's picture in the Inbox",
      ],
      Sending: [
        "Anything sent to a session goes through",
        "A Send goes with what's on screen",
        "Any line that says an answer waits",
      ],
      "Boxes and Undo": [
        "Every place where you answer with a button",
        "Every press that starts something",
        "A box and its words are one thing",
        "A box someone types in keeps its words",
        "Words the sidebar can't take yet",
        "Words you type are tested",
      ],
    },
  },
  {
    file: "tabs",
    title: "Tabs, closing, notices and search",
    says: "The row of tabs, a tab beside a pane, what closing asks, notices and the search over the window.",
    parts: {
      "The row of tabs": ["`tc-tabs` is the row of tabs", "A tab dragged down onto a pane"],
      "Closing and renaming": ["Close a tab, a pane or a space", "A × that ends a session", "Rename one through"],
      "Notices and search": ["`tc-notice` hands every notice on", "`tc-search` is the search"],
    },
  },
  {
    file: "changes",
    title: "Changes and Files",
    says: "Code on screen, which files of a pull request to read first, and its report.",
    parts: {
      "": [
        "Which files to read first",
        "Code you read in Files",
        "The colors in a doc's code",
        "## The report on a pull request",
      ],
    },
  },
  {
    file: "speed",
    title: "What a drawing costs",
    says: "Herdr's limits on a draw, a press and a timer, and who is drawn when something changes.",
    parts: {
      "The limits": [
        "Herdr stops a draw that runs too long",
        "Herdr lays out all a mod drew again",
        "Ask for a long list of files",
        "A long list whose rows light up",
      ],
      "What a drawing costs": [
        "What a drawing costs.",
        "A redraw runs a view's whole script",
        "Take the terminals and `setShared`",
        "News has panels draw one after another",
        "Never write a note in a draw",
        "Take `shared` from `shared/one-read.js`",
        "What `read` in `shared/one-read.js` gives",
        "In a list of rows in views of their own",
        "A press, a file being read or a timer",
        "What was asked for while a page loads",
        "Herdr's own motion doesn't run the script",
        "Don't draw what's closed",
        "`setShared` draws every mod",
        "Herdr draws no mod while an edge is dragged",
        "A draw that takes over about 50ms",
        "Dragging the window draws every panel",
      ],
      "Work outside a draw": [
        "Starting a program is the slow part",
        "What's slow to work out from a file",
        "The engine cuts a text without copying it",
        "Splitting a long text by a pattern",
      ],
      "Timing it": ["Run the timing beside the review", "The pretend pointer costs more", "To time a piece of code"],
    },
  },
  {
    file: "installs",
    title: "Memory, and what an install does",
    says: "The script engine all panels share, and how a panel's next copy takes over from the last.",
    parts: {
      "Every load of a panel's code stays in memory": [
        "Every load of a panel's code",
        "The engine clears its memory",
        "Only things that hold each other",
      ],
      "An install": [
        "Each panel goes in as one file",
        "A panel's next copy starts with",
        "A scrolled page or list starts at its top",
        "An install stops the window",
      ],
    },
  },
  {
    file: "code",
    title: "The panels' code",
    says: "Where a program runs, what Herdr tells a mod, counting use, the copies of Herdr's own mods and the type check.",
    parts: {
      "Programs and files": ["A program or a file goes through `shared/where.js`"],
      "What Herdr tells a mod": [
        "Herdr says an element's size only when it changes",
        "A reload keeps what Herdr knew",
        "`on_window_mouse_up` runs before",
      ],
      "Counting use, and Herdr's own mods": ["What Tommy uses is counted", "The other `herdr-app/mods` are Apache-2.0"],
      "": ["## The type check"],
    },
  },
  {
    file: "customizing",
    title: "A copy's own changes",
    says: "What a copy of this repo can change without touching our files.",
    parts: { "": ["## Customizing"] },
  },
];
// The one whose list is long enough that each item under it is placed by itself.
const EACH = "What a drawing costs.";
const LIST = `This guide is in parts now, one page for each area, in \`${FOLDER}\`. Start at [Changing Herdr's UI](herdr-ui.md), which says how a change goes and which part has the rules for what you're changing. Read that part and no other.`;

const bare = (text) => text.replace(/^\s*- /, "").replace(/^\*\*/, "");

// The guide's top, which stays with the list, and its paragraphs, each with the line it starts on. One is an item of the first part's list with
// all that's under it, or a whole `## ` part.
export function paragraphs(text) {
  const top = [],
    all = [];
  let whole = false,
    each = false;
  text.split("\n").forEach((line, i) => {
    const heading = line.startsWith("## ");
    if (heading) whole = true;
    if (!whole && line.startsWith("- ")) each = bare(line).startsWith(EACH);
    if (heading || (!whole && (line.startsWith("- ") || (each && line.startsWith("  - ")))))
      all.push({ at: i + 1, lines: [] });
    // A line under an empty one is in the middle of the list, but belongs to no item of it.
    else if (!whole && all.length && !/^ /.test(line) && line && !all.at(-1).lines.at(-1))
      all.push({ at: i + 1, lines: [] });
    (all.at(-1)?.lines ?? top).push(line);
  });
  return {
    top: top.join("\n").trim(),
    all: all.map(({ at, lines }) => ({ at, text: lines.join("\n").trimEnd() })),
  };
}

// The files by name, or an error that names each paragraph with no place or two, by its line.
export function split(text, pages = PAGES) {
  const { top, all } = paragraphs(text),
    keys = pages.flatMap(({ parts }) => Object.values(parts).flat()),
    placed = new Map(keys.map((key) => [key, []])),
    wrong = [];
  for (const one of all) {
    const fits = keys.filter((key) =>
      key.startsWith("## ") ? `${one.text}\n`.startsWith(`${key}\n`) : bare(one.text).startsWith(key),
    );
    if (fits.length === 1) placed.get(fits[0]).push(one);
    else
      wrong.push(
        `${OLD}:${one.at} ${fits.length ? `fits ${fits.length} places` : "has no place"}: ${one.text.slice(0, 80)}`,
      );
  }
  for (const [key, ones] of placed) if (ones.length > 1) wrong.push(`${ones.length} paragraphs start with "${key}"`);
  if (wrong.length) throw new Error(`put these in PAGES of herdr-app/split-guide.mjs:\n${wrong.join("\n")}`);

  const files = {};
  const list = pages.map(({ file, title, says, parts }) => {
    const filled = Object.entries(parts)
      .map(([name, starts]) => [name, starts.flatMap((key) => placed.get(key)).map((one) => one.text)])
      .filter(([, texts]) => texts.length);
    files[`${FOLDER}/${file}.md`] =
      `# ${title}\n\n${says} A page of [Herdr's guide](../../docs/herdr-ui.md).\n\n` +
      filled.map(([name, texts]) => `${name ? `## ${name}\n\n` : ""}${texts.join("\n")}\n`).join("\n");
    const names = filled.flatMap(([name, texts]) =>
      name ? [name] : texts.flatMap((one) => one.match(/^##+ .*/gm) ?? []),
    );
    const inside = names.map((name) => `"${name.replace(/^#+ /, "")}"`).join(", ");
    return `- **[${title}](../${FOLDER}/${file}.md).** ${says}${inside ? ` Its parts: ${inside}.` : ""}`;
  });
  files[OLD] = `${top}\n\n${LIST}\n\n${list.join("\n")}\n`;
  return { files, unused: keys.filter((key) => !placed.get(key).length) };
}

// What's wrong with a split, worked out from the old text and the new files alone: each line of the old guide has to be in exactly one of
// them, and each paragraph whole and in one piece.
export function faults(text, files) {
  const pages = Object.entries(files).map(([name, page]) => ({ name, page: `\n${page}\n`, lines: page.split("\n") })),
    wrong = [];
  const count = (lines, line) => lines.filter((one) => one === line).length,
    old = text.split("\n");
  for (const line of new Set(old.filter((one) => one.trim()))) {
    const had = count(old, line),
      has = pages.reduce((sum, { lines }) => sum + count(lines, line), 0);
    if (had !== has)
      wrong.push(
        `${OLD}:${old.indexOf(line) + 1} was there ${had} times and is now ${has} times: ${line.slice(0, 80)}`,
      );
  }
  for (const one of paragraphs(text).all) {
    const at = pages.filter(({ page }) => page.includes(`\n${one.text}\n`)).length;
    if (at !== 1) wrong.push(`${OLD}:${one.at} is whole in ${at} pages: ${one.text.slice(0, 80)}`);
  }
  return wrong;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv[2] === "check",
    commit = process.argv[only ? 3 : 2] ?? "origin/main";
  const text = execFileSync("git", ["show", `${commit}:${OLD}`], { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 26 });
  try {
    if (!only) {
      const { files, unused } = split(text);
      mkdirSync(path.join(REPO, FOLDER), { recursive: true });
      for (const [name, page] of Object.entries(files)) writeFileSync(path.join(REPO, name), page);
      // A paragraph that was reworded or taken out, so its place is empty.
      for (const key of unused) console.log(`no paragraph starts with "${key}" any more`);
    }
    const names = readdirSync(path.join(REPO, FOLDER)).filter((name) => name.endsWith(".md")),
      files = Object.fromEntries(
        [OLD, ...names.map((name) => `${FOLDER}/${name}`)].map((name) => [
          name,
          readFileSync(path.join(REPO, name), "utf8"),
        ]),
      );
    const wrong = faults(text, files);
    if (wrong.length) throw new Error(wrong.join("\n"));
    console.log(`every line of ${OLD} at ${commit} is in exactly one of ${names.length + 1} files`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
