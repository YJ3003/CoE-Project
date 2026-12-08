# Privacy Shield — Detailed Technical Explanation (Done So Far)

> **File:** `phase1explaination.md`  
> **Project:** Privacy Shield (`coe-project`) — Local-First Browser Extension for PII Detection, Risk Assessment & Sanitization  
> **Scope:** Complete breakdown of the approach, what has been implemented so far (Phase 1 Deterministic Foundation + Phase 2 Contextual NER + Extension UI/Build), the end-to-end execution flow, and the exact internal logic of every module.

---

## 1. High-Level Approach & Core Philosophy

**Privacy Shield** is a **100% local-first Chrome Manifest V3 browser extension** designed to prevent users from accidentally leaking Personal Identifiable Information (PII) and sensitive data to external AI services (ChatGPT, Claude, Gemini, Copilot) and public websites.

Instead of relying on a single brittle regex list or sending user text to a remote API, the project is built around two core principles:

1. **Zero-Trust Local Execution**:
   - All detection, risk scoring, masking, and pseudonymization run **entirely on the user's device** (in browser JS/WASM).
   - There is **no backend**, **no telemetry**, **no analytics**, and **no keylogging**.
   - Even the neural NER model (`Xenova/bert-base-NER`, ~42.6 MB quantized INT8 ONNX) runs locally via `@xenova/transformers` and WebAssembly, caching weights in browser `CacheStorage`/`IndexedDB` after initial download.
2. **Modular Multi-Stage Pipeline (Data–Purpose Alignment Architecture)**:
   - Every stage is decoupled behind clean TypeScript interfaces (`Detector`, `ContextAnalyzer`, `RiskEngine`, `Anonymizer`, `Pseudonymizer`) inside `src/privacy-engine/`, which is completely independent of Chrome APIs and React UI.
   - This allows deterministic Phase 1 rules, Phase 2 on-device ML/NER, and future Phase 3–5 semantic alignment and DOM interception to plug into the same `PrivacyEngine` orchestrator without breaking callers.

---

## 2. What Is Done So Far vs. What Is Deferred

Although the project roadmap splits work into Phases 1–5, **both Phase 1 and Phase 2 are implemented in the current codebase**, along with the Chrome Extension UI and build pipeline:

### Implemented So Far
- **Core Privacy Engine (`src/privacy-engine/index.ts`)**: Full orchestrator (`PrivacyEngine`) supporting async `scan()`, sync `pseudonymize()`, `depseudonymize()`, `clearPseudonymSession()`, and dynamic detector registration.
- **Phase 1 — Deterministic PII Detection (`src/privacy-engine/detection/`)**:
  - 6 structured detectors: **Aadhaar** (with Verhoeff checksum), **Credit Card** (with Luhn checksum & IIN/BIN brand detection), **Indian PAN** (with taxpayer category validation), **Email** (RFC-style + TLD/punctuation rules), **Phone** (Indian/E.164/North American + anti-false-positive filters), and **URL** (with sensitive auth/token query param detection).
- **Phase 2 — Contextual Hybrid NER (`src/privacy-engine/detection/contextual/`)**:
  - **On-device BERT NER** (`TransformersNerProvider` using `Xenova/bert-base-NER` quantized ONNX) with WordPiece subword-to-character offset reconstruction.
  - **Fast Local Contextual Heuristics** (`FastLocalProvider`) for intro-based `PERSON` names, `ORGANIZATION` names, and `LOCATION` cities/states.
  - **Syntactic Address Synthesizer** (`AddressSynthesizer`) for Indian & international street addresses, apartment complexes, and elevating `premise + NER LOCATION` into `ADDRESS`.
  - **Method-Priority Overlap Resolution** (`resolveOverlaps`) ensuring deterministic checksum/regex detections always supersede overlapping ML predictions.
- **Anonymization & Reversible Pseudonymization (`src/privacy-engine/anonymization/`)**:
  - `MaskingEngine` supporting `token`, `descriptive`, `indexed`, `asterisks`, and custom masking.
  - `LocalSessionPseudonymizer` supporting volatile in-memory `<TYPE_N>` token replacement and `depseudonymize()` restoration.
- **Baseline Context & Risk Engines (`src/privacy-engine/context/`, `src/privacy-engine/risk/`)**:
  - Destination URL categorization (`public_ai`, `coding_assistant`, `search_engine`, `external_form`, `unknown`).
  - Weighted severity + volume risk scoring (`safe`, `low`, `medium`, `high`, `critical`) and action recommendations (`allow`, `warn`, `mask`, `pseudonymise`, `block`).
- **Chrome Extension (Manifest V3) (`public/manifest.json`, `src/popup/`, `src/content/`, `src/background/`)**:
  - React 19 + TypeScript popup UI (`Header`, `ScanInput`, `ScanResultView`) with clipboard paste, webpage text selection import, masked entity previews, and 1-click sanitized copy.
  - Passive on-demand content script (`PRIVACY_SHIELD_GET_SELECTION`) and background service worker (`PRIVACY_SHIELD_SCAN`, `PRIVACY_SHIELD_PING`).
  - Vite + custom Node build scripts (`scripts/generate-icons.js`, `scripts/build-extension.js`).
- **Unit Tests & Internal Evaluation Suite (`tests/`)**:
  - Unit tests for every deterministic detector, masking, pseudonymizer, full engine, contextual NER, and a 115-example internal NER benchmark suite.

### Intentionally Deferred (Not Implemented Yet)
- **Phase 3 — Data–Purpose Alignment Engine**: Semantic NLP/SLM intent analysis to decide if detected PII is *necessary* for the user's task (`BaselineContextAnalyzer` currently returns a static baseline `intent`).
- **Phase 4 — Continuous Keystroke Interception & Automated DOM Mutation**: Scanning is strictly user-triggered in the popup; no keystroke listeners or automatic DOM rewriting on ChatGPT/Claude/Gemini.
- **Phase 5 — Encrypted Persistent Vault**: Pseudonymization mappings live strictly in volatile JS memory (`Map`) and are lost when the session/popup closes.

---

## 3. End-to-End Execution Flow (What Actually Happens)

When a user interacts with the extension popup (`src/popup/App.tsx`):

1. **Input Acquisition (`src/popup/components/ScanInput.tsx`)**:
   - The user types/pastes text into the textarea, or clicks **"Import Selection"**.
   - Clicking **Import Selection** queries the active browser tab (`chrome.tabs.query`), rejects restricted pages (`chrome://`, `edge://`, `chrome-extension://`), sends `PRIVACY_SHIELD_GET_SELECTION` to `src/content/index.ts`, and falls back to `chrome.scripting.executeScript` if the content script isn't injected yet.
2. **Scan Trigger (`src/popup/App.tsx`)**:
   - Clicking **"Scan for privacy"** (or pressing `Ctrl+Enter` / `Cmd+Enter`) calls:
     ```ts
     defaultPrivacyEngine.scan(inputText, { masking: { style: 'token' } })
     ```
     *(Note: `src/background/index.ts` also exposes `PRIVACY_SHIELD_SCAN` calling `defaultPrivacyEngine.scan()`, while the popup currently invokes `defaultPrivacyEngine` directly in-popup.)*
3. **Engine Pipeline (`PrivacyEngine.scan` in `src/privacy-engine/index.ts`)**:
   - **Step 1 — Hybrid Detection**: Calls `this.registry.detectAsync(text, options.enabledTypes)`. Runs all 6 deterministic detectors synchronously and `ContextualNerDetector.detectAsync()` asynchronously, then passes all raw detections through `resolveOverlaps()`.
   - **Step 2 — Context Analysis**: Calls `this.contextAnalyzer.analyzeContext(text, options.contextMetadata)` to classify `destination` from `metadata?.destinationUrl`.
   - **Step 3 — Risk Assessment**: Calls `this.riskEngine.assess(entities, contextAnalysis)` to compute `overallScore`, `level`, `recommendedAction`, `riskFactors`, and `reasons`.
   - **Step 4 — Sanitization**: Calls `this.maskingEngine.mask(text, entities, options.masking)` to replace detected spans backwards from end to start.
   - **Step 5 — Aggregation**: Counts entities per `PiiType`, records `durationMs` via `performance.now()`, and returns `ScanResult`.
4. **Result Rendering (`src/popup/components/ScanResultView.tsx`)**:
   - If `entities.length === 0`, renders the green **"No sensitive information found"** state.
   - Otherwise, renders the warning count banner, a list of detected entities with partially masked previews (`formatMaskedPreview()`), the full `sanitizedText` box, and a **"Copy sanitized text"** button.

---

## 4. Actual Logic — Module-by-Module Deep Dive

### 4.1 Core Data Models (`src/privacy-engine/types/`)

- **`PiiType` (`entity.ts`)**:
  - Active Phase 1 types: `'EMAIL' | 'PHONE' | 'PAN' | 'AADHAAR' | 'CREDIT_CARD' | 'URL'`
  - Active Phase 2 types: `'PERSON' | 'ADDRESS' | 'LOCATION' | 'ORGANIZATION'`
  - Reserved future types: `'API_KEY' | 'IP_ADDRESS' | 'SSN' | 'CUSTOM'`
- **`DetectedEntity` (`entity.ts`)**:
  - `{ id, type, value, start, end, confidence, detectionMethod, metadata? }`
  - `start` (inclusive) and `end` (exclusive) are 0-based character indices in the original text.
  - `detectionMethod` tracks provenance (`'checksum_luhn'`, `'checksum_verhoeff'`, `'rule_based'`, `'rule'`, `'regex'`, `'address'`, `'ner'`, etc.).

---

### 4.2 Deterministic Validators & Detectors (`src/privacy-engine/detection/`)

All 6 deterministic detectors are registered in `DetectionRegistry.registerDefaults()` (`src/privacy-engine/detection/registry.ts`).

#### 1. Aadhaar Detector (`detectors/aadhaar.ts`) + Verhoeff (`validators/verhoeff.ts`)
- **Regex**: `/\b([2-9]\d{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4})\b/g` (matches `XXXX XXXX XXXX`, `XXXX-XXXX-XXXX`, or 12 contiguous digits starting with `2–9` per UIDAI rules).
- **Filtering**:
  1. Strips non-digits; must be **12 digits** and not start with `0` or `1`.
  2. Rejects all-identical digits (e.g., `222222222222`) via `/^(\d)\1+$/`.
  3. Rejects the trivial sequence `234567890123`.
- **Verhoeff Checksum (`validateVerhoeff`)**:
  - Uses the Dihedral group $D_5$ multiplication table (`D_TABLE`, 10×10), permutation table (`P_TABLE`, 8×10), and inverse table (`INV_TABLE`).
  - Reverses the 12 digits and iteratively computes `c = D_TABLE[c][P_TABLE[i % 8][digit]]` starting from `c = 0`.
  - Valid if and only if final `c === 0`.
- **Output**: `confidence: 0.99`, `detectionMethod: 'checksum_verhoeff'`, `category: 'government_id'`.

#### 2. Credit Card Detector (`detectors/creditCard.ts`) + Luhn (`validators/luhn.ts`)
- **Regex**: `/\b(?:\d[ -]*?){13,19}\b/g` (13–19 digits with optional spaces or hyphens).
- **Filtering & Validation**:
  1. Strips non-digits; requires length `13 <= len <= 19`.
  2. `validateLuhn()`: Rejects all-identical digits, then runs standard mod-10 doubling from right to left (if `digit * 2 > 9`, subtracts `9`). Requires `sum % 10 === 0`.
  3. `identifyCardBrand()`: Matches IIN/BIN prefixes for **Visa** (`4...`), **Mastercard** (`51–55`, `2221–2720`), **American Express** (`34`, `37`), **Discover** (`6011`, `65`, `644–649`, `622126–622925`), **RuPay** (`60`, `65`, `81`, `82`, `508`, `353`, `356`), **Diners Club** (`300–305`, `36`, `38`), and **JCB** (`2131`, `1800`, `35...`).
  4. **Crucial rule**: If `brand === 'Unknown Card'`, the match is **discarded** to prevent random 13–19 digit IDs that happen to pass Luhn from causing false positives.
- **Output**: `confidence: 0.99`, `detectionMethod: 'checksum_luhn'`, `metadata.cardBrand = brand`, `category: 'financial'`.

#### 3. Indian PAN Detector (`detectors/pan.ts`)
- **Regex**: `/\b([a-zA-Z]{5}\d{4}[a-zA-Z])\b/g` (5 letters, 4 digits, 1 letter).
- **Validation**:
  - Rejects matches where the first 5 letters are identical (`/([A-Z])\1{4}/`).
  - Inspects the **4th character** (`upper.charAt(3)`) against `TAXPAYER_STATUS_MAP`:
    - `P` (Individual), `C` (Company), `H` (HUF), `A` (AOP), `B` (BOI), `G` (Government Agency), `J` (Artificial Juridical Person), `L` (Local Authority), `F` (Firm/LLP), `T` (Trust).
  - If the 4th char is a known status code → `confidence: 0.99`; otherwise → `confidence: 0.85`.
- **Output**: `detectionMethod: 'rule_based'`, `metadata.panTaxpayerStatus`, `category: 'government_id'`.

#### 4. Email Detector (`detectors/email.ts`)
- **Fast-path**: Returns `[]` immediately if `!text.includes('@')`.
- **Regex**: Simplified RFC 5322 pattern `[local]@[domain].[tld]+`.
- **Cleaning & Validation**:
  1. Trims trailing sentence punctuation (`.,;:!?)]>'"\`) and leading wrappers (`<('"/\`), adjusting `start` and `end`.
  2. Splits on `@` (must yield exactly 2 non-empty parts).
  3. Rejects consecutive dots (`..`) in local or domain parts.
  4. Validates TLD: last dot-separated segment must be `>= 2` alphabetic characters (`/^[a-zA-Z]+$/`).
- **Output**: `confidence: 0.98`, `detectionMethod: 'regex'`, `category: 'contact'`.

#### 5. Phone Detector (`detectors/phone.ts`)
- **Regex**: `/(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{1,4})?/g`
- **Cleaning & Anti-False-Positive Logic (`isValidPhoneCandidate`)**:
  1. Trims leading/trailing whitespace and punctuation (`.,;:!?)]>'"\`, leading `:,;`).
  2. Digit count must be `10 <= digitsOnly.length <= 15`.
  3. Rejects all-identical digits (`0000000000`) and sequential digits (`1234567890`, `0123456789`).
  4. Checks 5-char `prefix` and `suffix` in `fullText`: rejects if immediately adjacent to another digit (prevents slicing inside longer numbers).
  5. Rejects date formats (`YYYY-MM-DD`, `DD-MM-YYYY`, `.` or `/`), IPv4-like strings (`\d{1,3}.\d{1,3}.\d{1,3}.\d{1,3}`), and math equations (if line contains `=\s*\d+` and candidate contains `-` or `+`).
- **Confidence**: `0.96` if Indian mobile (`[6-9]\d{9}`, `+91[6-9]...`, `0[6-9]...`) or international prefix (`+` / `00`); `0.90` otherwise. `detectionMethod: 'rule_based'`.

#### 6. URL Detector (`detectors/url.ts`)
- **Regex**: `/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'{}|\\^`[\]]+/gi`
- **Cleaning & Sensitivity Check**:
  - Trims trailing sentence punctuation; requires `raw.length >= 6`.
  - Tests against `SENSITIVE_PARAM_PATTERN`: `token`, `api_key`/`api-key`, `auth`, `secret`, `password`, `access_token`, `bearer`, `session_id`, `private_key` followed by `=...`.
  - If sensitive parameter is present → `confidence: 0.99`, `isSensitiveUrl: true`; else `confidence: 0.92`, `isSensitiveUrl: false`. `detectionMethod: 'regex'`.

---

### 4.3 Contextual NER Subsystem (`src/privacy-engine/detection/contextual/`)

`ContextualNerDetector` (`contextualDetector.ts`) supports three execution modes (`'hybrid'` default, `'pure_ner'`, `'heuristics_only'`) and configurable minimum confidence thresholds (`types.ts`):
- `PERSON`: `0.70`
- `LOCATION`: `0.65`
- `ORGANIZATION`: `0.70`
- `ADDRESS`: `0.75`

#### Hybrid Async Pipeline (`detectAsync` in `contextualDetector.ts`)
1. **Neural NER (`TransformersNerProvider` in `providers/transformersProvider.ts`)**:
   - Lazily initializes `@xenova/transformers` `pipeline('token-classification', 'Xenova/bert-base-NER', { quantized: true })` with `allowLocalModels = true` and `allowRemoteModels = true`.
   - Runs token classification with `{ ignore_labels: [] }`.
   - **`reconstructEntitySpans(originalText, tokens)`**:
     - Maps CoNLL-2003 tags `PER` → `PERSON`, `LOC` → `LOCATION`, `ORG` → `ORGANIZATION` (ignores `O` and other tags).
     - Strips WordPiece `##` prefix, locates the token forward from `cursor` in `originalText`, and expands `wordStart`/`wordEnd` to enclosing `[A-Za-z0-9]` word boundaries.
     - Merges consecutive tokens of the same `type` if they overlap/touch or are separated by a valid connector (`\s+`, `-\s*`, or `\s+(?:of|and|the|for)\s+`), averaging their confidence scores.
     - Filters out fragments shorter than 2 chars or anomalous prefixes (`ta`, `pro`, `##`).
2. **Fast Local Heuristics (`FastLocalProvider` in `providers/fastLocalProvider.ts`)**:
   - Runs alongside ML NER and adds any entity not already covered within `±2` chars of an ML candidate of the same type:
     - **Persons**: Matches strong contextual introductions (`My name is`, `This is`, `Call me`, `Contact`, `Dr.`, `Mr.`, `Ms.`, `Mrs.`, `I am`) followed by 1–4 capitalized words (`confidence: 0.95`). Filters out `COMMON_NON_PERSON_WORDS` and `KNOWN_LOCATIONS`. *(Generic two-word capitalized heuristics are intentionally disabled to avoid false positives.)*
     - **Organizations**: Matches institutional suffixes (`College`, `University`, `Institute`, `Hospital`, `Foundation`, `Laboratories`, `Technologies`, `Tech`, `Solutions`, `Corporation`, `Corp.`, `Ltd.`, `Limited`, `Inc.`) and explicit Indian institutes (`RV College of Engineering`, `IIT ...`, `NIT ...`, `AIIMS`, `IIM ...`) at `confidence: 0.94`.
     - **Locations**: Matches capitalized 1–3 word phrases against `KNOWN_LOCATIONS` (major Indian metros/states and global cities) at `confidence: 0.95`, skipping spans already inside an `ORGANIZATION`.
3. **Address Synthesis (`AddressSynthesizer` in `addressSynthesizer.ts`)**:
   - Runs 8 regex `ADDRESS_PATTERNS` covering:
     1. Premise/number + road name + road suffix (`Road`, `Street`, `Marg`, `Nagar`, `Cross`, `Main`, `Layout`, `Colony`, `Sector`, `Phase`, `Block`, `Ring Road`, `Feet Road`, etc.) + optional Phase/Stage/Block.
     2. Cross & Main layouts (e.g., `7th Cross, 4th Main, Indiranagar`, `100 Feet Road, Indiranagar`).
     3. Indian block layouts (e.g., `Koramangala 4th Block`).
     4. Locality + compass direction after context cues (`apartment in Bandra West`).
     5. Gated apartment complexes after context cues (`reside at Prestige Shantiniketan, Whitefield`).
     6. Premise + apartment complex (`Flat 302, Prestige Lakeside Habitat`).
     7. Landmark-relative addresses (`near City Hospital, Outer Ring Road`).
     8. Informal `#` addresses (`#54, 3rd cross road near bus stop`).
   - **NER Elevation**: Scans `existingEntities` for any `LOCATION` preceded within 25 chars by a premise/number prefix (e.g., `42 ` before `MG Road`) where the `LOCATION` ends in a road suffix or starts with a known road prefix (`MG`, `Brigade`, `Ring`, `Park`, `Commercial`, `Church`, `Downing`, `Nehru`, `Cunningham`). Elevates the combined span to `ADDRESS` (`confidence: 0.94`).
   - **Deduplication & Pruning**: `ContextualNerDetector` removes any `LOCATION` entity completely encompassed inside a synthesized `ADDRESS` span (`r.start >= addr.start && r.end <= addr.end`), keeping standalone trailing cities (like `Bengaluru` in `42 MG Road, Bengaluru`) as `LOCATION`.
4. **Threshold Filtering (`normalizeAndFilter`)**:
   - Drops candidates below `this.thresholds[item.type]` or with `value.length < 2`, and normalizes into `DetectedEntity`.

*(Note: Synchronous `ContextualNerDetector.detect()` is also implemented as a lightweight fallback using `AddressSynthesizer` + `fastLocalSync` name-intro regex when `mode !== 'pure_ner'`.)*

---

### 4.4 Overlap Resolution (`src/privacy-engine/detection/utils/overlap.ts`)

Because multiple detectors run independently over the same text (e.g., `Rahul@example.com` triggers `EMAIL`, while BERT NER might tag `Rahul` as `PERSON`), `resolveOverlaps(entities)` resolves collisions deterministically:

1. **Pre-sort**: `start` ascending → span `length` descending → `confidence` descending → `TYPE_PRIORITY` descending.
2. **Greedy Sweep**: Compares `current` against the last kept entity `prev`. If `current.start < prev.end` (overlap), computes `getEntityScore()` for both and keeps the higher-scoring one:
   $$\text{Score} = \text{MethodPriority} + (\text{Confidence} \times 1000) + (\text{SpanLength} \times 10) + \text{TypePriority}$$
3. **Method Priority Boosts (`METHOD_PRIORITY`)**:
   - `checksum_luhn`, `checksum_verhoeff`: **`300`**
   - `rule_based`, `rule`, `regex`: **`200`**
   - `address`: **`100`**
   - `contextual_ner`, `ner`: **`0`**
   - Result: Deterministic checksum and regex detectors **always** override overlapping NER predictions.

---

### 4.5 Anonymization & Pseudonymization (`src/privacy-engine/anonymization/`)

#### 1. `MaskingEngine` (`masking.ts`)
- Sorts entities **descending by `start`** so string slicing (`sanitized.slice(0, start) + token + sanitized.slice(end)`) never shifts earlier indices.
- Pre-computes per-type 1-based indices in ascending order when `style === 'indexed'`.
- Supported styles:
  - `'token'` (default): `[EMAIL]`, `[PERSON]`, `[ADDRESS]`, etc.
  - `'descriptive'`: `[REDACTED: EMAIL]`
  - `'indexed'`: `[EMAIL_1]`, `[EMAIL_2]`
  - `'asterisks'`: `'*'.repeat(Math.max(4, entity.end - entity.start))`
  - `customMasker(entity, index)`: user-supplied callback.

#### 2. `LocalSessionPseudonymizer` (`pseudonymizer.ts`)
- Maintains `sessions: Map<string, SessionMapping>` **strictly in volatile RAM** (never written to `localStorage`, `chrome.storage`, or disk).
- `pseudonymize(text, entities)`:
  - Generates `sessionId = ps_<timestamp>_<random>`.
  - Iterates entities in forward order, assigning `<TYPE_N>` (reusing the same token if `entity.value` already appeared in that session).
  - Replaces spans backwards from end to start.
- `depseudonymize(pseudonymizedText, sessionId)`: Replaces every `<TYPE_N>` token in the session map back with its original string.
- `clearSession(sessionId)`: Clears both maps and deletes the session.

---

### 4.6 Context & Risk Engines (`src/privacy-engine/context/` & `src/privacy-engine/risk/`)

#### `BaselineContextAnalyzer` (`context/index.ts`)
- Parses `metadata?.destinationUrl` with `new URL(url).hostname.toLowerCase()`:
  - `chatgpt.com`, `openai.com`, `claude.ai`, `gemini.google.com` → `'public_ai'`
  - `github.com`, `gitlab.com` → `'coding_assistant'`
  - `google.com`, `bing.com`, `perplexity.ai` → `'search_engine'`
  - Any other valid URL → `'external_form'`
  - Missing/invalid URL → `'unknown'`
- Returns a baseline `UserIntent` (`category: 'general'`, `isPersonalDataNecessary: false`).

#### `BaselineRiskEngine` (`risk/index.ts`)
- Evaluates each detected entity to find `maxSeverity`:
  - `CREDIT_CARD`: `0.95`
  - `AADHAAR`: `0.90`
  - `PAN`: `0.85`
  - `URL`: `0.85` if `isSensitiveUrl`, else `0.25`
  - `ADDRESS`: `0.70`
  - `PHONE`: `0.55`
  - `PERSON`: `0.50`
  - `EMAIL`: `0.45`
  - `ORGANIZATION`: `0.40`
  - `LOCATION`: `0.35`
  - Default/other: `0.40`
- Applies `volumeMultiplier = Math.min(1.0, 1.0 + (entities.length - 1) * 0.05)` to compute `overallScore = Math.min(1.0, Number((maxSeverity * volumeMultiplier).toFixed(2)))`.
- Maps `overallScore` to `RiskLevel` and `PrivacyAction`:
  - `>= 0.85` → `critical` / `block`
  - `>= 0.65` → `high` / `mask`
  - `>= 0.35` → `medium` / `mask`
  - `> 0` → `low` / `warn` (upgraded to `mask` if `context?.destination === 'public_ai'`)
  - `0` entities → `safe` / `allow`

---

### 4.7 Chrome Extension & Build System

- **Manifest (`public/manifest.json`)**: Manifest V3, permissions `["storage", "activeTab", "scripting"]`, `popup.html` action, `background.js` ES module service worker, and `content.js` on `https://*/*` and `http://*/*` at `document_idle`.
- **Content Script (`src/content/index.ts`)**: Listens for `PRIVACY_SHIELD_GET_SELECTION` and `PRIVACY_SHIELD_PING`; reads `window.getSelection()` or active `<input>`/`<textarea>` selection range.
- **Background Worker (`src/background/index.ts`)**: Listens for `PRIVACY_SHIELD_PING` and async `PRIVACY_SHIELD_SCAN` (calling `defaultPrivacyEngine.scan`).
- **Popup UI (`src/popup/`)**:
  - `ScanResultView.tsx` formats entity previews (`formatMaskedPreview`) so structured PII is partially redacted in the chip list (e.g., `•••• •••• •••• 1234` for cards, `•••• •••• 9012` for Aadhaar, `AB•••@domain` for email, `ABCDE••••F` → `ABCD••••F` for PAN) while contextual entities (`PERSON`, `ADDRESS`, `LOCATION`, `ORGANIZATION`) are shown clearly for user verification.
- **Build (`package.json`, `vite.config.ts`, `scripts/build-extension.js`)**:
  - `npm run build` runs:
    1. `node scripts/generate-icons.js` (generates 16, 32, 48, 128 px PNG icons)
    2. `vite build` (bundles `popup.html` + React app into `dist/`)
    3. `node scripts/build-extension.js` (bundles `src/background/index.ts` as ES `dist/background.js`, `src/content/index.ts` as self-contained IIFE `dist/content.js`, and copies `public/manifest.json` + `public/icons/` into `dist/`).

---

### 4.8 Test & Evaluation Suite (`tests/`)

- **Unit Tests (`tests/privacy-engine/`)**:
  - `aadhaar.test.ts`, `creditCard.test.ts`, `pan.test.ts`, `email.test.ts`, `phone.test.ts`, `url.test.ts`
  - `masking.test.ts`, `pseudonymizer.test.ts`
  - `contextualNer.test.ts`
  - `engine.test.ts` (end-to-end `PrivacyEngine` integration)
- **NER Evaluation (`tests/evaluation/`)**:
  - `dataset.ts`: 115-example internal benchmark dataset across `PERSON`, `LOCATION`, `ORGANIZATION`, `ADDRESS`, `MIXED`, `STRUCTURED`, `NEGATIVE`, and `AMBIGUOUS` categories.
  - `nerEvaluation.test.ts` & `runBenchmark.test.ts`: Compare `pure_ner`, `heuristics_only`, and `hybrid` modes.
