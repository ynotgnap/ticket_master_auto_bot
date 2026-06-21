// inject_main.js — runs in the PAGE (MAIN world) at document_start.
//
// The "wrong verification code" message on /ticket/check-captcha is a NATIVE
// browser alert(), which blocks the whole page until the user clicks OK and which
// a content script cannot dismiss. Here we replace alert() with a non-blocking
// version that instead clears + re-focuses the code field so the user can retype
// immediately.
//
// This does NOT bypass the CAPTCHA: a wrong code is still rejected by the server.
// It only removes the blocking OK dialog. Scoped strictly to the verification page.
(function () {
  if (!/\/ticket\/check-captcha\b/.test(location.pathname)) return;
  try {
    window.alert = function (message) {
      try { console.log("[TMSG] suppressed verification alert:", message); } catch (e) {}
      try {
        const input = document.getElementById("TicketForm_verifyCode");
        if (input) { input.value = ""; input.focus(); }
      } catch (e) {}
      // deliberately do NOT show a blocking dialog
    };
  } catch (e) { /* if the page froze alert before us, nothing we can do */ }
})();
