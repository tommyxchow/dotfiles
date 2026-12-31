// What a text installs, connects to, runs or sends to, for work-tools.mjs. It needs nothing beside itself.
//
// It goes by what can act and not by what's known to be bad: every command that brings a package, every settings entry that
// starts or reaches something, every program a script starts, and every address. Each gets an id, like npm:zod or site:x.io.
// A sure one is always asked about. Any other, like a program or an address, is asked about when it's new.
import { createHash } from "node:crypto";
import { builtinModules } from "node:module";

// ---- Names

// In this order, since "for" can stand after npx in a sentence and never is a package.
const NO_NAME =
    /^(?:<[^>]*>?|.|\.{2,}|[{}[\]()].*|\.{0,2}\/.*|~\/.*|for|or|and|to|it|is|in|on|the|with|from|here|again|itself|as|at|by|of|then|when)$/i,
  // The next word is a package.
  GIVES = /^(?:-p|--(?:id|package|with|from|repo|image))$/,
  // With one of these, the plain word after is only the command's name.
  GIVES_ALL = /^(?:-p|--(?:package|from))$/,
  // The next word is something else. A wrong guess here would skip a tool, so only names that mean it everywhere.
  TAKES = /^--(?:scope|agent|transport|header|env|source|pin|dir|registry|tag|filter|cwd|index-url|python|client-id)$/,
  TAKES_SHORT = /^-[eHst]$/;

const clean = (word) =>
  word
    .replace(/(?<=.)(?:<\/|\]\().*$/, "")
    .replace(/^["'`([]+/, "")
    .replace(/["'`),;:.\]}]+$/, "");
// Without its version or extras: zod@4, ruff==1.2, uvicorn[standard], @scope/x@latest.
const bare = (name) => name.replace(/(?<=.)(?:\[.*|@[^/@]*|[=~<>!]=.*|>.*)$/, "").replace(/\\n$/, "");

// The words of a command, up to where it ends.
function words(rest) {
  const list = [];
  for (const raw of rest.trim().split(/\s+/)) {
    if (!raw || /^(?:[|&;#>)\]}]|\d?>)/.test(raw)) break;
    const inner = raw.replace(/^[`("'[]+/, "");
    const end = inner.search(/[|;`)]|&&|(?<!\[[^\]]*)\]/);
    if (end >= 0) {
      list.push(inner.slice(0, end));
      break;
    }
    list.push(raw);
  }
  return list.filter(Boolean);
}
// Every package a command names, and only the first where the words after it are the tool's own.
function named(rest, { only = false, server = false, whole = false } = {}) {
  const given = [],
    plain = [],
    list = words(rest);
  let all = false;
  for (let at = 0; at < list.length; at++) {
    const word = clean(list[at]),
      [flag, value] = word.split(/=(.*)/);
    if (GIVES.test(flag) && !server) {
      all ||= GIVES_ALL.test(flag);
      const next = value ?? clean(list[++at] ?? "");
      if (next) given.push(...next.split(","));
    } else if (TAKES.test(word) || (server && TAKES_SHORT.test(word))) at++;
    else if (word && !/^-/.test(word) && !/^\/\w+$/.test(word)) plain.push(word);
  }
  const rested = all && given.length ? [] : only ? plain.slice(0, 1) : plain;
  return [...given, ...rested].filter((word) => !NO_NAME.test(word)).map((word) => (whole ? word : bare(word)));
}

// Where an address leads: its host, and on GitHub whose repo, since one yes to GitHub isn't one to everybody on it.
const GITHUB =
  /^(?:github\.com|raw\.githubusercontent\.com|codeload\.github\.com|gist\.github\.com|gist\.githubusercontent\.com)$/;
const NO_OWNER =
  /^(?:features|apps|marketplace|orgs|login|settings|search|topics|sponsors|about|pricing|notifications)$/;
export function hostOf(url) {
  const text = /^[a-z][\w+.-]*:\/\/([^\s/?#]+)/i.exec(String(url))?.[1];
  // Only what's after the last @, since a sign-in can stand before it.
  return text
    ?.slice(text.lastIndexOf("@") + 1)
    .replace(/:\d+$/, "")
    .toLowerCase()
    .replace(/^www\./, "");
}
function placeOf(url) {
  const host = hostOf(url);
  if (!host) return undefined;
  const [, owner, repo] = /^[a-z][\w+.-]*:\/\/[^/]+\/(?:repos\/)?([\w.-]+)\/([\w.-]+)/i.exec(url) ?? [];
  if ((GITHUB.test(host) || (host === "api.github.com" && /\/repos\//.test(url))) && owner && !NO_OWNER.test(owner))
    return { repo: `${owner}/${repo.replace(/\.git$/, "")}` };
  return { host };
}
export function repoOf(text) {
  const place = placeOf(text);
  if (place) return place.repo ?? place.host;
  return /^(?:[^@\s]+@)?(?:[\w.-]+:)?([\w.-]+\/[\w.-]+?)(?:\.git)?(?:[/#@].*)?$/.exec(text)?.[1] ?? text;
}

// ---- Commands that bring something

// Every name below, for WORTH.
const NAMES = [];
// A command's name, then maybe flags with their values, then what it does.
const command = (names, verbs) => {
  NAMES.push(names);
  return new RegExp(
    String.raw`(?<![\w.-])(?:${names})(?:\.exe|\.cmd)?(?:\s+-[^\s|;&]+(?:\s+[^\s|;&]+){0,3}?)?\s+(?:${verbs})(?=[\s=])`,
    "gi",
  );
};
const alone = (names) => {
  NAMES.push(names);
  return new RegExp(String.raw`(?<![\w.-])(?:${names})(?:\.exe|\.cmd)?(?=\s)`, "gi");
};
const as = (kind, options) => (rest) => named(rest, options).map((name) => `${kind}:${name}`);
const only = { only: true };
const repos = (kind) => (rest) => named(rest, only).map((name) => `${kind}:${repoOf(name)}`);

function mcpAdd(rest) {
  const url = /\bhttps?:\/\/[^\s"'`\\]+/i.exec(rest)?.[0];
  if (url) return [`mcp:${hostOf(url)}`];
  // One that's a program: what it runs says who made it, and its name is only what it's called here.
  const [before, after] = rest.split(/\s["']?--["']?\s(.*)/s),
    runs = after ? runsOf(after) : [];
  return runs.length ? runs : named(before, { only: true, server: true }).map((name) => `mcp:${name}`);
}

const SURE = [
  [command("winget", "install|add"), as("winget")],
  [command("scoop", "install|bucket add"), as("scoop")],
  [command("choco|chocolatey", "install"), as("choco")],
  [command("brew", "install|reinstall|tap"), as("brew")],
  [command("apt|apt-get|dnf|yum|zypper|apk|snap|flatpak", "install|add"), as("linux")],
  [/(?<![\w.-])pacman\s+-S\w*(?=\s)/g, as("linux")],
  [command("mas", "install"), as("mas")],
  [command("port", "install"), as("port")],
  [command("conda|mamba|micromamba", "install|create"), as("conda")],
  [command("nix-env|nix", String.raw`-i\w*|profile install|run|shell`), as("nix")],
  [command("npm|pnpm|bun|yarn", "create|init|dlx|x|exec|global add"), as("npm", only)],
  [alone("npx|bunx|pnpx|pnx"), as("npm", only)],
  [command("corepack", "prepare|use|install"), as("npm")],
  [alone("uvx"), as("pypi", only)],
  [command("uv", "tool install|tool run|add"), as("pypi", only)],
  [command("pipx", "install|run"), as("pypi", only)],
  [command("pip|pip3", "install"), as("pypi")],
  [command("cargo", "install|binstall"), as("cargo")],
  [command("go", "install|run|get"), as("go", only)],
  [command("gem", "install"), as("gem")],
  [command("dotnet", "tool install"), as("dotnet")],
  [command("mise|asdf", "use|install|plugin add|exec|x"), as("mise")],
  [
    command("deno", "run|install|x|add"),
    (rest) =>
      named(rest)
        .filter((name) => /^(?:npm|jsr|https?):/.test(name))
        .map((name) => `deno:${name}`),
  ],
  [command("docker|podman", "run|pull"), as("image", only)],
  [command("code|cursor|codium", "--install-extension"), as("extension", only)],
  [command("gemini", "extensions install"), repos("extension")],
  [alone("Install-Module|Install-Script|Install-PSResource"), as("psgallery")],
  [command("claude2?|codex|opencode|gemini", "mcp add(?:-json)?"), mcpAdd],
  [
    /(?:(?<![\w.-])claude2?\s+|(?<!\w)\/)plugins?\s+(?:install|i|enable)(?=\s)/gi,
    (rest) =>
      // A plugin's own @ says which marketplace, so it stays.
      named(rest, { only: true, whole: true }).map((name) => `plugin:${name}`),
  ],
  [/(?:(?<![\w.-])claude2?\s+|(?<!\w)\/)plugins?\s+marketplace\s+add(?=\s)/gi, repos("market")],
  [command("gh", "skill install"), repos("skill")],
  [command("gh", "extension install|ext install"), repos("gh-extension")],
  [/(?<![\w.-])skills(?:@[\w.-]+)?\s+add(?=\s)/gi, repos("skill")],
  [
    command("git", "clone|submodule add"),
    (rest) =>
      named(rest, only)
        .filter((name) => /:\/\/|:.+\//.test(name))
        .map((name) => `repo:${repoOf(name)}`),
  ],
  [command("gh", "repo clone"), repos("repo")],
  [/(?<![\w.-])gh\s+release\s+download\b[^\n|;&`]*?\s(?:-R|--repo)(?=[\s=])/gi, repos("repo")],
  [
    /^\s*-?\s*uses:(?=\s+["']?[\w.-]+\/)/gi,
    (rest) => named(rest, only).map((name) => `action:${name.split("/").slice(0, 2).join("/")}`),
  ],
  [/^FROM(?=\s)/g, as("image", only)],
];
// More than one --with, and one that isn't uv's first word.
const WITH = /(?<![\w.-])uvx?\s[^\n|;&`]*?(?=--with\b)/gi;
// Into a project and not onto the computer, so it only counts when it's new.
const LOCAL = [[command("npm|pnpm|bun|yarn", "install|i|add"), as("npm")]];
const GLOBAL = /\s(?:-g|--global|--location[= ]global)\b/;

const FETCH = /\b(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n]*?(https?:\/\/[^\s"'`)|\\]+)/gi,
  TO_SHELL =
    /\|\s*(?:sudo\s+)?(?:(?:ba|z|da)?sh|iex|Invoke-Expression|python3?|node|bun|perl)\b|(?:ba|z)?sh\s+(?:-c\s+)?["']?(?:<\(|\$\()|\biex\b/i;

// A command a script gives in parts, ["brew", ["install", "x"]], or with its name in quotes, as one a person types.
const typed = (line) =>
  line
    .replace(/["'`]?\bargs["']?\s*[:=]\s*/g, "")
    .replace(/["'`]\s*,\s*\[?\s*["'`]/g, " ")
    .replace(/(["'])([\w./\\:@${}-]+)\1(?=\s)/g, "$2")
    .replace(/(?<=[\s([])["'`](?=\w+\s)/g, "");

// Nothing can match in a line without one of the names above, and most lines have none.
const WORTH = new RegExp(
  String.raw`(?<![\w.-])(?:${NAMES.join("|")}|uvx?|skills|pacman|gh|claude2?|FROM)(?![\w-])|(?<!\w)/plugins?\s|uses:|\b(?:curl|wget|iwr|irm|Invoke-\w+)\b`,
  "i",
);

// Every sure package in one text, as ids.
function runsOf(line) {
  if (!WORTH.test(line)) return [];
  const ids = [];
  for (const text of new Set([line, typed(line)])) {
    for (const [pattern, read] of SURE)
      for (const match of text.matchAll(pattern))
        ids.push(...read(text.slice(match.index + match[0].length).replace(/^=/, " ")));
    for (const match of text.matchAll(WITH)) ids.push(...as("pypi", only)(text.slice(match.index + match[0].length)));
  }
  if (TO_SHELL.test(line)) {
    for (const [, url] of line.matchAll(FETCH)) {
      const { host, repo } = placeOf(url) ?? {};
      if (host || repo) ids.push(`script:${repo ? `github.com/${repo}` : host}`);
    }
    for (const host of fetchedHosts(line)) ids.push(`script:${host}`);
  }
  return ids;
}

// ---- Programs

// A script's own helper, like run("finder", ["x"]), and one list, like run(["finder", "x"]).
const HELPER = /(?<![\w$])\w{2,}\(\s*["'`]([\w./\\+-]+)["'`]\s*,\s*\[/g,
  // The same with its list elsewhere, or its words in a row, for a call whose name says it runs something.
  CALL = /(?<![\w$])\w*(?:run|ask|exec|spawn|program|popen|launch)\w*\(\s*["'`]([\w./\\+-]+)["'`]\s*[,)]/gi,
  LIST = /(?:run|spawn|exec|call|popen|output|start|launch)\w*\(\s*\[\s*["'`]([\w./\\+-]+)["'`]\s*[,\]]/gi,
  ROW =
    /(?<![\w$])\w*(?:run|ask|exec|spawn|program|popen|launch)\w*\(\s*["'`]([\w./\\+-]+(?:["'`]\s*,\s*["'`][^"'`\n]*)+)["'`]/gi,
  EITHER =
    /(?:run|spawn|exec|start|launch)\w*\(\s*\[?[^,"'`()]*\?\s*["'`]([\w./\\+-]+)["'`]\s*:\s*["'`]([\w./\\+-]+)["'`]/gi,
  // A whole line given to a shell.
  TEXTS =
    /(?:(?<![\w])exec(?:Sync)?\(\s*|(?<![\w])system\(\s*|["'`]-\w*c["'`]\s*,\s*|(?<![\w$])\$(?=`))(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g;
function startedIn(text, run, maybe) {
  for (const pattern of [HELPER, CALL, LIST, EITHER])
    for (const [, ...names] of text.matchAll(pattern))
      for (const name of names) {
        const program = name
          .split(/[\\/]/)
          .pop()
          .replace(/\.(?:exe|cmd)$/, "");
        // terminal.keep is what a message is called, and finder.sh a program.
        if (!/^[a-z]+\.(?!(?:sh|ps1|bat|py|[cm]?js|ts|rb|pl)$)[a-z]+$/i.test(program)) maybe(`command:${program}`);
      }
  for (const [, , line] of text.matchAll(TEXTS)) run(line.replaceAll("\\n", "\n"));
  // ask("brew", "install", "x")
  for (const [, line] of text.matchAll(ROW)) run(line.replace(/["'`]\s*,\s*["'`]/g, " "));
}
const PROGRAMS =
    /(?<![.\w])(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|letFinish)\(\s*["'`]([\w./+-]+)|\bchild_process\.exec\(\s*["'`]([\w./+-]+)|\bBun\.(?:which|spawn)\(\s*\[?\s*["'`]([\w./+-]+)|(?<![\w$])\$`\s*([\w./+-]+)|\b(?:command -v|Get-Command)\s+["'`]?([\w.+-]+)/g,
  STARTERS = /^(?:sudo|env|time|nohup|command|exec|xargs|timeout|if|then|do|else|elif|while|until|!|&|\{|\()$/,
  SHELL_WORDS =
    /^(?:if|then|do|done|else|elif|fi|for|while|until|case|esac|in|function|return|local|export|set|unset|shift|trap|read|eval|exit|break|continue|true|false|source|declare|test|wait|printf|echo|cd|exec|command)$/;
// A shell script as its commands: without comments, the texts it writes out, and what's in quotes over more than one line,
// since that's awk, jq or words. It follows quotes the way a shell does, so what $( ) or bash -c runs comes out as a command
// of its own, wherever it stands. Lines stay where they are.
// PowerShell's ` is what \ is in the others.
function withoutQuotes(text, powershell = false) {
  const lines = text.split("\n"),
    out = [],
    frame = (ends, ps, from) => ({ ends, ps, from, buf: "", cases: 0, deep: 0 }),
    stack = [frame(null, powershell, 0)],
    texts = [];
  for (const [at, line] of lines.entries()) {
    if (texts.length) {
      if (line.trim() === texts[0]) texts.shift();
      out.push("");
      continue;
    }
    const pieces = [];
    for (let i = 0; i < line.length; i++) {
      const top = stack.at(-1),
        one = line[i],
        is = (what) => line.startsWith(what, i);
      // What it takes the meaning from, except where a line goes on.
      if (top.ps && one === "`" && i < line.length - 1) {
        i++;
        continue;
      }
      if (top.quote) {
        if (one === top.quote) {
          stack.pop();
          stack.at(-1).buf += top.over ? '""' : one + top.buf + one;
        } else if (one === "\\" && top.escapes) top.buf += one + (line[++i] ?? "");
        else if (top.quote === '"' && is("$((")) i = arithmetic(line, i);
        else if (top.quote === '"' && (is("$(") || (one === "`" && !top.ps))) {
          top.buf += "x";
          stack.push(frame(one === "`" ? one : ")", top.ps, at));
          if (one !== "`") i++;
        } else top.buf += one;
        continue;
      }
      if (one === top.ends && (one !== ")" || (top.deep === 0 && !inCase(top)))) {
        stack.pop();
        pieces.push(top.buf);
      } else if (one === "\\" && !top.ps) {
        top.buf += one + (line[++i] ?? "");
      } else if (one === "#" && (i === 0 || /[\s;(]/.test(line[i - 1]))) break;
      else if (is("$((") || (is("((") && !top.buf.trim())) {
        top.buf += "0";
        i = arithmetic(line, i);
      } else if (is("$(") || is("<(") || is(">(") || (one === "`" && !top.ps)) {
        top.buf += "x";
        stack.push(frame(one === "`" ? one : ")", top.ps, at));
        if (one !== "`") i++;
      } else if (one === '"' || one === "'") {
        // What a shell is handed is a script too. $'it\'s' is the one single quote with an escape.
        const handed =
          /(?<![\w.-])((?:ba|z|da)?sh|pwsh|powershell)(?:\.exe)?\s+(?:-\w+\s+)*-(?:\w*c|Command)\s+$/i.exec(
            top.buf,
          )?.[1];
        if (handed) stack.push(frame(one, /^p/i.test(handed), at));
        else
          stack.push({
            quote: one,
            escapes: !top.ps && (one === '"' || line[i - 1] === "$"),
            ps: top.ps && one === '"',
            from: at,
            buf: "",
            over: false,
          });
      } else if (is("<<<")) {
        top.buf += " ";
        i += 2;
      } else if (is("<<")) {
        const [all, , quoted, plain] = /^<<-?\s*(?:(["'])(.+?)\1|\\?([\w.-]+))/.exec(line.slice(i)) ?? ["<<"],
          ends = quoted ?? plain;
        // One that never ends isn't one, and one a shell reads is a script.
        if (
          ends &&
          !/(?<![\w.-])(?:ba|z|da)?sh(?:\s+-\w+)*\s*$/.test(top.buf) &&
          lines.slice(at + 1).some((next) => next.trim() === ends)
        )
          texts.push(ends);
        top.buf += " ";
        i += all.length - 1;
      } else {
        if (one === "(") top.deep++;
        else if (one === ")" && top.deep > 0) top.deep--;
        top.buf += one;
      }
    }
    for (const open of stack) {
      if (open.quote) open.over = true;
      else {
        countCases(open);
        pieces.push(open.buf);
      }
      open.buf = "";
    }
    // The one that's still open last, since its next line can go on from here.
    out.push(pieces.filter((piece) => piece.trim()).join(" ; "));
  }
  // A script that's done has nothing open, so this lost its place at the first one that still is. From there each line is read
  // alone, which can name a word too many and never leaves the rest out.
  if (stack.length > 1 && lines.length > 1)
    for (let at = stack[1].from; at < lines.length; at++) out[at] = withoutQuotes(lines[at], powershell);
  return out.join("\n");
}
// Past the end of $(( )) on this line, whose << isn't a text.
function arithmetic(line, from) {
  const end = line.indexOf("))", from);
  return end < 0 ? line.length : end + 1;
}
// A case has a ) after each choice, which closes nothing.
const casesIn = (buf) =>
  (buf.match(/(?<![\w-])case\s+\S+\s+in(?!\w)/g)?.length ?? 0) - (buf.match(/(?<![\w-])esac(?!\w)/g)?.length ?? 0);
const inCase = (one) => one.cases + casesIn(one.buf) > 0;
function countCases(one) {
  one.cases = Math.max(0, one.cases + casesIn(one.buf));
}
// Parts of every system that reach nothing by themselves. ssh, rsync and nc aren't here, since they do.
const SYSTEM = new Set(
  `awk base64 basename bash cat chmod chown cmp cp cut date dd df diff dirname dpkg-query du env explorer expr file find getconf getent grep group-object gzip head hostname id install kill killall less ln ls md5sum mkdir mkfifo mktemp more mv nice nohup nproc paste pgrep pkill ps pwd readlink realpath renice rm rmdir sed seq setsid sh sha256sum shasum sleep sort stat stty sudo sw_vers sync tac tail tar taskkill tasklist taskset tee time timeout touch tr tty type umask uname uniq unzip uptime wc where which whoami xargs xxd yes zip`.split(
    " ",
  ),
);
// The first word of each command in a shell line.
// What a shell is handed to run: bash -c "x", or bash -c x once a script's list is put together.
const HANDED =
  /(?<![\w.-])(?:(?:ba|z|da)?sh|pwsh|powershell|cmd)(?:\.exe)?\s+(?:[-/]\w+\s+){0,4}?[-/](?:\w*c|command)\s+(?:\\?"((?:[^"\\]|\\.)*)"|'([^']*)'|(.+)$)/gi;
function programsIn(text) {
  const found = [...text.matchAll(HANDED)].flatMap(([, ...inner]) => programsIn(inner.find(Boolean) ?? ""));

  const plain = withoutQuotes(text).replace(/(["'])(?:(?!\1)[^\\]|\\.)*\1/g, (quoted) =>
    /^["'][\w./+-]+["']$/.test(quoted) ? quoted.slice(1, -1) : quoted.includes("$(") ? quoted.slice(1, -1) : '""',
  );
  // What a case matches isn't a command, what comes after it is.
  for (const piece of plain
    .replace(/^\s*\(?[^()\s|]+(?:\s*\|\s*[^()\s|]+)*\)(?=\s|$)/, "")
    .split(/\|\|?|&&?|;;?|\$\(|`|\(|\)|(?<!\$)\{/)) {
    const list = piece.trim().split(/\s+/);
    // Past what only starts it, with its settings, flags, numbers and signals.
    while (list.length)
      if (/^-[uIsP]$/.test(list[0]) && list.length > 2) list.splice(0, 2);
      else if (
        STARTERS.test(list[0]) ||
        /^\w+\+?=/.test(list[0]) ||
        (/^(?:-.*|\d+[smh]?|\})$/.test(list[0]) && list.length > 1)
      )
        list.shift();
      else break;
    const word =
      list[0]
        ?.split(/[\\/]/)
        .pop()
        .replace(/\.(?:exe|cmd)$/, "") ?? "";
    if (
      /^[a-z][\w.+-]+$/i.test(word) &&
      !/^[A-Z][A-Z\d_]+$/.test(word) &&
      !SHELL_WORDS.test(word) &&
      !/^\w+\(/.test(list[0])
    )
      found.push(word);
  }
  return found;
}

// ---- Addresses

const URLS = /\b(?:https?|wss?):\/\/[^\s"'`)<>\\|\]}]+/gi,
  HOST = String.raw`(?:[a-z0-9-]+\.)+(?:com|net|org|io|ai|dev|app|co|cloud)`,
  // Without a scheme, where nothing else can be meant: api.x.io in a sentence, what curl is given, or a whole string.
  BARE = new RegExp(String.raw`(?<![\w./@-])((?:api|mcp|app|search)\.${HOST})(?![\w-])`, "gi"),
  WHOLE = new RegExp(String.raw`["'\`](${HOST})(?::\d+)?["'\`]`, "gi"),
  // One whose first part is filled in while it runs.
  PARTLY = new RegExp(String.raw`\b(?:https?|wss?):\/\/[^\s"'/]*\}\.?(${HOST})`, "gi"),
  // Reserved for examples, or this computer itself.
  NOWHERE = /^(?:127\.|0\.0\.0\.0|\[?::1)|(?:^|\.)(?:example|example\.(?:com|org|net)|test|invalid|localhost|local)$/;

const IMPORTS =
  /(?:^\s*(?:import|export|\})(?:[^"']*\bfrom)?|\brequire\(|\bimport\()\s*["']((?:@[\w.-]+\/)?[a-z][\w.-]*)(?:\/[^"']*)?["']/g;

// ---- A command line, wherever it stands

// Where curl and its kind go, also with no https:// before it. What these flags take is a file, or something to send.
const FETCHERS = /(?<![\w.-])(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)(?:\.exe)?\s+([^\n|;]*)/gi,
  NOT_WHERE =
    /^(?:-[a-zA-Z]*[oOdHAuTFwXKbce]|--(?:output|data[\w-]*|header|user|user-agent|form[\w-]*|upload-file|write-out|request|config|cookie[\w-]*|cacert|cert|key|output-document)|-(?:OutFile|Headers|Body|InFile|Method))$/;
function fetchedHosts(line) {
  const hosts = [];
  for (const [, rest] of line.matchAll(FETCHERS)) {
    const list = words(rest);
    for (const [at, word] of list.entries()) {
      const host = /^((?:[\w-]+\.)+[a-z]{2,})(?::\d+)?(?:[/?].*)?$/i.exec(clean(word))?.[1].toLowerCase();
      // curl's own -O takes nothing, so what's after it is the address.
      if (host && (!NOT_WHERE.test(list[at - 1] ?? "") || /^-\w*O$/.test(list[at - 1])) && !NOWHERE.test(host))
        hosts.push(host.replace(/^www\./, ""));
    }
  }
  return hosts;
}
// add(id, sure) for all one brings, runs and reaches.
function readCommand(line, add) {
  for (const id of runsOf(` ${line}`)) add(id, true);
  for (const name of programsIn(line)) add(`command:${name}`, false);
  for (const host of fetchedHosts(line)) add(`site:${host}`, false);
}

// Each line that's a command, by its number: all of a shell script, a workflow's run: and a page's code. The rest are empty.
function commandsOf(file, lines, shell) {
  if (shell) return withoutQuotes(lines.join("\n"), /\.ps1$/.test(file)).split("\n");
  const out = lines.map(() => ""),
    put = (from, block, powershell) => {
      // Where a page shows the prompt, only what's typed after it is a command.
      const typedOnes = block.some((line) => /^\s*\$\s+\w/.test(line));
      const ready = block.map((line) => (typedOnes ? (/^\s*\$\s+(.*)/.exec(line)?.[1] ?? "") : line));
      for (const [at, line] of withoutQuotes(ready.join("\n"), powershell).split("\n").entries())
        if (from + at < out.length) out[from + at] = line;
    };
  if (/\.ya?ml$/.test(file))
    for (let at = 0; at < lines.length; at++) {
      const [, indent, dash, rest] = /^(\s*)(-\s+)?run:\s*(.*)$/.exec(lines[at]) ?? [];
      if (rest === undefined) continue;
      if (!/^[|>][-+\d]*\s*(?:#.*)?$/.test(rest)) {
        out[at] = rest.replace(/^(["'])(.*)\1\s*$/, "$2");
        continue;
      }
      const deep = indent.length + (dash?.length ?? 0);
      let end = at + 1;
      while (end < lines.length && (!lines[end].trim() || /^\s*/.exec(lines[end])[0].length > deep)) end++;
      put(at + 1, lines.slice(at + 1, end));
      at = end - 1;
    }
  if (/\.(?:md|txt)$/i.test(file))
    for (let at = 0; at < lines.length; at++) {
      const mark = /^\s*(```|~~~)\s*([\w-]*)/.exec(lines[at]);
      if (!mark) continue;
      let end = at + 1;
      while (end < lines.length && !lines[end].trim().startsWith(mark[1])) end++;
      const block = lines.slice(at + 1, end);
      // With no language it's a command in what a session follows, unless it's a drawing or a sample of text.
      if (/^(?:(?:ba|z)?sh|shell|powershell|pwsh|ps1|console)$/i.test(mark[2])) put(at + 1, block, /^p/i.test(mark[2]));
      else if (!mark[2] && !TO_READ.test(file))
        put(
          at + 1,
          block.map((line) => (/^\s*(?:\$\s+)?[a-z][\w./-]*(?:\s+[^\s│─—]+)+$/.test(line) ? line : "")),
        );
      at = end;
    }
  return out;
}

// ---- Settings

// Who a server is: where it's reached, else what it runs, else only its name.
export function serverIds(name, server) {
  const url = server.url ?? server.serverUrl ?? server.httpUrl;
  if (url) return [`mcp:${hostOf(url) ?? name}`];
  const line = [server.command, server.args]
      .flat(2)
      .filter((part) => typeof part === "string")
      .join(" "),
    runs = runsOf(` ${line}`);
  return runs.length ? runs : [`mcp:${name}`];
}
const isServer = (value) =>
  value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Boolean(value.url ?? value.serverUrl ?? value.httpUrl ?? value.command) &&
  !Array.isArray(value.hooks) &&
  value.type !== "command";

// What a settings file turns on by itself, wherever in it that is.
export function findInSettings(data, add, inServers = false) {
  if (!data || typeof data !== "object") return;
  const run = (line) => readCommand(line, add);
  if (typeof data.command === "string" || Array.isArray(data.command))
    run(
      [data.command, data.args]
        .flat(2)
        .filter((part) => typeof part === "string")
        .join(" "),
    );
  // A plugin or a marketplace, wherever a file keeps it.
  if (typeof data.source === "string" && /^(?:github|git|url|npm|git-subdir)$/.test(data.source)) {
    if (data.source === "npm") add(`npm:${data.package}`);
    else if (data.repo ?? data.url) add(`market:${repoOf(data.repo ?? data.url)}`);
  }
  if (typeof data.PackageIdentifier === "string") add(`winget:${data.PackageIdentifier}`);
  for (const [key, value] of Object.entries(data)) {
    const servers = /^(?:mcpServers|mcp_servers|mcp|servers)$/.test(key);
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(data) &&
      (inServers || value.args || value.headers) &&
      isServer(value)
    )
      for (const id of serverIds(key, value)) add(id);
    if (/Helper$/.test(key) && typeof value === "string") run(value);
    if (key === "scripts" && value && typeof value === "object")
      for (const line of Object.values(value)) if (typeof line === "string") run(line);
    if (key === "npm" && typeof value === "string" && /^[@a-z][\w./@-]*$/i.test(value)) add(`npm:${bare(value)}`);
    if (key === "enabledPlugins" && value && typeof value === "object") {
      for (const [name, on] of Object.entries(value)) if (on) add(`plugin:${name}`);
    } else if (/^(?:plugin|plugins|recommendations)$/.test(key) && Array.isArray(value)) {
      const kind = key === "recommendations" ? "extension" : "npm";
      for (const one of value)
        if (typeof one !== "string") findInSettings(one, add);
        else if (!/^[./~]/.test(one)) add(`${kind}:${bare(one)}`);
    } else if (/^(?:d|devD|optionalD|peerD)ependencies$/.test(key) && value && typeof value === "object") {
      for (const [name, from] of Object.entries(value)) {
        add(`npm:${name}`);
        const other = /^(?:npm:(@?[^@]+)|(?:github:|git\+|https?:).*)/.exec(String(from));
        if (other) add(other[1] ? `npm:${other[1]}` : `repo:${repoOf(other[0].replace(/^(?:github:|git\+)/, ""))}`);
      }
    } else findInSettings(value, add, servers);
  }
}

export function jsonOf(text) {
  const plain = text.replace(/^\uFEFF/, "");
  try {
    return JSON.parse(plain);
  } catch {
    // With comments and a comma too many, as VS Code and OpenCode allow. Strings are kept whole.
    return JSON.parse(
      plain
        .replace(/("(?:[^"\\\n]|\\.)*")|\/\/[^\n]*|\/\*[^]*?\*\//g, (_, string) => string ?? "")
        .replace(/("(?:[^"\\\n]|\\.)*")|,(?=\s*[}\]])/g, (_, string) => string ?? ""),
    );
  }
}

// ---- A file

const PICTURES = /\.(?:png|jpe?g|gif|webp|avif|ico|icns|svg|ttf|otf|ttc|woff2?|mp4|webm|mov)$/i,
  // Tests are full of made-up tools, and this check has every kind of one in its own patterns.
  NOT_READ = /(?:\.test\.\w+|\.fixture\.\w+|^bin\/work-tools(?:-find)?\.mjs|^outside-tools\.txt|^herdr-app\/test\/.*)$/,
  // Written for a person to read. What a session is sent to is in the rules, the skills and the playbooks.
  TO_READ = /^(?:README\.md|docs\/(?!(?:upstream|resync|audit|models|stack)\.md)[^]*\.md|fonts\/[^]*\.(?:md|txt))$/,
  SHELL = /\.(?:sh|bash|zsh|ps1)$/;
// A list or a call that goes on over the next lines, or a server's entry.
const GOES_ON = /[[({]\s*$|\bcommand["']?\s*[:=]|mcp_?servers/i,
  STARTS =
    /["']?\bcommand["']?\s*[:=]\s*\[?\s*["']?([^"'\n#,\]]+)["']?\s*,?\s*(?:["']?args["']?\s*[:=]\s*(?:\[([^\]]*)\]|((?:-\s+\S+\s*)+)))?/gi;

// add(id, sure, line, live) for everything in one file.
export function findInFile(file, text, add) {
  const lines = text.split(/\r?\n/),
    shell = SHELL.test(file) || /^#!.*\b(?:ba|z|da)?sh\b/.test(lines[0]),
    markdown = /\.(?:md|txt)$/i.test(file),
    script = /\.(?:[cm]?[jt]sx?|py)$/.test(file),
    commands = commandsOf(file, lines, shell);
  let fence = null;
  for (let at = 0; at < lines.length; at++) {
    const start = at + 1;
    let line = lines[at];
    // A command can go on past the end of its line.
    while (/(?<!\\)\\$|(?<=\s)`$|\bmcpServers:\s*$/.test(line) && at + 1 < lines.length)
      line = `${line.replace(/[\\`]$/, "")} ${lines[++at].trim()}`;
    if (markdown) {
      const mark = /^\s*(?:```|~~~)\s*([\w-]*)/.exec(line);
      if (mark) fence = fence === null ? mark[1].toLowerCase() : null;
    }
    const sure = (id) => add(id, true, start),
      maybe = (id) => add(id, false, start),
      run = (command) => readCommand(command, (id, isSure) => add(id, isSure, start));

    for (const id of runsOf(line)) sure(id);
    if (/\b(?:npm|pnpm|bun|yarn)\b/.test(line))
      for (const text of new Set([line, typed(line)]))
        for (const [pattern, read] of LOCAL)
          for (const match of text.matchAll(pattern)) {
            const rest = text.slice(match.index + match[0].length),
              global = GLOBAL.test(match[0]) || GLOBAL.test(` ${words(rest).map(clean).join(" ")} `);
            for (const id of read(rest)) (global ? sure : maybe)(id);
          }
    for (const [, name] of line.matchAll(/(?<!\w)mcp__([a-z0-9][\w-]*?)(?:__|(?![\w-]))/gi)) sure(`mcp:${name}`);
    for (const [, name] of line.matchAll(/^\s*\[\s*(?:mcp_servers|mcp)\.["']?([\w -]+)/g))
      add(`mcp:${name.trim().replaceAll(" ", "-")}`, true, start, true);
    const repo = /^\s*github-repo:\s*(\S+)/.exec(line)?.[1];
    if (repo) sure(`skill:${repoOf(repo)}`);
    if (/^\s*image:\s/.test(line) && /\.ya?ml$/.test(file))
      for (const name of named(line.replace(/^\s*image:/, ""), only)) sure(`image:${name}`);

    // What goes on is read as one line too, from here only, so a name isn't put together from what's before it.
    if (GOES_ON.test(line) && !(shell && /[[({]\s*$/.test(line))) {
      const whole = [line, ...lines.slice(at + 1, at + 9).map((one) => one.trim())].join(" ");
      if (script) startedIn(whole.slice(0, 2000), run, maybe);
      for (const id of runsOf(whole.slice(0, 2000))) sure(id);
      if (!/\.jsonc?$/.test(file))
        for (const [, name] of whole.matchAll(
          /\bmcp_?servers["']?\s*(?:[.[]\s*["']?|\]?\s*[:=]\s*[[{]?\s*-?\s*[[{]?\s*["']?)([a-z0-9][\w-]*)/gi,
        ))
          if (
            !/^(?:const|let|for|if|return|object|null|undefined|true|false|command|url|type|value|servers?)$/i.test(
              name,
            )
          )
            (/["'.]/.test(whole) || markdown ? sure : maybe)(`mcp:${name}`);
      for (const [, run, list, items] of whole.slice(0, 2000).matchAll(STARTS)) {
        const given = `${run} ${(list ?? "").replace(/["',]/g, " ")} ${(items ?? "").replace(/(?:^|\s)-\s/g, " ")}`;
        for (const id of runsOf(` ${given}`)) sure(id);
        if ((list ?? items) || /\.toml$/.test(file)) for (const name of programsIn(run)) maybe(`command:${name}`);
      }
    }

    // A page a person is given to read is only a link. The same address in a command, a script or a rule is a site.
    const spans = [...line.matchAll(/`[^`]+`/g)].map(({ 0: one, index }) => [index, index + one.length]),
      isLink = (index) =>
        TO_READ.test(file) && fence === null && !spans.some(([from, to]) => index > from && index < to);
    for (const match of line.matchAll(URLS)) {
      const { host, repo } = placeOf(match[0]) ?? {};
      if (repo && !/[$%{*]/.test(repo))
        add(isLink(match.index) ? `link:github.com/${repo}` : `repo:${repo}`, false, start);
      else if (host && !/[$%{*]/.test(host) && !NOWHERE.test(host) && /\./.test(host)) {
        if (/^mcp\.|\.mcp\./.test(host) || /\/(?:mcp|sse)\/?(?:[?#].*)?$/i.test(match[0])) sure(`mcp:${host}`);
        maybe(isLink(match.index) ? `link:${host}` : `site:${host}`);
      }
    }
    // The leak check's own list of public hosts is only names.
    for (const pattern of [BARE, PARTLY, ...(file === "bin/leak-check.mjs" ? [] : [WHOLE])])
      for (const [, found] of line.matchAll(pattern)) {
        const host = found.toLowerCase().replace(/^www\./, "");
        if (!NOWHERE.test(host)) maybe(`site:${host}`);
      }
    for (const [, name] of line.matchAll(IMPORTS)) if (!builtinModules.includes(name)) maybe(`npm:${name}`);
    if (script) startedIn(line, run, maybe);
    for (const found of line.matchAll(PROGRAMS))
      maybe(
        `command:${found
          .slice(1)
          .find(Boolean)
          .split("/")
          .pop()
          .replace(/\.(?:exe|cmd)$/, "")}`,
      );
    // Each of the lines it goes on over.
    const own = commands
      .slice(start - 1, at + 1)
      .map((one) => one.replace(/[\\`]$/, ""))
      .join(" ");
    if (own.trim()) run(own);
    // In a rule, `finder upload x` sends a session to finder. One word alone is mostly a file's or a button's name.
    if (markdown && fence === null && !TO_READ.test(file))
      for (const [, span] of line.matchAll(/`([a-z][\w-]+\s+[^`]*)`/g))
        for (const name of programsIn(span)) maybe(`command:${name}`);
    for (const host of fetchedHosts(line)) maybe(`site:${host}`);
  }

  if (/\.jsonc?$/.test(file))
    try {
      const data = jsonOf(text);
      findInSettings(data, (id, sure = true) => add(id, sure, 0, sure), /(?:^|\/)\.?mcp\.json$/.test(file));
    } catch {
      add(`unread:${file}@${createHash("sha256").update(text).digest("hex").slice(0, 8)}`, true, 0);
    }
  for (const [, list] of text.matchAll(/^mcpServers:[ \t]*\r?\n((?:[ \t]*-[^\n]*\n|[ \t]{3,}[^\n]*\n)+)/gm))
    for (const [, name] of list.matchAll(/^[ \t]*-[ \t]+["']?([\w.-]+)/gm)) add(`mcp:${name}`, true, 0);
  const each = (pattern, id) => {
    for (const match of text.matchAll(pattern)) add(id(match), true, 0);
  };
  if (/(?:^|\/)Brewfile[^/]*$/.test(file))
    each(
      /^\s*(brew|cask|tap|mas|vscode)\s+["']([^"']+)/gm,
      ([, kind, name]) => `${{ mas: "mas", vscode: "extension" }[kind] ?? "brew"}:${name}`,
    );
  // What Git starts by itself.
  if (/gitconfig$/.test(file))
    for (const [, line] of text.matchAll(
      /^\s*(?:(?:helper|pager|editor|program|cmd|process|clean|smudge|textconv|sshCommand)\s*=\s*!?|[\w-]+\s*=\s*!)(.*)/gim,
    ))
      readCommand(line, (id, sure) => add(id, sure, 0));
  if (/(?:^|\/)\.gitmodules$/.test(file)) each(/^\s*url\s*=\s*(\S+)/gm, ([, url]) => `repo:${repoOf(url)}`);
  if (/(?:^|\/)machine-tools\.sh$/.test(file))
    each(/^([\w.+-]+)\|(?:needed|optional)\|/gm, ([, name]) => `command:${name}`);
  if (/\.py$|(?:^|\/)pyproject\.toml$/.test(file))
    for (const [, list] of text.matchAll(/^#?[ \t]*dependencies[ \t]*=[ \t]*\[((?:[^\]"']|"[^"]*"|'[^']*')*)\]/gm))
      for (const [, name] of list.matchAll(/["']([\w.-]+)/g)) add(`pypi:${name}`, true, 0);
}

// files: [path, bytes]. Gives every id with where it is, and how many tests it skipped.
export function findTools(files) {
  const found = new Map(),
    // What the repo's own scripts are called, and the functions in them.
    own = new Set();
  let skipped = 0;
  for (const [file, bytes] of files) {
    if (PICTURES.test(file)) continue;
    if (/(?:^|\/)[\w-]+(?:\.(?:m?js|sh|ps1|py))?$/.test(file) && (/^bin\//.test(file) || /\.\w+$/.test(file))) {
      own.add(file.split("/").pop());
      if (/^bin\//.test(file))
        own.add(
          file
            .split("/")
            .pop()
            .replace(/\.\w+$/, ""),
        );
    }
    if (NOT_READ.test(file)) {
      skipped++;
      continue;
    }
    // UTF-16 has a zero byte beside each letter, so only its letters are kept.
    const text = bytes.toString("utf8").replaceAll("\0", "");
    if (/sh\b/.test(text))
      for (const [, name] of text.matchAll(/^\s*(?:function\s+)?([\w-]+)\s*\(\)\s*[{(]?/gm)) own.add(name);
    findInFile(file, text, (id, sure, line, live = false) => {
      // Each has to fit on one line of the answers, as one word.
      id = id.toLowerCase().replace(/[\s|]+/g, "-");
      // A name that's filled in while a script runs can't be read here.
      if (/[$%{}]/.test(id)) sure = false;
      if (!/^[a-z-]+:.+/.test(id) || id.startsWith("command:-")) return;
      if (!found.has(id)) found.set(id, { id, sure: false, live: [], at: [] });
      const one = found.get(id);
      one.sure ||= sure;
      if (live && !one.live.includes(file)) one.live.push(file);
      const place = line ? `${file}:${line}` : file;
      if (!one.at.includes(place)) one.at.push(place);
    });
  }
  for (const name of [...own, ...SYSTEM])
    if (found.get(`command:${name}`)?.sure === false) found.delete(`command:${name}`);
  return { found, skipped };
}
