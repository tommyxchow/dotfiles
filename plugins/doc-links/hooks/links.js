// Finds the links to files in a reply, and writes each one's address the way every program reads it.

// Code is matched first, so a link in it is left as it's written. A block of code can open on a list's or a quote's line. Code in a
// line ends with its paragraph, list item, heading or table row, so a stray backtick hides nothing after that.
const FENCED = String.raw`(?:^|\n)[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)*(?<fence>\x60{3,}(?!\x60)(?![^\n]*\x60)|~{3,})[\s\S]*?(?:\n[ \t>]*\k<fence>[\x60~]*[ \t]*(?=\r?\n|$)|$)`,
  BREAK = String.raw`\n[ \t>]*(?:\r?\n|[-*+][ \t]|\d+[.)][ \t]|#{1,6}[ \t]|\||\x60{3}|~{3})`,
  TICKED = String.raw`(?<![\x60\\])(?<ticks>\x60+)(?!\x60)(?:(?!${BREAK})[\s\S])*?(?<!\x60)\k<ticks>(?!\x60)`,
  WORDS = String.raw`(?<!\\)!?\[(?<words>(?:\\[^\n]|[^\[\]\n\\]|\n(?!\s*\n)|\[(?:[^\[\]\n]|\[[^\[\]\n]*\])*\])*)\]`,
  WHOLE = String.raw`(?:file:\/\/\/|[A-Za-z]:[\\/]|~[\\/]|\/(?!\/))`,
  TO = String.raw`(?:<(?<spaced>${WHOLE}[^<>\n]*)>|(?<plain>${WHOLE}(?:[^\s()<>]|\([^\s()<>]*\))*))`,
  // A pull request's own page, as Herdr's shared/pull-address.js has it.
  PULL = String.raw`https?:\/\/[\w.:-]+\/[\w-]+\/[\w.-]+\/pull\/[1-9]\d{0,9}(?:\/(?:files|changes))?\/?`,
  // Consume other links and reference definitions whole so an address inside one never becomes another link.
  REF = String.raw`(?:^|\n)[ \t>]*\[[^\]\n]+\]:[^\n]*`,
  OTHER = String.raw`(?:<[^<>\n]*>|(?:[^\s()<>]|\([^\s()<>]*\))*)`,
  BARE = String.raw`<(?<auto>${PULL})>|(?<![^\s(*_"'])(?<bare>${PULL})(?=[)*_"']*[.,:;!?]?(?:\s|$))`,
  LINK = new RegExp(
    String.raw`${FENCED}|${TICKED}|${REF}|${WORDS}\(\s*(?:${TO}|(?<pull>${PULL}|<${PULL}>)|${OTHER})(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)|${BARE}`,
    "g",
  );

// What's already escaped stays so, and `#` starts the heading. `isAgain` gives another spelling of the same address.
export function addressOf(path, home, isAgain = false) {
  const bare = path
    .replace(/^file:\/\/\//i, "")
    .replace(/^~(?=[\\/])/, home)
    .replaceAll("\\", "/")
    .replace(/^\/+/, "")
    .replace(/^[a-z](?=:)/i, (drive) => (isAgain ? drive.toLowerCase() : drive.toUpperCase()));
  const first = isAgain && !/^[a-z]:/i.test(bare) ? 1 : 0; // With no drive, the first letter is escaped instead.
  return `file:///${first ? `%${bare.charCodeAt(0).toString(16)}` : ""}${encodeURI(bare.slice(first))
    .replace(/%25(?=[0-9a-f]{2})/gi, "%")
    .replace(/[()]/g, (one) => (one === "(" ? "%28" : "%29"))}`;
}

// The reply with each link to a file by its whole address, and those addresses with the pull requests it links to. A title on a link goes, since Claude Code writes it and
// the path out after the words.
export function withAddresses(text, home, isAgain, inHerdr = false) {
  const links = new Set();
  const drawn = text.replace(LINK, (all, ...rest) => {
    const { words, spaced, plain, pull, bare, auto } = rest.at(-1),
      path = spaced ?? plain,
      url = pull?.replace(/^<|>$/g, "") ?? (inHerdr && (bare ?? auto));
    if (url && !all.startsWith("!")) {
      links.add(url);
      if (inHerdr) {
        const changes = `${url}#herdr=changes`;
        links.add(changes);
        return `[${words ?? url} ↗](${url}) [Changes](${changes})`;
      }
    }
    if (!path || all.startsWith("!")) return all;
    const link = addressOf(path, home, isAgain);
    links.add(link);
    return `[${words}](${link})`;
  });
  return { drawn, links: [...links] };
}
