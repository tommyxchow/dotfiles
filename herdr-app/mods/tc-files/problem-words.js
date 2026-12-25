// What a check says about a line, in plain words. TypeScript's own are written for whoever wrote the types, so its common ones have a
// sentence here. The rest, and nearly all of a linter's, keep their own words, and a press on any of them shows those.

const cased = (words) => words.charAt(0).toUpperCase() + words.slice(1);
const KINDS = {
  string: "a string",
  number: "a number",
  boolean: "true or false",
  bigint: "a big number",
  symbol: "a symbol",
  undefined: "undefined",
  null: "null",
  void: "nothing",
  Date: "a date",
  object: "an object",
};
// A type as you'd say it, or null for one too long to say.
function kind(type) {
  const parts = type.split(" | ");
  if (type.length > 48 || /[{(<]/.test(type)) {
    if (/\[\]$/.test(type) && !type.includes(" | ")) return "a list";
    return /^\{[^]*\}$/.test(type) ? "an object" : /^\(.*\) => /.test(type) ? "a function" : null;
  }
  const said = parts.map((part) => (Object.hasOwn(KINDS, part) ? KINDS[part] : /\[\]$/.test(part) ? "a list" : part));
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} or ${said.at(-1)}` : said[0];
}
const things = (n) => `${n} ${n === "1" ? "value" : "values"}`;

function mismatch(is, wants) {
  const loose = is
    .split(" | ")
    .filter((part) => (part === "undefined" || part === "null") && !wants.split(" | ").includes(part));
  const need = kind(wants),
    has = kind(is);
  if (loose.length && is.includes(" | "))
    return `This can be ${loose.join(" or ")}${need ? `, and has to be ${need}` : ", which isn't allowed here"}`;
  if (!need || !has || need === has) return null;
  return `This has to be ${need}, and it's ${has}`;
}
const missing = (names) => {
  const all = names
    .replace(/, and (\d+) more\.?$/, ", $1 more")
    .replace(/\.$/, "")
    .split(", ");
  return `This lacks ${all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0]}`;
};

// Each by TypeScript's number, with the parts of its sentence that are kept. A name never comes first, since a capital would change it.
const twoOf = (a, b) => (b ? `${a} or ${b}` : a);
/** @type {[RegExp, RegExp, (...parts: string[]) => string][]} */
const TYPES = [
  [
    /^2554$/,
    /^Expected (\S+) arguments?, but got (\d+)/,
    (n, had) => `This needs ${things(n.replace("-", " to "))}, and gets ${had}`,
  ],
  [
    /^2555$/,
    /^Expected at least (\d+) arguments?, but got (\d+)/,
    (n, had) => `This needs at least ${things(n)}, and gets ${had}`,
  ],
  [
    /^2724$/,
    /named '([^']+)'[^]*Did you mean '([^']+)'\?/,
    (n, meant) => `There's no ${n} in that file. Did you mean ${meant}?`,
  ],
  [
    /^(?:2552|2551|2820|2561)$/,
    /'([^']+)'[^]*Did you mean (?:to write )?'([^']+)'\?/,
    (n, meant) => `There's no ${n} here. Did you mean ${meant}?`,
  ],
  [/^(?:2304|2503)$/, /name(?:space)? '([^']+)'/, (n) => `Nothing here is called ${n}`],
  [/^2339$/, /^Property '([^']+)' does not exist/, (n) => `This has no ${n}`],
  [
    /^(?:18047|18048|18049)$/,
    /^'([^]+)' is possibly '([^']+)'(?: or '([^']+)')?/,
    (n, a, b) => `Here ${n} can be ${twoOf(a, b)}`,
  ],
  [/^(?:2531|2532|2533)$/, /possibly '([^']+)'(?: or '([^']+)')?/, (a, b) => `This can be ${twoOf(a, b)} here`],
  [/^(?:6133|6196|6198)$/, /^'([^']+)' is declared but/, (n) => `Nothing uses ${n}`],
  [/^6192$/, /^/, () => "Nothing this imports is used"],
  [
    /^(?:2307|2792)$/,
    /module '([^']+)'/,
    (n) => (/^(?:[@~]\/|\.\.?\/)/.test(n) ? `There's no file ${n}` : `There's no package ${n} here`),
  ],
  [/^2305$/, /^Module '"?([^'"]+)"?' has no exported member '([^']+)'/, (from, n) => `There's no ${n} in ${from}`],
  [/^2588$/, /'([^']+)'/, (n) => `This changes ${n}, which is a const`],
  [/^(?:7006|7005|7031|7034)$/, /'([^']+)' implicitly/, (n) => `Nothing says what type ${n} is`],
  [/^2367$/, /^/, () => "The two sides of this can never be equal"],
  [/^(?:2300|2451)$/, /'([^']+)'/, (n) => `There are two called ${n}`],
  [/^7027$/, /^/, () => "This never runs"],
  [/^7030$/, /^/, () => "Some ways through this give nothing back"],
  [/^1005$/, /^'(.+)' expected/, (n) => `There's a ${n} missing here`],
];
// These say what's wrong further in too, where a longer sentence has the part that matters.
const INNER = [
  [/ype '([^]*?)' is not assignable to (?:parameter of )?type '([^]*?)'/, mismatch],
  [/missing the following properties from type '[^]*?': (.+)/, missing],
  [/^Property '([^']+)' is missing/, missing],
  [/'([^']+)' does not exist in type '/, (n) => `This has no ${n}`],
];
/** @type {[RegExp, RegExp, (...parts: string[]) => string][]} */
const LINTS = [
  [/no-const-assign$/, /(?:variable |^')([\w$]+)/, (n) => `This changes ${n}, which is a const`],
  [/no-debugger$/, /^/, () => "This stops the code here while a debugger is open"],
  [/no-unreachable$/, /^/, () => "This never runs"],
  [/no-undef$/, /^'([^']+)' is not defined/, (n) => `Nothing here is called ${n}`],
  [
    /no-unused-vars$/,
    /^(?:\w+ )?'([^']+)' is (?:declared|assigned|defined|caught|imported)/,
    (n) => `Nothing uses ${n}`,
  ],
  [/prefer-const$/, /'([^']+)' is never reassigned/, (n) => `This never changes ${n}, so it can be a const`],
];

// The sentences of one, without the full stop a single one doesn't need here.
const own = (words) => {
  const first = cased(words.split("\n")[0].replaceAll("`", "").trim());
  return /[.!?] \S/.test(first) ? first : first.replace(/\.$/, "");
};

const said = (shape, say, words) => {
  const found = shape.exec(words);
  return found && say(...found.slice(1));
};

export function plainly({ own: words, rule }) {
  const number = /^TS(\d+)$/.exec(rule ?? "")?.[1];
  for (const [test, shape, say] of number ? TYPES : LINTS) {
    const plain = test.test(number ?? rule ?? "") && said(shape, say, words);
    if (plain) return plain;
  }
  if (!number) return own(words);
  const lines = words.split("\n").map((line) => line.trim()),
    all = lines.map((line) => INNER.reduce((plain, [shape, say]) => plain || said(shape, say, line), null));
  // That something can be missing is the point, wherever else it goes on to.
  return (/^This can be/.test(all[0] ?? "") && all[0]) || all.findLast(Boolean) || own(words);
}
