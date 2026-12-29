"""Check the mesh stream used by the valley and its waterfall anchors."""
import struct

import numpy as np

from src.game.landscape import scene_bytes


def test_valley_buffers_and_waterfall_anchors():
    stream = scene_bytes()
    cursor = 0
    shelves = 0
    while cursor < len(stream):
        count, x, y, z = struct.unpack_from("<Ifff", stream, cursor)
        assert count > 0 and count % 3 == 0
        assert np.isfinite([x, y, z]).all()
        data = np.frombuffer(stream, dtype="<f4", count=count * 9, offset=cursor + 16)
        vertices = data.reshape(count, 9)
        assert np.isfinite(vertices).all()
        assert vertices[:, 2].max() < 0
        assert vertices[:, 3:6].min() >= 0 and vertices[:, 3:6].max() <= 1
        if cursor:
            # Even the tallest shore pagoda has a submerged base. Positive
            # centre height alone would attach a cascade to the upper floor.
            above_lake = vertices[:, 1].min() > -5
            assert above_lake == (y > 5)
            shelves += int(above_lake)
        cursor += 16 + data.nbytes
    assert cursor == len(stream)
    assert shelves == 3
