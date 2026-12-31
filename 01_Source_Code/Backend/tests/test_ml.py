import pytest

import ml.pipeline as ml


def test_model(tmp_path, monkeypatch):
    monkeypatch.setattr(ml, "ROOT", tmp_path)
    m = ml.train()
    assert m["metrics"] is None and m["usage"] == "DEMO_ONLY"
    v = m["version"]
    assert ml.predict("पाणी नाही", m["pack"], set(), v)["category"] is None
    assert ml.predict("xxx", m["pack"], {"water"}, v) is None
    ml.load.cache_clear()
    (tmp_path / (v + ".json")).write_text("{}")
    with pytest.raises(ValueError):
        ml.load(v)


def test_holdout():
    train, test = ml.split([dict(group=i % 8, opened=i) for i in range(10)])
    assert max(x["opened"] for x in train) < min(x["opened"] for x in test)
    assert not {x["group"] for x in train} & {x["group"] for x in test}


def test_maxsim_and_calibration():
    import numpy as np

    q = np.array([[1.0, 0.0]], dtype=np.float32)
    lbls = np.array([[1.0, 0.0], [0.0, 1.0]], dtype=np.float32)
    ex = {
        "A": np.array([[0.8, 0.6], [0.95, 0.05]], dtype=np.float32),
        "B": np.array([[0.0, 1.0]], dtype=np.float32),
    }
    s = ml._maxsim_scores(q, ["A", "B"], lbls, ex, alpha=0.6)
    assert s[0, 0] > s[0, 1] and abs(float(s[0, 0]) - (0.4 * 0.95 + 0.6 * 1.0)) < 1e-5
    logits = np.array([[0.9, 0.7], [0.7, 0.9]], dtype=np.float32)
    t = ml._fit_temperature(logits, np.array([0, 1]))
    assert 0.005 <= t <= 0.2
