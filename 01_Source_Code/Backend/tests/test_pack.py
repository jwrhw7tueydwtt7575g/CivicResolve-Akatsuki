from pathlib import Path

import pytest

from services.api.app.importer import parse


@pytest.mark.skipif(
    not Path("Datasets").exists(), reason="private challenge input absent"
)
def test_pack():
    _, d, c, h = parse(Path("Datasets"))
    assert (len(d), len(c), len(h)) == (320, 480, 800)
    assert c["C017", "Nanded"].sensitive and c["C017", "Nanded"].hidden
    assert c["C004", "Nanded"].hours > 0
