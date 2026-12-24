// What a link is to, asked for as you rest on one: a web page's title, or what GitHub says of a pull request. tip.js calls `lookUp` once a
// tooltip shows, never for a page of links ahead, and nothing waits for it: the tooltip has the address meanwhile, and keeps it when there's no
// answer. mods/tc-side/link-title.mjs does the asking, and link-asks.js says what may be asked at all.

import { appHome, checking, exec } from "herdr";
import { githubOf, mayAsk } from "./link-asks.js";

// One for all our panels, which share an engine. By the link without what's after its #, which no site is told: { at, waits, says }, `says`
// being what the script printed, or null for no answer.
const kept = (globalThis.tcLinkLooks ??= new Map());
const MOST = 500,
  // Where a pull request stands changes, and a page that didn't answer may the next time.
  STANDS = 5 * 60_000,
  PAGE = 24 * 60 * 60_000,
  // `gh` can be renewing your sign-in, and one that's killed halfway signs you out. A page has its own short limit in the script.
  LIMIT = 5 * 60_000,
  LOOK = 50;
const keyOf = (link) => link.replace(/#.*$/, "");

const may = new Map(); // A page asks about every link it draws, each time.
export function canLookUp(link) {
  if (!may.has(link)) {
    if (may.size >= MOST) may.clear();
    const kind = githubOf(link)?.kind;
    may.set(link, kind ? kind !== "file" : mayAsk(link));
  }
  return may.get(link);
}

// What was found, or null: { title } for a page, and with `kind` and where it stands for what's on GitHub.
export const foundOf = (link) => kept.get(keyOf(link))?.says ?? null;
export function isDue(link, now = Date.now()) {
  if (!canLookUp(link)) return false;
  const had = kept.get(keyOf(link));
  return !had || had.waits || now - had.at > (had.says && !had.says.kind ? PAGE : STANDS);
}

// `still()` says whether anyone is still resting on it, and it's drawn again only then.
export function lookUp(link, cx, still = () => true) {
  if (checking() || !isDue(link)) return;
  const key = keyOf(link),
    had = kept.get(key);
  cx.spawn(async (cx) => {
    if (had?.waits && Date.now() - had.at < LIMIT) while (kept.get(key) === had && still()) await cx.sleep(LOOK);
    else await ask(key, had?.says ?? null);
    if (still()) cx.notify();
  });
}
async function ask(key, before) {
  if (kept.size >= MOST) kept.clear();
  kept.set(key, { at: Date.now(), waits: true, says: before });
  let says = null;
  try {
    const { code, stdout } = await exec("node", [`${appHome()}/mods/tc-side/link-title.mjs`, key], { timeout: LIMIT });
    says = code === 0 ? JSON.parse(stdout) : null;
  } catch {
    /* No answer is an answer: it stays the address. */
  }
  kept.set(key, { at: Date.now(), waits: false, says: says?.title ? says : null });
}
