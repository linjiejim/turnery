"""Preserve joint positions when turning Turnery's track STL zip into one print job."""
from pathlib import Path
import struct
import sys
from zipfile import ZipFile


def combine(source, output):
    with ZipFile(source) as archive:
        parts = [f for f in archive.infolist() if f.filename.lower().endswith(".stl")]
        if len(parts) != 30:
            raise ValueError("Export the track subassembly with all 30 links")
        faces = []
        for item in parts:
            data = archive.read(item)
            count, = struct.unpack_from("<I", data, 80)
            if not count or len(data) != 84 + 50 * count:
                raise ValueError(f"Expected binary STL in {item.filename}")
            faces.append(data[84:])
    # Each STL already uses the assembly coordinates. Preserve every shell and gap.
    with Path(output).open("xb") as stream:
        stream.write(b"Turnery Renault FT".ljust(80, b" "))
        stream.write(struct.pack("<I", sum(map(len, faces)) // 50))
        stream.writelines(faces)


if __name__ == "__main__":
    combine(*sys.argv[1:])
