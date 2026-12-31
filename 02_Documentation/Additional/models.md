# Model card

All models are SHA-256 verified JSON or pinned local weights with zero pickle deserialization. Never accept models or artifact paths from a request. Sensitive and identity-hiding categories are excluded from training and indexing and remain policy-gated to `RESTRICTED` human review.

## Category classification benchmark (HackFusion 4.0 synthetic pack, 25 non-sensitive classes, 673 rows / 51 unique templates)

| Tier | Model | Latency (p50) | Protocol A: 80 held-out rows (macro-F1 / acc) | Protocol B: LOTO-51 CV (macro-F1 / Top-3) | Protocol C: 66 MR/HI/mix/EN queries (macro-F1) |
|---|---|---:|---|---|---|
| Baseline (before PII fix) | `char(2,5)` TF-IDF + LogReg | — | `0.4762` / `0.6125` (`cov@0.90=0.0`) | — | — |
| Local lexical (after PII fix) | `char(2,5)` TF-IDF + LogReg (`fe445cbd...`, 1857.5 KB) | <5 ms | `0.4830` / `0.5750` (`cov@0.90=0.0`) | `0.235` / `0.353` | `0.183` |
| Local dense prototype | `intfloat/multilingual-e5-small` (`CosProto`, 384-dim, 510 MB) | `15.4 ms` | `0.769` | `0.808` / `0.941` | `0.783`–`0.874` |
| **Local deployed model** | **`intfloat/multilingual-e5-base` (`exemplar-max`, `e52eb4b1...`, 598.2 KB, 768-dim, 1.15 GB)** | **`50.9 ms`** | **`0.8217` / `0.8250` (`cov@0.84=0.425`, `precision=1.000`)** | **`0.8453` / `0.9608` (`cov@0.84=0.549`)** | **`0.874` (`mr:0.88 hi:0.92 mix:0.75 en:0.88`)** |
| Optional masked LLM fallback | `sarvam-105b-conversations` (non-risky masked text only) | `119 ms` | `0.8750` / `0.8500` | — | `0.9687` (`mr:0.96 hi:0.96 mix:1.00 en:1.00`) |
| Optional LLM orchestrator | `deepseek/deepseek-v4-flash` (CommandCode, `max_tokens=512`, redacted/masked only) | `2431 ms` | **`1.0000` / `1.0000`** | — | **`1.0000` (`mr:1.00 hi:1.00 mix:1.00 en:1.00`)** |

All classifiers remain advisory behind human draft confirmation and deterministic policy gates. Threshold `0.84` for the deployed `E5-base` artifact is calibrated strictly via Leave-One-Template-Out temperature scaling (`T=0.006713`). Protocol C is a separate diagnostic set of 66 synthetic queries never used in training.

### Reproducible re-verification (26 December 2026)

- **Hyperparameter sweep (LOTO-51, argmax macro-F1):** grid over exemplar aggregation (`max`, `lse` at τ ∈ {0.02, 0.05, 0.1}, `topk` k ∈ {2, 3}) × label weight α ∈ {0.3 … 0.8} via `python -m ml.pipeline sweep --folder Datasets`. The deployed `exemplar-max` α = 0.60 configuration is the grid optimum at `0.8453` (`topk` ties at k = 2–3 because classes carry ≤ 3 templates; `lse` peaks at `0.8293`). The deployed artifact remains pinned. A fresh CPU retraining matched the evaluation scores but yielded a different model hash.
- **Protocol C v2 (in-repo, reproducible):** 66 fresh paraphrased queries covering all 25 non-sensitive classes (25 Marathi, 25 Hindi, 8 code-mixed, 8 English) stored at `ml/eval_protocol_c_v2.json` and never used in training or tuning: **macro-F1 `0.9166`** (`en 1.0000`, `hi 0.9467`, `mix 1.0000`, `mr 0.8400`), coverage at threshold `0.84` = `0.697`, precision = `1.0000`. Reproduce with `uv run python -m ml.pipeline evaluate --e5 --queries ml/eval_protocol_c_v2.json`.

## Semantic retrieval (`pgvector` contextual RAG)

All 673 non-sensitive, non-hidden historical rows are indexed in PostgreSQL `pgvector` using contextual passages (`passage: "{category}: {subcategory} | {masked_description}"`) with `intfloat/multilingual-e5-base` (`398280fb...`) and calibrated cutoff `E5_MIN_SCORE=0.78`:

| Retrieval mode | LOTO-EN (`R@1 / R@3 / MRR`) | Multilingual 66 (`R@1 / R@3 / MRR`) |
|---|---|---|
| Lexical baseline | `0.157 / 0.333 / 0.229` | `0.197 / 0.303 / 0.242` |
| Plain `E5-small` | `0.294 / 0.529 / 0.395` | `0.894 / 0.970 / 0.927` |
| Plain `E5-base` (hybrid 0.15) | `0.373 / 0.667 / 0.503` | `0.909 / 1.000 / 0.952` |
| **Contextual `E5-base` (deployed)** | **`0.706 / 0.922 / 0.804`** | **`0.894 / 0.985 / 0.929`** |

Unrelated query control score: `0.771` (filtered out below `0.78`); Marathi/Hindi/English civic queries: `0.788–0.866`.

## Speech-to-text benchmark (real WebM/Opus & M4A/AAC clips)

| Engine | `mr.webm` | `hi.m4a` | `en.m4a` | Notes |
|---|---|---|---|---|
| Local `faster-whisper-small` (`int8` CPU, offline, 486 MB) | `3705 ms` · `आम्चा भगत पनी एत नहीं` | `3527 ms` · `हमारे अलाके में पानी नहीं आरा है, क्रिप्या मदद करें` | `3499 ms` · `Water supply has been irregular in Nandere...` | Fixed `av==19.1.0` single-decode PyAV resampler; handles up to 60s |
| **Sarvam `saaras:v4`** (consent-gated, `<=30s`, `mask()` on output) | **`565 ms` · `आमच्या भागात पाणी येत नाही।`** | **`409 ms` · `हमारे इलाके में पानी नहीं आ रहा है, कृपया मदद करें।`** | **`511 ms` · `Water supply has been irregular in Nanded for 3 days. Call [PHONE_1].`** | Automatic fallback to local `faster-whisper-small` on >30s or offline/errors |

## SLA diagnostic (`uv run python -m ml.sla`)

Uses leak-free `as_of_backlog`, `priority_ordinal`, `sla_hours`, and cyclic month features over completed non-sensitive synthetic records (`435` completed, `238` open excluded):
- Template-disjoint split (`40` train / `87` test): LogReg `PR-AUC 0.7269`, `ROC-AUC 0.5713`, `Brier 0.2334` (vs prior `0.6322 / 0.5000 / 0.2411`; `HistGradientBoosting` overfit at `0.6159 / 0.4642 / 0.2968`).
- Chronological-only split (`346` train / `87` test, `observed <= cutoff`): LogReg `PR-AUC 0.7650`, `ROC-AUC 0.6577`, `Brier 0.2125` (vs prior `0.6322 / 0.5000 / 0.2325`).

This completed-only cohort remains selection biased and is diagnostic only — not used to authorize automated actions or display live breach probabilities.
