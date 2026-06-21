# Seat Preference Assistant (Unofficial) — ticketmaster.sg

An open-source, **personal-use** Chrome extension that speeds up *your own* seat
selection on [ticketmaster.sg](https://ticketmaster.sg). You set your preferred
sections, category and quantity once; when you reach the seat-selection page it
picks a matching section, sets the quantity, and clicks the site's own
**"Best Available"** to place seats on hold — then **hands control back to you**
for the CAPTCHA and payment.

> **Why this exists.** Ordinary fans increasingly lose out to industrial-scale
> scalper bots that hoover up inventory the instant a sale opens. This tool tries
> to give a single human a *fair, faster* manual checkout — clicking the buttons
> you would click, just quicker — **without** crossing the lines that real bots
> cross. It is deliberately built to stay within the rules (see below). It is not
> a scalping tool, and it will not turn you into one.

---

## What it does — and what it deliberately does NOT do

**It does:**
- Wait until *you* have passed the queue and logged in (it activates only on the
  seat-selection URL).
- Auto-click **Find tickets** on the event page (matching your date/time if the
  event has multiple shows).
- Pick your preferred **section** (priority order, with optional fallback to any
  available section).
- Set your **category + quantity**, **clamped to the site's per-person limit**.
- Click the site's native **Best Available** to put seats on hold.
- On the verification page: focus the code field and, after *you* type the code,
  tick the agreement box and submit. Stops at checkout for you to pay.

**It does NOT (by design):**
- ❌ Bypass or automate the **Smart Queue** — you wait in line as a human.
- ❌ Solve or read the **CAPTCHA** — *you* read and type the code.
- ❌ Exceed the **purchase limit** — quantity is capped at whatever the site allows.
- ❌ Enter payment details or **complete payment** — that's all you.
- ❌ Log in for you or touch your credentials.

These boundaries are the whole point. Removing them would turn this into the kind
of bot it's meant to counter — so please don't.

---

## ⚠️ Disclaimer

This is an **unofficial** project, **not affiliated with, endorsed by, or
connected to** Ticketmaster or any ticketing company. Automating interactions with
a website **may violate its Terms of Service**, and ticketing sites can void
purchases or ban accounts for automation. Laws on ticket purchasing automation
vary by country. **You use this software entirely at your own risk.** The authors
accept no liability. Use it only for your own personal, within-the-rules purchases.

---

## Install (developer mode)

1. Clone or download this repo.
2. Open `chrome://extensions` and enable **Developer mode** (top-right).
3. Click **Load unpacked** and select the `extension/` folder.
4. Click the extension's toolbar icon to open the **side panel**.

## Usage

1. In the side panel, create an event and fill in:
   - **Event URL** (e.g. `https://ticketmaster.sg/activity/detail/...`)
   - **Event date & time** — only needed if the event has multiple shows
   - **Preferred sections** in priority order, e.g. `615, 614, PA7`
   - **Category within section**, e.g. `Standard`
   - **Quantity** (auto-clamped to the site limit)
   - **Dry run** — leave ON to test safely (sets the quantity but never places a hold)
2. **Save event**, then **Start assistant** — ideally while waiting in the queue.
   It stays active through the queue's auto-refreshes and picks up wherever you are
   in the flow (seat selection / verification).
3. You solve the CAPTCHA and pay.

See [`extension/README.md`](extension/README.md) for the page-by-page flow and
[`extension/PUBLISHING.md`](extension/PUBLISHING.md) for Chrome Web Store notes.

## How it works

| Stage (URL) | Assistant action |
|---|---|
| `/activity/detail/...` | clicks **Find tickets** |
| `/ticket/area/...` | picks section → sets category + quantity → clicks **Best Available** |
| `/ticket/check-captcha/...` | focuses the code field; after you type 4 chars, ticks agree + submits |
| `/ticket/checkout` | **stops** — you pay |

Selectors live in `extension/selectors.js` so they're easy to update when
Ticketmaster changes its markup.

## Project layout

```
extension/
├── manifest.json     MV3, scoped to *.ticketmaster.sg
├── background.js     service worker (side panel + notifications)
├── sidepanel.html/js multi-event UI, flow-aware Start/Stop
├── selectors.js      all DOM selectors + URL patterns (one place to maintain)
├── content.js        the flow logic (runs on TM pages)
├── inject_main.js    page-context helper (non-blocking verification errors)
└── icons/
```

## Contributing

Issues and PRs welcome — especially selector updates when the site changes, and
support for other Ticketmaster regions. Please keep contributions within the
ethical boundaries above: **PRs that add queue-bypassing, CAPTCHA-solving, or
limit-evasion will not be accepted.**

## License

[MIT](LICENSE) — free to use, modify, and share. No warranty.
