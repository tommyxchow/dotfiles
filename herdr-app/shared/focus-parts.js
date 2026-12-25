// What kind of file each one is, and which part of a pull request it belongs to, read off the paths alone: no model, and nothing of the
// file but its path, which a stranger wrote. Calls nothing of Herdr's, so Node can test it.

const setOf = (words) => new Set(words.split(/\s+/));

// Words of a folder's name that make all in it tests, and those that do as the last word of a file's, before any of its dots. As whole
// words, so "latest" and "contest" are neither. An "openapi-specs.json" is no test, so "specs" is a folder's only.
const TEST_FOLDERS =
  setOf(`test tests testing testdata testutil testutils spec specs e2e fixture fixtures fabricators mock mocks
  storybook cypress`);
const TEST_NAMES = setOf(
  "test tests spec cy e2e fixture fixtures mock mocks stories story conftest storybook testutil testutils",
);
const DOC_ENDS = setOf("md mdx markdown rst adoc asciidoc");
const DOC_NAMES = setOf("readme changelog changes license licence copying notice authors contributing");
const DOC_FOLDERS = setOf("docs doc documentation examples example samples demos");
const WORD_ENDS = setOf("po pot arb xlf xliff ftl strings stringsdict xcstrings");
// Ends that hold a translation only where a folder or the name says so, as in locales/fr.json.
const DATA_ENDS = setOf("json json5 yaml yml toml properties ini xml");
const WORD_PLACES = setOf("locale locales i18n l10n lang langs translations intl messages strings");
const PICTURE_ENDS =
  setOf(`png jpg jpeg gif webp avif ico icns bmp tiff svg pdf ttf otf woff woff2 eot mp3 mp4 mov webm wav ogg riv
  psd fig sketch`);

// Words that say nothing of what a file is for, so no part is ever named by them.
const EMPTY =
  setOf(`src source sources lib libs index main mod init impl misc new old default other the and for of to in on by with from is
  as it app apps package packages pkg pkgs crate crates module modules internal com org io net github generated file files test tests
  spec specs unit unittest e2e snapshot snapshots fixture fixtures mock mocks story stories js jsx ts tsx css html ini`);
// Words for a layer of the code, not for what the change is about: they name a part only when nothing better gathers what's left.
const LAYERS =
  setOf(`util utils utility helper component common core shared base type interface struct constant enum model view
  controller service serializer presenter worker dto entity repository repo query schema table router route screen feature template page
  widget hook store state context provider handler manager class style layout command cmd operation function method option script tool
  code web server client api python rust native`);

// How far into a path is read, from its end, where the words that say most are.
const PATH_END = 200;
const wordsIn = (text) =>
  (text.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{Lo}+/gu) ?? []).map((word) => word.toLowerCase());
// Longer than this, it's no word, and it would be the whole screen's as a name.
const LONGEST = 30;
// Both as they stand and by their capitals, for "i18n" and for "AppTests".
const allWordsIn = (text) => [...text.toLowerCase().split(/[^\p{L}\p{N}]+/u), ...wordsIn(text)];
const endOf = (path) => path.slice(-PATH_END).split("/");

export function kindOf({ path, status, binary }) {
  if (status === "D") return "gone";
  const folders = endOf(path),
    name = folders.pop(),
    dotted = name.split("."),
    end = dotted.length > 1 ? dotted.pop().toLowerCase() : "",
    under = folders.flatMap(allWordsIn),
    first = allWordsIn(name)[0];
  if (
    end === "snap" ||
    /^test[_-]/i.test(name) ||
    under.some((word) => TEST_FOLDERS.has(word)) ||
    dotted.some((piece) => TEST_NAMES.has(piece.toLowerCase()) || TEST_NAMES.has(wordsIn(piece).at(-1)))
  )
    return "test";
  if (binary || PICTURE_ENDS.has(end)) return "picture";
  if (
    WORD_ENDS.has(end) ||
    (DATA_ENDS.has(end) && [...under, ...allWordsIn(name)].some((word) => WORD_PLACES.has(word)))
  )
    return "words";
  const isNamed = DOC_NAMES.has(first) && (!end || end === "txt");
  // Only a docs or examples folder at the top is all for readers: further in, it can be the part of a product that shows documents.
  if (
    DOC_ENDS.has(end) ||
    isNamed ||
    /^\.changes?(?:ets?)?\//.test(path) ||
    DOC_FOLDERS.has(path.slice(0, 99).split("/")[0].toLowerCase())
  )
    return "docs";
  return "code";
}

const MOST_PARTS = 7,
  // Fewer files than this need no parts.
  FEW = 5,
  // A part has at least this share of the files, and two.
  LEAST = 0.05,
  // A word more of the files than this have is what the whole pull request is about, so it names only what the others leave.
  SHARED = 0.6,
  // One nearly all have, like the product's own name, isn't put beside another either.
  EVERYWHERE = 0.9,
  // The share of a part's files another word must stand beside its own in, for the two to be its name.
  TOGETHER = 0.8;
const SHORT = setOf("ui api sdk cli url qr ai db ci pr http css html sql gpu tls ssh oauth pdf png llm mcp");

const stem = (word) => (word.length > 3 && /[^sui]s$/.test(word) ? word.slice(0, -1).replace(/ie$/, "y") : word);
const changed = ({ add = 0, del = 0 }) => add + del;
const by = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const put = (map, key, make) => map.get(key) ?? map.set(key, make()).get(key);
const mostOf = (ways) => [...ways].sort((a, b) => b[1] - a[1] || by(a[0], b[0]))[0][0];
// The words of each folder and of the name, a row for each, without the name's ending.
const rowsOf = (path) =>
  endOf(path.replace(/(?<=[^/])\.[^./]{0,20}$/, "")).map((piece) =>
    wordsIn(piece).filter((word) => word.length > 1 && word.length <= LONGEST && !EMPTY.has(word)),
  );

// The parts a pull request's files fall into, by the words their folders and names share, as [{ part, files }] in the order to read them.
// "" is the part of one that needs none.
export function partsOf(files) {
  const sorted = [...files].sort((a, b) => changed(b) - changed(a) || by(a.path, b.path)),
    total = sorted.length;
  if (total < FEW) return total ? [{ part: "", files: sorted }] : [];
  // Each word with the files that have it.
  const rows = new Map(sorted.map((file) => [file, rowsOf(file.path)])),
    words = new Map();
  for (const [file, ofFile] of rows)
    for (const written of ofFile.flat()) {
      const word = stem(written);
      if (!words.has(word)) words.set(word, { stem: word, files: new Set() });
      words.get(word).files.add(file);
    }
  const known = [...words.values()].filter(({ files }) => files.size > 1).sort((a, b) => by(a.stem, b.stem)),
    isShared = ({ files }, share) => files.size > total * share,
    parts = [],
    left = new Set(sorted);
  // The word and up to two that nearly always stand beside it, as the most files write them: "Two factor authentication".
  const nameOf = ({ word, rest }) => {
    const names = new Map();
    for (const file of rest)
      for (const row of rows.get(file))
        for (let from = 0; from < row.length; from++)
          for (let to = from + 1; to <= Math.min(row.length, from + 3); to++) {
            const said = row.slice(from, to),
              stems = said.map(stem);
            if (!stems.includes(word.stem) || new Set(stems).size < stems.length) continue;
            if (stems.some((one) => one !== word.stem && isShared(words.get(one), EVERYWHERE))) continue;
            const name = put(names, stems.join(" "), () => ({ long: stems.length, files: new Set(), ways: new Map() })),
              way = said.map((one) => (SHORT.has(one) ? one.toUpperCase() : one)).join(" ");
            name.files.add(file);
            name.ways.set(way, (name.ways.get(way) ?? 0) + 1);
          }
    const [{ ways }] = [...names.values()]
        .filter(({ long, files }) => long < 2 || files.size >= rest.length * TOGETHER)
        .sort((a, b) => b.long - a.long || b.files.size - a.files.size || by(mostOf(a.ways), mostOf(b.ways))),
      name = mostOf(ways);
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  // The word that gathers most of what's left, where one few other files have counts for more.
  const gather = (some, most) => {
    while (parts.length < most) {
      let best = null;
      for (const word of some) {
        const rest = [...word.files].filter((file) => left.has(file)),
          score = rest.length < Math.max(2, total * LEAST) ? 0 : rest.length * Math.log2(1 + total / word.files.size);
        if (score > (best?.score ?? 0)) best = { word, rest, score };
      }
      if (!best) return;
      parts.push({ part: nameOf(best), files: best.rest });
      for (const file of best.rest) left.delete(file);
    }
  };
  const telling = known.filter((word) => !LAYERS.has(word.stem));
  // One place is kept for a word they share, or the heart of the change could end up under "Other", which comes last.
  gather(
    telling.filter((word) => !isShared(word, SHARED)),
    MOST_PARTS - 2,
  );
  gather(telling, MOST_PARTS - 1);
  gather(known, MOST_PARTS - 1);
  if (parts.length + (left.size ? 1 : 0) < 2) return [{ part: "", files: sorted }];
  const sizes = new Map(parts.map((part) => [part, part.files.reduce((sum, file) => sum + changed(file), 0)]));
  parts.sort((a, b) => sizes.get(b) - sizes.get(a) || by(a.part, b.part));
  return left.size ? [...parts, { part: "Other", files: [...left] }] : parts;
}
