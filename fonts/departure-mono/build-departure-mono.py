"""Turns the official Departure Mono release into TrueType, with no letter changed.

    python build-departure-mono.py <DepartureMono-Regular.otf from the v1.500 release> <output .ttf>

Needs fontTools (built with 4.63). Herdr's panels load only .ttf files of ours, since Windows snaps the stems of
PostScript outlines to whole pixels (see ../allo-tt/build-allo-tt.py). Every outline here is made of straight lines,
so nothing is rounded on the way.
"""
import sys
from fontTools.ttLib import TTFont, newTable
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen


def main(source, target):
    font = TTFont(source)
    glyphs, drawn = font.getGlyphSet(), {}
    for name in font.getGlyphOrder():
        seen, pen = RecordingPen(), TTGlyphPen(None)
        glyphs[name].draw(seen)
        assert all(step != "curveTo" for step, _ in seen.value), f"{name} has a curve"
        glyphs[name].draw(pen)
        drawn[name] = pen.glyph()
    font["loca"], font["glyf"] = newTable("loca"), newTable("glyf")
    font["glyf"].glyphOrder, font["glyf"].glyphs = font.getGlyphOrder(), drawn
    for name, glyph in drawn.items():
        glyph.recalcBounds(font["glyf"])
        font["hmtx"][name] = (font["hmtx"][name][0], getattr(glyph, "xMin", 0))
    maxp = font["maxp"]
    maxp.tableVersion = 0x00010000
    for key, value in dict(maxZones=1, maxTwilightPoints=0, maxStorage=0, maxFunctionDefs=0, maxInstructionDefs=0,
                           maxStackElements=0, maxSizeOfInstructions=0, maxComponentElements=0).items():
        setattr(maxp, key, value)
    del font["CFF "]
    if "VORG" in font:
        del font["VORG"]
    font["post"].formatType = 3.0  # Without the glyphs' names, which nothing here reads.
    font.sfntVersion = "\000\001\000\000"
    font["name"].setName("Departure Mono 1.500 by Helena Zhang, converted to TrueType outlines; the letters are unchanged.",
                         10, 3, 1, 0x409)
    font.save(target)


main(*sys.argv[1:])
