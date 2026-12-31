# A whole project

For `project`: which big pieces of this codebase could go, and what speed is free. It runs when the user asks, or says yes to an offer made because a project has clearly grown messy, never on a schedule. The map below replaces the pool, the autofix, and the four lenses. `SKILL.md`'s recon and Phase 3 and the Restraint section of [checklists.md](checklists.md) still hold, and so does never formatting or linting the whole repo.

1. **Map it, changing nothing.** Find the largest and most tangled pieces: size, how often they change, how many files lean on them, and what does the same job twice. Before calling something unused, search the whole repo for it, since scripts and hooks outside a folder call into it too. Read what each one is for in the docs, the decisions, and the commit that added it, since size alone proves nothing.
2. **List the few that matter most, worst first**, about seven at most. Each says what it does in the user's words, whether it earns its place, what the code would look like without it, and what would be lost. "It earns its place" is a full answer. Say what you checked and what is a guess, and never aim for a number of lines to cut, since that pushes toward cutting what matters.
3. **Pick up free speed on the way**: work done twice, too early, or for nobody, on a path people wait on. Measure it before and after in the same way, and keep the change only when the gain is clear of the noise.
4. **Do the small, clear ones**, one commit each, with behavior the same and the repo's checks green before the next. Leave a file another session is changing, and list it.
5. **Show a big removal before making it**, with what goes, what replaces it, and what it risks. Big means it takes away something the user can do or once chose, or the diff is too large to read in one sitting.

The summary opens with what got simpler or faster, with its numbers, then the list, then the removals that wait for a yes. When the user only wants to look, stop after the list.
