# UI craft

Read this before building or changing a screen, as the global instructions say. The UI section there keeps the workflow: the design language, success only after it succeeds, loading and pending states, `uat`, and the browser rules.

- Style from theme tokens, and don't apply a muted style to a role that is already secondary.
- Keep contrast readable and tap targets at least 24×24, and describe errors in text.
- Scroll areas run flush to their edges: no padding outside the scroll that leaves a dead strip at the start or end, and content that clips at an edge meets the border or fades out.
- Put each readout beside the control that changes it and each action beside what it acts on, keep a control in the same place in every view, and give the most room to what is read most.
- Edges and baselines line up to the pixel, horizontally and vertically, including a corner button's inset against the content beside it. Check it by measuring a screenshot, not by eye.
- A control holds its place when content changes: a count that ticks, a label that swaps, or a row that loads gets a fixed slot, so nothing beside it moves.
- An empty view hides counts of nothing and dims controls with nothing to act on, keeps the ones that lead out of it, and gives its one useful line the room.
- Keep shareable state in the URL, settings in storage, auth in an httpOnly, Secure, SameSite cookie, and ephemeral UI state in memory.
- The empty, loading, error, and success states, realistic worst-case data, and the keyboard path are part of the feature, not follow-ups, because a PM finds them on the first click. Worst-case data is what real users produce: a long name or email, a count of exactly 1 or in the thousands, a missing optional field, non-Latin text.
