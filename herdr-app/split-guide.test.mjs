// The split of docs/mods.md loses nothing: it stops at a paragraph it can't place, and a line that's gone or there twice is found.
import assert from "node:assert/strict";
import { test } from "node:test";
import { faults, paragraphs, split } from "./split-guide.mjs";

const OLD = `# Changing a thing

Verdict: nothing for you.

- **Cats** sleep.
  They sleep a lot.
  - Even at noon.

- \`dogs\` run.
- **What a drawing costs.** Read this:
  - **Paint** is dear.
    Very.
  - **Paper** is cheap.
Loose words after the list.

## In a box

A box has six sides.

- **Cats** like one.

### Its lid

It opens.
`;
const PAGES = [
  {
    file: "pets",
    title: "Pets",
    says: "Who lives here.",
    parts: { "Those that run": ["`dogs` run"], "Those that don't": ["Cats"] },
  },
  {
    file: "cost",
    title: "Cost",
    says: "What it takes.",
    parts: { "": ["What a drawing costs.", "Paper"], Dear: ["Paint"] },
  },
  { file: "box", title: "Boxes", says: "All of one.", parts: { "": ["## In a box"] } },
];
const at = (name) => `herdr-app/guide/${name}.md`;

test("each paragraph goes whole to its page, in the order its page has", () => {
  const { files, unused } = split(OLD, PAGES);
  assert.deepEqual(unused, []);
  assert.equal(
    files[at("pets")].slice(files[at("pets")].indexOf("## ")),
    "## Those that run\n\n- `dogs` run.\n\n## Those that don't\n\n- **Cats** sleep.\n  They sleep a lot.\n  - Even at noon.\n",
  );
  assert.match(
    files[at("cost")],
    /Read this:\n {2}- \*\*Paper\*\* is cheap\.\nLoose words after the list\.\n\n## Dear\n\n {2}- \*\*Paint\*\* is dear\.\n {4}Very\.\n$/,
  );
  assert.match(
    files[at("box")],
    /\n## In a box\n\nA box has six sides\.\n\n- \*\*Cats\*\* like one\.\n\n### Its lid\n\nIt opens\.\n$/,
  );
  assert.deepEqual(faults(OLD, files), []);
});

test("the list keeps the old guide's top and names each page with its parts", () => {
  const list = split(OLD, PAGES).files["docs/mods.md"];
  assert.ok(list.startsWith("# Changing a thing\n\nVerdict: nothing for you.\n\n"));
  assert.match(
    list,
    /\[Pets\]\(\.\.\/herdr-app\/guide\/pets\.md\)\.\*\* Who lives here\. Its parts: "Those that run", "Those that don't"\./,
  );
  assert.match(list, /"In a box", "Its lid"/);
});

test("a paragraph with no place stops it, by its line, and so does one with two", () => {
  assert.throws(
    () => split(OLD.replace("- `dogs`", "- **Birds** fly.\n- `dogs`"), PAGES),
    /docs\/mods\.md:9 has no place: - \*\*Birds\*\* fly/,
  );
  assert.throws(() => split(OLD.replace("**Paper**", "**Parchment**"), PAGES), /docs\/mods\.md:13 has no place/);
  assert.throws(() => split(`${OLD}\n## New part\n\nWords.\n`, PAGES), /has no place: ## New part/);
  const twice = [...PAGES, { file: "more", title: "", says: "", parts: { "": ["Cats sl"] } }];
  assert.throws(() => split(OLD.replace("**Cats** sleep", "**Cats sleep**"), twice), /fits 2 places/);
  assert.throws(() => split(OLD.replace("- `dogs` run.", "- **Cats** eat."), PAGES), /2 paragraphs start with "Cats"/);
});

test("one that's gone from the guide is told and stops nothing", () => {
  assert.deepEqual(split(OLD.replace("- `dogs` run.\n", ""), PAGES).unused, ["`dogs` run"]);
});

test("a line that's lost, there twice or torn from its paragraph is found", () => {
  const changed = (page, from, to) => {
    const { files } = split(OLD, PAGES);
    assert.ok(files[at(page)].includes(from));
    return faults(OLD, { ...files, [at(page)]: files[at(page)].replace(from, to) }).join("\n");
  };
  assert.match(changed("pets", "  They sleep a lot.\n", ""), /mods\.md:6 was there 1 times and is now 0 times/);
  assert.match(
    changed("pets", "- `dogs` run.\n", "- `dogs` run.\n- `dogs` run.\n"),
    /mods\.md:9 was there 1 times and is now 2 times/,
  );
  assert.match(changed("cost", "    Very.\n", "\n    Very.\n"), /mods\.md:11 is whole in 0 pages/);
  assert.match(changed("box", "six", "five"), /A box has six sides/);
  const { files } = split(OLD, PAGES);
  delete files["docs/mods.md"];
  assert.match(faults(OLD, files).join("\n"), /mods\.md:3 was there 1 times and is now 0 times: Verdict/);
});

test("a paragraph starts on the line it's told by", () => {
  assert.deepEqual(
    paragraphs(OLD).all.map((one) => one.at),
    [5, 9, 10, 11, 13, 16],
  );
});
