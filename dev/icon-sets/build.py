"""Builds the optional icon sets of Mirokogram: fonts that redraw a part of `src/styles/icons.woff2`.

    pip install fonttools brotli
    python3 dev/icon-sets/build.py <folder with unpacked npm packages>

The folder holds `phosphor` (@phosphor-icons/core), `material` (@material-symbols/svg-400) and `pixel` (pixelarticons).
Run again after `npm run build:icons`: codes of the icons shift when icons are added.
"""
import re
import sys
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib import SVGPath

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(sys.argv[1])
OUTPUT = ROOT / 'src/assets/icon-sets'
EM = 1024

# These come in pairs that differ by being filled
OUTLINES = {'heart-outline', 'star-outline', 'star-regular', 'eye-outline', 'eye-crossed-outline'}
# Their filled versions are a box around the same line
LINES = {
    'more', 'search', 'attach', 'link', 'link-broken', 'language', 'zoom-in', 'zoom-out', 'hashtag', 'mention', 'check', 'close',
    'add', 'remove', 'up', 'down', 'next', 'previous', 'hamburger', 'text', 'code', 'arrow-left', 'arrow-right', 'arrow-down',
    'bold', 'italic', 'underlined', 'strikethrough', 'bullet-list', 'numbered-list', 'sort-by-number', 'sort-by-date',
}
FILLED = {'heart', 'star', 'star-regular-filled', 'check-filled', 'play', 'pause', 'stop', 'select-filled'}


def phosphor(weight):
    def find(name, names):
        used = weight
        if name in OUTLINES and weight == 'fill':
            used = 'regular'
        elif name in LINES and weight == 'fill':
            used = 'bold'
        elif name in FILLED:
            used = 'fill'
        suffix = '' if used == 'regular' else f'-{used}'
        return SOURCE / 'phosphor/assets' / used / f'{names[0]}{suffix}.svg'
    return find


def material(style):
    def find(name, names):
        is_filled = name in FILLED or name.endswith('-filled')
        return SOURCE / 'material' / style / f"{names[1]}{'-fill' if is_filled else ''}.svg"
    return find


def pixel(name, names):
    return SOURCE / 'pixel/svg' / f'{names[2]}.svg'


SETS = {
    'thin': (phosphor('light'), 1),
    'bold': (phosphor('bold'), 1),
    'solid': (phosphor('fill'), 1),
    'round': (material('rounded'), 1.08),
    'pixel': (pixel, 1.04),
}


def draw(path, scale):
    svg = path.read_text()
    x, y, width, height = map(float, re.search(r'viewBox="([^"]+)"', svg)[1].split())
    ratio = EM / height * scale
    margin = (EM - EM * scale) / 2
    glyph = TTGlyphPen(None)
    pen = TransformPen(Cu2QuPen(glyph, max_err=1, reverse_direction=True), (
        ratio, 0, 0, -ratio, margin - x * ratio, EM - margin + y * ratio,
    ))
    SVGPath.fromstring(svg.encode()).draw(pen)
    return glyph.glyph()


def to_ranges(codes):
    ranges = []
    for code in sorted(codes):
        if ranges and ranges[-1][1] == code - 1:
            ranges[-1][1] = code
        else:
            ranges.append([code, code])
    return ', '.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in ranges)


def main():
    codes = {
        name: int(code, 16)
        for name, code in re.findall(r'"([\w-]+)": "\\([0-9a-f]+)"', (ROOT / 'src/styles/icons.scss').read_text())
    }
    lines = [line.split() for line in (Path(__file__).parent / 'map.txt').read_text().splitlines()]
    rows = [(line[0], line[1:]) for line in lines if line and line[0] != '#']
    unknown = [name for name, _ in rows if name not in codes]
    print('not in the app:', unknown)

    OUTPUT.mkdir(parents=True, exist_ok=True)
    ranges = {}
    for key, (find, scale) in SETS.items():
        glyphs = {'.notdef': TTGlyphPen(None).glyph()}
        cmap = {}
        for name, names in rows:
            path = find(name, names)
            if name not in codes or '-.svg' == path.name:
                continue
            if not path.exists():
                print(key, 'has no', path.name)
                continue
            glyphs[name] = draw(path, scale)
            cmap[codes[name]] = name

        font = FontBuilder(EM, isTTF=True)
        font.setupGlyphOrder(list(glyphs))
        font.setupCharacterMap(cmap)
        font.setupGlyf(glyphs)
        table = font.font['glyf']
        font.setupHorizontalMetrics({name: (EM, table[name].xMin if hasattr(table[name], 'xMin') else 0) for name in glyphs})
        font.setupHorizontalHeader(ascent=EM, descent=0)
        font.setupNameTable({'familyName': f'Mirokogram {key}', 'styleName': 'Regular'})
        font.setupOS2(sTypoAscender=EM, sTypoDescender=0, usWinAscent=EM, usWinDescent=0)
        font.setupPost()
        font.font['head'].created = font.font['head'].modified = 3786912000
        font.font.recalcTimestamp = False
        font.font.flavor = 'woff2'
        font.save(OUTPUT / f'{key}.woff2')
        ranges[key] = to_ranges(cmap)
        print(key, len(cmap), (OUTPUT / f'{key}.woff2').stat().st_size)

    body = '\n'.join(f"  {key}: {{\n    url: {key}Url,\n    range: {chunk(value)},\n  }}," for key, value in ranges.items())
    imports = '\n'.join(f"import {key}Url from '../assets/icon-sets/{key}.woff2';" for key in sorted(SETS))
    (ROOT / 'src/plugins/iconSetFonts.ts').write_text(
        f"{imports}\n\n// Generated by `dev/icon-sets/build.py`\n\n"
        f"export const ICON_SET_FONTS: Record<string, {{ url: string; range: string }}> = {{\n{body}\n}};\n")


def chunk(value):
    lines, line = [], ''
    for part in value.split(', '):
        if len(line) + len(part) > 90:
            lines.append(line)
            line = ''
        line += f'{part}, '
    lines.append(line.rstrip(', '))
    return "\n      + ".join(f"'{item}'" for item in lines)


main()
