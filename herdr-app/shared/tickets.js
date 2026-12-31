// The number an agent's work goes by, for its row in the sidebar: its pull request's, or else its ticket's. No tracker is known here, so a
// ticket's page comes from the list of work your own command prints for the board on Home (tc-docs/board-source.js). No Herdr imports, so Node can test it.

// { "ABC-123": "https://…" }, told by the board each time its command has run.
export const TICKETS = "tc.tickets";
export const ticketLinks = (cards) =>
  Object.fromEntries(cards.flatMap(({ number, link }) => (number && link ? [[number.toUpperCase(), link]] : [])));

const KEY = /(?<![A-Za-z\d])[A-Za-z][A-Za-z\d]{1,9}-\d+(?![A-Za-z\d])/g;
// { says, url } of the first ticket's number in `names`, its branch and its doc's folder, or in its `title`. One the board knows counts however
// it's written. Any other has to be in capitals, or a branch called round-4 would be one, and it's only words, with nowhere to go. In a title
// nothing else counts, since "Fix the UTF-8 export" is about no ticket.
export function ticketIn(names, title, links = {}) {
  const inThem = (some) => some.flatMap((name) => name?.match(KEY) ?? []),
    keys = inThem(names),
    known = [...keys, ...inThem([title])].find((key) => Object.hasOwn(links, key.toUpperCase())),
    key = known?.toUpperCase() ?? keys.find((one) => one === one.toUpperCase());
  return key ? { says: key, url: links[key] ?? null } : null;
}
