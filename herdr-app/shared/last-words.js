// The last thing an agent said, out of its terminal's text. No Herdr imports, so Node can test it.

// Claude Code leads its own words with this dot, another one on a Mac, at the very left, and a line it wraps is indented
// under it. So is all it draws under its input box, like the list of subagents running, "  ● main" and "  ◯ reviewer".
// The same dot leads a tool call, which has brackets, a few of them told in one line, like "Read 3 files", and
// what it's told of its own background work, or asks and reports in its own name.
const SAID = /^[●⏺]\s+(.*)$/,
  TOOL =
    /^[A-Z][\w-]*(?: [A-Z][\w-]*)*\(|\(MCP\)\(|^(?:Running|Reading|Searching for|Editing|Writing|Read|Ran|Searched for|Edited|Wrote|Updated) \d+ (?:\w+ )?(?:files?|agents?|patterns?|commands?|directories|directory)(?:$|…|\s*\(|, [a-z ]+\d)|^(?:Background command|Agent|Task) "|^(?:Monitor event|API Error): |^How is Claude doing this session\?/;
// What ends its words: the result of a call, the input box, a spinner's line, or a rule.
const ENDS = /^\s*(?:⎿|[╭╰│┌└─━>❯✻✽✶✢·*]|$)/;

// The result of a call, right under it, so the line over it is the call, even one told in a sentence. A message to another
// session hides its call, and what's under the words then is the message, in quotes. Being interrupted is no call either.
const RESULT = /^\s*⎿(?!\s*(?:“|Interrupted))/;
// A picture being read, whose result is under a drawing of it. Its path can go on over more lines.
const LOOKS = /^Reading (?:[A-Za-z]:|~)?[\\/].*\.(?:png|jpe?g|gif|webp|bmp|svg|pdf)$/;
// How it quotes what you wrote.
const QUOTE = /^\s*▎/;

export function lastWords(screen, most = 320) {
  const lines = String(screen ?? "")
    .replace(/\r/g, "")
    .split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const first = SAID.exec(lines[i])?.[1];
    if (!first || TOOL.test(first)) continue;
    let said = [first.trim()],
      at = i + 1;
    const rest = () => {
      for (; at < lines.length && !ENDS.test(lines[at]) && /^\s/.test(lines[at]); at++) said.push(lines[at].trim());
    };
    rest();
    if (RESULT.test(lines[at] ?? "") || LOOKS.test(said.join(" "))) continue;
    if (said.every((line) => QUOTE.test(line))) {
      // Its own words are the paragraph after.
      while (at < lines.length && (!lines[at].trim() || QUOTE.test(lines[at]))) at++;
      said = [];
      rest();
      if (!said.length) continue;
    }
    const words = said
      .join(" ")
      .replace(/[*`]+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/ · summary$/, "");
    return words.length > most ? `${words.slice(0, most).replace(/\s+\S*$/, "")}…` : words;
  }
  return "";
}
