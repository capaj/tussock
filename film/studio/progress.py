"""How many pictures an unfinished lossless movie holds already: python3 studio/progress.py <file>... (walks through the H.264 units, since the index comes last)"""
import struct, sys
from pathlib import Path
for p in sys.argv[1:]:
    n, end = 0, Path(p).stat().st_size
    with open(p, 'rb') as f:
        at = 0
        while True:                                      # up to the pictures
            f.seek(at); size, kind = struct.unpack('>I4s', f.read(8)); head = 8
            if size == 1: size, head = struct.unpack('>Q', f.read(8))[0], 16
            if kind == b'mdat': at += head; break
            at += size
        while at + 6 < end:
            f.seek(at); size = struct.unpack('>I', f.read(4))[0]; b = f.read(2)
            if not size: break
            if b[0] & 31 in (1, 5) and b[1] & 128: n += 1    # a slice that starts a picture
            at += 4 + size
    print(p, n)
