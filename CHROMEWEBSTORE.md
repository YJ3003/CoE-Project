# Chrome Web Store Listing — Privacy Shield

## Listing Metadata

- **Name**: Privacy Shield - Local PII & Privacy Guard
- **Summary**: Local-first privacy engine preventing personal data from leaking to AI services and websites.
- **Category**: Productivity / Privacy & Security
- **Language**: English

---

## Detailed Description

Privacy Shield is a privacy-first browser extension designed to protect your sensitive personal and financial data from accidentally being sent to external AI services (ChatGPT, Claude, Gemini) and public web applications.

### Key Capabilities in Phase 1:
- 100% Local-First Processing: Zero external network requests, zero telemetry, no tracking, and no external servers.
- Deterministic PII Detection:
  * Email Addresses (RFC 5322 with domain TLD verification)
  * Phone Numbers (International & Indian mobile standards)
  * Indian PAN Cards (Permanent Account Numbers with taxpayer status classification)
  * Indian Aadhaar Numbers (12-digit format verified with the Verhoeff checksum algorithm)
  * Payment Cards (Credit and debit cards verified with the Luhn mod-10 algorithm and IIN brand detection)
  * Sensitive Web URLs (Flags authentication tokens and credentials in links)
- Instant Local Masking: Choose between standard `[TYPE]`, descriptive `[REDACTED: TYPE]`, or indexed `[TYPE_1]` tokens.
- Reversible In-Memory Pseudonymisation: Scoped tokens with local volatile restoration without storing sensitive mappings to disk.
- Phase 3 Data-Purpose Alignment: Evaluates whether each detected entity is needed for the user's inferred task (`Keep`, `Pseudonymise`, or `Mask`) with a one-time ~23MB local model download (`Xenova/all-MiniLM-L6-v2` from Hugging Face CDN, cached in browser CacheStorage; permissions remain unchanged).
- Non-Intrusive Design: Scanning is strictly triggered by user action — no continuous background keylogging.

---

## Permissions Justification

| Permission | Justification |
|---|---|
| `storage` | Used to store user interface preferences and the list of opt-in enabled site IDs (`chatgpt`, `claude`, `gemini`) locally. No user text or sensitive data is ever stored. |
| `activeTab` | Used only when the user explicitly clicks **Import** in the popup to retrieve highlighted text from the active tab, or runs **Run diagnostics** on the active tab. |
| `scripting` | Used together with `activeTab` for on-demand selection extraction, and to dynamically register/inject the submit-time guard script only on sites where the user has explicitly granted optional host permission. |
| `optional_host_permissions` (`chatgpt.com`, `claude.ai`, `gemini.google.com`) | Requested at runtime **only** when the user toggles on a specific site in **Site Protection**. Zero host permissions are requested at install. |

---

## Single Purpose Statement

Privacy Shield has a single purpose: to inspect and sanitize user-provided text locally within the browser before it is submitted to external web services or AI chat interfaces.

---

## User-Facing Privacy Explanation

> **Your text is read only when you press Send, and it never leaves your device.**  
> Privacy Shield does not monitor keystrokes, does not read other pages, and has no servers or analytics. When you enable a site (ChatGPT, Claude, or Gemini), Privacy Shield checks your message only at the moment you submit it, lets you review or override every redaction, and restores any pseudonym tokens locally in your browser.

---

## Privacy Policy & Data Use Disclosure

1. **Does the extension collect personally identifiable information?**
   No. All scanning and text analysis occurs strictly in-memory on the user's local device.
2. **Does the extension transfer user data across the network?**
   No. The extension contains zero outbound network requests and has no remote backend.
3. **Does the extension use analytics or telemetry?**
   No.
