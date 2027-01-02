import { appHome, layout, readTextFile, writeTextFile } from "herdr";
import { noted, saveErrors } from "./shared/error-log.js";
import { retryDocs } from "./shared/fresh-engine.js";
import { pagesPlace, sidebarWidth } from "./shared/page-buttons.js";
import { findNode } from "./shared/sidebar.js";
import { onPc } from "./shared/where.js";

const PROBLEM = "mod tc-docs: Error blocking on a promise resulted in a dead lock";
const GAPS = [4000, 8000]; // Two then four ticks of the sidebar's error check between saves.
const STATUS_MS = 2000;

// A failed update can leave a working copy behind. Even a page from
// before this check registered itself in earlier("page"). The store alone can load before a deadlock.
function started() {
  if (!globalThis.tcDocsStarted) return globalThis.tcCarriesOn?.has("page") !== false;
  // Only a new page can say the buttons haven't started. Leave an older working copy alone.
  if (globalThis.tcDocsSidebarStarted !== false) return true;
  const sidebar = findNode(layout(), "sidebar"),
    pages = findNode(sidebar, "pages");
  return !pages || pages.hidden || sidebar.hidden || pagesPlace(sidebarWidth(sidebar)) === "top";
}

export async function tendDocs(now = Date.now(), cx) {
  const all = globalThis.tcPieces;
  if (!all?.of["tc-docs"] || now < all.docsStart?.next || started()) return;
  const start = (all.docsStart ??= { attempts: 0, failures: 0, next: 0 });
  const missed = () => {
    start.pending = null;
    start.failures++;
    noted({ panel: "tc-docs", says: "The sidebar couldn't check whether Docs started", trace: [] }, now);
  };
  // A sidebar reload can strand a check. Allow twice its timeout, then ignore even a late reply.
  if (start.pending) missed();
  if (start.failures >= 3) return;
  const check = (start.pending = {});
  start.next = now + 2 * STATUS_MS;
  const file = `${appHome()}/mods/tc-docs/start.json`;
  let was, missing;
  try {
    was = await readTextFile(file);
    if (start.pending !== check || started()) return;
    const { code, stdout } = await onPc("herdr-app", ["status"], { timeout: STATUS_MS });
    if (code !== 0) throw new Error("status failed");
    missing = JSON.parse(stdout).errors.some((error) => error === PROBLEM);
  } catch {
    if (start.pending === check) missed();
    return;
  }
  if (start.pending !== check || started()) return;
  start.failures = 0;
  const ours = was === null || /^\{"at":\d+,"attempt":[123]\}\n$/.test(was);
  if (!missing || !ours) {
    start.pending = null;
    // Home can answer before Herdr has reported the other copy's failure.
    const clean = start.clean ?? 0;
    start.next = ours && globalThis.tcDocsStarted && clean < GAPS.length ? now + GAPS[clean] : Infinity;
    start.clean = clean + 1;
    return;
  }
  start.clean = 0;
  const prior = start.attempts;
  const retry = async () => {
    if (start.pending !== check || started()) return;
    const attempt = ++start.attempts;
    start.next = attempt <= GAPS.length ? now + GAPS[attempt - 1] : Infinity;
    noted({ panel: "tc-docs", says: `${PROBLEM}, retry ${attempt} of 3`, trace: [] }, now);
    await writeTextFile(file, `${JSON.stringify({ at: now, attempt })}\n`, was);
  };
  start.next = now + 45_000; // A disk check can outlast the status command.
  try {
    if (globalThis.tcDocsStarted) await retryDocs(cx, retry);
    else await retry();
  } catch {
    noted({ panel: "tc-docs", says: "The sidebar couldn't request a Docs reload", trace: [] }, now);
  } finally {
    if (start.pending === check) {
      start.pending = null;
      if (start.attempts === prior) start.next = now + 60_000; // Leave a busy window alone for a minute.
    }
  }
  await saveErrors();
}
