// Finds the project of the docs that neither a live session nor the log's last days tell, with doc-projects.mjs, which reads the
// whole log, the docs and each repo's commits. That runs once for all of them, then once a day, and sooner when one
// that's still without was saved since, and never in a draw. What it found is kept with what the page found itself.

import { appHome, exec } from "herdr";
import { folders } from "./shared/docs-open.js";

const ASKED = "docs.placed-at",
  FAILED = "docs.placing-failed", // "1" until a look has come back with an answer.
  DAY = 86_400_000,
  AGAIN = 10 * 60_000, // As a doc being written is saved over and over.
  LIMIT = 60_000;

// When it was last asked, by any page, or 0. One ahead of now is a changed clock.
export function askedAt(now = Date.now()) {
  const at = Number(localStorage.getItem(ASKED)) || 0;
  return at > now ? 0 : at;
}
export function isDue(docs, hasPlace, now = Date.now()) {
  const waited = now - askedAt(now);
  if (waited >= DAY) return true;
  if (waited < AGAIN) return false;
  return localStorage.getItem(FAILED) === "1" || docs.some((doc) => doc.at > now - waited && !hasPlace(doc));
}
// [path, project] for each, or null when it couldn't be asked.
export async function findPlaces(now = Date.now()) {
  localStorage.setItem(ASKED, String(now)); // Before it's back, so no other page asks too.
  localStorage.setItem(FAILED, "1"); // Before too, since a restart meanwhile ends it. It's tried again in ten minutes, not tomorrow.
  try {
    const { code, stdout, stderr } = await exec("node", [`${appHome()}/mods/tc-docs/doc-projects.mjs`, ...folders()], {
      timeout: LIMIT,
    });
    if (code !== 0) throw new Error(String(stderr).trim().split("\n")[0]);
    const found = Object.entries(JSON.parse(stdout));
    localStorage.setItem(FAILED, "");
    return found;
  } catch (err) {
    console.log(`tc-docs: can't tell which project the older docs are from: ${err?.message ?? err}`);
    return null;
  }
}
