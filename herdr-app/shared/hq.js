// HQ in a line about it is in capitals, though its session is called "hq". Lists of sessions show each one's own name, and
// so does a line about another session that someone named that.

import { terminals } from "./one-read.js";

const isAnother = (address) =>
  terminals().some((k) => k.address === address && k.state === "live" && k.labels?.["tc.agent"] !== "hq");
export const called = (name, address = null) =>
  name?.toLowerCase() === "hq" && !(address && isAnother(address)) ? "HQ" : name;

// Whether a session is HQ.
export const isHq = (k) => k?.state === "live" && k.labels?.["tc.agent"] === "hq" && Boolean(k.program?.agent);
