// Finding a password or key by the name it's given. bin/leak-check.mjs, which stops one before a push, has its own copy
// of the name's shape, and its test keeps the two the same. There a value has to be long enough to be real, since a false
// alarm blocks work. `secretIn` is for Home, which would show the value: it needs none, since hiding one change too many
// costs nothing.

// A whole name with one of these words in it, like OPENAI_API_KEY, clientSecret or db_password_prod.
export const SECRET_NAME = String.raw`(?<![\w-])[\w-]*(?:(?:api|access|secret|private|account)key|[_-]key|secret|token|password|passwd|passphrase|pwd|[_-]pass|credential)s?(?:[_-][\w-]*)?`;

// The names only Home hides, since they'd stop too many pushes: `pass` by itself or after another word, a key whose word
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
export const secretIn = (text) => SIGNED_IN.test(text) || GIVEN.some((given) => given.test(text));
