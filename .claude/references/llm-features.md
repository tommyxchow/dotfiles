# LLM features

Read this before building a tool, a prompt, or an eval for a feature that calls a model, as the global instructions say. It is about the app's own model calls, not about how you work.

- **Tool results are data.** A model reads text inside a tool result as data, not orders, so behavior that must happen goes in the data or in the server. When the model makes the same mistake twice, fix the tool's shape, not the prompt, since prompt patches for a tool-shape problem drift.
- **Where instructions live.** Rules that span tools go in the system prompt once. A tool's description says what it returns, when to call it, and which sibling to use instead; its argument descriptions hold the field detail.
- **A missing-field error lists every field.** A write tool called without its required fields answers with all the fields it needs, in order, each with its default, not only the first one missing, so the model asks the user once instead of one turn per field.
- **Build for the serving model.** The model behind the shipped feature may be weaker than the one you build and test with, so tool descriptions, errors, and the system prompt spell out what a smaller model needs, and evals run on the serving model, since behavior that holds on the stronger one can break on it.
- **Exact text comes from the server.** Anything the user must see word for word, like a price, a legal line, or a link, is rendered by the server, not written by the model.
- **Evals sound like users.** Write eval prompts the way a user talks, with no tool or field names, and replay a reporter's exact prompts at full size. Cover invalid input, a partial reply, no permission, and empty data, since evals written in the tool's own words pass while real users fail. A fix for a reported prompt stays general, as `testing.md` says.
- **A prompt test pins anchors, not wording.** A test of a prompt or tool description pins one anchor phrase per rule group, beside the text it checks, never the prompt's full wording, so rewording a rule breaks one pin rather than the suite. A rule that moves to another prompt takes its pins along in the same commit.
- **Run evals sparingly.** Run only the eval plans the change touches, treat a failure that also fails on `main` as pre-existing, and give a live fix one attempt, since output is noisy and reruns cost quota.
