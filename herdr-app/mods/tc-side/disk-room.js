// How little free disk is little, for the computer's card (usage-foot.js) and for HQ (bin/disk-care.mjs). It goes by room and not by share,
// since a big disk that's 93% full still has room for weeks. Under 30 GB a build or a Git clone here can run out halfway, and under 15 Windows
// has no room for its own updates and memory.
const GB = 2 ** 30;
export const LOW = 30 * GB,
  FULL = 15 * GB;
export const roomOf = (free) => (free < FULL ? "full" : free < LOW ? "low" : null);
