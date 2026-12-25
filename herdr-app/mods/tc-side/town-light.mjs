// Lights the shipped card's town (town-blocks.mjs) like a photograph: a shader follows light from the sun or the moon, every lit window,
// the lamps and the rocket's flame as it falls on the blocks, off the water and through the smoke. `setting` is the light of a time of day in
// a theme, `shader` the program, and `photograph` what the page of a hidden browser runs with both.
//
// It takes the graphics card for about a second in all, in slices of a few ms with a rest after every few, so a window that's being
// drawn meanwhile hardly waits for it.

import { deflateRawSync } from "node:zlib";
import { MELTS, SLOPE, WIDE, streakTo } from "./town.js";
import { BOX, KIND } from "./town-box.mjs";

// The light at each time, by theme. `sun` is where the sun or the moon stands and `beam` its light, `over` and `under` what comes from
// the sky and from near the ground, `sky` its colors from the top down to the trees, `haze` the air's own color and `fog` how much of it
// there is, `orb` where it's seen, in blocks from the left and from the horizon, and how big, and `own` how much the characters shine by themselves.
const MOON = [0.74, 0.6, -0.3],
  LOW_SUN = [0.8, 0.32, -0.3];
const LOOKS = {
  night: {
    dark: {
      sun: MOON,
      soft: 0.03,
      beam: [0.27, 0.4, 0.62],
      over: [0.024, 0.04, 0.072],
      under: [0.03, 0.042, 0.06],
      sky: ["#04070c", "#08111a", "#10202d", "#1d3542"],
      haze: "#1a2f3c",
      fog: 0.002,
      bright: 1.15,
      own: 0.16,
      stars: 0.8,
    },
    light: {
      sun: MOON,
      soft: 0.05,
      beam: [0.36, 0.5, 0.74],
      over: [0.066, 0.108, 0.2],
      under: [0.12, 0.115, 0.13],
      sky: ["#14233f", "#20395d", "#3b5c7b", "#a98f86"],
      haze: "#4a647a",
      fog: 0.002,
      bright: 1.2,
      own: 0.16,
      stars: 0.9,
    },
  },
  dusk: {
    dark: {
      sun: LOW_SUN,
      soft: 0.05,
      beam: [1.5, 0.66, 0.3],
      over: [0.06, 0.055, 0.115],
      under: [0.13, 0.07, 0.07],
      sky: ["#14121f", "#352338", "#85424a", "#e08a4a"],
      haze: "#6a3b46",
      fog: 0.0014,
      bright: 1.05,
      own: 0.05,
      stars: 0,
    },
    light: {
      sun: LOW_SUN,
      soft: 0.05,
      beam: [1.9, 1.02, 0.58],
      over: [0.18, 0.18, 0.33],
      under: [0.34, 0.23, 0.22],
      sky: ["#151c40", "#43396c", "#c27f84", "#ffcf98"],
      haze: "#c99494",
      fog: 0.0014,
      bright: 1.1,
      own: 0.04,
      stars: 0,
    },
  },
  dawn: {
    dark: {
      sun: [-0.8, 0.32, -0.3],
      soft: 0.06,
      beam: [1.25, 0.72, 0.5],
      over: [0.06, 0.075, 0.13],
      under: [0.12, 0.09, 0.1],
      sky: ["#0f1a2e", "#23344f", "#6d6478", "#d99c86"],
      haze: "#5f6078",
      fog: 0.0022,
      bright: 1.05,
      own: 0.05,
      stars: 0,
    },
    light: {
      sun: [-0.8, 0.34, -0.3],
      soft: 0.06,
      beam: [1.6, 1.08, 0.82],
      over: [0.2, 0.25, 0.38],
      under: [0.32, 0.27, 0.28],
      sky: ["#1b3560", "#3d5a86", "#ab8fa4", "#ffcfae"],
      haze: "#9d8fa8",
      fog: 0.0013,
      bright: 1.02,
      own: 0.04,
      stars: 0,
    },
  },
  day: {
    dark: {
      sun: [0.62, 0.78, 0.12],
      soft: 0.05,
      beam: [1.62, 1.4, 1.02],
      over: [0.17, 0.24, 0.34],
      under: [0.2, 0.21, 0.2],
      sky: ["#174a78", "#2d72a2", "#6aa8c6", "#cfdcd2"],
      haze: "#93b3be",
      fog: 0.0012,
      bright: 0.93,
      own: 0.03,
      stars: 0,
    },
    light: {
      sun: [0.62, 0.78, 0.12],
      soft: 0.05,
      beam: [2, 1.86, 1.6],
      over: [0.3, 0.4, 0.54],
      under: [0.34, 0.35, 0.34],
      sky: ["#1d558f", "#3a78ae", "#7fb0cf", "#dbe8e6"],
      haze: "#b4cad4",
      fog: 0.0012,
      bright: 1.05,
      own: 0.02,
      stars: 0,
    },
  },
};
const HORIZON = 24; // Over the ground line, where the trees end.
const linear = (color) =>
  [1, 3, 5].map((at) => {
    const v = parseInt(color.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });

// Where the sun or the moon is best seen, from `least` to `most`: as far as it can be from any of `those`, and at `usual` with none.
function between(those, least, most, usual) {
  const room = (x) => Math.min(...those.map((one) => Math.max(one.x - x, x - one.x - one.wide)));
  if (!those.length) return usual;
  let best = least;
  for (let x = least; x <= most; x++) if (room(x) > room(best)) best = x;
  return best;
}
// The sidebar's picture has houses under all of its sky, so there the moon is over the lowest of them, and where a narrow sidebar still has it.
function stripOrb({ buildings, stands, ground }, y, r) {
  const over = [
    ...buildings.map(({ x, wide, top }) => ({ x, wide, top })),
    ...stands.map(({ x, wide, tall, back }) => ({ x, wide, top: tall + SLOPE[1] * back })),
  ].filter(({ top }) => ground + top > y - r - 2);
  return [between(over, 42, 98, 70), y, r];
}
// How bright the sidebar's is beside the card's. It's always there, so by day it's never the brightest thing in a dark window.
const CALM = {
  dark: { night: 1, dawn: 0.85, day: 0.62, dusk: 0.85 },
  light: { night: 1, dawn: 0.95, day: 0.84, dusk: 0.95 },
};

// What the shader is told about one picture. `built` is what `build` made of `scene`, and the small town and who stands in it are `isSmall`.
export function setting(scene, built, sky, theme, scale) {
  const look = LOOKS[sky][theme],
    { ground, high, pad, most, front, wide = WIDE } = scene,
    long = Math.hypot(...look.sun),
    horizon = ground + HORIZON,
    isLow = sky === "dusk" || sky === "dawn",
    isStrip = Boolean(scene.isStrip),
    rocket = [...(pad === null ? [] : [{ x: pad - 8, wide: 16 }]), ...(scene.stands ?? [])],
    orb = isStrip
      ? stripOrb(scene, isLow ? horizon + 8 : high - 12, isLow ? 7.5 : 6)
      : isLow
        ? [between([...scene.buildings, ...rocket], ...(sky === "dusk" ? [126, 176] : [120, 166])), horizon + 5, 8.5]
        : [
            between([...(scene.crowned ? [scene.crowned] : []), ...rocket], 132, 180, 152),
            high - 16,
            sky === "day" ? 6.5 : 7.5,
          ];
  return {
    front,
    deep: built.deep,
    size: [wide * scale, high * scale],
    blocks: [wide, high],
    sun: look.sun.map((one) => one / long),
    beam: look.beam,
    soft: look.soft,
    over: look.over,
    under: look.under,
    sky: look.sky.map(linear),
    haze: linear(look.haze),
    fog: look.fog,
    own: look.own,
    // The long photo has neither moon nor sun in it, so nothing is beside its one line of light.
    orb: most && !isLow ? [-99, -99, orb[2]] : orb,
    time: { night: 0, dusk: 1, dawn: 2, day: 3 }[sky] ?? 0,
    horizon,
    stars: look.stars,
    flame: built.flame?.at ?? [0, 0, 0],
    burns: built.flame ? 1 : 0,
    reach: built.flame?.long ?? 0,
    streak: most && built.flame ? [pad, 0, ...streakTo(scene)] : [0, 0, 0, 0],
    trails: most && sky === "night" ? 1 : 0,
    bright: look.bright * (isStrip ? CALM[theme][sky] : 1),
    alone: 0,
    glow: 1,
    says: isStrip ? 0 : 1,
    melts: isStrip ? MELTS : 0,
  };
}
// The same for what stands alone, with neither air nor sky around it. Its `glow` reaches past it, which is wrong for what's cut out of the picture.
export const alone = (told, glow = 1) => ({ ...told, fog: 0, alone: 1, melts: 0, glow });

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
uniform sampler3D V;
uniform sampler2D LAMPS, SKY;
uniform int lamps;
uniform uint seed;
uniform vec2 size, blocks;
uniform vec3 sun, beam, over, under, flame, haze, orb;
uniform vec3 sky[4];
uniform vec4 streak;
uniform float soft, fog, burns, reach, front, own, time, horizon, stars, trails, deep, alone, says;
uniform int one; // It is 1. A loop that counts by it is compiled once, where a plain number has each round of it written out, which takes seconds.
#define BOX vec3(${BOX.wide}., ${BOX.tall}., deep)
`;
const NOISE = `float rough(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float smoothed(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(rough(i), rough(i + vec2(1, 0)), f.x), mix(rough(i + vec2(0, 1)), rough(i + vec2(1, 1)), f.x), f.y);
}`;

// The sky is drawn once by itself, since all of the rest looks at it.
export const heaven = `${HEAD}out vec4 color;
${NOISE}
float cloudy(vec2 p) {
  float by = .5, sum = 0.;
  for (int i = 0; i < 5 * one; i++) { sum += by * smoothed(p); p = p * 2.03 + 7.; by *= .5; }
  return sum;
}
// 0 behind the words over the sky, and 1 a little way off them.
float clearOfWords(vec2 s) { return says < .5 ? 1. : max(smoothstep(112., 130., s.x), smoothstep(23., 40., blocks.y - s.y)); }

// The sky behind it all, with its stars, a thin cloud, and the sun or the moon, which is made of blocks too.
vec3 heaven(vec2 s) {
  float down = clamp(1. - (s.y - horizon) / (blocks.y - horizon), 0., 1.), off = length(s - orb.xy);
  vec3 c = down < .4 ? mix(sky[0], sky[1], down / .4) : down < .78 ? mix(sky[1], sky[2], (down - .4) / .38) : mix(sky[2], sky[3], (down - .78) / .22);
  bool isNight = time < .5, isLow = time > .5 && time < 2.5;
  if (trails > .5) {
    // Left open for an hour, the camera draws each star as a piece of a ring around one still point.
    vec2 v = s - vec2(118., blocks.y + 6.);
    float ring = floor(length(v) / 2.6), turn = atan(v.y, v.x) + 9., part = floor((turn + rough(vec2(ring, 3.)) * 6.) / .52);
    float at = fract((turn + rough(vec2(ring, 3.)) * 6.) / .52), its = rough(vec2(ring, part));
    float line = smoothstep(.34, .1, abs(length(v) - (ring + .3 + .4 * rough(vec2(ring, 8.))) * 2.6));
    c += step(.42, its) * line * smoothstep(0., .1, at) * smoothstep(.98, .8, at) * (.02 + .1 * its * its) * vec3(.8, .92, 1.) * smoothstep(1., .5, down) * mix(.25, 1., clearOfWords(s));
  } else if (stars > 0.) {
    vec2 cell = floor(s / 3.);
    float r = rough(cell);
    if (r > .93) {
      vec2 at = cell * 3. + vec2(rough(cell + 3.), rough(cell + 9.)) * 2.;
      float on = step(max(abs(s.x - at.x - .25), abs(s.y - at.y - .25)), .25 + .12 * step(.985, r));
      c += on * stars * (.15 + .85 * rough(cell + 5.)) * vec3(.8, .92, 1.) * smoothstep(.95, .25, down) * step(orb.z + 5., off) * step(.4, clearOfWords(cell * 3.));
    }
  }
  float cloud = smoothstep(.5, .86, cloudy(vec2(s.x * .026 + 3., s.y * .085) + cloudy(s * .03) * .7)) * smoothstep(horizon, horizon + 24., s.y) * smoothstep(blocks.y + 16., blocks.y - 26., s.y);
  vec3 lit = isNight ? beam * .42 : isLow ? vec3(1.2, .5, .34) * beam.r / 1.5 : vec3(.9, .95, 1.) * beam.r * .5;
  c = mix(c, c * 1.15 + lit * (.05 + .9 * exp(-off / 24.)), cloud * .6);
  c += isNight ? vec3(.6, .56, .45) * (.2 * exp(-max(0., off - orb.z) / 5.) + .05 * exp(-off / 26.))
    : isLow ? beam * vec3(.48, .46, .37) * exp(-off / 18.)
    : vec3(1., .84, .5) * beam.r * .2 * exp(-max(0., off - orb.z) / 8.);
  vec2 v = floor(s) + .5 - orb.xy;
  if (length(v) / orb.z < 1.03) {
    if (isLow) return vec3(3.2, 1.9, .85) * (time > 1.5 ? vec3(.9, 1.05, 1.5) : vec3(1));
    if (!isNight) return vec3(2.5, 1.9, .78);
    vec2 q = v / orb.z;
    float seas = .32 * smoothstep(.5, .2, length((q + vec2(.34, -.28)) / vec2(1., .85))) + .26 * smoothstep(.46, .2, length(q - vec2(.3, .18))) + .24 * smoothstep(.4, .15, length(q - vec2(-.08, -.42))) + .1 * rough(floor(s));
    float limb = sqrt(max(0., 1. - dot(q, q))), lights = dot(normalize(vec3(q, limb + .001)), normalize(vec3(.5, .45, .75)));
    return vec3(.74, .62, .42) * (1. - seas * 1.7) * (.34 + .8 * max(0., lights));
  }
  return c;
}
void main() {
  vec3 sum = vec3(0);
  for (int i = 0; i < 16 * one; i++) sum += heaven((gl_FragCoord.xy + (vec2(i % 4, i / 4) + .5) / 4. - .5) / size * blocks);
  color = vec4(sum / 16., 1);
}`;

export const shader = `${HEAD}layout(location = 0) out vec4 all;
layout(location = 1) out vec4 fresh;

uint state;
uint next() {
  state = state * 747796405u + 2891336453u;
  uint w = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (w >> 22u) ^ w;
}
float luck() { return float(next()) / 4294967296.; }
vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 anyWay() {
  float turn = luck() * 6.28318, z = luck() * 2. - 1., w = sqrt(1. - z * z);
  return vec3(w * cos(turn), w * sin(turn), z);
}

// Steps from block to block along a ray to the first one it meets, how far that is, and which side of it. A ray toward a light goes
// through what shines itself. In smoke it stops by chance, the sooner the thicker it is, on no side.
bool meets(vec3 o, vec3 d, float far, bool toLight, out float t, out vec3 side, out vec4 block) {
  vec3 inv = 1. / (d + vec3(equal(d, vec3(0))) * 1e-6), a = -o * inv, b = (BOX - o) * inv, lo = min(a, b), hi = max(a, b);
  float enters = max(max(lo.x, lo.y), max(lo.z, 0.)), leaves = min(min(hi.x, hi.y), min(hi.z, far));
  if (enters >= leaves) return false;
  vec3 p = o + d * (enters + 1e-4);
  ivec3 at = ivec3(clamp(floor(p), vec3(0), BOX - 1.)), way = ivec3(sign(d));
  vec3 each = abs(inv), ahead = (vec3(at) + max(vec3(way), vec3(0)) - o) * inv;
  t = enters;
  side = -vec3(way) * vec3(equal(lo, vec3(enters)));
  for (int i = 0; i < 520 * one; i++) {
    block = texelFetch(V, at, 0);
    int kind = int(block.a * 255. + .5);
    if (kind == ${KIND.smoke}) {
      float through = min(ahead.x, min(ahead.y, ahead.z)) - t, stops = -log(1. - luck()) / (block.r * 5. + 1e-4);
      if (stops < through) { t += stops; side = vec3(0); return true; }
    } else if (kind > 0 && !(toLight && (kind == ${KIND.window} || kind == ${KIND.fresh} || kind == ${KIND.flame} || kind == ${KIND.lamp}))) return true;
    if (ahead.x < ahead.y && ahead.x < ahead.z) { t = ahead.x; ahead.x += each.x; at.x += way.x; side = vec3(-way.x, 0, 0); }
    else if (ahead.y < ahead.z) { t = ahead.y; ahead.y += each.y; at.y += way.y; side = vec3(0, -way.y, 0); }
    else { t = ahead.z; ahead.z += each.z; at.z += way.z; side = vec3(0, 0, -way.z); }
    if (t > leaves || any(lessThan(at, ivec3(0))) || any(greaterThanEqual(at, ivec3(BOX)))) return false;
  }
  return false;
}
bool blocked(vec3 o, vec3 d, float far) {
  float t; vec3 side; vec4 block;
  return meets(o, d, far, true, t, side, block);
}

// The light that comes straight to a point from the sun or the moon, the flame, and one window, picked by how much each would give. With
// no side it's a point in the air. The windows that are new since you last looked are counted apart, in the last one.
vec3 straight(vec3 p, vec3 n, out vec3 ofNew) {
  bool air = dot(n, n) < .5;
  vec3 sum = vec3(0);
  ofNew = vec3(0);
  for (int from = 0; from < 3 * one; from++) {
    vec3 way = vec3(0, 1, 0), gives = vec3(0);
    float away = 1e4, isNew = 0.;
    if (from == 0) {
      way = normalize(sun + soft * (vec3(luck(), luck(), luck()) * 2. - 1.));
      gives = beam;
    } else if (from == 1) {
      if (burns > .5) {
        vec3 to = flame + vec3((luck() - .5) * 3., luck() * reach, (luck() - .5) * 3.) - p;
        float far = dot(to, to);
        way = to / sqrt(far);
        gives = vec3(1., .5, .19) * 2300. / max(far, air ? 90. : 9.);
        away = sqrt(far) - .5;
      }
    } else {
      float total = 0., most = 0.;
      for (int i = 0; i < 8 * one; i++) {
        int its = min(lamps - 1, int(luck() * float(lamps)));
        vec4 a = texelFetch(LAMPS, ivec2(its, 0), 0), b = texelFetch(LAMPS, ivec2(its, 1), 0);
        vec3 to = a.xyz + vec3((luck() * 2. - 1.) * a.w, (luck() * 2. - 1.) * b.w, 0.) - p;
        float far = dot(to, to);
        vec3 dir = to / sqrt(far), shines = b.rgb * max(0., dir.z) * 4. * a.w * b.w / max(far, 1.);
        float bright = (shines.r + shines.g + shines.b) * (air ? .25 : max(0., dot(n, dir)));
        total += bright;
        if (bright > 0. && luck() * total < bright) {
          most = bright; way = dir; gives = shines; away = sqrt(far) - .05;
          isNew = texelFetch(LAMPS, ivec2(its, 2), 0).r;
        }
      }
      gives *= total / 8. / max(most, 1e-9) * float(lamps) / 3.14159;
    }
    gives *= air ? .25 : max(0., dot(n, way));
    if (gives.r + gives.g > 0. && !blocked(p + n * .01, way, away)) { sum += gives; ofNew += gives * isNew; }
  }
  return sum;
}

${NOISE}
// The most in a week goes up as one line of light, drawn in the air over the quay: straight up, then over. \`p\` is where a ray crosses there.
vec3 line(vec2 p) {
  float near = 1e4, along = 0.;
  vec2 from = streak.xy, to = streak.zw, last = from;
  for (int i = 1; i <= 40 * one; i++) {
    float u = float(i) / 40.;
    vec2 at = mix(mix(from, vec2(from.x, to.y * .92), u), mix(vec2(from.x, to.y * .92), to, u), u), way = at - last;
    float t = clamp(dot(p - last, way) / dot(way, way), 0., 1.), d = length(p - last - way * t);
    if (d < near) { near = d; along = u; }
    last = at;
  }
  float glow = mix(1., .55, along);
  vec3 c = vec3(1., .8, .52) * 7. * smoothstep(.75, .2, near) * glow + vec3(1., .5, .2) * (.5 * exp(-near / 1.6) + .07 * exp(-near / 9.)) * glow;
  // Its tip is the rocket itself, a small star.
  vec2 v = abs(p - to);
  return c + vec3(1., .9, .72) * (5. * exp(-length(v) / .8) + 1.6 * exp(-v.x * 4. - v.y / 3.) + 1.6 * exp(-v.y * 4. - v.x / 3.));
}

void main() {
  state = uint(gl_FragCoord.x) * 1973u + uint(gl_FragCoord.y) * 9277u + seed * 26699u;
  next(); next();
  vec3 sum = vec3(0), sumNew = vec3(0);
  float missed = 0.;
  const int RAYS = 4;
  for (int ray = 0; ray < RAYS * one; ray++) {
    vec2 s = (gl_FragCoord.xy + vec2(luck(), luck()) - .5) / size * blocks;
    vec3 slope = vec3(-${SLOPE[0]}, -${SLOPE[1]}, 1.), d = normalize(slope), o = vec3(s.x + ${BOX.left}. + ${SLOPE[0]} * front, s.y + 1., 0.);
    vec3 through = vec3(1), got = vec3(0), gotNew = vec3(0), ofNew;
    bool isFirst = true, inWater = false, hasMet = false, on;
    float t;
    vec3 n;
    vec4 block;
    int most = 5;
    for (int i = 0; i < most; i++) {
      // The first round is for the air on the way: it holds a little light, more of it near the ground. The next goes on from what's behind it.
      bool isAir = !hasMet && i == 0;
      if (!hasMet) on = meets(o, d, 1e4, false, t, n, block);
      hasMet = isAir;
      float far = on ? t : length(slope) * BOX.z;
      int kind = int(block.a * 255. + .5);
      vec3 color = linear(block.rgb), p = o + d * (isAir ? luck() * far : t);
      bool isSmoke = kind == ${KIND.smoke};
      if (!isAir) {
        if (streak.w > 0. && (isFirst || inWater)) {
          float crosses = (front + 6.5 - o.z) / d.z;
          if (crosses > 0. && (!on || crosses < t + 5.)) {
            vec3 at = o + d * crosses;
            got += through * line(vec2(at.x - ${BOX.left}., at.y - 1. + ${SLOPE[1]} * (front + 6.5)));
          }
        }
        if (!on && isFirst) missed += 1.;
        if (!on && isFirst && alone > .5) break;
        if (!on) { got += through * (isFirst ? texelFetch(SKY, ivec2(gl_FragCoord.xy), 0).rgb : mix(under, over, smoothstep(-.1, .7, d.y))); break; }
        bool isWindow = kind == ${KIND.window} || kind == ${KIND.fresh};
        if (isWindow || kind == ${KIND.flame} || kind == ${KIND.lamp}) {
          vec3 shines = through * color * (kind == ${KIND.flame} ? 5.5 : kind == ${KIND.lamp} ? 2.6 : 1.05);
          if (isFirst || inWater) {
            got += shines + (isWindow ? through * vec3(.012, .018, .03) : vec3(0));
            if (kind == ${KIND.fresh}) gotNew += shines;
          }
          break;
        }
        if (kind == ${KIND.glows}) got += through * color * own;
        // What's far away takes on the color of the air before it.
        if (kind == ${KIND.far}) { got += through * (.3 * haze + color * own * 1.4); color *= .5; }
        if (kind == ${KIND.water} && n.y > .5) {
          // Almost still: small waves lie across, so a light in it runs down toward you.
          float mirrors = .12 + .8 * pow(1. - max(0., dot(-d, n)), 2.);
          if (luck() < mirrors) {
            float wave = smoothed(vec2(p.x * .09, p.z * .55)) - .5;
            vec3 tilts = vec3((luck() - .5) * .02, 0., (luck() - .5) * .09 + wave * .07);
            o = p + n * .01; d = reflect(d, normalize(n + tilts));
            through *= vec3(.86, .93, .97);
            isFirst = false; inWater = true;
            continue;
          }
        }
      }
      vec3 light = straight(p, isAir || isSmoke ? vec3(0) : n, ofNew);
      if (isAir) {
        float thick = fog * (.35 + exp(-max(0., p.y - 2.) / 26.)) * far * .8, stays = exp(-fog * far * .55);
        got += thick * light + (1. - stays) * haze * .55;
        gotNew += thick * ofNew;
        through *= stays;
        continue;
      }
      // Near the flame the smoke glows.
      if (isSmoke) { most = 13; light += (block.g * block.g * vec3(.62, .27, .085) + block.g * vec3(.2, .075, .02)) / .95; }
      vec3 takes = isSmoke ? vec3(.95) : color;
      got += through * takes * light;
      gotNew += through * takes * ofNew;
      through *= isSmoke ? vec3(.95, .955, .96) : color;
      isFirst = false; inWater = false;
      d = isSmoke ? anyWay() : normalize(n + anyWay() * .999);
      o = p + (isSmoke ? vec3(0) : n * .01);
    }
    sum += min(got, vec3(24));
    sumNew += min(gotNew, vec3(24));
  }
  all = vec4(sum, float(RAYS) - missed) / float(RAYS);
  fresh = vec4(min(sumNew, sum) / float(RAYS), 1);
}`;

// Runs in the browser's page, so it can use nothing of this file. It gives each picture as a webp, in base64: the town as it is, with
// `twice` the same before what's new was lit, and with `cut` the first again with no sky, only what stands before it and the moon or the sun,
// for what flies behind those. The sky behind `words`, as [x, y, wide, high] in its pixels, comes out no brighter than `mostBehind`,
// or as dark as another picture's `shaded`.
export async function photograph({
  shader,
  heaven,
  box,
  blocks,
  lights,
  told,
  rounds,
  twice,
  cut = false,
  sliceMs,
  inARow,
  mostMs,
  quality,
  words,
  mostBehind,
  shaded = null,
}) {
  const canvas = document.createElement("canvas"),
    [wide, high] = told.size;
  Object.assign(canvas, { width: wide, height: high });
  const gl = canvas.getContext("webgl2", {
    preserveDrawingBuffer: true,
    antialias: false,
    powerPreference: "low-power",
  });
  if (!gl) return { fails: "no graphics card", never: true };
  const info = gl.getExtension("WEBGL_debug_renderer_info"),
    card = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
  if (/swiftshader|llvmpipe|softpipe|basic render|software/i.test(card))
    return { fails: "no graphics card", never: true, card };
  if (!gl.getExtension("EXT_color_buffer_float") || !gl.getExtension("EXT_float_blend"))
    return { fails: "the graphics card can't add up light", never: true, card };

  const program = (fragment) => {
    const it = gl.createProgram();
    for (const [type, source] of [
      [
        gl.VERTEX_SHADER,
        "#version 300 es\nvoid main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0, 1); }",
      ],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const one = gl.createShader(type);
      gl.shaderSource(one, source);
      gl.compileShader(one);
      if (!gl.getShaderParameter(one, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(one));
      gl.attachShader(it, one);
    }
    gl.linkProgram(it);
    if (!gl.getProgramParameter(it, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(it));
    return it;
  };
  const texture = (unit, target) => {
    const it = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, it);
    for (const which of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, which, gl.NEAREST);
    for (const which of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, which, gl.CLAMP_TO_EDGE);
    return it;
  };
  const rest = (ms) => new Promise((done) => setTimeout(done, ms));

  const packed = Uint8Array.from(atob(blocks), (one) => one.charCodeAt(0)),
    raw = new Uint8Array(
      await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer(),
    );
  texture(0, gl.TEXTURE_3D);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, ...box, 0, gl.RGBA, gl.UNSIGNED_BYTE, raw);
  const count = lights.length,
    lamps = new Float32Array(count * 12);
  lights.forEach(([x, y, z, across, up, r, g, b, isNew], i) => {
    lamps.set([x, y, z, across], i * 4);
    lamps.set([r, g, b, up], (count + i) * 4);
    lamps.set([isNew, 0, 0, 0], (2 * count + i) * 4);
  });
  texture(1, gl.TEXTURE_2D);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, count, 3, 0, gl.RGBA, gl.FLOAT, lamps);

  const buffers = [2, 3, 4, 5].map((unit) => {
    const it = texture(unit, gl.TEXTURE_2D);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, wide, high);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, it, 0);
    return { unit, buffer };
  });
  gl.viewport(0, 0, wide, high);
  // Tells a program what it goes by, and has the next draws go through it.
  const use = (it, samplers, values) => {
    gl.useProgram(it);
    const at = (name) => gl.getUniformLocation(it, name);
    for (const [name, unit] of Object.entries(samplers)) gl.uniform1i(at(name), unit);
    for (const [name, value] of Object.entries(values))
      if (typeof value === "number") gl.uniform1f(at(name), value);
      else if (Array.isArray(value[0])) gl.uniform3fv(at(name), value.flat());
      else gl[`uniform${value.length}fv`](at(name), value);
  };
  const [sky] = buffers;
  use(program(heaven), { one: 1 }, told);
  gl.bindFramebuffer(gl.FRAMEBUFFER, sky.buffer);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const trace = program(shader);
  use(trace, { V: 0, LAMPS: 1, SKY: sky.unit, lamps: count, one: 1 }, told);
  const sums = [6, 7].map((unit) => {
    const it = texture(unit, gl.TEXTURE_2D);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, wide, high);
    return it;
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  sums.forEach((one, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, one, 0));
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  gl.enable(gl.SCISSOR_TEST);

  // Each round goes over the whole picture once, a strip at a time, and a strip takes about `sliceMs`, so whatever else draws gets its turn
  // between two. A few go one after another before it rests, since a card that rests after each turns its speed down and takes far longer.
  const began = performance.now(),
    pixel = new Float32Array(4),
    seed = gl.getUniformLocation(trace, "seed");
  let done = 0,
    busy = 0,
    longest = 0,
    tall = 8,
    y = 0;
  // With the time up it still ends the round it's in, or some of the picture would have had more light than the rest.
  while (done < rounds && (y > 0 || !done || performance.now() - began < mostMs)) {
    const from = performance.now();
    let strips = 0,
      rows = 0;
    for (; strips < inARow && done < rounds; strips++) {
      const its = Math.min(tall, high - y);
      gl.uniform1ui(seed, done + 1);
      gl.scissor(0, y, wide, its);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.flush();
      rows += its;
      y += its;
      if (y === high) {
        y = 0;
        done++;
      }
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pixel); // Which waits until all of them are drawn.
    const took = performance.now() - from,
      each = took / (rows / tall);
    busy += took;
    longest = Math.max(longest, each);
    tall = Math.max(4, Math.min(high, Math.round(tall * Math.max(0.5, Math.min(2, sliceMs / Math.max(0.2, each))))));
    await rest(sliceMs);
  }
  gl.disable(gl.BLEND);
  gl.disable(gl.SCISSOR_TEST);

  // Then a glow around what's brighter than white, and back to a screen's colors: bright light rolls off instead of clipping, and a grain
  // finer than the eye sees keeps a dark sky without steps.
  const ENDS = "#version 300 es\nprecision highp float;\nout vec4 color;\n",
    glowing =
      program(`${ENDS}uniform sampler2D from, less; uniform vec2 way; uniform float reach, rounds, minus; uniform bool isStart;
      vec3 look(ivec2 at) {
        at = clamp(at, ivec2(0), textureSize(from, 0) - 1);
        vec3 c = texelFetch(from, at, 0).rgb;
        return isStart ? clamp((c - minus * texelFetch(less, at, 0).rgb) / rounds - .85, 0., 6.) : c;
      }
      void main() {
        vec3 sum = vec3(0); float all = 0.;
        int far = int(ceil(reach * 2.5));
        for (int i = -far; i <= far; i++) { float by = exp(-.5 * float(i * i) / (reach * reach)); sum += by * look(ivec2(gl_FragCoord.xy + float(i) * way)); all += by; }
        color = vec4(sum / all, 1);
      }`),
    ending =
      program(`${ENDS}uniform sampler2D from, less, near, wide; uniform float rounds, minus, bright, shade, alone, glow, melts, cut; uniform vec2 size, blocks; uniform vec3 orb;
      float rough(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        ivec2 at = ivec2(gl_FragCoord.xy);
        vec3 x = (texelFetch(from, at, 0).rgb - minus * texelFetch(less, at, 0).rgb) / rounds;
        x = (x + glow * (.16 * texelFetch(near, at, 0).rgb + .2 * texelFetch(wide, at, 0).rgb)) * bright * 1.05;
        // The top of the sky is darker the nearer it is to the words, as in a photo through a dark glass.
        vec2 s = gl_FragCoord.xy / size * blocks;
        x *= mix(1., shade, smoothstep(58., 24., blocks.y - s.y) * mix(1., .35, smoothstep(96., 160., s.x)));
        x = max(vec3(0), min(vec3(1), x * (2.2 * x + .12) / (x * (2.05 * x + .62) + .13)));
        x = mix(x, .6 + .4 * (1. - exp(-(x - .6) / .4)), step(.6, x));
        x = mix(1.055 * pow(x, vec3(1. / 2.4)) - .055, x * 12.92, step(x, vec3(.0031308)));
        x += (rough(gl_FragCoord.xy) + rough(gl_FragCoord.yx + 9.) - 1.) / 255.;
        // Around what stands alone, its glow is as clear as it's faint.
        float seen = alone > .5 ? clamp(max(texelFetch(from, at, 0).a / rounds, glow * max(x.r, max(x.g, x.b)) - .02), 0., 1.) : 1.;
        // Where there's only sky, that goes before the picture ends, all but the moon or the sun in it.
        if (melts > 0.) {
          float sky = 1. - texelFetch(from, at, 0).a / rounds, stays = max(smoothstep(0., melts, blocks.y - s.y), smoothstep(orb.z + 1., orb.z, length(s - orb.xy)));
          seen = 1. - sky * (1. - stays);
          x *= seen;
        }
        if (cut > .5) {
          seen = max(texelFetch(from, at, 0).a / rounds, smoothstep(orb.z + 1., orb.z, length(s - orb.xy)));
          x *= seen;
        }
        color = vec4(min(x, vec3(seen)), seen);
      }`);
  const run = (into) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, into);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const scale = wide / told.blocks[0],
    shots = [];
  const [, near, far, between] = buffers,
    [from, less] = [6, 7];
  // How bright the sky gets behind the words, as a screen shows it, all but the brightest fiftieth of it.
  const behind = () => {
    const [x, top, across, down] = words,
      pixels = new Uint8Array(across * down * 4),
      lin = (v) => (v <= 10 ? v / 3294 : ((v / 255 + 0.055) / 1.055) ** 2.4),
      all = [];
    gl.readPixels(x, high - top - down, across, down, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (let i = 0; i < pixels.length; i += 4)
      all.push(0.2126 * lin(pixels[i]) + 0.7152 * lin(pixels[i + 1]) + 0.0722 * lin(pixels[i + 2]));
    return all.sort((a, b) => a - b)[Math.floor(all.length * 0.98)];
  };
  let shade = shaded ?? 1;
  for (const [minus, isCut] of [[0, 0], ...(twice ? [[1, 0]] : []), ...(cut ? [[0, 1]] : [])]) {
    const its = { rounds: done, minus };
    // Each glow goes across first and then up.
    for (const [into, reach] of [
      [near, 1.6 * scale],
      [far, 6.1 * scale],
    ]) {
      use(glowing, { from, less, isStart: 1 }, { ...its, reach, way: [1, 0] });
      run(between.buffer);
      use(glowing, { from: between.unit, less, isStart: 0 }, { ...its, reach, way: [0, 1] });
      run(into.buffer);
    }
    const end = () => {
      use(
        ending,
        { from, less, near: near.unit, wide: far.unit },
        {
          ...its,
          bright: told.bright,
          alone: told.alone,
          glow: told.glow,
          melts: told.melts ?? 0,
          cut: isCut,
          orb: told.orb,
          shade,
          size: told.size,
          blocks: told.blocks,
        },
      );
      run(null);
    };
    end();
    // Shaded no more than white words need to be read, and both pictures the same.
    for (let tries = 0; !minus && !isCut && shaded === null && tries < 8; tries++) {
      const is = behind();
      if (is <= mostBehind) break;
      shade *= Math.max(0.6, Math.min(0.97, mostBehind / is));
      end();
    }
    const blob = await new Promise((given) => canvas.toBlob(given, "image/webp", quality)),
      bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    shots.push(btoa(text));
    await rest(8);
  }
  const error = gl.getError();
  if (error) return { fails: `the graphics card said ${error}`, card };
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return {
    shots,
    card,
    rounds: done,
    shade,
    busy: Math.round(busy),
    longest: Math.round(longest),
    ms: Math.round(performance.now() - began),
  };
}

export const packed = (blocks) => deflateRawSync(blocks, { level: 1 }).toString("base64");
