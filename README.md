# Privacy Shield 🛡️

> **A local-first browser extension protecting users from accidentally sending personal and sensitive information to external AI services and websites.**

---

## Overview

**Privacy Shield** prevents accidental data leakage to external Large Language Models (ChatGPT, Claude, Gemini, Copilot) and public web applications.

Unlike conventional regex-only matchers, Privacy Shield is architected around a multi-stage **Data-Purpose Alignment Pipeline**:
1. **PII Detection**: Identifies structured identifiers (Phase 1) and contextual entities (Phase 2+).
2. **Context & Purpose Understanding**: Analyzes what the user is doing and where the text is headed.
3. **Data–Purpose Alignment**: Evaluates whether the identified sensitive information is necessary for the stated purpose.
4. **Privacy Risk Assessment**: Computes a contextual risk score and recommends an action (*Allow*, *Warn*, *Mask*, or *Pseudonymise*).
5. **Sanitization / Pseudonymisation**: Transforms the text safely before transmission.

**Privacy Shield runs 100% locally on your machine.** It has zero telemetry, zero analytics, no external network requests, and no backend.

---

---

## Phase 2 — Contextual PII Detection

In **Phase 2**, Privacy Shield extends beyond deterministic patterns with an **On-Device Hybrid Named Entity Recognition (NER)** subsystem targeting unstructured entities:

- **Target Contextual Entities**:
  - `PERSON`: Unstructured personal names (e.g., *"My name is Rahul Sharma"* → `Rahul Sharma`).
  - `ADDRESS`: Physical street addresses with premises and roads (e.g., *"I live at 42 MG Road, Bengaluru"* → `42 MG Road`).
  - `LOCATION`: Standalone cities, states, and geographic regions (e.g., *"I am currently in Bengaluru"* → `Bengaluru`).
  - `ORGANIZATION`: Academic, corporate, and governmental institutions (e.g., *"I study at RV College of Engineering"* → `RV College of Engineering`).

### Why Deterministic Rules Alone Are Insufficient
Deterministic rules (regex and checksums) excel at fixed structures (Aadhaar, PAN, Credit Cards, Emails), but fail on contextual entities:
- Natural names and institutions have no fixed formats, prefixes, or algorithmic checksums.
- Writing regex for names produces catastrophic false positives on everyday capitalized words (e.g., *"Monday Morning"*, *"Please Confirm"*).
- Addresses combine variable components (premise numbers, street names, landmarks, areas, cities) that require contextual parsing rather than brittle rigid expressions.

### Chosen Model & Architecture
- **Model**: Quantized `Xenova/bert-base-NER` (~42.6MB ONNX INT8). Cased BERT-base (`dslim/bert-base-NER`) fine-tuned on CoNLL-2003 token classification (note: full BERT-base, not DistilBERT).
- **Authoritative License**: **MIT License** (as declared in the official Hugging Face repository).
- **Inference Runtime**: Runs 100% on-device inside the browser via `@xenova/transformers` and ONNX Runtime Web (WASM).
- **Syntactic Address Synthesizer**: Connects token classification outputs with premise/road indicators (`Road`, `Street`, `Marg`, `Nagar`, `Cross`) to output full `ADDRESS` spans without diluting standalone `LOCATION` cities.
- **Subword Token Alignment**: Reconstructs WordPiece subword offsets back to exact character indices `[start, end]`.
- **Hybrid Priority Overlap Resolution**: Deterministic detectors retain absolute priority (`+200` to `+300` score boost). In inputs like `email Rahul@example.com`, the `EMAIL` detector remains authoritative; NER will never corrupt structured tokens.

### Local-First Guarantee & Model Downloads
- **100% On-Device Inference**: No user prompt, text fragment, or detected entity is ever sent to an external server or cloud AI API.
- **Model Download Source**: Upon initial model initialization, the quantized ONNX model weights (`~42.6MB`) are fetched directly from the official Hugging Face CDN (`https://huggingface.co/Xenova/bert-base-NER`) and cached locally in the browser's persistent `CacheStorage`. Subsequent scans run instantly from local cache without network access.

### Internal Benchmark Evaluation
The contextual detection pipeline is evaluated across an internal **115-example benchmark dataset** covering PERSON (Indian and Western, full and single-name), LOCATION, ORGANIZATION, ADDRESS, MIXED PII, STRUCTURED PII non-regression, NEGATIVE sentences, and AMBIGUOUS cases.
*(Disclaimer: This benchmark is an internal engineering evaluation dataset used to track detection quality and failure modes, not a scientifically validated academic benchmark.)*

### How to Configure Confidence Thresholds
Thresholds are configurable in `src/privacy-engine/detection/contextual/types.ts`:
```typescript
export interface NerConfidenceThresholds {
  PERSON: number;       // Default: 0.70
  LOCATION: number;     // Default: 0.65
  ORGANIZATION: number; // Default: 0.70
  ADDRESS: number;      // Default: 0.75
}
```

### Known Limitations & False-Positive / False-Negative Risks
1. **Transliterated / Colloquial Indian Names**: Non-standard phonetic spellings without contextual clues (e.g. without *"my name is"* or capitalization) may have lower model confidence.
2. **Colloquial Addresses**: Landmark-based Indian addresses (e.g. *"opposite the old temple behind petrol bunk"*) lack standard street indicators and are often recognized as `LOCATION` entities rather than unified `ADDRESS` entities.
3. **Common Noun Ambiguity**: Single capitalized words (e.g., *"Hope"*, *"Grace"*) are pruned unless surrounded by clear personal name syntax.

---

## Phase 3 — Data–Purpose Alignment (Necessity-by-Ablation)

In **Phase 3**, Privacy Shield moves beyond binary "redact everything" detection by evaluating **whether the user's inferred task actually needs each entity's real value**. Every detected entity is assigned one of three decisions: **`KEEP`**, **`PSEUDONYMISE`**, or **`MASK`**.

### How Necessity Is Computed
1. **Intent Classification (`intentPrototypes.ts`, `alignmentEngine.ts`)**:
   - The prompt is embedded using quantized `Xenova/all-MiniLM-L6-v2` (~23MB ONNX INT8 via `@xenova/transformers` WASM) and compared via cosine similarity against 13 cached intent prototypes (`summarize`, `rewrite_edit`, `translate`, `code_debug`, `resume_career`, `email_draft`, `medical_query`, `legal_query`, `financial_calc`, `local_lookup`, `form_filling`, `data_validation`, `general_qa`).
   - Softmax confidence below `0.35` falls back to `general_qa`.
2. **Necessity-by-Ablation Drift (`ablationScorer.ts`)**:
   - For each entity (capped at 12 per prompt), a single-entity ablated variant is constructed with `[TYPE]` replacing only that entity.
   - Original + variants are batch-embedded in **one** `embed()` call, and semantic drift `1 - cosine(original, variant)` is normalized per prompt.
3. **Combined Necessity Score**:
   - **Full mode**: `necessity = 0.5 * drift + 0.3 * matrixPrior + 0.2 * cueScore`
   - **Rules-only fallback mode** (while the ~23MB model loads or when offline): `necessity = 0.6 * matrixPrior + 0.4 * cueScore`
   - `matrixPrior` comes from the configurable `NECESSITY_MATRIX` (`necessityMatrix.ts`), and `cueScore` comes from a ~6-token regex cue window (`syntacticCues.ts`).

### Configurable Decision Policy (`src/privacy-engine/alignment/config.ts`)
- **`neverAutoKeep`**: `['AADHAAR', 'CREDIT_CARD', 'PAN']` — high-sensitivity financial and government IDs are **never** automatically kept, even for validation questions (e.g., *"Is ABCDE1234F a valid PAN format?"* → `MASK` with an explanation that a dummy value suffices).
- **Exposure Risk**: `exposureRisk = sensitivityWeight * (1 - necessity) * destinationMultiplier`
- **Thresholds (`ALIGNMENT_CONFIG.thresholds`)**:
  - `KEEP`: `necessity >= 0.65`, entity not in `neverAutoKeep`, and `sensitivityWeight <= 0.60`
  - `PSEUDONYMISE`: `necessity >= 0.35` or entity is `PERSON` / `ORGANIZATION` / `LOCATION` / `ADDRESS` (reversible in-memory `<TYPE_N>` token)
  - `MASK`: otherwise (`[TYPE]`)
- **Residual Risk**: The risk engine computes both raw risk and **residual risk** after applying the recommended (or user-overridden) decisions.

### Known Limitations & Honest Benchmark Disclaimer
1. **Embedding Drift Is a Proxy, Not Formal Proof**: Semantic similarity shift approximates whether a task depends on an entity, and can be influenced by token length or phrasing.
2. **Multilingual / Hinglish Prompts**: Prompts mixing Hindi/regional languages with English may have lower prototype similarity and gracefully degrade to `rules_only` / `general_qa` confidence.
3. **Internal Benchmark Disclaimer**: Phase 3 is evaluated on an internal 42-prompt labelled dataset (`src/privacy-engine/alignment/__tests__/alignment.benchmark.test.ts`) using a deterministic mock embedder for CI. This is an internal engineering evaluation, not a scientifically validated academic benchmark.

---

## Phase 4 — Opt-In Submit-Time Protection (ChatGPT, Claude, Gemini)

In **Phase 4**, Privacy Shield adds an opt-in, per-site submit-time guard for `chatgpt.com`, `claude.ai`, and `gemini.google.com`:
- **Optional Host Permissions**: Zero host permissions are requested at install. Enabling a site in **Site Protection (Send Guard)** requests permission only for that domain and injects `guard.js` immediately (no reload required).
- **Submit-Time Only**: Composer text is read **only** when you press **Enter** (without `Shift` or IME composition) or click **Send** — never on keystrokes, input, or paste.
- **Shadow-DOM Pre-Send Banner**: Shows detected task, entity decisions (`Keep` / `Pseudonymise` / `Mask`), `Why?` reasons, per-entity overrides, and **Send protected** / **Send original** / **Cancel**.
- **In-Page Local Restore**: `responseRestorer.ts` watches only the assistant response container and restores `<PERSON_1>`-style tokens locally by walking text nodes (no `innerHTML`).
- **Fail-Open**: Any selector change, timeout (>3s), or error lets the original message send with a non-blocking notice.

---

## What is Intentionally NOT Implemented Yet

To adhere to deliberate architectural staging, the following components belong to later phases and are intentionally deferred:

| Feature | Deferred Phase | Rationale |
|---|---|---|
| **Encrypted Persistent Vault** | Phase 5 | In Phases 1–4, pseudonymization mappings remain in volatile memory for strict security (lost on browser restart or worker eviction). |

---

## Security & Permissions Disclosure

Privacy Shield is built according to the principle of least privilege:

```json
"permissions": [
  "storage",
  "activeTab",
  "scripting"
]
```

- **`storage`**: Used solely to save user interface preferences locally inside the browser.
- **`activeTab`**: Used only when the user explicitly clicks the "Import Selection" button in the popup to retrieve text they have currently highlighted in their active browser tab.
- **`scripting`**: Used in conjunction with `activeTab` to reliably execute on-demand selection extraction without requiring host permissions.
- **No Analytics / Telemetry**: The codebase contains zero tracking scripts or analytics libraries.
- **No External Requests**: The extension makes zero outbound HTTP/WebSocket requests.
- **No Background Keylogging**: Keystrokes are never monitored in the background.

---

## Installation & Setup

### Prerequisites
- [Node.js](https://nodejs.org/) v18+ (tested on Node v25.7)
- [Google Chrome](https://www.google.com/chrome/) or any Chromium-based browser (Brave, Edge, Arc)

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Unit Tests
Run the Vitest test suite covering detection accuracy, checksums, and negative cases:
```bash
npm test
```

To run tests in watch mode during development:
```bash
npm run test:watch
```

### 3. Build the Extension
Generate the optimized Manifest V3 production bundle in the `dist/` directory:
```bash
npm run build
```

This command will:
1. Generate pixel-perfect PNG icons for all required extension sizes (16, 32, 48, 128 px).
2. Bundle the React popup application via Vite.
3. Bundle the background service worker as a standalone module.
4. Bundle the passive content script as an isolated IIFE.
5. Copy `manifest.json` and icons into `dist/`.

---

## How to Load the Extension in Chrome

1. Open Google Chrome.
2. Navigate to `chrome://extensions` in the address bar.
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click the **Load unpacked** button in the top-left toolbar.
5. In the file picker, select the `dist/` folder inside this project directory:
   ```
   /Users/yugjain/Desktop/CoE Project/dist
   ```
6. The **Privacy Shield** extension will appear in your extension list with its blue shield icon.
7. Click the extensions puzzle icon in Chrome's toolbar and pin **Privacy Shield** for quick access.

---

## How to Test the Extension

### In the Extension Popup:
1. Click the **Privacy Shield** icon in your browser toolbar to open the popup.
2. Enter or paste text containing contextual or structured PII:
   - Example 1 (Contextual NER): `"My name is Rahul Sharma and I live at 42 MG Road, Bengaluru."`
   - Example 2 (Organization & Academic): `"I study at RV College of Engineering."`
   - Example 3 (Hybrid with Structured PII): `"My name is Rahul Sharma, phone +91 9876543210 and PAN is ABCDE1234F."`
   - Alternatively, highlight text on any webpage and click **"Import Selection"**.
3. Click **Scan for privacy** (or press <kbd>Cmd</kbd> + <kbd>Enter</kbd> / <kbd>Ctrl</kbd> + <kbd>Enter</kbd>).
4. Review the clean results:
   - **Summary Banner**: Displays item count and safety status (e.g. `3 sensitive items found`).
   - **Detected Sensitive Items**: Clean chips displaying entity type and value (`PERSON: Rahul Sharma`, `ADDRESS: 42 MG Road`, `LOCATION: Bengaluru`).
   - **Sanitized Preview**: Instant anonymized text (`"My name is [PERSON] and I live at [ADDRESS], [LOCATION]."`).
   - **1-Click Copy**: Copies sanitized text ready to paste into external AI services.

### Running Automated Test Suite:
Run the Vitest test suite covering all 51 deterministic and contextual tests:
```bash
npm test
```

---

## Re-identification risk

Privacy Shield includes a local **Re-identification (Combination) Risk** module (`src/privacy-engine/reidentification/`) that warns when individually harmless quasi-identifiers (such as city, employer, job role, age, date of birth, pincode, or gender) combine to narrow down one person—even when no direct identifier (`PERSON`, `PAN`, `AADHAAR`, `EMAIL`, `PHONE`) is present.

- **Explainable output**: Lists the contributing attributes, a plain-English explanation, and a one-click **Mask this detail** suggestion in the popup.
- **Honest limitation**: This is an **estimated combination risk (heuristic)** based on hand-chosen attribute weights and keyword/regex rules—not a statistical k-anonymity measurement or formal privacy probability.

---

## Obfuscation-resistant detection

Privacy Shield normalizes common evasion patterns into an offset-mapped canonical view and re-runs deterministic validators (Luhn, Verhoeff, PAN, Email, Phone) without changing validation rules:
- **Spaced / separated characters**: `"My PAN is A B C D E 1 2 3 4 F."` $\rightarrow$ detected as `PAN` (`Obfuscated`) and masked cleanly.
- **Non-Latin / full-width digits**: `"Aadhaar: २३४५ ६७८९ ०१२४"` $\rightarrow$ converted to ASCII digits, Verhoeff-validated, and masked.
- **Zero-width characters & spelled-out digits**: `"Call me on nine eight seven six five four three two one zero."` or cards with `U+200B` zero-width spaces $\rightarrow$ detected and fully removed from sanitized text.

---

## Architecture Reference

For an in-depth breakdown of module responsibilities and the planned evolution toward contextual SLM models, refer to [ARCHITECTURE.md](file:///Users/yugjain/Desktop/CoE%20Project/ARCHITECTURE.md).
