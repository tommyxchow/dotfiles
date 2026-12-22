// look.mjs against a real repo and folder made here, and CI answers as GitHub words them.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { drawable, dull, filesIn, hunkOf, jobNames, look, runLook, smaller, tidy } from "./look.mjs";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "look-")));
after(() => rmSync(root, { recursive: true, force: true }));
const START = Math.floor(Date.now() / 1000) * 1000 - 60_000;
// Every commit is made a minute after the start, by Git's clock too, however long the tests before it took.
const MADE = START / 1000 + 60, env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_COMMITTER_DATE: `${MADE} +0000` };
const git = (folder, ...args) => execFileSync("git", ["-C", folder, "-c", "user.email=me@example.test", "-c", "user.name=x", ...args], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
// A file changed `seconds` after the start.
function put(path, words, seconds) { mkdirSync(join(path, ".."), { recursive: true }); writeFileSync(path, words); const at = (START + seconds * 1000) / 1000; utimesSync(path, at, at); }
function repo(name) {
  const folder = join(root, name);
  mkdirSync(folder);
  git(folder, "init", "-q", "-b", "main");
  put(join(folder, "app.js"), "one\ntwo\nthree\n", -100);
  git(folder, "add", "app.js"); git(folder, "commit", "-q", "-m", "feat: start");
  return folder;
}
const one = async (agent) => (await look([{ id: "a", docs: [], since: START, ...agent }])).a.seen;

test("the newest of a change and a picture is what it's looking at, and the same one isn't sent again", async () => {
  const folder = repo("newest"), docs = join(root, "docs");
  put(join(folder, "app.js"), "one\n2\nthree\n", 100);
  const change = await one({ folder, docs: [docs] });
  assert.deepEqual([change.kind, change.name, change.added, change.removed, change.lines], ["change", "app.js", 1, 1, [["-", "two"], ["+", "2"], [" ", "three"]]]);
  assert.deepEqual(await one({ folder, docs: [docs], known: change.key }), { same: true });

  put(join(docs, "old.png"), "x", 50);
  assert.equal((await one({ folder, docs: [docs] })).kind, "change");
  put(join(docs, "shot.png"), "x", 150);
  const picture = await one({ folder, docs: [docs] });
  assert.deepEqual([picture.kind, picture.name], ["image", "shot.png"]);
  assert.deepEqual(await one({ folder, docs: [docs], known: picture.key }), { same: true });
});

test("a new file shows its first lines, a picture in the checkout is a picture, and secrets and lock files never show", async () => {
  const folder = repo("new-files");
  put(join(folder, "src", "nav.js"), "\n  a\n    b\n", 100);
  put(join(folder, ".env.local"), "KEY=FAKE-TEST-KEY-not-a-real-secret\n", 200);
  put(join(folder, "credentials.json"), "{}\n", 201);
  put(join(folder, "pnpm-lock.yaml"), "x\n", 202);
  const seen = await one({ folder });
  assert.deepEqual([seen.name, seen.path, seen.lines], ["src/nav.js", "src/nav.js", [["+", "a"], ["+", "  b"]]]);
  put(join(folder, "shot.png"), "x", 300);
  assert.equal((await one({ folder })).kind, "image");
});

test("with nothing pending it's the last commit made there, the code ahead of its tests", async () => {
  const folder = repo("commit");
  put(join(folder, "app.js"), "one\ntwo\nthree\nfour\n", 10);
  put(join(folder, "app.test.js"), "a\nb\nc\nd\n", 10);
  git(folder, "add", "app.js", "app.test.js"); git(folder, "commit", "-q", "-m", "feat: four");
  const seen = await one({ folder });
  assert.deepEqual([seen.name, seen.key, seen.lines], ["app.js", git(folder, "rev-parse", "HEAD").trim(), [["+", "four"]]]);
  assert.deepEqual(await one({ folder, known: seen.key }), { same: true });
  assert.equal(await one({ folder, since: (MADE + 1) * 1000 }), null, "one made before it started isn't its own");
});

test("what changed after an agent stopped isn't its own, whether it was committed or not", async () => {
  const folder = repo("stopped");
  put(join(folder, "app.js"), "mine\n", 100);
  const mine = (await one({ folder })).at;
  put(join(folder, "guest.js"), "theirs\n", 200);
  assert.deepEqual([(await one({ folder })).name, (await one({ folder, until: mine })).name], ["guest.js", "app.js"]);
  assert.equal(await one({ folder: repo("stopped-before"), until: START - 1 }), null);
});

test("a commit the checkout only moved to isn't its work", async () => {
  const from = repo("from"), clone = join(root, "clone");
  git(root, "clone", "-q", from, clone);
  assert.equal(await one({ folder: clone }), null);
});

test("a change in a checkout two agents share is nobody's, even when one of them isn't asked about", async () => {
  const folder = repo("shared");
  put(join(folder, "app.js"), "1\n", 100);
  const both = await look([{ id: "a", folder, docs: [], since: START }, { id: "b", folder: join(folder), docs: [], since: START, skip: true }]);
  assert.deepEqual([both.a.seen, both.b.seen], [null, null]);
});

test("a folder that's gone or isn't a repo has nothing and stops nobody", async () => {
  const folder = repo("fine");
  put(join(folder, "app.js"), "1\n", 100);
  const all = await look([{ id: "gone", folder: join(root, "gone"), docs: [join(root, "none")], since: START }, { id: "none", docs: [], since: START }, { id: "fine", folder, docs: [], since: START }]);
  assert.deepEqual([all.gone.seen, all.none.seen, all.fine.seen.kind], [null, null, "change"]);
});

test("a folder typed two ways is still one checkout", { skip: process.platform !== "win32" && "folder names differ by case here" }, async () => {
  const folder = repo("Cased");
  put(join(folder, "app.js"), "1\n", 100);
  const both = await look([{ id: "a", folder, docs: [], since: START }, { id: "b", folder: folder.toLowerCase(), docs: [], since: START }]);
  assert.deepEqual([both.a.seen, both.b.seen], [null, null]);
});

test("when Git can't answer, that isn't the same as nothing new", async () => {
  const folder = repo("broken-index");
  put(join(folder, "app.js"), "1\n", 100);
  writeFileSync(join(folder, ".git", "index"), "not an index");
  assert.equal(await one({ folder }), undefined);

  const lost = repo("lost-object"), was = git(lost, "rev-parse", "HEAD:app.js").trim();
  put(join(lost, "app.js"), "1\n", 100);
  rmSync(join(lost, ".git", "objects", was.slice(0, 2), was.slice(2)), { force: true });
  assert.equal(await one({ folder: lost }), undefined, "and the file isn't taken for a new one");
});

test("a repo with no commit yet shows its new file", async () => {
  const folder = join(root, "unborn");
  mkdirSync(folder); git(folder, "init", "-q");
  put(join(folder, "a.js"), "one\n", 100); git(folder, "add", "a.js");
  assert.deepEqual((await one({ folder })).lines, [["+", "one"]]);
});

test("a name with brackets is that file, pending or committed", async () => {
  const folder = repo("routes"), page = join(folder, "app", "[id]", "page.js"), other = join(folder, "app", "i", "page.js"), both = (words, at) => { put(page, `mine ${words}\n`, at); put(other, `other ${words}\n`, at - 1); };
  both("1", -50); git(folder, "add", "."); git(folder, "commit", "-q", "-m", "feat: routes");
  both("2", 100);
  const pending = await one({ folder });
  assert.deepEqual([pending.path, pending.lines, pending.added], ["app/[id]/page.js", [["-", "mine 1"], ["+", "mine 2"]], 1]);
  git(folder, "commit", "-qam", "feat: more");
  const commit = await one({ folder });
  assert.deepEqual([commit.path, commit.added, commit.lines.length], ["app/[id]/page.js", 1, 2]);
});

test("a merge isn't its work, so the last commit it made itself stays up", async () => {
  const folder = repo("merges");
  git(folder, "checkout", "-q", "-b", "side");
  put(join(folder, "mine.js"), "mine\n", 10); git(folder, "add", "mine.js"); git(folder, "commit", "-q", "-m", "feat: mine");
  git(folder, "checkout", "-q", "main");
  put(join(folder, "theirs.js"), "a\nb\nc\n", 10); git(folder, "add", "theirs.js"); git(folder, "commit", "-q", "-m", "feat: theirs");
  git(folder, "checkout", "-q", "side");
  // As if main came from someone else: only what was made on this branch is in this checkout's log.
  const log = join(folder, ".git", "logs", "HEAD");
  writeFileSync(log, readFileSync(log, "utf8").split("\n").filter((line) => !line.includes("theirs")).join("\n"));
  git(folder, "merge", "-q", "--no-ff", "-m", "merge main", "main");
  assert.equal((await one({ folder })).name, "mine.js");
  git(folder, "reset", "-q", "--hard", "HEAD^"); git(folder, "merge", "-q", "--no-ff", "--no-commit", "main"); git(folder, "commit", "-q", "-m", "merge by hand");
  assert.equal((await one({ folder })).name, "mine.js");
});

test("an empty new file and a huge one are passed over", async () => {
  const folder = repo("sizes");
  put(join(folder, "small.js"), "a\n", 100); put(join(folder, "empty.py"), "", 101); put(join(folder, "huge.txt"), "word\n".repeat(50_000), 102);
  assert.equal((await one({ folder })).name, "small.js");
});

test("no file that could hold a secret is ever shown", () => {
  const hidden = [".env", ".env.local", ".envrc", "prod.env", ".dev.vars", "terraform.tfvars", "a/prod.tfvars.json", "terraform.tfstate", ".netrc", "_netrc", ".npmrc", ".yarnrc.yml", ".pypirc", ".pgpass", ".git-credentials", ".htpasswd", "id_rsa", "keys/id_ed25519", "app.p12", "a.pfx", "a.pem", "server.key", "release.keystore", "credentials.json", "credentials.prod.json", "aws-credentials.json", "client_secret.json", "service-account.json", "serviceAccountKey.json", "token.json", "my-secrets.yaml", "secrets/prod.yaml", ".aws/config", ".ssh/config", ".kube/config", "passwords.txt", "prod.env.old", "env.production", ".envs/.production/.django", "local.settings.json", "api_keys.txt", "apikey.json", "private_key.txt", "deploy_rsa", "server.key.bak", "firebase-adminsdk-x.json", "auth.json", "github.token", ".vault-token", ".my.cnf", ".s3cfg"];
  assert.deepEqual(hidden.filter((path) => !dull(path)), []);
  assert.deepEqual(["src/env.js", "keyboard.js", "src/monkey.ts", "lib/tokens.css", "tokenize.js", "docs/environment.md", "block.js", "src/use-scroll-lock.ts", "src/wake-lock.js", "src/auth.ts", "src/environment.js"].filter(dull), []);
});

test("a key in a file with an ordinary name hides it, pending or committed", async () => {
  const folder = repo("keyed"), fake = "AKIA" + "X".repeat(16);
  put(join(folder, "b.js"), "one\n", 90); put(join(folder, "config.js"), `const id = "${fake}";\n\n\n`, 100);
  assert.equal((await one({ folder })).name, "b.js");
  git(folder, "add", "."); git(folder, "commit", "-q", "-m", "feat: config");
  assert.equal((await one({ folder })).name, "b.js");
});

test("a private key hides its file when only the lines after its first one would show", async () => {
  const folder = repo("cut"), body = Array.from({ length: 14 }, (_, i) => `FAKE${i}`), kind = "PRIVATE", key = [`-----BEGIN ${kind} KEY-----`, ...body].join("\n");
  put(join(folder, "b.js"), "one\n", 90);
  put(join(folder, "notes.txt"), `${body.join("\n")}\n${key}\n`, 100);
  assert.equal((await one({ folder })).name, "b.js", "a new file, with it past what's drawn");
  put(join(folder, "notes.txt"), "start\n", 100); git(folder, "add", "."); git(folder, "commit", "-q", "-m", "feat: notes");
  put(join(folder, "b.js"), "two\n", 160); put(join(folder, "notes.txt"), `${key}\nstart\n${body.slice(0, 2).join("\n")}\n`, 170);
  assert.equal((await one({ folder })).name, "b.js", "a changed one");
  git(folder, "add", "."); git(folder, "commit", "-q", "-m", "feat: key");
  assert.equal((await one({ folder })).name, "b.js", "a committed one");
});

test("the tokens and logins of more services hide a file", () => {
  const x = "X".repeat(24);
  for (const text of [`xapp-${x}`, `hf_${x}`, `GOCSPX-${x}`, `ya29.${x}`, `whsec_${x}`, `ASIA${"X".repeat(16)}`, "postgres://me:fake@db.example.test/app", `AWS_SECRET_ACCESS_KEY=${x}`]) assert.equal(drawable({ lines: [["+", `const a = "${text}"`]] }), false, text);
  for (const text of ["http://localhost:5173/@fs/app.js", "git@github.com:me/app.git", "process.env.AWS_SECRET_ACCESS_KEY", "half_open", "https://example.test/a:b"]) assert.equal(drawable({ lines: [["+", text]] }), true, text);
  assert.deepEqual(["vault.yml", "group_vars/vault.yaml", "config/keys.json"].filter((path) => !dull(path)), []);
});

test("a password or key hides its file by the name it's given, and code that only passes one along shows", async () => {
  const V = "FAKE-not-a-real-secret", shows = (...lines) => drawable({ lines: lines.map((text) => ["+", text]) });
  for (const text of [`API_KEY=${V}`, `export DB_PASSWORD=${V}`, `  "apiKey": "${V}",`, `{"clientSecret":"${V}"}`, `const API_KEY: string = '${V}';`, `db_password: ${V}`, `password: fake words with spaces`, `DB_PASS = ${V}`, `curl "https://api.example.test/v1?api_key=${V}"`, `mysql --password=${V}`, `-H "Authorization: Bearer ${V}"`,
    `pass: "${V}",`, `PASS=${V}`, `dbPass: "${V}"`, `encryptionKey = "${V}"`, `signingKey: "${V}"`, `authKey: "${V}"`, `passwordHash: "${V}"`, `API_KEY2=${V}`, `PASSWORD1=${V}`, `PASSWORD="$2b$10$${V}"`, "password: fake;with(marks", `{ user: root, password: ${V} }`, `mysql --password ${V}`]) assert.equal(shows(text), false, text);
  assert.equal(shows("const API_KEY =", `  "${V}";`), false, "on the line after its name");
  const began = performance.now(); shows(`password: a${" ".repeat(40_000)}{`); assert.ok(performance.now() - began < 1000, "a very long line doesn't hold up the cards");
  for (const text of ["const apiKey = process.env.API_KEY;", "  password: string;", "  password: string", "<Login token={token} />", "API_KEY=$DEPLOY_KEY", 'API_KEY=""', "API_KEY=", "if (token === other.token) return;", "headers.set(name, `Bearer ${token}`)", "return tokens.map((token) => token.id);", "the password goes in the vault",
    "  pass: number;", "const pass = tests.filter((one) => one.ok);", "bypass: true", "--pass-through", 'PASSWORD="$DB_PASSWORD"', 'PASSWORD="${DB_PASSWORD}"', "const token = readToken();", "const token = await readToken()", "function login(user: string, password: string) {", "type Login = { password: string }"]) assert.equal(shows(text), true, text);

  const folder = repo("named"), before = `{\n  "apiKey":\n    "old",\n${"  \"a\": 1,\n".repeat(20)}  "b": 1\n}\n`;
  put(join(folder, "b.js"), "one\n", 90); put(join(folder, "config.json"), before, 90); git(folder, "add", "."); git(folder, "commit", "-q", "-m", "feat: config");
  put(join(folder, "b.js"), "two\n", 160); put(join(folder, "config.json"), before.replace("old", V), 170);
  assert.equal((await one({ folder })).name, "b.js", "a value whose name is a line that didn't change");
});

test("every kind of private key hides its file", () => {
  for (const kind of ["", "RSA ", "OPENSSH ", "PGP "]) assert.equal(drawable({ lines: [["+", `-----BEGIN ${kind}PRIVATE KEY${kind === "PGP " ? " BLOCK" : ""}-----`]] }), false, kind);
  assert.equal(drawable({ lines: [["+", "the private key goes in the vault"]] }), true);
});

test("copies of pictures a day old are cleared, and newer ones stay", () => {
  const folder = join(root, "copies");
  put(join(folder, "old.png"), "x", -100_000); put(join(folder, "new.png"), "x", 0);
  tidy(folder); tidy(join(root, "none"));
  assert.deepEqual(readdirSync(folder), ["new.png"]);
});

test("a renamed file is listed once, by its new name", () => {
  assert.deepEqual(filesIn("R  new.js\0old.js\0 M app.js\0?? a b.txt\0"), ["new.js", "app.js", "a b.txt"]);
});

test("the biggest hunk leads, then the ones after it, and the counts are the whole file's", () => {
  const { lines, added, removed } = hunkOf("--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n@@ -9,2 +9,3 @@\n   keep\n+  c\n+    d\n+  e\n@@ -20 +21 @@\n-  f\n");
  assert.deepEqual(lines, [["+", "c"], ["+", "  d"], ["+", "e"], [" ", ""], ["-", "f"]]);
  assert.deepEqual([added, removed], [4, 2]);
});

test("when much of a hunk went, it starts just before what came in its place", () => {
  const gone = ["a", "b", "c", "d", "e"].map((word) => `-${word}`).join("\n"), { lines, removed } = hunkOf(`@@ -1,5 +1 @@\n${gone}\n+new\n`);
  assert.deepEqual([lines, removed], [[["-", "d"], ["-", "e"], ["+", "new"]], 5]);
  assert.equal(hunkOf(`@@ -1,5 +0,0 @@\n${gone}\n`).lines.length, 5, "all of it when nothing did");
});

// A gray PNG, `width` by `height`.
function png(width, height) {
  const part = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), size = Buffer.alloc(4), sum = Buffer.alloc(4); size.writeUInt32BE(data.length); sum.writeUInt32BE(crc32(body)); return Buffer.concat([size, body, sum]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(Buffer.alloc((width + 1) * height, 90))), part("IEND", Buffer.alloc(0))]);
}
test("a big picture gets a smaller copy, and one that's small or can't be read is left as it is", { skip: !["win32", "darwin"].includes(process.platform) && "Herdr runs on Windows and macOS" }, async () => {
  const big = join(root, "it's $big.png"), small = join(root, "small.png"), broken = join(root, "broken.png");
  writeFileSync(big, png(1280, 100)); writeFileSync(small, png(300, 100)); writeFileSync(broken, "x");
  const [copy, ...rest] = await Promise.all([big, small, broken].map(smaller)), made = readFileSync(copy);
  after(() => rmSync(copy, { force: true }));
  assert.deepEqual([made.readUInt32BE(16), made.readUInt32BE(20)], [640, 50]);
  assert.deepEqual(rest, [null, null]);
});

test("jobs of one workflow go by what tells them apart", () => {
  assert.deepEqual(jobNames(["test (macos)", "test (windows)"]), ["macos", "windows"]);
  assert.deepEqual(jobNames(["test (macos)", "lint"]), ["test (macos)", "lint"]);
  assert.deepEqual(jobNames(["test (macos)"]), ["test (macos)"]);
});

test("a run's jobs and a pull request's checks read the same, and no answer is told apart", async () => {
  const NONE = "0001-01-01T00:00:00Z", at = "2026-12-20T10:00:00Z", job = (name, status, conclusion, startedAt = at, completedAt = NONE) => ({ name, status, conclusion, startedAt, completedAt });
  const run = await runLook("https://github.com/o/r/actions/runs/7", async () => JSON.stringify({ headBranch: "main", jobs: [job("a", "completed", "success", at, "2026-12-20T10:05:00Z"), { ...job("b", "completed", "failure"), steps: [{ name: "Set up", status: "completed", conclusion: "success" }, { name: "Unit tests", status: "completed", conclusion: "failure" }] }, job("c", "in_progress", ""), job("d", "queued", "", NONE), job("e", "completed", "cancelled")] }));
  assert.equal(run.name, "CI on main");
  assert.deepEqual(run.jobs.map(({ state }) => state), ["passed", "failed", "running", "waiting", "stopped"]);
  assert.equal(run.jobs[0].to - run.jobs[0].from, 5 * 60_000);
  assert.deepEqual(run.jobs.map(({ step }) => step), [null, "Unit tests", null, null, null]);
  assert.equal(run.jobs[2].to, null);

  const pull = await runLook("https://github.com/o/r/pull/12", async () => JSON.stringify([{ name: "a", bucket: "pass", state: "SUCCESS" }, { name: "b", bucket: "pending", state: "IN_PROGRESS" }, { name: "c", bucket: "pending", state: "QUEUED" }, { name: "d", bucket: "skipping", state: "SKIPPED" }]));
  assert.deepEqual([pull.name, ...pull.jobs.map(({ state }) => state)], ["CI on #12", "passed", "running", "waiting", "skipped"]);
  assert.equal(await runLook("https://github.com/o/r/pull/12", async () => ""), undefined, "no answer isn't no run");
  assert.equal(await runLook("https://github.com/o/r", async () => ""), null);
});
