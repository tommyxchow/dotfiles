// The large drawings of the animals that are kept as rows, for Home and beside a name (shared/animals.js): the dogs and the cats, each in a few coats (`COATS` in
// shared/agent-animals.js), and those drawn again since. Any other drawing is only its file, and to change one it's best written here as rows first.
// `node herdr-app/draw-sky.mjs` makes a file of each, mods/tc-docs/animal-<look>-<drawing>.svg, and a test fails while those differ from the rows here.
// The same ones as miniatures, for the hills, are in pets.mjs.
//
// A row is a string with a letter for each cell of 2px by the coat's INKS, and a dot for none, from its head down to its feet, 18 by 17 of them. `small` is on
// 14 by 14 cells of 1px. The dogs each have an outline of their own: a golden's square muzzle, open smile, hanging ears and feathered tail, pointed ears and a tail
// curled over its back, and a white collar with a low tail. The cats are one drawing in three colors. A new coat needs its inks, its rows or whose it shares, and its miniature.

const DOG = { k: "#2A2726", p: "#E3A3AE", m: "#8F7350", n: "#8E877D", q: "#5F5854" },
  CAT = { p: "#E3A3AE", u: "#CFC6BA", k: "#2A2726", v: "#A89C8E" },
  GHOST = { w: "#E3E7EE", g: "#B7C0CF", k: "#2A2726" };
export const INKS = {
  dog: { ...DOG, b: "#E2A64C", e: "#A67B3C", l: "#F6DFAE", p: "#E8929A", d: "#7A3B3B" },
  eskimo: { ...DOG, b: "#F4F1EA", e: "#E3DED6", l: "#FFFFFF", g: "#D5CFC8", h: "#CFC9C4" },
  collie: { ...DOG, b: "#454A57", e: "#5C6271", l: "#F4F1EA", h: "#363A45", o: "#E9A94F" },
  cat: { ...CAT, b: "#E8994E", e: "#94683C", l: "#FBF0DF", y: "#7FBF6A", n: "#7A4A2A" },
  blackcat: { ...CAT, b: "#363A46", e: "#444957", l: "#E9E6DF", y: "#E8CF4A", n: "#8A90A0" },
  whitecat: { ...CAT, b: "#F3F0EA", e: "#E8E2D8", l: "#FFFFFF", y: "#5BA7D6", n: "#A39B90" },
  tiger: { k: "#2A2726", o: "#E39A62", s: "#4F3A31", m: "#F0E2C8", p: "#D99A96" },
  wolf: { k: "#2A2726", a: "#5E6977", b: "#97A2B0", d: "#CBD3DB" },
  fox: { K: "#5B4038", e: "#8A5238", f: "#DB9158", c: "#F1E3CC" },
  dolphin: { k: "#2A2726", B: "#4F9DB8", D: "#377A93", C: "#D3E4E9", w: "#7FB4D2", W: "#E2F0F5" },
  zebra: { k: "#2A2726", z: "#4A4744", Z: "#D8D3C5", y: "#6E6A66" },
  seal: { k: "#2A2726", g: "#6F8AA0", h: "#8FA9BD", C: "#D3E4E9" },
};
const ROWS = {
  tiger: {
    stands: `
      .........oo...oo
      .........oososoo
      .........sososos
      .........okoooko
      .........sompmos
      ..oosoosoommmmmo
      .ooosoosooosmmso
      .oosoosoosoosooo
      soosoosoosoosooo
      oossoosoosoooooo
      s.ommmmmmmooooo
      o.oosoo..ooosoo
      s.ooooo..oooooo
      o.ooooo..oooooo
      oommmmm..mmmmmm`,
    small: `
      .....oo...oo
      .....oososoo
      .....sososos
      .....okoooko
      .....sompmos
      .oosoommmmmo
      ooosoosmmmso
      soosoosooooo
      oosoosoosooo
      s.ommmmmoooo
      o.oosoo.ooos
      s.ooooo.oooo
      oommmmm.mmmm`,
    calls: `
      .........oo...oo
      .........oososoo
      .........sososos
      .........okoooko
      .........sompmos
      ..oosoosoommmmmo
      .ooosoosooosmmso
      .oosoosoosoosooo
      soosoosoosoosooo
      oossoosoosoooooo
      s.ommmmmmmooooommm
      o.oosoo..ooosooo
      s.ooooo..oooo
      o.ooooo..oooo
      oommmmm..mmmm`,
    looks: `
      .........oo...oo
      .........oososoo
      .........sososos
      .........koookoo
      .........smpmoos
      ..oosoosommmmoo
      .ooosoosooosmmso
      .oosoosoosoosooo
      soosoosoosoosooo
      oossoosoosoooooo
      s.ommmmmmmooooo
      o.oosoo..ooosoo
      s.ooooo..oooooo
      o.ooooo..oooooo
      oommmmm..mmmmmm`,
    low: `
      ..o
      .ss
      .o
      .s........oo...oo
      ..oosoos..oososoo
      ..ooosoososososos
      ..moosoosookoooko
      ..ooommmmosompmos
      ...ooo.oo.ommmmmo
      ...mmm.mm..smmmsm`,
    creeps: `
      ..o
      .ss
      .o
      .s........oo...oo
      ..oosoos..oososoo
      ..ooosoososososos
      ..moosoosookoooko
      ..ooommmmosompmos
      ..oo.oo...ommmmmo
      .mm..mmm...smmms`,
    "low-left": `
      ...............o
      ...............ss
      ................o
      .oo...oo........s
      .oososoo..soosoo
      .sososososoosooo
      .okoookoosoosoom
      .sompmosommmmooo
      .ommmmmo.oo.ooo
      .msmmms..mm.mmm`,
    "creeps-left": `
      ...............o
      ...............ss
      ................o
      .oo...oo........s
      .oososoo..soosoo
      .sososososoosooo
      .okoookoosoosoom
      .sompmosommmmooo
      .ommmmmo...oo.oo
      ..smmms...mmm..mm`,
    wags: `
      .s
      .oo
      ..s
      ..ooosoos
      ..oosoosoooo...oo
      ..ooosoosooososoo
      ..moosoososososos
      ..ooommmoookoooko
      ...oo.oo.osompmos
      ...oo.oo..ommmmmo
      ...mm.mm...smmmsm`,
    naps: `
      ..........oo...oo
      ..........oososoo
      ...oosoososososos
      ..oosoosooossosso
      .soosoosoosompmos
      .o.moosoosommmmmo
      .sosommmmsosmmms`,
    peeks: `
      ..........oo...oo
      ..........oososoo
      ...oosoososososos
      ..oosoosooossosko
      .soosoosoosompmos
      .o.moosoosommmmmo
      .sosommmmsosmmms`,
    ghost: `
      .........gw...ww
      .........gwwwwww
      .........gwwwwww
      .........gkwwwkw
      .........gwwwwww
      ..gwwwwwwwwwwwww
      .gwwwwwwwwwwwwww
      .gwwwwwwwwwwwwww
      gwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwww
      gwwwgwwwgwwwgwww
      gwwwgwwwgwwwgwww
      .www.www.www.www`,
  },
  wolf: {
    stands: `
      ...........a..a
      ..........aa.aa
      ..........abbbbb
      .........aabkbbbb
      .........aabbddddk
      ........aaabbdddd
      ..aaaaaaaabbddd
      .aaaaaaaaabbddd
      aaabbbbbbbbbddd
      aaabbbbbbbbbbdd
      aa.bbbbbbbbbbd
      ab.bbdddbbbbbb
      bb.bb.bb..bb.bb
      d..dd.dd..dd.dd`,
    calls: `
      ...........a..a
      ..........aa.aa
      ..........abbbbb
      .........aabkbbbb
      .........aabbddddk
      ........aaabbdddd
      ..aaaaaaaabbddd
      .aaaaaaaaabbddd
      aaabbbbbbbbbddd
      aaabbbbbbbbbbdd
      aa.bbbbbbbbbbd
      ab.bbdddbbbbbbbbd
      bb.bb.bb..bb
      d..dd.dd..dd`,
    looks: `
      ...........a..a
      ...........aa.aa
      ..........bbbbba
      .........bbbbkbaa
      ........kddddbbaa
      .........ddddbbaa
      ..aaaaaaaddddbbaa
      .aaaaaaaaadddbba
      aaabbbbbbbbddbb
      aaabbbbbbbbbbdd
      aa.bbbbbbbbbbd
      ab.bbdddbbbbbb
      bb.bb.bb..bb.bb
      d..dd.dd..dd.dd`,
    small: `
      .......a..a
      ......aa.aa
      ......abbbbb
      .....aabkbbbb
      .....aabbddddk
      ....aaabbdddd
      .aaaaaabbddd
      aaaaaaabbddd
      aabbbbbbbddd
      aabbbbbbbbd
      ab.bbddbbbb
      bb.bb.b.bb.b
      d..dd.d.dd.d`,
  },
  fox: {
    stands: `
      ...........e..e
      ..........ff.ff
      ..........ffffff
      ..........ffKfff
      .cc.......fffffffK
      cccf......fccfccc
      ccfff.....fcccc
      cfffff.ffffccc
      fffffeffffffcc
      .fffeffffffff
      ..fffffffffff
      ...ffccccfff
      ...fK.K..fK.K
      ...KK.K..KK.K`,
    calls: `
      ...........e..e
      ..........ff.ff
      ..........ffffff
      ..........ffKfff
      .cc.......fffffffK
      cccf......fccfccc
      ccfff.....fcccc
      cfffff.ffffccc
      fffffeffffffcc
      .fffeffffffff..K
      ..ffffffffffffff
      ...ffccccfff
      ...fK.K..fK
      ...KK.K..KK`,
    looks: `
      ...........e..e
      ...........ff.ff
      ..........ffffff
      ..........fffKff
      .cc.....Kfffffff
      cccf.....cccfccf
      ccfff......ccccf
      cfffff.ffffcccf
      fffffeffffffcc
      .fffeffffffff
      ..fffffffffff
      ...ffccccfff
      ...fK.K..fK.K
      ...KK.K..KK.K`,
    small: `
      .......e..e
      ......ff.ff
      ......ffffff
      ......ffKfff
      .cc...fffffffK
      cccf..fccfccc
      ccfff.fcccc
      cffff.ffccc
      fffffefffcc
      .fffeffffff
      ..fffffffff
      ...ffcccfff
      ...fK.K.fK.K
      ...KK.K.KK.K`,
  },
  dolphin: {
    stands: `
      ..........BBBB
      ......DD.BBBBBB
      .....DDDBBBBkBB
      ....DBBBBBBBBBBBBB
      ...BBBBBBBBBCCCCC
      ..BBBBBBBBCCCCC
      .BBBBBCCCCDDC
      DDBCCC...DDD
      DDD.......D
      D.D
      wWwwwWwwwwWwwwwWww
      .wwwwwwwwwwwwwwww`,
    looks: `
      ....BBBB
      ...BBBBBB.DD
      ...BBkBBBBDDD
      BBBBBBBBBBBBBD
      .CCCCCBBBBBBBBB
      ...CCCCCBBBBBBBB
      .....CDDCCCCBBBBB
      ......DDD...CCCBDD
      .......D.......DDD
      ...............D.D
      wWwwwWwwwwWwwwwWww
      .wwwwwwwwwwwwwwww`,
    small: `
      .........BBB
      ....DD..BBBBB
      ...DDDBBBBkBB
      ..DBBBBBBBBBBB
      .BBBBBBBBCCCC
      .BBBBBCCCCC
      DBBCCCCDDC
      DD......DD
      D.D
      wWwwwWwwwwWwww
      .wwwwwwwwwwww`,
    naps: `
      .......DD
      ......DDD
      ...BBBBBBBBBBB
      ..BBBBBBBBBBBBBB
      DBBBBBBBBBBBDDBBBB
      DD.CCCCCCCCCCCCC
      wWwwwWwwwwWwwwwWww
      .wwwwwwwwwwwwwwww`,
    peeks: `
      .......DD
      ......DDD
      ...BBBBBBBBBBB
      ..BBBBBBBBBBBBBB
      DBBBBBBBBBBBkBBBBB
      DD.CCCCCCCCCCCCC
      wWwwwWwwwwWwwwwWww
      .wwwwwwwwwwwwwwww`,
    ghost: `
      ..........gwww
      ......gw.wwwwww
      .....gwwwwwwkww
      ....gwwwwwwwwwwwww
      ...gwwwwwwwwwwwwww
      ..gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwwww
      gwwwgwwwgwwwgwwwgw
      gwwwgwwwgwwwgwwwgw
      .www.www.www.www.w
      gwgggwggggwggggwgg
      .gggggggggggggggg`,
  },
  zebra: {
    small: `
      ........z.z
      .......zZzZ
      ......zZZZZZ
      ......zZZkZZZ
      ......zzZZZyyy
      ......zZZZZyy
      .ZzZZzZzzZ
      zZzZZzZZZZ
      zZzZZzZZzz
      z.zZZzZZZZ
      ..ZZZZZZZZ
      ..ZZ.Z.Z.ZZ
      ..zz.z.z.zz
      ..ZZ.Z.Z.ZZ`,
  },
  seal: {
    small: `
      ........hhhh
      .......hhhhhh
      .......hhhkhhk
      .......hhhhCCC
      g......hhhhC
      gg.....hhhhh
      .gg...hhhhhC
      ..ghhhhhhhCC
      ..hhhhhhhhCC
      ..hhhhhhhCCC
      ...ggCCCCCgg
      ..........ggg`,
  },
  dog: {
    ghost: `
      ..........wwwww
      .........wwwwwww
      .w.......wwwkwww
      gww......wwwkwwwww
      gwww.....wwwwwwwww
      gwww.....wwwwwwwww
      gwwww....wwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwgwwwgwwwgwwwgw
      .gwgwwwgwwwgwwwgw
      .gw.wwg.wwg.wwg`,
    small: `
      .......bbbb
      ......bbbbbb
      .....eebkbbb
      .....eebbbllkk
      .....eebbblllk
      bb...eebbddd
      bbbbbbbbbllp
      lbbbbbbbbllll
      ll.bbbbbbblll
      .l.bbbbbbbbll
      ...blllbbbbl
      ...bb.b.bb.b
      ...ll.l.ll.l`,
    stands: `
      ..........bbbbb
      .........bbbbbbb
      ........eebbkbbb
      ........eebbbbllkk
      ........eeebbblllk
      ........eeebbdddd
      .bb.....eebbbllpp
      bbbbbbbbbbbbbllll
      lbbbbbbbbbbbbllll
      lll.bbbbbbbbbblll
      .ll.bbbbbbbbbbbll
      ....bllllbbbbbl
      ....bb.bb..bb.bb
      ....bb.bb..bb.bb
      ....ll.ll..ll.ll`,
    calls: `
      ..........bbbbb
      .........bbbbbbb
      ........eebbkbbb
      ........eebbbbllkk
      ........eeebbblllk
      ........eeebbdddd
      .bb.....eebbbllpp
      bbbbbbbbbbbbbllll
      lbbbbbbbbbbbbllll
      lll.bbbbbbbbbblll
      .ll.bbbbbbbbbbbll
      ....bllllbbbbbbbll
      ....bb.bb..bb
      ....bb.bb..bb
      ....ll.ll..ll`,
    looks: `
      .........bbbbb
      ........bbbbbbb
      ........bbbkbbee
      ......kkllbbbbee
      ......klllbbbeee
      .......ddddbbeee
      .bb.....ppllbbee
      bbbbbbbbllllbbbee
      lbbbbbbbllllbbll
      lll.bbbbbbbbbbll
      .ll.bbbbbbbbbbll
      ....bllllbbbbbl
      ....bb.bb..bb.bb
      ....bb.bb..bb.bb
      ....ll.ll..ll.ll`,
    naps: `
      .bb.......bbbbb
      bbbb.....bbbbbbb
      lbbbbbbbeebbeebb
      llbbbbbbeebbbbllkk
      .lbbbbbbeeebbblllk
      .bbbbbbbeeebbllll
      .lbbllbbbeebllllb`,
    peeks: `
      .bb.......bbbbb
      bbbb.....bbbbbbb
      lbbbbbbbeebbkbbb
      llbbbbbbeebbbbllkk
      .lbbbbbbeeebbblllk
      .bbbbbbbeeebbllll
      .lbbllbbbeebllllb`,
    digs: `
      ..bb
      .bbbb
      .lbbbb
      ..llbbbbb
      ...bbbbbbbb
      ...bbbbbbbbbbb
      ...bbbbbbbbbbbbb
      m..bb.lbeebbkbbb
      .m.bb...eebbbbllkk
      m.mbb...eeebbblllk
      ..mbb...eeebbllll
      ...ll..mmeembll
      ......mmmmm.mmmmm`,
    scoops: `
      .bb
      bbbb
      lbbbbb
      .lllbbbbb
      ...bbbbbbbb
      ...bbbbbbbbbbb
      ...bbbbbbbbbbbbb
      m..bb.lbeebbkbbb
      m..bb...eebbbbllkk
      .m.bb.m.eeebbblllk
      m..bb..meeebbllll
      ...ll.mmeem.bll.m
      .....mmmm.mmmmmm`,
  },
  eskimo: {
    ghost: `
      ..........w..w
      ..........ww.ww
      ..........wwwww
      .........wwwwww
      ..w......wwwkwww
      .gw......wwwkwwww
      .gw......wwwwwwww
      .gw......wwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwgwwwgwwwgwwwgw
      .gwgwwwgwwwgwwwgw
      .gw.wwg.wwg.wwg`,
    small: `
      ........b..b
      .......bb.bb
      .bbb...bbbbb
      bbbbb..bbbbb
      bbebbb.bbkbblq
      bebbeb.bbbbll
      .bbbeb.ebbbpp
      ..bbbbbeebbp
      ..bbbbbbbbbb
      ..bbbbbbbbbb
      ..ebbbbbbbbb
      ..bbeb..bbeb
      ..bb.b..bb.b
      ..ll.l..ll.l`,
    stands: `
      ...........b..b
      ..........bb.bb
      ..........bbbbbb
      ..bbbbb..bbbbbbb
      .bbbbbbb.bbbkbbblq
      .bbeeebb.bbbbblll
      .bebbbee.ebbbbpp
      ..bbbbb..eebbbp
      ..bbbbbbbeeebbb
      ..bbbbbbbbbbbbb
      ..bbbbbbbbbbbbb
      ..ebbbbbbbbbbbb
      ..bbebb..bbebb
      ..bb.bb..bb.bb
      ..ll.ll..ll.ll`,
    calls: `
      ...........b..b
      ..........bb.bb
      ..........bbbbbb
      ..bbbbb..bbbbbbb
      .bbbbbbb.bbbkbbblq
      .bbeeebb.bbbbblll
      .bebbbee.ebbbbpp
      ..bbbbb..eebbbp
      ..bbbbbbbeeebbb
      ..bbbbbbbbbbbbb
      ..bbbbbbbbbbbbbl
      ..ebbbbbbbbbbbb
      ..bbebb..bb
      ..bb.bb..bb
      ..ll.ll..ll`,
    looks: `
      ..........b..b
      ..........bb.bb
      ..bbbbb..bbbbbb
      .bbbbbbb.bbbbbbb
      .bbeeebqlbbbkbbb
      .bebbbeelllbbbbb
      ..bbbbb..ppbbbbe
      ..bbbbbbbbpbbbee
      ..bbbbbbbbbbbeee
      ..bbbbbbbbbbbbb
      ..ebbbbbbbbbbbb
      ..bbebb..bbebb
      ..bb.bb..bb.bb
      ..ll.ll..ll.ll`,
    naps: `
      ..bbbbb....b..b
      .bbeeebb..bb.bb
      .bebbbeb..bbbbbb
      ...bbbbbbbbbbbbb
      ..bbbbbbbbbbnnbblq
      .bbbbbbbbbbbbblll
      .bbbbbhhbebbbbll
      .bbbbbbbbeebbbbl`,
    peeks: `
      ..bbbbb....b..b
      .bbeeebb..bb.bb
      .bebbbeb..bbbbbb
      ...bbbbbbbbbbbbb
      ..bbbbbbbbbbkbbblq
      .bbbbbbbbbbbbblll
      .bbbbbhhbebbbbpp
      .bbbbbbbbeebbbpl`,
    digs: `
      ..bbb
      .bbbbb
      .bbebb
      ..bebb
      ...bbbb
      ..bbbbbbb
      ..bbbbbbbbb
      ..bbbbbbbbbb.b
      ..bb.lbbbbbb.bb
      m.bb....bbbbbbbb
      .mbb.....bbkbbbblq
      m.bb.....bbbbblll
      .mll....mmbbbbl
      .......mmmm...mmmm`,
    scoops: `
      .bbb
      bbbbb
      bbebb
      .bebb
      ...bbbb
      ..bbbbbbb
      ..bbbbbbbbb
      ..bbbbbbbbbb.b
      ..bb.lbbbbbb.bb
      m.bb....bbbbbbbb
      ..bb.....bbkbbbblq
      m.bb.....bbbbblll
      ..ll...mmebbbbl
      ......mmmm.mmmm`,
  },
  collie: {
    ghost: `
      ..........w..w
      ..........ww.ww
      ..........wwwww
      .........wwwwww
      ..w......wwwkwww
      .gw......wwwkwwww
      .gw......wwwwwwww
      .gw......wwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwwwwwwwwwwwwwww
      .gwgwwwgwwwgwwwgw
      .gwgwwwgwwwgwwwgw
      .gw.wwg.wwg.wwg`,
    small: `
      .......ee.ee
      .......bbbbb
      .......bbbblb
      .......boblllq
      .......bbblll
      .......lbllpp
      ..bbbblllp
      .bbbbbblllll
      bbbbbbbbllll
      bb.bbbbbbll
      bb.bbe..bblb
      bb.bb...ll.l
      b..bb...ll.l`,
    stands: `
      ..........ee.ee
      ..........bbbbb
      ..........bbbblb
      .........bbboblllq
      .........bbbbblll
      .........lbblllpp
      .........lllllp
      ..bbbbbbblllll
      .bbbbbbbbblll
      bbbbbbbbbblll
      bb.bbbbbbbbll
      bb.bbe.b.bblb
      lb.bb..l.ll.l
      l..ll..l.ll.l`,
    calls: `
      ..........ee.ee
      ..........bbbbb
      ..........bbbblb
      .........bbboblllq
      .........bbbbblll
      .........lbblllpp
      .........lllllp
      ..bbbbbbblllll
      .bbbbbbbbblll
      bbbbbbbbbblll..l
      bb.bbbbbbbbllbb
      bb.bbe.b.bb
      lb.bb..l.ll
      l..ll..l.ll`,
    looks: `
      ..........ee.ee
      ..........bbbbb
      .........blbbbb
      .......qlllbobbb
      ........lllbbbbb
      ........pplllbbl
      ..bbbbbbblplllll
      .bbbbbbbbbllllll
      bbbbbbbbbblll
      bb.bbbbbbbbll
      bb.bbe.b.bblb
      lb.bb..l.ll.l
      l..ll..l.ll.l`,
    naps: `
      ..........ee.ee
      ..........bbbbb
      ...bbbbbb.bbbblb
      ..bbbbbbbbbnnblllq
      .bbbbbbbbbbbbblll
      bbbbbhhbblbbllll
      llbbbbbbblllllll`,
    peeks: `
      ..........ee.ee
      ..........bbbbb
      ...bbbbbb.bbbblb
      ..bbbbbbbbbboblllq
      .bbbbbbbbbbbbblll
      bbbbbhhbblbblllpp
      llbbbbbbblllllpl`,
    digs: `
      .l
      .bb
      .bb
      ..bb
      ...bbbb
      ..bbbbbbb
      ..bbbbbbbbll
      ..bbbbbbbbll
      ..bb.lbbbbee.ee
      m.bb....blbbbbl
      .mbb.....lbobblllq
      m.bb.....lbbbllll
      .mll....mmllllll
      .......mmmm...mmmm`,
    scoops: `
      l
      bb
      bbb
      .bbbbbb
      ..bbbbbbb
      ..bbbbbbbbll
      ..bbbbbbbbll
      ..bb.lbbbbee.ee
      m.bb....blbbbbl
      ..bb.....lbobblllq
      m.bb.....lbbbllll
      ..ll...mmbllllll
      ......mmmm.mmmm`,
  },
  cat: {
    ghost: `
      .w........w...w
      gw........ww.ww
      gw........wwwww
      gw........wwwwwww
      gw........wkwwkww
      gww.......wkwwkww
      gwwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwwww
      gwwwwwwwwwwwwwwww
      gwgwwwgwwwgwwwgww
      gwgwwwgwwwgwwwgww
      gwg.wwg.wwg.wwg.w`,
    small: `
      .b......b...b
      b.......bb.bb
      b.......bbbbb
      b.......bybyb
      bb......bbpbb
      .bb.....lbbb
      ..bbbbbbbbb
      ..bebbebbbb
      ..bbebbebbb
      ..bbbbbbbb
      ..bb.b.b.bb
      ..b..b.b..b
      ..l..l.l..l`,
    calls: `
      .b........b...b
      b.........bb.bb
      b.........bpbpb
      b.........bbbbbb
      bb........bybbyb
      .bb.......bbbpbb
      ..bbbbbbbbbblb
      ...bbbbbbbbbb
      ...bebbebbebb..l
      ...bebbebbebbbb
      ...bb.b..b.b
      ...bb.b..b
      ...ll.l..l`,
    looks: `
      .b...........b...b
      b............bb.bb
      b............bpbpb
      b...........bbbbbb
      bb..........bybbyb
      .bb.........bbpbbb
      ..bbbbbbbbbbllb
      ...bbbbbbbbbb
      ...bebbebbebb
      ...bebbebbebb
      ...bb.b..b.bb
      ...bb.b..b.bb
      ...ll.l..l.ll`,
    naps: `
      ...........b...b
      ...........bb.bb
      ....bbbbb..bbbbb
      ..bbbbbbbbbbbbbb
      .bbebbebbbbnnbnnb
      .bbebbebbbbbbpbbl
      bbbbbbbbbbeblllb
      bbeeeeeeeeebblll
      .bbbbebbebbblll`,
    peeks: `
      ...........b...b
      ...........bb.bb
      ....bbbbb..bbbbb
      ..bbbbbbbbbbbbbb
      .bbebbebbbbybbyb
      .bbebbebbbbbbpbbl
      bbbbbbbbbbeblllb
      bbeeeeeeeeebblll
      .bbbbebbebbblll`,
    stalks: `
      b
      bb
      .b
      .bb.....b...b
      ..b.....bb.bb
      ..bbbb..bpbpb
      .bbbbbb.bbbbbb
      .bbebbebbybbyb
      .bbbbbbbbbbpbbl
      .bbb.bbbbbbllb..uv
      .ll..lll.lll...kuu`,
    stands: `
      .b........b...b
      b.........bb.bb
      b.........bpbpb
      b.........bbbbbb
      bb........bybbyb
      .bb.......bbbpbb
      ..bbbbbbbbbblb
      ...bbbbbbbbbb
      ...bebbebbebb
      ...bebbebbebb
      ...bb.b..b.bb
      ...bb.b..b.bb
      ...ll.l..l.ll`,
    wiggles: `
      ..b
      .bb
      .b
      .bbbbb..b...b
      .bbbbbb.bb.bb
      .bbebbebbpbpb
      ..bbbbbbbbbbbb
      ..bb.bebbybbyb
      ..bb.bbbbbbpbbl
      ..bb..bbbbbllb..uv
      ..ll..ll.lll...kuu`,
  },
};
const rowsFor = (look) => ROWS[look] ?? ROWS.cat;

// `rows` as a drawing: a path for each color, over a thin dark edge around all of it, but for under its feet.
function svgOf(rows, ink, small) {
  const cell = small ? 1 : 2,
    [wide, tall] = small ? [14, 14] : [18, 17],
    margin = cell,
    top = tall - rows.length,
    at = (x, y) => rows[Math.floor(y / cell) - top]?.[Math.floor(x / cell)] ?? ".",
    isOn = (x, y) => at(x, y) !== ".",
    // As boxes, each as tall as the same stretch goes on from line to line.
    runs = (is) => {
      const open = new Map(),
        boxes = [];
      for (let y = -margin; y < cell * tall + (small ? margin : 0); y++) {
        const seen = new Set();
        for (let x = -margin; x < cell * wide + margin; x++) {
          const from = x;
          while (x < cell * wide + margin && is(x, y)) x++;
          if (x === from) continue;
          const key = `${from} ${x}`;
          seen.add(key);
          if (open.has(key)) open.get(key).to = y + 1;
          else open.set(key, { from, y, x, to: y + 1 }) && boxes.push(open.get(key));
        }
        for (const key of open.keys()) if (!seen.has(key)) open.delete(key);
      }
      return boxes.map(({ from, y, x, to }) => `M${from} ${y}H${x}V${to}H${from}z`).join("");
    },
    edge = runs((x, y) => !isOn(x, y) && (isOn(x - 1, y) || isOn(x + 1, y) || isOn(x, y - 1) || isOn(x, y + 1))),
    letters = [...new Set(rows.join("").replaceAll(".", ""))];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${cell * wide + 2 * margin}" height="${cell * tall + (small ? 2 : 1) * margin}" viewBox="${-margin} ${-margin} ${cell * wide + 2 * margin} ${cell * tall + (small ? 2 : 1) * margin}"><path opacity=".45" fill="#1d211c" d="${edge}"/>${letters
    .map((letter) => `<path fill="${ink[letter]}" d="${runs((x, y) => at(x, y) === letter)}"/>`)
    .join("")}</svg>\n`;
}
// All the files that come of it, by name.
export const rowFiles = () =>
  Object.keys(INKS).flatMap((look) =>
    Object.entries(rowsFor(look)).map(([pose, text]) => ({
      name: `animal-${look}-${pose === "small" ? 14 : pose}.svg`,
      its: svgOf(text.trim().split(/\s+/), pose === "ghost" ? GHOST : INKS[look], pose === "small"),
    })),
  );
