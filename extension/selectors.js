// selectors.js
// Real ticketmaster.sg selectors, mapped from a live Seat Selection page
// (Guns N' Roses World Tour 2026, National Stadium) on 2026-06-21.
//
// TM-SG selection model discovered:
//   URL of the selection page:  /ticket/area/{eventId}/{performanceId}
//   The page shows a price/category table (Yii "TicketForm"). Each category is
//   a <tr id="pt-CODE"> with a name cell, a price cell, and a quantity <select>
//   named TicketForm[ticketPrice][CODE] (options 0..N, where N is the per-person
//   limit enforced by the site). A "Best Available" button (#autoMode) then asks
//   the site to auto-assign the best (adjacent-first) seats for the chosen
//   category + quantity. A separate SVG seat map (#sections) allows manual
//   section picking; we prefer the native Best Available path.
//
// Each entry may be a single CSS selector or an array of fallbacks (TM A/B tests).

window.TMSG_SELECTORS = {
  // ---- Activation gate -------------------------------------------------
  // The assistant only wakes up when the URL matches one of these. It NEVER
  // touches the Smart Queue or login — the user passes those as a human first.
  selectionUrlPattern: /\/ticket\/(area|place)\/[^/]+\/\d+/,

  // The event detail page — the first page seen after the queue. The assistant
  // auto-advances it by clicking "Find tickets".
  detailUrlPattern: /\/activity\/detail\//,

  // Past the seat-selection stage = hand off to the user. URL-based and robust
  // (no fragile captcha DOM sniffing). Real TM-SG flow after seat selection:
  //   /ticket/check-captcha/...  -> the user solves the CAPTCHA here
  //   /ticket/checkout           -> the user pays here
  // The moment we see one of these, we STOP.
  captchaUrlPattern: /\/ticket\/check-captcha\b/i,
  checkoutUrlPattern: /\/ticket\/(checkout|order|payment|confirm)\b/i,
  // "Find tickets" is an anchor styled as a button, linking to /ticket/area/...
  findTicketsLink: [
    "a.btn-primary[href*='/ticket/area/']",
    "a.btn[href*='/ticket/area/']",
    "a[href*='/ticket/area/']"
  ],
  // Each date sits in its own <tr>; we read its text to match the user's date.
  findTicketsRow: ["tr"],

  // ---- Category / price table ----------------------------------------
  ticketForm: ["#form-ticket-ticket", "form[id*='ticket']"],

  // One row per purchasable category. Code is parsed from the id: pt-010 -> "010".
  categoryRow: ["tr[id^='pt-']", "[id^='pt-']"],
  categoryName: ["td.ticketpricetext", ".ticketpricetext"],
  // Price is typically the <td> immediately after the name cell.
  categoryPriceCellOrder: 1, // 0-based td index offset from the name cell

  // Quantity <select> for a given category code. Use buildQtySelect(code).
  qtySelectByCode: (code) => `select[name="TicketForm[ticketPrice][${code}]"]`,
  qtySelectAny: ["select[name^='TicketForm[ticketPrice]']"],

  // ---- Primary action -------------------------------------------------
  // The site's own auto-assign of best (adjacent-first) available seats.
  bestAvailableButton: ["#autoMode", "button.btn-primary#autoMode"],

  // ---- Stage 1: seat map (choose a section) ---------------------------
  // The selection page is TWO-STAGE on this venue type:
  //   1) a section must be clicked on the seat map, THEN
  //   2) the category/quantity table (ticketForm) appears for that section.
  // Section groups: <g id="field_LABEL">, ".empty" class === unavailable.
  //   Numeric: field_615  <-> section "615".
  //   Pitch:   field_PA7_A / _B / _C  <-> section "PA7" (sub-blocks).
  seatMapSvg: ["#sections", "svg #sections"],
  seatSection: ["#sections > g[id^='field_']"],
  seatSectionUnavailableClass: "empty",
  // Normalize "field_PA7_A" -> "PA7A" and user "PA7" -> "PA7" for prefix match.
  sectionIdToLabel: (id) => id.replace(/^field_/, "").replace(/[\s_]+/g, "").toUpperCase(),
  normSection: (s) => String(s).replace(/[\s_]+/g, "").toUpperCase(),

  // ---- Flow stepper ---------------------------------------------------
  // Seat Selection -> Confirmation -> Payment -> Finish
  stepperPaymentStep: ["#payment", "[data-step='payment']"],

  // ---- HARD STOP gates: never automate past these ---------------------
  // IMPORTANT: match only the ACTUAL challenge popup, never the always-present
  // reCAPTCHA v3 badge / checkbox anchor (those are visible on every TM page and
  // would false-trigger). The real challenge is the reCAPTCHA "bframe" popup or
  // the PerimeterX press-and-hold (#px-captcha when populated/visible).
  captcha: [
    "iframe[src*='bframe']",                 // reCAPTCHA image-challenge popup
    "iframe[title*='recaptcha challenge' i]",
    "#px-captcha"                            // PerimeterX press-and-hold gate
  ],
  // We stop the moment we leave Seat Selection for Confirmation/Payment.
  paymentForm: ["form[action*='payment']", "#payment", "[data-bdd='payment-page']"],

  // ---- CAPTCHA page assist -------------------------------------------
  // On /ticket/check-captcha the USER reads + types the 4-letter code. The
  // assistant ONLY focuses the input, and after 4 letters are typed, ticks the
  // box and submits. It never reads or fills the code itself.
  // Pinned from the live Verification page (26sg_gunsnroses).
  captchaCodeInput: [
    "#TicketForm_verifyCode",
    "input[name='TicketForm[verifyCode]']",
    "input[name*='verif' i]", "input[id*='verif' i]", "input[name*='code' i]"
  ],
  captchaCheckbox: [
    "#TicketForm_agree",
    "input[name='TicketForm[agree]']"
  ],
  // The submit button is found WITHIN the captcha form in code (so it can't match
  // a cookie-banner submit). These are the fallbacks.
  captchaSubmit: [
    "button.btn-primary[type='submit']", "button[type='submit'].btn-primary",
    "button[type='submit']", "input[type='submit']"
  ],
  // TM uses Magnific Popup (mfp-*) for dialogs; the "wrong code" error shows here.
  errorPopup: [".mfp-content", ".mfp-wrap .mfp-container", ".modal.show", ".swal2-popup"],
  errorPopupButton: [
    ".mfp-content .btn", ".mfp-content button", ".mfp-close",
    ".swal2-confirm", ".modal.show .btn-primary"
  ],

  // ---- Availability signals ------------------------------------------
  soldOut: [".sold-out", "[data-status='soldout']", ".soldout"]
};
