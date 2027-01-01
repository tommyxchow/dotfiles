// How an animal waits, rests and sleeps, for those whose standing drawing can't be bent into it (animal-states.mjs): the ones that stand upright and the ones in the
// water. Each is rows of letters in `inks`, down to its feet or its water, with the middle of its head and the row that starts in, for a day's hat. In `naps` a closed eye
// is a z, and the same with a k there is how it `peeks`.
//
// The outline alone has to say which it is, in gray and as small as in the agents list: one that waits is tall, one that's done is low with its head up, and one
// asleep is the lowest of all, with its head down.
export const RESTING = {
  zebra: {
    inks: { e: "#4A4744", b: "#D8D3C5", d: "#6E6A66", z: "#77746C", k: "#2A2726" },
    naps: {
      head: [13, 12],
      rows: `
        ..ebebebe.........
        .ebebebebeb.e.e...
        .ebebebebebebbb...
        eebebebebebbbzzbb.
        e.bebebebebbbbbbdd
        e.bbeebbbeb.bbbbdd`,
    },
  },
  giraffe: {
    inks: { c: "#E2C28C", b: "#8C6440", a: "#6B4630", f: "#CDA36C", z: "#7C6B4D", k: "#2A2726" },
    naps: {
      head: [15, 12],
      rows: `
        ..ccbbcc......a.a.
        .cbbccbbcc....c.c.
        .cbbccbbccbbccccc.
        .ccccbbccccbbczzcc
        bccccccbbccccccfff
        .aacccccaa....cfff`,
    },
  },
  // It comes down on a branch, in any of them.
  eagle: {
    inks: {
      ...{ a: "#C9C6BC", b: "#F4F1E8", c: "#E8CC6A", k: "#2A2726", z: "#8E8A84", e: "#7A5642", f: "#54392E" },
      ...{ h: "#A08A6C", H: "#7D6A50", g: "#78B070" },
    },
    sits: {
      head: [11.5, 1],
      rows: `
        .........abbbb....
        ........abbbbbb...
        ........abbbbccc..
        ........abbkbcccc.
        ........abbbbbccc.
        .......aabbbbb.c..
        ......eaabbbbb....
        .....feeebebee....
        ....fffeeeeeee....
        ...ffffeeeeeee....
        ..fffffeeeeeee....
        ..ffff.eeeeee.....
        .bbff..eee.ee...h.
        bbbb....cc.cc..hh.
        bbb..hhhcchcchhhh.
        hhhhhhhhHHHH..gg..`,
    },
    rests: {
      head: [11, 6],
      rows: `
        .........abbb.....
        ........abbbbb....
        ........abbkbcc...
        ........abbbbccc..
        ....eeeeebbbb.c...
        ..ffeeeeeebbee....
        .fffeeeeeeeeee....
        bfffffeeeeeeee..h.
        bbbffffeeeeee..hh.
        .b...hhhcchcchhhh.
        hhhhhhhhHHHH..gg..`,
    },
    naps: {
      head: [13, 11],
      rows: `
        ....eeeeee........
        ..eeeffeeeebbbb...
        .eeffffeeebbbbbb..
        ffffffeeeebbzzbb..
        bbfffeeeeeebbbbcc.
        bb...hhhhhhhhhhchh
        hhhhhhhhHHHH..gg..`,
    },
  },
  penguin: {
    inks: { a: "#4A5F86", b: "#E3E1D6", k: "#1F2430", z: "#8B93A3", o: "#E2AC74", e: "#38496B" },
    rests: {
      head: [12.5, 9],
      rows: `
        ..........aaaaa...
        ..........aabbba..
        ..........aabkboo.
        ...aaaaaaaaabbbo..
        .aaaaaaaaaaabbb...
        eaaaeeeeeaabbbb...
        .aabbeeeebbbbbb...
        oo.bbbbbbbbbbb....`,
    },
    naps: {
      head: [13, 11],
      rows: `
        ...........aaaa...
        ....aaaaaaaaaaaa..
        ..aaaaaaaaaaabbb..
        eaaaeeeeeaaabzbb..
        .aabbeeeebbabbbboo
        oo.bbbbbbbbbbbbb..`,
    },
  },
  koala: {
    inks: { a: "#9BA3B4", p: "#E8D5DA", k: "#2A2726", z: "#6C7384", l: "#D3D6DD", e: "#717A8C" },
    rests: {
      head: [11, 8],
      rows: `
        .......aa....aa...
        ......appa..appa..
        ......appaaaappa..
        ..aaaa.aaaaaaaa...
        .aaaaaaakakkaka...
        .aaaaaaaaakkaaa...
        aaaaaaaaaaaaaaa...
        aaaaaaaaallllaa...
        aaeaaaeaallllaaa..
        .eee.eee.eee.eee..`,
    },
    naps: {
      head: [11, 11],
      rows: `
        .......aa....aa...
        ..aaaaappaaaappa..
        .aaaaaappaaaappa..
        aaaaaaaazakkaza...
        aaaaaaaaaakkaaa...
        aaaeaaaaaaaaaaa...
        .eeeeaaeee.eee....`,
    },
  },
  kangaroo: {
    inks: { a: "#B28865", k: "#2A2726", z: "#6B4632", c: "#EADBC4", e: "#8C5F44" },
    rests: {
      head: [12.5, 6],
      rows: `
        ..........a..a....
        ..........aa.aa...
        ...........aaaa...
        ...........aakaa..
        ...........aaaaak.
        ..........aaaccc..
        .....aaaaaaaa.....
        ...aaaaaaaaaa.....
        ..aaaeeaaaaacc....
        .eaaaaeaaaaccc....
        eeeaaaaeeacc.aa...
        eeeeeeaaaaaa.aaa..`,
    },
    naps: {
      head: [13, 12],
      rows: `
        ....aaaaaa........
        ..aaaaaaaaaaa.....
        .aaaaeeaaaaeeaa...
        .aaaaaaeaaaaaaaa..
        eaaaaaaeaaaazzaaa.
        eeeaaaeeccaaaacck.
        .eeeeeeeeeaa.cc...`,
    },
  },
  monkey: {
    inks: { a: "#B3A28E", b: "#DE9A94", k: "#2A2726", z: "#7E4A48", l: "#DDD2C2", m: "#8F6468", f: "#8C7B69" },
    rests: {
      head: [12, 7],
      rows: `
        .........aaaaaa...
        ........aaaaaaaa..
        ........abbaabba..
        .......babbbbbba..
        ..aaaa.babkbbkba..
        .aaaaaaaabbbbbba..
        aaaaaaaaallbmmbl..
        aaaafaaaaallbbl...
        faaafaaaaaalllaa..
        fbbbaabbb.aa.bbb..`,
    },
    naps: {
      head: [12, 11],
      rows: `
        ....aaaa..........
        ..aaaaaaaaaaaa....
        .aaaaaaaaaaaaaaa..
        .aaaafaaaabbabba..
        faaaafaaabzzbzzb..
        faaaafaaaabbbbba..
        .fbbbaaabbllbmml..`,
    },
  },
  octopus: {
    inks: {
      a: "#9A86CF",
      h: "#C9BBEA",
      c: "#F6F4EC",
      k: "#2A2726",
      z: "#5E4E92",
      e: "#7663AE",
      w: "#7FB4D2",
      W: "#E2F0F5",
    },
    rests: {
      head: [9, 8],
      rows: `
        .....aaaaaaaa.....
        ....ahhaaaaaaa....
        ....ahaaaaaaaa....
        a...aackaackaa...a
        aa.aaackaackaaa.aa
        .aaaaaaaaaaaaaaaa.
        ..aaeaaeaaeaaeaa..
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
    naps: {
      head: [9, 11],
      rows: `
        .....aaaaaaaa.....
        ...aahhaaaaaaaa...
        ..aaazzaaaazzaaa..
        ..aaaaaaaaaaaaaa..
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
  },
  turtle: {
    inks: {
      a: "#5C4A38",
      b: "#A07F55",
      c: "#8FB3A0",
      k: "#2A2726",
      z: "#4F6E60",
      l: "#D9DCC0",
      d: "#6C9080",
      w: "#7FB4D2",
      W: "#E2F0F5",
    },
    sits: {
      head: [15.5, 3],
      rows: `
        ..............ccc.
        .............ccccc
        .............cckcc
        .............ccccl
        .....aaaaaa..ccc..
        ...aabbabbaaa.ccc.
        ..abbbbaabbbbaccc.
        ..abbbabbabbaaccc.
        .aaaaabbbbbaaaccc.
        .abbaabbbaabbaacc.
        caaaaaaaaacccccc..
        dd.lllllccccccc...
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
    naps: {
      head: [9, 9],
      rows: `
        .....aaaaaaa......
        ...aabbabbabaa....
        ..aabbbaabbbabba..
        ..abbaabbbaabbbaac
        ..aaaaaaaaaaaaaazc
        ....llllllllll.cc.
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
  },
  whale: {
    inks: {
      a: "#33507F",
      b: "#4568A0",
      k: "#2A2726",
      n: "#1F3358",
      z: "#1F3358",
      l: "#CBD8E4",
      w: "#7FB4D2",
      W: "#E2F0F5",
    },
    sits: {
      head: [9.5, 3],
      rows: `
        .......bbbbb......
        ......bbbbbbbb....
        .....bbbbbbbbbb...
        .....bbbbbkbbll...
        .....bbbbbbbbll...
        .....bbbbbbblll...
        .....bbbbbbblll...
        .....bbbbbbblll...
        a..a.bbbbbbblllaa.
        aaaa.bbbbbbbllaaa.
        .aa..bbbbbbbllaa..
        .aa..bbbbbbbll....
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
    naps: {
      head: [9, 11],
      rows: `
        ......bbbbbb......
        ...bbbbbbbbbbbb...
        .bbbbbbbbbbbbnzbb.
        bbbbbbbbbbbbbbbbbb
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
  },
  dolphin: {
    inks: { B: "#4F9DB8", D: "#377A93", k: "#2A2726", z: "#1E5468", C: "#D3E4E9", w: "#7FB4D2", W: "#E2F0F5" },
    sits: {
      head: [10, 2],
      rows: `
        ........BBBB......
        .......BBBBBB.....
        .......BBBkBB.....
        ......BBBBBBBBBB..
        ......BBBBBBCCC...
        ......BBBBBCCC....
        ....D.BBBBBCC.....
        ...DDDBBBBBCC.....
        ..DDDDBBBBBCC.DD..
        ...DDDBBBBBCCDDD..
        ......BBBBBCCDD...
        ......BBBBBCC.....
        .......BBBBCC.....
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
    rests: {
      head: [12, 8],
      rows: `
        ......DD...BBB....
        .....DDD.BBBBBB...
        ....BBBBBBBBkBB...
        ..BBBBBBBBBBBBBBBB
        .BBBBBBBBBBBCCCC..
        DBBBBBBBBBCCCC....
        DD.CCCCCCCC.......
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
    naps: {
      head: [11, 12],
      rows: `
        ......DD..........
        .....DDDBBBBB.....
        ..BBBBBBBBBBBBBB..
        BBBBBBBBBBBBzzBBBB
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
  },
  narwhal: {
    inks: {
      h: "#B8995F",
      t: "#D8BE8C",
      b: "#7299BE",
      d: "#54789B",
      k: "#2A2726",
      z: "#2F4C68",
      l: "#BFD3E0",
      w: "#7FB4D2",
      W: "#E2F0F5",
    },
    sits: {
      head: [9, 4],
      rows: `
        ........h.........
        ........t.........
        ........h.........
        .......bbbb.......
        ......bbbbbb......
        ......bbbkbb......
        .....bbbbbbll.....
        .....bdbbbbll.....
        .....bbbbbbll.....
        .....bbbdbbll.....
        d..d.bbbbbbll.dd..
        dddd.bdbbbbllddd..
        .dd..bbbbbbll.....
        .dd..bbbbbbll.....
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
    naps: {
      head: [8, 11],
      rows: `
        .....bbbbb........
        ..bbbbdbbbbbb.....
        .bbdbbbbbbbbbbthth
        .bbbbbbdbbbzzbb...
        wWwwwWwwwwWwwwwWww
        .wwwwwwwwwwwwwwww.`,
    },
  },
  seal: {
    inks: { a: "#8FA9BD", k: "#2A2726", z: "#4D6579", d: "#6F8AA0", c: "#F2F0E5", l: "#C3D3DE" },
    rests: {
      head: [14, 10],
      rows: `
        ............aaaa..
        ...........aaaaaa.
        ......aaaaaakaaaak
        ...daaaadaaaaaaccc
        d.aaadaaaaaaaaacll
        ddaaaaaadaaaaaall.
        .ddlllllllddddll..`,
    },
    naps: {
      head: [14, 13],
      rows: `
        .....aaaaaaaaaaa..
        d..aaadaaaaaazzaak
        ddaaaaaaadaaaacccc
        .ddllllllllll.ll..`,
    },
  },
};
