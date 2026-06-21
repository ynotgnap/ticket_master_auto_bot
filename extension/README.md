# Seat Preference Assistant (Unofficial) — ticketmaster.sg

A personal-use helper that speeds up **your own** seat selection on ticketmaster.sg.
It auto-picks your preferred section, sets your quantity (capped at the site's
limit), and clicks the site's own **Best Available** to put seats on hold — then
**stops and hands control to you** for CAPTCHA and payment.

It does **not**: touch the Smart Queue, log you in, solve CAPTCHAs, exceed the
purchase limit, or complete payment. Those stay with you.

## How the flow maps to the site
1. **Waiting room / Smart Queue** — you wait as a human. *(assistant idle)*
2. You're let in → **event detail page** → assistant clicks **"Find tickets"**
   (matching your date if the event has several).
3. **Seat map** → assistant clicks your first available **preferred section**
   (falls back to any available section if none of yours are free).
4. **Category + quantity** table appears → assistant sets your category & quantity
   (clamped to the site max) and clicks **Best Available**.
5. Seats go on hold → assistant **stops**. You confirm, solve the CAPTCHA, and pay.

## Setup
1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → pick this `extension/` folder.
2. Open the popup, fill in:
   - **Event date** (only if the event has multiple dates)
   - **Preferred sections** in priority order, e.g. `615, 614, PA7`
   - **Category within section**, e.g. `Standard`
   - **Quantity** (auto-clamped to the site's per-person limit)
   - **Dry run** — leave ON for testing (sets quantity but never places a hold)
3. Click **Save preferences**, then **Arm assistant** — ideally while in the waiting room.
   It stays armed through the queue's auto-refreshes until seats are held.

## Testing safely
Keep **Dry run** checked. The assistant will pick a section and set the quantity
but will **not** click Best Available, so no real hold is placed. The popup status
shows what it *would* do. Uncheck Dry run for the real run.
