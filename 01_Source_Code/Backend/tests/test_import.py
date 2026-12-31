import shutil

import pytest

from services.api.app.importer import FIX, parse


def test_strict(tmp_path):
    shutil.copytree(FIX, tmp_path, dirs_exist_ok=True)
    assert len(parse(tmp_path)[2]) == 8
    file = tmp_path / "grievance_category_master.csv"
    file.write_text(file.read_text().replace("false", "maybe", 1))
    with pytest.raises(ValueError, match=":2"):
        parse(tmp_path)
