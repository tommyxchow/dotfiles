// The last thing an agent said, out of its terminal's text. No Herdr imports, so Node can test it.

// Claude Code leads its own words with this dot, another one on a Mac, and a line it wraps is indented under it.
// The same dot leads a tool call, which has brackets, a few of them told in one line, like "Read 3 files", and
// what it's told of its own background work.
const SAID = /^\s{0,2}[●⏺]\s+(.*)$/, TOOL = /^[A-Z][\w-]*(?: [A-Z][\w-]*)*\(|\(MCP\)\(|^(?:Running|Reading|Searching for|Editing|Writing|Read|Ran|Searched for|Edited|Wrote|Updated) \d+ (?:\w+ )?(?:files?|patterns?|commands?|directories|directory)(?:$|…|\s*\(|, [a-z ]+\d)|^(?:Background command|Agent) "/;
// What ends its words: the result of a call, the input box, a spinner's line, or a rule.
const ENDS = /^\s*(?:⎿|[╭╰│┌└─━>❯✻✽✶✢·*]|$)/;

export function lastWords(screen, most = 320) {
  const lines = String(screen ?? "").replace(/\r/g, "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const first = SAID.exec(lines[i])?.[1];
    // The list of its subagents starts "● main ◯ reviewer".
    if (!first || TOOL.test(first) || first.includes("◯")) continue;
    const said = [first.trim()];
    for (let at = i + 1; at < lines.length && !ENDS.test(lines[at]) && /^\s/.test(lines[at]); at++) said.push(lines[at].trim());
    const words = said.join(" ").replace(/[*`]+/g, "").replace(/\s+/g, " ").trim();
    return words.length > most ? `${words.slice(0, most).replace(/\s+\S*$/, "")}…` : words;
  }
  return "";
}
