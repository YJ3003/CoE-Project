# Privacy Shield — System Architecture

Privacy Shield is a local-first browser extension designed to protect users from inadvertently transmitting sensitive personal and confidential data to external AI systems, chat interfaces, and web applications.

---

## 1. Core Philosophy & Long-Term Pipeline

Privacy Shield is **not merely a PII detector**. While classical tools flag arbitrary keywords, Privacy Shield is architected around **data-purpose alignment** and **contextual risk awareness**:

```
                  ┌───────────────────────────────┐
                  │          User Input           │
                  └───────────────┬───────────────┘
                                  ▼
                  ┌───────────────────────────────┐
                  │    PII & Entity Detection     │
                  │ (Deterministic + Future NER)  │
                  └───────────────┬───────────────┘
                                  ▼
                  ┌───────────────────────────────┐
                  │ Context & Purpose Engine (P2) │
                  │  "What is the task/intent?"   │
                  └───────────────┬───────────────┘
                                  ▼
                  ┌───────────────────────────────┐
                  │ Data-Purpose Alignment (P3)   │
                  │ "Is this data needed for task"│
                  └───────────────┬───────────────┘
                                  ▼
                  ┌───────────────────────────────┐
                  │   Privacy Risk Assessment     │
                  │  (Severity × Destination)     │
                  └───────────────┬───────────────┘
                                  ▼
                  ┌───────────────────────────────┐
                  │       Privacy Decision        │
                  │  Allow / Mask / Pseudonymise  │
                  └───────────────┬───────────────┘
                                  ▼
                  ┌───────────────────────────────┐
                  │        Sanitised Text         │
                  └───────────────┬───────────────┘
                                  ▼
                  ┌───────────────────────────────┐
                  │     External AI / Website     │
                  └───────────────────────────────┘
```

---

## 2. Directory Structure & Modular Separation

The codebase follows a strict separation of concerns to ensure that Phase 1 deterministic logic can seamlessly evolve into AI/SLM contextual models without breaking core interfaces:

```
src/
├── background/                  # Manifest V3 background service worker
│   └── index.ts                 # Handles extension lifecycle & local message bus
├── content/                     # Manifest V3 content script
│   └── index.ts                 # Passive, non-intrusive on-demand listener
├── popup/                       # User interface (React 19 + TypeScript)
│   ├── components/              # UI components (Header, ScanInput, EntityCard, etc.)
│   ├── App.tsx                  # Primary extension state controller
│   └── App.css                  # Dark-mode glassmorphic design system
└── privacy-engine/              # Core privacy engine (pure, environment-agnostic)
    ├── detection/               # PII detection subsystem
    │   ├── detectors/           # Modular entity detectors
    │   │   ├── email.ts         # RFC 5322 email detector
    │   │   ├── phone.ts         # International & Indian phone detector
    │   │   ├── pan.ts           # Indian PAN with taxpayer status check
    │   │   ├── aadhaar.ts       # Indian Aadhaar with Verhoeff checksum
    │   │   ├── creditCard.ts    # Card detector with Luhn & IIN brand check
    │   │   └── url.ts           # Web links & sensitive auth tokens
    │   ├── validators/          # Checksum & algorithmic validation
    │   │   ├── luhn.ts          # Luhn mod-10 algorithm & brand detector
    │   │   └── verhoeff.ts      # Verhoeff dihedral D5 checksum
    │   ├── utils/
    │   │   └── overlap.ts       # Deterministic span overlap resolution
    │   └── registry.ts          # Extensible detector registry
    ├── alignment/                 # Data-Purpose Alignment (Phase 3: Necessity-by-Ablation)
    │   ├── types.ts             # TaskIntent, AlignmentDecision, EmbeddingProvider
    │   ├── config.ts            # Exported thresholds, weights, neverAutoKeep, multipliers
    │   ├── intentPrototypes.ts  # 13 task intents + cached prototype embeddings
    │   ├── necessityMatrix.ts   # Configurable intent × entityType prior table
    │   ├── syntacticCues.ts     # ~6-token regex cue scorer around entity spans
    │   ├── ablationScorer.ts    # Single-pass batch embedding drift scorer
    │   ├── alignmentEngine.ts   # Intent classifier, necessity combiner & decision policy
    │   ├── transformersEmbeddingProvider.ts # Lazy Xenova/all-MiniLM-L6-v2 (~23MB WASM)
    │   └── index.ts             # Public alignEntities() API
    ├── anonymization/           # Sanitization & Transformation subsystem
    │   ├── masking.ts           # Token, Descriptive, and Indexed masking
    │   ├── pseudonymizer.ts     # In-memory volatile session pseudonymizer
    │   └── applyDecisions.ts    # Single reverse-order KEEP/PSEUDONYMISE/MASK pass
    ├── context/                 # Context & Purpose Understanding (Phase 1 Baseline)
    │   └── index.ts             # Destination category classifier
    ├── risk/                    # Privacy Risk Assessment (Phase 1 Baseline)
    │   └── index.ts             # Weighted severity scoring & action policy
    ├── types/                   # Shared type definitions and interfaces
    │   ├── entity.ts            # Standard DetectedEntity model
    │   ├── detector.ts          # Detector interface
    │   ├── anonymizer.ts        # Masking & Pseudonymization models
    │   ├── context.ts           # Context & Intent models
    │   ├── risk.ts              # Risk assessment models
    │   └── engine.ts            # ScanResult and execution types
    └── index.ts                 # Main PrivacyEngine aggregator
```

---

## 3. Module Breakdown

### A. Detection Layer (`src/privacy-engine/detection/`)
The engine employs a **Hybrid Detection Architecture** combining deterministic rules and contextual Named Entity Recognition (NER):

```
                    Input Text
                        │
            ┌───────────┴───────────┐
            ↓                       ↓
   Deterministic Detection     Contextual Detection
   (Regex, Luhn, Verhoeff)     (Transformers.js / NER)
            │                       │
            └───────────┬───────────┘
                        ↓
               Entity Normalization
                        ↓
             Overlap Resolution Engine
             (Method Priority Scoring)
                        ↓
                 Final Entities
```

#### 1. Deterministic Detectors (`detectors/`)
- Credit cards **must** pass the Luhn mod-10 checksum and map to an authorized Issuer Identification Number (Visa, Mastercard, Amex, Discover, RuPay).
- Indian Aadhaar numbers **must** be 12 digits, start with 2–9 (UIDAI rule), and satisfy the **Verhoeff dihedral group $D_5$ algorithm**.
- Indian PAN numbers validate the 4th character against official Income Tax taxpayer designations (`P` = Individual, `C` = Company, `F` = Firm, etc.).
- RFC 5322 Emails and E.164 / Indian phone formats.

#### 2. Contextual NER Subsystem (`contextual/`)
- **Why Deterministic Rules Alone Are Insufficient**: Unstructured personal data such as personal names (`Rahul Sharma`), educational/corporate institutions (`RV College of Engineering`), and street addresses (`42 MG Road`) have no mathematical checksums or fixed syntactic patterns. Attempting to match them via regex creates severe false positives (e.g. tagging every capitalized sentence start as a name) or false negatives (missing unfamiliar names).
- **Model Selection & Licensing**: Quantized `Xenova/bert-base-NER` (~42.6MB ONNX INT8) running via `@xenova/transformers` in ONNX Runtime Web (WASM).
  - **Model Architecture**: Cased BERT-base (`dslim/bert-base-NER`) fine-tuned on CoNLL-2003 token classification, quantized to INT8 by Xenova. Note: It is full BERT-base, not DistilBERT.
  - **Authoritative License**: **MIT License** (as declared in the official Hugging Face model repository).
  - **Local-First Execution**: The model executes 100% locally on the CPU via WebAssembly inside the browser extension environment. Model weights are downloaded directly from the official Hugging Face CDN upon first use and cached in browser CacheStorage. **Zero prompt text or user data ever leaves the local device.**
- **Syntactic Address Synthesizer (`addressSynthesizer.ts`)**: Standard token classification models output `LOC` for cities and roads, but do not classify full addresses. The `AddressSynthesizer` binds premise numbers, flat/plot identifiers, and street suffixes (`Road`, `Street`, `Marg`, `Nagar`, `Cross`) into unified `ADDRESS` entities while preserving standalone cities as `LOCATION`.
- **Subword Token Alignment**: Maps WordPiece subword tokens (`##ma`, `##puram`) back to original Unicode character offsets `[start, end]` in the raw text.
- **Evaluation & Validation Methodology**: The system is measured against an internal 115-example evaluation suite across PERSON, LOCATION, ORGANIZATION, ADDRESS, MIXED, and STRUCTURED categories. *Disclaimer: This benchmark is an internal, project-specific evaluation dataset and not a scientifically validated academic benchmark.*
- **Configurable Confidence Thresholds**:
  ```typescript
  interface NerConfidenceThresholds {
    PERSON: number;       // default: 0.70
    LOCATION: number;     // default: 0.65
    ORGANIZATION: number; // default: 0.70
    ADDRESS: number;      // default: 0.75
  }
  ```
- **Deterministic Overlap Priority**: To prevent NER from corrupting structured identifiers (e.g., in `email Rahul@example.com`, NER might predict `Rahul` as `PERSON`), the overlap resolution formula applies a method priority boost:
  $$\text{Score} = (\text{Method Priority}) + (\text{Confidence} \times 1000) + (\text{Span Length} \times 10) + \text{Type Priority}$$
  Where deterministic checksum detectors have a priority of `+300`, regex rules have `+200`, and NER has `0`. Deterministic spans **always supersede** overlapping NER predictions.

### B. Anonymization Layer (`src/privacy-engine/anonymization/`)
- **`MaskingEngine`**: Replaces detected entities backwards from end to start, guaranteeing index stability without text drift. Supports all Phase 1 and Phase 2 entity types (`[PERSON]`, `[ADDRESS]`, `[LOCATION]`, `[ORGANIZATION]`, `[EMAIL]`, `[PHONE]`, `[PAN]`, `[AADHAAR]`, `[CREDIT_CARD]`, `[URL]`).
- **`LocalSessionPseudonymizer`**: Implements reversible pseudonymization using an **in-memory-only** mapping table.
  - Generates scoped tokens (`<PERSON_1>`, `<ADDRESS_1>`, `<LOCATION_1>`).
  - Supports `depseudonymize(sanitizedText, sessionId)` to restore original values.
  - **Security Guarantee**: Mapping keys and raw values are stored exclusively in volatile JavaScript runtime memory and are **never** persisted to `localStorage` or disk.

### C. Context Understanding Layer (`src/privacy-engine/context/`)
- **Baseline**: Inspects destination metadata (e.g. `chatgpt.com`, `claude.ai`, `gemini.google.com`) and classifies destinations into `public_ai`, `coding_assistant`, `search_engine`, or `external_form`.

### D. Privacy Risk Engine (`src/privacy-engine/risk/`)
- Evaluates overall severity using category weights:
  - Payment Card: 0.95
  - Aadhaar: 0.90
  - PAN: 0.85
  - Address: 0.70
  - Phone: 0.55
  - Person / Email: 0.50
  - Organization: 0.40
  - Location: 0.35
  - URL: 0.25
- Combines weighted severity with entity volume to compute risk tiers (`safe`, `low`, `medium`, `high`, `critical`) and actionable recommendations.

### E. Data–Purpose Alignment Engine (`src/privacy-engine/alignment/`)
- **Necessity-by-Ablation**: Combines batch sentence-embedding drift (`Xenova/all-MiniLM-L6-v2`, ~23MB quantized ONNX WASM), `NECESSITY_MATRIX` priors, and `scoreSyntacticCues()` (~6-token window):
  $$\text{necessity}_{\text{full}} = 0.5 \cdot \text{drift} + 0.3 \cdot \text{matrixPrior} + 0.2 \cdot \text{cueScore}$$
  $$\text{necessity}_{\text{rules\_only}} = 0.6 \cdot \text{matrixPrior} + 0.4 \cdot \text{cueScore}$$
- **Decision Policy (`ALIGNMENT_CONFIG`)**:
  - `neverAutoKeep`: `AADHAAR`, `CREDIT_CARD`, `PAN` are always `MASK`.
  - `exposureRisk = sensitivityWeight * (1 - necessity) * destinationMultiplier`.
  - `KEEP` if `necessity >= 0.65` and `sensitivityWeight <= 0.60`; `PSEUDONYMISE` if `necessity >= 0.35` or entity is `PERSON`/`ORGANIZATION`/`LOCATION`/`ADDRESS`; `MASK` otherwise.
- **`applyDecisions()` (`anonymization/applyDecisions.ts`)**: Applies `KEEP` (no-op), `PSEUDONYMISE` (`<TYPE_N>` via `LocalSessionPseudonymizer`), and `MASK` (`[TYPE]`) in a single reverse-order pass, and `BaselineRiskEngine.computeResidualRisk()` computes after-action risk.

### F. Obfuscation-Resistant Detection (`src/privacy-engine/detection/normalization/`)
- **Pipeline Position**: Runs in `DetectionRegistry.detect()` / `detectAsync()` immediately after plain-text detectors and merges results through `resolveOverlaps()`, with original-text matches always winning ties.
- **Offset-Map Design (`normalizer.ts`)**: Maintains `map[i]` (original start) and `endMap[i]` (original exclusive end) across zero-width removal, NFKC full-width normalization, non-Latin digit conversion, spaced-run collapsing ($\ge 8$ chars), and spelled-out digit conversion ($\ge 8$ words, skipped above 20,000 chars). Every matched entity maps back to its exact original span so masking removes all spaces, separators, and invisible characters.

### G. Re-identification (Combination) Risk Module (`src/privacy-engine/reidentification/`)
- **Data Flow Position**: Runs in `PrivacyEngine.scan()` immediately after entity detection (parallel to `AlignmentEngine`) and attaches `ScanResult.reidentification` without modifying detected entities, alignment decisions, or `riskAssessment`.
- **Quasi-Identifier Extraction (`quasiDetectors.ts`)**: Combines NER-derived quasi-identifiers (`LOCATION`, `ADDRESS`, `ORGANIZATION`) with regex/keyword detectors (`AGE`, `DATE_OF_BIRTH`, `PINCODE` near address/city cues, `JOB_ROLE`, and explicit `GENDER` cues).
- **Scoring Formula (`scorer.ts`)**:
  $$\text{score} = \min\Big(1,\; 1 - \prod_{i}(1 - w_i) + \sum_{\text{matched rules}} \text{bonus}\Big)$$
  Requires at least 2 distinct quasi-identifier kinds to exceed `low`, and picks the single leave-one-out suggestion whose removal lowers `score` the most.

---

## 4. Phase Evolution Strategy

| Phase | Focus | Implementation Strategy |
|---|---|---|
| **Phase 1** | Deterministic Foundation | Regex + Luhn/Verhoeff checksums, modular types, local UI, in-memory pseudonymization, 0 telemetry. (Completed) |
| **Phase 2** | Contextual NER | Hybrid pipeline: On-device quantized BERT-NER (~42MB ONNX WASM) + syntactic address parser for PERSON, ADDRESS, LOCATION, and ORGANIZATION. 100% on-device. (Completed) |
| **Phase 3 (Current)** | Data-Purpose Alignment | Necessity-by-Ablation using `Xenova/all-MiniLM-L6-v2` (~23MB ONNX WASM) + matrix priors + syntactic cues, per-entity KEEP/PSEUDONYMISE/MASK decisions, residual risk, and UI override/restore. (Completed) |
| **Phase 4** | Automated DOM Protection | Optional user-consented interception on AI chat boxes (ChatGPT, Claude, Gemini) with pre-submission confirmation banners. |
| **Phase 5** | Reversible Workflow Extension | Encrypted local vault for mapping table persistence across browser restarts, allowing automated response de-pseudonymization. |

---

## 5. Phase 4 Engine Hosting Spike & Decision

Before implementing Phase 4 submit-time interception, we evaluated where `PrivacyEngine` should execute:

1. **Content Script (Rejected)**: ChatGPT (`chatgpt.com`), Claude (`claude.ai`), and Gemini (`gemini.google.com`) enforce strict page `Content-Security-Policy` headers that block `wasm-unsafe-eval`, inline/blob workers, and large WASM bundles. Bundling `@xenova/transformers` (~1 MB+) into every page content script also bloats page memory.
2. **Offscreen Document (`chrome.offscreen`, Rejected)**: Would require adding the `"offscreen"` permission to `manifest.json`, violating the strict no-new-permissions constraint.
3. **Background Service Worker (`src/background/index.ts`, Chosen)**:
   - Runs under the extension's own `chrome-extension://` origin, completely isolated from target-site CSPs.
   - Already bundles `PrivacyEngine` (`dist/background.js`) with zero new manifest permissions (`storage`, `activeTab`, `scripting` remain unchanged).
   - Holds volatile per-tab pseudonymization sessions (`Map<tabId, sessionId>`) in service worker RAM, cleared on `chrome.tabs.onRemoved` (and naturally lost on browser restart/worker eviction).
   - If ONNX/WASM initialization is unavailable in the service worker context, `PrivacyEngine` gracefully falls back to deterministic detectors + `FastLocalProvider` + `rules_only` alignment with `< 5 ms` latency.
   - Content scripts communicate with the service worker via a typed `chrome.runtime.sendMessage` protocol (`src/content/guard/messaging.ts`) with a **3-second fail-open timeout**.



### Phase 4 Submit-Time Data Flow & Permission Model

- **Permissions**: Zero `host_permissions` at install; `optional_host_permissions` limited strictly to `https://chatgpt.com/*`, `https://claude.ai/*`, and `https://gemini.google.com/*`. Base `permissions` (`storage`, `activeTab`, `scripting`) remain unchanged.
- **Per-Site Opt-In (`src/background/siteAccess.ts`)**: Enabling a site calls `chrome.permissions.request()`, registers `guard.js` via `chrome.scripting.registerContentScripts()`, injects `guard.js` into already-open matching tabs via `chrome.scripting.executeScript()`, and stores only enabled site IDs in `chrome.storage.local`.

```
User enables site in Popup (SiteProtection.tsx)
   └─► chrome.permissions.request(siteOrigin)
   └─► chrome.scripting.registerContentScripts(guard.js) + executeScript on open tabs

User presses Enter (no Shift/IME) or clicks Send on enabled site
   └─► submitInterceptor.ts (capture-phase) reads composer text ONCE
   └─► messaging.ts (3s fail-open timeout) ──► background/index.ts (PrivacyEngine.scan)
   └─► Shadow-DOM Banner (banner.ts): Keep / Pseudonymise / Mask + Why? + Override
   └─► Send protected ──► background applies decisions (per-tab volatile session)
   └─► adapter.writeText() + single programmatic re-submit
   └─► responseRestorer.ts (MutationObserver on response container, text-node walk)
         └─► restores <TYPE_N> locally with "Restored locally" tooltip (no innerHTML)
```
