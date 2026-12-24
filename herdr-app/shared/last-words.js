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

// The bubble of Claude Code's /buddy pet stands at the end of the same lines, and a table's edge looks the same.
const BUBBLE = /(?:^|\s{2,})[╭│╰┌└├].*$/;
const linesOf = (screen) =>
  String(screen ?? "")
    .replace(/\r/g, "")
    .split("\n");

// Where the last thing it said starts, and its first paragraph as lines, or null with none in sight.
function lastSaid(lines) {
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
    return { from: i, said };
  }
  return null;
}

// Between one sentence and the next, which the space in "e.g. Windows" isn't.
const SENTENCES = /(?<=[.!?]["”’')\]]*)(?<!\b(?:[eE]\.g|[iI]\.e|[vV]s|[aA]pprox)\.)\s+(?=["“'(]?[A-Z\d~/])/;
export function lastWords(screen, most = 320) {
  const words = (lastSaid(linesOf(screen))?.said ?? [])
    .join(" ")
    .replace(/[*`]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ · summary$/, "");
  if (words.length <= most) return words;
  // A long first sentence goes on to its end, since a card shows only whole ones.
  const [first] = words.split(SENTENCES);
  return first.length >= most ? first : `${words.slice(0, most).replace(/\s+\S*$/, "")}…`;
}

// Those words as a card shows them: whole sentences, as many as fit in about four lines and always the first, since one cut partway tells you nothing.
export function wholeSentences(words, most = 200) {
  const all = words.split(SENTENCES);
  if (all.length > 1 && all.at(-1).endsWith("…")) all.pop(); // The one `lastWords` cut.
  let said = all.shift();
  while (all.length && said.length + 1 + all[0].length <= most) said += ` ${all.shift()}`;
  return said;
}

// What it asks you, when its last words are a question, or null. A close often has more under its question: the choices, what was checked,
// a link, or a command to run. None of those is a sentence it says after it, so the question still counts as its last words. One that goes
// on talking doesn't ask, whatever it asked before.
const BULLET = /^\s*(?:[-•]|\d{1,3}\.)\s+/,
  // "a. Yes", "(A) Yes", "a (recommended): yes" and "Option A: yes".
  CHOICE = /^(?:option\s+)?\(?[a-z](?:[.):]|\s\()/i,
  CHECKS = /^Checks:/,
  SENTENCE = /[.!:;…]["”’')\]]*$|[.!?]["”’')\]]*\s+["“'(]?[A-Z]/,
  ASKS = /\?["”’')\]]*$/;
const PROMPT = /^❯\s*\S/,
  RULE = /^─{10}/;
export function lastAsk(screen) {
  const lines = linesOf(screen).map((line) => line.replace(BUBBLE, "").replace(/[*`]+/g, "")),
    // A message longer than the screen starts above it.
    from = lastSaid(lines)?.from ?? (lines.some((line) => SAID.test(line)) ? -1 : 0);
  if (from < 0) return null;
  // Its paragraphs, and each item of a list as one.
  const parts = [];
  let at = from,
    fresh = true;
  for (; at < lines.length; at++) {
    const line = at === from ? lines[at].replace(SAID, "  $1") : lines[at];
    if (line.trim() && (!/^\s/.test(line) || /^\s*⎿/.test(line))) break;
    if (!line.trim()) fresh = true;
    else {
      if (fresh || BULLET.test(line)) parts.push(line.trim());
      else parts[parts.length - 1] += ` ${line.trim()}`;
      fresh = false;
    }
  }
  // You wrote something since, over the line its input box starts with.
  for (; at < lines.length && !RULE.test(lines[at]); at++) if (PROMPT.test(lines[at])) return null;
  let last = parts.pop();
  const under = (part) => {
    const words = part.replace(BULLET, "");
    return CHECKS.test(words) || CHOICE.test(words) || !SENTENCE.test(words);
  };
  while (last && !ASKS.test(last) && !TOOL.test(last) && under(last)) last = parts.pop();
  if (!last || !ASKS.test(last)) return null;
  // Only the question, with the sentence before it where it's too short to say what it's about.
  const said = last.replace(/\s+/g, " ").replace(BULLET, "").split(SENTENCES);
  let asks = said.pop();
  while (said.length && asks.length < 15) asks = `${said.pop()} ${asks}`;
  return asks.replace(/^Next: /, "").replace(/^./, (letter) => letter.toUpperCase());
}
