"""Measure the supplied three-link 3MFs in their print frame (NumPy, Shapely 2)."""
from math import cos, radians, sin
from pathlib import Path
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

import numpy as np
import shapely as geo
from shapely.affinity import rotate, translate

PRINT = Path(__file__).resolve().parents[1] / "print"
PITCH = 11.2
ORIGIN = geo.Point(0, 0)


def sections(path):
    """Link 01 points along +X. Register to its exposed pin, independent of bed placement."""
    with ZipFile(path) as package:
        tree = ElementTree.fromstring(package.read("3D/3dmodel.model"))
    vertices = np.array([[float(v.get(k)) for k in "xyz"] for v in tree.iterfind(".//{*}vertex")])
    faces = np.array([[int(f.get("v" + k)) for k in "123"] for f in tree.iterfind(".//{*}triangle")])
    # Fit the centre of the exposed half of the waist to avoid relying on triangle order.
    rim = vertices[(vertices[:, 0] > vertices[:, 0].max() - 2) &
                   np.isclose(vertices[:, 2], 5.6), :2]
    x, y, _ = np.linalg.lstsq(np.c_[2 * rim, np.ones(len(rim))], (rim**2).sum(axis=1), rcond=None)[0]
    vertices[:, :2] -= (x - PITCH, y)
    tri = vertices[faces]
    lo, hi = tri.min(axis=1)[:, 2], tri.max(axis=1)[:, 2]

    def section(z):
        # Cut away from horizontal triangle edges. Each triangle contributes a segment.
        cut = tri[(lo < z) & (hi > z)]
        other = np.roll(cut, -1, axis=1)
        mask = (cut[:, :, 2] < z) != (other[:, :, 2] < z)
        a, b = cut[mask], other[mask]
        uv = a[:, :2] + ((z - a[:, 2:]) / (b - a)[:, 2:]) * (b - a)[:, :2]
        lines = geo.linestrings(uv.round(7).reshape(-1, 2, 2))
        rings = geo.get_parts(geo.polygonize(lines))
        assert len(rings) == 3, (path, z, len(rings))
        return max(rings, key=lambda p: p.bounds[2])

    return section, (x - PITCH, y)


def throat(socket):
    # Align the opening bisector with -X, then measure between the two lips.
    profile = rotate(socket, 18, origin=ORIGIN)
    top = profile.intersection(geo.box(-6, 0, -1, 6))
    bottom = profile.intersection(geo.box(-6, -6, -1, 0))
    return top.distance(bottom)


def moving(link, bend):
    return rotate(translate(link, -PITCH), -bend, origin=ORIGIN)


def check_exit(cut, wrap):
    """Try to carry the pin centre across the line between the two lip tips."""
    socket = rotate(cut(2), 18, origin=ORIGIN)
    x = -2.8 * cos(radians((360 - wrap) / 2))
    # In this section the pin remains cylindrical throughout the allowed axial play.
    # The 51 rays cover the widest opening, including both edges.
    across = x * np.tan(np.radians(np.arange(-50, 51, 2)))
    for dz in (-0.60, 0, 0.60):
        link = cut(2 - dz)
        for angle in (0, 18, 36):
            pin = rotate(moving(link, angle), 18, origin=ORIGIN)
            assert pin.distance(socket) > 0.060
            assert all(translate(pin, x, y).intersects(socket) for y in across)
    print("  459 positions across the mouth blocked")


def check_sliced(path, centre):
    """Estimate the rounded lips at the 30–01 seam from the slicer's outer paths."""
    from toolpaths import layers

    x, y = centre
    margins = []
    with path.open() as source:
        for z, paths in layers(source):
            # Reconstruct the outer silhouettes using the declared line widths.
            profiles = [geo.Polygon([(u - x, v - y) for u, v in points]).buffer(w / 2, quad_segs=32)
                        for kind, w, points in paths if kind == "External perimeter"]
            pin, = [p for p in profiles if p.contains(ORIGIN)]
            socket, = [p for p in profiles if p.contains(geo.Point(4.5, 0))]
            width = throat(socket)
            diameter = 2 * pin.exterior.distance(ORIGIN)
            margins.append(diameter - width)
            if z in (0.2, 2, 7, 12):
                print(f"  Z {z:4.1f}   sliced mouth {width:.3f}   pin {diameter:.3f}   Δ {margins[-1]:+.3f}")
    # First-layer elephant foot compensation pulls both walls back.
    assert len(margins) == 70 and min(margins[1:]) > 0
    print(f"  minimum above first layer {min(margins[1:]):.3f}")


def audit(name, wrap, gcode_dir):
    cut, centre = sections(PRINT / name)
    print(name, wrap)
    for z, radius in [(2, 2.3), (7, 3.25), (12, 2.3)]:
        link = cut(z)
        bore = link.distance(ORIGIN)
        pin = 2 * link.exterior.distance(geo.Point(PITCH, 0))
        gap = throat(link)
        assert abs(bore - radius - 0.50) < 0.005 and abs(pin - 2 * radius) < 0.005
        assert abs(gap - 2 * (radius + 0.50) * sin(radians((360 - wrap) / 2))) < 0.005
        assert gap < pin
        print(f"  Z {z:2}   mouth {gap:.3f}   inscribed pin {pin:.3f}   difference {pin-gap:.3f}")

    check_exit(cut, wrap)
    # Cut just inside the cylindrical ends of the bore to test the stops.
    for sign in (-1, 1):
        z = 7 + sign * 3.001
        socket = cut(z)
        offset = cut(z - sign * 0.60)
        forced = cut(z - sign * 1.20)
        distances = []
        for bend in range(37):
            distances.append(socket.distance(moving(offset, bend)))
            assert socket.intersection(moving(forced, bend)).area > 0
        assert min(distances) > 0.060
        print(f"  Z shift {sign*0.6:+.2f}   section gap {min(distances):.3f}   {sign*1.2:+.2f} blocked")
    if gcode_dir:
        check_sliced(gcode_dir / Path(name).with_suffix(".gcode"), centre)


if __name__ == "__main__":
    directory = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    for filename, angle in [("coupon-a.3mf", 262), ("coupon.3mf", 270), ("coupon-c.3mf", 274)]:
        audit(filename, angle, directory)
