// What the sidebar's Inbox says: the questions on an HQ session's board. No host calls, so Node
// tests it directly; inbox.js reads the files and draws.

const plain = (s) =>
  s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim();
const sentence = (s) => /^.*?[.!?](?=\s|$)/.exec(s)?.[0] ?? s;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// The bracketed part that holds the pick, with any brackets inside it: where it starts, and its words.
function optionsIn(says) {
  for (let i = says.indexOf("("); i >= 0; i = says.indexOf("(", i + 1)) {
    let depth = 0,
      end = i;
    do {
      if (says[end] === "(") depth++;
      else if (says[end] === ")") depth--;
      end++;
    } while (depth && end < says.length);
    const words = says.slice(i + 1, end - 1);
    if (!depth && /\bpick\b/.test(words) && words !== "pick") return { at: i, words };
  }
  return null;
}

// "a, pick: yes / b: no", "pick a: yes" and "a: yes / b: no; pick a" all read "a, yes".
function pickOf(words) {
  const parts = words.split(/ \/ |;/).map((part) => part.trim());
  for (const part of parts) {
    const [, letter, says] =
      /\b([a-z]), pick(?:: *(.*))?$/.exec(part) ?? /\bpick ([a-z])\b(?:: *(.*))?$/.exec(part) ?? [];
    if (!letter) continue;
    const own = says || parts.map((p) => /^([a-z]): *(.*)$/.exec(p)).find((p) => p?.[1] === letter)?.[2];
    return own ? `${letter}, ${own}` : letter;
  }
  return null;
}

// Every choice in the brackets, in letter order. They split only before a letter, so one whose own
// words hold " / " stays whole. What follows a ";" is a remark, not the choice.
function choicesOf(words, pick) {
  const found = new Map();
  for (const part of words.split(/(?: \/ |, |;\s*)(?=(?:pick )?[a-z](?:, pick)?\s*(?::|$|;| \/ |, pick\b))/)) {
    const [, letter, says] =
      /^([a-z])(?:, pick)?\s*(?::\s*(.*))?$/.exec(part.trim()) ??
      /^pick ([a-z])\s*(?::\s*(.*))?$/.exec(part.trim()) ??
      [];
    if (letter && !found.get(letter)?.label)
      found.set(letter, { letter, label: plain((says ?? "").split(";")[0]), why: "", recommended: letter === pick });
  }
  return [...found.values()].sort((a, b) => a.letter.localeCompare(b.letter));
}

// The board is written by hand, so where the pick has no words read that way, other marks after a letter count too: "a. one
// list / b. two lists", or "=", ")" or "-". A mark has to follow every letter, since "a or b" and "a quick look" are only words,
// the letters have to run from a with none left out, and the pick has to be one of them. Null for anything else, since no words
// are better than ones nobody picked.
function markedChoicesOf(words, pick) {
  const parts = words
    .split(/(?: \/ |, |;\s*)(?=(?:pick )?[a-z](?:[.:=),;]|\s*[=–—-]\s|\s*$))|\s[-–—]\s+(?=pick [a-z]\s*$)/)
    .map((part) => part.trim())
    .filter((part) => !/^(?:pick [a-z]|[a-z], pick)$/.test(part));
  const found = parts.map((part) => /^([a-z])(?:[.:=)]|\s*[=–—-](?=\s))\s+(.+)$/.exec(part));
  if (
    found.length < 2 ||
    !found.every((m, i) => m?.[1] === String.fromCharCode(97 + i)) ||
    !found.some((m) => m[1] === pick)
  )
    return null;
  const choices = found.map(([, letter, says]) => ({
    letter,
    label: plain(says.split(";")[0]),
    why: "",
    recommended: letter === pick,
  }));
  // A letter still among a choice's words can be the next one's, with no mark or after "or", or the pick's.
  return choices.some((one) => /(?<![\p{L}\p{N}'’])(?:[b-z]|pick [a-z])(?![\p{L}\p{N}])/u.test(one.label))
    ? null
    : choices;
}
function optionsOf(words, pick) {
  const choices = choicesOf(words, pick),
    marked = markedChoicesOf(words, pick);
  // One mark after another, "a: one list / b. two lists", reads as fewer choices that way.
  return marked && (!choices.find((one) => one.letter === pick)?.label || marked.length > choices.length)
    ? marked
    : choices;
}

// One line each in the board's "## Needs you" section, like
// "- 10. nav-menu: menu look (a, pick: one list / b: two lists). See ~/.claude/plans/menu.md".
// A line with no number isn't waiting on an answer.
const needsYou = (board) =>
  (/^## Needs you\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec((board ?? "").replace(/\r/g, ""))?.[1] ?? "").split("\n");
// The number can be bold, as chat writes it.
const QUESTION = /^- (?:\*\*(\d+)\.\*\*|(\d+)\.) ([^:\s]+): (.+)$/;

// HQ also writes one as it says it in chat, with no dot, no name or its choices after the words, like
// "- 83 (for the summary): one hook before every command? a (pick) yes, it's quicker / b keep four. See …". The number
// alone could count anything, as in "3 pull requests wait", so only a line that marks a pick is one. With no name it's HQ's own. Null for any other.
const LOOSE = /^- (?:\*\*)?(\d+)\.?(?:\*\*)?\.? +(.+)$/;
// Where its choices start: the "a" with the pick, else the last one right after a question, else the last that opens a sentence or
// follows a colon, all before " / b ". The word "a" inside a choice is none of these where one of the first two is there.
const CHOICES = [
  /^(.*[?.:)]\s+)(a\s+\(pick\)\s.*?\s\/\s+b\s.*)$/,
  /^(.*\?\s+)(a\s.*?\s\/\s+b\s.*)$/,
  /^(.*[?.:)]\s+)(a\s.*?\s\/\s+b\s.*)$/,
];
const choicesIn = (all) => CHOICES.map((where) => where.exec(all)).find(Boolean);
// What only says when or why it was written, which isn't what it asks.
const ASIDES = [/\s*\([^()]*\)(?=\s*(?::|, asked\b))/g, /^\s*\([^()]*\)/, /, asked \d{1,2}(?::\d\d)?\s?[ap]m\b[^:]*/];
function looseOne(line) {
  const [, number, all] = LOOSE.exec(line) ?? [],
    bracketed = all && optionsIn(all),
    [, before, after] = (!bracketed && all && choicesIn(all)) || [];
  const options = bracketed
    ? optionsOf(bracketed.words, pickOf(bracketed.words)?.[0])
    : after
      ? spokenChoices(after)
      : [];
  if (!options.some((one) => one.recommended)) return null;
  const words = ASIDES.reduce(
      (left, aside) => left.replace(aside, ""),
      bracketed ? all.slice(0, bracketed.at) : before,
    ).replace(/^\s*:\s*|\s*[:.]?\s*$/g, ""),
    [, who, says] = /^([a-z\d]+(?:-[a-z\d]+)*): (.+)$/.exec(words) ?? [];
  return says || words ? { number, who: who ?? "hq", says: all, words: says ?? words, options } : null;
}
// "a (pick) yes, nothing is lost / b keep asking, as today. Picture …": each choice's name runs to its first comma, and the
// rest is its reason. What follows the last one's sentence is about the question.
function spokenChoices(words) {
  const parts = words.split(/\s\/\s+(?=[a-z]\s)/);
  if (!parts.every((part, i) => part.startsWith(`${String.fromCharCode(97 + i)} `))) return [];
  return parts.map((part, i) => {
    const says = part
        .slice(2)
        .replace(/\s*\(pick\)\s*/, " ")
        .trim(),
      [name, ...why] = (i === parts.length - 1 ? sentence(says) : says).split(/(?<=[,;])\s+/);
    return {
      letter: part[0],
      label: plain(name.replace(/[,;.]$/, "")),
      why: capital(plain(why.join(" ").replace(/\.$/, ""))),
      recommended: /\(pick\)/.test(part),
    };
  });
}

// The line of each worker under "## Workers", as { line, name, says }: the line as it's written, and what follows its name.
export const workersOn = (board) =>
  (/^## Workers\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec((board ?? "").replace(/\r/g, ""))?.[1] ?? "")
    .split("\n")
    .flatMap((line) => {
      const [, name, says] = /^- ([^:\s]+?)(?: \([^)]*\))?: (.+)$/.exec(line) ?? [];
      return name ? [{ line, name, says }] : [];
    });

// The sessions HQ is holding, each with what for, from their lines under "## Workers", like
// "- nav-flicker: tommychow.com, ... push held for the invoice export · worker". One that ends in "· me" waits on you: "for you: try it on your phone" in
// it is what to do, and "waits on 201" the question it's about.
const HOLD = /\bpush (?:is )?held (for|until) ((?:[^.,;(·]|\.(?=\S))+)/i;
export function heldOn(board) {
  /** @typedef {{ you?: boolean, line?: string, what?: string | null, on?: string | null, says?: string }} Held */
  return new Map(
    workersOn(board)
      .map(
        /** @returns {[string, Held | null]} */ ({ name, says }) => {
          const [, word, what] = HOLD.exec(plain(says)) ?? [];
          return [
            name,
            / · me\s*$/.test(says)
              ? {
                  you: true,
                  line: says,
                  what: capital(plain(/\bfor you: ([^·]+)/i.exec(says)?.[1] ?? "").replace(/[\s.]+$/, "")) || null,
                  on: /\bwaits on \**(\d+)\b/i.exec(says)?.[1] ?? null,
                }
              : what
                ? { says: `Waits ${word.toLowerCase()} ${what.trim()}` }
                : null,
          ];
        },
      )
      .filter((one) => one[1]),
  );
}

// herdr-core's terminals.rs (id_shaped) and addr.rs (check_name). Machine names can't themselves look like ids.
const ID = "t[1-9][0-9bcdfghjkmnpqrstvwxyz]*";
const MACHINE = `(?!${ID}/)[a-z0-9][a-z0-9._-]{0,31}`;
const TERMINAL = new RegExp(`^(- [^:]*?) \\(((?:${MACHINE}/)?${ID})\\)(?=[^:]*:)`);

// "- **231.** agents-list (live now): what stands beside it? …" asks about a look that's already live with HQ's pick. That exact mark, right before
// the line's first colon, is all that says so: "live now" anywhere else is only words. A doc has it at the end of the question's heading (shared/questions.js).
const LIVE = /^(- [^:(]*?) *\(live now\)(?=:)/;
// Something you do yourself, which only HQ can say: "- **9.** note (to do): paste tonight's note". A Done on its row answers it, so one that isn't marked
// has none, however it reads: on "approve deleting the backups" that would be a yes.
const TO_DO = /^(- [^:(]*?) *\(to do\)(?=:)/;
// When it was asked, "- **487.** today-page, 12/28: …", which isn't what it asks.
const ASKED = /^(- (?:\*\*)?\d+\.?(?:\*\*)?\.? [\w-]+), \d{1,2}\/\d{1,2}(?=:)/;
// Keep a word like "(today)" with the question before looseOne strips date asides.
const unmarked = (line) =>
  line
    .replace(LIVE, "$1")
    .replace(TO_DO, "$1")
    .replace(ASKED, "$1")
    .replace(/^(- \**\d+\.?\** [\w-]+) (\([^()\s:]*[a-z][^()\s:]*\)): /i, "$1: $2 ");

// Whether a numbered line there isn't in a shape it knows, so a question may be missing from the list. So is one written
// anywhere else on the board but Parked, which holds what waits on purpose, or with a word before its number, like
// "- OPEN **138** hq (12/22): which line? a (pick): dry / b: none".
const MARKED = /^\s*[-*] (?:OPEN \**|\*\*)(\d+)\b.*(?:\(pick\)|, pick\b)/;
const known = (written) => {
  const line = unmarked(written.replace(TERMINAL, "$1"));
  return QUESTION.test(line) || Boolean(looseOne(line));
};
export const unreadable = (board) => {
  const listed = needsYou(board),
    shown = new Set(questionsOn(board, "").map((ask) => ask.number));
  return (
    listed.some((line) => (/^\s*[-*] \**\d+\**[.)]/.test(line) || MARKED.test(line)) && !known(line)) ||
    (board ?? "")
      .replace(/\r/g, "")
      .replace(/^## Parked\s*$[\s\S]*?(?=^## |(?![\s\S]))/m, "")
      .split("\n")
      .some((line) => MARKED.test(line) && !listed.includes(line) && !shown.has(MARKED.exec(line)[1]))
  );
};

// What marks a pick. ", pick" alone doesn't: "look at the four, pick one" is only words.
const PICKED = /\(pick\)|\b[a-z], pick\b|\bpick [a-z](?=\s*[:)])/;
// For HQ's inbox-check.sh: the numbers of the lines that mark a pick whose choices the Inbox can't read, so there's nothing to press.
export const bareOn = (board) =>
  linesAsking(board)
    .filter(({ line, ask }) => PICKED.test(line) && !ask?.options.some((one) => one.recommended))
    .map(({ number }) => number);

// Each numbered line there as { line, number, ask, docs }, for whoever changes the board (plugins/tc/skills/hq/record.mjs): the line as it's written, the question
// the Inbox has of it, or null, and every doc it names, as "~/docs/…". A path can hold spaces, so one that began before another file is cut back to the last.
export const linesAsking = (board) =>
  needsYou(board).flatMap((line) => {
    const [, number, dot] = /^- (?:\*\*)?(\d+)\b(\.(?=[\s*]))?/.exec(line) ?? [],
      ask = number ? (questionsOn(`## Needs you\n${line}\n`, "")[0] ?? null) : null;
    // "- 3 pull requests wait" and "- 12/22 retro" only start with a number.
    if (!number || !(dot || ask || PICKED.test(line))) return [];
    const docs = [...line.matchAll(/~\/[^`;()]*?\.md\b/g)].map(([path]) => `~/${path.split("~/").at(-1)}`);
    return [{ line, number, ask, docs: [...new Set(docs)] }];
  });

// For HQ's wait-guard.sh: which numbers in a message's Next block the Inbox doesn't show, and which it shows with no reason
// under the recommended choice, or with none of the choices its line marks.
export function notShown(message, board) {
  const block = (message ?? "")
      .replace(/\r/g, "")
      .split(/^[#*\s]*Next\b/m)
      .slice(1)
      .join(""),
    asks = linesAsking(board)
      .filter(({ ask }) => ask)
      .map(({ ask, line }) => ({ ...ask, line }));
  const numbers = [...new Set([...block.matchAll(/^\s*[-*] \*\*(\d+)\.?\*\*/gm)].map(([, number]) => number))];
  return {
    missing: numbers.filter((number) => !asks.some((ask) => ask.number === number)),
    bare: numbers.filter((number) =>
      asks.some(
        (ask) =>
          ask.number === number &&
          (ask.options.some((one) => one.recommended && !one.why) ||
            (!ask.options.some((one) => one.recommended) && PICKED.test(ask.line))),
      ),
    ),
  };
}

// What's quoted is one piece: a comma or a slash in it never ends a choice, nor a full stop a sentence. Those marks are swapped for
// stand-ins while a line is taken apart (`hide`) and put back in what's shown (`show`). A quote opens after a space and closes
// before one, so the ' in "HQ's" does neither, and one that never closes, or would close in the next choice, hides nothing.
const QUOTED = [
  ["`", "`"],
  ['"', '"'],
  ["\u201c", "\u201d"],
  ["\u2018", "\u2019"],
  ["'", "'"],
].map(([open, close]) => {
  const inside = `(?:(?!\\s/\\s+[a-z](?:[\\s:,.)=]))${close === "'" || close === "\u2019" ? "." : `[^${open}${close}]`})`;
  return `(?<=^|[\\s(\\[*])${open}(?=\\S)${inside}+?(?<=\\S)${close}(?![\\p{L}\\p{N}])`;
});
const IN_QUOTES = new RegExp(QUOTED.join("|"), "gu"),
  MARKS = ",;/.:?!()",
  STAND_IN = 0xe100;
const hide = (line) =>
    line.replace(IN_QUOTES, (quoted) =>
      quoted.replace(/[,;/.:?!()]/g, (mark) => String.fromCharCode(STAND_IN + MARKS.indexOf(mark))),
    ),
  show = (words) => words.replace(/[\ue100-\ue108]/g, (mark) => MARKS[mark.charCodeAt(0) - STAND_IN]);

// One that says so needs an answer of its own. The words are shared/questions.js's, written again since scripts run this file from the repo, where it has no shared folder.
const ALONE = /\b(?:can['’]t|cannot) be undone\b/i;
const needsOwnAnswer = (words) => ALONE.test(words.replace(/[*_`]/g, "").replace(/\s+/g, " "));
// In the board's own order, since HQ keeps the most urgent first. Answers find theirs by number.
export function questionsOn(board, home) {
  return needsYou(board)
    .map((written) => {
      const terminal = TERMINAL.exec(written)?.[2],
        words = written.replace(TERMINAL, "$1"),
        line = hide(unmarked(words));
      const [, bold, bare, name, rest] = QUESTION.exec(line) ?? [],
        loose = rest && optionsIn(rest) ? null : looseOne(line),
        { who, says } = loose ?? { who: name, says: rest },
        number = loose?.number ?? bold ?? bare;
      if (!number) return null;
      const options = loose ? null : optionsIn(says),
        pick = options && pickOf(options.words),
        doc = /~(\/[^`;()]*?\.md)\b/.exec(show(says))?.[1],
        best = loose?.options.find((one) => one.recommended);
      // A file it names reads by its name alone, as a path would take both lines.
      const text = plain(show(loose ? loose.words : options ? says.slice(0, options.at) : sentence(says)))
        .replace(/~\/[^;()]*?([^/;()]+\.md)\b/g, "$1")
        .replace(/\.$/, "");
      return {
        number,
        who: show(who),
        ...(terminal && { terminal }),
        text: capital(text),
        pick: best
          ? show(`${number}${[best.letter, best.label].filter(Boolean).join(", ")}`)
          : pick && plain(show(`${number}${pick}`)),
        options: (loose?.options ?? (pick ? optionsOf(options.words, pick[0]) : [])).map((one) => ({
          ...one,
          label: plain(show(one.label)), // Again, for a link in quotes, whose brackets were hidden.
          why: plain(show(one.why)),
        })),
        doc: doc ? home + doc : null,
        ...(needsOwnAnswer(written) && { alone: true }),
        ...(LIVE.test(words) && { live: true }),
        // Marked by mistake, it still has none where there's more to say than that it's done.
        ...(TO_DO.test(words) &&
          !loose &&
          !options &&
          !doc &&
          !/\?|[\s(]a\b.*\/\s*b\b/i.test(show(says)) &&
          !needsOwnAnswer(written) && { toDo: true }),
      };
    })
    .filter(Boolean);
}
