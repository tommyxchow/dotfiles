// What a session is called where a person reads it: in plain words (titles.js), and HQ in capitals, though its session is called "hq". Another
// session that someone named that isn't it. One with no name goes by its folder's, which stays as it's written.

import { terminals } from "./one-read.js";
import { nameOf, plainly } from "./titles.js";

const isAnother = (address) =>
  terminals().some((k) => k.address === address && k.state === "live" && k.labels?.["tc.agent"] !== "hq");
const isUnnamed = (address) => {
  const k = address && terminals().find((one) => one.address === address);
  return Boolean(k) && !nameOf(k);
};
export const called = (name, address = null) =>
  name?.toLowerCase() === "hq"
    ? address && isAnother(address)
      ? name
      : "HQ"
    : isUnnamed(address)
      ? name
      : plainly(name);
// The same for words that go to an agent, which knows the others by their own names.
export const toldAs = (name, address = null) =>
  name?.toLowerCase() === "hq" && !(address && isAnother(address)) ? "HQ" : name;

// Whether a session is HQ.
export const isHq = (k) => k?.state === "live" && k.labels?.["tc.agent"] === "hq" && Boolean(k.program?.agent);
// Who a message goes to, as `howToReply` in doc-comments.js asks: HQ often passes a comment on.
export const readerOf = (address) => ({ address, hq: isHq(terminals().find((k) => k.address === address)) });
