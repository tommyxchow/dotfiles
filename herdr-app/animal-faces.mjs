// The animals as they look out at you, for an agent that needs you: in the agents list and on Home. Each is the left half of 14 cells, mirrored, from its ears down to
// its feet, with the letters in `inks`, and `paw` is the color of the arm it holds up. The miniatures on the hills have their own (pets.mjs).
//
// An animal is known from the front by its ears and by one thing of its face, so those are larger than life. Its eyes are dark and wide apart, or it looks asleep.
const K = "#2A2726";
const dog = (b, e, l, face, mouth = "#E8929A") => ({ inks: { b, e, l, m: mouth, k: K }, paw: b, face });
const CATS = `
  b......
  bb.....
  bpb.bbb
  bbbbbeb
  bbbbbbb
  bbykbbb
  bbykbbp
  bbbblll
  .bbbbll
  ...bbbb
  ..bbbll
  ..bbbll
  ..bbbbb
  ..ll.bb`;
const cat = (b, e, l, y) => ({ inks: { b, e, l, y, p: "#E3A3AE", k: K }, paw: b, face: CATS });
export const FACES = {
  tiger: {
    inks: { o: "#E39A62", s: "#3B2C27", m: "#F0E2C8", p: "#D99A96", k: K },
    paw: "#E39A62",
    face: `
      .os....
      .oooooo
      .ooooso
      .oossos
      sooooos
      sokkooo
      sokkoop
      .smmmmp
      .ommmmk
      ..mmmmm
      ...ooso
      ..soomm
      ..ooomm
      ..mmm.o`,
  },
  lion: {
    inks: { a: "#8A4F2C", d: "#6B3B22", b: "#D9B27C", l: "#F0E0C2", k: K },
    paw: "#D9B27C",
    face: `
      ...aaaa
      .aaaaaa
      .aaabbb
      aaabbbb
      aabbbbb
      aabkkbb
      aabkkbk
      aaabllk
      .aaalll
      .aaaaal
      ..daaaa
      ...bbaa
      ...bbbb
      ...ll.b`,
  },
  elephant: {
    inks: { c: "#93A7C6", d: "#6C83A8", e: "#C9A9B4", g: "#F4EFE0", k: K },
    paw: "#93A7C6",
    face: `
      ....ccc
      cc.cccc
      ceccccc
      ceccccc
      ceckkcc
      ceckkcc
      cecccdc
      cccccdc
      .ccggdc
      ...ggdc
      ..cccdc
      ..ccccd
      ..cccc.
      ..ddd..`,
  },
  giraffe: {
    inks: { a: "#6B4630", c: "#E2C28C", f: "#CDA36C", g: "#8C6440", k: K },
    paw: "#E2C28C",
    face: `
      ....a..
      ....c..
      cc.cccc
      .cccccc
      ..ccccc
      ..kkccc
      ..kkccg
      ..ccccc
      ...ffff
      ...fkff
      ...ffff
      ...gccg
      ...ccgc
      ...aa.c`,
  },
  panda: {
    inks: { a: "#3F434E", b: "#D9D8CE", e: "#FFFFFF", k: K },
    paw: "#3F434E",
    face: `
      .aa....
      aaabbbb
      aabbbbb
      .bbbbbb
      .baaabb
      bbaeabb
      bbaaabk
      .bbbbbb
      ..bbbbk
      ..aaaaa
      .aaabbb
      .aabbbb
      ..bbbbb
      ..aaa.b`,
  },
  bear: {
    inks: { c: "#7A5340", f: "#573A2C", e: "#CDA880", k: K },
    paw: "#7A5340",
    face: `
      .ccc...
      .cecccc
      .cccccc
      ..ccccc
      .cckkcc
      .cckkcc
      .cccccc
      .ccceek
      ..cceek
      ..cccee
      .cccccc
      .cccccc
      .cccccc
      ..fff.c`,
  },
  wolf: {
    inks: { b: "#97A2B0", c: "#CBD3DB", d: "#5E6977", y: "#E8CF4A", k: K },
    paw: "#97A2B0",
    face: `
      .d.....
      .dd....
      .dbd...
      .dbbddd
      .ddddbd
      .ddbbbb
      dbykbbb
      dcykcbb
      .ccccbb
      ..ccckk
      ...ccck
      ..ddbcc
      ..dbbcc
      ..cc.bb`,
  },
  gorilla: {
    inks: { a: "#565A66", b: "#A08C84", d: "#7B7472", e: "#3C3F49", k: K },
    paw: "#565A66",
    face: `
      ....aaa
      ...aaaa
      ..aaaaa
      ..aaaaa
      ..aeeee
      .babkbb
      .babkbb
      ..abbbk
      ..abbbb
      ..aabbk
      .aaaabb
      aaaaddd
      aaaaddd
      bb.eeea`,
  },
  dog: dog(
    "#E2A64C",
    "#A67B3C",
    "#F6DFAE",
    `
      ...bbbb
      ..bbbbb
      .ebbbbb
      eebbbll
      eebkkbl
      eebkkbl
      eebbbll
      eebllkk
      ee.llkk
      ...lllm
      ...bllm
      ..bbbll
      ..bbbbb
      ..lll.b`,
  ),
  eskimo: dog(
    "#F4F1EA",
    "#CFC3B0",
    "#FFFFFF",
    `
      .b.....
      .bm....
      .bmb.bb
      .bbbbbb
      bbbbbbb
      bbkkbbb
      bbkkbbb
      ebbblkk
      eebbllk
      .eebllm
      ..eeblm
      ..bebbb
      ..bbbbb
      ..lll.e`,
  ),
  collie: dog(
    "#454A57",
    "#5C6271",
    "#F4F1EA",
    `
      .ee....
      .eee...
      .beebbl
      .bbbbll
      .bbbbll
      .bbkkll
      .bbkkll
      ..bblll
      ..bllkk
      ...lllk
      ...bllm
      ..bblll
      ..bblll
      ..ll.bb`,
  ),
  cat: cat("#E8994E", "#94683C", "#FBF0DF", "#7FBF6A"),
  blackcat: cat("#363A46", "#444957", "#E9E6DF", "#E8CF4A"),
  whitecat: cat("#F3F0EA", "#D6CDBF", "#FFFFFF", "#5BA7D6"),
  dolphin: {
    inks: { D: "#377A93", B: "#4F9DB8", C: "#D3E4E9", w: "#7FB4D2", W: "#E2F0F5", k: K },
    paw: "#4F9DB8",
    face: `
      ......D
      .....DB
      ....DBB
      ...BBBB
      ..BBBBB
      ..BkkBB
      ..BkkBB
      ..BBBBB
      ..BBBDD
      ...CBBB
      ...CCCk
      D..CCCC
      WwwwWww
      .wwwwww`,
  },
  whale: {
    inks: { B: "#33507F", b: "#4568A0", C: "#CBD8E4", w: "#7FB4D2", W: "#E2F0F5", s: "#B4DBEC", k: K },
    paw: "#4568A0",
    face: `
      ....s..
      .....s.
      ......s
      .......
      ...bbbb
      ..bbbbb
      .bbbbbb
      .bkkbbb
      .bkkbbb
      .bbbbbb
      BbCCCCC
      BbCCCCC
      WwwwWww
      .wwwwww`,
  },
  zebra: {
    inks: { z: "#4A4744", Z: "#D8D3C5", y: "#6E6A66", k: K },
    paw: "#D8D3C5",
    face: `
      .ZZ...z
      .Zy..zz
      ..ZZzzz
      ..zZZzZ
      ..ZZzZz
      ..kkZzZ
      ..kkZZz
      ..zZZZZ
      ..ZZzZZ
      ...yyyy
      ...ykyy
      ..zyyyy
      ..ZzZzZ
      ..yy.zZ`,
  },
  horse: {
    inks: { a: "#8F5B45", b: "#E6D3AC", c: "#F0E8D8", e: "#4A3A33", k: K },
    paw: "#8F5B45",
    face: `
      .aa...b
      .aa..bb
      ..aabbb
      ..aaabb
      ..aaaac
      ..kkaac
      ..kkaac
      ..aaaac
      ..aaacc
      ...cccc
      ...ckcc
      ..acccc
      ..aaaaa
      ..ee.aa`,
  },
  rhino: {
    inks: { a: "#A39684", b: "#7A6E60", d: "#E0C894", e: "#BDB19F", k: K },
    paw: "#A39684",
    face: `
      ......d
      .aa...d
      .ab..dd
      ..aaadd
      .aaaadd
      .akkadd
      .akkaad
      .aaaaaa
      ..abeee
      ..aekee
      .aaeeee
      .aaaaaa
      .aabaaa
      .bbb.aa`,
  },
  eagle: {
    inks: { a: "#54392E", b: "#C9C6BC", c: "#F4F1E8", d: "#E8CC6A", f: "#7A5642", k: K },
    paw: "#54392E",
    face: `
      ....ccc
      ...cccc
      ..ccccc
      ..bbccc
      ..ckkcd
      ..ckkcd
      ..ccccd
      ...bccd
      .aafcfc
      aaaffff
      aaaffff
      .aaffff
      ..afccc
      ...dd.c`,
  },
  kangaroo: {
    inks: { a: "#B28865", c: "#EADBC4", d: "#8C5F44", p: "#DE9A94", k: K },
    paw: "#B28865",
    face: `
      ..aa...
      ..apa..
      ..apa..
      ...aaaa
      ...aaaa
      ..akkaa
      ..akkaa
      ...aaac
      ....cck
      ....acc
      ...aacc
      ..aaccc
      ..aaccd
      .ddd.cc`,
  },
  monkey: {
    inks: { c: "#B3A28E", d: "#DE9A94", f: "#DDD2C2", g: "#8F6468", k: K },
    paw: "#B3A28E",
    face: `
      ...cccc
      ..ccccc
      .cccccc
      .ccddcd
      dcddddd
      ddckkdd
      .cdkkdd
      .cddddg
      .cddddd
      ..cdggg
      ..ffddd
      .ccffff
      .ccffff
      ..dd.ff`,
  },
  turtle: {
    inks: { a: "#8FB3A0", b: "#5C4A38", c: "#A07F55", f: "#6C9080", g: "#7FB4D2", h: "#E2F0F5", k: K },
    paw: "#8FB3A0",
    face: `
      .......
      ....bbb
      ..bbccc
      .bccbcc
      .bcbaaa
      bccaaaa
      bcakkaa
      bcakkaa
      bbaaaaa
      .baaaff
      aa.aaaa
      aaa.aaa
      hggghgg
      .gggggg`,
  },
  fox: {
    inks: { K: "#5B4038", f: "#DB9158", c: "#F1E3CC", k: K },
    paw: "#DB9158",
    face: `
      .K.....
      .fK....
      .fff...
      .fcffff
      fffffff
      fffffff
      ffkkfff
      cfkkfff
      ccccfff
      .ccccck
      ...ccck
      ..ffccc
      ..fffcc
      ..KK.ff`,
  },
  koala: {
    inks: { c: "#9BA3B4", d: "#E8D5DA", g: "#D3D6DD", h: "#717A8C", k: K },
    paw: "#9BA3B4",
    face: `
      .ccc...
      cddcccc
      cdddccc
      cddcccc
      .cccccc
      ..ckkcc
      ..ckkck
      ..cccck
      ..cccck
      ...cccc
      ..ccggg
      ..cgggg
      ..ccggg
      ..hhh.c`,
  },
  penguin: {
    inks: { a: "#4A5F86", b: "#E3E1D6", d: "#E2AC74", e: "#38496B", k: K },
    paw: "#38496B",
    face: `
      ....aaa
      ...aaaa
      ..aaaaa
      ..aabba
      ..abbbb
      ..abkbd
      ..abkdd
      ..aabbd
      ..aabbb
      .eabbbb
      .eabbbb
      .eabbbb
      ..aabbb
      ...dd.b`,
  },
  seal: {
    inks: { d: "#8FA9BD", e: "#C3D3DE", f: "#6F8AA0", k: K },
    paw: "#6F8AA0",
    face: `
      ....ddd
      ...dddd
      ..ddddd
      ..ddddd
      ..dkkdd
      ..dkkdd
      ..ddeek
      .f.eeek
      ..feeee
      ..ddeee
      ..dddee
      .ddddee
      fddddee
      ff.dddd`,
  },
  raccoon: {
    inks: { a: "#35363F", b: "#9A9BA1", c: "#D2CDC2", f: "#74757C", k: K, w: "#FFFFFF" },
    paw: "#9A9BA1",
    face: `
      .aa....
      .aba...
      .abbbbb
      .bbbbba
      bbcccba
      bcaaaca
      caawaab
      caaaacb
      .aaaccc
      ..cccck
      ...ccck
      ..ffbbb
      ..ffbbb
      ..aa.bb`,
  },
  capybara: {
    inks: { b: "#CDD35E", a: "#5F8F4E", c: "#A8885E", d: "#75563A", f: "#C4A57A", k: K },
    paw: "#A8885E",
    face: `
      ......a
      .....bb
      .....bb
      .dd.ccc
      .dccccc
      ..ccccc
      ..kkccc
      ..kkccc
      ..ccddd
      ..ccdkd
      ..ccddd
      .ccccdd
      .ccccff
      ..ddd.c`,
  },
  octopus: {
    inks: { a: "#9A86CF", c: "#C9BBEA", e: "#F6F4EC", h: "#7663AE", i: "#7FB4D2", j: "#E2F0F5", k: K },
    paw: "#9A86CF",
    face: `
      ....aaa
      ...acaa
      ..accaa
      ..acaaa
      ..aaaaa
      ..aekaa
      ..aekaa
      ..aaaaa
      .aaaaak
      .aaaaaa
      aahaaha
      a.ahaah
      jiiijii
      .iiiiii`,
  },
  narwhal: {
    inks: { a: "#B8995F", b: "#D8BE8C", c: "#7299BE", e: "#54789B", f: "#BFD3E0", g: "#7FB4D2", h: "#E2F0F5", k: K },
    paw: "#7299BE",
    face: `
      ......b
      ......a
      ......b
      ......a
      ...cccc
      ..ccccc
      .cceccc
      .ckkccc
      .ckkccc
      .cccccc
      .ccffff
      e.cfffk
      hggghgg
      .gggggg`,
  },
};
const SHOULDER = 12;
// As rows of colors, 18 by 17, with its arm held up at the right, whose hand goes a little to the left as it waves.
export function faceOf(look, isUp = true) {
  const { inks, face, paw } = FACES[look],
    half = face.trim().split(/\s+/),
    cells = Array.from({ length: 17 }, () => Array(18).fill(null));
  for (const [i, row] of half.entries())
    for (const [x, letter] of [...row].entries()) {
      if (letter === ".") continue;
      const y = 17 - half.length + i;
      if (!inks[letter]) throw new Error(`${look}: no ink ${letter} in ${row}`);
      cells[y][x + 1] = cells[y][14 - x] = inks[letter];
    }
  // The arm goes up beside its head, from its shoulder.
  const ends = cells.map((row) => row.findLastIndex(Boolean)),
    arm = Math.min(15, Math.max(...ends.slice(6, SHOULDER + 1)) + 1),
    hand = isUp ? arm + 1 : arm;
  for (let x = ends[SHOULDER] + 1; x <= arm; x++) cells[SHOULDER][x] = paw;
  for (let y = 8; y < SHOULDER; y++) cells[y][arm] = cells[y][arm + 1] = paw;
  for (const y of [5, 6, 7]) cells[y][hand] = cells[y][hand + 1] = paw;
  return cells;
}
