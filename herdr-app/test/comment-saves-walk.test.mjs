// Follow words by comment id, independently of the editor showing them. RUNS=30000
// exercises both window counts; SEED replays a failure. See last-comment for keyboard handoff.
import { walkComments } from "./comment-walk.fixture.mjs";

walkComments("1/3");
