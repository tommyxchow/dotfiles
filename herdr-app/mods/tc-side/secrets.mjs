// Finding a password or key by the name it's given. bin/leak-check.mjs, which stops one before a push, has its own copy
// of the name's shape, and its test keeps the two the same. There a value has to be long enough to be real, since a false
// alarm blocks work. `isSecret` is for
// why a push failed (failure.mjs), which would show the value: it needs none, since hiding one log too many costs nothing.

// A whole name with one of these words in it, like OPENAI_API_KEY, clientSecret or db_password_prod.
export const SECRET_NAME = String.raw`(?<![\w-])[\w-]*(?:(?:api|access|secret|private|account)key|[_-]key|secret|token|password|passwd|passphrase|pwd|[_-]pass|credential)s?(?:[_-][\w-]*)?`;

// The names only this one hides, since they'd stop too many pushes: `pass` by itself or after another word, a key whose word
// says what it opens, a hash, and any of them with a number after it.
const NAME = String.raw`(?:${SECRET_NAME}|(?<![\w-])(?:(?:[\w-]*[_-]|db|user|root|admin|login|smtp|mail|ftp)?pass|[\w-]*(?:(?:encryption|signing|auth|master|session|service|deploy|license|ssh|webhook)key|pass(?:word)?_?hash)))\d*`;

// What the name is given: words in quotes, with a type before them or not and on the next line or not; a value right
// after an equals sign, as in an .env file or an address; all that's left of a line or its braces, as in YAML; or the word
// after an option like --password. A value that starts by reading another one, like `$API_KEY` or `{token}`, or by
// calling something, and one that only names a type show nothing.
const VALUE = String.raw`[^\s"'\x60{}()[\]$<>;,=]`,
  TYPE = String.raw`(?:string|str|number|int|boolean|bool|unknown|any|null|none|undefined|true|false)`;
const GIVEN = [
  String.raw`["'\x60]?\s*(?::\s*\w+\s*=|:=|=>|[:=])\s*(["'\x60])(?!\1|\$[{(]|\$[a-z_]\w*(?:\1|[/:@.]))`,
  String.raw`=${VALUE}`,
  String.raw`["']?[ \t]*[:=][ \t]*(?!${TYPE}[ \t]*(?:[;,|)}]|\r?$)|[\w$.]+\()${VALUE}(?:[ \t]*[^\s"'\x60{}[\]$<>])*(?<![;,()])[ \t]*(?:\}[ \t]*,?[ \t]*)?\r?$`,
]
  .map((given) => new RegExp(NAME + given, "im"))
  .concat(new RegExp(String.raw`(?<!\S)(?=--)${NAME}[ \t]+["']?${VALUE}`, "i"));
const SIGNED_IN = /\bauthorization["'\x60]?\s*[:=,]\s*["'\x60]?(?:basic|bearer|token)\s+[\w.~+/-]{6}/i;
// A private key, a login in an address and the well-known kinds of token, whatever they're called.
const KEYED =
  /PRIVATE KEY( BLOCK)?-----|\b(:\/\/[^\s:/@]+:[^\s:/@]+@|gh[pousr]_|github_pat_|glpat-|xox[abeprs]-|xapp-|hf_\w{20}|GOCSPX-|ya29\.|whsec_|AWS_SECRET_ACCESS_KEY\s*[=:]|ASIA[A-Z\d]{12}|(sk|rk)[-_][\w-]{16}|npm_\w{20}|AKIA[A-Z\d]{12}|AIza[\w-]{20}|eyJ[\w-]{10,}\.eyJ)/;
export const isSecret = (text) => KEYED.test(text) || SIGNED_IN.test(text) || GIVEN.some((given) => given.test(text));
