"""Measure separate, unrotated trial parts sliced with print/slicing.ini (absolute XYZ and E)."""

import json
import sys
from pathlib import Path

import numpy as np
import shapely as geo
from shapely.affinity import rotate, translate

LEVELS = (0.2, 1.6, 3.0)


def read_moves(path):
    layers = {height: [] for height in LEVELS}
    x = y = e = 0.0
    z = width = None
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith(";Z:"):
            z = float(line[3:])
        elif line.startswith(";WIDTH:"):
            width = float(line[7:])
        elif line.startswith("G92 E"):
            e = float(line.split()[1][1:])
        elif line.startswith(("G2 ", "G3 ", "G91", "M83")):
            raise ValueError("Use linear moves and absolute axes with absolute extrusion")
        elif line.startswith(("G0 ", "G1 ")):
            fields = {
                word[0]: float(word[1:])
                for word in line.partition(";")[0].split()[1:]
                if word[0] in "XYE"
            }
            a, b, c = fields.get("X", x), fields.get("Y", y), fields.get("E", e)
            if z in layers and c > e and (a, b) != (x, y):
                assert width and 0 < width < 1
                layers[z].append((x, y, a, b, width))
            x, y, e = a, b, c
    offset = np.zeros(2)
    if path.stem == "lever":
        source = Path(__file__).parent / "parts" / "lever.turnery.json"
        sketch = json.loads(source.read_text(encoding="utf-8"))["features"][0]
        corners = np.array(sketch["shapes"][0]["points"])
        offset = (corners.max(axis=0) + corners.min(axis=0)) / 2
    return {z: register(np.asarray(lines), offset) for z, lines in layers.items()}


def register(lines, offset):
    # Slicers may centre an asymmetric part on the paths instead of its CAD
    # bounding box. Register on the innermost perimeter of the running bore.
    starts = lines[:, :2]
    centre = (starts.min(axis=0) + starts.max(axis=0)) / 2 - offset
    for _ in range(3):
        r = np.linalg.norm(starts - centre, axis=1)
        points = starts[r < r.min() + 0.32]
        assert len(points) >= 10
        centre = np.linalg.lstsq(
            np.c_[2 * points, np.ones(len(points))], (points**2).sum(axis=1), rcond=None
        )[0][:2]
    lines[:, :4] -= np.tile(centre, 2)
    return lines


def cut(lines, lo, hi):
    ends = lines[:, :4].reshape(-1, 2, 2)
    near = ((ends.min(axis=1) < hi) & (ends.max(axis=1) > lo)).all(axis=1)
    assert near.any()
    return geo.union_all(geo.buffer(geo.linestrings(ends[near]), lines[near, 4] / 2, quad_segs=6))


def audit(directory):
    samples = {
        n: read_moves(directory / (n + ".gcode"))
        for n in ("gauge", "lever", "pinion", "fourth", "escape")
    }
    for z in LEVELS:
        gauge = cut(samples["gauge"][z], [-16, -3], [16, 3])
        bores = [2 * gauge.distance(geo.Point(x, 0)) for x in (-12, 0, 12)]
        slot = cut(samples["lever"][z], [19, -3], [21, 3])
        width = 2 * slot.distance(geo.Point(20, 0))
        fork = cut(samples["lever"][z], [-15, -20], [-3, -9])
        tooth = cut(samples["escape"][z], [24, -7], [32, 7])
        entry = translate(rotate(fork, -7.5, origin=(0, 0)), 35).distance(
            rotate(tooth, -29.4, origin=(0, 0))
        )
        pinion = cut(samples["pinion"][z], [-11, -11], [11, 11])
        fourth = cut(samples["fourth"][z], [-13, 29], [13, 36])
        mesh = rotate(pinion, 15, origin=(0, 0)).distance(translate(fourth, 0, -42))
        print(z, *[round(v, 4) for v in [*bores, width, entry, mesh]])
        assert 3 < bores[0] < bores[1] < bores[2] < 3.4
        assert 3 < width < 3.3 and 0 < entry < 0.15 and 0.08 < mesh < 0.25


if __name__ == "__main__":
    print("Z   gauge holes (3)       slot    approach  mesh   [mm]")
    audit(Path(sys.argv[1]))
