#!/usr/bin/env node
// phone-doc: a Markdown doc as one PDF that reads well on a phone, pictures included.
//
//   phone-doc <doc.md> [<folder>]   writes <title>.pdf there, or in ~/docs/phone, and prints its path
//
// A session sends that file to a phone, where a .md is only a file card. It's one tall page 432px
// wide, about a large iPhone, so nothing breaks across pages. A question's options carry its number,
// like 38a, since that's what gets typed back. Pictures go in only from ~/docs or from the doc's own folder, and
// nothing is fetched from the web. What was left out is said on the page and as a WARN line.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { lengthOf } from "../herdr-app/shared/clip-length.js";
import { shownLetter } from "../herdr-app/shared/decision.js";
import {
  codeOf,
  headless,
  imagesIn,
  isSource,
  isVideo,
  joining,
  pageOf,
  resolvePath,
} from "../herdr-app/shared/markdown.js";
import { questionsIn } from "../herdr-app/shared/questions.js";
import { fontCss, pageCss } from "../herdr-app/pick-theme.mjs";
import { isMain, launchChrome } from "../plugins/tc/skills/uat/walk.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

// Chrome rounds a page to a 300th of an inch, which leaves a white line down its side unless the size is a multiple of 8.
const WIDTH = 432,
  EDGE = 22,
  INNER = WIDTH - 2 * EDGE;
// A PDF page can be at most 14,400 points tall, and a CSS pixel is three quarters of one.
const TALLEST = 14400 / 0.75;
const MOST_BYTES = 20e6;
// Tried in turn on a file over that size: JPEG at full size first, then narrower. 900 is still twice the page's width.
const PICTURE_WIDTHS = [16384, 2400, 1600, 900];

const escape = (text) =>
  String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Tags a doc writes by hand, whose words stay. Anything else in angle brackets, like <slug>, is a word.
const TAGS =
  /<\/?(?:a|b|i|u|s|em|strong|code|kbd|sub|sup|small|span|div|p|center|details|summary|img|picture|source|table|thead|tbody|tr|t[hd]|[uo]l|li|h[1-6])(?:\s+(?:open|[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>]+)))*\s*\/?>/gi;
const capital = (text) => text.replace(/^\s*\S/, (first) => first.toUpperCase());

// Bold, italics, code, strikes and web links. A link to a file is only its words, since a phone can't open it.
export function inline(text) {
  const kept = [],
    keep = (html) => `\0${kept.push(html) - 1}\0`,
    // An address as a tag's own text. A tag already kept inside it, like another link's, would end it early, and the rest would
    // run as a script, so only that tag's words stay.
    address = (to) => escape(to).replace(/\0(\d+)\0/g, (_all, n) => kept[n].replace(/<[^>]*>/g, ""));
  let out = text
    .replace(/\0/g, "")
    .replace(/(?<!\\)(`+)(?!`)([\s\S]*?[^`])\1(?!`)/g, (_all, _marks, code) =>
      keep(`<code>${escape(code.replace(/^ (.*) $/s, "$1"))}</code>`),
    )
    .replace(/\\([!-/:-@[-`{-~])/g, (_all, mark) => keep(escape(mark)))
    .replace(/<(https?:\/\/[^\s<>]+)>/g, (_all, url) => keep(`<a href="${address(url)}">${address(url)}</a>`))
    .replace(/<br\s*\/?>/gi, () => keep("<br>"))
    .replace(TAGS, "");
  out = out.replace(
    /\[([^[\]]+)\]\((?:<([^<>]*)>|((?:[^()\s]|\([^()\s]*\))*))(?:\s+"[^"]*")?\)/g,
    (_all, words, spaced, bare) => {
      const to = spaced ?? bare;
      return /^(?:https?|mailto):/i.test(to) ? `${keep(`<a href="${address(to)}">`)}${words}${keep("</a>")}` : words;
    },
  );
  out = escape(out)
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<b>$1</b>")
    .replace(/(^|[^\w*])([*_])(?=\S)([^*_]*[^\s*_])\2(?![\w*])/g, "$1<i>$3</i>")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<s>$1</s>")
    .replace(/(?: {2,}|\\)\n/g, "<br>");
  while (/\0\d+\0/.test(out)) out = out.replace(/\0(\d+)\0/g, (_all, n) => kept[n]);
  return out;
}

// An item's text with every line after its first moved left by as far as its own words are set in, or by what a line has of
// that. What is still set in by four after it is code.
const level = (text, inset) => text.replace(new RegExp(`\\n(?:\\t| {1,${inset}})`, "g"), "\n");

const ITEM = /^(\s*)([-*+]|(\d{1,9})[.)])\s+(.*)$/;
// Text as paragraphs, quotes, rules and lists, each list in the item it's set in under.
export function prose(text) {
  const lines = text.split("\n");
  let out = "";
  for (let i = 0; i < lines.length;) {
    const line = lines[i],
      item = ITEM.exec(line);
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1]; // One that starts on a bullet's own line.
    if (fence) {
      const from = i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) i++;
      out += code({ text: lines.slice(from, ++i).join("\n") });
      continue;
    }
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      out += "<hr>";
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quoted = [];
      while (i < lines.length && lines[i].trim() && !(quoted.length && ITEM.test(lines[i])))
        quoted.push(lines[i++].replace(/^\s*> ?/, ""));
      out += `<blockquote>${prose(quoted.join("\n"))}</blockquote>`;
      continue;
    }
    if (item) {
      const edge = item[1].length,
        own = [item[4]];
      for (i++; i < lines.length; i++) {
        const next = ITEM.exec(lines[i]);
        if (
          next
            ? next[1].length <= edge
            : lines[i].trim() && !lines[i - 1].trim() && /^\s*/.exec(lines[i])[0].length <= edge
        )
          break;
        own.push(lines[i]);
      }
      const body = level(own.join("\n"), line.length - item[4].length);
      const [, box, rest] = /^\[([ xX])\]\s+([\s\S]*)$/.exec(body) ?? [null, null, body];
      const mark = box === null ? "" : `<span class="box">${box === " " ? "☐" : "☑"}</span> `;
      const tag = item[3] ? "ol" : "ul",
        inner = prose(rest).replace(/^<p>([\s\S]*?)<\/p>/, "$1");
      const li = `<li${box === null ? "" : ' class="check"'}>${mark}${inner}</li>`;
      // Items come one at a time, so one of the same kind right before this joins it.
      out = out.endsWith(`</${tag}>`)
        ? `${out.slice(0, -5)}${li}</${tag}>`
        : `${out}<${tag}${item[3] ? ` start="${item[3]}"` : ""}>${li}</${tag}>`;
      continue;
    }
    if (/^(?: {4}|\t)/.test(line)) {
      // Code set in by four, which no line of a paragraph gets here with.
      const from = i;
      while (i < lines.length && /^(?: {4}|\t|\s*$)/.test(lines[i])) i++;
      out += code({
        text: [
          "```",
          ...lines
            .slice(from, i)
            .map((l) => l.replace(/^(?: {4}|\t)/, ""))
            .join("\n")
            .trimEnd()
            .split("\n"),
          "```",
        ].join("\n"),
      });
      continue;
    }
    const words = [];
    while (i < lines.length && lines[i].trim() && !(words.length && (ITEM.test(lines[i]) || /^\s*>/.test(lines[i]))))
      words.push(lines[i++]);
    out += `<p>${inline(words.join("\n").trimStart())}</p>`;
  }
  return out;
}

// One choice of a question, as shared/questions.js read it, with the number and letter to type back.
const choice = ({ id, letter, recommended, label, body, shows = "" }) =>
  `<div class="choice${recommended ? " pick" : ""}"><div class="top"><span class="id">${id ?? ""}${shownLetter(letter)}</span><b>${inline(label.text || shows)}</b>${recommended ? '<span class="rec">Recommended</span>' : ""}</div>${prose(level(body.text, 2))}</div>`;

const cellsOf = (line) =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.replace(/\\\|/g, "|").trim());
// Every cell carries its column's name, hidden until the table turns into stacked rows. The first row is hidden then,
// unless it holds a picture or is all there is.
export function table(block, shot) {
  const [head, , ...rows] = block.text.split("\n").map(cellsOf),
    named = !headless(block);
  const drawn = (words, draw = shot) => {
    let html = "",
      at = 0;
    for (const m of imagesIn(words)) {
      html += inline(words.slice(at, m.index)) + draw((m[2] ?? m[3]).trim(), m[1]);
      at = m.index + m[0].length;
    }
    return html + inline(words.slice(at));
  };
  const cell = (words, i) =>
    `<td>${named && head[i] && words ? `<span class="col">${drawn(head[i], (_src, alt) => inline(alt))}</span>` : ""}${drawn(words)}</td>`;
  return `<table>${named ? `<tr>${head.map((words) => `<th>${drawn(words)}</th>`).join("")}</tr>` : ""}${rows.map((row) => `<tr>${row.map(cell).join("")}</tr>`).join("")}</table>`;
}

function code(block) {
  const { code: text, reads, longest } = codeOf(block);
  // A drawing made of letters falls apart when it wraps, so it gets smaller instead, down to what zooming can still read.
  const size = reads ? Math.max(6, Math.min(13, (INNER - 28) / (longest * 0.602))) : 13;
  return `<pre class="${reads && longest * 0.602 * 6 <= INNER - 28 ? "whole" : ""}" style="font-size:${size.toFixed(2)}px">${escape(text)}</pre>`;
}

const KINDS = { png: "png", jpg: "jpeg", jpeg: "jpeg", gif: "gif", webp: "webp", svg: "svg+xml", bmp: "bmp" };
const within = (file, folder) => {
  const rest = path.relative(folder, file);
  return rest !== "" && !rest.startsWith("..") && !path.isAbsolute(rest);
};
// Nothing plays in a PDF, so a video is its first frame there, made by what makes it for Docs.
function firstFrame(file) {
  const folder = tempFolder("phone-doc-"),
    script = fileURLToPath(new URL("../herdr-app/mods/tc-docs/clip.mjs", import.meta.url));
  try {
    const said = execFileSync(process.execPath, [script, "first", file, folder], {
      encoding: "utf8",
      timeout: 40_000,
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const { name, seconds } = JSON.parse(said),
      bytes = fs.readFileSync(path.join(folder, name));
    return {
      data: `data:image/${KINDS[path.extname(name).slice(1)]};base64,${bytes.toString("base64")}`,
      says: seconds ? `Video, ${lengthOf(seconds)}` : "Video",
    };
  } catch {
    return { why: "a video that can't be read" };
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
// A picture's bytes as an address the page can hold, or why it isn't there. The path is checked as written before
// the disk is touched, and a link on the disk isn't followed, since only looking at //host/share signs in to that host.
export function picture(src, doc, docs) {
  const named = resolvePath(src, doc.replace(/\\/g, "/")),
    kind =
      KINDS[
        path
          .extname(named ?? "")
          .slice(1)
          .toLowerCase()
      ];
  const full = named && path.resolve(named),
    folder = named && [path.dirname(doc), docs].find((one) => within(full, one));
  if (!(kind || isVideo(named)) || !folder) return { why: "outside ~/docs and the doc's folder" };
  try {
    let at = folder;
    for (const part of path.relative(folder, full).split(path.sep))
      if (fs.lstatSync((at = path.join(at, part))).isSymbolicLink()) return { why: "behind a link to somewhere else" };
    if (isVideo(named)) return firstFrame(full);
    return { data: `data:image/${kind};base64,${fs.readFileSync(full).toString("base64")}` };
  } catch {
    return { why: "not found" };
  }
}

const CSS = `
*{box-sizing:border-box}
html{background:var(--page);-webkit-print-color-adjust:exact}
body{margin:0;width:${WIDTH}px;color:var(--ink);font:400 var(--intro)/1.5 var(--font);overflow-wrap:anywhere;text-wrap:pretty}
section{padding:28px ${EDGE}px 36px;overflow:hidden}
h1,h2,h3,h4{font-weight:600;line-height:1.25}
h1{font-size:var(--storyNarrow);margin:0 0 14px}section>:first-child{margin-top:0}h2{font-size:var(--heading);margin:38px 0 10px}h3{font-size:var(--subheading);margin:28px 0 6px}
p{margin:0 0 13px}ul,ol{margin:0 0 14px;padding-left:22px}li{margin:0 0 8px}li>ul,li>ol{margin:8px 0 0}li>p{margin:8px 0 0}
ol{padding-left:28px}li.check{list-style:none;position:relative}.box{color:var(--dim);position:absolute;left:-22px}
b{font-weight:600}a{color:var(--main)}hr{border:0;border-top:1px solid var(--edge);margin:24px 0}
.verdict{background:var(--card);border-radius:var(--box);padding:12px 14px;margin:0 0 18px}.good,.rec{color:var(--new)}.needs{color:var(--gone)}
blockquote{margin:0 0 14px;padding:12px 14px;background:var(--card);border-radius:var(--box)}blockquote>:last-child,.choice>:last-child{margin-bottom:0}
code,pre{font-family:var(--mono);font-variant-ligatures:none}
code{font-size:.86em;background:var(--press);border-radius:var(--chip);padding:1px 4px}
pre{background:var(--card);border-radius:var(--box);padding:12px 14px;margin:0 0 16px;line-height:1.5;white-space:pre-wrap;text-wrap-style:auto}pre.whole{white-space:pre;line-height:1.3}
figure{margin:14px -10px 20px}img{display:block;max-width:100%;margin:0 auto;border-radius:var(--inset)}figcaption{color:var(--dim);font-size:var(--lead);line-height:1.4;margin:6px 10px 0}figcaption b{color:var(--ink);margin-right:8px}
.source{font-size:var(--lead);margin:-14px 0 20px}
.gone{color:var(--dim);background:var(--card);border-radius:var(--box);padding:12px 14px}
.choice{background:var(--card);border-radius:var(--box);padding:12px 14px;margin:0 0 8px}.choice.pick{background:var(--press)}.pick code{background:var(--edge)}
.top{display:flex;gap:10px;align-items:baseline}.top b{flex:1}.top+*{margin-top:4px}
.id{color:var(--main);font-weight:600;font-feature-settings:"tnum"}.rec{font-size:var(--lead);font-weight:500}
table{border-collapse:collapse;width:100%;margin:0 0 18px;font-size:var(--summary);line-height:1.4;overflow-wrap:break-word}
th,td{text-align:left;vertical-align:top;padding:8px 12px 8px 0;border-bottom:1px solid var(--edge)}th{color:var(--dim);font-weight:500}th:last-child,td:last-child{padding-right:0}
.col{display:none}
table.stack,.stack tbody,.stack tr,.stack td{display:block}.stack{font-size:var(--body)}.stack tr:has(th):not(:has(img),:only-child){display:none}.stack th{display:block;border:0;padding:0 0 8px}
.stack tr{border-bottom:1px solid var(--edge);padding:12px 0}.stack td{border:0;padding:0 0 8px}.stack td:first-child{font-weight:600}.stack td:last-child{padding:0}.stack td:empty{display:none}
.stack .col{display:block;color:var(--dim);font-size:var(--lead);font-weight:400}`;

// The doc's title, its page, what was left out of it, and how many bytes its pictures take. One shown
// twice counts once, as a PDF holds it, and only the kinds that are compressed already count.
export function pageFor(file, { docs = path.join(os.homedir(), "docs"), fonts = "" } = {}) {
  const { title: own, blocks } = pageOf(fs.readFileSync(file, "utf8")),
    title = own ?? path.basename(file, path.extname(file)),
    warnings = [];
  const asked = new Map(questionsIn({ blocks }).flatMap(({ id, options }) => options.map((o) => [o.at, { ...o, id }])));
  const counted = new Set(),
    videos = new Map(); // What each says of itself, under its frame.
  let verdict = false,
    pictures = 0;
  const shot = (src, alt) => {
    const { data, why, says } = picture(src, file, docs);
    if (says) videos.set(src, says);
    if (/^data:image\/(?:png|jpeg|gif|webp);/.test(data ?? "") && !counted.has(data)) {
      counted.add(data);
      pictures += (data.length - data.indexOf(",") - 1) * 0.75;
    }
    if (data) return `<img src="${data}" alt="${escape(alt)}">`;
    warnings.push(`left out a picture, ${why}: ${src}`);
    return "";
  };
  const gone = (alt) => `A picture is missing here${alt ? `: ${inline(alt)}` : "."}`;
  const parts = blocks.map((block, i) => {
    if (block.kind === "front") return ""; // Settings for a program that reads the file, not words of the doc.
    if (block.kind === "h2" || block.kind === "h3") {
      const [, marks, words] = /^(#+)\s+(.*?)\s*#*$/.exec(block.line),
        level = Math.min(marks.length, 4);
      return `<h${level}>${inline(words)}</h${level}>`;
    }
    if (block.kind === "code") return code(block);
    if (block.kind === "table")
      return table(block, (src, alt) => {
        const drawn = shot(src, alt),
          says = videos.get(src);
        return drawn ? drawn + (says ? `<i>${says}</i>` : "") : `<i>${gone(alt)}</i>`;
      });
    if (block.kind === "image") {
      const drawn = shot(block.src, block.alt),
        named = block.side && block.alt.trim().startsWith(`${block.side}:`),
        alt = named
          ? block.alt
              .trim()
              .slice(block.side.length + 1)
              .trim()
          : block.alt,
        says =
          (named ? `<b>${inline(block.side)}</b>` : "") +
          [videos.get(block.src), alt].filter(Boolean).map(inline).join(". ");
      return drawn
        ? `<figure>${drawn}${says ? `<figcaption>${says}</figcaption>` : ""}</figure>`
        : `<p class="gone">${gone(block.alt)}</p>`;
    }
    if (/<img\b/i.test(block.text.replace(/`[^`]*`/g, "")))
      warnings.push("left out a picture written as HTML inside other HTML");
    if (asked.has(i)) return choice(asked.get(i));
    const says = !verdict && /^Verdict:\s*([\s\S]*)$/i.exec(block.text);
    if (says) {
      verdict = true;
      const [, state, rest] = /^(good|needs you)?\b([\s\S]*)$/i.exec(says[1]) ?? [null, null, says[1]];
      return `<p class="verdict">${state ? `<b class="${/^good/i.test(state) ? "good" : "needs"}">${capital(state)}</b>${inline(rest)}` : inline(capital(says[1]))}</p>`;
    }
    // A picture in the middle of a sentence leaves the mark that followed it, like a full stop, on a line of its own.
    const text = blocks[i - 1]?.kind === "image" ? capital(block.text.slice(joining(block.text))) : block.text;
    return isSource(blocks, i) ? `<p class="source">${inline(text)}</p>` : prose(text);
  });
  // Lists come as one piece an item, so items that follow each other make one list.
  const body = parts.join("\n").replace(/<\/(ul|ol)>\n<\1(?: start="\d+")?>/g, "\n");
  // The page can load nothing but what is written in it, whatever a doc or a picture asks for.
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<title>${escape(title)}</title><style>${fonts}${pageCss()}${CSS}</style><body><section><h1>${escape(title)}</h1>
${body}</section></body></html>`;
  return { title, html, warnings, pictures };
}

// The title as a file's name that Windows takes too.
export function fileName(title) {
  const name = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100)
    .replace(/[. ]+$/, "");
  return /^(?:con|prn|aux|nul|com\d|lpt\d)?$/i.test(name.split(".")[0]) ? `Doc ${name}`.trim() : name;
}

// Runs in the page. Waits for the pictures and fonts, stacks the tables that don't fit, and gives each run of the page
// that fits in one PDF page a page of its own height, cut at a heading where there is one.
const LAY_OUT = `(async () => {
  const broken = [];
  for (const img of [...document.images]) await img.decode().catch(() => {
    broken.push(img.alt || "one with no words");
    const said = document.createElement("p");
    said.className = "gone";
    said.textContent = "A picture is missing here" + (img.alt ? ": " + img.alt : ".");
    (img.closest("figure") ?? img).replaceWith(said);
  });
  await document.fonts.ready;
  for (const table of document.querySelectorAll("table")) {
    // Past four lines a cell is a paragraph in a narrow column, which is harder to read than a stacked row.
    const tall = [...table.querySelectorAll("td")].some((td) => { const box = document.createRange(); box.selectNodeContents(td); return box.getBoundingClientRect().height > 4.5 * 21; });
    if (tall || table.querySelector("img") || table.scrollWidth > ${INNER}) table.classList.add("stack");
  }
  const first = document.querySelector("section"), tallest = ${TALLEST} - 80;
  for (let section = first; section.offsetHeight > tallest;) {
    const top = section.getBoundingClientRect().top, all = [...section.children];
    const past = all.findIndex((el) => el.getBoundingClientRect().bottom - top > tallest);
    if (past < 0) break;
    const heading = all.slice(1, past + 1).findLastIndex((el) => /^H[1-4]$/.test(el.tagName)) + 1;
    // One piece taller than a page stays with the headings right above it, Chrome cuts it, and what follows starts over.
    const alone = all[past].offsetHeight > tallest - 200 && all.slice(0, past).every((el) => /^H[1-4]$/.test(el.tagName) || el.className === "verdict");
    const cut = alone ? past + 1 : heading || past;
    if (cut >= all.length) break;
    const next = document.createElement("section");
    next.append(...all.slice(cut));
    section.after(next);
    section = next;
  }
  const sheet = document.createElement("style");
  document.querySelectorAll("section").forEach((section, i) => {
    section.style.page = "p" + i;
    sheet.textContent += "@page p" + i + "{margin:0;size:${WIDTH}px " + Math.min(${TALLEST}, Math.ceil((section.getBoundingClientRect().height + 1) / 8) * 8) + "px}";
  });
  document.head.append(sheet);
  return broken;
})()`;

// Runs in the page: each picture but a drawing as a JPEG no wider than this.
const shrink = (width) => `(async () => {
  for (const img of document.images) {
    if (img.src.startsWith("data:image/svg")) continue;
    img.dataset.full ??= img.src;
    const full = new Image();
    full.src = img.dataset.full;
    await full.decode();
    const scale = Math.min(1, ${width} / full.naturalWidth, 16384 / full.naturalHeight), canvas = document.createElement("canvas");
    canvas.width = Math.round(full.naturalWidth * scale);
    canvas.height = Math.round(full.naturalHeight * scale);
    const draw = canvas.getContext("2d");
    draw.fillStyle = getComputedStyle(document.documentElement).backgroundColor;
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.drawImage(full, 0, 0, canvas.width, canvas.height);
    img.style.width = img.getBoundingClientRect().width + "px";
    img.src = canvas.toDataURL("image/jpeg", 0.88);
    await img.decode();
  }
})()`;

// Writes the PDF and returns its path and what to say about it. `docs`, `chrome`, `most`, and `opened`, a Chrome that's
// already open, are for the tests.
export async function phoneDoc(
  file,
  {
    docs = path.join(os.homedir(), "docs"),
    folder = path.join(os.homedir(), "docs", "phone"),
    chrome,
    opened,
    most = MOST_BYTES,
  } = {},
) {
  const { title, html, warnings, pictures } = pageFor(path.resolve(file), { docs, fonts: fontCss() });
  const browser = opened ?? (await launchChrome({ width: WIDTH, height: 932 }, chrome));
  let id;
  const tmp = tempFolder("phone-doc-");
  try {
    const page = path.join(tmp, "page.html");
    fs.writeFileSync(page, html);
    const tab = await browser.newPage(),
      { cdp } = tab;
    id = tab.id;
    await cdp.send("Page.enable");
    await cdp.send("Emulation.setEmulatedMedia", { media: "print" });
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH,
      height: 932,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const loaded = cdp.once("Page.loadEventFired");
    await cdp.send("Page.navigate", { url: pathToFileURL(page).href });
    await loaded;
    for (const words of await cdp.evaluate(LAY_OUT, 60000))
      warnings.push(`left out a picture Chrome couldn't read: ${words}`);
    const print = async () =>
      Buffer.from(
        (await cdp.send("Page.printToPDF", { printBackground: true, preferCSSPageSize: true }, 120000)).data,
        "base64",
      );
    // Those rarely take less in the PDF, so with too many the first print would only be thrown away.
    let pdf = pictures > most ? null : await print();
    for (const width of PICTURE_WIDTHS) {
      if (pdf && pdf.length <= most) break;
      await cdp.evaluate(shrink(width), 120000);
      pdf = await print();
    }
    if (pdf.length > most)
      warnings.push(
        `the file is ${(pdf.length / 1e6).toFixed(1)} MB, over ${most / 1e6} MB, with its pictures already made smaller`,
      );
    cdp.close();
    fs.mkdirSync(folder, { recursive: true });
    const to = path.join(path.resolve(folder), `${fileName(title)}.pdf`);
    fs.writeFileSync(to, pdf);
    return { to, warnings };
  } finally {
    await (opened ? opened.closePage(id) : browser.close());
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) {
  const [file, folder, ...more] = process.argv.slice(2);
  if (!file || more.length || !/\.(?:md|markdown)$/i.test(file)) {
    console.error("usage: phone-doc <doc.md> [<folder>]");
    process.exit(2);
  }
  try {
    const { to, warnings } = await phoneDoc(file, { folder });
    for (const warning of warnings) console.error(`WARN ${warning}`);
    console.log(to);
  } catch (error) {
    console.error(`phone-doc: ${error.message}`);
    process.exit(1);
  }
}
