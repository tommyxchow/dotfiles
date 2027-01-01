import { appHome, readTextFile, writeTextFile } from "herdr";
import { noted, saveErrors } from "./shared/error-log.js";
import { onPc } from "./shared/where.js";

const PROBLEM = "mod tc-docs: Error blocking on a promise resulted in a dead lock";
const GAPS = [4000, 8000]; // Two then four ticks of the sidebar's error check between saves.
const STATUS_MS = 2000;

// A failed update can leave a working copy behind. Even a page from
// before this check registered itself in earlier("page"). The store alone can load before a deadlock.
const started = () => globalThis.tcDocsStarted || globalThis.tcCarriesOn?.has("page") !== false;

export async function tendDocs(now = Date.now()) {
  const all = globalThis.tcPieces;
  if (!all?.of["tc-docs"] || started()) return;
  const start = (all.docsStart ??= { attempts: 0, failures: 0, next: 0 });
  if (now < start.next) return;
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
  start.pending = null;
  start.next = Infinity;
  if (!missing || (was !== null && !/^\{"at":\d+,"attempt":[123]\}\n$/.test(was))) return;
  const attempt = ++start.attempts;
  noted({ panel: "tc-docs", says: `${PROBLEM}, retry ${attempt} of 3`, trace: [] }, now);
  try {
    await writeTextFile(file, `${JSON.stringify({ at: now, attempt })}\n`, was);
  } catch {
    noted({ panel: "tc-docs", says: "The sidebar couldn't request a Docs reload", trace: [] }, now);
  }
  if (attempt <= GAPS.length) start.next = now + GAPS[attempt - 1];
  await saveErrors();
}
