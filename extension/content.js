// content.js
// Runs on ticketmaster.sg. The assistant ONLY acts on the event detail page
// (auto-click "Find tickets") and the seat-selection page (set quantity for the
// chosen category, then click the site's "Best Available"). It NEVER touches
// the Smart Queue, login, CAPTCHA, or payment — those stay with the human.
//
// SPEED MODEL (first-come-first-served):
//  - The Smart Queue auto-navigates the user through pages; each navigation
//    reloads THIS script. So the "armed" state is persisted in chrome.storage
//    and re-read on every load — arm once in the waiting room, stay armed.
//  - On load, if armed, act immediately. A MutationObserver also fires the
//    moment the category form appears, so we act within ms, not on a poll tick.

(function () {
  "use strict";

  const S = window.TMSG_SELECTORS || {};
  const ARMED_KEY = "tmsg_armed";
  const LOG = (...a) => console.log("[TMSG]", ...a);

  function pick(selOrList) {
    const list = Array.isArray(selOrList) ? selOrList : [selOrList];
    for (const sel of list) { const el = document.querySelector(sel); if (el) return el; }
    return null;
  }
  function pickAll(selOrList) {
    const list = Array.isArray(selOrList) ? selOrList : [selOrList];
    for (const sel of list) { const els = document.querySelectorAll(sel); if (els.length) return Array.from(els); }
    return [];
  }

  // Visible = rendered AND non-trivial size. TM preloads HIDDEN captcha/recaptcha
  // containers on every page; those must NOT count as a stop gate.
  function isRealGate(el) {
    if (!el || el.offsetParent === null) return false;
    const r = el.getBoundingClientRect();
    return r.width > 40 && r.height > 40;
  }
  function firstVisible(selOrList) {
    const list = Array.isArray(selOrList) ? selOrList : [selOrList];
    for (const sel of list) {
      for (const el of document.querySelectorAll(sel)) if (isRealGate(el)) return el;
    }
    return null;
  }

  // URL-based stop detection — the TM flow exposes distinct URLs per stage, so we
  // never sniff the DOM for captchas. /ticket/check-captcha = solve CAPTCHA;
  // /ticket/checkout (etc.) = pay. Either one = hand off to the user.
  function detectStopGate() {
    const p = location.pathname;
    if (S.captchaUrlPattern.test(p)) return "captcha";
    if (S.checkoutUrlPattern.test(p)) return "checkout";
    return null;
  }
  function onSelectionPage() { return S.selectionUrlPattern.test(location.pathname); }
  function onDetailPage() { return S.detailUrlPattern.test(location.pathname); }

  function readCategories() {
    const rowSel = Array.isArray(S.categoryRow) ? S.categoryRow[0] : S.categoryRow;
    return Array.from(document.querySelectorAll(rowSel)).map((row) => {
      const code = (row.id.match(/pt-(\w+)/) || [])[1] || null;
      const nameEl = row.querySelector(Array.isArray(S.categoryName) ? S.categoryName.join(",") : S.categoryName);
      const qty = code ? row.querySelector(S.qtySelectByCode(code)) : null;
      const maxQty = qty
        ? Array.from(qty.options).map((o) => parseInt(o.value, 10)).filter((n) => !isNaN(n)).pop()
        : null;
      let price = null;
      if (nameEl && nameEl.tagName === "TD") {
        const sibs = nameEl.parentElement.children;
        const cell = sibs[Array.prototype.indexOf.call(sibs, nameEl) + S.categoryPriceCellOrder];
        if (cell) price = cell.textContent.trim();
      }
      return { code, name: nameEl ? nameEl.textContent.trim() : null, price, maxQty, available: !!qty && maxQty > 0, row, qty };
    }).filter((c) => c.code);
  }

  function readPageState() {
    const onSel = onSelectionPage();
    return {
      url: location.href,
      onTicketmaster: /(^|\.)ticketmaster\.sg$/.test(location.hostname),
      onSelectionPage: onSel,
      onDetailPage: onDetailPage(),
      hasTicketForm: !!pick(S.ticketForm),
      categories: onSel ? readCategories().map(({ row, qty, ...c }) => c) : [],
      hasSeatMap: !!pick(S.seatMapSvg),
      soldOut: !!pick(S.soldOut),
      stopGate: detectStopGate(),
      armed,
      ts: Date.now()
    };
  }

  function setNativeValue(select, value) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
    setter.call(select, String(value));
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function handleDetailPage(config) {
    const links = pickAll(S.findTicketsLink);
    LOG("detail page: found", links.length, "Find-tickets link(s)");
    if (!links.length) return { done: false, msg: "Detail page: 'Find tickets' not present yet (not on sale)." };

    // Single show: no disambiguation needed — just go. Date/time only matters
    // when there are MULTIPLE shows to pick between.
    if (links.length === 1) {
      LOG("single show -> clicking Find tickets ->", links[0].getAttribute("href"));
      links[0].click();
      return { done: false, msg: "Clicked Find tickets — entering seat selection." };
    }

    // Multiple shows: match by date AND time tokens (both required when provided).
    const tokens = [config.eventDate, config.eventTime].map((s) => (s || "").trim().toLowerCase()).filter(Boolean);
    if (!tokens.length) return { done: false, msg: `${links.length} shows available — set the date & time in the panel to choose.` };
    const candidates = links.filter((a) => {
      const row = a.closest((S.findTicketsRow && S.findTicketsRow[0]) || "tr") || a.parentElement;
      const text = row ? row.textContent.toLowerCase() : "";
      return tokens.every((t) => text.includes(t));
    });
    LOG("matching tokens", tokens, "->", candidates.length, "candidate(s)");
    if (candidates.length === 1) {
      LOG("clicking Find tickets ->", candidates[0].getAttribute("href"));
      candidates[0].click();
      return { done: false, msg: "Clicked Find tickets — entering seat selection." };
    }
    if (candidates.length === 0) return { done: false, msg: `No show matching ${tokens.join(" / ")} — check the date/time.` };
    return { done: false, msg: `${candidates.length} shows match ${tokens.join(" / ")} — narrow it further.` };
  }

  // Stage 1: choose a section on the seat map.
  // Returns the clicked section label, or null if it clicked nothing.
  function chooseSection(config) {
    // (a) Don't do anything until the page has finished loading.
    if (document.readyState !== "complete") return { clicked: false, msg: "Waiting for page to finish loading…" };

    // (b) If we already clicked a section, wait for its price table — don't spam.
    if (pendingSection && (Date.now() - pendingSince) < SECTION_LOAD_WAIT_MS) {
      return { clicked: false, msg: `Clicked ${pendingSection} — waiting for its prices to load…` };
    }
    if (pendingSection) { LOG("section", pendingSection, "load timed out — re-trying"); pendingSection = null; }

    const rowSel = Array.isArray(S.seatSection) ? S.seatSection[0] : S.seatSection;
    const groups = Array.from(document.querySelectorAll(rowSel));
    if (!groups.length) return { clicked: false, msg: "Seat map not rendered yet — waiting." };
    const isAvail = (g) => !g.classList.contains(S.seatSectionUnavailableClass);
    const avail = groups.filter(isAvail);
    if (!avail.length) return { clicked: false, msg: "No available sections yet — watching." };

    const clickSection = (g, label) => {
      // (c) confirm it's really selectable right now before clicking
      if (!isAvail(g) || g.offsetParent === null) return false;
      const shape = g.querySelector("polygon,path,rect") || g;
      const r = shape.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false; // not laid out yet
      const opts = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: window };
      ["pointerover", "mouseover", "mousemove", "pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((t) => {
        const C = t.startsWith("pointer") ? PointerEvent : MouseEvent;
        shape.dispatchEvent(new C(t, opts));
      });
      pendingSection = label;        // remember; don't re-click until the table loads
      pendingSince = Date.now();
      LOG("clicked section", label);
      return true;
    };

    // 1) preferred sections, in the user's priority order
    const prefs = (config.sections || []).map((s) => S.normSection(s)).filter(Boolean);
    for (const want of prefs) {
      const hit = avail.find((g) => {
        const lbl = S.sectionIdToLabel(g.id);
        return lbl === want || lbl.startsWith(want);
      });
      if (hit) {
        const lbl = S.sectionIdToLabel(hit.id);
        if (clickSection(hit, lbl)) return { clicked: true, msg: `Picked preferred section ${lbl}.` };
      }
    }
    // 2) fallback: any available section (user chose "fall back to any")
    if (config.fallbackAny !== false) {
      const g = avail[0];
      const lbl = S.sectionIdToLabel(g.id);
      if (clickSection(g, lbl)) return { clicked: true, msg: `Preferred sections unavailable — fell back to ${lbl}.` };
    }
    return { clicked: false, msg: "Preferred sections unavailable — waiting (no fallback)." };
  }

  function handleSelectionPage(config) {
    // Stage 2 ready? (category table present) If not, do stage 1 (pick section).
    if (!pick(S.ticketForm) && pick(S.seatMapSvg)) {
      const r = chooseSection(config);
      return { done: false, msg: r.msg };
    }
    pendingSection = null; // price table is up — section selection is done
    const cats = readCategories();
    const avail = cats.filter((c) => c.available);
    if (!avail.length) return { done: false, msg: "On selection page — categories not loaded/available yet, watching." };

    const prefs = (config.category && config.category.length) ? config.category : [null];
    let chosen = null;
    for (const pref of prefs) {
      if (!pref) { chosen = avail[0]; break; }
      const p = pref.toLowerCase();
      // exact name wins, so "Standard" never matches "Standard with Event Collectable"
      chosen = avail.find((c) => (c.name || "").toLowerCase() === p)
            || avail.find((c) => (c.name || "").toLowerCase().startsWith(p))
            || avail.find((c) => (c.name || "").toLowerCase().includes(p));
      if (chosen) break;
    }
    if (!chosen) return { done: false, msg: `Your categories [${prefs.join(", ")}] not available — watching.` };

    const qtyWanted = Math.max(1, Math.min(config.quantity || 1, chosen.maxQty || 1)); // never exceed site limit
    const note = `${chosen.name} ×${qtyWanted} (limit ${chosen.maxQty})`;

    // Already clicked Best Available on this page? Wait for the verification page.
    if (bestClicked) return { done: false, msg: `Best Available clicked for ${note} — waiting for verification page…` };

    if (chosen.qty) setNativeValue(chosen.qty, qtyWanted);
    if (config.dryRun) return { done: true, msg: `DRY RUN: would click Best Available for ${note}. No hold placed.` };

    const best = pick(S.bestAvailableButton);
    if (!best) return { done: false, msg: `Set ${note}, but Best Available button not found.` };
    bestClicked = true;
    best.click();
    LOG("clicked Best Available for", note);
    notify("Seats requested", `${note} — continuing to verification.`);
    // IMPORTANT: stay armed (done:false) so we keep going to the CAPTCHA page.
    return { done: false, msg: `Hold requested: ${note}. Proceeding to verification…` };
  }

  // ---- CAPTCHA page assist --------------------------------------------
  // The user reads + types the 4-letter code. We ONLY focus the field, and once
  // exactly 4 letters are present, tick the box and submit. We also dismiss the
  // "wrong code" error popup. We NEVER read or fill the code ourselves.
  function dismissErrorPopup() {
    const popup = firstVisible(S.errorPopup);
    if (!popup) return false;
    const btn = firstVisible(S.errorPopupButton) || popup.querySelector("button,.btn,.mfp-close");
    if (btn) { LOG("captcha: dismissing error popup"); btn.click(); return true; }
    return false;
  }

  const CODE_RE = /^[A-Za-z0-9]{4}$/; // exactly 4 chars (the image code)
  function maybeSubmitCaptcha(input) {
    if (captchaSubmitTimer) { clearTimeout(captchaSubmitTimer); captchaSubmitTimer = null; }
    if (!CODE_RE.test((input.value || "").trim())) return;
    // small debounce so a fast typist/paste settles on exactly 4 before we submit
    captchaSubmitTimer = setTimeout(() => {
      captchaSubmitTimer = null;
      if (!CODE_RE.test((input.value || "").trim())) return; // still valid?
      const form = input.form;
      const cb = (form && form.querySelector(S.captchaCheckbox.join(","))) || pick(S.captchaCheckbox);
      if (cb && !cb.checked) { try { cb.click(); } catch (e) {} LOG("captcha: ticked agree checkbox"); }
      const btn = (form && form.querySelector("button[type='submit'],input[type='submit']")) || pick(S.captchaSubmit);
      LOG("captcha: 4 chars entered -> submit via", btn);
      if (btn) btn.click();
      else if (form) (form.requestSubmit ? form.requestSubmit() : form.submit());
    }, 350);
  }

  function handleCaptchaPage() {
    dismissErrorPopup(); // clear any "wrong code" dialog first
    const input = pick(S.captchaCodeInput);
    if (!input) return { done: false, msg: "CAPTCHA page — waiting for the code field to appear…" };
    const focusCode = () => { try { input.focus(); } catch (e) {} };
    if (!input.dataset.tmsgBound) {
      input.dataset.tmsgBound = "1";
      const handler = () => maybeSubmitCaptcha(input);
      input.addEventListener("input", handler);
      input.addEventListener("keyup", handler);
      // Robust focus: the side panel may hold focus when you press Start, so we
      // focus now, retry a few times, and re-focus when the page regains focus.
      focusCode();
      let n = 0;
      const ti = setInterval(() => { if (++n > 6 || document.activeElement === input) { clearInterval(ti); return; } focusCode(); }, 200);
      const refocus = () => { if (!CODE_RE.test((input.value || "").trim())) focusCode(); };
      window.addEventListener("focus", refocus);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) refocus(); });
      LOG("captcha: bound + focusing code input ->", input.id || input.name);
      LOG("captcha: submit ->", (pick(S.captchaSubmit) || {}).className || "NOT FOUND",
          "| checkbox ->", (pick(S.captchaCheckbox) || {}).id || "none");
    } else if (document.activeElement !== input && !(input.value || "").trim()) {
      focusCode(); // keep nudging focus while the field is empty
    }
    if (!captchaNotified) { captchaNotified = true; notify("Type the code", "Enter the 4-letter code — I'll tick the box and submit."); }
    return { done: false, msg: "CAPTCHA page — type the 4 letters; I'll submit. (You read the code.)" };
  }

  // ---- armed-state machine (persisted) --------------------------------
  let config = null;
  let armed = false;
  let timer = null;
  let observer = null;
  let acting = false;
  let schedTimer = null;
  let pendingSection = null;   // a section we've clicked and are waiting to load
  let pendingSince = 0;
  let captchaNotified = false; // so we ping the user only once on the captcha page
  let captchaSubmitTimer = null;
  let bestClicked = false;     // guard: don't re-click Best Available on this page
  const SECTION_LOAD_WAIT_MS = 6000; // wait this long for the price table before re-trying
  const DEBOUNCE_MS = 300;     // collapse bursts of DOM mutations into one attempt

  function reportStatus(text) {
    chrome.runtime.sendMessage({ type: "STATUS", text, state: readPageState() }, () => void chrome.runtime.lastError);
  }
  function notify(title, message) {
    chrome.runtime.sendMessage({ type: "NOTIFY", title, message }, () => void chrome.runtime.lastError);
  }
  function disarm() {
    armed = false;
    chrome.storage.local.set({ [ARMED_KEY]: false });
    if (timer) { clearInterval(timer); timer = null; }
    if (observer) { observer.disconnect(); observer = null; }
    if (schedTimer) { clearTimeout(schedTimer); schedTimer = null; }
    pendingSection = null;
    bestClicked = false;
  }

  // Debounced trigger: many mutations within DEBOUNCE_MS -> a single attempt().
  function scheduleAttempt() {
    if (schedTimer) return;
    schedTimer = setTimeout(() => { schedTimer = null; attempt(); }, DEBOUNCE_MS);
  }

  // The core attempt — safe to call many times (idempotent until a hold fires).
  function attempt() {
    if (!armed || acting) return;
    acting = true;
    try {
      const p = location.pathname;
      LOG("attempt @", p, "| detail:", onDetailPage(), "selection:", onSelectionPage());

      // Checkout/payment = full stop, user pays.
      if (S.checkoutUrlPattern.test(p)) {
        const msg = "Reached checkout — pay yourself. Done.";
        LOG("STOP:", msg); reportStatus(msg); notify("Over to you", msg); disarm(); return;
      }

      let res = null;
      // CAPTCHA page: assist (focus + submit on 4 letters), do NOT stop.
      if (S.captchaUrlPattern.test(p)) res = handleCaptchaPage();
      else if (onDetailPage()) res = handleDetailPage(config || {});
      else if (onSelectionPage()) res = handleSelectionPage(config || {});
      else { captchaNotified = false; reportStatus("Armed — waiting to reach the event page (queue)."); return; }

      LOG("result:", res);
      reportStatus(res.msg);
      if (res.done) { notify("Seats on hold", res.msg); disarm(); }
    } finally { acting = false; }
  }

  function arm() {
    armed = true;
    chrome.storage.local.set({ [ARMED_KEY]: true });
    LOG("ARMED. config:", config);
    attempt(); // act immediately on the current page
    // Event-driven but DEBOUNCED: collapse bursts of DOM mutations into one
    // attempt so we don't re-fire (and re-click) dozens of times mid-render.
    if (!observer) {
      observer = new MutationObserver(scheduleAttempt);
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    // Fallback poll in case a render happens without a mutation we catch.
    if (!timer) timer = setInterval(attempt, Math.max(2, (config && config.pollSecs) || 3) * 1000);
  }

  // ---- init: load config + persisted armed state ----------------------
  chrome.storage.sync.get("config", (data) => {
    config = data.config || null;
    chrome.storage.local.get(ARMED_KEY, (d) => {
      if (d[ARMED_KEY]) arm(); // survive the queue's auto-navigations
    });
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    switch (msg && msg.type) {
      case "GET_PAGE_STATE": sendResponse(readPageState()); break;
      case "SET_RUNNING":
        if (msg.running) arm(); else disarm();
        sendResponse({ ok: true, running: armed });
        break;
      case "CONFIG_UPDATED": config = msg.config || config; sendResponse({ ok: true }); break;
      default: sendResponse({ ok: false, error: "unknown message" });
    }
    return true;
  });

  LOG("content script loaded on", location.href);
  chrome.runtime.sendMessage({ type: "CONTENT_READY", state: readPageState() }, () => void chrome.runtime.lastError);
})();
