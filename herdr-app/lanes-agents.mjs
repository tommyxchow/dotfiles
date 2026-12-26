// The five agents of the made-up day in lanes-demo.mjs, for the drawings on the branch life-lanes only. It never lands.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { coreOf, start } from "./stand-ins.mjs";

const OPUS = { model: "Opus 5.6", effort: "high", ctx: "31% 124K/400K" };
const LIST = [
  {
    name: "hq",
    says: ["working", "done"],
    line: "Three sessions at work, two waiting on you",
    where: "",
    labels: { "tc.agent": "hq", ...OPUS },
  },
  {
    name: "folded-limits",
    under: "hq",
    says: ["working"],
    line: "Drawing both ways the folded sidebar can look",
    where: "folded-limits",
    labels: { "tc.step": "plan", "tc.goal": "The folded sidebar says how much is left", ...OPUS },
  },
  {
    name: "night-flowers",
    says: ["working", "blocked"],
    line: "Push it to main?",
    where: "night-flowers",
    labels: { "tc.step": "plan,build,review", "tc.goal": "Flowers close at night", ...OPUS },
  },
  {
    name: "quick-docs",
    under: "hq",
    says: ["working"],
    line: "Running the tests",
    where: "quick-docs",
    labels: { "tc.step": "plan,build,review", "tc.goal": "A long doc opens at once", ...OPUS },
  },
  {
    name: "bigger-batches",
    under: "hq",
    says: ["working"],
    line: "Turning spoons into cups",
    where: "bigger-batches",
    labels: { "tc.step": "plan,build", "tc.goal": "A recipe scales to any number of people", ...OPUS },
  },
  {
    name: "phone-plans",
    under: "hq",
    says: ["working"],
    line: "Reading what each plan costs with taxes",
    where: "errands",
    labels: { ...OPUS, effort: "medium" },
  },
];
const [, , dir, home] = process.argv.slice(1),
  at = await start(coreOf(dir), home, LIST);
writeFileSync(join(home, "made-up.json"), JSON.stringify(Object.values(at)));
