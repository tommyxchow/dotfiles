// Replay with BACKUP_SEED=<number> BACKUP_STEPS=<number> node --test bin/docs-backup-random.test.mjs
// Exercise all operations in shuffled order: BACKUP_LONG=1 node --test bin/docs-backup-random.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { computer, KEY, PROJECT } from "./docs-backup.fixture.mjs";

const seed = Number(process.env.BACKUP_SEED ?? 17);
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
  "refused",
  "late",
  "word",
  "secret",
  "case",
  "link",
  "memory",
  "state",
  "second",
  "off",
  "gone",
  "twin",
];
const steps = Number(process.env.BACKUP_STEPS ?? (process.env.BACKUP_LONG ? operations.length : 4));

test(`backup seed ${seed}, ${steps} steps`, (t) => {
  let state = createHash("sha256").update(String(seed)).digest().readUInt32LE();
  const pick = (items) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return items[Math.floor((state / 2 ** 32) * items.length)];
  };
  const c = computer(t, { docs: {}, notes: {} });
  const files = new Map(),
    listed = new Map(),
    protectedIds = new Set(),
    other = new Map(),
    spellings = new Map(),
    moved = new Map(),
    trace = [];
  const put = (file, text) => {
    files.set(file, text);
    c.doc(file, text);
  };
  const saveList = (omit) =>
    fs.writeFileSync(
      c.state("left-out"),
      [...listed.keys()]
        .filter((file) => file !== omit)
        .map((file) => `docs/${spellings.get(file) ?? file}\n`)
        .join(""),
    );
  const objects = () => new Set(c.git("rev-list", "--objects", "--all", "--no-object-names").split("\n"));
  put("local.md", `# Draft ${seed}\nlocal ${seed}\n`);
  listed.set("local.md", new Set());
  put("public.markdown", `# Public ${seed}\nordinary ${seed}\n`);
  put("photo.jpeg", `ordinary picture ${seed}`);
  saveList();
  let sends = 0;
  function send(fault = "", target = "", retry = true) {
    trace.push(`send ${fault} ${target}`);
    if (fault) put("pending.txt", `ordinary ${seed} change ${sends}\n`);
    for (const [file, ids] of listed) if (files.has(file)) ids.add(blob(files.get(file)));
    for (const [file, original] of moved) if (listed.has(original)) listed.get(original).add(blob(files.get(file)));
    const denied = new Set([...protectedIds, ...[...listed.values()].flatMap((ids) => [...ids])]);
    for (const [file, text] of files)
      if (file.startsWith("phone/") && text !== files.get("photo.jpeg")) denied.add(blob(text));
    const before = objects();
    const previous = c.git("for-each-ref", "--format=%(objectname)").split("\n").filter(Boolean);
    const options = c.env.NODE_OPTIONS ?? "";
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
          let once = false;
          cp.execFileSync = (cmd,args,...rest) => {
            if (!once && args.includes("write-tree")) {
              once = true;
              if (fault === "late") fs.appendFileSync(${JSON.stringify(c.state("left-out"))},${JSON.stringify(`docs/${target}\n`)});
              if (fault === "word") fs.appendFileSync(${JSON.stringify(c.state("work-words"))},${JSON.stringify(`${target}\n`)});
              if (fault === "second" || fault === "off") {
                const child=cp.spawnSync(process.execPath,[process.argv[1],fault==="off"?"off":"send"],{env:{...process.env,NODE_OPTIONS:""},encoding:"utf8",timeout:30000});
                if (fault==="off" ? child.status!==0 : child.status!==1 || !child.stderr.includes("busy")) process.exit(87);
              }
            }
            if (fault === "push" && args.includes("push")) throw new Error("offline");
            return run(cmd,args,...rest);
          };
          require("node:module").syncBuiltinESMExports();
        }`,
      );
      c.env.NODE_OPTIONS = `${options} --require "${hook.replaceAll("\\", "/")}"`;
    }
    const result = c.run("send");
    sends++;
    c.env.NODE_OPTIONS = options;
    const report = c.run("status");
    assert.equal(report.code, 0, report.out);
    const status = report.out;
    for (const id of objects())
      if (!before.has(id))
        assert.ok(
          !denied.has(id),
          `private blob reached the remote: ${[...files].find(([, text]) => blob(text) === id)?.[0] ?? id}`,
        );
    const heads = c.heads(),
      docs = heads.includes("docs");
    for (const branch of heads) {
      for (const commit of c
        .git("rev-list", branch, "--not", ...previous)
        .split("\n")
        .filter(Boolean)) {
        const tree = c.git("ls-tree", "-r", commit);
        for (const [, id, file] of tree.matchAll(/blob ([0-9a-f]+)\t(.+)/g)) {
          assert.ok(
            (branch !== "docs" || (!listed.has(file) && !file.startsWith("phone/"))) && !denied.has(id),
            `private file in history: ${branch}/${file}`,
          );
        }
      }
    }
    if (["gone", "link", "late", "word", "off"].includes(fault)) {
      if (fault === "gone") assert.ok(!docs, "replaced missing history");
      assert.equal(result.code, 1, result.out);
      if (fault === "off") {
        assert.match(status, /^Off/);
        assert.equal(c.run("on", "me/copy").code, 0);
      }
      if (retry) send();
      return;
    }
    if (!fault) for (const [file, text] of other) assert.equal(c.git("show", file), text);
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
    if (!fault || fault === "unreadable" || fault === "second") assert.equal(result.code, 0, result.out);
    if (fault === "push") assert.equal(result.code, 1, result.out);
    if (fault === "unreadable") assert.ok(status.includes(`  docs/${target} (can't be read)`), status);
    if (fault && retry) send();
  }
  try {
    const remaining = [];
    for (let step = 1; step <= steps; step++) {
      if (!remaining.length) remaining.push(...operations);
      const op = pick(remaining);
      remaining.splice(remaining.indexOf(op), 1);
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
          if (listed.size > 1) {
            const out = pick([...listed.keys()]);
            send();
            saveList(out);
            send();
            listed.delete(out);
          }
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
        case "refused": {
          send();
          put(name, `unpublished ${seed} ${step}`);
          send("push", "", false);
          listed.set(name, new Set());
          saveList();
          send();
          break;
        }
        case "late":
          put(name, `became private ${step}`);
          listed.set(name, new Set());
          send("late", name);
          break;
        case "word":
        case "secret": {
          const word = `quillmark${seed}x${step}`,
            body = `example ${op === "word" ? word : KEY}\n`;
          protectedIds.add(blob(body));
          c.doc(`held-${step}.txt`, body);
          if (op === "word") send("word", word);
          break;
        }
        case "case": {
          const lower = `private-${step}.txt`;
          const upper = lower.toUpperCase();
          put(upper, `initial case ${seed}`);
          listed.set(upper, new Set());
          saveList();
          send();
          fs.unlinkSync(path.join(c.docs, upper));
          files.delete(upper);
          put(lower, `case ${seed}`);
          spellings.set(lower, upper);
          listed.set(lower, listed.get(upper));
          listed.delete(upper);
          saveList();
          break;
        }
        case "link": {
          const dest = path.join(c.docs, `folder-${step}`),
            alias = path.join(c.docs, `alias-${step}`),
            text = `junction ${seed} ${step}`;
          fs.mkdirSync(dest);
          fs.symlinkSync(dest, alias, "junction");
          fs.writeFileSync(path.join(dest, "new.txt"), text);
          protectedIds.add(blob(text));
          fs.appendFileSync(c.state("left-out"), `docs/alias-${step}\n`);
          send("link", "", false);
          fs.unlinkSync(alias);
          saveList();
          fs.unlinkSync(path.join(dest, "new.txt"));
          break;
        }
        case "memory":
        case "state": {
          const text = `ordinary ${op} ${step}`,
            secret = `private ${op} ${step}`;
          put(name, secret);
          listed.set(name, new Set());
          saveList();
          if (op === "memory") {
            c.note("saved.md", text);
            c.note("copy.md", secret);
            other.set(`memory:${PROJECT}/memory/saved.md`, text);
          } else {
            c.put("hq/notes/saved.md", text);
            c.put("hq/notes/copy.md", secret);
            other.set("state:hq/notes/saved.md", text);
          }
          send();
          break;
        }
        case "second":
        case "off":
          send(op);
          break;
        case "gone": {
          send();
          const old = c.git("rev-parse", "docs");
          c.git("update-ref", "-d", "refs/heads/docs", old);
          send("gone", "", false);
          c.git("update-ref", "refs/heads/docs", old);
          break;
        }
        case "twin":
          put(name, `private twin ${seed} ${step}`);
          put(`copy-${step}.txt`, files.get(name));
          listed.set(name, new Set());
          saveList();
          break;
      }
    }
    send();
    t.diagnostic(`seed ${seed}: ${steps} steps, ${sends} sends; ${trace.join("; ")}`);
  } catch (error) {
    t.diagnostic(`seed ${seed}: ${trace.join("; ")}`);
    throw error;
  }
});
