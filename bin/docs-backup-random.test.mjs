// Replay with BACKUP_SEED=<number> BACKUP_STEPS=<number> node --test bin/docs-backup-random.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { computer } from "./docs-backup.fixture.mjs";

const seed = Number(process.env.BACKUP_SEED ?? 72);
const steps = Number(process.env.BACKUP_STEPS ?? 6);
const blob = (text) =>
  createHash("sha1")
    .update(`blob ${Buffer.byteLength(text)}\0${text}`)
    .digest("hex");
const operations = [
  "edit",
  "retitle",
  "rename",
  "move",
  "copy",
  "delete",
  "list",
  "unlist",
  "unreadable",
  "full",
  "push",
  "kill",
  "clock",
  "send",
];

test(`backup seed ${seed}, ${steps} steps`, (t) => {
  let state = seed;
  const pick = (items) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return items[Math.floor((state / 2 ** 32) * items.length)];
  };
  const c = computer(t, { docs: {}, notes: {} });
  const files = new Map(),
    listed = new Map(),
    moved = new Map(),
    trace = [];
  const put = (file, text) => {
    files.set(file, text);
    c.doc(file, text);
  };
  const saveList = () =>
    fs.writeFileSync(c.state("left-out"), [...listed.keys()].map((file) => `docs/${file}\n`).join(""));
  const objects = () => new Set(c.git("rev-list", "--objects", "--all", "--no-object-names").split("\n"));
  put("local.md", `# Draft ${seed}\nlocal ${seed}\n`);
  listed.set("local.md", new Set());
  put("public.markdown", `# Public ${seed}\nordinary ${seed}\n`);
  put("photo.jpeg", `ordinary picture ${seed}`);
  saveList();
  let sends = 0;
  function send(fault = "", target = "") {
    trace.push(`send ${fault} ${target}`);
    if (fault) put("pending.txt", `ordinary ${seed} change ${sends}\n`);
    for (const [file, ids] of listed) if (files.has(file)) ids.add(blob(files.get(file)));
    for (const [file, original] of moved) if (listed.has(original)) listed.get(original).add(blob(files.get(file)));
    const denied = new Set([...listed.values()].flatMap((ids) => [...ids]));
    for (const [file, text] of files)
      if (file.startsWith("phone/") && text !== files.get("photo.jpeg")) denied.add(blob(text));
    const before = objects();
    const previous = c.git("for-each-ref", "--format=%(objectname)", "refs/heads/docs");
    if (fault) {
      const hook = c.state("fault.cjs");
      fs.writeFileSync(
        hook,
        `
        if (process.argv[1]?.endsWith("docs-backup.mjs")) {
          const fs = require("node:fs"), cp = require("node:child_process");
          const read = fs.statSync, run = cp.execFileSync, fault = "${fault}";
          let remaining = ${pick(Array.from({ length: 32 }, (_, i) => i + 1))};
          fs.statSync = (file,...args) => {
            if (fault === "unreadable" && file === ${JSON.stringify(path.join(c.docs, target))})
              throw Object.assign(new Error("held"), {code:"EBUSY"});
            return read(file,...args);
          };
          for (const op of ["writeFileSync","renameSync","unlinkSync","rmSync"]) {
            const write = fs[op];
            fs[op] = (...args) => {
              if (--remaining === 0) {
                if (fault === "kill") {
                  write(...args);
                  process.exit(99);
                }
                if (fault === "full") throw Object.assign(new Error("disk full"), {code:"ENOSPC"});
              }
              return write(...args);
            };
          }
          cp.execFileSync = (cmd,args,...rest) => {
            if (fault === "push" && args.includes("push")) throw new Error("offline");
            return run(cmd,args,...rest);
          };
          require("node:module").syncBuiltinESMExports();
        }`,
      );
      c.env.NODE_OPTIONS = `--require "${hook.replaceAll("\\", "/")}"`;
    }
    const result = c.run("send");
    sends++;
    delete c.env.NODE_OPTIONS;
    const report = c.run("status");
    assert.equal(report.code, 0, report.out);
    const status = report.out;
    for (const id of objects())
      if (!before.has(id))
        assert.ok(
          !denied.has(id),
          `private blob reached the remote: ${[...files].find(([, text]) => blob(text) === id)?.[0] ?? id}`,
        );
    const docs = c.heads().includes("docs");
    if (docs) {
      const commits = c
        .git("rev-list", "docs", ...(previous ? [`^${previous}`] : []))
        .split("\n")
        .filter(Boolean);
      for (const commit of commits) {
        const tree = c.git("ls-tree", "-r", commit);
        for (const [, id, file] of tree.matchAll(/blob ([0-9a-f]+)\t(.+)/g)) {
          assert.ok(
            !listed.has(file) && !file.startsWith("phone/") && !denied.has(id),
            `private file in history: ${file}`,
          );
        }
      }
    }
    const tree = docs ? c.git("ls-tree", "-r", "docs") : "";
    const remote = new Map([...tree.matchAll(/blob ([0-9a-f]+)\t(.+)/g)].map(([, id, file]) => [file, id]));
    for (const [file, text] of files) {
      if (file.startsWith("phone/")) {
        assert.ok(!remote.has(file), `${file} was sent`);
        continue;
      }
      const id = blob(text);
      if (denied.has(id) || listed.has(file)) {
        if (result.code === 0)
          assert.ok(
            !remote.has(file) ||
              (!listed.has(file) && !denied.has(remote.get(file)) && status.includes(`  docs/${file} (`)),
            `${file} was left in the latest copy`,
          );
      } else if (remote.get(file) !== id) {
        assert.ok(
          status.includes(`  docs/${file} (`) ||
            (result.code !== 0 && (status.includes("Failing since") || status.includes("hasn't confirmed"))),
          `${file} missing without a reason: ${status}`,
        );
        if (!fault) assert.fail(`${file} did not recover: ${status}`);
      }
    }
    if (!fault || fault === "unreadable") assert.equal(result.code, 0, result.out);
    if (fault === "push") assert.equal(result.code, 1, result.out);
    if (fault === "unreadable") assert.ok(status.includes(`  docs/${target} (can't be read)`), status);
    if (fault) send();
  }
  try {
    for (let step = 1; step <= steps; step++) {
      const op = pick(operations);
      const docs = [...files.keys()].filter((file) => /\.m(?:d|arkdown)$/.test(file));
      const file = pick(docs),
        text = files.get(file),
        name = `note-${seed}-${step}.md`;
      trace.push(`${op} ${file}`);
      switch (op) {
        case "edit":
          put(file, `${text}line ${step}\n`);
          break;
        case "retitle":
          put(`phone/${text.split("\n")[0].slice(2)}.pdf`, `rendered ${text}`);
          put(file, text.replace(/^#.*/, `# Title ${seed}-${step}`));
          break;
        case "rename":
        case "move":
        case "delete": {
          if (docs.length === 1 || (listed.has(file) && !listed.get(file).size)) break;
          if (op === "delete") fs.unlinkSync(path.join(c.docs, file));
          else {
            const to = op === "move" ? `archive/${name}` : name;
            fs.mkdirSync(path.dirname(path.join(c.docs, to)), { recursive: true });
            fs.renameSync(path.join(c.docs, file), path.join(c.docs, to));
            files.set(to, text);
            if (listed.has(file) || moved.has(file)) moved.set(to, listed.has(file) ? file : moved.get(file));
          }
          moved.delete(file);
          files.delete(file);
          break;
        }
        case "copy":
          if (pick([true, false])) put(name, text);
          else {
            put("phone/page.html", `questions ${step}`);
            put("phone/images/frame.jpeg", files.get("photo.jpeg"));
          }
          break;
        case "list":
          if (!listed.has(file)) listed.set(file, new Set());
          saveList();
          break;
        case "unlist":
          if (listed.size > 1) listed.delete(pick([...listed.keys()]));
          saveList();
          break;
        case "unreadable":
          send(op, "pending.txt");
          break;
        case "full":
        case "push":
        case "kill":
          send(op);
          break;
        case "clock": {
          const lock = c.state("docs.git/index.lock");
          if (!fs.existsSync(path.dirname(lock))) break;
          fs.writeFileSync(lock, "");
          const time = new Date(Date.now() + pick([-1, 1]) * 10 * 86400000);
          fs.utimesSync(lock, time, time);
          break;
        }
        case "send":
          send();
          break;
      }
    }
    send();
    t.diagnostic(`seed ${seed}: ${steps} steps, ${sends} sends`);
  } catch (error) {
    t.diagnostic(`seed ${seed}: ${trace.join("; ")}`);
    throw error;
  }
});
