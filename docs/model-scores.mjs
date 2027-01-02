// The three scores in docs/models.md. Change a number, a weight or a model here, run `node docs/model-scores.mjs`,
// and copy what it prints into that doc. The best model on a part gets all of its weight, and the others their share.
const day = "2027-01-01";

// high: a bigger number is better, and the share is the ratio. low: a smaller one is, like minutes or dollars.
// elo: the gap to the leader becomes the chance to win a vote, doubled, so level with the leader is a full share.
const share = {
  high: (value, all) => value / Math.max(...all),
  low: (value, all) => Math.min(...all) / value,
  elo: (value, all) => 2 / (1 + 10 ** ((Math.max(...all) - value) / 400)),
};

// Each part is [weight, kind, name, { model: number }], and the weights of a score add up to 100.
const scores = {
  "Everyday coding": [
    [50, "high", "FrontierCode-AA, %", { Opus: 53.2, Grok: 47.8, Astra: 45.0 }],
    [20, "high", "Terminal-Bench, %", { Opus: 67.7, Grok: 68.2, Astra: 64.1 }],
    [20, "low", "minutes a task", { Opus: 6.4, Grok: 4.8, Astra: 5.7 }],
    [10, "low", "dollars a task", { Opus: 2.2, Grok: 2.98, Astra: 2.4 }],
  ],
  "3D and games": [
    [30, "elo", "Frontier3D", { Opus: 1660, Astra: 1531 }],
    [25, "elo", "Intelligence, Godot", { Opus: 1352, Astra: 1518 }],
    [15, "elo", "Intelligence, Blender", { Opus: 1416, Astra: 1574 }],
    [10, "elo", "Three.js Eval", { Opus: 2274, Astra: 2251 }],
    [10, "elo", "Arena, 3D", { Opus: 2028, Astra: 2049 }],
    [10, "elo", "Artificial Analysis, 3D", { Opus: 1246, Astra: 1360 }],
  ],
  "Chat and learning": [
    [50, "high", "AA-Omniscience, net", { Opus: 66, Grok: 50, Astra: 43 }],
    [30, "high", "HLE-Diamond, %", { Opus: 73.4, Grok: 59.4, Astra: 66.0 }],
    [20, "low", "seconds to a full answer", { Opus: 54.85, Grok: 57.8, Astra: 213.61 }],
  ],
};

const models = ["Opus", "Grok", "Astra"];
console.log(`| ${day} | ${models.join(" | ")} |\n|---|${models.map(() => "---|").join("")}`);
for (const [name, parts] of Object.entries(scores)) {
  if (parts.reduce((sum, [weight]) => sum + weight, 0) !== 100) throw new Error(`${name}: weights don't add up to 100`);
  const points = models.map((model) => {
    if (parts.some(([, , , numbers]) => numbers[model] === undefined)) return "not scored";
    return Math.round(
      parts.reduce(
        (sum, [weight, kind, , numbers]) => sum + weight * share[kind](numbers[model], Object.values(numbers)),
        0,
      ),
    );
  });
  console.log(`| ${name} | ${points.join(" | ")} |`);
}
