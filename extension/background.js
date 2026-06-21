// background.js — MV3 service worker.
// - opens the side panel when the toolbar icon is clicked
// - seeds default storage
// - relays NOTIFY messages to desktop notifications

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(["events", "settings"], (data) => {
    if (!data.events) chrome.storage.sync.set({ events: [] });
    if (!data.settings) chrome.storage.sync.set({ settings: { pollSecs: 3, dryRun: true, activeEventName: null } });
  });
});

// Clicking the toolbar icon opens the side panel.
if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

function notify(title, message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: title || "Seat Preference Assistant",
    message: message || "",
    priority: 2
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  switch (msg && msg.type) {
    case "NOTIFY":
      notify(msg.title, msg.message);
      sendResponse({ ok: true });
      break;
    case "CONTENT_READY":
    case "STATUS":
      // The side panel listens for these directly; nothing to do here.
      sendResponse({ ok: true });
      break;
    default:
      sendResponse({ ok: false });
  }
  return true;
});
