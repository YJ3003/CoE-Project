# Privacy Shield — Complete Project Summary (Phases 1–7)

**Privacy Shield** is a 100% local-first **Manifest V3 (MV3) Chrome Extension** and environment-agnostic **TypeScript Privacy Engine** (`src/privacy-engine/`) that protects Personally Identifiable Information (PII) before prompts leave the user's browser for AI assistants (**ChatGPT**, **Claude**, **Gemini**) or other web tools.

**Core Guarantees:**
- **100% On-Device Execution**: Zero telemetry, zero analytics, zero backend servers, and zero external API calls beyond optional one-time cached Hugging Face model downloads.
- **Zero Install-Time Host Permissions**: Uses `optional_host_permissions` requested per site only when the user explicitly enables protection.
- **Submit-Time-Only Page Inspection**: Never reads keystrokes, `input` events, or polls text boxes; only inspects text once on explicit submit (Enter or Send button click).
- **Reversible Session Pseudonymization**: Volatile in-memory mapping (`LocalSessionPseudonymizer`) replaces entities with `<TYPE_N>` tokens and restores them automatically in AI replies, disappearing when the tab closes.

---

## 1. End-to-End Evolution (Phases 1–7)

| Phase | Problem Solved | Key Modules Added | Key Improvement Over Prior Phase |
|---|---|---|---|
| **Phase 1** | Unchecked PII (PAN, Aadhaar, cards, email, phone, URLs) pasted into AI tools | Deterministic detectors (`detectors/`), **Verhoeff** & **Luhn** validators (`validators/`), `MaskingEngine`, `LocalSessionPseudonymizer`, React popup | Eliminated false alarms on invalid checksums; added reversible `<TYPE_N>` tokens |
| **Phase 2** | Unstructured PII (names, street addresses, cities, orgs) missed by regexes | `ContextualNerDetector` (`Xenova/bert-base-NER` + `FastLocalProvider` + `AddressSynthesizer`) | Added `PERSON`, `ADDRESS`, `LOCATION`, and `ORGANIZATION` detection |
| **Phase 3 → 3.6** | Blind masking destroys prompt utility (e.g. masking `"Bengaluru"` in weather queries) | **Data-Purpose Alignment** (`alignment/`): hybrid intent classifier, `NECESSITY_MATRIX`, `scoreSyntacticCues()`, `applyDecisions()`, popup overrides & restore | Context-aware `KEEP` / `PSEUDONYMISE` / `MASK`; hybrid intent raised validation intent accuracy from **50%** (pure MiniLM) to **100%** |
| **Phase 4** | Manual copy-paste between popup and AI chat sites | **Submit-Time Guard** (`src/content/guard/`, `src/content/sites/adapters.ts`, `src/background/siteAccess.ts`, `SiteProtection.tsx`) | Direct in-page DOM replacement (`ProseMirror` / `textarea`) and live AI reply restoration with `< 5 ms` lightweight background scans |
| **Phase 4 Hardening** | Live testing hit MV3 WASM CSP errors, Aadhaar-as-phone matches, and lowercase/adjective NER bugs | Lightweight default mode (`0 MB`), Aadhaar rejection in `PhoneDetector`, case-insensitive `KNOWN_LOCATIONS`, expanded `local_lookup` & cues | Eliminated startup downloads/CSP errors, stopped Aadhaar-as-phone masking, and fixed lowercase queries like `"how is the weather in bangalore"` |
| **Phase 5** | Prompts with **0 direct PII** can still identify one person when quasi-identifiers combine | **Re-identification Risk** (`reidentification/`): quasi-detectors (`AGE`, `DATE_OF_BIRTH`, `PINCODE`, `JOB_ROLE`, `GENDER`), heuristic scorer, popup card | Catches combination risk with **100% precision / 100% recall** on the 10-prompt held-out set and offers one-click **Mask this detail** |
| **Phase 6** | Adversaries/users evade regexes with spaces, zero-width chars, non-Latin digits, or number words | **Obfuscation-Resistant Detection** (`detection/normalization/`): 5-step offset-mapped normalizer + deterministic re-detection + `Obfuscated` tag | Raised obfuscated detection from **20.0% / 21.1%** to **100.0%** on held-out (15) & internal (60) sets while keeping checksum validation strict |
| **Phase 7** | Users need to sanitize `.pdf` resumes, forms, and reports locally | **Local PDF Upload (`<= 1 MB`)** (`src/popup/pdfExtractor.ts`, `ScanInput.tsx`): `DecompressionStream('deflate')`, `/ToUnicode` CMap parser, auto-scan | Extracts selectable PDF text 100% locally in MV3 (0 dependencies, 0 network) and immediately masks detected PII |

---

## 2. System Architecture & Repository Map

```text
src/
├── privacy-engine/                 # Environment-agnostic core engine
│   ├── index.ts                    # PrivacyEngine.scan(), pseudonymize(), depseudonymize()
│   ├── types/                      # Core types (DetectedEntity, ScanResult, ScanOptions)
│   ├── detection/
│   │   ├── registry.ts             # Orchestrates deterministic + NER + obfuscated passes
│   │   ├── detectors/              # email, phone, pan, aadhaar, creditCard, url
│   │   ├── validators/             # Luhn (credit card), Verhoeff (Aadhaar)
│   │   ├── contextual/             # TransformersNerProvider, FastLocalProvider, AddressSynthesizer
│   │   ├── normalization/          # Phase 6: normalizer.ts, obfuscatedDetector.ts
│   │   └── utils/overlap.ts        # Priority-based span overlap resolution
│   ├── alignment/                  # Phase 3/3.6: intentClassifier, necessityMatrix, syntacticCues
│   ├── reidentification/           # Phase 5: quasiDetectors, scorer, config
│   ├── anonymization/              # MaskingEngine, applyDecisions, LocalSessionPseudonymizer
│   ├── context/                    # Destination context analyzer (public_ai, coding_assistant, etc.)
│   └── risk/                       # Baseline & residual risk scoring
├── background/                     # MV3 service worker (heuristics_only <5ms, volatile tab sessions)
│   ├── index.ts                    # Message handlers (PING, SCAN, GUARD_SCAN, APPLY, RESTORE)
│   └── siteAccess.ts               # optional_host_permissions + dynamic script registration
├── content/                        # Phase 4 submit-time guard (guard.js) & selection helper
│   ├── sites/adapters.ts           # Event-time composer & send button resolution (ChatGPT/Claude/Gemini)
│   └── guard/                      # submitInterceptor, banner (Shadow DOM), responseRestorer, debugLog
└── popup/                          # React 19 + Vite extension popup UI
    ├── App.tsx                     # Lightweight default + optional "Load AI model"
    ├── pdfExtractor.ts             # Phase 7: <=1MB local PDF parser (FlateDecode + ToUnicode CMap)
    ├── examples.ts                 # 24+ categorized demo prompts (9 categories)
    └── components/                 # Header, ScanInput, ScanResultView, ExamplesMenu, SiteProtection
```

---

## 3. Models & Execution Modes

| Layer | Lightweight Default Mode (Extension Popup & Background) | Full / On-Demand AI Mode |
|---|---|---|
| **Structured PII** | Regex + **Verhoeff** (Aadhaar) + **Luhn** (Credit Card) + PAN/Email/Phone/URL | Same (deterministic spans always take priority) |
| **Contextual NER** | `FastLocalProvider` + `AddressSynthesizer` (`heuristics_only`, **0 MB**, **`< 5 ms`**) | `Xenova/bert-base-NER` (~42 MB quantized ONNX WASM) + `FastLocalProvider` + `AddressSynthesizer` (`hybrid`) |
| **Intent & Alignment** | `rules_only`: weighted English/Hinglish intent rules + `NECESSITY_MATRIX` + `scoreSyntacticCues()` (**0 MB**) | Hybrid: rules + `Xenova/all-MiniLM-L6-v2` (~23 MB quantized ONNX WASM) on `[TYPE]`-masked prompts |
| **Re-identification** | Pure deterministic quasi-detectors + heuristic combination scorer (**0 MB**, **`< 1 ms`**) | Same |
| **Obfuscation Layer** | 5-step offset-mapped normalizer + deterministic re-detection (**0 MB**) | Same |
| **PDF Text Extractor** | Native Web Streams `DecompressionStream('deflate')` + `/ToUnicode` CMap parser (**0 MB**) | Same |

---

## 4. Detailed Feature Breakdown & Examples

### A. Phase 3 / 3.6: Context-Aware Data-Purpose Alignment
- **Why `"What is the weather in Bengaluru today?"` is NOT masked**:
  1. `Bengaluru` is detected as `LOCATION` (sensitivity `0.35`).
  2. `intentClassifier.ts` classifies `"weather"` as `local_lookup`.
  3. `NECESSITY_MATRIX['local_lookup']['LOCATION'] = 0.90`.
  4. `scoreSyntacticCues()` inspects a ~6-token window around `Bengaluru`; `"weather in"` adds `+0.35` to `0.50` $\rightarrow$ `cueScore = 0.85`.
  5. `necessity = 0.6 * 0.90 + 0.4 * 0.85 = 0.88`.
  6. Since `0.88 >= keepMinNecessity (0.65)` and `0.35 <= keepMaxSensitivity (0.60)`, the entity is marked **`KEEP`**.
- **Contrast**:
  - `"I live in bangalore"` $\rightarrow$ negative cue (`"I live in"`, `-0.35`) $\rightarrow$ **`PSEUDONYMISE`** (`<LOCATION_1>`).
  - `"Is ABCDE1234F a valid PAN?"` $\rightarrow$ `neverAutoKeep` invariant forces **`MASK`** (dummy value suffices).
  - `"My Aadhaar is 2345 6789 0125"` $\rightarrow$ `PhoneDetector` rejects Aadhaar-formatted 12-digit numbers so Aadhaar is never misclassified as `PHONE`.

### B. Phase 4: Cross-Platform Submit-Time Guard (`chatgpt.com`, `claude.ai`, `gemini.google.com`)
- **Opt-In Site Access**: Enabling a site in the popup requests `chrome.permissions.request()` and registers `guard.js` via `chrome.scripting.registerContentScripts`.
- **Event-Time Resolution**: Capture-phase `keydown` and `click` listeners on `document` resolve the main visible composer (`div.ProseMirror`, `[contenteditable="true"]`, `[role="textbox"]`, `textarea`) at submit time so React re-renders never detach listeners.
- **Direct DOM Replacement & Auto-Restore**: Clicking **Send Protected** in the Shadow DOM banner runs `applyDecisions()` in reverse order, writes `sanitizedText` via `adapter.writeText()` + `input` dispatch, waits `40 ms`, submits programmatically, and uses a `MutationObserver` (`responseRestorer.ts`) to restore `<TYPE_N>` tokens inside AI replies on screen.
- **Fail-Open**: Any error triggers `showFailOpenNotice()` and allows normal submission.

### C. Phase 5: Re-identification (Combination) Risk Module
- **Purpose**: Warns when individually harmless quasi-identifiers combine to narrow down one person—even with **0 direct PII**.
- **Attributes**: NER entities (`LOCATION`, `ADDRESS`, `ORGANIZATION`) + regex/keyword detectors (`AGE` English & Hinglish, `DATE_OF_BIRTH`, context-gated 6-digit Indian `PINCODE`, ~85 `JOB_ROLE` titles, explicit `GENDER` cues).
- **Formula**:
  $$\text{score} = \min\Big(1,\; 1 - \prod_{i}(1 - w_i) + \sum_{\text{matched rules}} \text{bonus}\Big)$$
  Requires $\ge 2$ distinct quasi-identifier kinds before `level` can exceed `'low'`. Flags `directIdentifierPresent` without double-counting into `score`. Labeled **`"Estimated combination risk (heuristic)"`**.
- **Leave-One-Out Suggestion**: Computes `score - scoreWithout(item)` for each attribute and powers the popup's one-click **Mask this detail** button.
- **Examples**:
  - `"I am a 29-year-old data scientist at RV College of Engineering in Bengaluru."` $\rightarrow$ **`high`** (suggests masking `ORGANIZATION`).
  - `"I live in Bengaluru."` $\rightarrow$ **`low`** (`< 2` distinct kinds).
  - `"Born on 12 March 1996, pincode 560059, I work as a pharmacist."` $\rightarrow$ **`high`** (0 direct PII, 3 narrowing quasi-identifiers).

### D. Phase 6: Obfuscation-Resistant Detection
- **5-Step Offset-Mapped Normalizer** (`normalizer.ts`):
  1. Strip zero-width/invisible characters (`U+200B`–`U+200D`, `U+2060`, `U+FEFF`, `U+00AD`).
  2. Unicode NFKC for full-width letters/digits (`ＡＢＣ`, `１２３`).
  3. Convert non-Latin decimal digits (Devanagari `०`–`९`, Arabic-Indic `٠`–`٩`, etc.) to ASCII `0`–`9`.
  4. Collapse single-char runs separated by spaces, dots, dashes, or underscores **only** when $\ge 8$ alphanumeric chars (word-boundary anchored, so `"I N D I A"` stays untouched).
  5. Convert $\ge 8$ consecutive English (`zero`–`nine`, `oh`) or Hinglish (`shunya`–`nau`) digit words to digits (supports spaces, commas, hyphens; skipped above `20,000` chars).
- **Strict Validation**: Re-runs existing deterministic detectors (`EMAIL`, `PHONE`, `PAN`, `AADHAAR`, `CREDIT_CARD`) on the normalized text, maps matches back via `map[i]` / `endMap[i]`, drops overlaps with plain-text hits, tags survivors with `obfuscated: true`, and replaces the full original span so zero fragments survive.
- **Examples**:
  - `"My PAN is A B C D E 1 2 3 4 F."` $\rightarrow$ `PAN` (`MASK`, `Obfuscated`)
  - `"Aadhaar: २३४५ ६७८९ ०१२४"` $\rightarrow$ `AADHAAR` (`MASK`, Verhoeff-valid Devanagari)
  - `"Card 4111\u200B 1111\u200B 1111\u200B 1111"` $\rightarrow$ `CREDIT_CARD` (`MASK`, invisible `U+200B`)
  - `"Call me on nine eight seven six five four three two one zero."` $\rightarrow$ `PHONE` (`MASK`)
  - `"Read this normal sentence: one two three people came."` $\rightarrow$ **NOT flagged** (`< 8` words)

### E. Phase 7: Local PDF Upload & Masking (`<= 1 MB`)
- **UI**: **PDF ≤1MB** button in `ScanInput.tsx` validates `.pdf` extension and `<= 1,048,576` bytes.
- **Parser** (`src/popup/pdfExtractor.ts`):
  - Decompresses `/FlateDecode` streams via native browser `DecompressionStream('deflate')`.
  - Parses `/ToUnicode` CMap streams (`beginbfchar`, `beginbfrange`, 1-byte and 2-byte `Identity-H` glyph codes) and maps `/F1 ... Tf` font resources.
  - Filters out binary font/image/XRef/ObjStm streams scoped to each object's own dictionary (`objDict`), preserves spaces across `Td`/`TD`/`Tm`/`T*`/`TJ` kerning (`< -80`), strips control chars, and verifies readability.
  - Populates the popup input and auto-scans immediately.

---

## 5. Verified Test Results, Benchmarks & Honest Evaluations

- **Full Test Suite (`npx vitest run --maxWorkers=2`)**: **30 / 30 test files passed, 141 / 141 tests passed**. *(Note: under unconstrained parallel workers, `integration.test.ts` occasionally exceeded the 5,000 ms default timeout due to parallel ONNX model loading; with `--maxWorkers=2`, all 30 files pass cleanly.)*
- **Production Build (`npm run build`)**: Exited with code `0`, building `dist/popup.html`, `dist/background.js`, `dist/content.js`, `dist/guard.js`, `dist/manifest.json`, and `dist/wasm/`.
- **Phase 3 Alignment Benchmark** (`alignment.benchmark.test.ts` with `MockHashEmbeddingProvider`):
  - **98.5% (`64/65`)** overall entity decision accuracy (`100.0%` on 12/13 intents including `local_lookup` `7/7`; `80.0%` `4/5` on `translate`).
- **Phase 5 Re-identification Evaluations** (`evaluation.test.ts`):
  - **Held-Out (10 prompts, untuned)**: `TP=5, FP=0, FN=0, TN=5` $\rightarrow$ **Precision 100.0%, Recall 100.0%**.
  - **Internal Eval (30 prompts)**: `TP=16, FP=2, FN=0, TN=12` $\rightarrow$ **Precision 88.9%, Recall 100.0%**. Wrong cases (borderline false positives): `"I am a 29-year-old software engineer."` (`score=0.61`), `"A female teacher in Delhi."` (`score=0.622`).
- **Phase 6 Obfuscation Evaluations** (`scripts/eval-obfuscation.ts` & `obfuscation.property.test.ts`):
  - **Held-Out (15 cases)**: OLD `2/10 (20.0%)` $\rightarrow$ NEW **`10/10 (100.0%)`**, `FP=0`.
  - **Internal Eval (60 cases)**: OLD `8/38 (21.1%)` $\rightarrow$ NEW **`38/38 (100.0%)`**, `FP=0`.
  - **Property Tests**: **3,000 / 3,000** seeded obfuscated PAN, Aadhaar (Verhoeff), and Credit Card (Luhn) cases detected with exact spans and 100% masked.
- **Phase 7 PDF Extractor Tests** (`pdfExtractor.test.ts`): **6 / 6 passed** (uncompressed + `FlateDecode` + `Identity-H` `/ToUnicode` CMap + font-stream skipping + 1 MB limit + image-only rejection).

---

## 6. Known Limitations (Honest Scope)

- **Re-identification**: Heuristic estimate (`"Estimated combination risk (heuristic)"`), not formal $k$-anonymity; uses hand-chosen weights and a bounded ~85-title job list; no cross-message aggregation.
- **Obfuscation**: Covers the 5 listed normalizations only; creative encodings (Base64, leetspeak, mixed word/digit prose) can evade it; spelled-out words cover English + a small Hinglish set.
- **PDF Extraction**: Supports selectable text streams (uncompressed or `/FlateDecode` with standard/`ToUnicode` encoding) up to `1 MB`. Scanned image-only PDFs (requiring OCR) and encrypted/DRM PDFs are not supported locally.
- **Phase 4 DOM Guard**: Relies on site UI structure (`chatgpt.com`, `claude.ai`, `gemini.google.com`) and fails open visibly if a site changes its editor DOM.

---

## 7. Quick Start: Build, Test & Load in Chrome

```bash
# Install dependencies
npm install

# Run full test suite
npx vitest run --maxWorkers=2

# Build MV3 extension into ./dist/
npm run build
```

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `./dist/` folder.
3. Click the **Privacy Shield** icon to test the **24+ Examples** (9 categories), upload a **PDF ≤1MB**, or enable **Site Protection** for ChatGPT, Claude, or Gemini.

### Git Branches
- **`main`**: Unified latest codebase containing Phases 1–7 (`a63965c`+).
- **`oldmain`**: Backup of the frozen Phase 3.6 baseline (`25ea2b4`, tag `phase3.6-frozen`).
- **`phase4`**, **`reid`**, **`obfuscation`**: Feature development branches merged into `main`.
