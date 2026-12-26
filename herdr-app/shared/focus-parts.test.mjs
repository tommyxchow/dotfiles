import assert from "node:assert/strict";
import { test } from "node:test";
import { kindOf, partsOf } from "./focus-parts.js";

const file = (path, size = 10, more = {}) => ({ path, status: "M", add: size, del: 0, ...more });
const kind = (path, more) => kindOf(file(path, 1, more));
const names = (parts) => parts.map(({ part }) => part);
const pathsOf = (parts, name) => parts.find(({ part }) => part === name)?.files.map(({ path }) => path);

test("a file is told by whole words of its path, so code that only sounds like a test stays code", () => {
  for (const path of [
    "pkg/cmd/event/listen/listen_test.go",
    "src/components/ProgressRing.test.tsx",
    "e2e/src/specs/server/api/album.e2e-spec.ts",
    "tests/integration/wiki_test.go",
    "macos/GhosttyUITests/GhosttyThemeTests.swift",
    "homeassistant/test_config_flow.py",
    "evals/testdata/replays/loop.json",
    "src/components/Button.stories.tsx",
    "src/lib/api/__mocks__/resolve.ts",
    "tests/__snapshots__/history.test.tsx.snap",
  ])
    assert.equal(kind(path), "test", path);
  for (const path of [
    "src/latest/contest.ts",
    "script/ghmock/server.go",
    "open-api/immich-openapi-specs.json",
    "src/terminal/snapshot.zig",
    "packages/playwright-core/src/server/page.ts",
    "src/docs/documents-page.tsx",
    "src/i18n/index.ts",
    "src/languages.ts",
    ".github/workflows/check.yml",
    "Makefile",
  ])
    assert.equal(kind(path), "code", path);
});

test("docs, translations, pictures and deleted files are told apart from code", () => {
  for (const path of [
    "README.md",
    "docs/conf.py",
    "LICENSE",
    "LICENSE-MIT",
    ".changeset/config.json",
    "a/CHANGELOG",
    "web/page.mdx",
  ])
    assert.equal(kind(path), "docs", path);
  for (const path of [
    "i18n/en.json",
    "config/locales/simple_form.en.yml",
    "po/hr.po",
    "app/res/values/strings.xml",
    "lib/app_fr.arb",
  ])
    assert.equal(kind(path), "words", path);
  assert.equal(kind("assets/logo.svg"), "picture");
  assert.equal(kind("data/blob", { binary: true }), "picture");
  assert.equal(kind("src/old_test.go", { status: "D" }), "gone");
});

// The shape of immich #30893, which pins albums.
const ALBUMS = [
  file("mobile/lib/presentation/widgets/album/album_tile.dart", 76),
  file("mobile/lib/presentation/pages/remote_album.page.dart", 27),
  file("web/src/lib/components/album-page/AlbumCard.svelte", 17),
  file("web/src/lib/services/album.service.ts", 14),
  file("server/src/repositories/album.repository.ts", 12),
  file("server/src/services/sync.service.ts", 30),
  file("server/src/dtos/sync.dto.ts", 27),
  file("mobile/lib/infrastructure/repositories/sync_api.repository.dart", 5),
  file("packages/sdk/src/fetch-client.ts", 28),
];

test("files are gathered by what they're about, whichever folder they're in, the most changed first", () => {
  const parts = partsOf(ALBUMS);
  assert.deepEqual(names(parts), ["Album", "Sync", "Other"]);
  assert.equal(pathsOf(parts, "Album")[0], "mobile/lib/presentation/widgets/album/album_tile.dart");
  assert.equal(pathsOf(parts, "Album").length, 5);
  assert.deepEqual(pathsOf(parts, "Other"), ["packages/sdk/src/fetch-client.ts"]);
});

test("the same files in another order fall into the same parts", () => {
  const parts = partsOf(ALBUMS);
  assert.deepEqual(partsOf([...ALBUMS].reverse()), parts);
  assert.deepEqual(partsOf([...ALBUMS.slice(4), ...ALBUMS.slice(0, 4)]), parts);
});

test("a part has two or three words for a name when they always stand together", () => {
  const settings = "app/controllers/settings/two_factor_authentication",
    parts = partsOf([
      file("app/javascript/entrypoints/two_factor_authentication.ts", 81),
      file(`${settings}/otp_authentication_controller.rb`, 18),
      file(`${settings}/confirmations_controller.rb`, 9),
      file("app/javascript/components/ProgressRing.tsx", 7),
      file("app/javascript/components/ProgressRing.scss", 6),
      file("app/models/user.rb", 2),
    ]);
  assert.deepEqual(names(parts), ["Two factor authentication", "Progress ring", "Other"]);
});

// The shape of cli/cli #14960, nearly all of which is in one folder.
test("what the whole pull request is about names what the smaller parts leave, and comes first when it's the most", () => {
  const parts = partsOf([
    ...["schemacmd", "run", "report", "set", "graphqlcheck", "server"].map((name) =>
      file(`script/ghmock/${name}.go`, 400),
    ),
    file("script/ghmock/terminal.go", 150),
    file("script/ghmock/terminal_windows.go", 11),
    file(".github/scripts/issue-triage-report.cjs", 442),
    file(".github/workflows/issue-triage.yml", 100),
  ]);
  assert.deepEqual(names(parts), ["Ghmock", "Issue triage", "Terminal"]);
});

test("a handful of files needs no parts, and none are lost or told twice in a big pull request", () => {
  assert.deepEqual(names(partsOf(ALBUMS.slice(0, 4))), [""]);
  assert.deepEqual(partsOf([]), []);
  const many = Array.from({ length: 300 }, (_, i) =>
      file(`src/area${"abcdefghijkl"[i % 12].repeat(3)}/file-${i}.ts`, i),
    ),
    parts = partsOf(many);
  assert.ok(parts.length <= 7);
  assert.equal(new Set(parts.flatMap(({ files }) => files)).size, 300);
  assert.equal(parts.flatMap(({ files }) => files).length, 300);
});

test("thousands of files with endless paths don't hold up the panel, and their words can't be a part's whole screen", () => {
  let seed = 1;
  const letter = () => String.fromCharCode(97 + ((seed = (seed * 48271) % 2147483647) % 26)),
    shapes = [
      () => Array.from({ length: 1000 }, () => letter() + letter() + letter()).join("/"),
      () => Array.from({ length: 1300 }, () => letter() + letter()).join("-"),
      (i) => "Ab".repeat(2000) + i,
      (i) => "A".repeat(4000) + i,
      (i) => `${"/".repeat(4000)}${"a".repeat(500)}${i}`,
      (i) => `${".".repeat(4000)}${i}`,
      (i) => `__proto__/constructor/toString${i}`,
    ];
  for (const shape of shapes) {
    const files = Array.from({ length: 3000 }, (_, i) => file(shape(i), i % 9)),
      began = process.cpuUsage(); // Its own work, since a busy computer takes longer over anything.
    files.forEach(kindOf);
    const parts = partsOf(files);
    assert.ok(process.cpuUsage(began).user < 2_000_000);
    assert.equal(parts.flatMap(({ files }) => files).length, 3000);
    assert.ok(parts.every(({ part }) => part.length < 100));
  }
});
