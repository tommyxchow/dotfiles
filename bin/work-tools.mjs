#!/usr/bin/env node
// Keeps an outside tool from reaching a work computer through a sync before Tommy has said it's fine there.
//
//   work-tools check <last> <target> <answers>    at work, before a sync: what commit <target> of this repo brings that
//                                                 <answers> doesn't settle. Run it where both commits are
//   work-tools answer fine|out <target> <answers> <name ...>    writes his pick down, only ever in his words
//   work-tools answer none <target> <answers> command:<name> ...    a session's own: a program the system has, or no program
//   work-tools look [answers]                     what this computer already has. It only reports
//   work-tools unlisted                           this checkout's tools that outside-tools.txt doesn't have
//
// Exit 0 is nothing to ask, 1 is something to ask or unlisted, 2 is a check that couldn't run, which is never a clean one.
//
// outside-tools.txt says what each tool sends and which are personal only. It's public, so it never says one is fine at
// work: only <answers> does, the work copy's own work-tools.txt. An answer keeps a copy of the row it was given for, so a
// row that changes later, like a tool that starts to send more or comes from somewhere new, is asked about again.
// docs/upstream.md, "sync from personal", says when each runs.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findTools, hostOf, jsonOf, repoOf, serverIds } from "./work-tools-find.mjs";

process.env.NoDefaultCurrentDirectoryInExePath = "1";

export const LIST = "outside-tools.txt";
const MARKS = new Set(["personal", "open"]),
  VERDICTS = /^(?:fine|out|none)$/;

const git = (args, options = {}) =>
  execFileSync("git", args, { maxBuffer: 1 << 29, stdio: ["pipe", "pipe", "pipe"], ...options });

// ---- The list and the answers

// name|mark|what it sends|ids
export function readRows(text, where = LIST) {
  const rows = [];
  for (const [at, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim() || line.startsWith("#")) continue;
    const parts = line.split("|").map((part) => part.trim());
    const [name, mark, sends, ids] = parts;
    if (parts.length !== 4 || !name || !MARKS.has(mark) || !sends || !ids)
      throw new Error(`${where} line ${at + 1} isn't "name|personal or open|what it sends|ids"`);
    rows.push({ name, mark, sends, ids: ids.toLowerCase().split(/\s+/), row: parts.join("|") });
  }
  return rows;
}

// fine|<the row> or out|<the row>, and none|<the row> for a program that's no outside tool. A line it can't read stops
// everything, since a pick that's skipped would be a guess.
export function readAnswers(text) {
  const answers = [];
  for (const [at, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim() || line.startsWith("#")) continue;
    const cut = line.indexOf("|"),
      verdict = line.slice(0, cut).trim();
    if (!VERDICTS.test(verdict)) throw new Error(`the answers' line ${at + 1} doesn't start with fine|, out| or none|`);
    answers.push({ verdict, ...readRows(line.slice(cut + 1), `the answers' line ${at + 1}, as`)[0] });
  }
  for (const { name } of answers)
    if (answers.filter((one) => one.name === name).length > 1) throw new Error(`the answers have ${name} twice`);
  return answers;
}

// ---- What a commit holds

export function filesAt(rev, cwd) {
  const listed = git(["ls-tree", "-r", "-z", rev], { cwd }).toString("utf8").split("\0").filter(Boolean),
    blobs = listed.map((line) => /^\d+ (\w+) (\w+)\t([^]*)$/.exec(line)).filter(([, type]) => type === "blob"),
    out = git(["cat-file", "--batch"], { cwd, input: blobs.map(([, , sha]) => `${sha}\n`).join("") });
  let at = 0;
  return blobs.map(([, , sha, file]) => {
    const end = out.indexOf(10, at),
      size = Number(out.toString("latin1", at, end).split(" ")[2]);
    if (!Number.isFinite(size)) throw new Error(`Git couldn't read ${file} (${sha})`);
    at = end + 1 + size + 1;
    return [file, out.subarray(end + 1, end + 1 + size)];
  });
}
const rowsIn = (files) => {
  const list = files.find(([file]) => file === LIST);
  if (!list) throw new Error(`that commit has no ${LIST}, so nothing says what is personal only`);
  return readRows(list[1].toString("utf8"));
};

// ---- What a sync brings that nobody has answered for

export function judge({ before, target, answers }) {
  const rows = rowsIn(target),
    { found, skipped } = findTools(target),
    old = findTools(before).found,
    answered = new Map(answers.flatMap((one) => one.ids.map((id) => [id, one]))),
    ofRow = new Map(rows.flatMap((row) => row.ids.map((id) => [id, row]))),
    asks = [],
    live = [],
    links = [],
    cleared = [],
    stayed = [];
  for (const row of rows) {
    const had = answers.find(({ name }) => name === row.name);
    if (had?.row !== row.row)
      asks.push({ ...row, was: had, at: [...new Set(row.ids.flatMap((id) => found.get(id)?.at ?? []))].slice(0, 4) });
  }
  for (const one of found.values()) {
    const answer = answered.get(one.id);
    if (answer?.verdict === "out" && one.live.length) live.push({ name: answer.name, id: one.id, files: one.live });
    // A site that's a tool's own address was asked about with the tool.
    const [kind, name] = one.id.split(/:(.*)/);
    if (kind === "site" && [`mcp:${name}`, `script:${name}`].some((id) => answered.has(id) || ofRow.has(id))) continue;
    if (answer?.verdict === "none" && !old.has(one.id)) cleared.push(name);
    if (answer || ofRow.has(one.id)) continue;
    if (!one.sure && old.has(one.id)) {
      if (kind !== "link") stayed.push(one.id);
    } else (kind === "link" ? links : asks).push({ name: one.id, at: one.at.slice(0, 4), sure: one.sure });
  }
  return { rows, asks, live, links, cleared, stayed, skipped };
}

const LIMITS = `What this can't see: it knows a fixed set of install commands, settings files and places a command can stand, so any other
passes. So does a tool that's only named in a sentence, one put together from pieces while a script runs, what a tool
on the list starts to send without its row changing, and what a plugin or skill does inside.`;

const say = (text) => process.stdout.write(`${text}\n`);
const places = (at) => (at.length ? `\n      in ${at.join(", ")}` : "");

function check([last, targetRev, file]) {
  const sha = (rev) =>
      git(["rev-parse", "--verify", "--end-of-options", `${rev}^{commit}`])
        .toString()
        .trim(),
    before = sha(last),
    target = sha(targetRev);
  // A mistyped place for the answers would look like a first sync, so it says which one it is.
  const answers = fs.existsSync(file) ? readAnswers(fs.readFileSync(file, "utf8")) : [];
  if (!answers.length) say(`No picks yet in ${file}, so this asks about every tool once.\n`);
  const { rows, asks, live, links, cleared, stayed, skipped } = judge({
    before: filesAt(before),
    target: filesAt(target),
    answers,
  });
  const group = (title, list, line) => {
    if (list.length) say(`${title}\n${list.map(line).join("\n")}\n`);
  };
  const listed = asks.filter(({ mark }) => mark);
  group(
    "Personal only, so it stays out unless Tommy says otherwise:",
    listed.filter(({ mark }) => mark === "personal"),
    (one) => `  ${one.name}: sends ${one.sends}${changed(one)}${places(one.at)}`,
  );
  group(
    "On the list, and Tommy hasn't said for work:",
    listed.filter(({ mark }) => mark === "open"),
    (one) => `  ${one.name}: sends ${one.sends}${changed(one)}${places(one.at)}`,
  );
  const broken = ({ name }) => name.startsWith("unread:");
  group(
    "Settings files it couldn't read. Read each yourself, and tell him what it turns on:",
    asks.filter(broken),
    (one) => `  ${one.name}`,
  );
  group(
    "Not on the list, so personal only too. Find out what it sends before you ask:",
    asks.filter((one) => !one.mark && one.sure && !broken(one)),
    (one) => `  ${one.name}${places(one.at)}`,
  );
  const program = ({ name }) => name.startsWith("command:"),
    unsure = asks.filter(({ mark, sure }) => !mark && !sure);
  group(
    "New packages and addresses. Read each place and ask him, with what's sent there if anything:",
    unsure.filter((one) => !program(one)),
    (one) => `  ${one.name}${places(one.at)}`,
  );
  group(
    "New programs, or words that look like one. Read each place. For one that's no outside tool, answer none yourself. Any other is his pick:",
    unsure.filter(program),
    (one) => `  ${one.name}  ${one.at.join(", ")}`,
  );
  group(
    "He said no to these, and a settings file would turn them on by itself. Take them out of it as it comes over:",
    live,
    (one) => `  ${one.name} (${one.id}) in ${one.files.join(", ")}`,
  );
  if (cleared.length) say(`A session said these new programs are no outside tool: ${cleared.join(", ")}\n`);
  if (links.length)
    say(
      `New pages a doc links to, which nothing here sends to: ${links.map(({ name }) => name.slice(5)).join(", ")}\n`,
    );
  // After the first sync he has seen them.
  if (stayed.length && !answers.length)
    say(`Here since before the last sync, so it doesn't ask about these: ${stayed.join(", ")}\n`);
  say(`${LIMITS} It skipped the ${skipped} test files.`);
  const stop = asks.length;
  say(
    stop
      ? `\nwork-tools: STOP, ${stop} to settle before this sync goes on (${target.slice(0, 9)}, ${rows.length} on the list)`
      : `\nwork-tools: nothing to ask in what it can see (${target.slice(0, 9)}, ${rows.length} on the list, ${answers.length} picks)`,
  );
  return stop ? 1 : 0;
}
function changed({ was, row, mark, sends, ids }) {
  if (!was || was.row === row) return "";
  const what = [
    was.mark !== mark && `it was ${was.mark}`,
    was.sends !== sends && `it sent ${was.sends}`,
    was.ids.join(" ") !== ids.join(" ") && `it came as ${was.ids.join(" ")}`,
  ].filter(Boolean);
  return `\n      He said ${was.verdict} when ${what.join(" and ")}`;
}

function answer([verdict, targetRev, file, ...names]) {
  const rows = rowsIn(
      filesAt(
        git(["rev-parse", "--verify", "--end-of-options", `${targetRev}^{commit}`])
          .toString()
          .trim(),
      ),
    ),
    text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ANSWERS_START;
  const said = readAnswers(text);
  const lines = names.map((name) => {
    if (name.startsWith("command:")) name = name.toLowerCase();
    // Only he can clear a tool, a package or an address, or take back what he said.
    if (verdict === "none") {
      const program = /^command:([\w.+-]+)$/.exec(name)?.[1],
        // What a listed tool is called, or one of its packages: @scope/x and x. The same for one he has answered.
        listed = [...rows, ...said.filter((one) => one.verdict !== "none")].some(
          (row) => row.name === program || row.ids.some((id) => id.split(/[:/]/).includes(program)),
        );
      if (!program || listed)
        throw new Error(`none is only for a program that's no outside tool, and ${name} is his to answer`);
    }
    const row = rows.find((one) => one.name === name);
    if (row) return [name, `${verdict}|${row.row}`];
    if (!/^[a-z-]+:[^\s|]+$/.test(name))
      throw new Error(`${name} isn't on the list, and isn't a name the check prints`);
    return [name, `${verdict}|${name}|personal|not on the list|${name}`];
  });
  const kept = text
      .split(/\r?\n/)
      .filter((line) => line.startsWith("#") || !lines.some(([name]) => name === line.split("|")[1]?.trim())),
    next = `${kept.join("\n").trimEnd()}\n${lines.map(([, line]) => line).join("\n")}\n`;
  readAnswers(next);
  fs.writeFileSync(file, next);
  say(`${file}: ${names.length} ${verdict}`);
  return 0;
}
const ANSWERS_START = `# Which outside tools are fine at work. Only my own word puts a line here, and this file never leaves the work copy.
# work-tools.mjs writes it: fine| or out|, then the tool's row in outside-tools.txt as it was when I answered.
`;

// ---- What this computer has

const HOME = os.homedir();
const read = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
};
function onPath(name) {
  const ends = process.platform === "win32" ? [".exe", ".cmd", ".bat", ".ps1", ""] : [""];
  return (process.env.PATH ?? "")
    .split(path.delimiter)
    .some((folder) => folder && ends.some((end) => fs.existsSync(path.join(folder, name + end))));
}
// Ids with every place each was found. A server can carry a key in its address or in what it's started with, so of those only
// the host, or an id the list already has, is ever kept. Any other goes by the name it has on this computer.
export function onComputer(rows, home = HOME) {
  const has = new Map(),
    listed = new Set(rows.flatMap(({ ids }) => ids)),
    add = (id, where) => {
      id = id.toLowerCase();
      if (!has.get(id)?.includes(where)) has.set(id, [...(has.get(id) ?? []), where]);
    },
    unread = [],
    json = (file) => {
      const text = read(path.join(home, file));
      if (!text) return undefined;
      try {
        return jsonOf(text);
      } catch {
        unread.push(`~/${file}`);
        return undefined;
      }
    },
    addServers = (servers, where, refused = () => false) => {
      for (const [name, server] of Object.entries(servers ?? {})) {
        if (!server || typeof server !== "object") continue;
        const ids = serverIds(name, server);
        if (refused(name, server.url)) continue;
        const known = [...ids, `mcp:${name.toLowerCase()}`].filter((id) => listed.has(id.toLowerCase()));
        for (const id of known.length
          ? known
          : [/^mcp:(?:[a-z0-9-]+\.)+[a-z]+$/i.test(ids[0]) ? ids[0] : `mcp:${name}`])
          add(id, where);
      }
    };
  for (const id of listed) if (id.startsWith("command:") && onPath(id.slice(8))) add(id, "installed");

  // Claude Code can't connect to a server its settings refuse. Any other program still can.
  const settings = json(".claude/settings.json") ?? {},
    denied = Array.isArray(settings.deniedMcpServers) ? settings.deniedMcpServers : [],
    fits = (pattern, url) => {
      const [first, ...rest] = pattern.split("*");
      if (!rest.length) return url === first;
      const last = rest.pop();
      let at = first.length;
      if (!url.startsWith(first)) return false;
      for (const part of rest) {
        at = url.indexOf(part, at);
        if (at < 0) return false;
        at += part.length;
      }
      return url.length - last.length >= at && url.endsWith(last);
    },
    refused = (name, url) =>
      denied.some(
        (one) =>
          one?.serverName === name ||
          (typeof one?.serverUrl === "string" && typeof url === "string" && fits(one.serverUrl, url)),
      );
  for (const [name, on] of Object.entries(settings.enabledPlugins ?? {}))
    if (on) add(`plugin:${name}`, "~/.claude/settings.json");
  for (const file of [".claude.json", ".claude2/.claude.json"]) {
    // It also lists every plugin there is, so only its servers count.
    const { mcpServers, projects } = json(file) ?? {};
    for (const servers of [mcpServers, ...Object.values(projects ?? {}).map((one) => one?.mcpServers)])
      addServers(servers, `~/${file}`, refused);
  }
  for (const file of [".config/opencode/opencode.json", ".config/opencode/opencode.jsonc", ".cursor/mcp.json"]) {
    const data = json(file) ?? {};
    addServers(data.mcp, `~/${file}`);
    addServers(data.mcpServers, `~/${file}`);
  }
  const codex = read(path.join(home, ".codex/config.toml"));
  for (const part of codex.split(/^(?=[ \t]*\[)/m)) {
    const name = /^\s*\[mcp_servers\.["']?([\w-]+)["']?\]/.exec(part)?.[1];
    if (!name) continue;
    const value = (key) => new RegExp(`^\\s*${key}\\s*=\\s*(\\[[^\\]]*|["'][^"']*)`, "m").exec(part)?.[1] ?? "",
      url = value("url").slice(1),
      args = [...value("args").matchAll(/["']([^"']*)["']/g)].map(([, one]) => one);
    addServers({ [name]: url ? { url } : { command: value("command").slice(1), args } }, "~/.codex/config.toml");
  }
  for (const name of Object.keys(json(".claude/plugins/installed_plugins.json")?.plugins ?? {}))
    add(`plugin:${name}`, "a Claude Code plugin");
  const skills = path.join(home, ".claude/skills");
  for (const name of fs.existsSync(skills) ? fs.readdirSync(skills) : []) {
    const repo = /^\s+github-repo:\s*(\S+)/m.exec(read(path.join(skills, name, "SKILL.md")))?.[1];
    if (repo) add(`skill:${repoOf(repo)}`, `the skill ${name}`);
  }
  return { has, unread };
}

function look(args) {
  const brief = args[0] === "--brief",
    file = args[brief ? 1 : 0],
    root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."),
    rows = readRows(fs.readFileSync(path.join(root, LIST), "utf8")),
    answers = file && fs.existsSync(file) ? readAnswers(fs.readFileSync(file, "utf8")) : [],
    { has, unread } = onComputer(rows),
    here = (ids) => [...new Set(ids.flatMap((id) => has.get(id) ?? []))],
    said = (name) => answers.find((one) => one.name === name)?.verdict;
  if (brief) {
    for (const row of rows) {
      const where = here(row.ids).join(", ");
      if (!where) continue;
      if (said(row.name) === "out")
        say(`  WARN  ${row.name} is here (${where}), and you said it stays off this computer`);
      else if (row.mark === "personal" && said(row.name) !== "fine")
        say(`  NOTE  ${row.name} is here (${where}), and it's personal only: say whether it stays`);
    }
    for (const one of unread) say(`  NOTE  ${one} couldn't be read, so what it connects to isn't checked`);
    return 0;
  }
  for (const row of rows) {
    const where = here(row.ids);
    if (where.length)
      say(
        `  ${(said(row.name) ?? (row.mark === "personal" ? "PERSONAL ONLY" : "not said")).padEnd(13)}  ${row.name}: ${where.join(", ")}; sends ${row.sends}`,
      );
  }
  const listed = new Set([...rows, ...answers].flatMap(({ ids }) => ids));
  for (const [id, where] of has) if (!listed.has(id)) say(`  not listed     ${id}: ${where.join(", ")}`);
  for (const one of unread) say(`  UNREAD         ${one}`);
  say(
    "\nIt looked at commands on the list, and at the MCP servers, plugins and skills of Claude Code, Codex, OpenCode and Cursor. It didn't look at apps, browser or VS Code extensions, or a project's own .mcp.json.",
  );
  return 0;
}

function unlisted() {
  const root = git(["rev-parse", "--show-toplevel"]).toString().trim(),
    names = git(["ls-files", "-co", "--exclude-standard", "-z"], { cwd: root }).toString().split("\0").filter(Boolean),
    files = [...new Set(names)]
      .filter((file) => fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile())
      .map((file) => [file, fs.readFileSync(path.join(root, file))]),
    // A work copy's own tools are in its picks.
    picks = files.find(([file]) => file === "work-tools.txt")?.[1].toString("utf8") ?? "",
    listed = new Set([...rowsIn(files), ...readAnswers(picks)].flatMap(({ ids }) => ids)),
    missing = [...findTools(files).found.values()].filter(({ id, sure }) => sure && !listed.has(id));
  for (const { id, at } of missing) say(`${id}  ${at.slice(0, 3).join(", ")}`);
  if (missing.length)
    say(`\nGive each a row in ${LIST}, or add its id to the row of the tool it belongs to. A new tool is personal.`);
  return missing.length ? 1 : 0;
}

function main([what, ...args]) {
  try {
    if (what === "check" && args.length === 3) return check(args);
    if (what === "answer" && args.length > 3 && VERDICTS.test(args[0])) return answer(args);
    if (what === "look") return look(args);
    if (what === "unlisted" && !args.length) return unlisted();
  } catch (error) {
    process.stderr.write(
      `work-tools: the check couldn't run, so nothing is cleared: ${String(error.stderr || error.message).trim()}\n`,
    );
    return 2;
  }
  process.stderr.write(
    "usage: work-tools check <last> <target> <answers>\n       work-tools answer fine|out <target> <answers> <name ...>\n       work-tools answer none <target> <answers> command:<name> ...\n       work-tools look [answers]\n       work-tools unlisted\n",
  );
  return 2;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main(process.argv.slice(2));
