# Privacy Shield — Known Limitations

## Re-identification (Combination) Risk

- **Heuristic estimate, not k-anonymity**: The combination risk score is an **estimated combination risk (heuristic)**, not a formal $k$-anonymity, $\ell$-diversity, or population-census probability measurement.
- **Hand-chosen weights and thresholds**: Attribute narrowing weights (`DATE_OF_BIRTH`, `ADDRESS`, `PINCODE`, `ORGANIZATION`, `JOB_ROLE`, `AGE`, `LOCATION`, `GENDER`), combination bonuses, and `none`/`low`/`medium`/`high` thresholds in `src/privacy-engine/reidentification/config.ts` are manually calibrated heuristics.
- **Small keyword and regex lists**: Quasi-identifier detection (`quasiDetectors.ts`) relies on a bounded list of ~85 job titles, English/Hinglish age patterns, explicit DOB/gender phrases, and context-gated 6-digit Indian pincodes. Unusual job titles, implicit demographic references, or non-Indian postal codes may not be detected.
- **No cross-message memory**: Combination risk is computed per prompt only; attributes spread across multiple turns in a conversation are not aggregated.

## Obfuscation-Resistant Detection

- **Bounded obfuscation coverage**: Only the listed transformations (zero-width/invisible characters, NFKC full-width characters, Unicode decimal digit scripts, $\ge 8$-char single-character separated runs, and $\ge 8$-word English/Hinglish spelled-out digits) are normalized. A determined adversary using creative encodings (e.g. Base64, leetspeak, or mixed word/digit prose) can still evade detection.
- **Spelled-out digit scope**: Covers English (`zero`–`nine`, `oh`) and a small Hinglish set (`shunya`–`nau`), and is skipped for texts over 20,000 characters to bound latency.
- **Internal evaluation only**: Detection rates reported in `scripts/eval-obfuscation.ts` come from an internal evaluation set rather than a third-party academic benchmark.
