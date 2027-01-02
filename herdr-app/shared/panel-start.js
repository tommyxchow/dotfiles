// Herdr gives a panel about half a second to load, and tries one that took longer once more. On a full computer that can be too long as well, and then
// its place stays empty for good: Tommy's first start of 2027 had no row with Home, Agents and Docs until its file was saved by hand. So whichever of our
// panels did start looks after the others. Saving a file in a panel's folder has Herdr load every copy of it again, which is quick, since the engine
// has its code by then.
//
// The sidebar and Docs read their code after they've loaded (herdr-app/pieces.mjs), so this is for what still goes wrong, and for the other panels.
// Take it out once a panel Herdr cut off at its start comes up by itself.

import { appHome, readTextFile, writeTextFile } from "herdr";
import { noted, saveErrors } from "./error-log.js";
import { reloadSafely } from "./fresh-engine.js";
import { onPc } from "./where.js";

const CUT = /^mod (tc-[a-z-]+): Error blocking on a promise resulted in a dead lock$/;
const LOOKS = [4000, 8000, 16_000, 32_000], // From one look to the next, as long as all is well. A minute after the start nothing here runs any more.
  TRIES = 3,
  BUSY = 5000, // Until the next try of one that had to wait for you, twice as long each time,
  BUSY_MOST = 60_000,
  LOST = 20_000; // A reload can take a look with it. After this long another panel may look.
const OURS = /^\{"at":\d+,"attempt":[1-3]\}\n$/;

// One for the whole engine, since every copy of every panel comes here.
const starts = () => (globalThis.tcStarts ??= { looks: 0, next: 0, asked: 0, waits: 0, tries: {} });

// Looks once, when it's time. It says how long until the next look, or null when there's none.
export async function lookAtStarts(cx, now = Date.now()) {
  const all = starts();
  if (all.looks >= LOOKS.length) return null;
  if (now < all.next) return all.next - now;
  if (all.asked && now - all.asked < LOST) return LOST;
  all.asked = now;
  const wait = (ms) => {
    all.asked = 0;
    all.next = now + ms;
    return ms;
  };
  const well = () => (++all.looks < LOOKS.length ? wait(LOOKS[all.looks]) : ((all.asked = 0), null));
  let cut;
  try {
    const { code, stdout } = await onPc("herdr-app", ["status"], { timeout: 10_000 });
    if (code !== 0) return well();
    cut = [...new Set(JSON.parse(stdout).errors.map((error) => CUT.exec(error)?.[1]))].filter(
      (mod) => mod && (all.tries[mod] ?? 0) < TRIES,
    );
  } catch {
    return well(); // A computer that's too full to say is asked again, and never for longer than one where all is well.
  }
  if (!cut.length) return well();
  let waited = false;
  for (const mod of cut) {
    const file = `${appHome()}/mods/${mod}/start.json`,
      was = await readTextFile(file).catch(() => null);
    if (was !== null && !OURS.test(was)) {
      all.tries[mod] = TRIES;
      continue;
    }
    const before = all.tries[mod] ?? 0;
    await reloadSafely(cx, async () => {
      const attempt = (all.tries[mod] = before + 1);
      noted(
        { panel: mod, says: `Herdr cut it off as it started, so it's loaded again, ${attempt} of ${TRIES}`, trace: [] },
        now,
      );
      // The reload can end this very look, so what comes next is settled first.
      wait(LOOKS[0] * attempt);
      await writeTextFile(file, `${JSON.stringify({ at: now, attempt })}\n`, was);
    }).catch(() => {});
    if ((all.tries[mod] ?? 0) === before) waited = true;
    else break; // The next look takes the next one. This one may be over already, if it's a copy of this panel that looks.
  }
  void saveErrors();
  if (!waited) {
    all.waits = 0;
    return all.next > now ? all.next - now : wait(LOOKS[0]);
  }
  return wait(Math.min(BUSY_MOST, BUSY * 2 ** all.waits++));
}

// Each copy of a panel calls this as it starts.
export function tendStarts(cx) {
  const look = async (cx) => {
    const next = await lookAtStarts(cx);
    if (next !== null) cx.timer.after(next, look);
  };
  cx.timer.after(LOOKS[0], look);
}
