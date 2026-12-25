// Which links may be looked up as you rest on one, and which never are. Resting on a link isn't pressing it, so nothing is asked that a
// page could take for more than a look, or that has something of yours in it. In doubt the answer is no, and the link shows its address.
// link-title.mjs goes by this before it asks and again for each place it's sent on to. Nothing here is of Herdr's, so Node can load it.

// The words in an address that does something, or that lets someone in. They count in a part of it that is short, as `confirm-email` is, or
// that opens with one. In a longer one, like `how-to-delete-a-branch-in-git`, they're a title's, unless who or what it's for stands beside it.
const ACTS = new Set(
  (
    "abbestellen abmelden accept account accounts acknowledge activate admin allow apply approve archive auth authenticate authorize ban build buy callback cancel cart challenge checkin checkout " +
    "claim click close complete confirm confirmation connect consent create deactivate decline delete demote deny deploy destroy disable dismiss " +
    "do donate download enable enroll execute exec export follow grant invitation invitations invite invites join key kick leave like login logoff logon logout " +
    "magic mark merge mute oauth off onboarding open optin optout order otp password pay payment ping preferences promote publish purchase purge rate recover redeem redirect " +
    "register registration reject remove renew reply report reset respond resend restart restore resume revoke rsvp run saml save secret send session sessions share " +
    "signin signoff signon signout signup snooze sso start stop submit subscribe subscription subscriptions suspend token tokens track transfer trigger unban unblock undo unfollow unlock unmute " +
    "unpublish unsub unsubscribe unsubscribes unsuspend unwatch update upgrade upload validate verification verify vote webhook webhooks withdraw yes"
  ).split(" "),
);
const ACT_WORDS = 3;
// These say it wherever they stand.
const ALWAYS =
  /unsubscri|(?<![a-z])opt-?(?:in|out)(?![a-z])|(?:log|sign)(?:in|out|off|up)(?![a-z])|(?<![a-z])(?:log|sign)-(?:in|out|off|on|up)(?![a-z])|oauth|saml|magic-?link|one-?time|passw|passcode|passkey|tokens?(?![a-z])|secret|credential|api-?key|jwt|session-?id|csrf|nonce|signature|webhook|callback/;
// Names for a computer that signs you in, counts a press or answers programs, where the rest of the address says nothing.
const HOSTS = new Set(
  (
    "a account accounts admin api auth click clicks ctrk email emails e go hook hooks id idp invite join l link links lnk login mail mailer oauth r redirect s secure signin sso t track " +
    "tracking trk u unsubscribe url vpn webhook webhooks"
  ).split(" "),
);
// Sites whose addresses are all short links, which count whoever comes by, or invitations.
const SHORT =
  /(?:^|\.)(?:aka\.ms|amzn\.to|bit\.ly|buff\.ly|chat\.whatsapp\.com|cutt\.ly|discord\.gg|dlvr\.it|dub\.sh|fb\.me|g\.co|git\.io|goo\.gl|is\.gd|lnkd\.in|nyti\.ms|ow\.ly|rb\.gy|rebrand\.ly|redd\.it|s\.id|shorturl\.at|spoti\.fi|t\.co|t\.ly|t\.me|tiny\.cc|tinyurl\.com|trib\.al|v\.gd|wa\.me)$/;
// Public pages with a random part in their address all the same: a screen in Mobbin's library.
const KNOWN =
  /^https:\/\/mobbin\.com\/(?:screens|flows|sites\/sections)\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:\?utm_[a-z_]+=[\w-]{1,30}(?:&utm_[a-z_]+=[\w-]{1,30})*)?$/;
// Under one of these a word like `sessions` can be what the page is about, where nothing says whose. So can a few verbs that are just as often a topic, like `purge`.
const ABOUT = new Set("articles blog docs documentation guide guides wiki".split(" ")),
  TOPICS = new Set(
    (
      "account accounts admin auth ban connect invitations key kick order otp payment preferences promote purge registration report session " +
      "sessions subscription subscriptions suspend verification"
    ).split(" "),
  );
const YEAR = /^(?:19|20)\d\d$/,
  TITLE = /^(?:a|an|are|can|do|how|is|should|the|what|when|where|which|why)-/i;
const YOUTUBE = /^(?:www\.|m\.|music\.)?youtube\.com$/;
// Names nobody outside a house or a company can look up, or that are kept for other uses.
const INSIDE =
  /(?:^|\.)(?:alt|arpa|corp|domain|example|home|host|intern|internal|intra|intranet|invalid|lan|local|localdomain|localhost|onion|priv|private|test|workgroup)$/;
// The few things after a `?` that only say which page it is.
const PLAIN = new Set(["hl", "id", "lang", "p", "page", "tab", "v", "version"]);
const LONGEST = 300;

// Letters and digits nobody would type, as a key or a private address has them. A name is words and short numbers.
const turnsIn = (word) => word.match(/[a-z](?=\d)|\d(?=[a-z])/gi)?.length ?? 0;
const isMixed = (word) => /[a-z]/i.test(word) && /\d/.test(word);
// `getElementsByClassName` is words too: few capitals, and each word one that can be said.
const isJumble = (word) => {
  const said = word.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+/g) ?? [];
  return (
    word.length >= 8 &&
    /[a-z]/.test(word) &&
    /[A-Z]/.test(word.slice(1)) &&
    !/\d/.test(word) &&
    (word.length / said.length < 3.5 ||
      said.some((one) => one.length > 2 && /[a-z]/.test(one) && !/[aeiouy]|^(?:html?|https?|css|xml)$/i.test(one)))
  );
};
const isRandom = (part) =>
  /[0-9a-f]{8}-?(?:[0-9a-f]{4}-?){3}[0-9a-f]{12}/i.test(part) ||
  part
    .split(/[^a-z0-9]+/i)
    .some(
      (word) =>
        word.length > 40 ||
        /\d{12}|[bcdfghjklmnpqrstvwxz]{7}|[BCDFGHJKLMNPQRSTVWXZ]{7}/.test(word) ||
        isJumble(word) ||
        (isMixed(word) &&
          (word.length >= 13 ||
            (word.length >= 10 && turnsIn(word) > 1) ||
            (word.length >= 7 && turnsIn(word) > 2) ||
            (word.length >= 8 && /[a-z]/.test(word) && /[A-Z]/.test(word)))),
    ) ||
  // The same with dashes in it.
  (part.length >= 20 && part.split(/[-_.~]/).filter((word) => /[a-z]\d+[a-z]|\d[a-z]+\d/i.test(word)).length > 1);
// `more` is whether something beside it could say who or what it's for, and `isAbout` whether it can be a page's subject.
const actsIn = (part, more = false, isAbout = false) => {
  const words = part
      .replace(/([a-z])([A-Z])/g, "$1-$2")
      .toLowerCase()
      .replace(/\.[a-z]{2,5}$/, "")
      .split(/[^a-z0-9]+/)
      .filter(Boolean),
    whole = words.join("-"),
    acts = (word) => ACTS.has(word) && !(isAbout && !more && TOPICS.has(word));
  return ALWAYS.test(whole) || acts(words[0]) || ((more || words.length <= ACT_WORDS) && words.some(acts));
};
// The same for each part of a path. A number after one is taken for whose it is, and so is one before, `/orders/4821/please-confirm-it`, but
// for a day, a version, or a title's own, as in `/questions/4821/how-do-i-delete-a-branch`.
const actsAt = (part, i, all, query) => {
  const over = all.slice(0, i),
    isWhose = (one, k) =>
      /^\d+$|\d{3}/.test(one) &&
      !YEAR.test(one) &&
      !(/^\d\d?$/.test(one) && over.slice(0, k).some((year) => YEAR.test(year))),
    before = over.some(isWhose),
    after = Boolean(query) || all.slice(i + 1).some((one) => /\d/.test(one));
  return (
    (before && /^no$/i.test(part)) || // Elsewhere it's Norwegian.
    actsIn(
      part,
      after || (before && !TITLE.test(part)),
      over.some((one) => ABOUT.has(one.toLowerCase())),
    )
  );
};

// Whether a web page may be asked for its title. The address has to be a plain one: https, a name and no number for its computer, no port
// and nobody's name before an @.
export function mayAsk(link) {
  const [, host, path = ""] = /^https:\/\/([a-z0-9.-]+)(\/[^\s\\#]*)?(?:#.*)?$/i.exec(link ?? "") ?? [];
  if (!host || link.length > LONGEST) return false;
  if (KNOWN.test(link)) return true;
  const labels = host.toLowerCase().split(".");
  if (labels.length < 2 || labels.some((label) => !label) || !/^(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(labels.at(-1)))
    return false;
  if (INSIDE.test(host.toLowerCase()) || labels.some(isRandom)) return false;
  if (SHORT.test(host.toLowerCase())) return false;
  if (labels.slice(0, -2).some((label) => HOSTS.has(label) || ALWAYS.test(label))) return false;
  let said;
  try {
    said = decodeURIComponent(path);
  } catch {
    return false;
  }
  // What's written over twice, `;` with a value after it, or somebody's mail address.
  if (/%[0-9a-f]{2}|[\\;=\p{Cc}]/iu.test(said.split("?")[0]) || /[^/]@[^/]+\.[a-z]{2,}/i.test(said)) return false;
  const [parts, query, ...more] = said.split("?");
  const all = parts.split("/").filter(Boolean);
  if (more.length || all.some((part, i) => isRandom(part) || actsAt(part, i, all, query))) return false;
  return (query ?? "")
    .split("&")
    .filter(Boolean)
    .every((one) => {
      const [name, value = "", ...rest] = one.split("=");
      return (
        !rest.length &&
        PLAIN.has(name) &&
        /^[\w.-]{0,16}$/.test(value) &&
        ((name === "v" && YOUTUBE.test(host.toLowerCase())) || !(isRandom(value) || actsIn(value)))
      );
    });
}

// ---- GitHub, by the shape of its addresses

const NAMES = "([a-z\\d][\\w.-]*)\\/([\\w.-]+)",
  ON_GITHUB = new RegExp(`^https:\\/\\/(?:www\\.)?([a-z\\d.-]+)\\/${NAMES}(?:\\/([^?#]*))?(?:[?#].*)?$`, "i"),
  LINE = /#L(\d+)/;
// The first name in these is GitHub's own and nobody's.
const ITS_OWN = new Set(
  (
    "about account apps codespaces collections contact customer-stories enterprise events explore features issues login marketplace new notifications " +
    "organizations orgs pricing pulls readme search security sessions settings site solutions sponsors stars team topics trending users"
  ).split(" "),
);
// What a GitHub link is to, as { host, repo, kind, id }, or null for any other. A company's own GitHub is known by the same shapes, except
// where another site could have them, like a page two names deep. `kind` is pull, issue, commit, run, release, repo or file.
export function githubOf(link) {
  const [, host, owner, name, rest = ""] = ON_GITHUB.exec(link ?? "") ?? [];
  const its = name?.replace(/\.git$/, "");
  if (!host || /^\.*$/.test(its) || ITS_OWN.has(owner.toLowerCase())) return null;
  const at = { host: host.toLowerCase(), repo: `${owner}/${its}` },
    isGitHub = at.host === "github.com";
  const found = (kind, pattern) => {
    const id = pattern.exec(rest)?.[1];
    return id ? { ...at, kind, id } : null;
  };
  const tag = /^releases\/tag\/([^/]+)\/?$/.exec(rest)?.[1];
  let named = null;
  try {
    named = tag && decodeURIComponent(tag);
  } catch {
    /* a lone % */
  }
  const [, path] = isGitHub ? (/^(?:blob|tree)\/[^/]+\/(.+?)\/?$/.exec(rest) ?? []) : [];
  return (
    found("pull", /^pull\/(\d{1,10})(?:\/|$)/) ??
    found("issue", /^issues\/(\d{1,10})\/?$/) ??
    found("commit", /^commit\/([0-9a-f]{7,40})\/?$/i) ??
    found("run", /^actions\/runs\/(\d{1,20})(?:\/|$)/) ??
    (named && !/^\.+$/.test(named) ? { ...at, kind: "release", id: named } : null) ??
    (path ? { ...at, kind: "file", id: path, line: Number(LINE.exec(link)?.[1]) || null } : null) ??
    (isGitHub && !rest ? { ...at, kind: "repo", id: "" } : null)
  );
}
