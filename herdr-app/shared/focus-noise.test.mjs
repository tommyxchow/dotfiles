import { test } from "node:test";
import assert from "node:assert/strict";
import { noiseOf } from "./focus-noise.js";

const of = (path, more) => noiseOf({ path, status: "M", add: 3, del: 1, ...more });
const all = (paths, reason, certain) => {
  for (const path of paths) assert.deepEqual(of(path), { reason, certain }, path);
};
const isRead = (path, more) => assert.equal(of(path, more), null, path);
const claims = (path, head) => assert.deepEqual(of(path, { head }), { reason: "generated", certain: false }, path);

test("a lockfile of any package manager is never to read", () => {
  all(
    `package-lock.json web/pnpm-lock.yaml yarn.lock bun.lock packages/embed/bun.lockb deno.lock Cargo.lock go.sum go.work.sum Gemfile.lock
    poetry.lock uv.lock scan-skill.py.lock composer.lock pubspec.lock ios/Podfile.lock flake.lock infra/auth/.terraform.lock.hcl mix.lock
    ios/Runner.xcworkspace/xcshareddata/swiftpm/Package.resolved Cartfile.resolved src/App/packages.lock.json Chart.lock conan.lock
    android/gradle.lockfile android/buildscript-gradle.lockfile stack.yaml.lock MODULE.bazel.lock .pnp.cjs`.split(
      /\s+/,
    ),
    "lockfile",
    true,
  );
  // Even where the repo says it isn't generated, so that GitHub shows it.
  assert.equal(of("pnpm-lock.yaml", { generated: false }).reason, "lockfile");
});

test("generated code is told by its name", () => {
  all(
    `lib/stores/auth_store.g.dart lib/models/user.freezed.dart lib/router.gr.dart test/user_test.mocks.dart lib/api/chat.pbgrpc.dart
    api/v1/service.pb.go api/v1/service_grpc.pb.go api/v1/service.pb.gw.go app/user_pb2.py app/user_pb2_grpc.pyi web/user_pb.js web/user_pb.d.ts
    packages/app-store/payment.services.generated.ts src/routeTree.gen.ts darwin/Sources/messages.g.swift next-env.d.ts convex/_generated/api.d.ts
    src/__generated__/PageQuery.graphql.ts pkg/apis/apps/v1/zz_generated.deepcopy.go Data/Migrations/20240101_Init.Designer.cs
    ios/Runner/GeneratedPluginRegistrant.m linux/flutter/generated_plugins.cmake`.split(/\s+/),
    "generated",
    true,
  );
  all(["supabase/functions/_shared/database.types.ts", "web/src/generated/client.ts"], "generated", false);
});

test("snapshots, built output and other people's code kept in the repo are never to read", () => {
  all(
    `src/__snapshots__/list.test.tsx.snap test/__snapshots__/view.html src/snapshots/cli__help.snap tests/components/hue/snapshots/test_light.ambr
    e2e/__image_snapshots__/home.png web/icons.e2e.ts-snapshots/icons-linux.png test/goldens/button.png pkg/testdata/out.golden
    drizzle/meta/0004_snapshot.json drizzle/meta/_journal.json`.split(/\s+/),
    "snapshot",
    true,
  );
  all(["public/app.min.js", "lib/index.js.map", "lib/index.d.ts.map", ".next/server/page.js"], "built", true);
  all([".github/actions/label/dist/index.js", "packages/ui/dist/index.d.ts"], "built", true);
  all(
    `node_modules/left-pad/index.js vendor/github.com/pkg/errors/errors.go tools/vendor/gopkg.in/yaml.v3/yaml.go .yarn/releases/yarn-4.1.0.cjs
    ios/Pods/Sentry/a.m Pods/Sentry/a.m`.split(/\s+/),
    "vendored",
    true,
  );
  all(
    `vendor/autoload.php app/static/admin/js/vendor/jquery/jquery.js third_party/forked/gotestsum/a.go`.split(/\s+/),
    "vendored",
    true,
  );
  all(["android/gradlew"], "vendored", false);
});

test("code someone wrote stays to read, whatever its name looks like", () => {
  for (const path of `lib/build.ts scripts/build/x.js build/webpack.config.js packages/next/src/build/index.ts cmd/out/main.go src/lock.ts
    src/file.lock.ts src/snapshot.ts pkg/dashboard/snapshots/store.go docs/generated-types.md app/generated/[slug]/page.tsx hack/verify-generated.sh
    proto/buf.gen.yaml scripts/gen.ts tests/test_generated.py packages/vendor-portal/index.ts apps/web/src/app/vendor/orders/page.tsx
    app/(shop)/third-party/page.js third_party/packages/flutter_svg/lib/svg.dart src/components/Pods/index.tsx src/types.d.ts scripts/dist/upload.sh
    packages/cli/dist/run.ts lib/admin.js lib/min.js levels/level1.map test/goldens/goldens_test.dart pkg/roles.snapshot.json types/database.ts
    .yarn/patches/react.patch src/meta/journal.json android/gradle/wrapper/gradle-wrapper.properties .github/workflows/triage.lock.yml
    src/dist.ts src/distribution/index.js src/node_modules.ts envoy/config.pb.txt`.split(/\s+/))
    isRead(path);
});

test("a file that only moved is never to read, and one that changed on the way is", () => {
  const moved = { status: "R", oldPath: "src/a.ts", add: 0, del: 0 };
  assert.deepEqual(of("lib/a.ts", moved), { reason: "moved", certain: true });
  // The panel says so of a picture, since its lines can't. A copy leaves the first one where it was.
  assert.equal(of("lib/logo.png", { ...moved, binary: true, same: true }).reason, "moved");
  isRead("lib/a.ts", { ...moved, status: "C" });
  isRead("lib/a.ts", { ...moved, add: 1 });
  isRead("lib/a.ts", { ...moved, del: 1 });
  isRead("lib/logo.png", { ...moved, binary: true });
  isRead("run.sh", { status: "M", add: 0, del: 0 }); // Its mode changed.
});

test("what .gitattributes says is believed, and it can say that a file is written by hand", () => {
  assert.deepEqual(of("mypy.ini", { generated: true }), { reason: "generated", certain: false });
  assert.deepEqual(of("libs/zlib/inflate.c", { vendored: true }), { reason: "vendored", certain: false });
  isRead("css/theme.min.css", { generated: false });
  isRead("vendor/ours/index.php", { vendored: false });
  isRead("src/api.ts", { generated: false, head: "// @generated\n" });
  assert.equal(of("vendor/ours/index.php", { generated: false, vendored: true }).reason, "vendored");
  // A path that settles it is surer than a mark.
  assert.equal(of("lib/a.g.dart", { generated: true }).certain, true);
});

test("a file whose top comment says it was generated is never to read, as a claim", () => {
  const licence = "// Copyright 2014 The Authors.\n//\n// Licensed under the Apache License.\n\n";
  claims("pkg/pref/themes.go", `${licence}// Code generated by go generate; DO NOT EDIT.\n\npackage pref\n`);
  claims("lib/a.dart", "// GENERATED CODE - DO NOT MODIFY BY HAND\n");
  claims("web/a.js", "/**\n * @fileoverview\n */\n// GENERATED CODE -- DO NOT EDIT!\n");
  claims("a.rbs", "# Generated by the protocol buffer compiler.  DO NOT EDIT!\r\n");
  claims("a.ts", "\uFEFF/* eslint-disable */\n/** @generated SignedSource<<9e1>> */\n");
  claims("a.rs", "//! This file is @generated by `cargo build-man`.\n");
  claims("a.cs", "//-------\n// <auto-generated>\n//     This code was generated by a tool.\n");
  claims("bluetooth.py", '"""Automatically generated file.\n\nTo update, run hassfest\n"""\n');
  claims("requirements.txt", "#\n# This file is autogenerated by pip-compile with Python 3.12\n#\n");
  claims("schema.d.ts", "/**\n * This file was auto-generated by openapi-typescript.\n */\n");
  claims("a.ts", "/**\n * Api\n * DO NOT MODIFY - This file has been generated using a tool.\n */\n");
  claims("a.sql", "-- NOTE: This file is auto generated by ./sql-generator\n");
  claims("a.go", "/*\nThis file is generated by the sdk\nDO NOT EDIT\n*/\n");
  claims("a.ts", "'use client'\n\n// ⚠️  GENERATED FILE - DO NOT EDIT\n");
  claims("a.php", "<?php\n# This file is automatically generated.\n");
  claims("docs/api.md", "<!-- Generated by typedoc: do not edit by hand -->\n# API\n");
  claims("src/types.ts", "export type Json =\n  | string\n  | number\n");
});

test("a file that only speaks of generated code stays to read", () => {
  // A script that writes such files, with its own comment closed first (from prisma/prisma).
  isRead("scripts/emit.mjs", {
    head: "/*\n * Writes the types.\n */\nconst header = `\n// GENERATED FILE - DO NOT EDIT\n// @generated\n`;\n",
  });
  isRead("tools/gen.py", { head: 'HEADER = "# Code generated by gen.py. DO NOT EDIT."\n# @generated\n' });
  isRead("src/filter.ts", { head: "// Skips files with an @generated marker, and those that say DO NOT EDIT.\n" });
  isRead("src/filter.ts", { head: "// @generated files are skipped here.\n// Auto-generated ids are kept.\n" });
  // People edit these after.
  isRead("shop/migrations/0002_price.py", {
    head: "# Generated by Django 5.0 on 2024-01-01 10:00\n\nfrom django.db import migrations\n",
  });
  isRead("build.gradle.kts", { head: "/*\n * This file was generated by the Gradle 'init' task.\n */\n" });
  isRead("gh.env", { head: "# Do not modify this file, it's needed for CI\n" });
  // A heading of a document isn't a comment.
  isRead("docs/codegen.md", { head: "# Auto-generated code\n\n# This file is automatically generated.\n" });
  isRead("types.ts", { head: "export type Json = string | number;\n" });
});

test("a huge or hostile file takes no time", () => {
  const big = 1 << 20,
    started = performance.now();
  for (const piece of [
    "a",
    "a/",
    "dist/",
    "vendor/a.",
    "vendor/a.a",
    "generated.",
    ".gen.",
    "1",
    "_pb2",
    "-",
    "__snapshots__",
    "meta/1",
  ])
    of(piece.repeat(big / piece.length));
  for (const piece of [
    "a",
    " ",
    "\n",
    "//",
    "// ",
    "/*",
    '"""',
    "*",
    "- ",
    ". ",
    "generated ",
    "do not ",
    "@generated ",
    "export type Json =",
    '"use a"',
    "<?a ",
  ])
    for (const start of ["", "// ", "/*\n"]) of("src/a.ts", { head: start + piece.repeat(big / piece.length) });
  // Many small ones with only spaces before a letter, which one long one is too few of to tell.
  for (let i = 0; i < 3000; i++) of("src/a.ts", { head: `${" ".repeat(5990)}x` });
  // It takes about 50ms. Anything that looked at each piece again for every other would take minutes.
  assert.ok(performance.now() - started < 5000);
  // And a claim under a million letters isn't looked for.
  isRead("src/a.ts", { head: `// ${"a".repeat(big)}\n// @generated\n` });
});
