// The made-up home photos.sh photographs, so two sets differ only by the code
// and nothing real is ever in one. Run: node photos-demo.mjs <empty folder>
//
// It holds docs of each kind, and a repo with a change of each kind in it. With
// `agent <state> <title> <line>` it stands in for a session instead: it reports
// that state to Herdr, prints the line, and waits.

import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const plan = `# Stop the nav flicker on sign-in

Verdict: needs you: 1

**TL;DR**

- **The nav shows the logged-out links for a moment** after someone signs in.
- **It should wait for the session** before it draws.

## 1. What shows while it waits?

- **a. The nav's own shape, in gray.** Recommended: nothing jumps when the links arrive; drops the empty bar.
- **b. An empty bar.** Simpler, and the links pop in.
- **c. The old links.** What it does now.

## Acceptance

1. Signing in never shows a logged-out link.
2. A slow session shows the gray shape for as long as it takes.
`;
const report = `# Which invoices fail to export

Verdict: good, nothing for you

**TL;DR**

- **6 of 1,204 failed,** all with no email on the customer.

## Where they fail

| Step | Failed | Time |
|---|---|---|
| Read | 0 | 80 ms |
| Check | 6 | 12 ms |
| Write | 0 | 1.4 s |

The check reads the email before it knows there is one:

\`\`\`js
const to = invoice.customer.email.trim();
\`\`\`
`;
const guide = `# How a release goes out, from the last commit to the note customers read\n\nVerdict: good, nothing for you\n\nEach step waits for the one before it.\n`;
const DOCS = { "nav-flicker/plan.md": plan, "invoice-export/report-failed-invoices.md": report, "releases/guide.md": guide };

const lines = (n, of) => Array.from({ length: n }, (_, i) => of(i + 1)).join("\n") + "\n";
const invoice = (total) => lines(60, (i) => (i === 30 ? `  return ${total};` : `  // line ${i} of the invoice total`));
const LONG = "src/components/invoices/customer-email-address-verification-banner.test.tsx";
// One file of each other kind, so a photo of Files shows its icons.
const KINDS = { ".gitignore": "dist\n", "index.html": "<main></main>\n", "package.json": "{}\n", "pnpm-lock.yaml": "lockfileVersion: '9.0'\n", "release.sh": "git push\n", "src/logo.svg": "<svg/>\n", "src/seed.sql": "select 1;\n", "src/shop.css": "main {}\n", "src/totals.py": "print(1)\n", "src/worker.go": "package main\n" };
const COMMITTED = { "src/nav.js": "export const links = [];\n", "src/invoice.js": invoice("sum(rows)"), "src/old-export.js": lines(8, (i) => `export const step${i} = ${i};`), [LONG]: "test.todo('shows the banner');\n", "README.md": "# Shop\n", ...KINDS };
const CHANGED = { "src/nav.js": "export const links = null; // until the session loads\nexport const waiting = () => links === null;\n", "src/invoice.js": invoice("sum(rows) - discount"), [LONG]: lines(12, (i) => `test('shows the banner for case ${i}', () => {});`), "src/skeleton.js": lines(5, (i) => `export const bar${i} = "gray";`) };

function build(home) {
  const put = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
  // Noon yesterday, since a time of day would differ between two sets.
  const when = new Date();
  when.setDate(when.getDate() - 1);
  when.setHours(12, 0, 0, 0);
  for (const [name, text] of Object.entries(DOCS)) {
    put(join(home, "docs", name), text);
    utimesSync(join(home, "docs", name), when, when);
  }
  const repo = join(home, "Developer/shop");
  const git = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=Demo", "-c", "user.email=demo@example.com", "-c", "commit.gpgsign=false", ...args], { stdio: "ignore" });
  for (const [name, text] of Object.entries(COMMITTED)) put(join(repo, name), text);
  git("init", "-b", "main");
  git("add", ".");
  git("commit", "-m", "feat(shop): add the nav and the invoice total", "--date", when.toISOString());
  for (const [name, text] of Object.entries(CHANGED)) put(join(repo, name), text);
  rmSync(join(repo, "src/old-export.js"));
}

const [first, state, title, line] = process.argv.slice(2);
if (first === "agent") {
  const said = Buffer.from(line).toString("base64");
  process.stdout.write(`\x1b]7501;state=${state}:app=claude-code:msg=${said}\x1b\\\x1b]0;${title}\x07\x1b[2J\x1b[H\x1b[?25l● ${line}\n`);
  setInterval(() => {}, 1e6);
} else build(first);
