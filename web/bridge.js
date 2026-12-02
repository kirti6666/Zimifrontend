/* Link between these screens and the React Native shell (src/bridge.ts).

   DEMO is on for the website preview and off in the phone app build
   (scripts/build-web.mjs sets window.ZIMI_DEMO=false for the app bundle).
   With DEMO on, the screens fake the other side of every call: pick-ups,
   incoming callers, gifts and chat replies. With DEMO off, those arrive from
   the server through Native.on(...), and every user action is reported with
   Native.send(...). The message names are listed in src/bridge.ts.

   Must stay top-level: the runtime and its inline handlers use these names. */
const DEMO = window.ZIMI_DEMO !== false;
// Native safe-area padding surrounds the WebView. Do not reserve it again in
// the shared web tab bar; standalone browser previews handle their own inset.
document.documentElement.toggleAttribute('data-native-safe-area',!!window.ReactNativeWebView);

const Native = {
  handlers: {},
  /* Screen -> app. A no-op in the browser, where there is no shell. */
  send(type, data) {
    if (!window.ReactNativeWebView) return;
    window.ReactNativeWebView.postMessage(JSON.stringify({ type, data: data || {} }));
  },
  /* App -> screen. */
  on(type, fn) {
    (this.handlers[type] = this.handlers[type] || []).push(fn);
  },
  receive(msg) {
    (this.handlers[msg.type] || []).forEach((fn) => {
      try { fn(msg.data || {}); } catch (e) { reportWebDiagnostic('WEB_HANDLER_ERROR'); console.error(e); }
    });
  },
};

/* The shell calls this through injectJavaScript. */
window.zimiReceive = (msg) => Native.receive(typeof msg === "string" ? JSON.parse(msg) : msg);

// Send fixed diagnostic codes, never exception text, URLs or private content.
function reportWebDiagnostic(code) {
  if (DEMO) return;
  try {
    let screen;
    try { if (typeof S === 'object' && /^[a-z][a-z-]{0,39}$/.test(S.v)) screen = S.v; } catch (_) {}
    Native.send('diagnostics.event', { code, ...(screen ? { screen } : {}) });
  } catch (_) { /* Reporting must not cause another runtime error. */ }
}
window.addEventListener('error', event => { if (event.error || event.message) reportWebDiagnostic('WEB_JS_ERROR'); });
window.addEventListener('unhandledrejection', () => reportWebDiagnostic('WEB_UNHANDLED_REJECTION'));
