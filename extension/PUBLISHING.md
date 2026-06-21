# Publishing checklist — Chrome Web Store

## Pre-flight (code is already compliant)
- [x] Manifest V3
- [x] All JavaScript is local (no remote code) — required by CWS policy
- [x] Minimal permissions (`storage`, `notifications`, `activeTab` + scoped host)
- [x] Neutral name, no third-party trademark, "Unofficial" disclaimer
- [x] Privacy policy (PRIVACY.md) — host it at a public URL before submitting

## What you must provide in the Developer Dashboard
1. **Developer account** — one-time US$5 registration fee.
2. **Store icon** 128×128 + at least one **screenshot** (1280×800 or 640×400).
3. **Privacy policy URL** — publish PRIVACY.md somewhere public (e.g. a GitHub
   Pages link) and paste the URL.
4. **Permission justifications** — for each permission, a one-line reason
   (use the "why" lines in PRIVACY.md).
5. **Single purpose** statement — "Helps a user pre-fill their own seat
   preferences on ticketmaster.sg."
6. **Data usage disclosures** — declare: collects no user data, no sale of data.

## Real rejection risks (be ready)
- **ToS facilitation:** Google may reject extensions that automate actions on a
  site in ways its terms forbid. Keep the listing framed as a personal
  convenience/accessibility helper that respects purchase limits and stops at
  CAPTCHA/payment. Do **not** market it as "beat other buyers" / "grab inventory".
- **Trademark:** never use Ticketmaster's name or logo in the listing, name,
  icon, or screenshots.
- **Affiliation:** keep the "Unofficial / not affiliated" disclaimer visible.

## Packaging
From the project root:
    cd extension && zip -r ../seat-preference-assistant.zip . -x "*.md"
Upload the resulting zip in the Developer Dashboard.
