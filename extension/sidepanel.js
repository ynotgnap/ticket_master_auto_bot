// sidepanel.js — multi-event UI, calendar date, Start/Stop with tab handling.

const $ = (id) => document.getElementById(id);
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

let events = [];                 // [{name, eventUrl, eventDate(iso), sections[], category[], quantity}]
let settings = { pollSecs: 3, dryRun: true, activeEventName: null };

function isoToDisplay(iso) {
  if (!iso) return "";
  const [y, mo, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[mo - 1]} ${y}`; // -> "25 Nov 2026" (matches TM row text)
}
function timeToDisplay(t) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const period = h >= 12 ? "pm" : "am";
  const h12 = String(h % 12 || 12).padStart(2, "0");
  return `${h12}:${String(m).padStart(2, "0")} ${period}`; // -> "08:00 pm"
}

function setStatus(t) { $("status").textContent = t; }
function log(t) {
  const el = $("log");
  el.textContent = `${new Date().toLocaleTimeString()}  ${t}\n` + el.textContent;
}
function setArmPill(on) {
  const p = $("armPill");
  p.textContent = on ? "RUNNING" : "IDLE";
  p.className = "pill " + (on ? "on" : "off");
}

// ---- form <-> object -------------------------------------------------
function readForm() {
  return {
    name: $("name").value.trim() || "Untitled event",
    eventUrl: $("eventUrl").value.trim(),
    eventDate: $("eventDate").value, // ISO yyyy-mm-dd from the calendar
    eventTime: $("eventTime").value, // HH:mm (24h) from the time picker
    sections: $("sections").value.split(",").map((s) => s.trim()).filter(Boolean),
    category: $("category").value.split(",").map((s) => s.trim()).filter(Boolean),
    quantity: Math.max(1, Math.min(8, parseInt($("quantity").value, 10) || 1))
  };
}
function writeForm(ev) {
  ev = ev || {};
  $("name").value = ev.name || "";
  $("eventUrl").value = ev.eventUrl || "";
  $("eventDate").value = ev.eventDate || "";
  $("eventTime").value = ev.eventTime || "";
  $("sections").value = (ev.sections || []).join(", ");
  $("category").value = (ev.category || []).join(", ");
  $("quantity").value = ev.quantity || 2;
}

function refreshEventSelect(selectedName) {
  const sel = $("eventSelect");
  sel.innerHTML = '<option value="__new__">➕ New event…</option>';
  events.forEach((ev) => {
    const o = document.createElement("option");
    o.value = ev.name; o.textContent = ev.name;
    sel.appendChild(o);
  });
  sel.value = selectedName && events.some((e) => e.name === selectedName) ? selectedName : "__new__";
}

// ---- persistence -----------------------------------------------------
function loadAll() {
  chrome.storage.sync.get(["events", "settings"], (data) => {
    events = data.events || [];
    settings = Object.assign({ pollSecs: 3, dryRun: true, activeEventName: null }, data.settings || {});
    $("pollSecs").value = settings.pollSecs;
    $("dryRun").checked = !!settings.dryRun;
    const active = events.find((e) => e.name === settings.activeEventName) || events[0] || null;
    refreshEventSelect(active ? active.name : "__new__");
    writeForm(active || {});
    refreshTabState();
  });
}
function persist() {
  return new Promise((res) => chrome.storage.sync.set({ events, settings }, res));
}

function currentSettings() {
  return {
    pollSecs: Math.max(2, Math.min(120, parseInt($("pollSecs").value, 10) || 3)),
    dryRun: $("dryRun").checked,
    activeEventName: settings.activeEventName
  };
}

// The object the content script reads (stored as `config`).
function buildConfig(ev, st) {
  return {
    eventUrl: ev.eventUrl || "",
    eventDate: isoToDisplay(ev.eventDate),
    eventTime: timeToDisplay(ev.eventTime),
    sections: ev.sections || [],
    category: ev.category || [],
    quantity: ev.quantity || 1,
    fallbackAny: true,
    pollSecs: st.pollSecs,
    dryRun: st.dryRun
  };
}

// ---- events ----------------------------------------------------------
$("eventSelect").addEventListener("change", (e) => {
  const v = e.target.value;
  if (v === "__new__") { writeForm({}); $("name").focus(); return; }
  writeForm(events.find((x) => x.name === v) || {});
});

$("save").addEventListener("click", async () => {
  const ev = readForm();
  const i = events.findIndex((x) => x.name === ev.name);
  if (i >= 0) events[i] = ev; else events.push(ev);
  settings = currentSettings();
  settings.activeEventName = ev.name;
  await persist();
  refreshEventSelect(ev.name);
  setStatus(`Saved "${ev.name}". ${events.length} event(s) stored.`);
});

$("delete").addEventListener("click", async () => {
  const name = $("eventSelect").value;
  if (name === "__new__") { writeForm({}); return; }
  events = events.filter((x) => x.name !== name);
  if (settings.activeEventName === name) settings.activeEventName = events[0] ? events[0].name : null;
  await persist();
  refreshEventSelect(settings.activeEventName);
  writeForm(events.find((e) => e.name === settings.activeEventName) || {});
  setStatus(`Deleted "${name}".`);
});

// ---- tab handling ----------------------------------------------------
async function focusTab(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  try { await chrome.windows.update(tab.windowId, { focused: true }); } catch (e) {}
}

// Which flow stage a URL is on (for pick-up + logging).
function stageOf(url) {
  if (/\/ticket\/(checkout|order|payment)/i.test(url)) return "checkout";
  if (/\/ticket\/check-captcha/i.test(url)) return "verification";
  if (/\/ticket\/(area|place)/i.test(url)) return "seat selection";
  if (/\/activity\/detail/i.test(url)) return "event detail";
  if (/ticketmaster\.sg/i.test(url)) return "ticketmaster";
  return null;
}
const STAGE_RANK = { "event detail": 1, "seat selection": 2, "verification": 3 };
// Stages we can resume into. Checkout is intentionally excluded — at checkout the
// hold is already placed and the user is paying, so a fresh tab is the right move.
function isPickup(url) {
  const s = stageOf(url);
  return s === "event detail" || s === "seat selection" || s === "verification";
}

// Returns { tabId, navigated }. FLOW-AWARE: it continues wherever you already are
// (current tab or any open flow tab) and only opens a new tab as a last resort.
async function findOrOpenTab(ev) {
  const tmTabs = await chrome.tabs.query({ url: "*://*.ticketmaster.sg/*" });
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });

  // At checkout, the hold is done — open a FRESH tab to start another selection.
  if (active && stageOf(active.url || "") === "checkout") {
    const url = ev.eventUrl || "https://ticketmaster.sg/";
    const created = await chrome.tabs.create({ url, active: true });
    log(`At checkout — opened a fresh tab #${created.id} to start again.`);
    return { tabId: created.id, navigated: true };
  }

  // 0) Is the ACTIVE tab already mid-flow? Pick up right there — don't move.
  if (active && isPickup(active.url || "")) {
    log(`Continuing in current tab #${active.id} — ${stageOf(active.url)}.`);
    return { tabId: active.id, navigated: false };
  }

  // 1) Any open tab already in the flow? Pick the furthest-along one and switch.
  const flowTabs = tmTabs.filter((t) => isPickup(t.url || ""));
  if (flowTabs.length) {
    flowTabs.sort((a, b) => (STAGE_RANK[stageOf(b.url)] || 0) - (STAGE_RANK[stageOf(a.url)] || 0));
    const t = flowTabs[0];
    await focusTab(t);
    log(`Picked up the flow in tab #${t.id} — ${stageOf(t.url)}.`);
    return { tabId: t.id, navigated: false };
  }

  // 2) A tab already on the event detail URL -> switch to it.
  if (ev.eventUrl) {
    const onIt = tmTabs.find((t) => t.url && t.url.indexOf(ev.eventUrl) === 0);
    if (onIt) { await focusTab(onIt); log(`Switched to event tab #${onIt.id}.`); return { tabId: onIt.id, navigated: false }; }
  }

  // 3) Nothing in flow -> open the event URL in a NEW tab (last resort).
  if (ev.eventUrl) {
    const created = await chrome.tabs.create({ url: ev.eventUrl, active: true });
    log(`No flow tab open — opened ${ev.eventUrl} in new tab #${created.id}.`);
    return { tabId: created.id, navigated: true };
  }

  // 4) No event URL -> use an existing TM tab (e.g. the queue), else open home.
  if (tmTabs[0]) { await focusTab(tmTabs[0]); log(`Switched to ticketmaster.sg tab #${tmTabs[0].id} (waiting).`); return { tabId: tmTabs[0].id, navigated: false }; }
  const created = await chrome.tabs.create({ url: "https://ticketmaster.sg/", active: true });
  log(`Opened ticketmaster.sg in new tab #${created.id} (waiting).`);
  return { tabId: created.id, navigated: true };
}

// Make sure the content script is present in the tab (inject if not).
async function ensureContentScript(tabId) {
  const ok = await new Promise((res) =>
    chrome.tabs.sendMessage(tabId, { type: "GET_PAGE_STATE" }, (r) => res(!chrome.runtime.lastError && !!r))
  );
  if (ok) return true;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["selectors.js", "content.js"] });
    log("Injected content script into the tab.");
    return true;
  } catch (e) {
    log("Inject failed (page may still be loading): " + e.message);
    return false;
  }
}

// ---- start / stop ----------------------------------------------------
$("start").addEventListener("click", async () => {
  const ev = readForm();
  settings = currentSettings();
  // persist current form as the active event too, so Start always uses latest
  const i = events.findIndex((x) => x.name === ev.name);
  if (i >= 0) events[i] = ev; else events.push(ev);
  settings.activeEventName = ev.name;
  const config = buildConfig(ev, settings);

  // Write config + arm flag BEFORE navigating, so a freshly loaded tab self-arms.
  await new Promise((res) => chrome.storage.sync.set({ config, events, settings }, res));
  await new Promise((res) => chrome.storage.local.set({ tmsg_armed: true }, res));
  setArmPill(true);
  setStatus("Starting…");

  const { tabId, navigated } = await findOrOpenTab(ev);
  if (navigated) {
    // The tab is loading the event URL; the declared content script will load and
    // self-arm from storage (config + armed flag are already written). Nothing else needed.
    setStatus("Opening the event page — will auto-arm when it loads.");
    log("Tab is loading — assistant will auto-arm when the page loads.");
    return;
  }
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const st = tab ? stageOf(tab.url || "") : null;
  setStatus(st && st !== "ticketmaster" ? `Running — picked up at ${st}.` : "Running — waiting for the event page.");
  // Already-loaded tab: ensure the script is present, then kick it.
  setTimeout(async () => {
    await ensureContentScript(tabId);
    chrome.tabs.sendMessage(tabId, { type: "CONFIG_UPDATED", config }, () => void chrome.runtime.lastError);
    chrome.tabs.sendMessage(tabId, { type: "SET_RUNNING", running: true }, () => void chrome.runtime.lastError);
  }, 400);
});

$("stop").addEventListener("click", async () => {
  await new Promise((res) => chrome.storage.local.set({ tmsg_armed: false }, res));
  setArmPill(false);
  setStatus("Stopped.");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) chrome.tabs.sendMessage(tab.id, { type: "SET_RUNNING", running: false }, () => void chrome.runtime.lastError);
});

// reflect persisted armed state + active tab page state
async function refreshTabState() {
  chrome.storage.local.get("tmsg_armed", (d) => setArmPill(!!d.tmsg_armed));
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/ticketmaster\.sg/.test(tab.url || "")) { return; }
  chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_STATE" }, (state) => {
    if (chrome.runtime.lastError || !state) return;
    if (state.onDetailPage) setStatus("On event detail page — Start to auto-advance.");
    else if (state.onSelectionPage) setStatus(state.hasTicketForm ? "On category stage." : "On seat-map stage.");
  });
}

// live status pushed from the content script
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "STATUS") {
    setStatus(msg.text || "");
    log(msg.text || "");
    if (msg.state) setArmPill(!!msg.state.armed);
  }
  sendResponse && sendResponse({ ok: true });
  return true;
});

loadAll();
