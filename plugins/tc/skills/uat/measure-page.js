// What measure.mjs runs inside a page. Each function goes there as text, so it uses nothing from outside itself.

// Before the page's own code: notes whatever moves by itself while the page loads.
export function watchMoves() {
  const moved = (globalThis.__measureMoved = []);
  const say = (node) => {
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    if (!el) return "something";
    const words = (el.innerText || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    return `${el.localName}${words ? ` "${words.length > 32 ? `${words.slice(0, 31)}…` : words}"` : ""}`;
  };
  const watching = new PerformanceObserver((list) => {
    for (const entry of list.getEntries())
      if (!entry.hadRecentInput)
        for (const { node, previousRect: a, currentRect: b } of entry.sources ?? []) {
          // What wasn't there yet, or is gone, came or went and didn't move.
          if (!a.width || !a.height || !b.width || !b.height) continue;
          const by = Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top));
          if (by >= 3 && moved.length < 40)
            moved.push({
              name: say(node),
              by: Math.round(by),
              rect: { l: b.left + scrollX, t: b.top + scrollY, r: b.right + scrollX, b: b.bottom + scrollY },
            });
        }
  });
  watching.observe({ type: "layout-shift", buffered: true });
  // What moves once it's loaded, like a header that shrinks as you scroll, isn't the load's doing.
  globalThis.__measureLoaded = () => watching.disconnect();
}

// Until the page is the same for half a second, for at most 8: a page can put its parts in after everything has arrived.
export async function untilStill() {
  const now = () => {
    const all = [...document.body.querySelectorAll("*")].slice(0, 3000).map((el) => el.getBoundingClientRect());
    return [all.length, ...all.map((r) => Math.round(r.top + r.height * 3 + r.left * 7))].join();
  };
  const until = Date.now() + 8000;
  for (let was = now(), same = 0; same < 2 && Date.now() < until;) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const is = now();
    same = is === was ? same + 1 : 0;
    was = is;
  }
}

// Down the page and back, so what waits to be scrolled to is there.
export async function scrollThrough() {
  const step = innerHeight * 0.8;
  for (let y = 0, n = 0; y < document.documentElement.scrollHeight && n < 40; y += step, n++) {
    scrollTo({ top: y, behavior: "instant" });
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  scrollTo({ top: 0, behavior: "instant" });
  await new Promise((resolve) => setTimeout(resolve, 150));
}

// Ends what's still moving, so what's measured is what stands there at rest, and hides the badge Next's dev server puts over the page.
export function holdStill() {
  if (!document.getElementById("measure-still")) {
    const style = document.createElement("style");
    style.id = "measure-still";
    style.textContent =
      "*,*::before,*::after{transition:none!important;caret-color:transparent!important}nextjs-portal{display:none!important}";
    document.head.append(style);
  }
  for (const one of document.getAnimations())
    try {
      if (one.effect?.getComputedTiming().endTime === Infinity) one.cancel();
      else one.finish();
    } catch {
      // One with no end has nothing to put at rest.
    }
}

// Everything drawn on the page, where it is in the whole page: words by their letters, icons and pictures, and boxes that can be seen.
export function gather() {
  const sx = scrollX,
    sy = scrollY,
    root = document.documentElement;
  const styles = new Map();
  const css = (el) => styles.get(el) ?? styles.set(el, getComputedStyle(el)).get(el);
  const num = (v) => Number.parseFloat(v) || 0;
  const boxOf = (r) => ({ l: r.left + sx, t: r.top + sy, r: r.right + sx, b: r.bottom + sy });
  const join = (boxes) => ({
    l: Math.min(...boxes.map((b) => b.l)),
    t: Math.min(...boxes.map((b) => b.t)),
    r: Math.max(...boxes.map((b) => b.r)),
    b: Math.max(...boxes.map((b) => b.b)),
  });
  const clear = (color) => !color || color === "transparent" || /[,/]\s*0(\.0+)?%?\s*\)$/.test(color);
  const short = (s) => {
    const words = (s ?? "").replace(/\s+/g, " ").trim();
    return words.length > 32 ? `${words.slice(0, 31)}…` : words;
  };
  const selector = (el) => {
    const parts = [];
    for (let at = el; at && at !== document.body && parts.length < 4; at = at.parentElement) {
      // An id a library made is another one the next time.
      if (at.id && !/\d{3}|:|«|_r_|_R_|^(radix|base-ui|headlessui|mui)-/.test(at.id)) {
        parts.unshift(`#${at.id}`);
        break;
      }
      const slot = at.getAttribute("data-slot");
      const same = at.parentElement ? [...at.parentElement.children].filter((c) => c.localName === at.localName) : [];
      parts.unshift(
        at.localName +
          (slot && /^[\w-]+$/.test(slot) ? `[data-slot=${slot}]` : "") +
          (same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : ""),
      );
    }
    return parts.join(" > ");
  };
  // Two things are of one kind when they're made alike: the same tag and classes, and the same around them.
  const made = (el) => (el ? `${el.localName}.${el.getAttribute("class") ?? ""}` : "");
  const kindOf = (el) => `${made(el)}<${made(el.parentElement)}`;

  const pen = document.createElement("canvas").getContext("2d");
  const fonts = new Map();
  const lettersOf = (cs) => {
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if (!fonts.has(font)) {
      pen.font = font;
      const cap = pen.measureText("H");
      fonts.set(font, {
        font,
        up: cap.fontBoundingBoxAscent,
        cap: cap.actualBoundingBoxAscent,
        low: pen.measureText("x").actualBoundingBoxAscent,
      });
    }
    return fonts.get(font);
  };
  // How far in the first letter starts, and how far before its room's end the last one stops.
  const slack = (font, first, last) => {
    pen.font = font;
    const a = pen.measureText(first),
      b = pen.measureText(last);
    return [-a.actualBoundingBoxLeft, b.width - b.actualBoundingBoxRight];
  };

  const items = [],
    boxes = [],
    empty = [],
    controls = [],
    words = new Map();
  const SKIP = new Set(["script", "style", "noscript", "template", "head", "option", "nextjs-portal"]);
  const MEDIA = new Set(["img", "svg", "video", "canvas", "iframe"]);
  const FIELD = new Set(["input", "select", "textarea"]);
  const FLOATS = new Set(["dialog", "alertdialog", "menu", "listbox", "tooltip"]);
  let layers = 0,
    sets = 0;

  // A fill the same as what it stands on can't be seen, so it's no box.
  const drawsBox = (cs, ground) => {
    const lines = ["Top", "Right", "Bottom", "Left"].filter(
      (side) =>
        num(cs[`border${side}Width`]) > 0 &&
        !["none", "hidden"].includes(cs[`border${side}Style`]) &&
        !clear(cs[`border${side}Color`]),
    );
    const filled =
      (!clear(cs.backgroundColor) && cs.backgroundColor !== ground) || /gradient|url/.test(cs.backgroundImage);
    return { lines, filled, box: filled || lines.length === 4 };
  };
  const clipsOf = (el, cs, clips) => {
    if (cs.position === "fixed") return [];
    if (cs.position !== "absolute") return clips;
    const around = el.offsetParent;
    return clips.filter((c) => c.el === around || c.el.contains(around));
  };

  // How much of a box is cut off, where no hand can scroll to it.
  const pastOf = (r, clips) =>
    Math.max(
      0,
      ...clips.filter((c) => c.x).flatMap(({ box: c }) => [r.r - c.r, c.l - r.l]),
      ...clips.filter((c) => c.y).flatMap(({ box: c }) => [r.b - c.b, c.t - r.t]),
    );

  const walk = (el, inside) => {
    const cs = css(el);
    if (cs.display === "none" || num(cs.opacity) === 0 || el.id === "measure-marks") return;
    const contents = cs.display === "contents";
    // What's folded away still says where it would be, like the answer in a closed <details>.
    if (!contents && !el.checkVisibility()) return;
    const tag = el.localName,
      raw = el.getBoundingClientRect(),
      rect = boxOf(raw),
      now = { ...inside };
    if (!contents) {
      // Read out and not drawn.
      if (raw.width <= 1 && raw.height <= 1 && cs.overflow !== "visible") return;
      if (/^inset\((50|100)%/.test(cs.clipPath) || /rect\(0px,? 0px,? 0px,? 0px\)/.test(cs.clip)) return;
      // Tilted, so its edges are on no line.
      const turn = cs.transform.match(/^matrix\(([^)]+)\)/)?.[1].split(",");
      if ((turn && (Math.abs(turn[1]) > 0.01 || Math.abs(turn[2]) > 0.01)) || /^matrix3d/.test(cs.transform)) return;
      now.clips = clipsOf(el, cs, inside.clips);
      if (
        cs.position === "fixed" ||
        cs.position === "sticky" ||
        el.getAttribute("aria-modal") === "true" ||
        FLOATS.has(el.getAttribute("role"))
      )
        now.layer = ++layers;
      // Put somewhere by hand, so it's on no line with what's around it, and what's in it can still be on one.
      now.placed = cs.position === "absolute" || cs.position === "fixed";
      now.set = now.placed || now.layer !== inside.layer ? ++sets : inside.set;
    }
    const seen = cs.visibility === "visible" && raw.width > 0 && raw.height > 0;
    const shown = now.clips.every(
      ({ box: c }) => rect.l < c.r - 0.5 && rect.r > c.l + 0.5 && rect.t < c.b - 0.5 && rect.b > c.t + 0.5,
    );
    const common = {
      layer: now.layer,
      set: now.set,
      row: inside.row,
      up: inside.up,
      code: Boolean(inside.code),
      placed: Boolean(now.placed),
      ghost: inside.ghost,
    };
    const icon =
      raw.width <= 64 && raw.height <= 64 && cs.maskImage && cs.maskImage !== "none" && !el.childNodes.length;
    if (MEDIA.has(tag) || icon) {
      if (seen && shown && raw.width > 2 && raw.height > 2)
        items.push({
          ...common,
          kind: "media",
          sel: selector(el),
          like: kindOf(el),
          name: `${tag === "svg" || icon ? "the icon" : tag === "img" ? "the picture" : `the ${tag}`}${el.getAttribute("alt") ? ` "${short(el.getAttribute("alt"))}"` : ""}`,
          near: short(el.closest("button,a,label,li,p,h1,h2,h3,h4,div")?.innerText),
          rect,
          small: raw.width <= 96 && raw.height <= 96,
          past: pastOf(rect, now.clips),
          cover: raw.width >= root.clientWidth - 1,
        });
      return;
    }
    const { lines, filled, box } = contents ? { lines: [] } : drawsBox(cs, inside.ground);
    const role = el.getAttribute("role"),
      field = FIELD.has(tag);
    const presses = field || ["button", "a"].includes(tag) || ["button", "tab", "switch"].includes(role);
    const page = el === document.body || (raw.width >= root.clientWidth && raw.height >= innerHeight);
    const said = short(el.innerText || el.getAttribute("aria-label") || el.placeholder);
    if (seen && shown && !contents) {
      if (presses && el.type !== "hidden")
        controls.push({
          sel: selector(el),
          like: made(el),
          name: `${tag === "a" ? "the link" : field ? "the field" : "the button"}${said ? ` "${said}"` : ""}`,
          kind: field ? "field" : el.innerText?.trim() ? "button" : "icon button",
          boxed: Boolean(box),
          inline: cs.display === "inline",
          off:
            el.disabled === true ||
            el.matches(
              "[aria-disabled=true],[aria-pressed=true],[aria-selected=true],[aria-checked=true],[aria-current]:not([aria-current=false]),[data-state=active],[data-state=on]",
            ),
          size: num(cs.fontSize),
          round: num(cs.borderTopLeftRadius),
          rect,
        });
      if ((box || (field && lines.length)) && !page && raw.height > 2 && raw.width > 2) {
        now.up = boxes.length;
        const flex = /flex/.test(cs.display),
          down = cs.flexDirection.startsWith("column");
        const one = {
          ...common,
          kind: "box",
          sel: selector(el),
          like: kindOf(el),
          name: `${presses ? (tag === "a" ? "the link" : field ? "the field" : "the button") : "the box"}${said ? ` "${said}"` : ""}`,
          control: presses,
          past: presses ? pastOf(rect, now.clips) : 0,
          // What it stands among, to tell the one that's picked from a row of them.
          among: made(el.parentElement),
          field,
          rect,
          inner: {
            l: rect.l + num(cs.borderLeftWidth),
            t: rect.t + num(cs.borderTopWidth),
            r: rect.r - num(cs.borderRightWidth),
            b: rect.b - num(cs.borderBottomWidth),
          },
          pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(num),
          middle: flex
            ? down
              ? cs.alignItems === "center"
              : cs.justifyContent === "center"
            : cs.textAlign === "center" || tag === "button",
          full: raw.width >= root.clientWidth - 1,
        };
        items.push(one);
        boxes.push(one);
      }
      // A button with no box of its own still has the room its press takes.
      now.ghost = box ? undefined : presses && !field ? { rect, among: made(el.parentElement) } : inside.ghost;
      if (filled && !clear(cs.backgroundColor)) now.ground = cs.backgroundColor;
      // Room kept for something that isn't there.
      if (
        !box &&
        !lines.length &&
        !page &&
        !now.placed &&
        raw.height >= 48 &&
        raw.width >= 24 &&
        !el.childElementCount &&
        !el.textContent.trim() &&
        !field &&
        !["absolute", "fixed", "sticky"].includes(cs.position) &&
        num(cs.flexGrow) === 0 &&
        !["br", "hr", "td", "th"].includes(tag)
      )
        empty.push({ sel: selector(el), name: `an empty ${tag}`, rect });
    }
    if (field || SKIP.has(tag)) return;
    if (tag === "pre" || tag === "code" || tag === "table") now.code = true;
    const x = cs.overflowX !== "visible",
      y = cs.overflowY !== "visible";
    if (!contents && (x || y) && el !== document.body) {
      const scrolls = (how) => how === "auto" || how === "scroll";
      const l = rect.l + el.clientLeft,
        t = rect.t + el.clientTop;
      // Past where a hand can scroll nothing is cut, there's only more to see.
      now.clips = [
        ...now.clips.map((c) => ({ ...c, x: c.x && !scrolls(cs.overflowX), y: c.y && !scrolls(cs.overflowY) })),
        {
          el,
          x: x && !scrolls(cs.overflowX),
          y: y && !scrolls(cs.overflowY),
          box: { l, t, r: l + el.clientWidth, b: t + el.clientHeight },
        },
      ];
    }
    if (!contents && cs.display !== "inline") {
      now.owner = el;
      if (/flex/.test(cs.display) && !cs.flexDirection.startsWith("column")) now.row = ++walk.rows;
    }
    // Each run of words right in a flex box is a thing of its own, and in any other box they're one.
    const apart = /flex|grid/.test(css(now.owner).display);
    if (cs.visibility === "visible")
      for (const node of el.childNodes) {
        if (node.nodeType !== 3 || !/\S/.test(node.data)) continue;
        const key = apart ? node : now.owner;
        if (!words.has(key)) {
          const one = { owner: now.owner, from: el, nodes: [], now: { ...now }, row: apart ? now.row : inside.row };
          words.set(key, one);
          items.push(one);
        }
        words.get(key).nodes.push(node);
      }
    for (const child of [...(el.shadowRoot?.children ?? []), ...el.children])
      if (!SKIP.has(child.localName)) walk(child, now);
  };
  walk.rows = 0;
  const ground = [document.body, root].map((el) => css(el).backgroundColor).find((c) => !clear(c));
  walk(document.body, { clips: [], layer: 0, set: 0, row: 0, ground: ground ?? "rgb(255, 255, 255)", up: -1 });

  const drawn = [];
  for (const one of items) {
    if (!one.nodes) {
      drawn.push(one);
      continue;
    }
    const cs = css(one.from),
      mine = css(one.owner),
      pieces = [];
    for (const node of one.nodes) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) if (r.width > 0.5 && r.height > 0.5) pieces.push(boxOf(r));
    }
    if (!pieces.length) continue;
    pieces.sort((a, b) => a.t - b.t || a.l - b.l);
    const lines = [];
    for (const piece of pieces) {
      const last = lines.at(-1);
      if (
        last &&
        Math.min(last.b, piece.b) - Math.max(last.t, piece.t) > Math.min(last.b - last.t, piece.b - piece.t) / 2
      )
        lines[lines.length - 1] = join([last, piece]);
      else lines.push(piece);
    }
    const rect = join(lines);
    const away = ({ box: c }) =>
      rect.l >= c.r - 0.5 || rect.r <= c.l + 0.5 || rect.t >= c.b - 0.5 || rect.b <= c.t + 0.5;
    if (one.now.clips.some(away)) continue;
    const said = one.nodes
      .map((n) => n.data)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const upper = cs.textTransform === "uppercase" ? said.toUpperCase() : said,
      letters = lettersOf(cs),
      first = lines[0],
      last = lines.at(-1),
      [before, after] = slack(letters.font, [...upper][0], [...upper].at(-1)),
      foot = first.t + letters.up,
      end = last.t + letters.up,
      tall = /[A-Z0-9bdfhklt]/.test(upper);
    // With "…" at its end, or held to so many lines, it's cut on purpose and says so.
    let dots = false;
    for (let at = one.from; at && at !== document.body; at = at.parentElement) {
      const c = css(at);
      if (c.textOverflow === "ellipsis" || !["none", ""].includes(c.webkitLineClamp)) dots = true;
      if (at === one.owner) break;
    }
    // Past the "…" there's nothing drawn, though the words still take their room there.
    if (dots)
      for (const c of one.now.clips) {
        rect.r = Math.min(rect.r, c.box.r);
        rect.b = Math.min(rect.b, c.box.b);
      }
    const past = { x: 0, y: 0 };
    for (const c of one.now.clips) {
      if (c.x) past.x = Math.max(past.x, rect.r - after - c.box.r, c.box.l - rect.l - before);
      if (c.y) past.y = Math.max(past.y, end - c.box.b, c.box.t - foot + letters.low);
    }
    const height = Number.parseFloat(mine.lineHeight) || first.b - first.t;
    drawn.push({
      kind: "text",
      name: `"${short(said)}"`,
      sel: selector(one.from),
      like: kindOf(one.from),
      layer: one.now.layer,
      set: one.now.set,
      row: one.row,
      up: one.now.up,
      code: Boolean(one.now.code),
      placed: Boolean(one.now.placed),
      ghost: one.now.ghost,
      rect,
      lines: lines.length,
      size: num(cs.fontSize),
      before,
      after,
      // The top of the first line's letters and the foot of the last one's.
      top: foot - (tall ? letters.cap : letters.low),
      foot,
      end,
      // The middle of the first line, by its capitals and by its small letters. The eye takes either.
      mids: tall ? [foot - letters.cap / 2, foot - letters.low / 2] : [foot - letters.low / 2, foot - letters.low / 2],
      // Each line's own room, which its line height gives it.
      room: {
        t: rect.t - (height - (first.b - first.t)) / 2,
        b: rect.b + (height - (last.b - last.t)) / 2,
      },
      side: { center: "center", "-webkit-center": "center", right: "right", end: "right" }[mine.textAlign] ?? "left",
      cut: dots ? { x: 0, y: 0 } : past,
    });
  }

  // The distances the page asks for, and what stands one after another in the same parent, made alike.
  const spaces = [],
    runs = [];
  for (const el of [document.body, ...document.body.querySelectorAll("*")]) {
    if (el.ownerSVGElement || el.localName === "svg" || el.closest("nextjs-portal,pre") || !el.getClientRects().length)
      continue;
    const map = el.computedStyleMap?.();
    for (const side of [
      "padding-top",
      "padding-right",
      "padding-bottom",
      "padding-left",
      "margin-top",
      "margin-bottom",
      "row-gap",
      "column-gap",
    ]) {
      const v = map?.get(side);
      if (v?.unit === "px" && v.value > 0 && v.value <= 64) spaces.push([side, v.value, selector(el)]);
    }
    if (el.childElementCount < 3) continue;
    const kids = [...el.children].filter((k) => {
      const c = css(k),
        r = k.getBoundingClientRect();
      return c.display !== "none" && !["absolute", "fixed"].includes(c.position) && r.width > 0 && r.height > 0;
    });
    let run = [];
    const end = () => {
      if (run.length >= 3)
        runs.push({
          sel: selector(el),
          kids: run.slice(0, 200).map((k) => ({
            rect: boxOf(k.getBoundingClientRect()),
            name: `${k.localName}${short(k.innerText) ? ` "${short(k.innerText)}"` : ""}`,
            line: ["borderTopWidth", "borderBottomWidth"].some((w) => num(css(k)[w]) > 0),
          })),
        });
      run = [];
    };
    for (const kid of kids) {
      if (run.length && made(run.at(-1)) !== made(kid)) end();
      run.push(kid);
    }
    end();
  }

  const spacing = css(root).getPropertyValue("--spacing").trim();
  return {
    items: drawn,
    runs,
    spaces,
    empty,
    controls,
    moved: globalThis.__measureMoved ?? [],
    page: {
      width: root.clientWidth,
      wide: root.scrollWidth,
      height: innerHeight,
      long: root.scrollHeight,
      last: Math.max(0, ...drawn.map((d) => d.rect.b)),
      foot: num(css(document.body).paddingBottom),
      unit: spacing.endsWith("rem") ? num(spacing) * num(css(root).fontSize) : num(spacing),
    },
  };
}

// In a tab of its own, with the page's picture: where the ink of each small drawing really is, since its square can hold a few px of nothing.
export async function inkIn({ data, spots, scale }) {
  const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.drawImage(picture, 0, 0);
  return spots.map(({ l, t, r, b }) => {
    const x = Math.floor(l * scale),
      y = Math.floor(t * scale),
      w = Math.ceil(r * scale) - x,
      h = Math.ceil(b * scale) - y;
    if (x < 0 || y < 0 || w < 2 || h < 2 || x + w > picture.width || y + h > picture.height) return null;
    const { data: px } = pen.getImageData(x, y, w, h);
    const far = (i, j) => Math.max(...[0, 1, 2].map((c) => Math.abs(px[i + c] - px[j + c])));
    // It stands on the color of its corners. When those differ it's a picture or stands on one, and its box is its edge.
    const corners = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4];
    if (corners.some((c) => far(c, 0) > 24)) return null;
    const on = { l: w, t: h, r: -1, b: -1 };
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++)
        if (far((j * w + i) * 4, 0) > 60) {
          on.l = Math.min(on.l, i);
          on.r = Math.max(on.r, i + 1);
          on.t = Math.min(on.t, j);
          on.b = Math.max(on.b, j + 1);
        }
    if (on.r < 0) return null;
    return { l: (x + on.l) / scale, t: (y + on.t) / scale, r: (x + on.r) / scale, b: (y + on.b) / scale };
  });
}

// Draws each finding's number on the page itself, for the picture.
export function mark(found) {
  document.getElementById("measure-marks")?.remove();
  const all = document.createElement("div");
  all.id = "measure-marks";
  all.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none";
  for (const { n, rect, fix } of found) {
    const color = fix ? "#e5484d" : "#8e4ec6",
      one = document.createElement("div"),
      tag = document.createElement("div");
    one.style.cssText = `position:absolute;box-sizing:border-box;left:${rect.l - 3}px;top:${rect.t - 3}px;width:${rect.r - rect.l + 6}px;height:${rect.b - rect.t + 6}px;border:2px solid ${color};border-radius:4px`;
    tag.textContent = n;
    tag.style.cssText = `position:absolute;left:-2px;${rect.t > 24 ? "bottom:100%" : "top:100%"};background:${color};color:#fff;font:600 12px/18px system-ui;padding:0 5px;border-radius:4px;letter-spacing:0`;
    one.append(tag);
    all.append(one);
  }
  document.documentElement.append(all);
}

// What a control looks like, to compare with itself pointed at or reached by the keyboard.
export function looksOf() {
  const parts = [this, ...[...this.querySelectorAll("*")].slice(0, 12)];
  const says = (el) => {
    const cs = getComputedStyle(el);
    return ["color", "backgroundColor", "backgroundImage", "borderTopColor", "boxShadow", "outline", "opacity"]
      .concat(["transform", "scale", "translate", "filter", "textDecoration", "visibility"])
      .map((p) => cs[p])
      .join("|");
  };
  const { width, height } = this.getBoundingClientRect();
  return { look: parts.map(says).join("\n"), width, height };
}
