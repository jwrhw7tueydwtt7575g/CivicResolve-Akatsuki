"""Local, data-only classifier registry. No object deserialization (SHA-256 JSON only)."""

import argparse
import hashlib
import json
import os
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

from services.api.app.geo import protect_terms
from services.api.app.importer import FIX, parse
from services.api.app.privacy import mask

ROOT = Path("artifacts")


def split(rows):
    ordered = sorted(rows, key=lambda r: r["opened"])
    cut = int(0.8 * len(ordered))
    test = ordered[cut:]
    held = {r["group"] for r in test}
    return [
        r
        for r in ordered[:cut]
        if r["group"] not in held and r["opened"] < test[0]["opened"]
    ], test


@lru_cache(maxsize=1)
def encoder():
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(
        os.environ["E5_PATH"],
        local_files_only=True,
        trust_remote_code=False,
        device="cpu",
    )


def embeddings(texts, prefix="query", masked=False, zones=()):
    # Protect civic terms/zones so already-protected text is not re-masked
    # differently from raw text (double-masking skew).
    protect = protect_terms(zones) if zones else None
    return encoder().encode(
        [
            prefix + ": " + (x if masked else mask(x, protect=protect).text)
            for x in texts
        ],
        normalize_embeddings=True,
        batch_size=8,
    )


def dataset(folder):
    digest, _, cats, history = parse(folder)
    zones = {zone for (_, zone) in cats}
    protect = protect_terms(zones)
    labels = {v.id: k[0] for k, v in cats.items() if not (v.sensitive or v.hidden)}
    label_texts = {}
    for (code, _), v in cats.items():
        if not (v.sensitive or v.hidden) and code not in label_texts:
            pd = v.policy_data or {}
            if pd.get("category") and pd.get("subcategory"):
                label_texts[code] = f"{pd['category']}: {pd['subcategory']}"
            else:
                label_texts[code] = code
    rows = []
    for h in history.values():
        p = mask(h.description, protect=protect)
        if h.category not in labels or p.risky:
            continue
        rows.append(
            dict(
                text=p.text,
                label=labels[h.category],
                opened=h.opened,
                group=p.text.lower().strip(),
            )
        )
    return digest, rows, label_texts


def vectorizer(vocab=None):
    from sklearn.feature_extraction.text import TfidfVectorizer

    return TfidfVectorizer(
        analyzer="char", ngram_range=(2, 5), max_features=25000, vocabulary=vocab
    )


def _fit_temperature(logits, y_idx):
    import numpy as np
    from scipy.optimize import minimize_scalar
    from scipy.special import softmax

    def nll(t):
        p = softmax(logits / t, axis=1)
        return float(
            -np.mean(np.log(np.clip(p[np.arange(len(y_idx)), y_idx], 1e-12, 1.0)))
        )

    return float(minimize_scalar(nll, bounds=(0.005, 5.0), method="bounded").x)


def _maxsim_scores(qvecs, classes, label_vecs, exemplars, alpha):
    import numpy as np

    out = np.zeros((len(qvecs), len(classes)), dtype=np.float32)
    for ci, code in enumerate(classes):
        lv = label_vecs[ci]
        lsim = qvecs @ lv
        ex = exemplars.get(code)
        if ex is not None and len(ex) > 0:
            tsim = (qvecs @ ex.T).max(axis=1)
            out[:, ci] = (1.0 - alpha) * tsim + alpha * lsim
        else:
            out[:, ci] = lsim
    return out


def train(folder=FIX, e5=False, mode="max", label_weight=0.60):
    import numpy as np
    import sklearn
    from scipy.special import softmax
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import classification_report

    digest, rows, label_texts = dataset(folder)
    demo = folder.resolve() == FIX.resolve()
    if demo:
        train_rows, test = rows, []
    elif len(rows) < 30:
        raise ValueError("insufficient history")
    else:
        # Hold out one later template per class, remove all copies from training.
        ordered = sorted(rows, key=lambda r: r["opened"])
        cutoff = ordered[int(len(rows) * 0.8)]["opened"]
        hold = {r["label"]: r["group"] for r in ordered if r["opened"] >= cutoff}
        train_rows = [
            r
            for r in ordered
            if r["opened"] < cutoff and r["group"] not in hold.values()
        ]
        test = [
            r for r in ordered if r["opened"] >= cutoff and r["group"] in hold.values()
        ]
    texts = [r["text"] for r in train_rows]
    y = [r["label"] for r in train_rows]
    if len(set(y)) < 2:
        raise ValueError("insufficient classes")
    meta = dict(
        pack=digest,
        usage="DEMO_ONLY",
        method="E5" if e5 else "char",
        variant=f"exemplar-{mode}" if e5 else "tfidf-logreg",
        seed=41,
        sklearn=sklearn.__version__,
        rows=len(y),
        holdout=len(test),
        threshold=0.90,
        calibration="none",
        metrics=None,
    )
    model = {}
    if e5:
        all_classes = sorted(set(y))
        uniq = sorted({r["text"] for r in rows})
        t_idx = {t: i for i, t in enumerate(uniq)}
        q_all = embeddings(uniq, masked=True)
        lbl_vecs = embeddings(
            [label_texts[c] for c in all_classes], prefix="passage", masked=True
        )

        def build_ex(rlist):
            by_c = defaultdict(list)
            seen = set()
            for r in rlist:
                if r["text"] not in seen:
                    seen.add(r["text"])
                    by_c[r["label"]].append(q_all[t_idx[r["text"]]])
            return {c: np.array(v, dtype=np.float32) for c, v in by_c.items()}

        # Fit calibration strictly on non-test training templates when holdout exists
        # so reported Protocol A metrics never leak held-out templates.
        cal_rows = train_rows if test else rows
        groups_by_lbl = defaultdict(set)
        for r in cal_rows:
            groups_by_lbl[r["label"]].add(r["group"])
        oof_logits, oof_truth = [], []
        if not demo:
            for lbl in sorted(groups_by_lbl):
                for g in sorted(groups_by_lbl[lbl]):
                    sub_tr = [r for r in cal_rows if r["group"] != g]
                    sub_te = next(r for r in cal_rows if r["group"] == g)
                    qv = q_all[t_idx[sub_te["text"]]][None, :]
                    sc = _maxsim_scores(
                        qv, all_classes, lbl_vecs, build_ex(sub_tr), label_weight
                    )
                    oof_logits.append(sc[0])
                    oof_truth.append(lbl)
            oof_logits = np.vstack(oof_logits)
            y_oof_idx = np.array([all_classes.index(c) for c in oof_truth])
            temp = _fit_temperature(oof_logits, y_oof_idx)
            oof_probs = softmax(oof_logits / temp, axis=1)
            oof_pred = [all_classes[int(p.argmax())] for p in oof_probs]
            oof_conf = oof_probs.max(axis=1)
            oof_hit = np.array([p == t for p, t in zip(oof_pred, oof_truth)])
            best_thr, best_cov = 0.90, 0.0
            for thr in np.linspace(0.45, 0.99, 109):
                sel = oof_conf >= thr
                if sel.any() and oof_hit[sel].mean() >= 0.90 and sel.mean() > best_cov:
                    best_thr, best_cov = float(thr), float(sel.mean())
            oof_top3 = float(
                np.mean(
                    [
                        oof_truth[i]
                        in [all_classes[j] for j in np.argsort(oof_probs[i])[::-1][:3]]
                        for i in range(len(oof_truth))
                    ]
                )
            )
            meta["calibration"] = "temperature-loto"
            meta["temperature"] = round(temp, 6)
            meta["threshold"] = round(best_thr, 4)
            meta["loto_cv"] = dict(
                templates=len(oof_truth),
                metrics=classification_report(
                    oof_truth, oof_pred, output_dict=True, zero_division=0
                ),
                top3_accuracy=round(oof_top3, 4),
                coverage_at_threshold=round(best_cov, 4),
            )
        else:
            temp = 0.01
            meta["temperature"] = temp

        # Evaluate exact held-out Protocol A using train_rows only (zero leakage).
        tr_ex = build_ex(train_rows)
        if test:
            te_q = np.array([q_all[t_idx[r["text"]]] for r in test], dtype=np.float32)
            # Fit Protocol A temperature solely on non-held-out training templates.
            tr_groups = {r["group"]: r for r in train_rows}
            tr_logits, tr_y = [], []
            for g, r_obj in tr_groups.items():
                rest = [r for r in train_rows if r["group"] != g]
                if len({r["label"] for r in rest}) < 2:
                    continue
                qv = q_all[t_idx[r_obj["text"]]][None, :]
                tr_logits.append(
                    _maxsim_scores(
                        qv, all_classes, lbl_vecs, build_ex(rest), label_weight
                    )[0]
                )
                tr_y.append(all_classes.index(r_obj["label"]))
            a_temp = (
                _fit_temperature(np.vstack(tr_logits), np.array(tr_y))
                if tr_logits
                else 0.01
            )
            scores = softmax(
                _maxsim_scores(te_q, all_classes, lbl_vecs, tr_ex, label_weight)
                / a_temp,
                axis=1,
            )
            pred = np.array([all_classes[int(p.argmax())] for p in scores])
            truth = np.array([r["label"] for r in test])
            confident = scores.max(axis=1) >= meta["threshold"]
            meta["metrics"] = classification_report(
                truth, pred, output_dict=True, zero_division=0
            )
            meta["holdout_temperature"] = round(a_temp, 6)
            meta["coverage"] = float(confident.mean())
            meta["precision"] = (
                float((pred[confident] == truth[confident]).mean())
                if confident.any()
                else None
            )

        # Store final deployed exemplars from all eligible non-sensitive rows (no test holdout in production artifact).
        final_ex = build_ex(rows)
        meta["encoder"] = os.environ["E5_VERSION"]
        meta["label_weight"] = label_weight
        meta["total_templates"] = sum(len(v) for v in final_ex.values())
        model.update(
            classes=all_classes,
            label_texts=[label_texts[c] for c in all_classes],
            label_vecs=[[round(float(x), 6) for x in row] for row in lbl_vecs],
            exemplars={
                c: [[round(float(x), 6) for x in row] for row in arr]
                for c, arr in sorted(final_ex.items())
            },
        )
    else:
        v = vectorizer()
        x = v.fit_transform(texts)
        model.update(
            vocab={k: int(i) for k, i in v.vocabulary_.items()}, idf=v.idf_.tolist()
        )
        clf = LogisticRegression(random_state=41, max_iter=500).fit(x, y)
        model.update(
            classes=clf.classes_.tolist(),
            coef=clf.coef_.tolist(),
            bias=clf.intercept_.tolist(),
        )
        if test:
            samples = [r["text"] for r in test]
            scores = clf.predict_proba(v.transform(samples))
            pred = clf.classes_[scores.argmax(axis=1)]
            truth = [r["label"] for r in test]
            confident = scores.max(axis=1) >= meta["threshold"]
            meta["metrics"] = classification_report(
                truth, pred, output_dict=True, zero_division=0
            )
            meta["coverage"] = float(confident.mean())
            meta["precision"] = (
                float((pred[confident] == np.array(truth)[confident]).mean())
                if confident.any()
                else None
            )
    ROOT.mkdir(exist_ok=True)
    blob = json.dumps(dict(meta=meta, model=model), sort_keys=True).encode()
    version = hashlib.sha256(blob).hexdigest()
    (ROOT / (version + ".json")).write_bytes(blob)
    (ROOT / (meta["method"] + ".sha256")).write_text(version)
    return dict(version=version, **meta)


@lru_cache(maxsize=2)
def load(version):
    if len(version) != 64 or set(version) - set("0123456789abcdef"):
        raise ValueError("invalid version")
    file = ROOT / (version + ".json")
    if file.is_symlink() or file.stat().st_size > 50000000:
        raise ValueError("invalid file")
    blob = file.read_bytes()
    if hashlib.sha256(blob).hexdigest() != version:
        raise ValueError("invalid hash")
    return json.loads(blob)


def predict(text, pack, active, version=None):
    version = version or os.getenv("MODEL_VERSION")
    if not version:
        return None
    import numpy as np
    from scipy.special import softmax

    data = load(version)
    m, meta = data["model"], data["meta"]
    if pack != meta["pack"]:
        return None
    if meta["method"] == "E5":
        if meta["encoder"] != os.getenv("E5_VERSION"):
            return None
        x = embeddings([text])
        if "exemplars" in m:
            lbl_vecs = np.array(m["label_vecs"], dtype=np.float32)
            ex = {c: np.array(v, dtype=np.float32) for c, v in m["exemplars"].items()}
            z = _maxsim_scores(
                x, m["classes"], lbl_vecs, ex, meta.get("label_weight", 0.60)
            )[0]
            p = softmax(z / float(meta.get("temperature", 0.01)))
        else:
            z = (x @ np.array(m["coef"]).T + m["bias"])[0]
            p = softmax([0, z[0]] if len(z) == 1 else z)
    else:
        v = vectorizer(m["vocab"])
        v.idf_ = np.array(m["idf"])
        x = v.transform([mask(text).text])
        if not x.nnz:
            return None
        z = (x @ np.array(m["coef"]).T + m["bias"])[0]
        p = softmax([0, z[0]] if len(z) == 1 else z)
    order = np.argsort(p)[::-1]
    best = int(order[0])
    code = m["classes"][best]
    top3 = [
        dict(category=m["classes"][int(i)], confidence=round(float(p[int(i)]), 4))
        for i in order[:3]
        if m["classes"][int(i)] in active
    ]
    return dict(
        category=code
        if code in active and float(p[best]) >= meta["threshold"]
        else None,
        confidence=float(p[best]),
        top3=top3,
        version=version,
        usage=meta["usage"],
    )


def _loto_folds(rows):
    from collections import defaultdict

    groups_by_lbl = defaultdict(set)
    for r in rows:
        groups_by_lbl[r["label"]].add(r["group"])
    folds = []
    for lbl in sorted(groups_by_lbl):
        for g in sorted(groups_by_lbl[lbl]):
            te = next(r for r in rows if r["group"] == g)
            folds.append((lbl, te["text"], [r for r in rows if r["group"] != g]))
    return folds


def sweep(folder=FIX, alphas=(0.3, 0.4, 0.5, 0.6, 0.7, 0.8)):
    """Leave-One-Template-Out grid over exemplar aggregation and label weight.

    Argmax-based macro-F1 is invariant to temperature scaling, so each grid
    point needs no refit. `max` reproduces the deployed exemplar-max scoring;
    `lse` and `topk` are alternatives over per-class exemplar similarities.
    """
    import numpy as np
    from sklearn.metrics import classification_report

    _, rows, label_texts = dataset(folder)
    if len(rows) < 30:
        raise ValueError("insufficient history")
    classes = sorted({r["label"] for r in rows})
    uniq = sorted({r["text"] for r in rows})
    t_idx = {t: i for i, t in enumerate(uniq)}
    q_all = embeddings(uniq)
    lbl_vecs = embeddings([label_texts[c] for c in classes])

    cached = []
    for lbl, te_text, rest in _loto_folds(rows):
        qv = q_all[t_idx[te_text]][None, :]
        sims = {}
        for ci, code in enumerate(classes):
            vecs = [q_all[t_idx[r["text"]]] for r in rest if r["label"] == code]
            sims[ci] = (qv @ np.array(vecs, dtype=np.float32).T)[0] if vecs else None
        cached.append((lbl, sims, (qv @ lbl_vecs.T)[0]))

    def score(agg, param, alpha):
        pred, truth = [], []
        for lbl, sims, lsim in cached:
            out = np.empty(len(classes), dtype=np.float32)
            for ci in range(len(classes)):
                s = sims[ci]
                if s is None:
                    out[ci] = lsim[ci]
                    continue
                if agg == "max":
                    tsim = float(s.max())
                elif agg == "lse":
                    m = float(s.max())
                    tsim = m + param * float(np.log(np.exp((s - m) / param).sum()))
                else:
                    tsim = float(np.sort(s)[-int(param) :].mean())
                out[ci] = (1 - alpha) * tsim + alpha * lsim[ci]
            pred.append(classes[int(out.argmax())])
            truth.append(lbl)
        report = classification_report(truth, pred, output_dict=True, zero_division=0)
        return round(report["macro avg"]["f1-score"], 4)

    results = []
    for alpha in alphas:
        for agg, param in (
            ("max", 0),
            ("lse", 0.02),
            ("lse", 0.05),
            ("lse", 0.1),
            ("topk", 2),
            ("topk", 3),
        ):
            results.append(
                dict(
                    alpha=alpha,
                    agg=agg,
                    param=param,
                    loto_macro_f1=score(agg, param, alpha),
                )
            )
    results.sort(key=lambda r: -r["loto_macro_f1"])
    return dict(best=results[0], results=results[:12])


def protocol_c(version, queries_path):
    """Score a held-out multilingual query set against a deployed artifact."""
    import numpy as np
    from scipy.special import softmax
    from sklearn.metrics import classification_report

    data = load(version)
    m, meta = data["model"], data["meta"]
    if "exemplars" not in m:
        raise ValueError("protocol C requires the E5 exemplar artifact")
    queries = json.loads(Path(queries_path).read_text())
    x = embeddings([q["text"] for q in queries])
    lbl_vecs = np.array(m["label_vecs"], dtype=np.float32)
    ex = {c: np.array(v, dtype=np.float32) for c, v in m["exemplars"].items()}
    z = _maxsim_scores(x, m["classes"], lbl_vecs, ex, meta.get("label_weight", 0.60))
    p = softmax(z / float(meta.get("temperature", 0.01)), axis=1)
    pred = [m["classes"][int(i)] for i in p.argmax(axis=1)]
    truth = [q["label"] for q in queries]

    def f1(t, pr):
        return round(
            classification_report(t, pr, output_dict=True, zero_division=0)[
                "macro avg"
            ]["f1-score"],
            4,
        )

    out = dict(queries=len(queries), macro_f1=f1(truth, pred))
    for lang in sorted({q["lang"] for q in queries}):
        idx = [i for i, q in enumerate(queries) if q["lang"] == lang]
        out[lang] = f1([truth[i] for i in idx], [pred[i] for i in idx])
    conf = p.max(axis=1) >= meta["threshold"]
    out["coverage_at_threshold"] = round(float(conf.mean()), 4)
    if conf.any():
        out["precision_at_threshold"] = round(
            float(np.mean([pred[i] == truth[i] for i in range(len(truth)) if conf[i]])),
            4,
        )
    return out


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("action", choices=["train", "evaluate", "sweep", "pii"])
    cli.add_argument("--folder", type=Path, default=FIX)
    cli.add_argument("--e5", action="store_true")
    cli.add_argument("--label-weight", type=float, default=0.60)
    cli.add_argument("--queries", type=Path)
    args = cli.parse_args()
    if args.action == "train":
        print(json.dumps(train(args.folder, args.e5, label_weight=args.label_weight)))
    elif args.action == "evaluate":
        v = (ROOT / ("E5.sha256" if args.e5 else "char.sha256")).read_text().strip()
        if args.queries:
            print(json.dumps(protocol_c(v, args.queries)))
        else:
            print(json.dumps(load(v)["meta"]))
    elif args.action == "sweep":
        print(json.dumps(sweep(args.folder)))
    else:
        for kind, examples in {
            "PERSON": ["मी आशा", "मेरा नाम सीता", "my name is Sam"],
            "EMAIL": ["hi a@example.invalid"],
            "PHONE": ["पानी 9876543210"],
        }.items():
            print(
                kind,
                sum(f"[{kind}_" in mask(t).text for t in examples),
                "/",
                len(examples),
                "synthetic detections",
            )
