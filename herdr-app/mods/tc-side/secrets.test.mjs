// Tests for secrets.mjs. Run: node --test herdr-app/mods/tc-side/secrets.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { isSecret } from "./secrets.mjs";

test("the tokens and logins of more services are secret", () => {
  const x = "X".repeat(24);
  for (const text of [
    `xapp-${x}`,
    `hf_${x}`,
    `GOCSPX-${x}`,
    `ya29.${x}`,
    `whsec_${x}`,
    `ASIA${"X".repeat(16)}`,
    "postgres://me:fake@db.example.test/app",
    `AWS_SECRET_ACCESS_KEY=${x}`,
  ])
    assert.equal(isSecret(`const a = "${text}"`), true, text);
  for (const text of [
    "http://localhost:5173/@fs/app.js",
    "git@github.com:me/app.git",
    "process.env.AWS_SECRET_ACCESS_KEY",
    "half_open",
    "https://example.test/a:b",
  ])
    assert.equal(isSecret(text), false, text);
});

test("a password or key is one by the name it's given, and code that only passes one along isn't", () => {
  const V = "FAKE-not-a-real-secret",
    shows = (...lines) => !isSecret(lines.join("\n"));
  for (const text of [
    `API_KEY=${V}`,
    `export DB_PASSWORD=${V}`,
    `  "apiKey": "${V}",`,
    `{"clientSecret":"${V}"}`,
    `const API_KEY: string = '${V}';`,
    `db_password: ${V}`,
    `password: fake words with spaces`,
    `DB_PASS = ${V}`,
    `curl "https://api.example.test/v1?api_key=${V}"`,
    `mysql --password=${V}`,
    `-H "Authorization: Bearer ${V}"`,
    `pass: "${V}",`,
    `PASS=${V}`,
    `dbPass: "${V}"`,
    `encryptionKey = "${V}"`,
    `signingKey: "${V}"`,
    `authKey: "${V}"`,
    `passwordHash: "${V}"`,
    `API_KEY2=${V}`,
    `PASSWORD1=${V}`,
    `PASSWORD="$2b$10$${V}"`,
    "password: fake;with(marks",
    `{ user: root, password: ${V} }`,
    `mysql --password ${V}`,
  ])
    assert.equal(shows(text), false, text);
  assert.equal(shows("const API_KEY =", `  "${V}";`), false, "on the line after its name");
  const began = process.cpuUsage(); // Its own work, since a busy computer takes longer over anything.
  shows(`password: a${" ".repeat(40_000)}{`);
  assert.ok(process.cpuUsage(began).user < 1_000_000, "a very long line");
  for (const text of [
    "const apiKey = process.env.API_KEY;",
    "  password: string;",
    "  password: string",
    "<Login token={token} />",
    "API_KEY=$DEPLOY_KEY",
    'API_KEY=""',
    "API_KEY=",
    "if (token === other.token) return;",
    "headers.set(name, `Bearer ${token}`)",
    "return tokens.map((token) => token.id);",
    "the password goes in the vault",
    "  pass: number;",
    "const pass = tests.filter((one) => one.ok);",
    "bypass: true",
    "--pass-through",
    'PASSWORD="$DB_PASSWORD"',
    'PASSWORD="${DB_PASSWORD}"',
    "const token = readToken();",
    "const token = await readToken()",
    "function login(user: string, password: string) {",
    "type Login = { password: string }",
  ])
    assert.equal(shows(text), true, text);
});
