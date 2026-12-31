"""Diagnostic SLA breach evaluation over completed synthetic records only.

Strictly enforces as-of feature construction (no future resolution text or outcomes)
and template-level grouping across the chronological split. Because open records lack
a reliable snapshot date, this completed-only cohort is selection biased and must NOT
authorize automated actions or display live breach probabilities.
"""

import json
import math
from datetime import datetime, timedelta
from pathlib import Path

from services.api.app.importer import parse

from .pipeline import ROOT, split


def _as_of_backlog(records, target_opened):
    # Count earlier records still open at target_opened (no future information leaked).
    return sum(
        1
        for r in records
        if r["opened"] < target_opened
        and (r["resolved"] is None or r["resolved"] > target_opened)
    )


def _featurize(part, all_history):
    pri_map = {"LOW": 0.0, "MEDIUM": 1.0, "HIGH": 2.0, "CRITICAL": 3.0}
    x, y = [], []
    for r in part:
        end = r["resolved"]
        if not end and r["observed"] < r["deadline"]:
            continue
        sla_h = (r["deadline"] - r["opened"]).total_seconds() / 3600.0
        m = r["opened"].month
        x.append(
            [
                sla_h,
                pri_map.get(r["priority"], 1.0),
                _as_of_backlog(all_history, r["opened"]),
                math.sin(2 * math.pi * m / 12.0),
                math.cos(2 * math.pi * m / 12.0),
            ]
        )
        y.append(int(not end or end > r["deadline"]))
    return x, y


def evaluate(folder):
    import numpy as np
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import (
        average_precision_score,
        brier_score_loss,
        roc_auc_score,
    )
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    digest, _, cats, history = parse(folder)
    cat_meta = {
        c.id: (c.hours, (c.policy_data or {}).get("default_priority", "MEDIUM"))
        for c in cats.values()
        if not (c.sensitive or c.hidden)
    }

    # Build full as-of timeline (including unresolved) solely to compute backlog_at_open.
    timeline = []
    completed = []
    for h in history.values():
        if h.category not in cat_meta:
            continue
        hours, pri = cat_meta[h.category]
        resolved = (
            datetime.fromisoformat(h.outcome["resolved"]).replace(
                tzinfo=h.opened.tzinfo
            )
            if h.outcome and h.outcome.get("resolved")
            else None
        )
        entry = dict(
            opened=h.opened,
            observed=resolved,
            resolved=resolved,
            deadline=h.opened + timedelta(hours=hours),
            group=h.description.lower().strip(),
            priority=pri,
        )
        timeline.append(entry)
        if resolved is not None:
            completed.append(entry)

    result = None
    if len(completed) >= 100:
        train, test = split(completed)
        cutoff = test[0]["opened"]
        train = [r for r in train if r["observed"] <= cutoff]
        x_tr, y_tr = _featurize(train, timeline)
        x_te, y_te = _featurize(test, timeline)
        if len(set(y_tr)) >= 2 and len(set(y_te)) >= 2:
            # Constant prior baseline (no features).
            prior = float(np.mean(y_tr))
            p_prior = np.full(len(y_te), prior)

            # Standardized logistic regression (regularized linear model).
            lr = make_pipeline(
                StandardScaler(),
                LogisticRegression(alpha=2.0, max_iter=1000, random_state=41),
            ).fit(x_tr, y_tr)
            p_lr = lr.predict_proba(x_te)[:, 1]

            # Compact regularized gradient boosting comparison.
            hgb = HistGradientBoostingClassifier(
                max_depth=3,
                max_iter=80,
                learning_rate=0.05,
                min_samples_leaf=15,
                random_state=41,
            ).fit(x_tr, y_tr)
            p_hgb = hgb.predict_proba(x_te)[:, 1]

            def score(probs):
                return dict(
                    pr_auc=round(float(average_precision_score(y_te, probs)), 4),
                    roc_auc=round(float(roc_auc_score(y_te, probs)), 4),
                    brier=round(float(brier_score_loss(y_te, probs)), 4),
                )

            result = dict(
                train_rows=len(y_tr),
                test_rows=len(y_te),
                test_positive_rate=round(float(np.mean(y_te)), 4),
                features=[
                    "sla_hours",
                    "priority_ordinal",
                    "as_of_backlog",
                    "month_sin",
                    "month_cos",
                ],
                baseline_prior=score(p_prior),
                logistic_regression=score(p_lr),
                hist_gradient_boosting=score(p_hgb),
                lr_coef=lr.named_steps["logisticregression"].coef_.tolist(),
                lr_bias=lr.named_steps["logisticregression"].intercept_.tolist(),
                selection_bias_note=(
                    "Completed-only cohort; open records lack a snapshot date. "
                    "Diagnostic only, not used for live breach probabilities."
                ),
            )
            # Also report chronological-only split (no template dropping; strictly observed <= cutoff).
            ordered = sorted(completed, key=lambda r: r["opened"])
            cut = int(0.8 * len(ordered))
            chrono_test = ordered[cut:]
            chrono_cut = chrono_test[0]["opened"]
            chrono_train = [r for r in ordered[:cut] if r["observed"] <= chrono_cut]
            cx_tr, cy_tr = _featurize(chrono_train, timeline)
            cx_te, cy_te = _featurize(chrono_test, timeline)
            if len(set(cy_tr)) >= 2 and len(set(cy_te)) >= 2:
                c_prior = np.full(len(cy_te), float(np.mean(cy_tr)))
                c_lr = make_pipeline(
                    StandardScaler(),
                    LogisticRegression(alpha=2.0, max_iter=1000, random_state=41),
                ).fit(cx_tr, cy_tr)
                c_hgb = HistGradientBoostingClassifier(
                    max_depth=3,
                    max_iter=80,
                    learning_rate=0.05,
                    min_samples_leaf=15,
                    random_state=41,
                ).fit(cx_tr, cy_tr)

                def cscore(probs):
                    return dict(
                        pr_auc=round(float(average_precision_score(cy_te, probs)), 4),
                        roc_auc=round(float(roc_auc_score(cy_te, probs)), 4),
                        brier=round(float(brier_score_loss(cy_te, probs)), 4),
                    )

                result["chronological_only"] = dict(
                    train_rows=len(cy_tr),
                    test_rows=len(cy_te),
                    baseline_prior=cscore(c_prior),
                    logistic_regression=cscore(c_lr.predict_proba(cx_te)[:, 1]),
                    hist_gradient_boosting=cscore(c_hgb.predict_proba(cx_te)[:, 1]),
                )

    report = dict(
        pack=digest,
        usage="DEMO_ONLY",
        completed=len(completed),
        open_excluded=len(timeline) - len(completed),
        model=result,
    )
    ROOT.mkdir(exist_ok=True)
    (ROOT / "sla.json").write_text(json.dumps(report, indent=2))
    return report


if __name__ == "__main__":
    print(json.dumps(evaluate(Path("Datasets")), indent=2))
