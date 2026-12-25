import assert from "node:assert/strict";
import { test } from "node:test";
import { sensitiveOf } from "./focus-sensitive.js";

const each = (kind, paths) => {
  for (const path of paths.trim().split(/\s+/)) assert.equal(sensitiveOf(path), kind, path);
};

test("Sign-in stays to read, however its name is written", () =>
  each(
    "Sign-in",
    `src/auth/index.ts lib/OAuthProvider.dart lib/utils/twitch_oauth_scopes.dart src/SAMLHandler.java app/login/page.tsx
     components/LoginButton.tsx src/useSignIn.ts api/log_out.py src/webAuthn.ts cmd/admin_user_disable_2fa.go models/ApiKey.php
     src/sentry/models/apitoken.py src/sentry/models/authidentity.py modules/httpauth.go lib/access-token.ts routes/auth.js
     config/initializers/3_omniauth.rb lib/session.ts app/controllers/sessions_controller.rb app/api/session/route.ts
     server/src/dtos/session.dto.ts middleware.ts apps/web/src/proxy.ts config/credentials.yml.enc app/views/auth/new.html.erb
     src/middleware/isAuthenticated.ts src/requireAuthenticated.ts src/passkeys/verify.rs src/csrf.py src/main/java/com/example/login/LoginController.java src/OAuth2Client.ts`,
  ));

test("Who may do what stays to read", () =>
  each(
    "Permissions",
    `src/permissions.ts lib/permission_handler.dart app/policies/post_policy.rb app/Policies/PostPolicy.php src/rbac/check.go
     firestore.rules storage.rules database.rules.json .github/CODEOWNERS CODEOWNERS android/app/src/main/AndroidManifest.xml
     ios/Runner/Info.plist ios/Runner/Runner.entitlements infra/iam.tf policy/deploy.rego supabase/policies.sql src/access.ts
     models/role.py config/roles.yml src/accessControl.ts src/authorised.ts lib/authorisation.ts src/policies/user.ts src/post-owner.guard.ts src/authorization.ts`,
  ));

test("A step that changes the database stays to read, whichever tool it's for", () =>
  each(
    "Migration",
    `db/migrate/20240101_add_password.rb db/post_migrate/20240101_drop_x.rb app/users/migrations/0001_initial.py
     prisma/migrations/20240101_init/migration.sql prisma/schema.prisma drizzle/0003_smart_hulk.sql src/db/schema.ts
     supabase/migrations/20240101000000_init.sql alembic/versions/ae1027a6acf_add.py migrations/versions/4f1a_add.py
     src/main/resources/db/changes/V1_2__add_user.sql priv/repo/migrations/20240101_create.exs migrations/init.sql
     database/migrations/2014_10_12_000000_create_users.php modelmigration/v1_10/v93.go Data/Migrations/20240101_Init.cs
     packages/app/migrations/20240101_add/index.ts src/migrations/addUsers.ts
     db/migrate/20240101_create_stories.rb db/migrate/20240101_create_tests.rb migrations/0012_add_examples.sql`,
  ));

test("What runs on its own after a merge stays to read, one named test.yml too", () =>
  each(
    "Workflow",
    `.github/workflows/test.yml .github/workflows/test_backend.yaml .github/workflows/scripts/deploy.js .github/actions/setup/action.yml
     action.yml .gitlab-ci.yml .gitlab/ci/build.yml .circleci/config.yml .github/scripts/run-tests.sh .github/actions/test/index.js Jenkinsfile ci/Jenkinsfile.release azure-pipelines.yml
     .buildkite/pipeline.yml .forgejo/workflows/ci.yml`,
  ));

test("Money stays to read", () =>
  each(
    "Payments",
    `src/billing/plan.ts app/actions/checkout.ts app/checkout/page.tsx lib/stripe.ts models/Invoice.py api/refunds.go packages/app-store/stripepayment/lib/utils.ts
     lib/in_app_purchase.dart src/PaymentService.kt jobs/payouts.rb`,
  ));

test("A word that only holds one of these words isn't one", () =>
  each(
    null,
    `src/author.ts lib/authors/list.ts docs-site/authority-docs/page.tsx src/authenticity.ts src/tokenizer.py tokens/design-tokens.json
     app/_authenticated/home.tsx src/blogin.ts src/rolex.ts src/pinstripes.ts lib/bill.ts src/miami.ts src/oracle.ts src/facl.ts`,
  ));

test("A word that means something else there is left out", () =>
  each(
    null,
    `src/session-replay/player.ts src/scenes/sessions.tsx lib/models/shared_chat_session.dart src/useSessionStorage.ts src/aria-role.ts
     src/git/checkout.ts src/checkout-branch.ts lib/checkout_ref.py graphql/subscriptions.ts src/eventSubscription.go
     src/privacy-policy.tsx src/retention_policy.py src/bookingAccessLog.ts src/components/MigrationBanner.tsx
     services/migrations/github.go migrations/__init__.py src/migrations/Step2.tsx db/schema.rb ios/Runner/GoogleService-Info.plist
     packages/auth/package.json packages/auth/tsconfig.json src/store/middleware.ts README Makefile`,
  ));

test("Docs, pictures, styles, tests and translations about these are left out", () =>
  each(
    null,
    `tests/migrations/0001_initial.py docs/auth.md docs/migrate-guide.md .github/workflows/README.md src/auth/README.mdx assets/login.png src/login/login.module.css
     src/auth/login.test.ts test/auth/session.ts tests/test_login.py pkg/auth/auth_test.go spec/models/payment_spec.rb
     src/__tests__/auth.ts app/src/androidTest/java/LoginFlow.kt src/test/java/LoginTest.java e2e/checkout.ts src/Login.stories.tsx
     src/__snapshots__/login.snap locales/en/login.json messages/en/login.json config/locales/devise/auth.en.yml lang/de/passwords.php
     lib/l10n/login_en.arb`,
  ));

test("Odd paths have an answer", () => {
  for (const path of ["", "/", ".", "..", "a/", "__proto__", "constructor/toString.js", "🔐/😀.ts", "auth/", ".env"])
    assert.doesNotThrow(() => sensitiveOf(path), path);
  assert.equal(sensitiveOf("__proto__/constructor.js"), null);
  assert.equal(sensitiveOf("src\\auth\\login.ts"), "Sign-in");
});

test("A path of a million letters made to be slow isn't", () => {
  const many = (words) => words.repeat(1e6 / words.length);
  const paths = [
    ...[
      "a",
      "A",
      "1",
      "/",
      ".",
      "_",
      "-",
      "aA",
      "Aa",
      "a/",
      "1.",
      "_-",
      "é",
      "V1_",
      "locales/",
      "migrations/",
      "auth/test/",
    ].map(many),
    `migrations/${many("1")}`,
    `migrations/${many("1.")}/x`,
    `V${many("1_")}/`,
    `V1${many("_")}/x`,
    `${many("locales/")}.json`,
    `x/${many("polic_")}`,
    `.gitlab-ci${many(".yml")}/`,
    `Jenkinsfile${many("x")}/y`,
    many("checkout-"),
    many("sign-"),
  ];
  for (const path of paths) {
    const from = performance.now();
    sensitiveOf(path);
    const took = performance.now() - from;
    assert.ok(took < 2000, `${path.slice(0, 20)} took ${Math.round(took)}ms`);
  }
});
