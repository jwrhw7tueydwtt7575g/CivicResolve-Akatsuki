# CivicResolve · Complete Benchmark & Evaluation Report

All measurements below were executed directly on this repository and synthetic HackFusion 4.0 dataset (`Datasets/`, SHA-256 `2e061db15ead80b9bf6405e4c5faf147fe3516a62646fd5327ac94ebf7db4d85`). Zero metrics are extrapolated or fabricated.

The latest offline rerun reproduced holdout macro-F1 0.8217, LOTO macro-F1 0.8453 and multilingual v2 macro-F1 0.9166. The [README timing table](../README.md#local-workflow-timing) contains the latest 20-run graph measurements. Provider and retrieval results below are historical.

## 1. Dataset Characteristics & Split Hygiene

- **Records**: `800` synthetic grievances (`2024-01-06` to `2026-10-30`), `30` categories (`C001–C030`), `20` departments (`D001–D020`), `16` Nanded talukas.
- **Safety Exclusion**: `5` sensitive/identity-hiding categories (`C010`, `C017`, `C018`, `C026`, `C030`) are strictly excluded from classifier training and precedent indexing and remain policy-gated to `RESTRICTED` human review.
- **Eligible Non-Sensitive Cohort**: `673` rows across `25` categories, comprising **`51` unique normalized masked templates** (`3` templates for `C001`, `2` templates each for the remaining `24` classes).
- **Why baseline char TF-IDF struggled**: Holding out one template per class left only **1 training template per class** for 24/25 classes, and an unanchored `house` regex in `privacy.py` previously wiped an entire `C006` template (`"Household waste..."` → `"[ADDRESS_1]."`).

### Evaluation Protocols (strictly leak-free)

1. **Protocol A (Exact Original Holdout)**: Newest 20% supplies one held-out template per represented class (`80` held-out rows); training excludes ALL copies of those templates and all later rows (`282` train rows). Directly comparable to the original `0.4762` baseline.
2. **Protocol B (Leave-One-Template-Out CV, LOTO-51)**: Each of the `51` templates is held out in turn with all copies removed from training. Far lower variance than a single 80-row split.
3. **Protocol C (Independent Multilingual Diagnostic Set)**: `66` fresh synthetic queries (`25` Marathi Devanagari, `25` Hindi Devanagari, `8` Hinglish/Marathi-English code-mixed, `8` English paraphrases) covering all `25` non-sensitive classes. Never used in training or tuning.

## 2. Category Classification Results

| Tier | Model / Method | Artifact Size | Latency (p50) | Protocol A: 80-row (macro-F1 / acc) | Protocol B: LOTO-51 (macro-F1 / Top-3) | Protocol C: Multi-66 (macro-F1 / by lang) |
|---|---|---:|---:|---|---|---|
| Original baseline | `char(2,5)` TF-IDF + LogReg (before PII fix) | `~1.8 MB` | `<5 ms` | `0.4762` / `0.6125` (`cov@0.90=0.0`) | — | — |
| Fixed lexical | `char(2,5)` TF-IDF + LogReg (`fe445cbd...`) | `1857.5 KB` | `<5 ms` | `0.4830` / `0.5750` (`cov@0.90=0.0`) | `0.235` / `0.353` | `0.183` (`acc=0.197`) |
| Tuned lexical | `char+word` + labels (`C=5.0`, balanced) | — | `<5 ms` | `0.729` | `0.556` / `0.824` | `0.211` (`acc=0.212`) |
| E5-small zero-shot | `multilingual-e5-small` label proto | `510 MB` weights | `15.4 ms` | `0.723` / `0.713` | — | `0.563` (`top3=0.864`) |
| E5-small centroid | `multilingual-e5-small` `CosProto` (`a=0.65`) | `510 MB` weights | `15.4 ms` | `0.716` | `0.756` / `0.922` | `0.837` |
| E5-small centroid | `multilingual-e5-small` `CosProto` (`a=0.80`) | `510 MB` weights | `15.4 ms` | `0.769` | `0.808` / `0.941` | `0.783` |
| E5-base centroid | `multilingual-e5-base` `CosProto` (`a=0.65`) | `1.15 GB` weights | `50.9 ms` | `0.822` | `0.827` / `0.980` | `0.834` |
| E5-base LSE | `multilingual-e5-base` `short_q lse` (`a=0.60`) | `~598 KB` JSON | `50.9 ms` | `0.822` | `0.845` / `0.980` (`b90=0.784`) | `0.851` (`mr:0.88 hi:0.88 mix:0.75 en:0.75`) |
| **Local deployed** | **`multilingual-e5-base` `exemplar-max` (`e52eb4b1...`, `a=0.60`)** | **`598.2 KB` JSON** | **`50.9 ms`** | **`0.8217` / `0.8250` (`cov@0.84=0.425`, `prec=1.000`)** | **`0.8453` / `0.9608` (`cov@0.84=0.549`)** | **`0.874` (`mr:0.88 hi:0.92 mix:0.75 en:0.88`)** |
| Optional fallback | `sarvam-105b-conversations` (masked only) | API | `119 ms` | `0.8750` / `0.8500` | — | `0.9687` (`mr:0.96 hi:0.96 mix:1.00 en:1.00`) |
| Optional orchestrator | `deepseek/deepseek-v4-flash` (`max_tokens=512`) | API | `2431 ms` | **`1.0000` / `1.0000`** | — | **`1.0000` (`mr:1.00 hi:1.00 mix:1.00 en:1.00`)** |

*Calibration note*: Temperature scaling (`T=0.006713` for deployed `E5-base`, nested `holdout_temperature=0.008411` for Protocol A) was fitted strictly on non-test data. Earlier `deepseek/deepseek-v4-flash` runs with `max_tokens=64` hit `0.8077` (A) / `0.4650` (C) purely from reasoning truncation (`0` wrong non-empty predictions); raising `max_tokens` to `512` resolved all truncations.

### Reproducible re-verification: sweep and Protocol C v2 (26 Dec 2026)

- **LOTO-51 sweep** (`python -m ml.pipeline sweep --folder Datasets`, argmax macro-F1 is temperature-invariant): aggregation ∈ {`max`, `lse` τ=0.02/0.05/0.1, `topk` k=2/3} × α ∈ {0.3 … 0.8}. Best: deployed `max`, α = 0.60 → **`0.8453`**; `topk` ties at `0.8453` (≤ 3 templates/class); best `lse` = `0.8293`. The latest CPU retraining reproduced the scores. Its model hash differed from the earlier artifact, so compare pinned versions before deployment.
- **Protocol C v2** (`ml/eval_protocol_c_v2.json`, 66 fresh paraphrases across all 25 non-sensitive classes; 25 MR / 25 HI / 8 mix / 8 EN; never used in training or tuning): macro-F1 **`0.9166`** — `en 1.0000`, `hi 0.9467`, `mix 1.0000`, `mr 0.8400`; coverage at threshold `0.84` = `0.697`; precision at threshold = `1.0000`. Reproduce: `uv run python -m ml.pipeline evaluate --e5 --queries ml/eval_protocol_c_v2.json`. (The earlier "Multi-66" column above is the original diagnostic set v1, retained for comparison.)

## 3. Semantic Retrieval Benchmark (`pgvector` Contextual RAG)

Evaluated over all `51` unique non-sensitive templates across the active pack (previously `retrieval.py` mistakenly filtered to a single taluka UUID of ~1–2 rows):

| Mode | LOTO-EN `R@1` | LOTO-EN `R@3` | LOTO-EN `MRR` | Multi-66 `R@1` | Multi-66 `R@3` | Multi-66 `MRR` |
|---|---:|---:|---:|---:|---:|---:|
| Lexical baseline | `0.157` | `0.333` | `0.229` | `0.197` | `0.303` | `0.242` |
| Plain `E5-small` dense | `0.294` | `0.529` | `0.395` | `0.894` | `0.970` | `0.927` |
| Plain `E5-small` hybrid (0.15 lex) | `0.333` | `0.549` | `0.438` | `0.894` | `0.970` | `0.929` |
| Contextual `E5-small` dense | `0.686` | `0.804` | `0.742` | `0.879` | `0.955` | `0.917` |
| Plain `E5-base` dense | `0.333` | `0.608` | `0.444` | `0.894` | `1.000` | `0.939` |
| Plain `E5-base` hybrid (0.15 lex) | `0.373` | `0.667` | `0.503` | `0.909` | `1.000` | `0.952` |
| **Contextual `E5-base` (deployed)** | **`0.706`** | **`0.922`** | **`0.804`** | **`0.894`** | **`0.985`** | **`0.929`** |

### Threshold Calibration (`E5_MIN_SCORE=0.78`)

| Query | Top-3 Cosine Scores (`contextual E5-base`) |
|---|---|
| `Water supply has been irregular for three days` (EN) | `[0.866, 0.835, 0.805]` |
| `Huge pothole on the main road` (EN) | `[0.832, 0.827, 0.824]` |
| `हमारे इलाके में पानी नहीं आ रहा` (HI) | `[0.822, 0.812, 0.803]` |
| `आमच्या भागात पाणी येत नाही` (MR) | `[0.805, 0.794, 0.788]` |
| `Completely unrelated banana mooncake zebra` (junk) | `[0.771, 0.768, 0.764]` → **0 returned** |

Live PostgreSQL `pgvector` verification (`673` indexed rows) for Marathi case `CR-6690ED8D0FBC47F4` returned `GRV-00326` (`C004`: irregular water supply), `GRV-00308` (`C004`: low water pressure), and `GRV-00491` (`C005`: unusual smell in supplied water).

## 4. Speech-to-Text Benchmark (Real WebM/Opus & M4A/AAC Clips)

| Audio Clip | Local `faster-whisper-small` (`int8` CPU, offline) | Sarvam `saaras:v4` (consent, `<=30s`, `mask()` applied) |
|---|---|---|
| `mr.webm` (`22.9 KB`) | `3705 ms` · `mr (0.56)` · `आम्चा भगत पनी एत नहीं` | **`565 ms` · `mr-IN (1.00)` · `आमच्या भागात पाणी येत नाही।`** |
| `hi.m4a` (`38.4 KB`) | `3527 ms` · `hi (0.62)` · `हमारे अलाके में पानी नहीं आरा है, क्रिप्या मदद करें` | **`409 ms` · `hi-IN (1.00)` · `हमारे इलाके में पानी नहीं आ रहा है, कृपया मदद करें।`** |
| `en.m4a` (`70.2 KB`) | `3499 ms` · `en (0.98)` · `Water supply has been irregular in Nandere... Call [PHONE_1]-MU.` | **`511 ms` · `en-IN (1.00)` · `Water supply has been irregular in Nanded for 3 days. Call [PHONE_1].`** |

Fixed `faster-whisper==1.2.1` + `av==19.1.0` runtime incompatibility (`metadata_errors`) by decoding and resampling once via PyAV to 16 kHz mono `float32` PCM.

## 5. SLA Breach Diagnostic (`ml/sla.py`)

Features: `sla_hours`, `priority_ordinal`, leak-free `as_of_backlog`, `month_sin`, `month_cos`. Completed non-sensitive cohort: `435` rows (`238` open excluded — selection biased, diagnostic only):

| Split | Train / Test | Model | PR-AUC | ROC-AUC | Brier |
|---|---|---|---:|---:|---:|
| Template-disjoint | `40 / 87` | Constant prior | `0.6322` | `0.5000` | `0.2411` |
| Template-disjoint | `40 / 87` | Logistic Regression (`alpha=2.0`) | **`0.7269`** | **`0.5713`** | **`0.2334`** |
| Template-disjoint | `40 / 87` | `HistGradientBoostingClassifier` | `0.6159` | `0.4642` | `0.2968` |
| Chronological-only (`observed <= cutoff`) | `346 / 87` | Constant prior | `0.6322` | `0.5000` | `0.2325` |
| Chronological-only (`observed <= cutoff`) | `346 / 87` | **Logistic Regression (`alpha=2.0`)** | **`0.7650`** | **`0.6577`** | **`0.2125`** |
| Chronological-only (`observed <= cutoff`) | `346 / 87` | `HistGradientBoostingClassifier` | `0.6231` | `0.3960` | `0.2917` |

## 6. Graph Concurrency, Load & Platform Verification

See [performance.md](performance.md) for full LangGraph branch-overlap (`14.56 ms` concurrent vs `17.87 ms` sequential; `35.01 ms` vs `70.62 ms` with 10 ms/branch I/O) and 12-way PostgreSQL/Celery concurrency runs (`13/13` triages & dispatches, zero retries, single `mock_ack` per case).

| Area | Before | After |
|---|---|---|
| `npm audit` | `14` findings (`6` high, `8` moderate) | **`0 vulnerabilities`** |
| `pip-audit` | `1` unpatched (`pillow 13.0.0` `CVE-2026-137940`) | `1` upstream unpatched; TIFF rejected (`422` test) |
| PII masking over-masking | `1/800` template wiped (`C006` → `[ADDRESS_1].`) | **`0/800`** wiped; `30/30` edge-case checks pass |
| Android APK | Prebuild only | **`app-release.apk` (earlier preview, v2 signed, SQLCipher + Hermes `arm64-v8a`/`x86_64`)** |
| Langfuse tracing | Unconfigured | **Live `langfuse:2` (`:3090`), 6/6 spans verified** |
| Automated tests | `29` pytest + typechecks | **`50` pytest + lint + Prettier + both strict typechecks** |
