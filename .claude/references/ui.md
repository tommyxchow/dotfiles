# UI craft

Read this before building or changing a screen, as the global instructions say. The UI section there keeps the workflow: the design language, success only after it succeeds, loading and pending states, `uat`, and the browser rules.

- Style from theme tokens, and don't apply a muted style to a role that is already secondary, like `text-muted-foreground/60` or `onSurfaceVariant` at 60% alpha. Prefer deleting a decorative border over restyling it.
- Keep contrast readable and tap targets at least 24×24, grown with padding or an expanded hit area rather than a bigger visual, and describe errors in text.
- Scroll areas run flush to their edges: no padding outside the scroll that leaves a dead strip at the start or end, and content that clips at an edge meets the border or fades out.
- Put each readout beside the control that changes it and each action beside what it acts on, keep a control in the same place in every view, and give the most room to what is read most.
- Edges and baselines line up to the pixel, horizontally and vertically, including a corner button's inset against the content beside it. Check it by measuring a screenshot, not by eye.
- A control holds its place when content changes: a count that ticks, a label that swaps, or a row that loads gets a fixed slot, so nothing beside it moves.
- A number that changes in place, like a count, a timer, a price, a percentage, or a column of figures, is set in tabular figures so its digits keep their width as it ticks: `font-variant-numeric: tabular-nums` in CSS (`tabular-nums` in Tailwind), `FontFeature.tabularFigures()` in Flutter. It only works when the font has tabular figures, so check that it does.
- An empty view hides counts of nothing and dims controls with nothing to act on, keeps the ones that lead out of it, and gives its one useful line the room.
- Nested rounded corners are concentric: a padded child's radius is the parent's radius minus the padding between them, computed (`calc(var(--radius) - 4px)`) or stepped down a size token, never the parent's radius reused.
- Keep the layout strategy a screen already has (flex or grid, Column or Stack) unless changing it is the task or it is actually broken, because the sizes around it depend on it.
- Anything a person can click or tap reads as interactive at rest through at least one cue, like an underline, an icon beside it, a distinct color or weight, or a hover or press response, and a link still reads as going somewhere while a button reads as doing something. The look itself can be as unusual as the design wants, but hover alone doesn't count where there is no pointer. A destructive control says its verb ("Delete photo", not "OK") and never gets the default emphasis.
- Write UI copy in natural words, the way Apple's interface guidelines do ("What's the reason?" over "Report"), in sentence case for sentence-like phrases and Title Case for short labels and product names.
- A form error sits inline beside its field and is checked on blur, not on each keystroke and not in a toast. Submit stays enabled, and clicking it shows what's wrong.
- Prefer a visible control over an action hidden behind hover, a long press, or a gesture; a tap that opens a sheet or tooltip counts as visible.
- While a request is in flight, a chip, toggle, or banner whose meaning depends on the answer stays dimmed or hidden, so a default never reads as on, connected, or open.
- Give a request that can hang a timeout, and design for a slow, unstable, or offline connection, so the screen says what happened instead of loading forever.
- Time performance inside the running app at the user's real screen size and data, since a test host's numbers include its own overhead, and change only what measures slow, with before and after numbers for each change. Main-thread work fits one frame (16ms at 60Hz) per render while the user scrolls or types, and a one-off step like opening a long list blocks input for no more than about three frames (50ms).
- Do per-item work, like word marks, highlighting, or measuring text, when the item is drawn rather than for the whole list up front, and let repeated work, like a poll, a re-render, or a refetch, reuse any answer whose inputs haven't changed.
- Don't spend server work or API quota on content the user may never see, like an eager refetch, server rendering for offscreen rows, or uncapped revalidation. Pause a loop that isn't an Effect (canvas, `requestAnimationFrame`, a Dart timer) while its view is offscreen or backgrounded.
- Keep shareable state in the URL, settings in storage, auth in an httpOnly, Secure, SameSite cookie, and ephemeral UI state in memory.
- The empty, loading, error, and success states, realistic worst-case data, and the keyboard path are part of the feature, not follow-ups, because a PM finds them on the first click. Worst-case data is what real users produce: a long name or email, a count of exactly 1 or in the thousands, a missing optional field, non-Latin text.
