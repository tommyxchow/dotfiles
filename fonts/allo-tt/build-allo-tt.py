"""Builds the six "Allo TT" files from an unpacked Allo v1.2.5 release, and three "Allo TT Tabular" ones from those.

    python build-allo-tt.py <path to Allo-1.2.5> <output folder>
    python build-allo-tt.py tabular <folder with the Allo TT files>    only the second three

Needs fontTools (built with 4.63). Nothing here draws or changes a letter:

- Regular, Medium, SemiBold and Bold are fixed weights (400, 500, 600, 700) taken from the
  release's own TrueType variable file, fonts/variable/AlloVariable.ttf, at its default
  optical size (14) and roundness (50), the settings the release's static files use.
- Italic and Bold Italic are the release's Allo-Oblique.otf and Allo-BoldOblique.otf with
  their PostScript curves converted to TrueType curves, to within 1 font unit (the em is
  2048 units).

Why: Windows snaps the stems of PostScript-outline (CFF) fonts to whole pixels, so Allo's
shipped .otf files draw half bold at 16px and uneven at 13 and 14px in Herdr. TrueType
outlines are not snapped that way.

Allo TT Tabular is Allo TT with its tabular digits (the tnum feature) as the plain ones, all as wide
as each other, since Herdr can't turn a font's features on. The font's own feature picks a 1 with a foot,
which fills that width where the plain 1 leaves a gap. It has only the weights numbers draw in.

Every file is named for its family, and the STAT table is dropped: Windows folds a STAT's extra
axis names into the family name, and Herdr then can't find the family.
"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont, newTable
from fontTools.varLib import instancer
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

FAMILY = "Allo TT"
NOTE = "Allo TT is Allo 1.2.5 by Josh Puckett converted to TrueType outlines; the letter shapes are unchanged."
TABULAR = "Allo TT Tabular"
TABULAR_STYLES = ("Regular", "Medium", "SemiBold")
# style: (weight class, bold, italic)
STYLES = {"Regular": (400, False, False), "Medium": (500, False, False), "SemiBold": (600, False, False),
          "Bold": (700, True, False), "Italic": (400, False, True), "Bold Italic": (700, True, True)}


def name_it(font, style, family=FAMILY, note=NOTE):
    weight, bold, italic = STYLES[style]
    names = font["name"]
    keep = {0: names.getDebugName(0), 5: names.getDebugName(5), 9: names.getDebugName(9), 11: names.getDebugName(11),
            13: names.getDebugName(13), 14: names.getDebugName(14)}
    names.names = []
    basic = style in ("Regular", "Bold", "Italic", "Bold Italic")  # the four styles a plain family holds
    values = {1: family if basic else f"{family} {style}", 2: style if basic else "Regular",
              3: f"{family} {style} 1.205", 4: f"{family} {style}", 6: f"{family.replace(' ', '')}-{style.replace(' ', '')}",
              10: note}
    if not basic:
        values[16], values[17] = family, style
    for i, v in {**keep, **values}.items():
        if v:
            names.setName(v, i, 3, 1, 0x409)
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    os2.fsSelection = (os2.fsSelection & ~0x161) | (0x01 if italic else 0) | (0x20 if bold else 0) | (0x40 if style == "Regular" else 0)
    font["head"].macStyle = (1 if bold else 0) | (2 if italic else 0)
    for table in ("STAT", "avar", "MVAR", "HVAR"):
        if table in font:
            del font[table]


def from_variable(variable, weight):
    font = TTFont(variable)
    axes = {a.axisTag: a.defaultValue for a in font["fvar"].axes}
    axes["wght"] = weight
    return instancer.instantiateVariableFont(font, axes)


def to_truetype(otf):
    font = TTFont(otf)
    glyphs, order = font.getGlyphSet(), font.getGlyphOrder()
    glyf = newTable("glyf")
    glyf.glyphOrder, glyf.glyphs = order, {}
    for name in order:
        pen = TTGlyphPen(glyphs)
        glyphs[name].draw(Cu2QuPen(pen, 1.0, reverse_direction=True))
        glyf.glyphs[name] = pen.glyph()
    font["loca"], font["glyf"] = newTable("loca"), glyf
    del font["CFF "]
    if "VORG" in font:
        del font["VORG"]
    maxp = font["maxp"]
    maxp.tableVersion = 0x00010000
    for field in ("maxPoints", "maxContours", "maxCompositePoints", "maxCompositeContours", "maxTwilightPoints", "maxStorage",
                  "maxFunctionDefs", "maxInstructionDefs", "maxStackElements", "maxSizeOfInstructions", "maxComponentElements", "maxComponentDepth"):
        setattr(maxp, field, 0)
    maxp.maxZones = 1
    post = font["post"]
    post.formatType, post.extraNames, post.mapping, post.glyphOrder = 2.0, [], {}, None
    font.sfntVersion = "\x00\x01\x00\x00"
    return font


def tabular(folder):
    for style in TABULAR_STYLES:
        font = TTFont(folder / f"AlloTT-{style}.ttf")
        gsub = font["GSUB"].table
        tnum = {i for r in gsub.FeatureList.FeatureRecord if r.FeatureTag == "tnum" for i in r.Feature.LookupListIndex}
        swap = {}
        for i in tnum:
            for sub in gsub.LookupList.Lookup[i].SubTable:
                swap.update(getattr(sub, "ExtSubTable", sub).mapping)
        for table in font["cmap"].tables:
            for digit in range(ord("0"), ord("9") + 1):
                if digit in table.cmap:
                    name = table.cmap[digit]  # Two tables can share one map, so a digit may be swapped already.
                    table.cmap[digit] = swap.get(name, name)
        widths = {font["hmtx"][font.getBestCmap()[digit]][0] for digit in range(ord("0"), ord("9") + 1)}
        if len(widths) != 1:
            sys.exit(f"{style}: the tabular digits come in {len(widths)} widths")
        name_it(font, style, TABULAR, f"{TABULAR} is {FAMILY} with its tabular digits as the default ones. {NOTE}")
        path = folder / f"AlloTTTabular-{style}.ttf"
        font.save(path)
        print(f"{path.name}  {path.stat().st_size // 1024} KB  a digit is {widths.pop() / font['head'].unitsPerEm:.3f}em")


def main(release, out):
    release, out = Path(release), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    variable = release / "fonts/variable/AlloVariable.ttf"
    plan = [("Regular", lambda: from_variable(variable, 400)), ("Medium", lambda: from_variable(variable, 500)),
            ("SemiBold", lambda: from_variable(variable, 600)), ("Bold", lambda: from_variable(variable, 700)),
            ("Italic", lambda: to_truetype(release / "fonts/otf/Allo-Oblique.otf")),
            ("Bold Italic", lambda: to_truetype(release / "fonts/otf/Allo-BoldOblique.otf"))]
    for style, make in plan:
        font = make()
        version = font["name"].getDebugName(5)
        if "1.205" not in version:
            sys.exit(f"{style}: this is {version}, not Allo 1.205 (the 1.2.5 release)")
        name_it(font, style)
        path = out / f"AlloTT-{style.replace(' ', '')}.ttf"
        font.save(path)
        print(f"{path.name}  {path.stat().st_size // 1024} KB")
    tabular(out)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    if sys.argv[1] == "tabular":
        tabular(Path(sys.argv[2]))
    else:
        main(sys.argv[1], sys.argv[2])
