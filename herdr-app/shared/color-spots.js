// The colors named in a line of code, for the small square Files and Changes put before each, as VS Code and its Tailwind extension do.
// Only what says the color itself: hex, rgb(), hsl(), hwb(), lab(), oklch() and the like, Flutter's Color(0xFF…), and Tailwind's own
// classes, like bg-red-500. A color that has to be looked up, like var(--ink) or a project's bg-primary, has none.

// The room a square takes before its color, in letters.
export const SPOT = 2;
// A line of minified code can name a thousand.
const SPOTS_MOST = 200;

// Tailwind 4.3's own palette (theme.css, MIT), 50 to 950 in its order.
const STEPS = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];
const TAILWIND = {
  red: "fef2f2ffe2e2ffc9c9ffa2a2ff6467fb2c36e7000bc100079f071282181a460809",
  orange: "fff7edffedd4ffd6a7ffb86aff8904ff6900f54900ca35009f2d007e2a0c441306",
  amber: "fffbebfef3c6fee685ffd230ffb900fe9a00e17100bb4d00973c007b3306461901",
  yellow: "fefce8fef9c2fff085ffdf20fdc700f0b100d08700a65f00894b00733e0a432004",
  lime: "f7fee7ecfccad8f999bbf4519ae6007ccf005ea500497d003c630035530e192e03",
  green: "f0fdf4dcfce7b9f8cf7bf1a805df7200c95000a63e0082360166300d542b032e15",
  emerald: "ecfdf5d0fae5a4f4cf5ee9b500d49200bc7d009966007a55006045004f3b002c22",
  teal: "f0fdfacbfbf196f7e446ecd500d5be00bba700968900786f005f5a0b4f4a022f2e",
  cyan: "ecfeffcefafea2f4fd53eafd00d3f200b8db0092b8007595005f78104e64053345",
  sky: "f0f9ffdff2feb8e6fe74d4ff00bcff00a6f40084d10069a800598a024a70052f4a",
  blue: "eff6ffdbeafebedbff8ec5ff51a2ff2b7fff155dfc1447e6193cb81c398e162456",
  indigo: "eef2ffe0e7ffc6d2ffa3b3ff7c86ff615fff4f39f6432dd7372aac312c851e1a4d",
  violet: "f5f3ffede9feddd6ffc4b4ffa684ff8e51ff7f22fe7008e75d0ec04d179a2f0d68",
  purple: "faf5fff3e8ffe9d4ffdab2ffc27affad46ff9810fa8200db6e11b059168b3c0366",
  fuchsia: "fdf4fffae8fff6cffff4a8ffed6affe12afbc800dea800b78a01947213784b004f",
  pink: "fdf2f8fce7f3fccee8fda5d5fb64b6f6339ae60076c6005ca3004c861043510424",
  rose: "fff1f2ffe4e6ffccd3ffa1adff637eff2056ec003fc70036a500368b08364d0218",
  slate: "f8fafcf1f5f9e2e8f0cad5e290a1b962748e45556c3141581d293d0f172b020618",
  gray: "f9fafbf3f4f6e5e7ebd1d5dc99a1af6a72824a55653641531e2939101828030712",
  zinc: "fafafaf4f4f5e4e4e7d4d4d89f9fa971717b52525c3f3f4627272a18181b09090b",
  neutral: "fafafaf5f5f5e5e5e5d4d4d4a1a1a17373735252524040402626261717170a0a0a",
  stone: "fafaf9f5f5f4e7e5e4d6d3d1a6a09b79716b57534d44403b2925241c19170c0a09",
  mauve: "fafafaf3f1f3e7e4e7d7d0d7a89ea979697b594c5b4639472a212c1d161e0c090c",
  olive: "fbfbf9f4f4f0e8e8e3d8d8d0abab9c7c7c675b5b4b4747392b2b221d1d160c0c09",
  mist: "f9fbfbf1f3f3e3e7e8d0d6d89ca8ab67787c4b585b39444722292b161b1d090b0c",
  taupe: "fbfaf9f3f1f1e8e4e3d8d2d0aba09c7c6d675b4f4b473c392b24221d18160c0a09",
};
const PAINTS =
  "bg|text|border(?:-[xytrblse])?|outline|ring(?:-offset)?|inset-ring|shadow|inset-shadow|drop-shadow|fill|stroke|from|via|to|accent|caret|decoration|divide|placeholder|underline";
const FOUND = new RegExp(
  "#([\\da-f]{3,8})(?![\\w-])" +
    "|\\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\\(([^()]*)\\)" +
    "|\\bColor\\(\\s*0x([\\da-f]{8})\\s*\\)" +
    `|(?<![\\w-])(?:${PAINTS})-(?:(${Object.keys(TAILWIND).join("|")})-(\\d{2,3})|(black|white))(?:/(\\d{1,3})(?!\\d))?(?![\\w-])`,
  "gi",
);

// Each color of `line`, as { at, color }: the letter it starts at, and what it is as #rrggbbaa. `css` says it's a stylesheet's line.
export function colorSpots(line, css = false) {
  const out = [];
  FOUND.lastIndex = 0;
  for (let hit; out.length < SPOTS_MOST && (hit = FOUND.exec(line));) {
    const [all, hex, kind, parts, dart, hue, step, plain, faint] = hit,
      at = hit.index;
    let color = null;
    if (hex) color = isHexColor(line, at, at + all.length, hex, css) ? fromHex(hex) : null;
    else if (kind) color = fromParts(kind.toLowerCase(), parts);
    else if (dart) color = `#${dart.slice(2)}${dart.slice(0, 2)}`;
    else {
      const base = plain
        ? { black: "000000", white: "ffffff" }[plain]
        : TAILWIND[hue]?.slice(STEPS.indexOf(step) * 6).slice(0, 6);
      if (base && (plain || STEPS.includes(step))) color = `#${base}${byte(faint === undefined ? 1 : faint / 100)}`;
    }
    if (color) out.push({ at, color: color.toLowerCase() });
  }
  return out;
}

// #123 can be an issue, #add a word and #face an id, so a hex that could be one of those needs the look of a color around it.
function isHexColor(line, at, to, hex, css) {
  if (![3, 4, 6, 8].includes(hex.length) || /[\w&/]/.test(line[at - 1] ?? "")) return false;
  const before = line.slice(0, at),
    after = line.slice(to);
  if (css)
    return (
      /[:(,\s]$|^$/.test(before) && !/^[^;}]*\{/.test(after) && (/[:(,]/.test(before) || /^\s*[\d,;)]/.test(after))
    );
  if (hex.length >= 6 && /\d/.test(hex) && /[a-f]/i.test(hex)) return true;
  const quote = /["'`]$/.exec(before)?.[0];
  return quote ? after.startsWith(quote) : /-\[$/.test(before) && after.startsWith("]");
}

const byte = (part) =>
  Math.round(Math.max(0, Math.min(1, part)) * 255)
    .toString(16)
    .padStart(2, "0");
const fromHex = (hex) => {
  const full = hex.length < 6 ? [...hex].map((one) => one + one).join("") : hex;
  return `#${full.padEnd(8, "f")}`;
};

// What's between the brackets of a color function, or null when it isn't all numbers.
function fromParts(kind, said) {
  const parts = said
    .trim()
    .split(/[\s,/]+/)
    .map((one) => /^(none|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|rad|turn|grad)?$/i.exec(one));
  if (parts.length < 3 || parts.length > 4 || parts.some((one) => !one)) return null;
  const number = ([, value]) => (value === "none" ? 0 : Number(value)),
    // `whole` is what 100% stands for.
    of = (i, whole) => (parts[i][2] === "%" ? (number(parts[i]) / 100) * whole : number(parts[i])),
    turn = (i) =>
      (number(parts[i]) * { rad: 180 / Math.PI, turn: 360, grad: 0.9 }[parts[i][2]] || number(parts[i])) % 360,
    alpha = parts[3] ? of(3, 1) : 1,
    said3 = (rgb) => `#${rgb.map(byte).join("")}${byte(alpha)}`;
  if (kind.startsWith("rgb")) return said3([0, 1, 2].map((i) => of(i, 255) / 255));
  if (kind.startsWith("hsl")) return said3(fromHue(turn(0), number(parts[1]) / 100, number(parts[2]) / 100));
  if (kind === "hwb") {
    const white = number(parts[1]) / 100,
      black = number(parts[2]) / 100,
      sum = Math.max(1, white + black);
    return said3(fromHue(turn(0), 1, 0.5).map((one) => (one * (sum - white - black) + white) / sum));
  }
  const ok = kind.startsWith("ok"),
    light = of(0, ok ? 1 : 100);
  let a, b;
  if (kind.endsWith("lch")) {
    const chroma = of(1, ok ? 0.4 : 150),
      angle = (turn(2) * Math.PI) / 180;
    a = chroma * Math.cos(angle);
    b = chroma * Math.sin(angle);
  } else [a, b] = [1, 2].map((i) => of(i, ok ? 0.4 : 125));
  return said3((ok ? fromOklab : fromLab)(light, a, b));
}

function fromHue(hue, sat, light) {
  const reach = sat * Math.min(light, 1 - light);
  return [0, 8, 4].map((n) => {
    const k = (n + (((hue % 360) + 360) % 360) / 30) % 12;
    return light - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  });
}
const gamma = (one) => (one <= 0.0031308 ? 12.92 * one : 1.055 * one ** (1 / 2.4) - 0.055);
// Björn Ottosson's own numbers (bottosson.github.io/posts/oklab).
function fromOklab(light, a, b) {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(gamma);
}
// From CSS Color 4: Lab is set against D50 light, and a screen's colors against D65.
function fromLab(light, a, b) {
  const y = (light + 16) / 116,
    up = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27)),
    X = up(y + a / 500) * 0.9642956764,
    Y = up(y),
    Z = up(y - b / 200) * 0.8251046025;
  return [
    3.1341359569 * X - 1.6173863321 * Y - 0.4906619461 * Z,
    -0.9787955002 * X + 1.9162543774 * Y + 0.0334427312 * Z,
    0.0719553799 * X - 0.2289768264 * Y + 1.4053860351 * Z,
  ].map(gamma);
}

const CSS = /\.(?:css|scss|sass|less|pcss|styl)$/i;
export const isCss = (path) => CSS.test(path);
