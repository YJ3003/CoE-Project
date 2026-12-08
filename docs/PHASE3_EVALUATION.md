# Phase 3 Evaluation — Data-Purpose Alignment (Necessity-by-Ablation)

> **Disclaimer:** This is an **internal engineering evaluation** designed to measure decision quality, fallback behavior, and on-device latency across synthetic prompts. It is **not** a scientifically validated academic benchmark.

---

## 1. Summary Comparison (42-Prompt Internal Benchmark, 65 Entities)

| Mode | Model / Provider | Decision Accuracy (Before Fixes) | Decision Accuracy (After Fixes) | Intent Accuracy (After Fixes) |
|---|---|---|---|---|
| **Mock Embedder** (`MockHashEmbeddingProvider`) | 128-dim FNV-1a token/trigram hash | 84.6% (55/65) | 87.7% (57/65) | — |
| **Real Model (`full` mode)** | `Xenova/all-MiniLM-L6-v2` (quantized ONNX) | 81.5% (53/65) | **93.8% (61/65)** | 83.3% (35/42) |
| **`rules_only` mode** | `NECESSITY_MATRIX` + `scoreSyntacticCues` + regex intent | 89.2% (58/65) | **98.5% (64/65)** | 90.5% (38/42) |

**Ablation Delta (`full` vs `rules_only` on 42 prompts):** `-4.6` percentage points (`93.8%` vs `98.5%`).

### Key Finding on Ablation Value
On structured, explicit-intent English prompts, `rules_only` (`NECESSITY_MATRIX` + syntactic cues + regex intent) outperforms `full` MiniLM ablation (`98.5%` vs `93.8%`). Two factors explain this:
1. MiniLM cosine intent classification achieves `83.3%` on the 42 prompts (vs `90.5%` for regex rules) because short named-entity-heavy prompts can fall below the `0.35` softmax confidence threshold and default to `general_qa`.
2. Replacing a single city or organization token with `[LOCATION]` / `[ORGANIZATION]` produces moderate MiniLM cosine drift (`0.15–0.45`), which can pull necessity slightly below `0.65` even when `matrixPrior` is `0.80–0.90`.

MiniLM ablation remains valuable as a semantic signal for phrasing without explicit keywords, and `rules_only` serves as both a fast startup fallback and a high-precision baseline.

---

## 2. Root-Cause Analysis of Baseline Confusions & Fixes Applied

Before hardening, the real-model run had **12 confusions** on the 42-prompt set (81.5%):

| Failure Pattern | Cases | Root Cause | Fix Applied (Config / Matrix / Scorer) |
|---|---|---|---|
| **Multi-entity min-max zeroing** | `#13`, `#17`, `#32`, `#33` | `normalizeDrifts` subtracted `min`, forcing the second-highest essential entity (e.g. `Mumbai` in *"How far is Pune from Mumbai?"*) to `drift = 0.000`. | Changed `normalizeDrifts` in `ablationScorer.ts` to scale by `d / Math.max(0.30, max)` instead of `(d - min) / range`. |
| **Single-entity drift inflation** | `#4`, `#10`, `#40`, `#41` | Short prompts with 1 named entity saturated `drift` at `0.85–1.00`; with `0.5` drift weight, `PERSON`/`ORG`/`LOC` crossed `0.65` into `KEEP`. | Rebalanced `ALIGNMENT_CONFIG.weights.full` from `{0.5, 0.3, 0.2}` to `{0.35, 0.40, 0.25}` and raised drift scale floor to `0.30`. |
| **Borderline `PSEUDONYMISE` threshold** | `#15`, `#25`, `#36` | `pseudonymiseMinNecessity = 0.35` matched neutral-cue `EMAIL`/`PHONE` (`0.6*0.25 + 0.4*0.50 = 0.350`). | Raised `ALIGNMENT_CONFIG.thresholds.pseudonymiseMinNecessity` from `0.35` to `0.42`. |
| **Under-weighted task priors & rule order** | `#11`, `#13`, `#14`, `#16`, `#17`, `#19` | `translate × LOCATION` (`0.65`), `code_debug × URL` (`0.65`), and `resume_career × ORGANIZATION` (`0.70`) were too low for `rules_only` to reach `0.65`; `"bullet points"` matched `summarize` before `resume_career`. | Updated `NECESSITY_MATRIX` (`0.80`, `0.85`, `0.80`) and ordered `resume_career` before `summarize` in `RULE_INTENT_PATTERNS`. |

After these fixes, `full` mode confusions dropped from **12 → 4** (`#13`, `#16`, `#17`, `#33`), and `rules_only` confusions dropped from **7 → 1** (`#13`).

---

## 3. Held-Out Evaluation (20 New Prompts, 44 Entities — Not Used During Tuning)

Includes **5 Hinglish**, **5 multi-entity**, and **10 standard** prompts:

| Mode | Decision Accuracy | Intent Accuracy | Hinglish / Multi-Entity Notes |
|---|---|---|---|
| **Real Model (`full` mode)** | **81.8% (36/44)** | 50.0% (10/20) | Hinglish & multi-entity prompts dilute cosine similarity to English prototypes, falling back to `general_qa` (`#108`, `#110`). |
| **`rules_only` mode** | **95.5% (42/44)** | 75.0% (15/20) | Only 2 misses: Hinglish `#101` (`"weather kaisa hai?"` fell to `general_qa`) and synthetic `#112` (`isSensitiveUrl` metadata gap in test fixture). |

*(Note: In `#112` `"Debug why https://auth.dev.local/callback?token=secret123 fails in Chrome"`, the real `UrlDetector` flags `isSensitiveUrl: true` (`sensitivityWeight = 0.85 > 0.60`), so `KEEP` is blocked and it resolves to `PSEUDONYMISE` rather than `KEEP`; expected `MASK` vs `PSEUDONYMISE` reflects that non-`neverAutoKeep` URLs with high `code_debug` necessity fall into `PSEUDONYMISE`.)*

---

## 4. Latency Benchmark (`scripts/perf-alignment.ts`)

Measured on a **500-character prompt** after model warm-up (10 iterations per entity count, `Xenova/all-MiniLM-L6-v2` quantized ONNX):

| Entity Count | p50 Latency | p95 Latency | Target (`< 300ms` p95) |
|---|---|---|---|
| **1 entity** | `65.1 ms` | `67.6 ms` | Pass |
| **4 entities** | `113.7 ms` | `117.5 ms` | Pass |
| **8 entities** | `204.9 ms` | `275.2 ms` | Pass |

Model cold-start initialization took `~5.3s` on first download and `~0.8s` from local cache.

---

## 5. Known Failure Cases & Limitations
1. **Hinglish / Code-Mixed Prompts**: English-only intent prototypes and regex cues miss Hinglish phrasing (e.g., `#101` *"weather kaisa hai?"*, `#104` *"distance kitna hai"*), causing conservative `PSEUDONYMISE` instead of `KEEP`.
2. **Multi-Intent / Multi-Entity Prompts**: Prompts combining several entities (`#108`, `#110`) dilute sentence-level cosine similarity to single-intent prototypes, triggering `general_qa` fallback (`< 0.35` confidence).
3. **Context Window Spillover**: Negative cues in an adjacent clause (e.g., `"I live at"` before `Kolkata` in `#13` *"Convert this paragraph into German: I live at 12 Park Street, Kolkata."*) lower `cueScore` to `0.15`, pulling `translate` necessity below `0.65`.

---

## 6. How to Reproduce
```bash
# Real-model + rules_only evaluation (42 benchmark + 20 held-out)
node -e "process.argv.push('--held-out'); import('vite').then(async ({ createServer }) => { const s = await createServer({ server: { middlewareMode: true }, appType: 'custom' }); const m = await s.ssrLoadModule('./scripts/eval-real-model.ts'); await m.main(); await s.close(); })"

# Post-warmup latency benchmark (500-char prompt, 1/4/8 entities)
node -e "import('vite').then(async ({ createServer }) => { const s = await createServer({ server: { middlewareMode: true }, appType: 'custom' }); const m = await s.ssrLoadModule('./scripts/perf-alignment.ts'); await m.main(); await s.close(); })"
```
