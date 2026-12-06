# Writing tests

Read this before writing or changing a test, as the global instructions say. The global file keeps the three core rules: new behavior gets tests, a bug fix starts with one, and a failing test is fixed in the code, never loosened.

- Before a behavior-preserving refactor of untested logic, add a characterization test that pins what the code does today. A deliberate behavior change is not one of these; don't pin the behavior you are replacing.
- Don't add test scaffolding for formatting, a mechanical rename, or a similarly low-impact edit with no behavior change.
- Test at the lowest level that can catch the failure: pure logic as a unit test, wiring as an integration test, and end-to-end only on critical journeys.
- Test across the seam: when a change consumes another module's output (a view fed by a table's filters, a page fed by a shared query), at least one test drives the real producer rather than a hand-built input.
- An end-to-end step asserts the state its action produced, like a value, the URL, or a count, before the next step, not only that something is visible, since a visibility check passes while the action did nothing. A regression test drives the interaction that failed, and strict mocks fail the test on any request nobody mocked.
- Tests assert what the user sees. A UI test finds elements the way a user does, by role and visible label, with a test id as the last resort.
- **Tests match the final behavior.** The tests in a change describe how the code works when the change is done. When the behavior changes along the way, update or delete the test for the earlier version rather than leaving both.
- Don't add a test that only records a step you passed through, including a check that the old value is absent (`not`, `not.toContain`, `not in` the value you removed). A negative test stays when the absence is something a user can observe today, like no email sent without consent or a viewer getting a 403. It goes only when its sole reason is a state the code passed through, like asserting a removed config key is gone. The same goes for a standing test or CI check whose only job is to stop a one-off mistake coming back, like a deleted file reappearing or an old name resurfacing. Add one only when the mistake is likely to recur, costly, and invisible to review, and keep it cheap.
- Choose cases from how the feature is used, not from the code's branches. Walk the main flow as the user, then ask what a real user does that breaks it: does it twice, comes back later, lacks permission, loses the connection midway, or arrives with old or empty data. Take only the ones this change can actually hit.
- Logic with a property that holds for every input, like a round trip, an invariant, idempotence, or a fast path that must match the simple version, gets a property test, with the repo's property-testing library or after asking to add one. A property like "the count equals the table's rows" catches a dropped row that hand-picked cases miss.
- Keep one case per distinct reason to fail. Two cases that would break for the same cause are one case. Spend the most where a miss costs most: permissions, money, and data that can be lost.
- **Size tests to the behavior**: roughly one focused test per stated behavior, in the repo's test style. Look for a test that already covers the case before adding one.
- Don't write a test to move a coverage number. Coverage finds untested code; it doesn't grade tests.
- Neighboring tests set the style and the scale. Where they are weak, write to the rules below rather than copying the weakness.
- Don't commit scratch checks, one-off scripts, or a focused or skipped test.
- A test must catch a relevant incorrect behavior. Deleting the implementation is one useful way to check that, not a universal rule, since a test that forbids an unwanted side effect may still pass.
- Check expected results independently of the implementation. Hand-written values and reviewed, focused snapshots both count; recomputing the same logic or accepting output you haven't read does not.
- Test the outcome, not the wording or the wiring. Assert a literal string, a constant, or a config value only when that exact value is the behavior, like an error message a user reads or a field another system parses.
- A test that only proves a framework or library works, or that a mock was called, tests nothing of ours.
- A new id parameter, like a record id in a route or a request body, gets a test that an id the caller can't read returns the same not-found as one that doesn't exist, so the response can't confirm the record is there.
- A `vi.mock` factory replaces the whole module, so an export it leaves out is `undefined` and fails only when the code calls it. List every export the code reaches, or spread the original from the factory's `importOriginal` argument.
- A test that has to change when the code is refactored without a behavior change is testing the implementation. Assert the outcome instead, or drop the test.
- A test reads top to bottom as one story (set up, act, assert) and is named for the behavior. Prefer plain duplication over a shared helper, and use no loops or conditionals.
- When a test fails, its message says what was expected and what happened, so the cause is obvious without a debugger.
- Use real dependencies where practical. At a slow, nondeterministic, or out-of-process boundary, prefer a fake (a small working stand-in) over a stub or mock.
- For vendor SDKs, prefer a wrapper you own when one fits; intercepting network requests is also valid.
- Fixtures for secrets (signing keys, tokens, passwords) use obviously fake values like `FAKE-TEST-SIGNING-KEY-not-a-real-secret`, never a real key format, header, or encoded value, since those read like a leak and can trip secret scanners. Where a test needs a real format, like a parser checking a PEM header, generate a throwaway key inside the test.
- Keep tests fast and deterministic: fake the clock, and never wait with a sleep.
- Each test sets up its own state and passes alone and in any order.
- Wipe Postgres test data only through one helper that first waits for the connection pool to go idle. `TRUNCATE` takes an `ACCESS EXCLUSIVE` lock, so an inline one can block behind a straggler query from the previous test, which shows up as a rare, slow hang.
- When several sessions deliberately share one local test database, run its tests under a file lock with a timeout (`flock -w <seconds> -E 75`, or `lockf -t <seconds>` on macOS, which both exit 75 on a timeout), and read 75 as "waited too long", not as a failing test.
- On macOS, run long evals and live checks under `caffeinate -i`, since the machine sleeping kills them partway and the loss looks like a flaky failure.
- Keep auto-waiting and retrying assertions. Whole-test retries don't prove flakiness is fixed: fix the cause, and keep the repo's retry configuration unless changing it is part of the task.
- When an existing test is wrong, say so and show why before changing it.
- **Trim when you touch a test file.** Delete the tests in it that these rules reject, like a wording pin, a removed-value check, or an exact duplicate, and name each one in the close. A deletion with a stated reason is cleanup, not the loosening the global rule forbids. When the trim would outgrow the change, list it as a follow-up instead.
