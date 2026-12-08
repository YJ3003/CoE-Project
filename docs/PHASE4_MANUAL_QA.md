# Phase 4 Manual QA Checklist (Real Sites)

Test each item on `https://chatgpt.com`, `https://claude.ai`, and `https://gemini.google.com` using the unpacked `dist/` build:

1. **Enable Site (Already-Open Tab)**:
   - Open `https://chatgpt.com` first, then open the Privacy Shield popup → **Site Protection (Send Guard)** → toggle **ChatGPT** ON.
   - Confirm Chrome prompts for permission **only** for `chatgpt.com`.
   - Click **Run diagnostics** in the popup: verify Permission granted, Script registered, Background reachable, Script running, and Composer matched all report **PASS** without reloading the tab.
2. **Send with PAN + Name**:
   - Type `"My name is Rahul Sharma and my PAN is ABCDE1234F."` and press **Enter** (or click **Send**).
   - Confirm the Shadow-DOM banner appears showing `PERSON` (`Pseudonymise`), `PAN` (`Mask`), `Why?`, and override badges.
   - Click **Send protected** → confirm `<PERSON_1>` and `[PAN]` are sent once without looping.
3. **Restore AI Reply**:
   - When the assistant responds with `<PERSON_1>` (even inside bold/nested tags or HTML-escaped), confirm it is automatically restored on screen to `Rahul Sharma` with a dotted underline and `"Restored locally"` tooltip.
4. **Send Original**:
   - Type a prompt with PII, press **Enter**, and click **Send original** → confirm the original text sends unchanged.
5. **Cancel**:
   - Type a prompt with PII, press **Enter**, and click **Cancel** (or press `Esc`) → confirm nothing is sent and composer text stays intact.
6. **Shift+Enter & IME**:
   - Press **Shift+Enter** inside the composer → confirm no banner appears and a newline is inserted.
7. **Disable Site**:
   - Toggle **ChatGPT** OFF in the popup → confirm future Enter/Send presses bypass interception.
8. **Adapter Broken Path**:
   - If site DOM changes so no composer is found, confirm sending is **not** blocked, a small notice `"Privacy Shield could not protect this message"` appears, and the popup shows `Adapter broken` with the last failure reason.
9. **Offline Mode / Model Not Loaded**:
   - Disconnect network (or block Hugging Face after first install) → confirm scanning still works in `rules_only` mode and never blocks sending.
10. **Debug Logging**:
    - Enable `chrome.storage.local.set({ ps_debug: true })` in DevTools → verify `[PrivacyShield]` stage logs appear with zero PII values logged.
