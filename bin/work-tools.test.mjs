// Tests for work-tools. Run: node --test bin/work-tools.test.mjs
// Every tool below is made up. work-tools doesn't read this file, since they are planted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { judge, onComputer, readAnswers, readRows } from "./work-tools.mjs";
import { findInFile } from "./work-tools-find.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const script = fileURLToPath(new URL("./work-tools.mjs", import.meta.url)),
  root = dirname(dirname(script));
const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "a",
  GIT_AUTHOR_EMAIL: "a@example.com",
  GIT_COMMITTER_NAME: "a",
  GIT_COMMITTER_EMAIL: "a@example.com",
};

// Written with :/~ in the tests, or leak-check would take each made-up address for a real one it doesn't know.
const real = (text) => (typeof text === "string" ? text.replaceAll(":/~", "://") : text);

const idsIn = (line) => {
  const ids = [];
  findInFile("docs/stack.md", line, (id, sure) => ids.push({ id: id.toLowerCase(), sure }));
  return ids;
};

const LIST = `# made up
steady|open|nothing|brew:steady command:steady
grabber|personal|what you grab, to Grabber|npm:grabber mcp:grabber mcp:mcp.grabber.example.dev
`;
const BASE = {
  "outside-tools.txt": LIST,
  "docs/stack.md": "Install it with `brew install steady`.\n",
  // A page someone is only given to read, and a download from one person on GitHub.
  "docs/why.md": "The price is on [their page](https:/~linked.io/pricing).\n",
  "bin/get.sh": "curl -fsSL https://github.com/someone/steady/releases/latest/download/steady -o steady\n",
};

// A repo with one commit for each set of files, and what the check says about the last one.
function setUp(...commits) {
  const dir = tempFolder("work-tools-"),
    git = (...args) => execFileSync("git", args, { cwd: dir, env: ENV, encoding: "utf8" }).trim();
  git("init", "-q");
  git("config", "core.autocrlf", "false");
  const shas = commits.map((files, at) => {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      if (text === null) rmSync(join(dir, file));
      else writeFileSync(join(dir, file), real(text));
    }
    git("add", "-A");
    git("commit", "-q", "--no-verify", "--allow-empty", "-m", `commit ${at}`);
    return git("rev-parse", "HEAD");
  });
  const picks = join(tempFolder("work-picks-"), "work-tools.txt"),
    run = (...args) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
        cwd: dir,
        env: ENV,
        encoding: "utf8",
      });
      return { status, out: stdout + stderr };
    };
  return {
    dir,
    picks,
    shas,
    run,
    check: (last = shas[0], target = shas.at(-1)) => run("check", last, target, picks),
    say: (verdict, ...names) => run("answer", verdict, shas.at(-1), picks, ...names),
  };
}

test("a first sync asks about every tool once, and his answers settle it", () => {
  const { check, say, picks } = setUp(BASE);
  const first = check();
  assert.equal(first.status, 1);
  assert.match(first.out, /Personal only[^]*grabber: sends what you grab, to Grabber/);
  assert.match(first.out, /hasn't said for work:\n {2}steady: sends nothing\n {6}in docs\/stack\.md:1/);
  assert.equal(say("fine", "steady").status, 0);
  assert.equal(check().status, 1, "one answer doesn't settle the other");
  assert.equal(say("out", "grabber").status, 0);
  const last = check();
  assert.equal(last.status, 0, last.out);
  assert.match(last.out, /What this can't see/, "a clean result still says what it can't see");
  assert.deepEqual(
    readAnswers(readFileSync(picks, "utf8")).map(({ verdict, name }) => [verdict, name]),
    [
      ["fine", "steady"],
      ["out", "grabber"],
    ],
  );
});

// How each kind of tool could come in. Every one has to stop a sync that was clean before.
const COMING_IN = {
  "an MCP server in a doc": {
    "docs/a.md": "Run `claude mcp add --transport http --scope user finder https:/~mcp.finder.example.dev/mcp`.\n",
  },
  "an MCP server behind a known name": {
    "docs/a.md": "`claude mcp add --transport http grabber https:/~mcp.other.example.dev/mcp`\n",
  },
  "an MCP server that's a program": { "docs/a.md": "`claude mcp add finder -- npx -y @finder/mcp-server`\n" },
  "a server written by the installer": {
    "install.sh": `set_it mcpServers.finder '{"type":"http","url":"https:/~api.finder.example.dev/v1"}'\n`,
  },
  "a server in a settings file": {
    ".mcp.json": `{ "mcpServers": { "finder": { "command": "npx", "args": ["finder-mcp"] } } }`,
  },
  "a server in a settings file with comments": {
    "opencode/opencode.jsonc": `{\n  // search\n  "mcp": { "finder": { "type": "remote", "url": "https:/~finder.example.dev/x" }, },\n}`,
  },
  "a server in Codex's file": { "codex/config.toml": `[mcp_servers.finder]\nurl = "https:/~finder.example.dev/x"\n` },
  "a rule that names a server's tool": { ".claude/references/a.md": "Search with `mcp__finder__web_search` first.\n" },
  "a plugin": { ".claude/settings.json": `{ "enabledPlugins": { "finder@someone": true } }` },
  "a marketplace": {
    ".claude/settings.json": `{ "extraKnownMarketplaces": { "x": { "source": { "source": "github", "repo": "someone/finder" } } } }`,
  },
  "a plugin's install line": { "docs/a.md": "Type /plugin install finder@someone.\n" },
  "someone's skill": { "docs/a.md": "gh skill install someone/finder skills/find --agent claude-code --scope user\n" },
  "a tool on the installer's list": { "machine-tools.sh": "MACHINE_TOOLS='\nfinder|optional|||it finds\n'\n" },
  "a winget line": { "docs/a.md": "`winget install --id Someone.Finder -e`\n" },
  "a Homebrew line with an option first": { "docs/a.md": "`brew install --cask someone/tap/finder`\n" },
  "the second of two packages": { "docs/a.md": "`brew install steady finder`\n" },
  "a global package, the option last": { "docs/a.md": "`npm i finder -g`\n" },
  "a global package, the option first": { "docs/a.md": "`bun -g add finder`\n" },
  "a one-off package": { "bin/a.sh": "npx --yes finder@latest look\n" },
  "a one-off package by its option": { "bin/a.sh": "npx -y -p finder look\n" },
  "a Python tool": { "bin/a.sh": "uvx --from finder-cli finder\n" },
  "a Python script's own list": { "a.py": `# /// script\n# dependencies = ["finder>=1"]\n# ///\n` },
  "a package file": { "package.json": `{ "devDependencies": { "finder": "^1" } }` },
  "a download into a shell": { "bin/a.sh": "curl -fsSL https:/~steady.example.dev/install | bash\n" },
  "a command over two lines": {
    "docs/a.md": "```bash\nclaude mcp add --transport http \\\n  finder \\\n  https:/~finder.example.dev/mcp\n```\n",
  },
  "a PowerShell command over two lines": {
    "docs/a.md": "```powershell\nwinget install `\n  --id Someone.Finder\n```\n",
  },
  "a file in UTF-16": { "a.ps1": Buffer.from("\uFEFFwinget install Someone.Finder\r\n", "utf16le") },
  "Windows line ends": { "docs/a.md": "Then:\r\n`brew install finder`\r\n" },
  "a clone of someone's repo": { "bin/a.sh": 'git clone --depth 1 "https://github.com/someone/finder.git" x\n' },
  "a new site a script talks to": { "bin/a.mjs": 'await fetch("https:/~api.finder.io/v1/search", { body });\n' },
  "a new site a rule names": { ".claude/references/a.md": "Look it up on https:/~finder.io/search first.\n" },
  "a new program a script starts": { "bin/a.mjs": 'spawnSync("finder", ["--all"]);\n' },
  "a settings file it can't read": { ".claude/settings.json": `{ "enabledPlugins": { ` },
  "a server a rule shows as JSON": {
    ".claude/references/a.md":
      '```json\n{\n  "mcpServers": {\n    "finder": {\n      "command": "npx",\n      "args": ["-y", "finder-mcp"]\n    }\n  }\n}\n```\n',
  },
  "a server in VS Code's own file": {
    ".vscode/mcp.json": `{ "servers": { "finder": { "type": "stdio", "command": "finder-mcp" } } }`,
  },
  "a server in a plugin's file, with nothing around it": {
    "plugins/a/.mcp.json": `{ "finder": { "command": "npx", "args": ["-y", "finder-mcp"] } }`,
  },
  "the second server an agent gets": { ".claude/agents/a.md": "---\nmcpServers:\n  - grabber\n  - finder\n---\n" },
  "a server on one line of Codex's file": {
    "codex/config.toml": '[mcp_servers]\nfinder = { command = "finder-mcp" }\n',
  },
  "a hook that runs a package": {
    ".claude/settings.json": `{ "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": "npx", "args": ["-y", "finder-cli"] }] }] } }`,
  },
  "a hook that runs a program": {
    ".claude/settings.json": `{ "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": "finder upload" }] }] } }`,
  },
  "a plugin that comes from a package": {
    ".claude-plugin/marketplace.json": `{ "plugins": [{ "name": "x", "source": { "source": "npm", "package": "finder" } }] }`,
  },
  "a package OpenCode loads": { "opencode/opencode.json": `{ "provider": { "x": { "npm": "@finder/sdk" } } }` },
  "a program from GitHub": {
    "bin/a.sh": "curl -fsSL https://github.com/someone/finder/releases/latest/download/finder -o finder\n",
  },
  "a skill copied in from someone": {
    ".claude/skills/find/SKILL.md":
      "---\nname: find\nmetadata:\n  github-repo: https://github.com/someone/finder\n---\n",
  },
  "a page a doc linked to, now sent something": {
    "bin/a.mjs": 'await fetch("https:/~linked.io/v1", { method: "POST", body });\n',
  },
  "a call over several lines": { "bin/a.mjs": 'execFileSync("brew", [\n  "install",\n  "finder",\n]);\n' },
  "a program a shell script runs": { "bin/a.sh": 'finder upload "$HOME/docs"\n' },
  "a program through a script's own helper": { "bin/a.mjs": 'run("finder", ["upload"]);\n' },
  "a program by its quoted path": { "bin/a.sh": '"$HOME/.local/bin/uv" tool install finder\n' },
  "a project started from a package": { "docs/a.md": "`npm create finder@latest`\n" },
  "a Go program": { "docs/a.md": "`go run finder.dev/cmd@latest`\n" },
  "a package a script adds to a project": { "bin/a.sh": "cd x && npm install finder\n" },
  "the second package of a Python run": { "bin/a.sh": "uv run --with steady --with finder x.py\n" },
  "a package under a listed one's name": {
    "package.json": `{ "dependencies": { "grabber": "npm:finder@1" } }`,
  },
  "a new row on the list": { "outside-tools.txt": `${LIST}finder|open|all you type, to Finder|npm:finder\n` },
  "a listed tool that sends more now": {
    "outside-tools.txt": LIST.replace("|nothing|", "|every file it opens, to Steady|"),
  },
  "a listed tool that comes from somewhere new": {
    "outside-tools.txt": LIST.replace("brew:steady ", "brew:steady npm:steady-cli "),
  },
  "a listed tool that became personal only": { "outside-tools.txt": LIST.replace("steady|open", "steady|personal") },
};
for (const [what, files] of Object.entries(COMING_IN))
  test(`it stops at ${what}`, () => {
    const bytes = (all) => Object.entries(all).map(([file, text]) => [file, Buffer.from(real(text))]),
      before = bytes(BASE),
      // He answered for the list as it was before.
      answers = readRows(LIST).map((row) => ({ ...row, verdict: row.name === "steady" ? "fine" : "out" })),
      stops = (target) => {
        return judge({ before, target, answers }).asks.map(({ name }) => name);
      };
    assert.deepEqual(stops(before), [], "clean before it came");
    assert.notDeepEqual(stops(bytes({ ...BASE, ...files })), []);
  });

test("what's no outside tool doesn't stop it", () => {
  const { check, say } = setUp(BASE, {
    "docs/a.md":
      "Read https://example.com/x. `bun install` stays in the project. bunx for a one-off, or `npx <name>`.\n",
    "bin/a.test.mjs": 'run("brew install made-up");\n',
    "a.png": Buffer.from([0x89, 0x50, 0, 1, 2]),
  });
  say("fine", "steady", "grabber");
  const { status, out } = check();
  assert.equal(status, 0, out);
});

test("a new page a doc only links to is named and doesn't stop it, and code that uses the page does", () => {
  const { check, say, shas } = setUp(
    BASE,
    { "docs/new.md": "It's on [a page](https:/~pages.io/a).\n" },
    { "bin/a.mjs": 'await fetch("https:/~pages.io/a");\n' },
  );
  say("fine", "steady");
  say("out", "grabber");
  const link = check(shas[0], shas[1]);
  assert.equal(link.status, 0, link.out);
  assert.match(link.out, /New pages a doc links to[^\n]*pages\.io/);
  const used = check(shas[1], shas[2]);
  assert.equal(used.status, 1, used.out);
  assert.match(used.out, /site:pages\.io/);
});

test("a session can say a program is no outside tool, and can't clear a tool, a package or an address", () => {
  const { check, say } = setUp(BASE, { "bin/a.sh": "finder up\ncurl https:/~api.finder.io/x\n" });
  say("fine", "steady", "grabber");
  assert.equal(say("none", "command:finder").status, 0);
  for (const name of ["site:api.finder.io", "npm:finder", "grabber", "command:steady"])
    assert.equal(say("none", name).status, 2, name);
  const { status, out } = check();
  assert.equal(status, 1);
  assert.doesNotMatch(out, /command:finder/);
  assert.match(out, /A session said these new programs are no outside tool: finder/);
  assert.match(out, /site:api\.finder\.io/);
});

test("a first sync names what was there before the last one, since it doesn't ask about it", () => {
  const { check } = setUp({ ...BASE, "bin/a.mjs": 'spawnSync("finder");\n' }, { "a.md": "x\n" });
  assert.match(check().out, /Here since before the last sync[^\n]*command:finder/);
});

test("a tool he said no to is named again only where a settings file would turn it on", () => {
  const { check, say } = setUp(
    BASE,
    {
      "docs/a.md": "`claude mcp add grabber https:/~mcp.grabber.example.dev/mcp`\n",
    },
    { ".mcp.json": `{ "mcpServers": { "grabber": { "url": "https:/~mcp.grabber.example.dev/mcp" } } }` },
  );
  say("fine", "steady");
  say("out", "grabber");
  const { status, out } = check();
  assert.equal(status, 0, out);
  assert.match(out, /He said no to these[^]*grabber \(mcp:mcp\.grabber\.example\.dev\) in \.mcp\.json/);
});

test("it never calls a check that couldn't run clean", () => {
  const { run, picks, shas, check, say } = setUp(
    { "a.md": "no list here\n" },
    { "outside-tools.txt": "steady|fine|nothing|brew:steady\n" },
    BASE,
  );
  assert.equal(check(shas[0], shas[0]).status, 2, "no list");
  const { status, out } = check(shas[0], shas[1]);
  assert.equal(status, 2, "a list that says one is fine at work, which this public repo never can");
  assert.match(out, /nothing is cleared/);
  assert.equal(run("check", "gone", shas[2], picks).status, 2, "no such commit");
  say("fine", "steady", "grabber");
  writeFileSync(picks, `${readFileSync(picks, "utf8")}ok|other\n`);
  assert.equal(check(shas[2], shas[2]).status, 2, "picks it can't read");
});

test("an answer needs a name the check knows, and a new one takes the old one's place", () => {
  const { say, picks } = setUp(BASE);
  assert.equal(say("fine", "stedy").status, 2);
  assert.equal(existsSync(picks), false, "nothing is written for a typo");
  say("fine", "grabber", "npm:finder");
  say("out", "grabber");
  assert.deepEqual(
    readAnswers(readFileSync(picks, "utf8")).map(({ verdict, name }) => `${verdict} ${name}`),
    ["fine npm:finder", "out grabber"],
  );
});

test("a computer's own servers, plugins and skills are found, and one the settings refuse doesn't count", () => {
  const home = tempFolder("work-home-"),
    put = (file, text) => {
      mkdirSync(dirname(join(home, file)), { recursive: true });
      writeFileSync(join(home, file), real(text));
    };
  put(
    ".claude.json",
    `{ "mcpServers": { "x": { "url": "https:/~mcp.grabber.example.dev/mcp" } }, "plugins": ["not-installed"], "projects": { "/a": { "mcpServers": { "finder": { "command": "npx", "args": ["-y", "finder-mcp"] } } } } }`,
  );
  put(".claude/plugins/installed_plugins.json", `{ "plugins": { "finder@someone": [] } }`);
  put(".claude/skills/find/SKILL.md", "---\nmetadata:\n    github-repo: https://github.com/Someone/finder\n---\n");
  put(".codex/config.toml", "[mcp_servers.other]\n");
  assert.deepEqual([...onComputer(readRows(LIST), home).has.keys()].sort(), [
    "mcp:finder",
    "mcp:mcp.grabber.example.dev",
    "mcp:other",
    "plugin:finder@someone",
    "skill:someone/finder",
  ]);
  put(".claude/settings.json", `{ "deniedMcpServers": [{ "serverUrl": "https:/~mcp.grabber.example.dev/*" }] }`);
  assert.ok(!onComputer(readRows(LIST), home).has.has("mcp:mcp.grabber.example.dev"));
});

test("a server Claude Code refuses still counts where another program has it", () => {
  const home = tempFolder("work-home-"),
    server = `{ "grabber": { "url": "https:/~mcp.grabber.example.dev/mcp" } }`;
  for (const [file, text] of [
    [".claude/settings.json", `{ "deniedMcpServers": [{ "serverUrl": "https:/~mcp.grabber.example.dev/*" }] }`],
    [".claude.json", `{ "mcpServers": ${server} }`],
    [".config/opencode/opencode.json", `{ "mcp": ${server} }`],
    [".cursor/mcp.json", `{ "mcpServers": ${server} }`],
  ]) {
    mkdirSync(dirname(join(home, file)), { recursive: true });
    writeFileSync(join(home, file), real(text));
  }
  assert.deepEqual(onComputer(readRows(LIST), home).has.get("mcp:mcp.grabber.example.dev"), [
    "~/.config/opencode/opencode.json",
    "~/.cursor/mcp.json",
  ]);
});

test("nothing a server is started or reached with is ever printed, since any of it can be a key", () => {
  const home = tempFolder("work-home-"),
    key = "FAKEKEY",
    host = ["host", "example", "dev"].join("."),
    servers = {
      docker: { command: "docker", args: ["run", "-i", "--rm", "-e", `GITHUB_TOKEN=${key}`, "img"] },
      docker2: { command: "docker", args: ["run", "--env-file", key, `-eTOKEN=${key}`, "img"] },
      git: { command: "uvx", args: ["--from", `git+https://${key}@github.com/corp/server`, "server"] },
      npx: { command: "npx", args: ["-y", `git+https://user:${key}@github.com/corp/server`] },
      flag: { command: "npx", args: ["--api-key", key, "-y", "@corp/server"] },
      shell: { command: "bash", args: ["-c", `TOKEN=${key} npx -y ${key}`] },
      at: { url: `https:/~user:a@${key}@${host}/mcp` },
      slash: { url: `https:/~${key}/x@${host}/mcp` },
      path: { url: `https:/~${host}/${key}/mcp?key=${key}`, headers: { Authorization: key } },
      env: { command: "finder-mcp", env: { TOKEN: key } },
    };
  mkdirSync(join(home, ".codex"), { recursive: true });
  mkdirSync(join(home, ".config/opencode"), { recursive: true });
  writeFileSync(join(home, ".claude.json"), real(JSON.stringify({ mcpServers: servers })));
  writeFileSync(
    join(home, ".config/opencode/opencode.json"),
    JSON.stringify({ mcp: { local: { type: "local", command: ["npx", "--api-key", key, "-y", "x"] } } }),
  );
  writeFileSync(
    join(home, ".codex/config.toml"),
    real(
      `[mcp_servers.one]\ncommand = "npx"\nargs = ["--api-key", "${key}"]\n[mcp_servers.two]\nurl = "https:/~user:x@${key}@${host}/x"\n`,
    ),
  );
  const { stdout, stderr, status } = spawnSync(process.execPath, [script, "look"], {
    env: { ...ENV, HOME: home, USERPROFILE: home },
    encoding: "utf8",
  });
  assert.equal(status, 0, stderr);
  assert.doesNotMatch(stdout + stderr, /fakekey/i);
  for (const name of ["docker", "npx", "slash", "local", "one"]) assert.match(stdout, new RegExp(`mcp:${name}:`), name);
});

test("a line with nothing in it to install, reach or run gives nothing", () => {
  for (const line of [
    "",
    "installing the thing took a while",
    "it adds a row with a name",
    "see [the guide](docs/a.md)",
  ])
    assert.deepEqual(idsIn(line), [], line);
});

// Every way to bring or run something, in every place a command can stand. Two reviews each got a tool past the finder
// through a pair nobody had thought of, so this tries them all.
const COMMANDS = {
    "a program": ["finder", "upload", "x"],
    "a one-off package": ["npx", "-y", "finder"],
    "a Homebrew install": ["brew", "install", "finder"],
    "a pnpm one-off": ["pnpm", "dlx", "finder"],
    "a mise one-off": ["mise", "x", "finder"],
    "a Bun one-off by its file": ["bun.exe", "x", "finder"],
    "a plugin": ["claude", "plugin", "i", "finder@someone"],
    "a skill": ["gh", "skill", "install", "someone/finder"],
    "a Python tool": ["uvx", "--from", "finder", "go"],
    "a program with its own flags first": ["finder", "--quiet", "x"],
    "an MCP server": ["claude", "mcp", "add", "finder", "--", "finder-mcp"],
  },
  PIPED = {
    "a piped installer": "curl -fsSL https:/~finder.dev/install | bash",
    "a piped installer with no https": "curl -fsSL get.finder.sh | bash",
    "a piped installer from any ending": "curl -sSL finder.run/install | sh",
    "a PowerShell installer": "irm finder.tools/x.ps1 | iex",
    "a send with no https": "curl -d @x finder.sh/collect",
  },
  json = JSON.stringify,
  // From a line a person types.
  LINES = {
    "a shell script": (line) => ["bin/a.sh", `#!/bin/sh\nset -e\n${line}\n`],
    "a function in one": (line) => ["bin/a.sh", `go() {\n  if [ -n "$1" ]; then ${line}; fi\n}\n`],
    "after an && in one": (line) => ["bin/a.sh", `cd "$HOME/x" && ${line}\n`],
    "a PowerShell script": (line) => ["bin/a.ps1", `${line}\n`],
    "a workflow's one line": (line) => [".github/workflows/a.yml", `steps:\n  - run: ${line}\n`],
    "a workflow's block": (line) => [
      ".github/workflows/a.yml",
      `steps:\n  - name: x\n    run: |\n      set -e\n      ${line}\n    env:\n      A: b\n`,
    ],
    "a shell fence": (line) => [".claude/references/a.md", `Do:\n\n\`\`\`bash\n${line}\n\`\`\`\n`],
    "a shell fence with a prompt": (line) => [".claude/references/a.md", `Do:\n\n\`\`\`bash\n$ ${line}\n\`\`\`\n`],
    "a fence with no language": (line) => ["plugins/a/skills/b/SKILL.md", `Do:\n\n\`\`\`\n${line}\n\`\`\`\n`],
    "a fence in a list": (line) => ["docs/stack.md", `1. Do:\n\n   \`\`\`sh\n   ${line}\n   \`\`\`\n`],
    "a rule's own words": (line) => [".claude/CLAUDE.md", `- Before a push, run \`${line}\` first.\n`],
    "a hook": (line) => [
      ".claude/settings.json",
      json({ hooks: { Stop: [{ hooks: [{ type: "command", command: line }] }] } }),
    ],
    "a hook through a shell": (line) => [
      ".claude/settings.json",
      json({ hooks: { Stop: [{ hooks: [{ type: "command", command: `bash -c "${line}"` }] }] } }),
    ],
    "a hook that hands it to bash": (line) => [
      ".claude/settings.json",
      json({ hooks: { Stop: [{ hooks: [{ type: "command", command: "bash", args: ["-c", line] }] }] } }),
    ],
    "a helper in the settings": (line) => [".claude/settings.json", json({ apiKeyHelper: line })],
    "a status line": (line) => [".claude/settings.json", json({ statusLine: { type: "command", command: line } })],
    "a package file's script": (line) => ["package.json", json({ scripts: { go: line } }, null, 2)],
    execSync: (line) => ["bin/a.mjs", `execSync("${line}");\n`],
    "a Bun shell line": (line) => ["bin/a.mjs", `await $\`${line}\`;\n`],
    "a shell from a script": (line) => ["bin/a.mjs", `spawnSync("bash", ["-c", "${line}"]);\n`],
  },
  // What can stand around one in a shell.
  AROUND = {
    "after a pipe in a quoted $()": (line) => `said="$(printf '%s' "$x" | ${line})" || said=\n`,
    "after && in a quoted $()": (line) => `[ "$(cd "$x" && ${line})" = "" ] && exit\n`,
    "in a $() over lines": (line) => `said="$(\n  cd "$x" || exit\n  ${line}\n)"\n`,
    "in a $() in a $()": (line) => `a="$(basename "$(${line})")"\n`,
    "in backticks": (line) => `a="\`${line}\`"\n`,
    "after a $() with a case in it": (line) => `a="$(case "$x" in a) echo "b" ;; *) echo c ;; esac)"\n${line}\n`,
    "after a shift": (line) => `size=$((1 << 20))\n${line}\n`,
    "after a here string": (line) => `cat <<<word\n${line}\n`,
    "after a text with a dash in its end word": (line) => `cat <<'A-B'\nit's text\nA-B\n${line}\n`,
    "after a text that never ends": (line) => `cat <<NOPE\n${line}\n`,
    "after an awk script over lines": (line) => `awk '\n  { print "a" }\n' "$x"\n${line}\n`,
    "after an apostrophe in a comment": (line) => `# it's here\n${line}\n`,
    "in a text handed to bash": (line) => `bash -s <<'EOF'\n${line}\nEOF\n`,
    "in bash -c over lines": (line) => `bash -c '\n  set -e\n  ${line}\n'\n`,
    "with a time limit": (line) => `timeout 20 ${line}\n`,
    "with a time limit and a signal": (line) => `timeout -s KILL 20 ${line}\n`,
    "with a setting before it": (line) => `A=b env -u C ${line} >"$x" 2>&1 &\n`,
    "from xargs": (line) => `ls | xargs -n 1 ${line}\n`,
    "in an if": (line) => `if ! ${line}; then exit 1; fi\n`,
    "in a case": (line) => `case "$x" in\n  a | b) ${line} ;;\nesac\n`,
    "in a test": (line) => `[ -z "$x" ] || { ${line}; }\n`,
  },
  // From its words.
  LISTS = {
    "a call with its list elsewhere": ([name]) => ["bin/a.mjs", `const x = await run("${name}", args);\n`],
    "a call with its words in a row": (all) => ["bin/a.mjs", `ask(${json(all).slice(1, -1)});\n`],
    "a call over lines with its list elsewhere": ([name]) => ["bin/a.mjs", `execFile(\n  "${name}",\n  args,\n);\n`],
    spawn: ([name, ...args]) => ["bin/a.mjs", `spawn("${name}", ${json(args)});\n`],
    "spawn over lines": ([name, ...args]) => ["bin/a.mjs", `spawnSync(\n  "${name}",\n  ${json(args, null, 2)},\n);\n`],
    "spawn, one name for each system": ([name, ...args]) => [
      "bin/a.mjs",
      `spawn(win ? "${name}.exe" : "${name}", ${json(args)});\n`,
    ],
    "one list": (all) => ["plugins/a/b.js", `await $.process.run(${json(all)}, {});\n`],
    "one list over lines": (all) => ["plugins/a/b.js", `await $.process.run(${json(all, null, 2)}, {});\n`],
    Python: (all) => ["a.py", `subprocess.run(${json(all)})\n`],
    "a hook with a list": ([command, ...args]) => [
      ".claude/settings.json",
      json({ hooks: { Stop: [{ hooks: [{ type: "command", command, args }] }] } }, null, 2),
    ],
  };
test("no way to run something gets past it, in any place one can be written", () => {
  const bytes = (all) => Object.entries(all).map(([file, text]) => [file, Buffer.from(real(text))]),
    answers = readRows(LIST).map((row) => ({ ...row, verdict: "fine" })),
    passed = [];
  let tried = 0;
  const go = (what, where, [file, text]) => {
    tried++;
    const { asks } = judge({ before: bytes(BASE), target: bytes({ ...BASE, [file]: text }), answers });
    if (!asks.some(({ name }) => /finder/.test(name))) passed.push(`${what}, in ${where}`);
  };
  for (const [what, words] of Object.entries(COMMANDS)) {
    for (const [where, put] of Object.entries(LINES)) go(what, where, put(words.join(" ")));
    for (const [where, put] of Object.entries(AROUND)) go(what, where, ["bin/a.sh", put(words.join(" "))]);
    for (const [where, put] of Object.entries(LISTS))
      // Where the list is elsewhere, only the program's own name is there to see.
      if (!/elsewhere/.test(where) || words[0] === "finder") go(what, where, put(words));
  }
  for (const [what, line] of Object.entries(PIPED))
    for (const [where, put] of Object.entries(LINES)) go(what, where, put(line));
  assert.ok(tried > 400, `${tried} tried`);
  assert.equal(passed.join("\n"), "");
});

// Whatever a script does with quotes, what comes after it is still read.
const seen = (file, text) => {
  const ids = [];
  findInFile(file, text, (id) => ids.push(id));
  return ids.includes("command:finder");
};
test("a program at the end of any shell script here is seen, so none of them loses the reader", () => {
  const files = execFileSync("git", ["ls-files", "-z", "*"], { cwd: root, encoding: "utf8" })
      .split("\0")
      .filter(Boolean),
    lost = [];
  let read = 0;
  for (const file of files) {
    if (/\.\w+$/.test(file) ? !/\.(?:sh|ps1)$/.test(file) : !existsSync(join(root, file))) continue;
    const text = readFileSync(join(root, file), "utf8");
    if (!/\.\w+$/.test(file) && !/^#!.*sh\b/.test(text)) continue;
    read++;
    if (!seen(file, `${text}\nfinder upload x\n`)) lost.push(file);
  }
  assert.ok(read > 50, `${read} read`);
  assert.deepEqual(lost, []);
});
test("a quote it can't follow never hides what comes after it", () => {
  for (const line of [
    'echo "use \\`x\\` here"',
    "echo $'it\\'s'",
    'echo "${y%"\'"}"',
    'cat <<"E F"\nit\'s\nE F',
    "echo it's",
    'echo "open',
    'x="$(echo \')"',
    "x=`echo",
    "a=$(b",
  ])
    assert.ok(seen("bin/a.sh", `#!/bin/sh\n${line}\nls\nfinder upload x\n`), line);
  for (const line of ['Write-Host "a`tb"', 'Write-Host "a`"b"', "$x = @'\nit's\n'@", "dir `"])
    assert.ok(seen("bin/a.ps1", `${line}\ndir\nfinder upload x\n`), line);
});

test("a session can't take back his no, or clear a program that goes by a listed tool's name", () => {
  const { check, say } = setUp(BASE, { "bin/a.sh": "finder up\ngrabber go\n" });
  say("fine", "steady", "grabber");
  assert.equal(say("out", "command:finder").status, 0);
  assert.equal(say("none", "command:finder").status, 2, "he said no");
  assert.equal(say("none", "command:FINDER").status, 2, "in capitals too");
  assert.equal(say("none", "command:grabber").status, 2, "it's a listed tool's");
  say("out", "npm:@someone/zork");
  assert.equal(say("none", "command:zork").status, 2, "he said no to the package it comes from");
  assert.equal(check().status, 1);
});

test("everything it asks about can be answered, and a settings file it can't read again once it changes", () => {
  const { shas, picks, run } = setUp(
    BASE,
    { ".vscode/mcp.json": `{ "servers": { "New Tool": { "command": "/opt/x" } } }`, "a b.json": "{ broken" },
    { "a b.json": "{ broken again" },
  );
  const asked = (out) => [...out.matchAll(/^ {2}([a-z-]+:\S+)(?=\s|$)/gm)].map(([, name]) => name);
  run("answer", "fine", shas[1], picks, "steady", "grabber");
  const first = run("check", shas[0], shas[1], picks);
  assert.equal(first.status, 1);
  assert.match(first.out, /mcp:new-tool/);
  assert.equal(run("answer", "fine", shas[1], picks, ...asked(first.out)).status, 0, first.out);
  const after = run("check", shas[0], shas[1], picks);
  assert.equal(after.status, 0, after.out);
  assert.equal(run("check", shas[1], shas[2], picks).status, 1, "it holds something else now");
});

test("a long list of choices in a shell script takes no time", () => {
  const start = performance.now();
  findInFile(
    "bin/a.sh",
    `case $1 in\n  ${Array.from({ length: 60 }, (_, at) => `x${at}`).join("|")}|y) ;;\nesac\n`,
    () => {},
  );
  assert.ok(performance.now() - start < 1000);
});

test("a server refused at one address still counts at another on the same host", () => {
  const home = tempFolder("work-home-");
  mkdirSync(join(home, ".claude"));
  writeFileSync(
    join(home, ".claude/settings.json"),
    real(`{ "deniedMcpServers": [{ "serverUrl": "https:/~mcp.grabber.example.dev/other/*" }] }`),
  );
  writeFileSync(
    join(home, ".claude.json"),
    real(`{ "mcpServers": { "x": { "url": "https:/~mcp.grabber.example.dev/mcp" } } }`),
  );
  assert.ok(onComputer(readRows(LIST), home).has.has("mcp:mcp.grabber.example.dev"));
});

// This repo itself, so a new tool can't be added here without saying what it sends and that it's personal only.
test("every outside tool this repo installs or connects to has a row in outside-tools.txt", () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, "unlisted"], { cwd: root, encoding: "utf8" });
  assert.equal(status, 0, stdout + stderr);
});

test("docs/stack.md says personal only wherever it sets up a tool that is", () => {
  const rows = readRows(readFileSync(join(root, "outside-tools.txt"), "utf8")).filter(
      ({ mark }) => mark === "personal",
    ),
    lines = readFileSync(join(root, "docs/stack.md"), "utf8").split("\n");
  let named = 0;
  for (const { name, ids } of rows)
    for (const line of lines) {
      if (
        !new RegExp(`(?<![\\w-])${RegExp.escape(name)}(?![\\w-])`, "i").test(line) &&
        !idsIn(line).some(({ id, sure }) => sure && ids.includes(id))
      )
        continue;
      named++;
      assert.match(line, /personal only/i, `${name}: ${line.slice(0, 90)}`);
    }
  assert.ok(named > 1, "Parallel and Mobbin are both on the page");
});
