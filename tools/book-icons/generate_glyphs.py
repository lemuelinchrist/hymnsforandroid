#!/usr/bin/env python3
"""Generates Android VectorDrawable XMLs for all hymn book icons.

Reads the book codes from HymnGroup.java and writes into app/src/main/res/drawable/:
  - book_icon_border.xml  (outer rounded square, 364x364 viewport, tintable)
  - book_icon_fill.xml    (inner rounded square, 364x364 viewport, tintable)
  - book_glyph_<code>.xml (C059-Roman serif vector outline of each uppercase book code,
                           optically centered at (182, 182) in pure white #FFFFFFFF)

BookIcons.java layers these three VectorDrawables at runtime and tints the border and
fill dynamically from the book's color (or a user-selected custom color).

Usage:
    python3 tools/book-icons/generate_glyphs.py [--font /path/to/C059-Roman.otf]

Requires:
    pip install fonttools
    C059-Roman.otf (on Debian/Ubuntu: fonts-urw-base35)
"""

import argparse
import os
import re
import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
HYMN_GROUP_JAVA = os.path.join(
    ROOT, "app", "src", "main", "java", "com", "lemuelinchrist", "android", "hymns", "HymnGroup.java"
)
DRAWABLE_DIR = os.path.join(ROOT, "app", "src", "main", "res", "drawable")
DEFAULT_FONT = "/usr/share/fonts/opentype/urw-base35/C059-Roman.otf"

VIEW_SIZE = 364.0
BORDER_PATH = (
    "M64,0 H300 A64,64 0 0,1 364,64 V300 A64,64 0 0,1 300,364 "
    "H64 A64,64 0 0,1 0,300 V64 A64,64 0 0,1 64,0 Z"
)
FILL_PATH = (
    "M66,12 H298 A54,54 0 0,1 352,66 V298 A54,54 0 0,1 298,352 "
    "H66 A54,54 0 0,1 12,298 V66 A54,54 0 0,1 66,12 Z"
)


def read_book_codes():
    """Return every HymnGroup enum code in declaration order."""
    with open(HYMN_GROUP_JAVA, encoding="utf-8") as f:
        src = f.read()
    rgb = r"Color\.rgb\(\s*0x[0-9A-Fa-f]{2}\s*,\s*0x[0-9A-Fa-f]{2}\s*,\s*0x[0-9A-Fa-f]{2}\s*\)"
    pat = re.compile(r'^\s+([A-Z]{1,3})\(\s*"[^"]+"\s*,\s*' + rgb + r"\s*,\s*" + rgb, re.M)
    codes = [m.group(1) for m in pat.finditer(src)]
    if not codes:
        raise RuntimeError(f"No HymnGroup constants found in {HYMN_GROUP_JAVA}")
    return codes


def format_num(v):
    s = f"{v:.1f}"
    return s[:-2] if s.endswith(".0") else s


def text_to_path_data(text, glyph_set, cmap, hmtx, cap_height=None):
    """Extract an optically centered SVG path string for `text` inside a 364x364 viewport."""
    glyphs = [cmap[ord(ch)] for ch in text]
    tracking = -20.0 if len(text) == 3 else (0.0 if len(text) == 1 else -5.0)

    x_cursor = 0.0
    min_x, min_y, max_x, max_y = 1e9, 1e9, -1e9, -1e9
    positions = []
    for gname in glyphs:
        bp = BoundsPen(glyph_set)
        tp = TransformPen(bp, (1, 0, 0, 1, x_cursor, 0))
        glyph_set[gname].draw(tp)
        if bp.bounds:
            gx0, gy0, gx1, gy1 = bp.bounds
            min_x = min(min_x, gx0)
            min_y = min(min_y, gy0)
            max_x = max(max_x, gx1)
            max_y = max(max_y, gy1)
        positions.append((gname, x_cursor))
        x_cursor += hmtx[gname][0] + tracking

    raw_w = max_x - min_x
    raw_h = max_y - min_y

    if len(text) == 1:
        # Scale single letters against the font's cap height (preserving curved overshoot on
        # C/S/G/J) so flat-barred letters like E don't render larger than round letters.
        max_w, max_h = 215.0, 174.0
        ref_h = cap_height if cap_height else raw_h
    elif len(text) == 2:
        max_w, max_h = 262.0, 162.0
        ref_h = raw_h
    else:
        max_w, max_h = 282.0, 122.0
        ref_h = raw_h

    scale = min(max_w / raw_w, max_h / ref_h)
    scaled_w = raw_w * scale
    scaled_h = raw_h * scale

    tx = (VIEW_SIZE - scaled_w) / 2.0 - min_x * scale
    ty = (VIEW_SIZE - scaled_h) / 2.0 + max_y * scale

    parts = []
    for gname, gx in positions:
        pen = SVGPathPen(glyph_set, ntos=format_num)
        tp = TransformPen(pen, (scale, 0, 0, -scale, gx * scale + tx, ty))
        glyph_set[gname].draw(tp)
        d = pen.getCommands()
        if d:
            parts.append(d)
    return " ".join(parts)


def write_vector_xml(path, path_data, comment):
    xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        f"<!-- {comment} -->\n"
        '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
        '    android:width="36dp"\n'
        '    android:height="36dp"\n'
        '    android:viewportWidth="364"\n'
        '    android:viewportHeight="364">\n'
        '    <path\n'
        '        android:fillColor="#FFFFFFFF"\n'
        f'        android:pathData="{path_data}" />\n'
        "</vector>\n"
    )
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(xml)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--font", default=DEFAULT_FONT, help="Path to C059-Roman.otf")
    args = parser.parse_args()

    if not os.path.exists(args.font):
        sys.exit(f"Font not found: {args.font}")

    os.makedirs(DRAWABLE_DIR, exist_ok=True)
    font = TTFont(args.font)
    glyph_set = font.getGlyphSet()
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    cap_height = float(getattr(font["OS/2"], "sCapHeight", 0) or 0) or None

    write_vector_xml(
        os.path.join(DRAWABLE_DIR, "book_icon_border.xml"),
        BORDER_PATH,
        "Shared outer rounded-square border for book icons (tinted dynamically by BookIcons)",
    )
    write_vector_xml(
        os.path.join(DRAWABLE_DIR, "book_icon_fill.xml"),
        FILL_PATH,
        "Shared inner rounded-square fill for book icons (tinted dynamically by BookIcons)",
    )

    codes = read_book_codes()
    for code in codes:
        path_data = text_to_path_data(code, glyph_set, cmap, hmtx, cap_height=cap_height)
        out = os.path.join(DRAWABLE_DIR, f"book_glyph_{code.lower()}.xml")
        write_vector_xml(
            out,
            path_data,
            f"Generated by tools/book-icons/generate_glyphs.py from C059-Roman for {code}",
        )

    print(f"Generated 2 frame drawables and {len(codes)} glyph drawables in {DRAWABLE_DIR}")


if __name__ == "__main__":
    main()
