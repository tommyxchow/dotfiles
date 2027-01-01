// What the seal goes by in one window (mock-seal.js). ../mock.mjs writes the real one into each panel of that window, so this is for the tests.
export const RULES = {
  made: "/made", // The made-up home, which everything a panel reads, writes or works in is inside of.
  node: "/usr/bin/node",
  isShellOurs: true, // Whether a terminal opened with nothing to run has the made-up shell.
  agent: "/made/Developer/../repo/herdr-app/stand-ins.mjs",
};
