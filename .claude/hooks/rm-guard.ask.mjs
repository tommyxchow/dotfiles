// Asks the installed Claude Code about every case in rm-guard.test.sh, and names each one it answers another way than the
// test says. Run it when a delete stops at a prompt that the guard should have caught, or after a Claude Code update:
//
//   run-js .claude/hooks/rm-guard.ask.mjs                the test's cases
//   run-js .claude/hooks/rm-guard.ask.mjs '<command>'    what it says about one command
//
// Nothing runs and no tokens are spent. Claude Code talks to a stand-in for its API on this computer, which hands it the
// commands as if a model had asked for them. It makes its delete check first, then refuses the rest, since auto mode can't
// work through a stand-in. In case that ever changes, every shell it starts ends before its first command (BASH_ENV), and
// each /tmp path in a case becomes a new empty folder. Give it only commands with /tmp paths.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const slashes = (file) => file.replaceAll("\\", "/");
const here = path.dirname(fileURLToPath(import.meta.url));
const box = fs.mkdtempSync(path.join(os.tmpdir(), "rm-guard-"));
const [work, config, ends] = ["work", "config", "ends.sh"].map((name) => path.join(box, name));
fs.mkdirSync(work);
fs.mkdirSync(config);
fs.writeFileSync(ends, "exit 0\n");

const one = process.argv[2];
const cases = one
  ? [{ command: one }]
  : execFileSync("bash", [slashes(path.join(here, "rm-guard.test.sh"))], {
      encoding: "utf8",
      env: { ...process.env, RM_GUARD_LIST: "1" },
    })
      .split("\0")
      .filter(Boolean)
      .map((line) => ({ asks: line.startsWith("asks "), command: line.slice(5) }));
// C:/tmp and /c/tmp are the two ways Git Bash writes a Windows path.
const inBox = (command) =>
  command
    .replaceAll("C:/tmp", slashes(work))
    .replaceAll(
      "/c/tmp",
      slashes(work).replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`),
    )
    .replaceAll("/tmp", slashes(work));

const answers = new Map();
let handed = false;
const api = http.createServer((request, response) => {
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    const asked = body ? JSON.parse(body) : {};
    for (const { content } of asked.messages ?? [])
      for (const block of Array.isArray(content) ? content : [])
        if (block.type === "tool_result")
          answers.set(
            block.tool_use_id,
            typeof block.content === "string"
              ? block.content
              : (block.content ?? []).map((part) => part.text).join(" "),
          );
    const hand = !handed && asked.tools?.some((tool) => tool.name === "Bash");
    handed ||= hand;
    const blocks = hand
      ? cases.map(({ command }, i) => ({
          block: { type: "tool_use", id: `toolu_${i}`, name: "Bash", input: {} },
          delta: {
            type: "input_json_delta",
            partial_json: JSON.stringify({ command: inBox(command), description: "Try it" }),
          },
        }))
      : [{ block: { type: "text", text: "" }, delta: { type: "text_delta", text: "Done" } }];
    response.writeHead(200, { "content-type": "text/event-stream" });
    const send = (type, data) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    const usage = { input_tokens: 1, output_tokens: 1 };
    send("message_start", {
      message: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: asked.model,
        content: [],
        stop_reason: null,
        usage,
      },
    });
    blocks.forEach(({ block, delta }, index) => {
      send("content_block_start", { index, content_block: block });
      send("content_block_delta", { index, delta });
      send("content_block_stop", { index });
    });
    send("message_delta", { delta: { stop_reason: hand ? "tool_use" : "end_turn" }, usage });
    send("message_stop", {});
    response.end();
  });
});

api.listen(0, "127.0.0.1", () => {
  // Not this session's sign-in, settings, hooks or variables.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(CLAUDE|ANTHROPIC_|HC_)|^[A-Z]$/.test(name)),
  );
  const claude = spawn(
    "claude",
    ["-p", "go", "--permission-mode", "auto", "--strict-mcp-config", "--setting-sources", "user"],
    {
      cwd: work,
      stdio: "ignore",
      env: {
        ...env,
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}`,
        ANTHROPIC_API_KEY: "made-up",
        BASH_ENV: slashes(ends),
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
        CLAUDE_CONFIG_DIR: config,
      },
    },
  );
  const late = setTimeout(() => claude.kill(), 60_000);
  claude.on("close", () => {
    clearTimeout(late);
    api.close();
    fs.rmSync(box, { recursive: true, force: true, maxRetries: 5 });
    let same = 0;
    cases.forEach(({ command, asks }, i) => {
      const answer = answers.get(`toolu_${i}`);
      const now =
        answer === undefined ? "gave no answer" : /built-in Claude Code safety check/.test(answer) ? "asks" : "runs it";
      if (one) console.log(now === "asks" ? answer.slice(answer.indexOf("What was flagged:")) : now);
      else if (now === (asks ? "asks" : "runs it")) same++;
      else console.log(`The test says it ${asks ? "asks" : "runs it"}, and Claude Code ${now}: ${command}`);
    });
    if (!one) console.log(`${same} of ${cases.length} cases get the answer the test says.`);
    process.exitCode = one || same === cases.length ? 0 : 1;
  });
});
