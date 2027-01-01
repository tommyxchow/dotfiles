#!/usr/bin/env node
// words: makes the doc "Words you can say" in ~/docs, a line for each word with a set meaning. The installer runs it.
//
// Nothing is written twice. A rule says "when I say `resync`", in backticks, and its bold opening is what the page shows; a skill's
// name is its word and the first sentence of its description the meaning. So a changed rule changes the page at the next install.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SAID = /\bI say ((?:(?:, or |, | or )?`[^`]+`)+)/g;

// One rule each: a bullet, a step, a table row or a paragraph, on one line however it was wrapped.
const rulesIn = (text) =>
  text
    .replace(/\r/g, "")
    .split(/\n(?=\s*(?:\n|[-|#]|\d+\. ))/)
    .map((rule) => rule.replace(/\s+/g, " ").trim());

const sentence = (words) => {
  const clean = words.trim().replace(/[.:,]$/, "");
  return `${clean[0].toUpperCase()}${clean.slice(1)}.`;
};

/** The words a rule file gives a meaning: [{ word, means }]. */
export function wordsIn(text) {
  const found = [];
  for (const rule of rulesIn(text))
    for (const [, said] of rule.matchAll(SAID))
      for (const [, word] of said.matchAll(/`([^`]+)`/g)) {
        const bold = /\*\*(.+?)\*\*/.exec(rule)?.[1];
        const cell = rule.startsWith("|") ? rule.split("|")[1].split(", when I say")[0] : undefined;
        const means = bold ?? cell;
        if (!means) throw new Error(`the rule for \`${word}\` has no bold opening to say what it gives`);
        found.push({ word, means: sentence(means.replace(`\`${word}\` `, "")) });
      }
  return found;
}

/** A skill's word, from the top of its SKILL.md. */
export function skillWord(text) {
  const field = (name) => new RegExp(`^${name}: (.*)$`, "m").exec(text.replace(/\r/g, ""))[1];
  const about = field("description")
    .replace(/^'(.*)'$/, "$1")
    .replaceAll("''", "'");
  return { word: field("name"), means: sentence(about.split(/(?<=[.!?]) /)[0]) };
}

const filesIn = (folder, kind = ".md") =>
  fs
    .readdirSync(folder)
    .filter((name) => name.endsWith(kind))
    .sort()
    .map((name) => path.join(folder, name));

/** Every word in the repo, by where it works. */
export function allWords(repo) {
  const read = (...files) => files.flatMap((file) => wordsIn(fs.readFileSync(file, "utf8")));
  const skills = path.join(repo, "plugins/tc/skills");
  return [
    ["In any session", read(path.join(repo, ".claude/CLAUDE.md"), ...filesIn(path.join(repo, ".claude/references")))],
    ["To HQ", read(...filesIn(path.join(skills, "hq/references")))],
    ["In the dotfiles repo", read(path.join(repo, "CLAUDE.md"))],
    [
      "Skills, in any session",
      fs
        .readdirSync(skills)
        .sort()
        .map((name) => path.join(skills, name, "SKILL.md"))
        .filter((file) => fs.existsSync(file))
        .map((file) => skillWord(fs.readFileSync(file, "utf8"))),
    ],
  ];
}

// Words of one rule share a line.
const rows = (words) =>
  [...Map.groupBy(words, ({ means }) => means)].map(
    ([means, same]) => `| ${same.map(({ word }) => `\`${word}\``).join(" or ")} | ${means.replaceAll("|", "\\|")} |`,
  );

export const page = (groups) => `# Words you can say

Verdict: good, nothing for you

## Where it stands

${groups.reduce((sum, [, words]) => sum + words.length, 0)} words have a set meaning, and plain words work just as well.

**Why you have this:** On December 31 you asked "do we have like a dictionary now stored somewhere or something?"

${groups.map(([name, words]) => `## ${name}\n\n| Say | What you get |\n| --- | --- |\n${rows(words).join("\n")}`).join("\n\n")}

## For the next session

\`bin/words.mjs\` in dotfiles writes this page at each install, so change the rule or the skill and never this file.
`;

/** Writes the page, and only when it says something new, since Docs lists a doc that was written as changed. */
export function save(repo, docs) {
  const file = path.join(docs, "words-you-can-say", "plan.md"),
    text = page(allWords(repo));
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return true;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const wrote = save(path.dirname(path.dirname(fileURLToPath(import.meta.url))), path.join(os.homedir(), "docs"));
    console.log(`  OK    the doc "Words you can say" ${wrote ? "was brought up to date" : "is up to date"}`);
  } catch (error) {
    console.log(`  WARN  the doc "Words you can say" wasn't written: ${error.message}`);
  }
}
