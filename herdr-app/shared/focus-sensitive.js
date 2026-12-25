// Which files always stay to read, whatever a pull request says about itself: sign-in, permissions, migrations, workflows and payments.
// Told from the path alone, by its whole words, so "tokenizer" and "author" aren't sign-in. Only a file that runs counts: a doc, a
// picture, a style, a translation or a test about sign-in lets nobody in.

const setOf = (words) => new Set(words.split(/\s+/));
// Counted in any folder or name. Two words with a + stand side by side, as in signIn or user/roles.
const WORDS = {
  Permissions:
    setOf(`permission permissions acl acls rbac abac authz authorization authorizer authorize authorized unauthorized authorisation authorise authorised unauthorised iam rls privilege privileges
    access+control clusterrole rolebinding user+role user+roles`),
  "Sign-in":
    setOf(`oidc openid saml sso ldap scim jwt jwks csrf xsrf login logins logout signin signup signout log+in log+out sign+in
    sign+up sign+out password passwords passwordless credential credentials secret secrets passkey passkeys webauthn mfa totp otp 2fa 2+fa
    two+factor access+token access+tokens refresh+token api+token api+tokens apitoken api+key api+keys`),
  Payments:
    setOf(`billing stripe paypal braintree adyen checkout checkouts invoice invoices refund refunds payout payouts purchase
    purchases paywall`),
};
// Python and Go join words, as in authprovider, httpauth and stripepayment.
const JOINED = { "Sign-in": /^(?:un|o)?auth(?!or|entic(?!at))|auth\d?$/, Payments: /payments?$/ };
// These mean too much else, like a recorded session or an ARIA role, so they count only as all the name says, beside words like these.
const ALONE = { Permissions: setOf("role roles access"), "Sign-in": setOf("session sessions") };
const BESIDE =
  setOf(`user users api use controller middleware cookie cookies store token manager service server provider model repository
  dto entity table schema handler guard helper context`);
const FOLDERS_NAME = setOf("index route page"); // Named for the folder it's in.
const GIT = setOf("git branch commit ref repo worktree pr sparse"); // A checkout beside one of these isn't a shop's.

// Files other tools know by their names or places. Info.plist asks for the camera and takes sign-in's way back into the app; Next's
// middleware is where it turns people away. Rails' db/schema.rb is left out, since it's written from the migrations.
const NAMED = {
  Workflow: [
    /(?:^|\/)\.(?:(?:github|gitea|forgejo)\/(?:workflows|actions|scripts)|gitlab\/ci|circleci|buildkite|woodpecker)\//i,
    /(?:^|\/)(?:\.gitlab-ci|\.travis|\.drone|(?:azure|bitbucket)-pipelines|cloudbuild|codemagic|bitrise)[^/]*\.ya?ml$/i,
    /^action\.ya?ml$|(?:^|\/)Jenkinsfile[^/]*$/i,
  ],
  Permissions: [
    /(?:^|\/)(?:CODEOWNERS|AndroidManifest\.xml|Info\.plist|(?:firestore|storage|database)\.rules(?:\.json)?)$/i,
    /\.(?:entitlements|rego|cedar|guard\.ts)$|(?:^|\/)(?:policies\/|(?:[^/]*[_-])?polic(?:y|ies)\.sql$)/i,
  ],
  "Sign-in": [/^(?:(?:apps|packages)\/[^/]+\/)?(?:src\/)?(?:middleware|proxy)\.[jt]s$/],
  Migration: [/\.prisma$|(?:^|\/)(?:db|database|drizzle|convex)\/schema\.(?:ts|js|sql)$/i],
};
// Rails', Django's, Prisma's, Drizzle's and most others' steps stand in one of these folders, or one deeper, and Flyway's by their names.
const STEPS = /(?:migrations?|(?:^|_)migrate|^drizzle|^alembic)$/i;
const DOES = setOf("add create make drop remove delete alter change rename move set update backfill enable disable");
const FLYWAY = /^(?:V\d[\d._]*|R)__/;

// What doesn't run. A folder or a name that ends in one of TESTS is a test's, like __tests__, androidTest or login_test.go.
const IDLE =
  setOf(`md mdx txt rst adoc png jpg jpeg gif svg webp avif ico pdf mp4 webm mov mp3 wav ttf otf woff woff2 css scss sass less
  snap po pot arb ftl strings xliff xlf mermaid license`);
const TESTS = setOf(
  "test tests spec specs e2e cy cypress playwright fixture fixtures testdata mock mocks stories snapshots examples",
);
const LOCALES = setOf("locales locale i18n l10n lang langs languages translations");
const LANGUAGE = /^[a-z]{2}(?:[-_][a-z]{2,4})?$/i;
const ABOUT_THE_PACKAGE = /(?:^|\/)(?:package|tsconfig[^/]*)\.json$/;

// "OAuthLogin_page" as o, auth, login, page. It looks one letter around and no further, so a very long name costs only its length.
const wordsOf = (part) =>
  (part.match(/[\p{L}\p{N}]+/gu) ?? [])
    .flatMap((run) => run.split(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/))
    .map((word) => word.toLowerCase());

const isTests = (folders) => folders.some((words) => TESTS.has(words.at(-1)));

// A step has a number in its name or its folder's, is SQL, or stands right in "migrations" and says what it does, like addUsers. A page or a tool about
// migrations is none of these. Its own name can end in "tests" or "stories", which are tables too, so only what it's in makes it a test's.
function isStep(parts, folders, name, words, ending) {
  const near = Math.max(0, parts.length - 2),
    at = parts.findIndex((part, i) => i >= near && STEPS.test(part));
  if (at < 0) return ending === "sql" && FLYWAY.test(name) && !isTests(folders);
  if (isTests(folders.slice(0, at))) return false;
  if (ending === "sql") return true;
  if (/^(?:tsx|jsx|json)$/.test(ending)) return false;
  const isNamed = /^migrations$/i.test(parts.at(-1)) && words.length > 1 && DOES.has(words[0]);
  return isNamed || /\d/.test(`${parts[at + 1] ?? ""} ${name}`);
}
const isTranslated = (parts, ending) =>
  /^(?:json|ya?ml|php|properties)$/.test(ending) &&
  (parts.some((part) => LOCALES.has(part.toLowerCase())) || (ending === "json" && LANGUAGE.test(parts.at(-1) ?? "")));

// Windows opens no path longer than half of this. Of a longer one only its two ends are read, so 3,000 of them can't hold up a panel.
const LONGEST = 500;

// "Sign-in", "Permissions", "Migration", "Workflow", "Payments" or null.
export function sensitiveOf(whole) {
  const path = whole.length > LONGEST ? `${whole.slice(0, LONGEST / 2)}/${whole.slice(-LONGEST / 2)}` : whole;
  const parts = path.split("/"),
    name = parts.pop(),
    dot = name.lastIndexOf("."),
    ending = name.slice(dot + 1).toLowerCase(),
    // "_authenticated" is a folder of every page behind sign-in.
    folders = parts.map((part) => (/^\W*_?authenticated\W*$/i.test(part) ? [] : wordsOf(part))),
    words = wordsOf(dot > 0 ? name.slice(0, dot) : name),
    all = [...folders, words].flat(),
    named = Object.keys(NAMED).find((kind) => NAMED[kind].some((at) => at.test(path)));
  if (IDLE.has(ending)) return null;
  // Before the tests go: test.yml is what runs them.
  if (named === "Workflow") return named;
  if (isStep(parts, folders, name, words, ending)) return "Migration";
  if (words[0] === "test" || isTests([...folders, words])) return null;
  if (named) return named;
  if (isTranslated(parts, ending) || ABOUT_THE_PACKAGE.test(path)) return null;
  const isGits = (at) => all[at] === "checkout" && (GIT.has(all[at - 1]) || GIT.has(all[at + 1]));
  for (const [kind, list] of Object.entries(WORDS)) {
    const counts = (word, at) => list.has(word) || list.has(`${word}+${all[at + 1]}`) || JOINED[kind]?.test(word);
    if (all.some((word, at) => counts(word, at) && !isGits(at))) return kind;
  }
  // Signing in opens a session, and many of them are more often a list of visits, unless something here handles them.
  if (words.join() === "sessions") return null;
  const says = words.length === 1 && FOLDERS_NAME.has(words[0]) ? (folders.at(-1) ?? []) : words;
  for (const [kind, list] of Object.entries(ALONE))
    if (says.some((word) => list.has(word)) && says.every((word) => list.has(word) || BESIDE.has(word))) return kind;
  return null;
}
