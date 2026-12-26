// Where the docs are, and the name each goes by, which stays with it when a panel hands its docs to its next copy. So it's apart from what
// opens a doc (docs-open.js): this one counts as code that reads docs (tc-docs/own-code.js).

import { home } from "herdr";
import { DOC_FOLDERS } from "./docs-page.js";

export const slash = (p) => p.replace(/\\/g, "/");
export const folders = () => DOC_FOLDERS.map((d) => `${slash(home())}/${d}`);
export const keyOf = (path) => path.replace(slash(home()), "~");
