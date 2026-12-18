# LLM features

Read this before building a tool, a prompt, or an eval for a feature that calls a model, as the global instructions say. It is about the app's own model calls, not about how you work.

- **Fix the tool's shape, not the prompt.** When the model makes the same mistake twice, change the tool, since prompt patches for a tool-shape problem drift.
- **Build for the serving model.** It may be weaker than the one you build with, so evals run on it, and tool descriptions and errors spell out what it needs.
- **Evals sound like users.** Write eval prompts the way a user talks, with no tool or field names, and replay a reporter's exact prompts at full size. A fix for a reported prompt stays general, as `testing.md` says.
- **A prompt test pins anchors, not wording**: one anchor phrase per rule group, so rewording a rule breaks one pin rather than the suite.
- **Run evals sparingly.** Run only the eval plans the change touches, treat a failure that also fails on `main` as pre-existing, and give a live fix one attempt, since output is noisy and reruns cost quota.
