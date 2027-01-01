// What a session of the made-up Herdr can be put in by hand (mock.mjs), in the order its strip lists them. No Herdr imports, since
// the sessions themselves read it too (../../stand-ins.mjs). `line` is what it says then.
export const STATES = [
  { id: "working", label: "Working", says: ["working"], line: "Running the tests" },
  { id: "waits", label: "Waiting for its CI", says: ["working"], line: "1 shell still running", runs: "Watch CI" },
  { id: "asks", label: "Asking you", says: ["working", "blocked"], line: "Push it to main?" },
  {
    id: "permission",
    label: "Asking to run a command",
    says: ["working", "blocked"],
    line: "approve Bash: node scripts/send-receipts.mjs --since yesterday",
  },
  { id: "done", label: "Finished", says: ["working", "done"], line: "The footer shows this year" },
  {
    id: "question",
    label: "Finished with a question",
    says: ["working", "done"],
    line: "Every total rounds the same way now. Want me to push it to main?",
  },
  { id: "idle", label: "Stopped partway", says: ["working", "idle"], line: "" },
  {
    id: "limit",
    label: "At its usage limit",
    says: ["working", "error"],
    line: "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)",
  },
  { id: "error", label: "Failed", says: ["working", "error"], line: "API Error: 529 Overloaded" },
  { id: "closed", label: "Closed", says: [] },
];

// What a page reads, by the seal's name for it (../../mock/mock-seal.js), in words for the strip. Each can be made to take forever or to fail.
export const READS = [
  { id: "sessions", label: "Sessions" },
  { id: "docs", label: "Docs and plans" },
  { id: "git", label: "Changes and files" },
  { id: "log", label: "Activity" },
  { id: "reviews", label: "Pull requests" },
  { id: "pushes", label: "Pushes and their CI" },
  { id: "cloud", label: "Cloud sessions" },
  { id: "spent", label: "Usage" },
  { id: "machine", label: "This computer" },
];
