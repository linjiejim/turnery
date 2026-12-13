"""Check the default Turnery assembly 3MF, including the metal parts, against the release path."""

import sys
from itertools import combinations
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import manifold3d as solid
import numpy as np
from bracelet import features, load, value


def read_meshes(path, items):
    # A native assembly export retains placement, names and feature order.
    # Print plates are deliberately reoriented and cannot be used here.
    with ZipFile(path) as archive:
        root = ElementTree.fromstring(archive.read("3D/3dmodel.model"))
    assert root.attrib["unit"] == "millimeter"
    result = {}
    for (name, f), obj in zip(items.items(), root.findall("{*}resources/{*}object"), strict=True):
        assert obj.attrib["name"] == f["name"]
        mesh = obj.find("{*}mesh")
        verts = np.array(
            [[v.attrib[a] for a in "xyz"] for v in mesh.find("{*}vertices")], np.float32
        )
        faces = np.array(
            [[t.attrib[a] for a in ("v1", "v2", "v3")] for t in mesh.find("{*}triangles")],
            np.uint32,
        )
        body = solid.Manifold(mesh=solid.Mesh(verts, faces))
        assert not body.is_empty(), name
        result[name] = body
    return result


def pose(f, env):
    r = np.eye(3)
    for step in f.get("rotate", []):
        angle = np.deg2rad(value(step["angle"], env))
        c, s = np.cos(angle), np.sin(angle)
        axis = "XYZ".index(step["axis"])
        rot = np.roll([[1, 0, 0], [0, c, -s], [0, s, c]], (axis, axis), axis=(0, 1))
        r = rot @ r
    return r, np.array([value(x, env) for x in f["at"]])


def test_clearance(bodies, moving):
    # Reject intersections after an AABB broad phase. The 3MF rounds to
    # 0.0001 mm. Only the flush faces on the oblique keeper get extra tolerance.
    bounds = {k: np.array(v.bounding_box()) for k, v in bodies.items()}
    for a, b in combinations(bodies, 2):
        if a not in moving and b not in moving:
            continue
        if (
            np.minimum(bounds[a][3:], bounds[b][3:])
            <= np.maximum(bounds[a][:3], bounds[b][:3]) + 1e-6
        ).any():
            continue
        volume = (bodies[a] ^ bodies[b]).volume()
        limit = 0.001 if {a, b} <= {"keeper", "pullKey", "lockNut"} else 0.0001
        assert volume <= limit, (a, b, volume)


def audit(path):
    tree = load("swiss-lever.turnery-asm.json")
    items = features(tree)
    assert tree["params"]["release"] == tree["params"]["spread"] == 0
    start = read_meshes(path, items)
    watch = list(items)[: list(items).index("northShoe")]
    band = set(items) - set(watch)
    # A deliberately wrong withdrawal in either direction must hit a stop.
    for dx, stop in [(-1, "northLink7"), (3, "keeper")]:
        overlap = (start["pullKey"].translate((dx, 0, 0)) ^ start[stop]).volume()
        assert overlap > 1
        print(f"Key displacement {dx:+} mm blocked at {stop}, overlap {overlap:.2f} mm³")

    def parameters(t):
        env = {}
        for k, v in tree["params"].items():
            env[k] = t if k == "release" else value(v, env)
        return env

    closed = parameters(0)
    poses = {k: pose(items[k], closed) for k in band}
    test_clearance(start, band)
    for t in np.linspace(0.01, 1, 100):
        current = start.copy()
        env = parameters(t)
        moving = band if t > 0.4 else {"pullKey", "keeper", "lockNut"}
        for k in moving:
            r0, x0 = poses[k]
            r, x = pose(items[k], env)
            rotation = r @ r0.T
            current[k] = start[k].transform(np.column_stack([rotation, x - rotation @ x0]))
        test_clearance(current, moving)
    print("101 release positions passed")

    # Uncouple each adapter from the bracelet first. Remove both mounting
    # screws from below, slide nuts outward, then lower the locating pegs.
    mounts = {k for k in band if k.endswith("Shoe") or "Stud" in k or "Mount" in k}
    for d in np.arange(0, 50.5, 0.5):
        stage = {k: start[k] for k in watch}
        for k in mounts:
            if "Stud" in k:
                if d >= 26:
                    continue
                shift = (0, 0, -d)
            elif "Mount" in k:
                if d >= 40:
                    continue
                shift = (0, (1 if k.startswith("north") else -1) * max(0, d - 26), 0)
            else:
                shift = (0, 0, -max(0, d - 40))
            stage[k] = start[k].translate(shift)
        test_clearance(stage, mounts)
    print("Both lug removal paths passed at 0.5 mm intervals")


if __name__ == "__main__":
    audit(Path(sys.argv[1]))
