"""Check PrusaSlicer text G-code made with ../print/slicing.ini (Shapely 2 and NumPy)."""
from pathlib import Path
import re
import sys

import numpy as np
import shapely as geo


def layers(source):
    """Collect continuous positive-E moves, retaining the width of each run."""
    paths = []
    point = (0, 0)
    width = kind = height = None
    drawing = relative = False
    for line in source:
        if line.startswith(";Z:"):
            if paths:
                yield height, paths
            paths, height = [], float(line[3:])
        elif line.startswith(";TYPE:"):
            kind = line[6:].strip()
            assert "Support" not in kind and "Brim" not in kind, kind
        elif line.startswith(";WIDTH:"):
            width = float(line[7:])
        elif line.startswith(("M82", "M83")):
            relative = line.startswith("M83")
        elif line.startswith(("G2 ", "G3 ", "G91")):
            raise ValueError("Use straight segments and absolute XY")
        elif line.startswith(("G0 ", "G1 ")):
            fields = dict(re.findall(r"([XYE])(-?[.\d]+)", line.partition(";")[0]))
            dest = float(fields.get("X", point[0])), float(fields.get("Y", point[1]))
            if dest != point:
                if float(fields.get("E", 0)) > 0:
                    assert relative and height and width and kind
                    if not drawing or paths[-1][:2] != (kind, width):
                        paths.append((kind, width, [point]))
                    paths[-1][2].append(dest)
                    drawing = True
                else:
                    drawing = False
                point = dest
        else:
            continue
        if line.startswith((";Z:", ";TYPE:", ";WIDTH:")):
            drawing = False
    if paths:
        yield height, paths


def footprints(paths, count):
    # Each link has a single connected outline even at the two tapers.
    outlines = [geo.Polygon(p) for kind, _, p in paths if kind == "External perimeter"]
    assert len(outlines) == count and all(p.is_valid for p in outlines), len(outlines)
    lines = [geo.LineString(p) for _, _, p in paths]
    owners = geo.STRtree(outlines).nearest(geo.get_point(lines, 0))
    # A slight overestimate covers the polygonal approximation of a round bead.
    beads = geo.buffer(lines, [w / 2 + 0.003 for _, w, _ in paths], quad_segs=8)
    prints = [geo.union_all(beads[owners == i]) for i in range(count)]
    assert all(p.geom_type == "Polygon" and p.area > 40 for p in prints)
    return np.array(prints)


def spacing(a, b):
    # Check all pairs whose boxes are within 1 mm. The rest clear that bound.
    i, j = geo.STRtree(a).query(geo.envelope(geo.buffer(b, 1)))
    other = i != j
    return geo.distance(a[j[other]], b[i[other]]).min()


def audit(path, count):
    previous = None
    within, across = [], []
    with path.open() as source:
        for z, paths in layers(source):
            pieces = footprints(paths, count)
            if previous is not None:
                # The slicer may reverse the order of islands on the next layer.
                order = geo.STRtree(geo.centroid(pieces)).nearest(geo.centroid(previous))
                assert len(set(order)) == count
                pieces = pieces[order]
                assert np.all(geo.intersects(previous, pieces))
                across.append((spacing(previous, pieces), z))
            within.append((spacing(pieces, pieces), z))
            previous = pieces
    assert len(within) == 70 and z == 14 and min(within)[0] > 0 and min(across)[0] > 0
    print(f"{path.name}  {count} islands × {len(within)} layers")
    for title, pairs in [("same layer", within), ("neighbouring layers", across)]:
        gap, z = min(pairs)
        print(f"  {title}  {gap:.3f} mm at Z {z:.2f}")


if __name__ == "__main__":
    track, coupon, *variants = sys.argv[1:]
    audit(Path(track), 30)
    for path in [coupon, *variants]:
        audit(Path(path), 3)
