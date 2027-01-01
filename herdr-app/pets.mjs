// The hills' miniatures: every agent's animal and HQ's dragon, drawn anew for the land at the sidebar's bottom, in its own blocks of 2px. The large ones
// (shared/animals.js) made smaller would be a smudge. `node herdr-app/draw-sky.mjs` makes a sheet of each, mods/tc-side/hills-<animal>.svg, and
// shared/hills-pets.js says what's where in one.
//
// A row is a string, a letter for each cell by the animal's `ink` or PROPS, and a dot for none, from its head down to its feet. `near` is one in the row at the
// front, `far` one up the hills. Of its poses it `lies`, `faces` you, and `works` in one or two drawings, all drawn here. `stride` is its legs in the
// middle of a step (one without goes on its belly, or under), and the rest are made of those (`posesOf`). To change one, change its rows and make the sheets again. A test fails while they differ.
export const PETS = {
  tiger: {
    ink: { o: "#E39A62", s: "#3B2C27", c: "#F0E2C8", p: "#D99A96", k: "#2A2726" },
    near: {
      stands: `
        ......oo.oo
        s.....ososo
        o.....kosok
        s.....ccpcc
        .soososcccs
        .osoosoooo.
        .osoosoooo.
        .occcccoo..
        .oo.o.oo.o.
        .cc.c.cc.c.`,
      stride: `
        ..oo..oo...
        ..cc..cc...`,
      lies: `
        ......oo.oo
        ......ososo
        .osooskosok
        sosoosccpcc
        oosoosscccs
        .cccccooccc`,
      faces: `
        .oo....oo.
        .oosoosoo.
        .ososssoso
        .okooooko.
        sooccccoos
        .occppcco.
        s.occcco.s
        .oosccsoo.
        .occ..cco.`,
      works: `
        s......oo.oo
        o......ososo
        .osoosokosok
        .osoosoccpcc
        .osoosoococo
        .ccc..cccc..`,
      "works-b": `
        .......oo.oo
        so.....ososo
        .osoosokosok
        .osoosoccpcc
        .osoosoococo
        ..ccc..cccc.`,
    },
    far: {
      stands: `
        s...oo.oo
        o...ososo
        s...kosok
        .sosccpcc
        .ososooo.
        .ccccoo..
        .o.o.o.o.`,
      stride: `
        ..o..o...`,
      lies: `
        ....oo.oo
        ....ososo
        sosokosok
        ososccpcc`,
      faces: `
        oo...oo
        ososoos
        okoooko
        .ccpcc.
        .occco.
        .o...o.`,
      works: `
        s...oo.oo
        o...ososo
        .osokosok
        .osoccpcc
        .c...c...`,
      "works-b": `
        ....oo.oo
        so..ososo
        .osokosok
        .osoccpcc
        ..c...c..`,
    },
  },
  lion: {
    ink: { t: "#D9B27C", m: "#8A4F2C", d: "#6B3B22", c: "#F0E0C2", k: "#2A2726" },
    near: {
      stands: `
        .....mmmm.
        m...mmttmm
        t...mtktkm
        .t..mmtccm
        .tttmmmmm.
        .ttttdmm..
        .tt.t.tt..
        .t..t.t...`,
      stride: `
        ..tt..tt..
        ..t....t..`,
      lies: `
        ......mmmm.
        .....mmttmm
        t....mtktkm
        ttttmmttccm
        .tttttmmmm.
        ..ttt.ttt..`,
      faces: `
        ..mmmmmm..
        .mmttttmm.
        .mtkttktm.
        .mttcctt.m
        .mmckkcmm.
        ..mmmmmm..
        ..tttttt..
        ..tt..tt..`,
      works: `
        ....mmmmmm...
        m...mmttmm.V.
        t..mmtkttm..V
        .t.mmttckk..V
        .tttmmtckk..V
        .ttttdmmc..V.
        .tt.t.tt.....
        .t..t.t......`,
      "works-b": `
        ...mmmmmm....
        m..mmmttmmm..
        t..mmtkttmm..
        .t.mmttckkm..
        .tttmmtckk...
        .ttttdmmc....
        .tt.t.tt.....
        .t..t.t......`,
    },
    far: {
      stands: `
        ...mmmm.
        m.mmttkm
        t.mmtccm
        .tttmmm.
        .tttt...
        .t..t...`,
      stride: `
        ..t.t..`,
      lies: `
        ...mmm.
        ..mmtkm
        ttmmttm
        .ttmmtt`,
      faces: `
        .mmmmmm.
        .mmttmm.
        .mkttkm.
        .mmccmm.
        ..t..t..`,
      works: `
        ...mmmm..
        m.mmttkmV
        t.mmtkk..
        .tttmmm.V
        .tttt....
        .t..t....`,
      "works-b": `
        ...mmmmm.
        m.mmttkmm
        t.mmtkk..
        .tttmmm..
        .tttt....
        .t..t....`,
    },
  },
  elephant: {
    ink: { e: "#93A7C6", d: "#6C83A8", p: "#C9A9B4", w: "#F4EFE0", k: "#2A2726" },
    near: {
      stands: `
        ..eeeee....
        .eeeeeeee..
        eeeeedpeke.
        eeeeedpeeee
        eeeeeddew.e
        eeeeeeee..e
        eee.e.ee.ee
        dd..d.dd...`,
      stride: `
        .ee.ee.ee.e
        .dd..d.dd..`,
      lies: `
        ..eeeee....
        .eeeeeeee..
        eeeeedpeke.
        eeeeedpeeee
        eeeeeddewee
        .eeeeeeee.e`,
      faces: `
        ....eeee....
        .ddeeeeeedd.
        ddpekeekepdd
        ddpeeeeeepdd
        .d.eeeeee.d.
        ...eweewe...
        ...eeeeee...
        ...dd.edd...`,
      works: `
        ...W..V..W..
        .V...W...ee.
        ..eeeee...e.
        .eeeeeeee.e.
        eeeeedpekee.
        eeeeedpeee..
        eeeeeddew...
        eeeeeeee....
        eee.e.ee....
        dd..d.dd....`,
      "works-b": `
        ....V..W....
        ..W....V.ee.
        ..eeeee...e.
        .eeeeeeee.e.
        eeeeedpekee.
        eeeeedpeee..
        eeeeeddew...
        eeeeeeee....
        eee.e.ee....
        dd..d.dd....`,
    },
    far: {
      stands: `
        .eeeee..
        eeedeke.
        eeeddeee
        eeeee.we
        dd.dd..e`,
      stride: `
        .dd.dd.e`,
      lies: `
        .eeeee..
        eeedeke.
        eeeddeee
        .eeeewee`,
      faces: `
        ..eeeee.
        deeeeeed
        dekeeked
        ..eeee..
        ..deed..`,
      works: `
        .W..V.W.
        .eeeee.e
        eeedekee
        eeeddee.
        eeeee.w.
        dd.dd...`,
      "works-b": `
        ...W.V..
        Veeeee.e
        eeedekee
        eeeddee.
        eeeee.w.
        dd.dd...`,
    },
  },
  giraffe: {
    ink: { y: "#E2C28C", b: "#8C6440", h: "#6B4630", k: "#2A2726" },
    near: {
      stands: `
        ......h.h.
        ......yyy.
        .....bykyy
        .....byyy.
        .....bb...
        .....yy...
        .ybyyyb...
        yybbyby...
        .y.y.yy...
        .y.y.y.y..
        .h.h.h.h..`,
      stride: `
        ..yy..yy..
        ..y.y.y.y.
        ..h.h.h.h.`,
      lies: `
        ......h.h.
        ......yyy.
        .....bykyy
        .....byyy.
        .....yy...
        .ybyybyb..
        ybyybyyy..
        hyybyyhh..`,
      faces: `
        ...h..h...
        .y.yyyy.y.
        ..ykyyky..
        ...yyyy...
        ...bbbb...
        ....yb....
        ....by....
        ....yb....
        ...ybyy...
        ...yyby...
        ...y..y...
        ...h..h...`,
      works: `
        ...........GG
        ......h.h.GGG
        ......yyy.GGG
        .....bykyyGG.
        .....byyy..T.
        .....bb....T.
        .....yy....T.
        .ybyyyb....T.
        yybbyby....T.
        .y.y.yy....T.
        .y.y.y.y...T.
        .h.h.h.h..TT.`,
      "works-b": `
        ...........GG
        ..........GGG
        ......h.h.GGG
        ......yyy..G.
        .....bykyG.T.
        .....byyy..T.
        .....yy....T.
        .ybyyyb....T.
        yybbyby....T.
        .y.y.yy....T.
        .y.y.y.y...T.
        .h.h.h.h..TT.`,
    },
    far: {
      stands: `
        ....h.h.
        ....yyk.
        ....yyyy
        ....by..
        ....yb..
        ybyyby..
        .ybyyy..
        .y..y...
        .h..h...`,
      stride: `
        ..yy..
        ..hh..`,
      lies: `
        ....h.
        ....yk
        ....by
        ybyby.
        yybyh.`,
      faces: `
        ..h..h..
        ..yyyy..
        ..kyyk..
        ...bb...
        ...yy...
        ...by...
        ..yyyy..
        ..h..h..`,
      works: `
        ....h.GG
        ....ykGG
        ....by.T
        ....y..T
        ybyyb..T
        .ybyy..T
        .y..y..T
        .h..h..T`,
      "works-b": `
        ......GG
        ....h.GG
        ....yk.T
        ....by.T
        ybyyb..T
        .ybyy..T
        .y..y..T
        .h..h..T`,
    },
  },
  panda: {
    ink: { w: "#F4F2E8", g: "#4A4E5A", k: "#1F2126", s: "#D9D8CE" },
    near: {
      stands: `
        .....gg..gg
        .....wwwww.
        .sswwwgwgw.
        wwwwwwgwgw.
        wwwwggwkww.
        swwwgggww..
        ggg.ggg....
        gg...gg....`,
      stride: `
        .ggg.ggg...
        ..gg..gg...`,
      lies: `
        .....gg..gg
        .sww.wwwww.
        swwwwwgwgw.
        wwwwwwgwgw.
        wwwggwwkww.
        ggggg.gggg.`,
      faces: `
        .gg....gg.
        .gwwwwwwg.
        .wwwwwwww.
        .wggwwggw.
        .wgkwwkgw.
        .wwwkkwww.
        ..gswwsg..
        ..gg..gg..`,
      works: `
        ..gg..gg...
        ..wwwwww..G
        ..wgwwgw.GG
        ..wwkkwwGG.
        .gwwwwwgG..
        .gggwwggg..
        .wwwwwwww..
        ggg....ggg.`,
      "works-b": `
        ..gg..gg...
        ..wwwwww...
        ..wgwwgw...
        ..wwkkGGGGG
        .gwwwwwggG.
        .gggwwggg..
        .wwwwwwww..
        ggg....ggg.`,
    },
    far: {
      stands: `
        ...gg.gg
        ...wwwww
        .wwwgwgw
        wwwwwkww
        wwwggww.
        gg.gg...`,
      stride: `
        .gg.gg..`,
      lies: `
        ...gg.gg
        ...wwwww
        .wwwgwgw
        wwwwwkww
        ggggwwgg`,
      faces: `
        .gg..gg.
        .wwwwww.
        .wgwwgw.
        .wwkkww.
        ..gg.gg.`,
      works: `
        ..g..g..
        ..wwww.G
        ..gwwgGG
        .wwkkwG.
        .gwwwwg.
        .gg..gg.`,
      "works-b": `
        ..g..g..
        ..wwww..
        ..gwwg..
        .wwkGGGG
        .gwwwwg.
        .gg..gg.`,
    },
  },
  bear: {
    ink: { b: "#7A5340", d: "#573A2C", n: "#CDA880", k: "#2A2726" },
    near: {
      stands: `
        ......bb.bb
        ..bbbbbbbb.
        .bbbbbbbkbn
        bbbbbbbbbnk
        bbbbbbbbnn.
        bbbbbbbbb..
        bbb.b.bb...
        dd..d.dd...`,
      stride: `
        .bbb..bbb..
        ..dd..dd...`,
      lies: `
        ......bb.bb
        ..bbbbbbbb.
        .bbbbbbbkbn
        bbbbbbbbbnk
        bbbbbbbbnn.
        ddbbbbddd..`,
      faces: `
        .bb....bb.
        bndb..bdnb
        bbbbbbbbbb
        .bkbbbbkb.
        .bbnkknbb.
        .bbnnnnbb.
        bbbbnnbbbb
        bdbbbbbbdb
        bdbbbbbbdb
        .ddd..ddd.`,
      works: `
        TT.........
        TT..bb..bb.
        TT..bbbbbb.
        TT.bbkbbkb.
        TTbbbbnnbb.
        TTbbbbnkbb.
        TTbbbbbbb..
        TTbbnnnbbb.
        TTbbnnnbb..
        TT.bbbbbb..
        TT.dd..dd..`,
      "works-b": `
        TT..bb..bb.
        TT..bbbbbb.
        TT.bbkbbkb.
        TTbbbbnnbb.
        TTbbbbnkbb.
        TTbbbbbbb..
        TTbbnnnbbb.
        TTbbnnnbb..
        TTbbbbbbb..
        TT.bbbbbb..
        TT.dd..dd..`,
    },
    far: {
      stands: `
        ....b.b.
        .bb.bbb.
        bbbbbkbb
        bbbbbbnk
        bbbbbnn.
        dd..dd..`,
      stride: `
        .dd.dd..`,
      lies: `
        ....b.b.
        .bbbbbb.
        bbbbbkbb
        bbbbbbnk
        dbbbddnn`,
      faces: `
        .bb..bb.
        .bbbbbb.
        .bkbbkb.
        .bbnnbb.
        ..d..d..`,
      works: `
        T.......
        T.b..b..
        T.bbbb..
        Tbbkbkn.
        Tbbbnb..
        Tbbbbb..
        T.d..d..`,
      "works-b": `
        T.b..b..
        T.bbbb..
        Tbbkbkn.
        Tbbbnb..
        Tbbbbb..
        T.bbbb..
        T.d..d..`,
    },
  },
  wolf: {
    ink: { g: "#97A2B0", d: "#5E6977", l: "#DCE2E8", k: "#2A2726" },
    near: {
      stands: `
        ......d.d..
        ......ggg..
        d.....gkgll
        dd...dgglk.
        .dddddggl..
        ..gggggll..
        ..g.g.g.g..
        ..l.l.l.l..`,
      stride: `
        ...gg.gg..
        ...ll.ll..`,
      lies: `
        ......d..d
        ......gggg
        ..dddgkgkg
        .dggggglll
        ddgggglkk.
        .dddllll..`,
      faces: `
        .d......d.
        .dd....dd.
        .dggggggd.
        .dgkggkgd.
        .gllggllg.
        ..glkklg..
        ..dgllgd..
        ..ll..ll..`,
      works: `
        ........l...
        .......gl.V.
        ......ggg..V
        .....dkgg..V
        .....dgl..V.
        ....dggl....
        d..dgggl....
        dddggg.gg...
        .dddgg.ll...`,
      "works-b": `
        ......d.....
        .....dggl...
        .....dkgggl.
        .....dggl...
        .....dgl....
        ....dggl....
        d..dgggl....
        dddggg.gg...
        .dddgg.ll...`,
    },
    far: {
      stands: `
        ...d.d...
        ...ggg...
        d..gkgllk
        ddddggl..
        .dggll...
        .g..g....
        .l..l....`,
      stride: `
        ..gg.....
        ..ll.....`,
      lies: `
        ...d.d...
        ...ggg...
        .ddgkgllk
        ddddgglll`,
      faces: `
        .d....d.
        .gggggg.
        .gkggkg.
        ..lkkl..
        ..l..l..`,
      works: `
        .....l..
        ....gg.V
        ...dkg.V
        ...dgl..
        d.dgl...
        ddggg...
        .dgg.l..`,
      "works-b": `
        ...d....
        ...dggl.
        ...dkg..
        ...dgl..
        d.dgl...
        ddggg...
        .dgg.l..`,
    },
  },
  gorilla: {
    ink: { g: "#6E7382", d: "#525663", s: "#878D9B", f: "#A08C84", k: "#1A1B20" },
    near: {
      stands: `
        .....dddd.
        ....ggggg.
        .sssggkfkf
        sssgggffff
        sssgggggg.
        sssggggg..
        gggg.gg...
        dd...dgg..`,
      stride: `
        .gggg.gg..
        ..dd.dgg..`,
      lies: `
        .....dddd.
        .ssssgggg.
        sssssgkfkf
        ssssggffff
        ssggggggg.
        dddgg.ddd.`,
      faces: `
        ...dddd...
        ..gggggg..
        ..gkffkg..
        ..gffffg..
        .gggkkggg.
        ggfffffggg
        gg.ffff.gg
        dd.gggg.dd
        ..dd..dd..`,
      works: `
        ...dddd...
        ..gggggg..
        ..gkffkg..
        ..gffffg..
        .gggkkggg.
        gggffffggg
        gg.ffgggd.
        dd.gfff...
        ..gggggg..
        ..dd..dd..`,
      "works-b": `
        ...dddd...
        ..gggggg..
        ..gkffkg..
        ..gffffg..
        .gggkkggg.
        gggffffggg
        .dgggff.gg
        ...fffg.dd
        ..gggggg..
        ..dd..dd..`,
      sits: `
        .....dddd.
        ....ggggg.
        ..ssggkfkf
        .sssggffff
        .ssggggg..
        sssggffg..
        ssggggggg.
        dddgg.ddd.`,
    },
    far: {
      stands: `
        ....ddd.
        ...dkfk.
        ..sgfff.
        .ssggggg
        sssgggg.
        sgggg.gg
        dd.dd.dd`,
      stride: `
        .dd.dd..`,
      lies: `
        ....ddd.
        ...ddddd
        .ssgkfkd
        ssgggffd
        ddgggddd`,
      faces: `
        ..dddd..
        .gkffkg.
        .ggffgg.
        gggffggg
        d.gggg.d
        ..d..d..`,
      works: `
        ..dddd..
        .gkffkg.
        gggffggg
        g.fgggd.
        d.gffg..
        ..d..d..`,
      "works-b": `
        ..dddd..
        .gkffkg.
        gggffggg
        .dgggf.g
        ..gffg.d
        ..d..d..`,
    },
  },
  dog: {
    ink: { t: "#E2A64C", b: "#A67B3C", c: "#F6DFAE", d: "#7A3B3B", e: "#E8929A", k: "#2A2726" },
    near: {
      stands: `
        ......tttt.
        .....bbtkt.
        .....bbttck
        tt...bbtcdd
        ctttttbtce.
        cc.ttttccc.
        ...ttttcc..
        ..tt...tt..
        ..cc...cc..`,
      stride: `
        ...tt.tt...
        ...cc.cc...`,
      lies: `
        ......tttt.
        .....bbtkt.
        tttttbbttck
        ctttttbttcc
        ttttttbcc..
        .cctt.ccc..`,
      faces: `
        ..tttttt..
        .bttttttb.
        bbtkttktbb
        bbttccttbb
        bbtckkctbb
        bbcddddcbb
        ..tceect..
        .tcccccct.
        ..cc..cc..`,
      works: `
        ..t.........
        ..tt........
        D..tttt.....
        ..Dttttt....
        .D.tttttttb.
        D..ttttcbbtt
        ..Dt.t.cbttk
        ...c.c.DDcDD`,
      "works-b": `
        .t..........
        ..tt........
        ...tttt.....
        .D.ttttt....
        D.Dttttttbb.
        ...ttttcbbtt
        D..t.tc.bttk
        .D.c.cDDDDD.`,
    },
    far: {
      stands: `
        t...btt.
        tt..btkt
        .ttttbck
        .tttttc.
        .t..t...`,
      stride: `
        ..tt....`,
      lies: `
        ...btt..
        .ttbtkt.
        ttttbtck
        .ttccc..`,
      faces: `
        ..tttt..
        .bkttkb.
        .btcctb.
        ..teet..
        ..c..c..`,
      works: `
        .t......
        .tt.....
        D.ttt...
        .Dttttt.
        D.tttbtk
        ..c.c.DD`,
      "works-b": `
        t.......
        .tt.....
        ..ttt...
        D.ttttt.
        .Dtttbtk
        D.c.cDD.`,
    },
  },
  eskimo: {
    ink: { w: "#F4F1EA", s: "#D3CDC3", p: "#E8929A", d: "#7A3B3B", k: "#2A2726" },
    near: {
      stands: `
        ......w..w.
        .www..wwww.
        wwsww.wwkw.
        wwwsw.swwwk
        .wwwwwsswdd
        ..wwwwwswp.
        ..wwwwwwww.
        ..ww.ww.ww.
        ..w..w..w..`,
      stride: `
        ...ww.ww...
        ...ww.ww...`,
      lies: `
        ......w..w.
        .www..wwww.
        wwsww.wwkw.
        wwswwwswwwk
        wwwwwwsswww
        wwwwwws.www`,
      faces: `
        .w......w.
        .ww....ww.
        .wpwwwwpw.
        .wwkwwkww.
        swwwkkwwws
        swwddddwws
        .swwppwws.
        ..wwwwww..
        ..ww..ww..`,
      works: `
        .www........
        wwsw........
        D..wwww.....
        ..Dwwwww....
        .D.wwwwww.w.
        D..wwwwswwww
        ..Dw.w.wkwwk
        ...w.w.DDwDD`,
      "works-b": `
        www.........
        wsww........
        ...wwww.....
        .D.wwwww....
        D.Dwwwwww.w.
        ...wwwwswwww
        D..w.ww.kwwk
        .D.w.wDDDDD.`,
    },
    far: {
      stands: `
        ww..w.w.
        wsw.www.
        wwwwwkwk
        .wwwsww.
        .wwwwww.
        .w.w.ww.`,
      stride: `
        ..ww.w..`,
      lies: `
        .ww.w.w.
        wsw.www.
        wwwwwkwk
        wwwwsww.
        wwwwwww.`,
      faces: `
        .w....w.
        .wwwwww.
        .wkwwkw.
        .wwkkww.
        ..wppw..
        ..w..w..`,
      works: `
        .ww.....
        ww......
        D.www...
        .Dwwww.w
        D.wwwkwk
        ..w.w.DD`,
      "works-b": `
        ww......
        wsw.....
        ..www...
        D.wwww.w
        .Dwwwkwk
        D.w.wDD.`,
    },
  },
  collie: {
    ink: { b: "#52556A", e: "#616479", l: "#F4F1EA", o: "#E9A94F", k: "#2A2726", p: "#E8929A", d: "#7A3B3B" },
    near: {
      stands: `
        ......b..b.
        ......bbbl.
        ......bobll
        ......bbllk
        .eeeebbldd.
        ebbbbbllp..
        b.bbbbbll..
        b.bb..l.l..
        l.l...l.l..`,
      stride: `
        b..bb.ll...
        l..ll.ll...`,
      lies: `
        ......b..b.
        ......bbbl.
        ......bobll
        .eeeebbbllk
        bbbbbbblll.
        lbbbbbb.lll`,
      faces: `
        .ee....ee.
        .bbbllbbb.
        .bbbllbbb.
        .bobllbob.
        .bbllllbb.
        .bblkklbb.
        ..lddddl..
        ..llppll..
        ..ll..ll..`,
      works: `
        .l..........
        .bb.........
        D.bbbb......
        ..Dbbbbl....
        .D.bbbbll.b.
        D..bbbblbbbb
        ..Dl.l.lbolk
        ...l.l.DDlDD`,
      "works-b": `
        l...........
        .bb.........
        ..bbbb......
        .D.bbbbl....
        D.Dbbbbll.b.
        ...bbbblbbbb
        D..l.ll.bolk
        .D.l.lDDDDD.`,
    },
    far: {
      stands: `
        ....b.b.
        ....bbl.
        ....bolk
        .eeblll.
        bbbbbll.
        b.b..l..`,
      stride: `
        b..bl...`,
      lies: `
        ....b.b.
        .eeebbl.
        bbbbbolk
        lbbblll.`,
      faces: `
        .b....b.
        .bbllbb.
        .bollob.
        ..lkkl..
        ..lppl..
        ..l..l..`,
      works: `
        .l......
        .b......
        D.bbl...
        .Dbbllb.
        D.bbbolk
        ..l.l.DD`,
      "works-b": `
        l.......
        .b......
        ..bbl...
        D.bbllb.
        .Dbbbolk
        D.l.lDD.`,
    },
  },
  cat: {
    ink: { p: "#E8994E", d: "#94683C", e: "#E3A3AE", y: "#7FBF6A", w: "#FBF0DF" },
    near: {
      stands: `
        p.....p..p
        pp....pppp
        .p....pypy
        .p....ppew
        .ppdpdppp.
        ..ppdpdpw.
        ..p.p.p.p.
        ..w.w.w.w.`,
      stride: `
        ...pp.pp..
        ...ww.ww..`,
      lies: `
        ......p..p
        ......pppp
        ..dpdppypy
        .ppdpdppew
        ppppppppw.
        .pppp.ww..`,
      faces: `
        .p......p.
        .pp....pp.
        .pepppep..
        .pppppppp.
        .pyppppyp.
        .ppweewpp.
        ..pwwwwp..
        ..ww..ww..`,
      works: `
        p..........
        p......p..p
        .p.....pppp
        .pppp..pypy
        .pdpdpppppw
        ..ppdpdppp.
        ..ww.w..ww.`,
      "works-b": `
        .p.........
        .p.....p..p
        .pp....pppp
        .pdpp..pypy
        .ppdpdppppw
        ..pdpdpppp.
        ...ww.w.ww.`,
    },
    far: {
      stands: `
        p...p.p
        p...pyp
        .pdpppw
        .ppdp..
        .w..w..`,
      stride: `
        ..ww...`,
      lies: `
        ....p.p
        .pdppyp
        ppdpppw
        .pppww.`,
      faces: `
        .p....p.
        .pppppp.
        .pyppyp.
        ..pwwp..
        ..w..w..`,
      works: `
        p......
        p...p.p
        .pppppy
        .dpdppw
        .w..w..`,
      "works-b": `
        .p.....
        .p..p.p
        .pppppy
        .pdpdpw
        ..w..w.`,
    },
  },
  dolphin: {
    ink: { b: "#4F9DB8", d: "#377A93", w: "#E0EDF1", k: "#2A2726", a: "#7FB4D2", v: "#E2F0F5" },
    near: {
      stands: `
        ....d.......
        ....dd......
        ..bbbbbbb...
        d.bbbbbkbb..
        ddbbbbbbbbbb
        d.bbwwwww...
        avaaaavaaava`,
      faces: `
        .....dd.....
        ....bbbb....
        ...bbbbbb...
        ...bkbbkb...
        .d.bwwwwb.d.
        ...wwwwww...
        avaaaavaaava`,
      works: `
        .....dbbb...
        ...ddbbbbb..
        ..bbbbbbkbb.
        .bbbbwwwwbbb
        dbbww....ww.
        ddb.........
        .d..........
        ............
        avvaaavaavva`,
      "works-b": `
        ............
        .d..........
        ddd.........
        .dbb........
        ..bbbb......
        ..dbbbb.....
        ....wbbb....
        ...v.wbb.v..
        avaavvvvaava`,
      sits: `
        ......bbb...
        .....bbkbbb.
        .....bbbwww.
        ...ddbbww...
        ....bbbw....
        ....bbww....
        avaaaavaaava`,
    },
    far: {
      stands: `
        ...d.....
        ..bbbb...
        d.bbbkb..
        ddbbbbbbb
        .bwwwww..`,
      faces: `
        ...dd...
        ..bbbb..
        .bkbbkb.
        ..wwww..`,
      works: `
        ...dbbb.
        ..bbbbkb
        .bbww.ww
        db......
        .d......
        ........
        v.v..v.v`,
      "works-b": `
        d.......
        ddb.....
        ..bbb...
        ...bbb..
        ..v.bbv.
        .v.vv.v.`,
    },
  },
  whale: {
    ink: { b: "#4568A0", d: "#33507F", w: "#D6E1EC", k: "#1C2434", a: "#7FB4D2", v: "#E2F0F5" },
    near: {
      stands: `
        d.d.........
        ddd..bbbbb..
        .d.bbbbbbbb.
        .dbbbbbbkbb.
        .bbbbbbbbbb.
        ..bbbwwwww..
        avaaaavaaava`,
      faces: `
        ............
        ...bbbbbb...
        ..bbbbbbbb..
        ..bkbbbbkb..
        d.bbbbbbbb.d
        ..wwwwwwww..
        avaaaavaaava`,
      works: `
        .....V...V..
        ....V.V.V.V.
        .......W....
        d.d....W....
        ddd..bbbbb..
        .d.bbbbbbbb.
        .dbbbbbbkbb.
        .bbbbbbbbbb.
        ..bbbwwwww..
        avaaaavaaava`,
      "works-b": `
        ......V.V...
        .....W...W..
        .......W....
        d.d....W....
        ddd..bbbbb..
        .d.bbbbbbbb.
        .dbbbbbbkbb.
        .bbbbbbbbbb.
        ..bbbwwwww..
        avaaaavaaava`,
      sits: `
        d...d.......
        .ddd........
        ..d..bbbb...
        ..dbbbbbkb..
        ...bbbbbbb..
        ....wwwww...
        avaaaavaaava`,
    },
    far: {
      stands: `
        d.d.....
        .d.bbbb.
        .bbbbbkb
        ..bbwwww`,
      faces: `
        ..bbbb..
        .bbbbbb.
        .bkbbkb.
        .wwwwww.`,
      works: `
        ....V.V.
        .....W..
        d.d..W..
        .d.bbbb.
        .bbbbbkb
        ..bbwwww`,
      "works-b": `
        ...V...V
        ....V.V.
        d.d..W..
        .d.bbbb.
        .bbbbbkb
        ..bbwwww`,
    },
  },
  zebra: {
    ink: { w: "#E6E2D6", k: "#45423F", g: "#6E6A66", e: "#2A2726" },
    near: {
      stands: `
        ......k.w..
        .....kwwwk.
        .....wkwewg
        .....kwwwwg
        .....wkw...
        kwkwkwkww..
        kwkwkwkw...
        .w.w.w.w...
        .k.k.k.k...`,
      stride: `
        ..w.w.w.w..
        ..k.k.k.k..`,
      lies: `
        ......k.w..
        .....kwwwk.
        .....wkwewg
        .....kwwwwg
        .kwkwkwkw..
        kkwkwkwkw..
        .wkwkk.kkk.`,
      faces: `
        ......k...k
        ......wkkkw
        ......ewwwe
        ......kwwwk
        ......wwwww
        .....kwggg.
        .....kwgeg.
        ..wkwkwkw..
        kkwkwkwkw..
        kkwkwkwkw..
        .w.w..w.w..
        .w.w..w.w..
        .k.k..k.k..`,
      works: `
        .......k.w..
        ......kwwwk.
        ......wkwewg
        .kwkwkwwwwwg
        kkwkwkwkw...
        .wwkwkwww...
        kw......wk..`,
      "works-b": `
        .......k.w..
        ......kwwwk.
        ......wkwewg
        ......kwwwwg
        .kwkwkwkw...
        kkwkwkwkw...
        ..wkw.kww...
        ...kwk.k....`,
      sits: `
        ......kk....
        .wkwkwwkw.k.
        kwkwkwkwkwk.
        kwkwkwk.wwew
        kw.kw.w..www
        .w.w..ww..wg
        .w.w...w..gg
        .k.k...k....`,
    },
    far: {
      stands: `
        ...k.k..
        ...kweg.
        ...kwwgg
        kwkwkw..
        kwkwkw..
        .w..w...
        .g..g...`,
      stride: `
        ..ww....
        ..gg....`,
      lies: `
        ...k.k..
        ...kweg.
        ...kwwgg
        kwkwkw..
        kwkwkkk.`,
      faces: `
        .k....k.
        .wewwew.
        ..wwww..
        ..gggg..
        .kwkwkw.
        ..k..k..`,
      works: `
        ....k.k..
        ....kweg.
        ....kwwgg
        .kwkwkw..
        .kwkwkw..
        w.....k..`,
      "works-b": `
        ....k.k..
        ....kweg.
        ....kwwgg
        .kwkwkw..
        .kwkwkw..
        ..kw.k...`,
    },
  },
  horse: {
    ink: { r: "#8F5B45", m: "#E6D3AC", d: "#4A3A33", w: "#F0E8D8", k: "#2A2726" },
    near: {
      stands: `
        ......r.r..
        .....mrrr..
        .....mrkrr.
        .....mrrrw.
        ....mmrr...
        mrrrrrrrr..
        mrrrrrrr...
        mr.r.r.r...
        .d.d.d.d...`,
      stride: `
        m.r.r.r.r..
        ..d.d.d.d..`,
      lies: `
        ......r.r..
        .....mrrr..
        .....mrkrr.
        .....mrrrw.
        .rrrrmrr...
        mrrrrrrrr..
        mrrdd.ddd..`,
      faces: `
        ......r...r
        ......rmmmr
        ......kmwmk
        ......rwwwr
        .......www.
        .....rrwww.
        .....rrkwk.
        .rrrrrrrr..
        mrrrrrrrr..
        mrrrrrrrr..
        mr.r..r.r..
        .r.r..r.r..
        .d.d..d.d..`,
      works: `
        .......r.r..
        ......mrrr..
        mm....mrkrr.
        .mrrrrmrrrw.
        ..rrrrrrr...
        .rrrrrrrrr..
        dr......rd..`,
      "works-b": `
        .......r.r..
        ......mrrr..
        ......mrkrr.
        .m....mrrrw.
        mmrrrrmrr...
        m.rrrrrrr...
        ..rrr.rrr...
        ...drd.d....`,
      sits: `
        ......mm....
        .rrrrrrmr.r.
        mrrrrrrrmrr.
        mrrrrrr.rrkr
        mr.rr.r..rrr
        mr.r..rr..rw
        .r.r...r..ww
        .d.d...d....`,
    },
    far: {
      stands: `
        ....r.r..
        ...mrkrr.
        ...mrrrww
        ..mrr....
        mrrrrr...
        mrrrrr...
        .r..r....
        .d..d....`,
      stride: `
        ..rr.....
        ..dd.....`,
      lies: `
        ....r.r..
        ...mrkrr.
        ...mrrrww
        ..mrr....
        mrrrrr...
        mrrrddd..`,
      faces: `
        .r....r.
        .rkwwkr.
        ..rwwr..
        ..wwww..
        .rrrrrr.
        ..d..d..`,
      works: `
        .....r.r..
        ....mrkrr.
        ....mrrrww
        ...mrr....
        m.rrrrr...
        .rrrrrr...
        d......d..`,
      "works-b": `
        .....r.r..
        ....mrkrr.
        ....mrrrww
        ...mrr....
        mrrrrrr...
        .rrrrr....
        ..dr.d....`,
    },
  },
  rhino: {
    ink: { g: "#A39684", d: "#7A6E60", h: "#F0DDAE", k: "#2A2726" },
    near: {
      stands: `
        ..........h
        .......g.hh
        .gggggggghh
        ggggdggkggh
        ggggdgggggg
        gggggggggg.
        ggg.g.gg...
        dd..d.dd...`,
      stride: `
        .ggg.ggg...
        ..dd..dd...`,
      lies: `
        ..........h
        .......g.hh
        .gggggggghh
        ggggdggkggh
        ggggdgggggg
        dddggddddg.`,
      faces: `
        ......g...g
        .......hh..
        .ggggggghgg
        ggggggkhhgk
        ggggggghhgg
        gggggdghhgg
        ggggggdgggd
        .gg..gg....
        .dd..dd....`,
      works: `
        .gggggg.....
        ggggdggg....
        ggggdgggg..h
        gggggggkgghh
        .gggggggggh.
        gg.....gg...
        d.......d...`,
      "works-b": `
        .gggggg.....
        ggggdggg....
        ggggdgggg..h
        gggggggkgghh
        .gggggggggh.
        ..ggg.gg....
        ...dd.dd....`,
    },
    far: {
      stands: `
        .......h
        .ggggghh
        gggdgkgh
        gggggggg
        dd.dd...`,
      stride: `
        .dd.dd..`,
      lies: `
        .......h
        .gggggh.
        gggdgkgh
        ddgggdd.`,
      faces: `
        .g....g.
        .gkhhkg.
        .gghhgg.
        .gggggg.
        ..d..d..`,
      works: `
        .ggggg..
        gggdgg.h
        gggggkgh
        .ggggggh
        d....d..`,
      "works-b": `
        .ggggg..
        gggdgg.h
        gggggkgh
        .ggggggh
        ..dd.d..`,
    },
  },
  fox: {
    ink: { o: "#DB9158", c: "#F0E2CB", b: "#5B4038", k: "#2A2726" },
    near: {
      stands: `
        ......b..b
        cc....oooo
        coo...okok
        .oo...occc
        .ooooooc..
        ..ooooc...
        ..b.b.b.b.`,
      stride: `
        ...bb.bb..`,
      lies: `
        ......b..b
        ......oooo
        ..oooookok
        .ooooooccc
        ccoooooc..
        .ccco.bb..`,
      faces: `
        .b......b.
        .oo....oo.
        .oooooooo.
        .okooooko.
        .ccooooc..
        ..cckkcc..
        ..occcco..
        ..bb..bb..`,
      works: `
        ...oooo.....
        .ooooooo....
        coo..oooob.b
        cc.....ooooo
        c......okokb
        .......occc.
        ........b...
        ............`,
      "works-b": `
        .......b..b.
        cc.....oooo.
        coooooookok.
        .oooooooccc.
        ..bbo..bbo..`,
    },
    far: {
      stands: `
        .....b.b.
        cc...ooo.
        coo..okoo
        .oooooccc
        ..oooo...
        ..b..b...`,
      stride: `
        ..bb.....`,
      lies: `
        .....b.b.
        .....ooo.
        .oooookoo
        ccooooccc`,
      faces: `
        .o....o.
        .oooooo.
        .okooko.
        ..cccc..
        ..b..b..`,
      works: `
        ..ooo...
        .oooo.o.
        c...ookk
        c....occ
        ........
        ........`,
      "works-b": `
        .....o.o
        cc...oko
        .ooooooc
        ..bb.b..`,
    },
  },
  koala: {
    ink: { g: "#9BA3B4", d: "#717A8C", w: "#E8D5DA", l: "#D3D6DD", k: "#2A2726" },
    near: {
      stands: `
        gg....gg
        gwggggwg
        ggkggkgg
        .ggkkgg.
        .ggkkgg.
        .gllllg.
        dgllllgd
        .dd..dd.`,
      stride: `
        ..dd.dd.`,
      lies: `
        gg....gg...
        gwggggwgg..
        gkggkggggg.
        ggkkgggggg.
        gllllgggdd.`,
      faces: `
        gg....gg
        gwggggwg
        gkggggkg
        .ggkkgg.
        .ggkkgg.
        .gllllg.
        dgllllgd
        .dd..dd.`,
      works: `
        ..........TT
        gg....gg..TT
        gwggggwg.TTT
        ggkggkgg..TT
        .ggkkggggdTT
        .ggkkgggg.TT
        .glllggggdTT
        .gllllgg..TT
        ..dd..dd..TT
        ..........TT`,
      "works-b": `
        gg....gg..TT
        gwggggwg..TT
        ggkggkgg.TTT
        .ggkkggg..TT
        .ggkkggggdTT
        .gllllggg.TT
        .gllllgggdTT
        ..dd..dd..TT
        ..........TT
        ..........TT`,
      sits: `
        gg....gg
        gwggggwg
        gkgkkgkg
        .ggkkgg.
        .gllllg.
        dgllllgd
        ddd..ddd`,
    },
    far: {
      stands: `
        gg...gg
        gwgggwg
        .kgkgk.
        .ggkgg.
        .lllll.
        .dd.dd.`,
      stride: `
        ..ddd..`,
      lies: `
        gg...gg.
        gwgggwgg
        .kgkgkgg
        .ggkgggg`,
      faces: `
        .gg.gg..
        .kgggk..
        .ggkgg..
        ..lll...
        ..d.d...`,
      works: `
        .......T.
        gg...ggT.
        gwgggwgT.
        .kgkgkdT.
        .ggkgg.T.
        .lllgddT.
        .d.d...T.`,
      "works-b": `
        gg...ggT.
        gwgggwgT.
        .kgkgk.T.
        .ggkggdT.
        .lllgd.T.
        .d.ddddT.
        .......T.
        .......T.`,
    },
  },
  penguin: {
    ink: { n: "#38496B", w: "#F1EFE6", o: "#E2AC74", k: "#1F2430", i: "#C6DCE6" },
    near: {
      stands: `
        ..nnnn...
        ..nnwkoo.
        ..nwwwn..
        .nnwwwnn.
        .nwwwwwn.
        .n.www.n.
        ..oo.oo..
        iiiiiiiii`,
      lies: `
        ...........
        ......nnnn.
        .nnnnnnwkoo
        nnnnnnwwww.
        .wwwwwwww..
        iiiiiiiiiii`,
      faces: `
        ..nnnn...
        .nnnnnn..
        .nkwwkn..
        .nwoown..
        .nwwwwn..
        nnwwwwnn.
        n.wwww.n.
        .oo..oo..
        iiiiiiiii`,
      works: `
        ...nnnn...
        ...nnwkoo.
        n..nwwwn.n
        nnnnwwwnnn
        ...wwwww..
        ...wwwww..
        ...oo.oo..
        iiiiiiiiii`,
      "works-b": `
        ...nnnn...
        ...nnwkoo.
        ...nwwwn..
        ..nnwwwnn.
        .nnwwwwwnn
        .n.wwwww.n
        ...oo.oo..
        iiiiiiiiii`,
      sits: `
        ..........
        ..nnnn....
        ..nnwkoo..
        ..nwwwn...
        .nnwwwnn..
        .nwwwwwn..
        .nwwwwwoo.
        iiiiiiiii.`,
    },
    far: {
      stands: `
        ..nnn..
        ..nwkoo
        .nwwww.
        .nwwww.
        .nwwww.
        iiiiiii`,
      lies: `
        ...nn..
        .nnnkoo
        nnwwww.
        iiiiiii`,
      faces: `
        ..nnnn..
        ..kwwk..
        ..noon..
        ..nwwn..
        ..nwwn..
        .iiiiii.`,
      works: `
        ..nnn..
        ..nwkoo
        nnwwwnn
        ..wwww.
        .nwwww.
        iiiiiii`,
    },
  },
  seal: {
    ink: { s: "#8FA9BD", d: "#6F8AA0", l: "#D3DFE7", k: "#2A2726", i: "#C6DCE6" },
    near: {
      stands: `
        .......sss.
        ......sskss
        ......sslll
        d....sssl..
        dd.sssssl..
        .sssssddl..
        iiiiiiiiiii`,
      lies: `
        .......sss.
        d.....sskss
        dd.sssssllk
        .sssssssll.
        iiiiiiiiiii`,
      faces: `
        ...ssss...
        ..ssssss..
        ..skssks..
        ..slkkls..
        ..ssllss..
        .dsllllsd.
        iiiiiiiiii`,
      works: `
        ..........FFF
        .............
        .......sssk..
        ......sksll..
        ......ssll...
        d....sssl....
        dd.sssssl....
        .sssssddl....
        iiiiiiiiiii..`,
      "works-b": `
        .............
        .............
        .........FFF.
        .......sssk..
        ......sksll..
        d....sssll...
        dd.sssssl....
        .sssssddl....
        iiiiiiiiiii..`,
      sits: `
        .....sss...
        ....sskss..
        ....sslllk.
        d..sssl....
        ddsssssl...
        .ssssddll..
        iiiiiiiiiii`,
    },
    far: {
      stands: `
        .....ss.
        .....skl
        d..sssl.
        dssssd..
        iiiiiiii`,
      lies: `
        .....ss.
        dssssskl
        .sssssl.
        iiiiiiii`,
      faces: `
        ..ssss..
        ..kssk..
        ..slls..
        .dsllsd.
        iiiiiiii`,
      works: `
        .......FF
        .........
        .....skl.
        d..sssl..
        dssssd...
        iiiiiiii.`,
      "works-b": `
        .........
        ......FF.
        .....skl.
        d..sssl..
        dssssd...
        iiiiiiii.`,
    },
  },
  raccoon: {
    ink: { g: "#9A9BA1", d: "#45464F", l: "#C4C0B7", w: "#DAD6CC", k: "#1F2024" },
    near: {
      stands: `
        ......d..d.
        dd....gggg.
        ll...gwwwwg
        dd...dkddkd
        llgggwwddww
        ddggggwkkw.
        .gggggggg..
        .d.d..d.d..`,
      stride: `
        ..dd..dd...`,
      lies: `
        ......d..d.
        ......gggg.
        ..ggggwwwwg
        .ggggdkddkd
        ddlggwwddww
        ddlddlwkkw.`,
      faces: `
        .d......d.
        .gg....gg.
        .gggggggg.
        .wddwwddw.
        .dkdwwdkd.
        ..wwkkww..
        ..gllllg..
        ..dd..dd..`,
      works: `
        ......d..d..
        dd....gggg..
        ll...gwwwwg.
        dd...dkddkd.
        llgggwwddww.
        ddggggwkkwd.
        .ggggggg..d.
        .d.d...VWWWW`,
      "works-b": `
        ......d..d..
        dd....gggg..
        ll...gwwwwg.
        dd...dkddkd.
        llgggwwddww.
        ddggggwkkw..
        .gggggggddd.
        .d.d..WWVWWW`,
    },
    far: {
      stands: `
        .....d.d
        dd...ggg
        ll..wwww
        dd..dkdk
        llggwwwk
        .ggggg..
        .d..d...`,
      stride: `
        ..dd....`,
      lies: `
        .....d.d
        .....ggg
        .gggwwww
        ggggdkdk
        ddllwwwk`,
      faces: `
        .d....d.
        .gggggg.
        .dkwwkd.
        ..wkkw..
        ..d..d..`,
      works: `
        .....d.d.
        dd...ggg.
        ll..wwww.
        dd..dkdk.
        llggwwwkd
        .ggggg..d
        .d..dVWWV`,
      "works-b": `
        .....d.d.
        dd...ggg.
        ll..wwww.
        dd..dkdk.
        llggwwwk.
        .ggggg.d.
        .d..dWVWW`,
    },
  },
  capybara: {
    ink: { b: "#A8885E", d: "#75563A", l: "#C4A57A", y: "#CDD35E", g: "#5F8F4E", k: "#2A2726" },
    near: {
      stands: `
        ......g...
        .....yy...
        ....bbbbb.
        .bbbbbkbbd
        bbbbbbbbbd
        bdbbdbbb..
        bbbbbbbb..
        .d.d.d.d..`,
      stride: `
        ..dd.dd...`,
      lies: `
        ......g...
        .....yy...
        ....bbbbb.
        .bbbbbkbbd
        bbbbbbbbbd
        bdbbdbbb..
        .bbbbdddd.`,
      faces: `
        ....gy....
        ....yy....
        ..bbbbbb..
        .dbbbbbbd.
        ..kbbbbk..
        ..bbbbbb..
        ..bddddb..
        .bbbbbbbb.
        .dd....dd.`,
      works: `
        .......g.....
        ......yy.....
        .bbbb.bbb....
        bbbbbbbbbb...
        bdbbdbbkbbb..
        bbbbbbbbbbd.G
        bbbbbbbb.bdGG
        .d.d.d.d.GGG.`,
      "works-b": `
        .............
        .......g.....
        .bbbb.yy.....
        bbbbbbbbbb...
        bdbbdbbbbbb..
        bbbbbbbkbbd..
        bbbbbbbbbbdG.
        .d.d.d.dGGGGG`,
    },
    far: {
      stands: `
        ....g...
        ....yy..
        ...bbbbb
        bbbbkbbd
        bbbbbbbd
        bbbbbb..
        .d..d...`,
      stride: `
        ..d.d...`,
      lies: `
        ....g...
        ....yy..
        ...bbbbb
        bbbbkbbd
        bbbbbbbd
        bdbbdd..`,
      faces: `
        ...yy...
        ..bbbb..
        .kbbbbk.
        .bbddbb.
        ..d..d..`,
      works: `
        .....g...
        .....yy..
        .bbbbbbb.
        bbbbbkbdG
        bbbbbbbdG
        bbbbbb.GG
        .d..d..GG`,
      "works-b": `
        .....g...
        .bbb.yy..
        bbbbbbbb.
        bbbbbkbdG
        bbbbbbbdG
        .d..d..GG`,
    },
  },
  octopus: {
    ink: {
      p: "#9A86CF",
      d: "#7663AE",
      l: "#C9BBEA",
      w: "#F6F4EC",
      k: "#2A2726",
      a: "#7FB4D2",
      v: "#E2F0F5",
      q: "#5FA79B",
      r: "#A9D3CA",
      s: "#437F76",
    },
    near: {
      stands: `
        ...pppp...
        ..plpppp..
        ..plpppp..
        ..pwkpwk..
        ..pppppp..
        .dpdppdpd.
        dp.pd.dp.p
        avaaaavaaa`,
      stride: `
        .dp.dp.dp.
        avaaaavaaa`,
      faces: `
        ...pppp...
        ..plpppp..
        ..plpppp..
        ..pkppkp..
        ..pppppp..
        d.pppppp.d
        .dp.dp.pd.
        avaaaavaaa`,
      works: `
        ...qqqq...
        ..qrqqqq..
        d.qrqqqq.d
        q.qwkqwk.q
        .qqqqqqqq.
        ..qqsqsqq.
        .sq.sq.qs.
        avaaaavaaa`,
      "works-b": `
        ..........
        ...qqqq...
        ..qrqqqq..
        ..qrqqqq..
        ..qwkqwk..
        .sqqqqqqs.
        sq.sq.sq.s
        avaaaavaaa`,
      sits: `
        ..........
        ..pppp....
        .plpppp...
        .plpppp...
        .pwkpwk...
        dppppppdp.
        pddppddpdp
        avaaaavaaa`,
    },
    far: {
      stands: `
        ..ppp..
        .plppp.
        .pkpkp.
        .ppppp.
        pdpdpdp
        d.d.d.d`,
      stride: `
        .d.d.d.`,
      faces: `
        ..ppp..
        .plppp.
        .kpppk.
        .ppppp.
        dpdpdpd
        .d.d.d.`,
      works: `
        ..qqq..
        .qrqqq.
        .qkqkq.
        .qqqqq.
        qsqsqsq
        s.s.s.s`,
      "works-b": `
        .......
        ..qqq..
        .qkqkq.
        .qqqqq.
        sqsqsqs
        .s.s.s.`,
    },
  },
  narwhal: {
    ink: {
      b: "#7299BE",
      d: "#54789B",
      l: "#D5E2EB",
      h: "#E4CE9E",
      g: "#B8995F",
      k: "#2A2726",
      a: "#7FB4D2",
      v: "#E2F0F5",
    },
    near: {
      stands: `
        ..........h.
        .........g..
        d...bbbbh...
        dd.bbbbbb...
        .dbdbbbkbb..
        ..bbblllll..
        avaaaavaaava`,
      faces: `
        .....h......
        .....g......
        .....h......
        ...bbbbbb...
        ..bkbbbbkb..
        ..bbllllbb..
        d..llllll..d
        avaaaavaaava`,
      works: `
        .........h..
        ........g...
        .......h....
        .....bbbb...
        ....bbbkb...
        d..bbbbll...
        dd.bdbbl....
        .bdbbll.....
        avaavvaaava.`,
      "works-b": `
        ............
        ...........h
        ..........g.
        .........h..
        d...bbbbb...
        dd.bbbbkbb..
        .dbdbblllb..
        avaaaavaaava`,
      sits: `
        .......h....
        .......g....
        .....bbbb...
        ....bbbkbb..
        d..bbbbll...
        ddbbbblll...
        avaaaavaaava`,
    },
    far: {
      stands: `
        .......h
        d..bbbh.
        ddbbbkb.
        .bbbllll`,
      faces: `
        ...h....
        ...h....
        ..bbbb..
        .bkbbkb.
        ..llll..`,
      works: `
        ......h.
        .....h..
        ...bkb..
        d.bbbl..
        dbbbll..`,
      "works-b": `
        .......h
        d....bh.
        ddbbbkb.
        .bbbllll`,
    },
  },
  eagle: {
    ink: { w: "#F4F1E8", b: "#7A5642", d: "#54392E", y: "#E8CC6A", k: "#2A2726" },
    near: {
      stands: `
        .....wwww..
        ....wwwwww.
        ....wwwkwyy
        ....wwwwwyy
        ...bwwwww.y
        ..ddbwbwb..
        .dddbbbbb..
        dddbbbbbb..
        ww..bbbb...
        w...yy.yy..`,
      stride: `
        w....yyy...`,
      lies: `
        .....wwww..
        ....wwwwww.
        ....wwwkwyy
        ...bwwwwwyy
        ..ddbwbwb.y
        .dddbbbbbb.
        wwdbbbbbbb.
        w...yyyy...`,
      faces: `
        ...wwww...
        ..wwwwww..
        ..wkwwkw..
        ..wwyyww..
        .dbwyywbd.
        ddbbwwbbdd
        ddbbbbbbdd
        dd.bbbb.dd
        ...yy.yy..`,
      works: `
        d...........d
        dd..wwww...dd
        dddwwwwww.ddd
        .ddwwwkwyyddd
        .dddwwwwyydd.
        ..ddbwbwbddd.
        ...dbbbbbdd..
        ....bbbbb....
        ...yywwwyy...
        ....wwwww....`,
      "works-b": `
        ....wwww.....
        ...wwwwww....
        ...wwwkwyy...
        .ddwwwwwyydd.
        ddddbwbwbdddd
        ddddbbbbbdddd
        d.ddbbbbbdd.d
        ....bbbbb....
        ...yywwwyy...
        ....wwwww....`,
    },
    far: {
      stands: `
        ...www..
        ...wkwyy
        ...wwwwy
        ..dbbb..
        .ddbbb..
        wdbbbb..
        w..yyy..`,
      stride: `
        w...y...`,
      lies: `
        ...www..
        ...wkwyy
        .ddwwwwy
        ddbbbbb.
        w..yyy..`,
      faces: `
        .wwww.
        .kwwk.
        .wyyw.
        dbyybd
        dbbbbd
        .y..y.`,
      works: `
        d..www..d
        dd.wkwyyd
        .ddwwwyd.
        ..dbbbd..
        ...bbb...
        ...www...`,
      "works-b": `
        ...www...
        ...wkwyy.
        .ddwwwyd.
        dddbbbddd
        d..bbb..d
        ...www...`,
    },
    // From the side, with its wings up, level as it glides, and down.
    air: {
      flies: `
        ......dd.......
        .....ddd.......
        ....dddd.......
        ....ddddd......
        .....ddddwww...
        ww..bbdddwwkwy.
        wwwbbbbbbwwwwyy
        .wwbbbbbb....y.
        ....yy.........`,
      "flies-b": `
        ...............
        ...............
        ...............
        ddddd....www...
        wwddddddbwwkwy.
        wwwbdddddwwwwyy
        .wwbbbbbbdddwy.
        ....yy...ddddd.
        ............dd.`,
      "flies-c": `
        ...............
        ...............
        ...............
        .........www...
        ww..bbbbbwwkwy.
        wwwbbddddwwwwyy
        .wwbddddd....y.
        ....dddd.......
        ....ddd........`,
    },
  },
  kangaroo: {
    ink: { a: "#B28865", b: "#8C5F44", c: "#EADBC4", j: "#DDB088", k: "#2A2726" },
    near: {
      stands: `
        ......a.a..
        ......aaaa.
        .......akaa
        .......aacc
        ......aac..
        .....aaaaa.
        b...aaac...
        bb.aaaajj..
        bbaabaajj..
        .bbb.aaaaa.`,
      stride: `
        .bb..aaa...`,
      lies: `
        ......a.a..
        ......aaaa.
        .......akaa
        ......aaacc
        .....aaaaa.
        b...aaac...
        bb.aaaajj..
        bbaabaajj..
        .bbb.aaaaa.`,
      faces: `
        .a.....a.
        .ac...ca.
        ..a...a..
        ..aaaaa..
        ..kaaak..
        ..ackca..
        ...aaa...
        .aacccaa.
        .a.ccc.a.
        ..ajjja..
        .aa...aa.`,
      works: `
        ........a.a..
        ........aaaa.
        .........akaa
        .........aacc
        ........aac..
        .......aaaaa.
        b.....aaac...
        bb...aaaajj..
        .bbbaabaajj..
        ...aaaaa.....
        .....aaa.....
        .......aaaa..`,
      "works-b": `
        .......a.a...
        .......aaaa..
        ........akaa.
        ........aacc.
        ......aaaa...
        b....aaacaa..
        bb..aaaajj...
        bbbaabaajj...
        .bbb.aaaaaa..`,
    },
    far: {
      stands: `
        ....a.a.
        ....aaa.
        ....akaa
        ....aac.
        b..aaaa.
        bbaaac..
        .baaaj..
        ..b.aaa.`,
      stride: `
        .b..aa..`,
      lies: `
        ....a.a.
        ....aaa.
        ....akaa
        b..aaac.
        bbaaaaa.
        .baaaj..
        ..b.aaa.`,
      faces: `
        .a..a.
        .a..a.
        .kaak.
        .acca.
        ..aa..
        .aaaa.
        a.cc.a
        .ajja.
        .a..a.`,
      works: `
        .....a.a.
        .....aaa.
        .....akaa
        .....aac.
        b...aaaa.
        bb.aaac..
        .bbaaaj..
        ...aa....
        ....aaa..`,
      "works-b": `
        .....a.a.
        .....aaa.
        .....akaa
        b...aaac.
        bb.aaaaa.
        .bbaaaj..
        ...b.aaa.`,
    },
  },
  monkey: {
    ink: {
      a: "#B3A28E",
      d: "#8C7B69",
      l: "#DDD2C2",
      f: "#DE9A94",
      s: "#F4F7F9",
      w: "#7FB4D2",
      v: "#E2F0F5",
      k: "#2A2726",
    },
    near: {
      stands: `
        ...aaaaaa..
        ..aaaaaaaa.
        ..affaaffa.
        .faffffffaf
        .fafkffkfaf
        ..alffffla.
        ...llffll..
        .aaaallla..
        aaaaallaaa.
        daaaaaaaaa.
        d.aaff.aff.`,
      stride: `
        d.ffaa.ffa.`,
      lies: `
        ...aaaaaa..
        ..aaaaaaaa.
        ..affaaffa.
        .faffffffaf
        .fafkffkfaf
        .aalffffla.
        aaaallffla.
        daaaalllaa.
        daaffaaaff.`,
      faces: `
        ..aaaaaa..
        .aaaaaaaa.
        .affaaffa.
        faffffffaf
        fafkffkfaf
        .alffffla.
        ..llffll..
        .aallllaa.
        aaallllaaa
        aaaallaaaa
        .aff..ffa.`,
      works: `
        v...ssss...v
        .v.ssssss.v.
        v..aaaaaa..v
        ...ffaaff...
        .fafkffkfaf.
        .faffffffaf.
        ..alffffla..
        ..llllllll..
        .aallllllaa.
        wwvwwwvwwwvw`,
      "works-b": `
        .v..ssss..v.
        v..ssssss..v
        .v.aaaaaa.v.
        ...ffaaff...
        .fafkffkfaf.
        .faffffffaf.
        ..alffffla..
        ..llllllll..
        .aallllllaa.
        vwwwvwwwvwww`,
    },
    far: {
      stands: `
        ..aaaaa.
        .aaaaaaa
        .aafaafa
        .fkffkff
        ..affffa
        .aalffl.
        aaaallaa
        .aff.ff.`,
      stride: `
        .ffa.ff.`,
      lies: `
        ..aaaaa.
        .aaaaaaa
        .aafaafa
        .fkffkff
        aaaffffa
        aafflffa`,
      faces: `
        .aaaa.
        aaaaaa
        afaafa
        fkffkf
        affffa
        .lffl.
        aallaa
        .f..f.`,
      works: `
        .ssssss.
        .aaaaaa.
        .afaafa.
        .fkffkf.
        .affffa.
        ..llll..
        wwvwwvww`,
      "works-b": `
        v.ssss.v
        .aaaaaa.
        .afaafa.
        .fkffkf.
        .affffa.
        ..llll..
        vwwvwwvw`,
    },
  },
  turtle: {
    ink: { s: "#5C4A38", p: "#A07F55", g: "#8FB3A0", l: "#D9DCC0", a: "#7FB4D2", v: "#E2F0F5", k: "#2A2726" },
    near: {
      stands: `
        ...ssss.....
        .ssppspss...
        .spsppspsgg.
        ssppsspssgkg
        gsssssggsggg
        g.lggggg....
        ...ggg......
        avaaaavaaava`,
      faces: `
        ....gggg....
        ...gkggkg...
        ...gggggg...
        .sssgllgsss.
        spspsggspsps
        sppssppsspps
        gssppppppssg
        avaaaavaaava`,
      works: `
        ....gg......
        ...gggss....
        .ssgggpss...
        .spsggpspgg.
        ssppggpssgkg
        gssssggssggg
        g.llllll....
        avaaaavaaava`,
      "works-b": `
        ...ssss.....
        .ssppspss...
        .spsppspsgg.
        ssppsspssgkg
        gssssssggggg
        g.llllllggg.
        ..........gg
        avaaaavaaava`,
    },
    far: {
      stands: `
        ..sss...
        .spspss.
        sppsppgg
        gssssgkg
        ..gggggg
        .ggg....`,
      faces: `
        ..ssss..
        .sppps..
        .sggggs.
        .gkggkg.
        gggggggg
        gg.gg.gg`,
      works: `
        ..gg....
        ..ggss..
        .spggss.
        sppggpgg
        gsssggkg
        ..llgggg`,
      "works-b": `
        ..sss...
        .spspss.
        sppsppgg
        gssssgkg
        ..llgggg
        .....ggg`,
    },
  },
  dragon: {
    ink: { j: "#3E9E86", d: "#2B7363", y: "#DDB850", h: "#AD8650", c: "#EFE6C8", k: "#1D2422" },
    near: {
      stands: `
        .........h.h.h.h
        ..........hh.hh.
        ..........hjjjh.
        ..yy.....yjjjjjy
        ..jj.....yjkjkjy
        .yjjj...yyjjjjjy
        .jjcjy.yjjyccc.y
        yjc.jjyjjjcc.c..
        y...cjjjjdc.....
        yy...ccjdc......
        ......cd........`,
    },
    air: {}, // `dragonFlies` draws it.
  },
};
// The other two cats are the same one in colors of their own.
PETS.blackcat = { ...PETS.cat, ink: { p: "#52556A", d: "#595D73", e: "#E3A3AE", y: "#E8CF4A", w: "#E9E6DF" } };
PETS.whitecat = { ...PETS.cat, ink: { p: "#F3F0EA", d: "#E2DBD0", e: "#E3A3AE", y: "#5BA7D6", w: "#FFFFFF" } };
// What they hold or do it with, the same for all of them.
const PROPS = { G: "#5F8F4E", T: "#6B4B34", D: "#6B4B34", W: "#7FB4D2", V: "#E2F0F5", F: "#7FB9A0" };
// What a day puts on their heads or `behind` them (shared/holidays.js), by the name of its large drawing.
const HATS = {
  ink: {
    r: "#C4453A",
    w: "#F2F0E5",
    g: "#3E8E4F",
    d: "#1F4A2B",
    y: "#E3B341",
    l: "#F5D76B",
    b: "#33589E",
    n: "#8A4B2A",
    o: "#E0A33A",
  },
  near: {
    "party-hat": ["..l..", "..y..", ".yry.", ".yyy."],
    lantern: [".y.", "rrr", "ryr", "rrr", ".y."],
    "green-hat": [".ggg.", ".ddd.", "ggggg"],
    "star-hat": [".rwr.", ".rwr.", "bbbbb"],
    feathers: ["..o.n.o.n..", ".nonononon.", "ononononono", "nonononono.", ".nononono.."],
    "santa-hat": ["..rrr.", "wrrrr.", ".wwwww"],
  },
  far: {
    "party-hat": [".l.", ".y.", "yry"],
    lantern: [".y", "rr", "rr"],
    "green-hat": [".gg.", "dddd"],
    "star-hat": [".rw.", "bbbb"],
    feathers: [".o.n.o.", "nononon", "onononn"],
    "santa-hat": ["wrr.", ".www"],
  },
};
// Swimmers, whose last row up close is the water they're in.
const SWIMS = new Set(["dolphin", "whale", "narwhal", "octopus", "turtle"]),
  // Those that are too upright, or too deep in the water, for half of one to go down alone.
  UPRIGHT = new Set([...SWIMS, "koala", "penguin", "gorilla", "seal", "eagle", "kangaroo", "monkey"]),
  // What an eye is drawn in, where that isn't `k`.
  EYES = { cat: "y", blackcat: "y", whitecat: "y", collie: "o", zebra: "e" };

export const rowsOf = (drawn) =>
  drawn
    .trim()
    .split("\n")
    .map((row) => row.trim());
const wideOf = (rows) => Math.max(...rows.map((row) => row.length));
// Part of a drawing goes `by` cells down, where `isPart(x)` says so. What goes under the feet is cut off.
const sunk = (rows, by, isPart) =>
  rows.map((row, y) =>
    [...row.padEnd(wideOf(rows), ".")].map((own, x) => (isPart(x) ? (rows[y - by]?.[x] ?? ".") : own)).join(""),
  );
const drawnIn = (name, size) =>
  Object.fromEntries(Object.entries(PETS[name][size]).map(([pose, its]) => [pose, rowsOf(its)]));
// All the drawings of one of a `size`, as { pose: its rows }: what's drawn above, and what that makes with a part of it changed.
export function posesOf(name, size) {
  if (size === "air") {
    const its = name === "dragon" ? dragonFlies() : drawnIn(name, size);
    return { ...its, ghost: ghostOf(its.flies, EYES[name] ?? "k") };
  }
  if (name === "dragon") return dragonPoses();
  const { stride, ...drawn } = drawnIn(name, size),
    { stands, faces } = drawn,
    half = wideOf(stands) / 2 - 1,
    down = size === "near" ? 2 : 1,
    eye = EYES[name] ?? "k",
    // Deeper in the water, with that as it was.
    lies = drawn.lies ?? [
      ".",
      ...stands.slice(0, size === "near" ? -2 : -1),
      ...(size === "near" ? stands.slice(-1) : []),
    ],
    shuts = (rows) => rows.map((row) => row.replaceAll(eye, "z"));
  return {
    stands,
    steps: stride ? [...stands.slice(0, -stride.length), ...stride] : lies,
    lies,
    naps: drawn.naps ?? shuts(lies),
    faces,
    // Its behind is on the ground, or its front low as it stretches.
    sits: drawn.sits ?? (UPRIGHT.has(name) ? lies : sunk(stands, down, (x) => x < half)),
    bows: UPRIGHT.has(name) ? faces : sunk(stands, down, (x) => x >= half),
    stuck: isStuck(faces, down),
    works: drawn.works,
    "works-b": drawn["works-b"] ?? stands,
    ghost: ghostOf(stands, eye),
  };
}
// Its head is so far down that it looks up at you from the ground, as its large one does (animal-states.mjs): `faces` without the rows of its body.
const isStuck = (rows, down) => [...rows.slice(0, rows.length - 1 - down), rows.at(-1)];
const ghostOf = (rows, eye) =>
  rows.map((row, y) =>
    [...row]
      .map((own, x) => (own === "." || (y === rows.length - 1 && x % 2) ? "." : own === eye ? "k" : "Z"))
      .join(""),
  );
// HQ's looks four ways, each four times for the wave that goes along its body.
function dragonPoses() {
  const its = rowsOf(PETS.dragon.near.stands),
    HEAD = 9, // From here on, which holds still.
    [EYE, FACE] = [5, [10, 14]],
    eyes = (at, y = EYE) =>
      its.map((row, i) =>
        [...row]
          .map((own, x) =>
            x < FACE[0] || x > FACE[1] || ![EYE, y].includes(i) ? own : i === y && at.includes(x) ? "k" : "j",
          )
          .join(""),
      ),
    looks = { stands: its, right: eyes([12, 14]), left: eyes([10, 12]), up: eyes([11, 13], EYE - 1) },
    swims = (rows, i) => {
      // One more row under it, for what sinks.
      const all = [...rows, ".".repeat(wideOf(rows))],
        by = (x) => (x < HEAD && Math.floor(x / 3) === i - 1 ? 1 : 0);
      return i ? all.map((row, y) => [...row].map((own, x) => (by(x) ? (all[y - 1]?.[x] ?? ".") : own)).join("")) : all;
    };
  return Object.fromEntries([
    ...Object.entries(looks).flatMap(([look, rows]) =>
      ["", "-b", "-c", "-d"].map((phase, i) => [`${look}${phase}`, swims(rows, i)]),
    ),
    ["ghost", ghostOf(its, "k")],
  ]);
}
// HQ in the air, long as a Chinese dragon is: a wave goes along its body from its head to its tail in six drawings, and its head holds still.
const FLIES = ["flies", "flies-b", "flies-c", "flies-d", "flies-e", "flies-f"];
function dragonFlies() {
  const LONG = 29, // Its body, up to where the head starts.
    HIGH = 14,
    head = rowsOf(PETS.dragon.near.stands)
      .slice(0, 8)
      .map((row) => row.slice(9)),
    NECK = 6.5; // How far down its middle is there.
  return Object.fromEntries(
    FLIES.map((pose, nth) => {
      const cells = Array.from({ length: HIGH }, () => Array(LONG + 7).fill(".")),
        put = (x, y, ink) => cells[y]?.[x] === "." && (cells[y][x] = ink),
        middle = (x) => {
          const back = (LONG - x) / LONG,
            sways = 3.6 * Math.sin(Math.PI * Math.min(1, 0.12 + 1.15 * back)) ** 0.8;
          return NECK + sways * Math.sin(2 * Math.PI * (x / 21 + nth / FLIES.length + 0.1));
        };
      for (const [y, row] of head.entries())
        for (const [x, own] of [...row].entries()) if (own !== ".") put(LONG + x, y, own);
      for (let x = 0; x < LONG + 1; x++) {
        const y = Math.round(middle(x));
        if (x < 3) {
          // The tail's tuft.
          for (const off of [[0, 1, 2], [-1, 0, 1], [0]][x]) put(x, y + off, "y");
          continue;
        }
        const thick = x < 5 ? 1 : x < 9 ? 2 : x < 24 ? 3 : 4;
        for (let i = 0; i < thick; i++) put(x, y - 1 + i + (thick < 2 ? 1 : 0), "j");
        if (thick > 1) put(x, y + thick - 1, "c");
        if (x % 3 === 0) put(x, y - (thick > 1 ? 2 : 1), "y");
      }
      // Two pairs of short legs, each with a claw.
      for (const x of [13, 23]) {
        const y = Math.round(middle(x)) + 3;
        put(x, y, "d");
        put(x - 1, y, "d");
        put(x - 1, y + 1, "y");
        put(x - 2, y + 1, "y");
      }
      return [pose, cells.map((row) => row.join(""))];
    }),
  );
}
const mixed = (a, b, part) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(Number.parseInt(a.slice(i, i + 2), 16) * (1 - part) + Number.parseInt(b.slice(i, i + 2), 16) * part)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const inkOf = (name) => {
  const { ink } = PETS[name] ?? HATS;
  return { ...PROPS, k: "#2A2726", Z: "#E3E7EE", z: mixed(Object.values(ink)[0], "#2A2726", 0.45), ...ink };
};
// Where the middle of its head is in such a drawing, from its left side, and how far up its top, where a hat sits. Null for one with its head under water.
function headOf(name, rows) {
  const eyes = new Set([EYES[name] ?? "k", "z"]),
    // The first row with one in it: what's further down is a nose.
    seen = rows.map((row) => [...row].flatMap((own, x) => (eyes.has(own) ? [x] : []))).find(({ length }) => length);
  if (!seen) return null;
  const x = seen.reduce((sum, one) => sum + one, 0) / seen.length,
    y = rows.findIndex((row) => [Math.floor(x), Math.ceil(x)].some((at) => (row[at] ?? ".") !== "."));
  return [x + 0.5, rows.length - y];
}
// The cells of a sheet as they're put on it, and those as a drawing: each color one path, and under it a thin dark edge around whatever is there.
class Sheet {
  constructor(ink) {
    this.ink = ink;
    this.cells = new Map(); // { "x y": its letter }
  }
  // `rows` with its feet over `foot`, from `left` on.
  put(rows, left, foot) {
    for (const [y, row] of rows.entries())
      for (const [x, own] of [...row].entries()) {
        if (own === ".") continue;
        if (!this.ink[own]) throw new Error(`No ink "${own}"`);
        this.cells.set(`${left + x} ${foot - rows.length + y}`, own);
      }
  }
  svg(across, down) {
    const has = (x, y) => this.cells.has(`${x} ${y}`),
      colors = new Map(),
      edge = [];
    for (const [at, own] of this.cells) {
      const [x, y] = at.split(" ").map(Number);
      colors.set(own, [...(colors.get(own) ?? []), [x, y]]);
      // In px, two to a cell: along each side with nothing beside it.
      if (!has(x, y - 1)) edge.push(`M${2 * x} ${2 * y - 1}h2v1h-2z`);
      if (!has(x, y + 1)) edge.push(`M${2 * x} ${2 * y + 2}h2v1h-2z`);
      if (!has(x - 1, y)) edge.push(`M${2 * x - 1} ${2 * y}h1v2h-1z`);
      if (!has(x + 1, y)) edge.push(`M${2 * x + 2} ${2 * y}h1v2h-1z`);
    }
    const paths = [...colors].map(([own, cells]) => {
      let d = "";
      const all = cells.toSorted((a, b) => a[1] - b[1] || a[0] - b[0]);
      for (let i = 0, n = 1; i < all.length; i += n) {
        const [x, y] = all[i];
        n = 1;
        while (all[i + n]?.[1] === y && all[i + n][0] === x + n) n++;
        d += `M${2 * x} ${2 * y}h${2 * n}v2h-${2 * n}z`;
      }
      return `<path fill="${this.ink[own]}" d="${d}"/>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * across}" height="${2 * down}" viewBox="0 0 ${2 * across} ${2 * down}"><path fill="#1d211c" opacity=".45" d="${edge.join("")}"/>${paths.join("")}</svg>\n`;
  }
}
const flipped = (rows, wide) => rows.map((row) => [...row.padEnd(wide, ".")].reverse().join(""));
// Each drawing has a box of its own with a cell of nothing around it, side by side in the order of `heads`, and under those the same looking left. The near ones
// are over the far ones. What the hills go by is `facts`, in cells: how `wide` and `tall` it stands, how far a drawing goes `past` that on either side, how
// `high` a box is, how far down the first starts (`top`), and where its head is in each pose. The whole is `across` by `down`.
export function sheetOf(name) {
  const sheet = new Sheet(inkOf(name)),
    facts = {};
  let [across, down] = [0, 0];
  for (const size of ["near", "far", "air"].filter((one) => PETS[name][one])) {
    const poses = posesOf(name, size),
      [first] = Object.values(poses),
      [wide, tall] = [wideOf(first), first.length],
      past = 1 + Math.max(...Object.values(poses).map((rows) => wideOf(rows) - wide)),
      high = 2 + Math.max(...Object.values(poses).map(({ length }) => length)),
      box = wide + 2 * past;
    Object.values(poses).forEach((rows, i) => {
      const its = wideOf(rows);
      sheet.put(rows, i * box + past, down + high - 1);
      sheet.put(flipped(rows, its), i * box + past + wide - its, down + 2 * high - 1);
    });
    facts[size] = {
      wide,
      tall,
      past,
      high,
      top: down,
      heads: Object.fromEntries(
        Object.entries(poses).map(([pose, rows]) => [pose, headOf(pose === "ghost" ? "ghost" : name, rows)]),
      ),
    };
    across = Math.max(across, Object.keys(poses).length * box);
    down += 2 * high;
  }
  return { svg: sheet.svg(across, down), facts: { across, down, ...facts } };
}
// All the hats beside each other, the near ones over the far ones, with where each is as [left, top, wide, tall].
export function hatSheet() {
  const sheet = new Sheet(HATS.ink),
    facts = {};
  let [across, down] = [0, 0];
  for (const size of ["near", "far"]) {
    let left = 1;
    const high = 2 + Math.max(...Object.values(HATS[size]).map(({ length }) => length));
    for (const [hat, rows] of Object.entries(HATS[size])) {
      sheet.put(rows, left, down + high - 1);
      (facts[hat] ??= {})[size] = [left, down + high - 1 - rows.length, wideOf(rows), rows.length];
      left += wideOf(rows) + 2;
    }
    across = Math.max(across, left);
    down += high;
  }
  return { svg: sheet.svg(across, down), facts: { across, down, ...facts } };
}
// All the files that come of it, by name.
export function petFiles() {
  const sheets = Object.keys(PETS).map((name) => [name, sheetOf(name)]),
    hats = hatSheet(),
    lines = [...sheets, ["hats", hats]].map(([name, { facts }]) => `  ${name}: ${JSON.stringify(facts)},`);
  return [
    ...[...sheets, ["hats", hats]].map(([name, { svg }]) => ({ name: `hills-${name}.svg`, its: svg })),
    {
      name: "../../shared/hills-sizes.js",
      its: `// What's where in the sheets of the hills' miniatures, in cells. Made with them from herdr-app/pets.mjs, which says what each is.\n// prettier-ignore\nexport const SIZES = {\n${lines.join("\n")}\n};\n`,
    },
  ];
}
