import { fileLines } from "./transcripts.mjs";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const screen = ({ file_path: file = "", new_string, content } = {}) =>
  !/(?:^|[./\\])(?:test|spec|tests|__tests__|fixtures)[./\\]/i.test(file) &&
  (/\.(?:tsx|jsx|vue|svelte|astro|html|s?css|less)$/i.test(file) ||
    /(?:View|Screen|Page)\.(?:swift|kt|dart|js)$/i.test(file) ||
    (/herdr-app[/\\](?:mods|shared)[/\\].*\.js$/.test(file) &&
      (/(?:[/\\]|-)(?:index|page|view|render|styles)\.js$/.test(file) ||
        /(?:\.style\b|\.classList\b|\.className\b|\.innerHTML\b|\.createElement\(|\.appendChild\(|\bdisplay:\s*(?:flex|grid))/.test(
          new_string ?? content,
        ))));

export function guideReads() {
  const pending = new Map();
  let general = false,
    herdr = false;
  function see(block) {
    if (block.type === "tool_result") {
      const guide = pending.get(block.tool_use_id);
      pending.delete(block.tool_use_id);
      if (block.is_error) return;
      if (guide === "general") general = true;
      if (guide === "herdr") herdr = true;
      return;
    }
    if (block.type !== "tool_use" || !block.id || general) return;
    let text = block.input?.file_path;
    if (block.name !== "Read") {
      if (block.name !== "Bash" && block.name !== "PowerShell") return;
      text = block.input?.command;
      if (!/(?:^|[;&|]\s*)\s*(cat|head|sed|Get-Content)\s/i.test(text)) return;
    }
    if (/(?:^|[/\\])\.claude2?[/\\]references[/\\]ui(?:-done)?\.md(?:$|["'\s;|])/i.test(text))
      pending.set(block.id, "general");
    else if (/(?:^|[/\\"'\s])docs[/\\]herdr-ui\.md(?:$|["'\s;|])/i.test(text)) pending.set(block.id, "herdr");
  }
  return { see, pending, covers: (file) => general || (herdr && /(?:^|[/\\])herdr-app[/\\]/.test(file)) };
}

// The transcript of whoever makes the edit, or null for an edit that draws nothing.
function editor({ tool_input, transcript_path, agent_id: id }) {
  if (!screen(tool_input) || !transcript_path || (id && !/^[\w-]+$/.test(id))) return null;
  return id ? join(transcript_path.replace(/\.jsonl$/, ""), "subagents", `agent-${id}.jsonl`) : transcript_path;
}

export function needsRead(event) {
  const file = editor(event);
  if (!file) return false;
  const guides = guideReads();
  let present = false;
  try {
    for (const line of fileLines(file)) {
      if (!line.trim()) continue;
      if (!present || /ui(?:-done)?\.md/i.test(line) || guides.pending.size) {
        const row = JSON.parse(line);
        present = true;
        const blocks = row.message?.content;
        if (Array.isArray(blocks)) blocks.forEach(guides.see);
        if (guides.covers(event.tool_input.file_path)) return false;
      }
    }
    return present;
  } catch {
    return false;
  }
}

// The craft skills `ui.md` lists by what a change touches, with the words in code that say so. The first is the fallback.
const CRAFT = [
  ["emil:emil-design-eng", /\b(?:transition|animat\w*|keyframes|duration|eas(?:e|ing)|spring|transform)\b/gi],
  [
    "interfaces:better-layout",
    /\b(?:margin|padding|gap|grid|flex|justify|items|inset|width|height|[mp][trblxy]?-\d)/gi,
  ],
  ["interfaces:better-colors", /\b(?:color|background|fill|stroke|oklch|rgba?|hsla?)\b|#[\da-f]{6}\b|\bbg-/gi],
  [
    "interfaces:better-typography",
    /\bfont|letter-?spacing|line-?height|\b(?:leading|tracking)-|\btext-(?:xs|sm|base|lg|\dxl|xl)\b/gi,
  ],
  ["interfaces:better-accessibility", /<(?:input|select|textarea|form)\b|\baria-|\btabindex\b/gi],
];
// Any of these counts as one loaded: the rest of those two plugins are about words, Swift, or one library.
const LOADED =
  /^(?:emil:(?!ask-sonner|write-swift|animation-vocabulary)|interfaces:(?!better-writing)|frontend-design:)[\w-]+$/;
const LOADED_FILE =
  /(?:emil|interfaces|frontend-design)[/\\](?:[^"'\s]*[/\\])?skills[/\\](?!ask-sonner|write-swift|animation-vocabulary|better-writing)[\w-]+[/\\]SKILL\.md/;

// What is left of a page without its words: text between tags, comments, and strings that aren't a style's.
const STYLED = /(?:\bclass(?:Name|List)?\b|\bstyles?\b|\bcss\b|\b(?:cn|clsx|cva)\()(?:(?!["'`][>\s/])[^;>]){0,200}$/i,
  STYLE_KEY =
    /(?:color|background|margin|padding|width|height|size|gap|radius|shadow|opacity|transform|transition|animation|border|display|font|inset|align|justify|grid|flex)\w*["']?\s*[:=(,]\s*$/i,
  CODE = /=|\.\w+\(|\breturn\b|\bconst\b|(?<!&#?\w{1,8});/;
function withoutWords(text) {
  return text
    .replace(/\/\*[^]*?\*\/|<!--[^]*?-->|(?<=^\s*)\/\/.*$/gm, "")
    .replace(/((?<!=)>|\})([^<>{}]*)(?=[<{])/g, (all, open, words) => (CODE.test(words) ? all : open))
    .replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g, (string, at, whole) => {
      const before = whole.slice(Math.max(0, at - 240), at);
      const css = string[0] === "`" && /[\w-]\s*:[^;`]+;|<\w/.test(string);
      return css || STYLED.test(before) || STYLE_KEY.test(before) ? string : '""';
    });
}

// Whether an edit only changes words. Read inside the whole file, since a word alone doesn't say if it's text or a class.
function onlyWords({ file_path: file, old_string, new_string, content, replace_all }) {
  if (/\.(?:s?css|less)$/i.test(file)) return false;
  let was;
  try {
    was = readFileSync(file, "utf8");
  } catch {
    return false; // A new page.
  }
  if (content === undefined && !was.includes(old_string)) return true; // The edit fails by itself.
  const is =
    content ?? (replace_all ? was.replaceAll(old_string, () => new_string) : was.replace(old_string, () => new_string));
  return withoutWords(was) === withoutWords(is);
}

// What an edit adds, and the line it's in, for one like "40px" that doesn't say by itself what it's about.
function added({ file_path: file, old_string, new_string, content }) {
  let was = "";
  try {
    was = readFileSync(file, "utf8");
  } catch {}
  if (content !== undefined) {
    const lines = new Set(was.split("\n"));
    return [
      content
        .split("\n")
        .filter((line) => !lines.has(line))
        .join("\n"),
      "",
    ];
  }
  const at = was.indexOf(old_string);
  return [new_string ?? "", was.slice(was.lastIndexOf("\n", at) + 1, Math.max(at, 0))];
}

// The craft skills' plugins this computer has turned on.
function craftPlugins(home) {
  const read = (name) => JSON.parse(readFileSync(join(home, ".claude", name), "utf8")),
    on = read("settings.json").enabledPlugins ?? {},
    here = read("plugins/installed_plugins.json").plugins ?? {};
  return new Set(
    Object.keys(here)
      .filter((name) => on[name])
      .map((name) => name.split("@")[0]),
  );
}

// The craft skill to load before this edit, or null when one has loaded, only words change, or none is on this computer.
export function needsSkill(event, home = homedir()) {
  const file = editor(event);
  if (!file) return null;
  const { tool_input: input } = event;
  try {
    if (onlyWords(input)) return null;
    const pending = new Set();
    let present = false;
    for (const line of fileLines(file)) {
      if (!line.trim()) continue;
      present = true;
      if (!pending.size && !/"Skill"|SKILL\.md|<command-name>/.test(line)) continue;
      const blocks = JSON.parse(line).message?.content;
      const typed = /<command-name>\/([\w:-]+)</.exec(typeof blocks === "string" ? blocks : "")?.[1];
      if (LOADED.test(typed ?? "")) return null;
      for (const block of Array.isArray(blocks) ? blocks : []) {
        if (block.type === "tool_result" && pending.delete(block.tool_use_id) && !block.is_error) return null;
        if (block.type !== "tool_use") continue;
        const { skill, file_path, command } = block.input ?? {};
        if (LOADED.test(skill ?? "") || LOADED_FILE.test(file_path ?? command ?? "")) pending.add(block.id);
      }
    }
    if (!present) return null;
    const plugins = craftPlugins(home),
      page = input.content !== undefined && /\.html$/i.test(input.file_path),
      about = (text) =>
        CRAFT.map(([name, words]) => [name, text.match(words)?.length ?? 0])
          .filter(([, count]) => count)
          .sort((a, b) => b[1] - a[1])
          .map(([name]) => name),
      [words, line] = added(input),
      kinds = about(words),
      names = [...(page ? ["frontend-design:frontend-design"] : []), ...(kinds.length ? kinds : about(line))];
    return [...names, ...CRAFT.map(([name]) => name)].find((name) => plugins.has(name.split(":")[0])) ?? null;
  } catch {
    return null;
  }
}

if (import.meta.main) {
  try {
    const event = JSON.parse(readFileSync(0, "utf8")),
      read = needsRead(event),
      skill = needsSkill(event);
    if (read || skill) {
      const steps = [
        read && "read `~/.claude/references/ui.md`, which holds how screens should look",
        skill &&
          `load \`${skill}\` with the Skill tool, or another craft skill that guide lists if it fits the change better`,
      ].filter(Boolean);
      console.error(`This is a screen or a picture. First ${steps.join(", and ")}. Then make the edit again.`);
      process.exitCode = 2;
    }
  } catch {
    /* Missing input leaves the edit alone. */
  }
}
