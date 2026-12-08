# Privacy Shield — Phase Latest

**Privacy Shield** is a 100% local-first Manifest V3 browser extension and TypeScript privacy engine (`src/privacy-engine/`) that protects sensitive information before it leaves the browser—without telemetry, external API calls, or server-side processing.

This document explains how **Phase 3 (Context-Aware Alignment)**, **Phase 4 (Cross-Platform Submit-Time Guard)**, and **Phase 5 / Latest (Re-identification Combination Risk)** work, which models are used, verified test/evaluation results, and what makes the system novel.

---

## 1. Models & Execution Modes Used

Privacy Shield supports both **zero-download lightweight execution** (used by default in the extension popup and MV3 background service worker) and **on-demand local ONNX/WASM AI models**:

| Layer | Lightweight / Default Mode (Extension) | Full / On-Demand AI Mode |
|---|---|---|
| **Structured PII Detection** | Deterministic regex + checksum validators: **Verhoeff** (Aadhaar), **Luhn** (Credit Card), PAN, Email, Phone, URL (`src/privacy-engine/detection/detectors/`) | Same deterministic detectors (always take priority over NER spans) |
| **Contextual NER** | `FastLocalProvider` + `AddressSynthesizer` (`heuristics_only` mode, 0 MB download, `< 5 ms`) | `Xenova/bert-base-NER` (~42 MB quantized ONNX WASM) + `FastLocalProvider` + `AddressSynthesizer` (`hybrid` mode) |
| **Data-Purpose Alignment** | `rules_only` mode: weighted intent rules + `NECESSITY_MATRIX` + `scoreSyntacticCues()` (0 MB download) | Hybrid intent classifier: rules + `Xenova/all-MiniLM-L6-v2` (~23 MB quantized ONNX WASM) |
| **Re-identification Risk** | Deterministic quasi-identifier regex/keyword detectors + heuristic combination scorer (`0 MB`, `< 1 ms`) | Same deterministic module (no extra model required) |

---

## 2. Phase 3: Context-Aware Alignment — Why `"weather in bangalore"` Is NOT Masked

Traditional PII tools blindly mask every city or name. Privacy Shield's **Data-Purpose Alignment Engine** (`src/privacy-engine/alignment/`) decides **`KEEP`**, **`PSEUDONYMISE`**, or **`MASK`** per entity based on *whether the AI task genuinely needs that real value*.

### Step-by-Step Trace for `"What is the weather in Bengaluru today?"`
1. **Entity Detection**: `Bengaluru` is detected as `LOCATION` (sensitivity weight = `0.35`).
2. **Intent Classification** (`intentClassifier.ts`): Keywords like `weather` classify the task as `local_lookup`.
3. **Necessity Matrix Prior** (`necessityMatrix.ts`): `NECESSITY_MATRIX['local_lookup']['LOCATION'] = 0.90` (location is essential for a local weather lookup).
4. **Syntactic Cue Scoring** (`syntacticCues.ts`): Inspects a ~6-token window around `Bengaluru`. The phrase `"weather in"` adds `+0.35` to the neutral `0.50` baseline, giving `cueScore = 0.85`.
5. **Necessity Score Formula** (`alignmentEngine.ts` in `rules_only` mode):
   $$\text{necessity} = 0.6 \times \text{matrixPrior} + 0.4 \times \text{cueScore} = 0.6(0.90) + 0.4(0.85) = 0.88$$
6. **Decision Policy** (`config.ts`):
   - `necessity (0.88) >= keepMinNecessity (0.65)` and `sensitivityWeight (0.35) <= keepMaxSensitivity (0.60)` $\rightarrow$ **`KEEP`**.
   - Result: `Bengaluru` stays unmasked so the AI can answer the weather question.

### Contrast: Personal Disclosures & High-Sensitivity IDs
- `"I live in Bengaluru"` $\rightarrow$ negative cue (`"I live in"`, `-0.35`) lowers necessity, so `Bengaluru` is **`PSEUDONYMISE`**d (`<LOCATION_1>`).
- `AADHAAR`, `CREDIT_CARD`, and `PAN` are in `ALIGNMENT_CONFIG.neverAutoKeep` and are **always `MASK`**ed, even in validation prompts like `"Is ABCDE1234F a valid PAN format?"`.

---

## 3. Phase 4: Automatic Cross-Platform Replacement (ChatGPT, Claude, Gemini)

*(Implemented on branch `phase4`)*

Phase 4 protects prompts directly inside **ChatGPT** (`chatgpt.com`), **Claude** (`claude.ai`), and **Gemini** (`gemini.google.com`) without manual copy-paste:

1. **Opt-In Runtime Permissions** (`src/background/siteAccess.ts`):
   - Uses `optional_host_permissions` (zero host permissions at install).
   - When the user enables a site in the popup, `chrome.permissions.request()` grants access and `chrome.scripting.registerContentScripts` dynamically registers `guard.js`.
2. **Submit-Time Only Interception** (`src/content/guard/submitInterceptor.ts` & `src/content/sites/adapters.ts`):
   - **Never** listens to `input`/`keyup`/`paste` or polls the text box.
   - Attaches single capture-phase `keydown` (Enter without Shift/IME) and `click` listeners on `document`.
   - Resolves the main visible composer at event time (`div.ProseMirror`, `[contenteditable="true"]`, `[role="textbox"]`, or `textarea`) so React re-renders never detach the guard.
3. **Local Background Scan & Pre-Send Banner** (`src/background/index.ts`, `src/content/guard/banner.ts`):
   - Sends `PRIVACY_SHIELD_GUARD_SCAN` to the MV3 service worker (running in fast `heuristics_only` mode, `< 5 ms`).
   - Shows an in-page Shadow DOM banner with per-entity decisions (`Keep` / `Pseudonymise` / `Mask`).
4. **Automatic In-Page Text Replacement & Submission**:
   - Clicking **Send Protected** calls `applyDecisions()` in a single reverse-order pass, writes `sanitizedText` directly into the page editor via `adapter.writeText(composer, sanitizedText)` (updating ProseMirror/React state and dispatching `input`), waits `40 ms` for the framework to flush, and programmatically triggers Send.
5. **Automatic AI Reply Restoration** (`src/content/guard/responseRestorer.ts`):
   - Watches AI response elements and restores `<TYPE_N>` pseudonym tokens back to the original values on screen using the volatile per-tab `LocalSessionPseudonymizer` in background memory.
   - **Fail-open & visible**: If any step errors, `showFailOpenNotice()` notifies the user and allows normal submission.

---

## 4. Phase 5 (Latest): Re-identification (Combination) Risk Module

*(Implemented on branch `reid` from `phase3.6-frozen`)*

### Why It Exists
Even when a prompt contains **zero direct identifiers** (`PERSON`, `PAN`, `AADHAAR`, `EMAIL`, `PHONE`), combining harmless-looking attributes—such as age, job role, employer, city, date of birth, or pincode—can uniquely narrow down one person.

### How It Works (`src/privacy-engine/reidentification/`)
1. **Pipeline Position** (`src/privacy-engine/index.ts`):
   - `assessReidentification(text, entities)` runs inside `PrivacyEngine.scan()` immediately after entity detection (parallel to `AlignmentEngine`) and attaches `ScanResult.reidentification`.
   - It **never** modifies detected entities, alignment decisions, or `riskAssessment`.
2. **Quasi-Identifier Extraction** (`quasiDetectors.ts`):
   - Reuses NER entities (`LOCATION`, `ADDRESS`, `ORGANIZATION` with `source: 'entity'`).
   - Runs pure deterministic regex/keyword detectors (`source: 'pattern'`) for:
     - `AGE`: English (`"29-year-old"`, `"I am 29"`, `"aged 29"`) and Hinglish (`"meri umar 29 saal hai"`), bounded to `1..120` and ignoring percentages.
     - `DATE_OF_BIRTH`: `"born on 12 March 1996"`, `"DOB 12/03/1996"`, `"born in 1996"`.
     - `PINCODE`: 6-digit Indian pincodes (`[1-9]\d{5}`) **only** within 50 chars of address/city/pincode cues, and never overlapping `PHONE`/`AADHAAR`/`CREDIT_CARD`.
     - `JOB_ROLE`: ~85 configurable titles (`data scientist`, `software engineer`, `pharmacist`, `CA`, `doctor`, `lawyer`, etc.).
     - `GENDER`: explicit demographic framing (`"41-year-old woman"`, `"I am a woman"`, `"gender: female"`, etc.).
3. **Combination Scoring Formula** (`config.ts`, `scorer.ts`):
   - Each quasi-identifier kind has a narrowing weight $w_i$ (`DATE_OF_BIRTH: 0.9`, `ADDRESS: 0.85`, `PINCODE: 0.8`, `ORGANIZATION: 0.6`, `RARE_ATTRIBUTE: 0.5`, `JOB_ROLE: 0.4`, `AGE: 0.35`, `LOCATION: 0.3`, `GENDER: 0.1`).
   - Base score combines weights via:
     $$\text{score} = \min\Big(1,\; 1 - \prod_{i}(1 - w_i) + \sum_{\text{matched rules}} \text{bonus}\Big)$$
     with bonus rules for high-risk combinations (e.g., `ORGANIZATION + LOCATION + JOB_ROLE` adds `+0.12`).
   - **Guardrails**:
     - Requires **at least 2 distinct quasi-identifier kinds** before `level` can exceed `'low'`.
     - `directIdentifierPresent` flags if `PERSON`, `AADHAAR`, `PAN`, `EMAIL`, or `PHONE` is present, without double-counting into `score`.
     - Explicitly labeled **`"Estimated combination risk (heuristic)"`** (never presented as a probability or formal $k$-anonymity guarantee).
4. **Leave-One-Out Suggestion & One-Click Masking** (`scorer.ts`, `ScanResultView.tsx`):
   - Runs leave-one-out counterfactual scoring on each contributing attribute and suggests the single detail whose removal reduces `score` the most.
   - The popup renders a **Combination risk** card (hidden when `level === 'none'`) with the level badge, contributing chips, plain-English explanation, and a one-click **Mask this detail** button that masks the suggested attribute in `Sanitized text`.

---

## 5. Test Results, Reliability & Honest Evaluation

All verification on branch `reid` (with `git diff phase3.6-frozen -- src/privacy-engine/alignment/` completely empty):

- **Full Test Suite (`npm test`)**: **22 test files passed, 104 tests passed** (`0` failures).
- **Extension Build (`npm run build`)**: Exited with code `0`, producing `./dist/` with no new manifest permissions.
- **Re-identification Unit, Scorer & Invariant Tests** (`reidentification.test.ts`): **10/10 passed** (monotonicity, determinism, leave-one-out suggestion, UTF-16 offset accuracy after Unicode/Devanagari/emoji, 10,000-char safety, `< 2` distinct kinds capped at `low`).
- **Held-Out Evaluation (10 prompts, written before tuning, untuned)** (`evaluation.test.ts`):
  - `TP=5, FP=0, FN=0, TN=5` $\rightarrow$ **Precision: 100.0%, Recall: 100.0%**.
- **Internal Labelled Evaluation (30 prompts: 10 should-warn, 10 should-not-warn, 10 borderline)**:
  - `TP=16, FP=2, FN=0, TN=12` $\rightarrow$ **Precision: 88.9%, Recall: 100.0%**.
  - Wrong cases (both borderline false positives):
    1. `"I am a 29-year-old software engineer."` — expected non-warn, got `medium` (`score = 0.61`).
    2. `"A female teacher in Delhi."` — expected non-warn, got `medium` (`score = 0.622`).
- **Phase 3 Alignment Benchmark** (`alignment.benchmark.test.ts`, `MockHashEmbeddingProvider`): **98.5% (`64/65`)** overall entity decision accuracy (`100.0%` on `local_lookup`).

---

## 6. What Makes Privacy Shield Novel

1. **Task-Aware Selective Redaction (Utility + Privacy)**: Instead of breaking AI prompts by masking every city or organization, Privacy Shield preserves task-necessary context (like `"Bengaluru"` for weather) while still enforcing strict `neverAutoKeep` invariants on high-sensitivity IDs (`AADHAAR`, `PAN`, `CREDIT_CARD`).
2. **100% Local-First MV3 Architecture**: Zero servers, zero telemetry, optional per-site host permissions, submit-time-only inspection (no keystroke logging), and volatile in-memory pseudonym restoration inside AI chat pages.
3. **Combination / Quasi-Identifier Risk with Counterfactual Advice**: Detects indirect re-identification risk even when zero direct PII is present, explains *why* the attributes combine, and recommends the single highest-impact detail to mask via leave-one-out scoring.
4. **Honest, Transparent Heuristics**: Every decision is accompanied by a human-readable reason, and combination risk is explicitly surfaced as an explainable heuristic estimate rather than an overstated statistical guarantee.
