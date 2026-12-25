// Run: node --test herdr-app/shared/packages.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { packagesIn } from "./focus-packages.js";

// A diff of one hunk, with its counts worked out.
const hunk = (text, above = "") => {
  const lines = text.replace(/^\n|\n$/g, "").split("\n"),
    count = (sign) => lines.filter((line) => !line.startsWith(sign)).length;
  return `@@ -1,${count("+")} +1,${count("-")} @@${above && ` ${above}`}\n${lines.join("\n")}\n`;
};
const read = (path, text, above) => packagesIn({ path, patch: hunk(text, above) });
const told = (got) => got.packages.map(({ name, was, version }) => `${name} ${was} ${version}`);

test("new, moved and dropped packages are one line each, and nothing else needs reading", () => {
  const got = read(
    "app/package.json",
    `
   "dependencies": {
-    "gone": "1.0.0",
+    "@new/one": "^2.1.0",
     "react": "19.0.0",
-    "zod": "^3.1.0"
+    "zod": "^4.0.0 || ~5.1",
+    "here": "workspace:*"
   },`,
  );
  assert.deepEqual(got, {
    packages: [
      { name: "gone", version: null, was: "1.0.0", path: "app/package.json" },
      { name: "@new/one", version: "^2.1.0", was: null, path: "app/package.json" },
      { name: "zod", version: "^4.0.0 || ~5.1", was: "^3.1.0", path: "app/package.json" },
      { name: "here", version: "workspace:*", was: null, path: "app/package.json" },
    ],
    only: true,
  });
});

test("a line that only got a comma isn't a package that changed", () => {
  const got = read(
    "package.json",
    `\n   "dependencies": {\n-    "a": "1.0.0"\n+    "a": "1.0.0",\n+    "b": "1.0.0"\n   }`,
  );
  assert.deepEqual([told(got), got.only], [["b null 1.0.0"], true]);
});

test("anything but a plain package keeps package.json to read", () => {
  const list = (line) => `   "dependencies": {\n+    ${line}\n   }`;
  for (const text of [
    list('"a": "github:someone/a"'),
    list('"a": "someone/a"'),
    list('"a": "git+https://example.com/a.git#1.0.0"'),
    list('"a": "file:../a"'),
    list('"a": "npm:other@1.0.0"'),
    list('"a": "latest"'),
    list('"a": "1.0.0", "b": "1.0.0"'),
    list('"\u0430": "1.0.0"'), // A Cyrillic letter.
    '   "scripts": {\n+    "postinstall": "node x.js",\n     "test": "vitest"\n   }',
    '   "scripts": {\n+    "postinstall": "1.0.0"\n   }',
    '   "overrides": {\n+    "a": "1.0.0"\n   }',
    '   "pnpm": {\n     "overrides": {\n-      "a": "1.0.0"\n+      "a": "1.0.1"\n     }\n   }',
    '     "x": {\n       "dependencies": {\n+        "a": "1.0.0"\n       }\n     }',
    '   "patchedDependencies": {\n+    "a@1.0.0": "patches/a.patch"\n   }',
    '   "engines": {\n-    "node": ">=20"\n+    "node": ">=22"\n   }',
    '   },\n-  "packageManager": "pnpm@10.0.0"\n+  "packageManager": "pnpm@11.0.0"\n }',
    '   "name": "x",\n-  "version": "1.0.0",\n+  "version": "1.0.1",\n   "type": "module",',
    '-  "devDependencies": {\n+  "overrides": {\n     "a": "1.0.0"\n   }',
  ])
    assert.equal(read("package.json", text).only, false, text);
});

test("a package in a list the diff doesn't show is told, but its file stays to read, since it could be an override", () => {
  const got = read(
    "package.json",
    `     "a": "1.0.0",\n-    "b": "1.0.0",\n+    "b": "1.0.1",\n+    "lint": "eslint .",\n     "c": "1.0.0",`,
  );
  assert.deepEqual([told(got), got.only], [["b 1.0.0 1.0.1"], false]);
  // The list named in one part of the diff says nothing about the next.
  const two =
    hunk('   "dependencies": {\n+    "a": "1.0.0",\n     "b": "1.0.0",') +
    hunk('     "y": "1.0.0",\n+    "z": "1.0.0",');
  assert.equal(packagesIn({ path: "package.json", patch: two }).only, false);
});

test("a package that goes from one list to another isn't called new, and its file stays to read", () => {
  const got = read(
    "package.json",
    `
   "dependencies": {
+    "a": "1.0.0"
   },
   "devDependencies": {
-    "a": "1.0.0"
   }`,
  );
  assert.deepEqual(got, { packages: [], only: false });
});

test("each kind of manifest tells its packages", () => {
  for (const [path, text, above, packages] of [
    [
      "pubspec.yaml",
      "     mobx: ^2.0.0\n \n-    http: ^1.0.0\n+    http: ^1.1.0+2\n+    any_one: any",
      "dependencies:",
      ["http ^1.0.0 ^1.1.0+2", "any_one null any"],
    ],
    [
      "pubspec.yaml",
      " dev_dependencies:\n+  lints: '>=1.0.0 <3.0.0'\n   flutter:\n     sdk: flutter",
      "",
      ["lints null >=1.0.0 <3.0.0"],
    ],
    [
      "pnpm-workspace.yaml",
      " catalogs:\n   old:\n-    '@a/b': ^1.0.0\n+    '@a/b': ^2.0.0",
      "",
      ["@a/b ^1.0.0 ^2.0.0"],
    ],
    ["composer.json", '     "require-dev": {\n+        "a/b": "^1.0 || ^2.0"\n     }', "", ["a/b null ^1.0 || ^2.0"]],
    [
      "Cargo.toml",
      ' [target.\'cfg(unix)\'.dependencies]\n+libc = "0.2"\n log = { version = "0.4", features = [\n     "std",\n ] }\n+serde.workspace = true',
      "",
      ["libc null 0.2", "serde null workspace"],
    ],
    [
      "Cargo.toml",
      ' [dependencies]\n-tokio = { version = "1.0", features = ["full"] }\n+tokio = { version = "1.1", features = ["full"] }',
      "",
      ["tokio 1.0 1.1"],
    ],
    [
      "go.mod",
      " \tgithub.com/a/b v1.0.0\n-\tgithub.com/c/d v1.0.0 // indirect\n+\tgithub.com/c/d v1.1.0-0.20260101-abc // indirect\n )",
      "require (",
      ["github.com/c/d v1.0.0 v1.1.0-0.20260101-abc"],
    ],
    [
      "pyproject.toml",
      ' [project]\n dependencies = [\n-    "a[x]>=1.0",\n+    "a[x]>=2.0,<3",\n ]\n [dependency-groups]\n dev = [\n+    \'ruff\',\n ]',
      "",
      ["a >=1.0 >=2.0,<3", "ruff null *"],
    ],
    ["pyproject.toml", ' [tool.poetry.group.dev.dependencies]\n+pytest = "^8.0"', "", ["pytest null ^8.0"]],
    ["requirements_dev.txt", " -r base.txt\n-a==1.0\n+a==1.1", "", ["a ==1.0 ==1.1"]],
  ]) {
    const got = read(path, text, above);
    assert.deepEqual([told(got), got.only], [packages, true], text);
  }
});

test("another source, a feature or a setting keeps any manifest to read", () => {
  for (const [path, text, above] of [
    ["pubspec.yaml", " dependency_overrides:\n+  a: ^1.0.0"],
    ["pubspec.yaml", " environment:\n-  sdk: ^3.0.0\n+  sdk: ^3.1.0"],
    ["pubspec.yaml", "   a:\n     git:\n-      ref: 1.0.0\n+      ref: 1.0.1", "dependencies:"],
    ["pnpm-workspace.yaml", " overrides:\n+  a: ^1.0.0"],
    ["Cargo.toml", ' [dependencies]\n+a = { git = "https://example.com/a", version = "1.0" }'],
    ["Cargo.toml", ' [dependencies]\n-a = "1.0"\n+a = { version = "1.0", features = ["x"] }'],
    ["Cargo.toml", ' [features]\n+x = ["a/x"]'],
    ["Cargo.toml", ' [patch.crates-io]\n+a = "1.0"'],
    ["Cargo.toml", ' [package]\n-version = "1.0.0"\n+version = "1.0.1"'],
    ["Cargo.toml", ' debug = 1\n-opt-level = "2"\n+opt-level = "3"'],
    ["go.mod", " replace (\n+\ta.com/b => c.com/d v1.0.0\n )"],
    ["go.mod", " exclude (\n+\ta.com/b v1.0.0\n )"],
    ["go.mod", " module x\n-go 1.24\n+go 1.25"],
    ["pyproject.toml", ' [build-system]\n requires = [\n+    "a>=1.0",\n ]'],
    ["pyproject.toml", ' [project]\n dependencies = [\n+    "a @ https://example.com/a.whl",\n ]'],
    ["pyproject.toml", ' [tool.x]\n+a = "1.0"'],
    ["requirements.txt", "+--index-url https://example.com"],
    ["requirements.txt", "+-e git+https://example.com/a"],
    ["requirements.txt", "+a @ https://example.com/a.whl"],
    ["requirements.txt", "+a==1.0 --pre"],
  ])
    assert.equal(read(path, text, above).only, false, text);
});

test("a diff that isn't whole never says that packages are all there is", () => {
  const path = "requirements.txt",
    patch = `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-a==1\n+a==2\n`;
  assert.equal(packagesIn({ path, patch, add: 1, del: 1 }).only, true);
  assert.equal(packagesIn({ path, patch: patch.replaceAll("\n", "\r\n"), add: 1, del: 1 }).only, true);
  assert.equal(packagesIn({ path, patch, add: 2, del: 1 }).only, false);
  assert.equal(packagesIn({ path, patch: patch.slice(0, -6) }).only, false);
  assert.equal(packagesIn({ path, patch: "Binary files differ\n" }).only, false);
  assert.equal(packagesIn({ path }), null);
  assert.equal(packagesIn({ path: "src/packages.ts", patch }), null);
});

test("a name or version made to mislead is cut and has nothing hidden in it", () => {
  const { packages, only } = read(
    "package.json",
    `   "dependencies": {\n+    "__proto__": "1.0.0",\n+    "a": "\u202e1.0\u0007${"9".repeat(300)}"`,
  );
  assert.equal(only, false);
  assert.deepEqual(
    packages.map(({ name, version }) => [name, version.length]),
    [
      ["__proto__", 5],
      ["a", 100],
    ],
  );
  assert.doesNotMatch(packages[1].version, /\p{C}/u);
});

test("a huge diff is read in a moment", () => {
  const SIZE = 5e6,
    fill = (line) => line.repeat(Math.ceil(SIZE / line.length)),
    padded = (start) => fill(`${start}${" ".repeat(480)}\n`),
    many = Array.from({ length: SIZE / 50 }, (_, i) => `+    "a${i}": "1.0.0",\n+  a${i}: 1.0\n+a${i}==1\n`).join("");
  const texts = [" ", '+"', "+\n", "+a==1\n"].map(fill).concat(['+"a" : ', "+a = {", "+a:  '"].map(padded), many);
  for (const path of ["package.json", "pubspec.yaml", "Cargo.toml", "pyproject.toml", "go.mod", "requirements.txt"])
    for (const text of texts) {
      const from = performance.now(),
        got = packagesIn({ path, patch: `@@ -1,9000000 +1,9000000 @@ dependencies:\n${text}` }),
        took = performance.now() - from;
      assert.ok(took < 5000, `${path} took ${took}ms on ${JSON.stringify(text.slice(0, 20))}`);
      assert.ok(got.packages.length <= 300 && !got.only);
    }
});

test("a package that comes back from a fork isn't new, and where the fork was is no package", () => {
  const patch = [
    "@@ -10,8 +10,4 @@ dependencies:",
    "     flutter:",
    "         sdk: flutter",
    "-    text_field:",
    "-        git:",
    "-            url: https://github.com/someone/text_field.git",
    "-            ref: 76305e9b",
    "+    text_field: ^17.0.0",
    "     path: ^1.9.0",
    "     zone: ^1.0.0",
    "",
  ].join("\n");
  assert.deepEqual(packagesIn({ path: "pubspec.yaml", patch }), {
    packages: [{ name: "text_field", version: "^17.0.0", was: "elsewhere", path: "pubspec.yaml" }],
    only: false,
  });
});

test("a list that changed from end to end, with the one after it gone, still pairs old and new", () => {
  const patch = [
    "@@ -1,8 +1,5 @@",
    " {",
    '   "devDependencies": {',
    '-    "jest": "^29.7.0"',
    "-  },",
    '-  "overrides": {',
    '-    "undici": "^6.24.1"',
    '+    "jest": "^30.4.2"',
    "   }",
    " }",
    "",
  ].join("\n");
  assert.deepEqual(packagesIn({ path: "package.json", patch }), {
    packages: [{ name: "jest", version: "^30.4.2", was: "^29.7.0", path: "package.json" }],
    only: false,
  });
});

test("a package that's a file in the repo is read", () => {
  const patch = "@@ -1,1 +1,2 @@\n a==1.0\n+evil-1.0.whl\n";
  assert.equal(packagesIn({ path: "requirements.txt", patch }).only, false);
});
