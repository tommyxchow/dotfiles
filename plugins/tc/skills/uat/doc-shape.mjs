// What a doc in ~/docs breaks of the shape ~/.claude/references/docs.md gives it, for the agent that wrote it: one line each, as
// { line, says }. `picture.mjs --check` prints them. Only what can be counted is here, and how well a doc reads stays a judgment.

export const TOP = 250, // Words over the first section named for its subject. The rules say 150 to 200, so a few more pass.
  SECTIONS = 5, // Named ones a doc has at most,
  PARTS = 7, // and the subheadings one of them holds before it's a pile again.
  RESULT = 45, // Words in the paragraph or point that opens the summary. It's to be one sentence, and a long one passes.
  POINTS = 3, // under it.
  DATED = 2, // Notes with their day in front that a doc has at most, since a third is a log.
  STANDS = 60; // Words up to the end of the second sentence, which is all that says how the work stands.

// Its opening parts, and the two at its end that are nobody's to come back to.
const OPENS = /^(?:tl;?dr\b|where it stands\b|how it was solved\b|worth knowing\b)/i,
  LAST = /^(?:for the next session|history)\b/i,
  ASKED = /^(?:question )?\d+[a-z]?[.:)]\s/i;
const LABEL = /^\s*[*_]*tl;?dr\b[*_]*(?:\s*\([^)]*\))?/i;
const ITEM = /^ {0,3}(?:[-*+]|\d+[.)])\s/;
// Laid out by a program, or only questions and a day's list.
const OTHER = /(?:^|\/)(?:today|picks|phone|ui-board)\/[^/]*$/i;

const LIVE = /\b(?:is|are|it's|they're|now|went|been) (?:all |both |now )?live\b|\blive (?:since|on|now|as)\b|^live\b/i,
  WAITS =
    /\b(?:not|isn't|aren't|never|nothing is|nothing's) (?:yet |been |all )?(?:live|pushed|landed|merged|on main)\b|\bunpushed\b|\b(?:waits?|waiting) (?:for|on|to) (?:the |be |its )?(?:push|pushed|land|landed|landing|merge|merged)\b/i;

// A note that opens with its day, as a paragraph, an item or a heading: "**December 30, 9:27pm.**", "### 12/29" or "- Update, Dec 30:". A day in the
// middle of a sentence is only when that was, and a table's or a heading's own, like "December 25 is a holiday", is what it's about.
// So is one with only a number after it.
const MONTH =
    "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)",
  DAY = `(?:${MONTH}\\.? \\d{1,2}(?:, \\d{4})?|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|\\d{4}-\\d{2}-\\d{2})`,
  NOTE = new RegExp(
    `^\\s*(?:#{2,4} +|[-*+] +|\\d+[.)] +)?[*_]*(?:(?:new|now|update[ds]?|added)[,:]? (?:on )?)?${DAY}(?:,? (?:at )?(?:about )?\\d{1,2}(?::\\d{2})? ?[ap]m)?(?:(?:[*_]*[.:][*_]*|[*_]+)(?=\\s+["“‘([*_]*\\p{L})|[*_.:]*\\s*$)`,
    "iu",
  );
// A verdict that asks, without the words that put it in my Inbox.
const ASKS =
    /\b(?:questions?|choices?|picks?|decisions?|steps?) (?:left |open |waiting )?(?:for|to|from) you\b|\b(?:waits?|waiting) (?:for|on) (?:you|your)\b|\byours to\b/i,
  NONE =
    /\b(?:no|nothing|without|zero) (?:[\w-]+ ){0,3}(?:questions?|choices?|picks?|decisions?|steps?|waits?|waiting|for you)\b|\bnot (?:waiting|yours)\b|\b(?:for|to|from) you (?:is|are|was|were) (?:all |now |both )?(?:settled|answered|picked|decided|done|made|built|live|in)\b/i;

// A title that only says what sort of file it is.
const BARE_TITLE = /^(?:the |a |my )?(?:plan|report|notes?|doc|draft|review|research|summary|to-?do|untitled)$/i,
  // What only someone in the code knows: a file, a constant, a call and a commit. AGENTS.md and the like are Tommy's own,
  // and a name like Next.js is a product's.
  CODE =
    /\b(?![A-Z][a-z]+\.js\b)[\w-]+\.(?:[cm]?[jt]sx?|css|json|py|rs|go|dart|sh)\b|\b[A-Z]{2,}(?:_[A-Z]+)+\b|\b[a-z]\w*\(\)|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/;
const wordsIn = (text) =>
  (
    text
      .replace(/!\[[^\]]*\]\((?:<[^>]*>|[^)]*)\)/g, " ")
      .replace(/\]\((?:<[^>]*>|[^)]*)\)/g, "]")
      .match(/[\p{L}\p{N}][^\s]*/gu) ?? []
  ).length;

// The doc's lines without code, comments and the front matter, which nobody reads as words.
function proseIn(source) {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  let fence = null,
    comment = false;
  const front = lines[0]?.trim() === "---" ? lines.indexOf("---", 1) : -1;
  return lines.map((line, i) => {
    if (i <= front) return "";
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence) && line.trim() === mark) fence = null;
      return "";
    }
    if (mark) {
      fence = mark;
      return "";
    }
    const said = comment ? line.replace(/^.*?(?:-->|$)/, "") : line;
    comment = comment ? !line.includes("-->") : /<!--(?!.*-->)/.test(line);
    return said.replace(/<!--.*?(?:-->|$)/g, "");
  });
}

// What docs.md says Docs shows as raw text, each with what draws there.
const RAW = [
  [/^ {0,3}(?:> *)?\[!\w+\]/, "a callout", "Say it in a paragraph that opens with a few bold words."],
  [/\[\^[^\]\s]+\]/, "a footnote", "Link the page in the sentence itself."],
  [/^\s*<\/?(?:details|summary)\b/i, "a fold-out section", "Give it a heading of its own, which folds in Docs."],
  [/^ {0,3}: {1,3}\S/, "a definition list", "Use a list whose items open with the bold term."],
];
// Where a block of `lines` opens that's Mermaid, past those quoted inside another block.
function mermaidIn(lines) {
  let fence = null;
  return lines.flatMap((line, i) => {
    const [, mark, kind] = /^ {0,3}(`{3,}|~{3,})\s*(\w*)/.exec(line) ?? [];
    if (!mark) return [];
    if (!fence) {
      fence = mark;
      return /^mermaid$/i.test(kind) ? [i] : [];
    }
    if (mark.startsWith(fence) && line.trim() === mark) fence = null;
    return [];
  });
}

export function shapeOf(source, file = "") {
  if (OTHER.test(file.replaceAll("\\", "/"))) return [];
  const lines = proseIn(source),
    heads = lines.flatMap((line, i) => {
      const [, marks, name] = /^(##|###) +(.+?)\s*#*$/.exec(line) ?? [];
      return marks ? [{ at: i, deep: marks.length, name: name.replace(/[*_`]/g, "") }] : [];
    }),
    main = heads.filter(({ deep }) => deep === 2),
    endOf = (head) => heads.find(({ at, deep }) => at > head.at && deep <= head.deep)?.at ?? lines.length,
    named = main.filter(({ name }) => !OPENS.test(name) && !LAST.test(name) && !ASKED.test(name)),
    says = [],
    say = (at, words) => says.push({ line: at + 1, says: words });

  for (const at of mermaidIn(source.split(/\r?\n/)))
    say(at, "Docs shows Mermaid as raw code. Draw it with a `draw` panel of picture.mjs and embed the picture.");
  for (const [i, line] of lines.entries()) {
    const words = line.replace(/(`+)(?!`).*?\1/g, ""),
      its = RAW.find(([raw]) => raw.test(words));
    if (its) say(i, `Docs shows ${its[1]} as raw text. ${its[2]}`);
  }

  // The list of docs shows the title and the first sentence of the result, and nothing around them.
  const titled = lines.findIndex((line) => /^# +\S/.test(line)),
    title = lines[titled]?.replace(/^# +/, "").replace(/[*_`]/g, "").trim() ?? "";
  if (!title && lines.some((line) => line.trim()))
    say(0, "It has no title, so the list shows its folder's name. Open with `# ` and what it's about.");
  else if (BARE_TITLE.test(title))
    say(titled, `"${title}" in a list of docs says nothing. Name what it's about or what changed.`);

  // The top, with what's asked taken out of it.
  const first = named[0]?.at ?? main.find(({ name }) => LAST.test(name))?.at ?? lines.length,
    asked = main.filter(({ at, name }) => at < first && ASKED.test(name)),
    top = lines.map((line, i) => (asked.some((q) => i >= q.at && i < endOf(q)) ? "" : line)).slice(0, first),
    long = wordsIn(top.join("\n"));
  if (long > TOP)
    say(
      0,
      `${long} words come before the first named section, where 150 to 200 is right. Keep the result, its limit and what to judge.`,
    );
  const stands = main.find(({ name }) => /^where it stands\b/i.test(name)),
    tldr = top.findIndex((line) => /^\s*(?:#+\s*)?[*_]*tl;?dr\b/i.test(line));
  if (stands && stands.at < first && tldr >= 0)
    say(tldr, "It has a TL;DR and Where it stands, which say the same. Keep one.");

  // The summary Docs draws at the top: the first paragraph or point under Where it stands or a TL;DR, and the list right under that.
  const inline = !/^\s*#/.test(lines[tldr] ?? "#") && /[\p{L}\p{N}]/u.test(lines[tldr].replace(LABEL, "")), // On its label's line.
    from = stands && stands.at < first ? stands.at + 1 : inline ? tldr : tldr + 1,
    opens = from > 0 || inline ? lines.findIndex((line, i) => i >= from && line.trim()) : -1;
  if (opens >= 0 && opens < first && !/^#/.test(lines[opens])) {
    const ends = lines.findIndex((line, i) => i > opens && (!line.trim() || ITEM.test(line) || /^#/.test(line))),
      paragraph = lines.slice(opens, ends < 0 ? undefined : ends).join("\n"),
      result = wordsIn(paragraph),
      [sentence] = paragraph.replace(/\]\((?:<[^>]*>|[^)]*)\)/g, "]").split(/(?<=[.!?])\s/),
      [code] = CODE.exec(sentence) ?? [];
    if (code)
      say(
        opens,
        `The list of docs shows this line by itself, and "${code}" means nothing there. Say what works or looks different now, and name code further down.`,
      );
    if (NOTE.test(lines[opens]))
      say(opens, "The result opens with a day. Docs says when, so open with what works now.");
    if (result > RESULT)
      say(
        opens,
        `The result at the top takes ${result} words. Say it in one sentence, and put the rest in a point or further down.`,
      );
    // One under a point is part of it, and so is a line that wraps to the edge.
    let points = 0;
    for (let i = ends < 0 ? lines.length : ends; i < first; i++) {
      if (/^ ?\S/.test(lines[i]) && ITEM.test(lines[i])) points++;
      else if (/^\S/.test(lines[i]) && !lines[i - 1].trim()) break;
    }
    if (points > POINTS)
      say(
        opens,
        `${points} points under the result, where three are read at a glance. Keep what someone would act on.`,
      );
  }

  if (opens < 0 && named.length && lines.some((line) => /^\s*[*_]*verdict:/i.test(line)))
    say(
      Math.max(0, titled),
      "It has no summary, so the list shows whatever paragraph comes first. Open with `## Where it stands` and the result in one sentence.",
    );
  if (named.length > SECTIONS)
    say(
      named[SECTIONS].at,
      `${named.length} main sections. Group them into three to five, named by what someone comes back to find.`,
    );
  for (const head of named) {
    const parts = heads.filter(({ at, deep }) => deep === 3 && at > head.at && at < endOf(head)).length;
    if (parts > PARTS)
      say(
        head.at,
        /^details\b/i.test(head.name)
          ? `Details holds ${parts} parts. Give the doc three to five main sections named by subject.`
          : `"${head.name}" holds ${parts} parts. Merge some, or split it by what someone comes back to find.`,
      );
  }

  // How it got here belongs to its versions, which Docs lists under the result. One laid out by day says so in its title.
  const past = heads.find(({ name }) => LAST.test(name))?.at ?? lines.length,
    noted = lines.flatMap((line, i) => (i < past && NOTE.test(line) ? [i] : [])),
    // "4/5", "3/5" and "5/5" are grades, and "12/5" is a day.
    outOf = new Set(
      noted.map((i) => {
        const [, got, of] = /^\W*(\d+)\/(\d+)(?!\/?\d)/.exec(lines[i]) ?? [];
        return Number(got) <= Number(of) ? of : "";
      }),
    ),
    dated = outOf.size === 1 && /^(?:5|10)$/.test([...outOf][0]) ? [] : noted;
  if (dated.length > DATED)
    say(
      dated[0],
      `${dated.length} notes open with a day, like a log. Say how it is now and take out what a newer one replaced: Docs keeps every version, and lists what was new under the result.`,
    );
  const verdict = lines.findIndex((line) => /^\s*[*_]*verdict:/i.test(line));
  if (verdict >= 0 && ASKS.test(lines[verdict]) && !NONE.test(lines[verdict]) && !/\bneeds you\b/i.test(lines[verdict]))
    say(verdict, "The verdict asks for something. Open it with `needs you: <the one thing>`, or nobody is told.");

  // Live at its top and not pushed in its handoff. Which is true is for whoever wrote it, and a top that says what isn't live is fine.
  const state = [];
  for (let i = stands ? stands.at + 1 : 0, count = 0; i < first && count < STANDS; i++) {
    if (/^#/.test(lines[i])) {
      if (stands) break;
      continue;
    }
    count += wordsIn(lines[i]);
    state.push(i);
  }
  const live = state.some((i) => WAITS.test(lines[i])) ? undefined : state.find((i) => LIVE.test(lines[i])),
    last = heads.find(({ name }) => /^for the next session\b/i.test(name));
  if (live !== undefined && last) {
    const old = lines.findIndex((line, i) => i > last.at && i < endOf(last) && WAITS.test(line) && !LIVE.test(line));
    if (old >= 0)
      say(
        old,
        `The top says it's live. Is this line still true: "${lines[old].trim().slice(0, 90)}"? Take it out, or say at the top what isn't live.`,
      );
  }
  return says.sort((a, b) => a.line - b.line);
}
