// What's listed at the left of the page of live parts (main.js), and which of the Kitchen sink's parts (../tc-parts/sections.js) are of each
// kind. All of one kind are on one page, whichever section the Kitchen sink has them in, since two that should look the same and don't are
// only seen side by side. A part this doesn't name is under its section, so a new one shows up by itself.
//
// Not here: the whole pages, which are in the window itself, and the small things four times as big, which are only bigger in a photo.

export const KINDS = [
  { id: "buttons", name: "Buttons", from: "buttons" },
  { id: "switches", name: "Switches and ticks", has: ["Icon that stays lit", "Box to tick", "Switch of a few"] },
  { id: "links", name: "Links", has: ["Link", "Short button, in a line of words", "Tooltip, a link"] },
  { id: "fields", name: "Fields", has: ["Text box", "Box for your own words", "Box for a comment", "Comment"] },
  { id: "menus", name: "Menus and dialogs", from: "fields" },
  {
    id: "tooltips",
    name: "Tooltips",
    has: ["Tooltip", "Tooltip, a few words", "Tooltip, a line and why", "Tooltip, in full"],
  },
  {
    id: "cards",
    name: "Cards",
    has: [
      "A card that lifts",
      "HQ's advice",
      "Hover card",
      "Hover card of a row in a card",
      "The card of each kind",
      "Card about an agent",
      "Card about usage",
      "Card about a review",
      "Card of a question",
      "Card of a doc",
      "What a red card asks",
      "The thumbnail on an entry's card",
      "Answered",
    ],
  },
  { id: "rows", name: "Rows and headings", from: "rows" },
  {
    id: "marks",
    name: "Marks and dots",
    has: [
      "New since you looked",
      "How an agent stands",
      "Letter of a choice",
      "Kind of doc",
      "Git",
      "Where it stands, in a word",
      "Session in words",
      "Marks on lines of code",
      "Copy, and arrows",
    ],
  },
  { id: "steps", name: "Steps and agents", from: "agents" },
  {
    id: "numbers",
    name: "Numbers and charts",
    has: [
      "Meters",
      "When",
      "How many",
      "What an agent used",
      "How full",
      "Charts in a doc",
      "Charts by the day",
      "Charts in a list",
      "What the plan has left",
    ],
  },
  {
    id: "waiting",
    name: "Empty, loading and failed",
    has: ["Still loading", "A list with none", "The Inbox with nothing for you", "All clear", "A push that failed"],
  },
  { id: "questions", name: "Questions and entries", from: "questions" },
  { id: "home", name: "On Home", from: "home" },
  { id: "docs", name: "Docs and light", from: "reading" },
  { id: "colors", name: "Colors and type", from: "colors" },
  { id: "icons", name: "Icons", from: "icons" },
];
const LEFT_OUT = new Set(["small"]);

// Each kind with its parts, in the order it names them.
export function partsByKind(sections) {
  const all = sections
    .filter((section) => !LEFT_OUT.has(section.id) && !section.parts.some(({ pages }) => pages))
    .flatMap((section) =>
      section.parts.map((part) => ({ ...part, section: section.id, id: `${section.id}: ${part.name}` })),
    );
  const named = new Set(KINDS.flatMap(({ has = [] }) => has));
  return KINDS.map((kind) => ({
    ...kind,
    parts: [
      ...(kind.has ?? []).map((name) => all.find((part) => part.name === name)).filter(Boolean),
      ...all.filter((part) => part.section === kind.from && !named.has(part.name)),
    ],
  }));
}
