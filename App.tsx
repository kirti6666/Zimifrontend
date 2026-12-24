import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from "react-native";
import * as ScreenCapture from "expo-screen-capture";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import html from "./assets/aurora-bundle";
import { createBridge, postToWeb, type AppMessage, type WebMessage } from "./src/bridge";
import { LaunchScreen } from "./src/launch-screen";
import { requestFirstLaunchPermissions } from "./src/first-launch-permissions";
import { readThemeCache, type ThemeCache } from "./src/theme-cache";
import { isTrustedDocument, parseWebMessage } from "./src/web-message";
import { useAppUpdates } from "./src/app-update";
import { AppUpdateScreen } from "./src/app-update-screen";
import { API_URL } from "./src/config";
import { PLAY_DISTRIBUTION, TERMS_VERSION } from "./src/distribution";
import { IncomingCallScreen, useIncomingCall } from "./src/incoming-call-screen";
import { createNativeMedia, type NativeMediaState } from "./src/native-media/controller";
import { NATIVE_MEDIA_ENABLED, NativeMediaLayer } from "./src/native-media/view";
import type { NativeMediaLayout } from "./src/native-media/protocol";
import { createGiftPlayback, type GiftLayerState } from "./src/gifts/controller";
import { GiftAnimationLayer, NATIVE_GIFTS_ENABLED } from "./src/gifts/view";
import { isGiftMessage } from "./src/gifts/protocol";
import { reportDiagnostic } from "./src/diagnostics";
import { startDiagnostics } from "./src/diagnostics-runtime";
import { startAcquisition } from "./src/acquisition-runtime";

/* Matches --canvas in web/aurora.css for each theme. */
const CANVAS = { light: "#ffffff", dark: "#000000" } as const;
const INK = { light: "#101012", dark: "#ffffff" } as const;
/* The page says when its first screen has content (app.launched). This only caps
   how long a slow network keeps the logo up before the page shows its own loading. */
const LAUNCH_LIMIT_MS = 8000;
const DOCUMENT_READY_LIMIT_MS = 20000;
/* Android documents that a terminated WebView must leave the hierarchy before
   its replacement is created. A short second phase gives Fabric one commit to
   dispose the dead native view instead of recycling it into a black surface. */
const WEBVIEW_REMOUNT_DELAY_MS = 100;

type Theme = keyof typeof CANVAS;
/* One key for every private screen, so turning protection off undoes exactly this. */
const PRIVATE_SCREEN = "zimi-private-screen";
type NativePalette = Partial<Record<"ink" | "primary" | "contrast" | "surface" | "raised", string>>;
type NativeInsets = { top: number; right: number; bottom: number; left: number };

/* Mirrors the page's data-theme onto the native chrome so the safe-area
   padding and the status bar track the canvas the page is painting. */
const THEME_BRIDGE = `
(function () {
  var post = function () {
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: "theme",
      data: {
        theme: document.documentElement.dataset.theme || "light",
        canvas: document.documentElement.dataset.canvas || "",
        ink: document.documentElement.dataset.themeInk || undefined,
        primary: document.documentElement.dataset.themePrimary || undefined,
        contrast: document.documentElement.dataset.themeContrast || undefined,
        surface: document.documentElement.dataset.themeSurface || undefined,
        raised: document.documentElement.dataset.themeRaised || undefined
      }
    }));
  };
  new MutationObserver(post).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-canvas", "data-theme-ink", "data-theme-primary", "data-theme-contrast", "data-theme-surface", "data-theme-raised"],
  });
  post();
})();
true;
`;

/* Part of the page itself: Android may run injected scripts only after the first paint. */
const withThemeCache = (page: string, cache: ThemeCache) =>
  page.replace("<head>", `<head><script>window.BINZO_PLAY=${PLAY_DISTRIBUTION};window.BINZO_TERMS_VERSION=${JSON.stringify(TERMS_VERSION)};window.ZIMI_NATIVE_MEDIA=${NATIVE_MEDIA_ENABLED};window.ZIMI_NATIVE_GIFTS=${NATIVE_GIFTS_ENABLED};window.__zimiThemeCache=${JSON.stringify(cache).replace(/</g, "\\u003c")};window.ZIMI_FACEBETTER_RUNTIME=${JSON.stringify(`${API_URL}/facebetter/runtime/2.2.1/`).replace(/</g, "\\u003c")}</script>`);

export default function App() {
  useEffect(() => startDiagnostics(), []);
  useEffect(() => startAcquisition(), []);
  const updates = useAppUpdates();
  const incoming = useIncomingCall(updates.state);
  const priorityIncoming = !!incoming.action;
  useEffect(() => {
    if (incoming.verified && incoming.action?.action !== "decline") updates.resumeIncomingCall?.();
  }, [incoming.verified, incoming.action?.action, updates.resumeIncomingCall]);
  const [startupReady, setStartupReady] = useState(priorityIncoming);
  const [startupVisible, setStartupVisible] = useState(!priorityIncoming);
  const contentReady = useCallback(() => setStartupReady(true), []);
  const hideStartup = useCallback(() => setStartupVisible(false), []);
  useEffect(() => {
    // A trusted incoming-call surface owns the first frame. Do not put the
    // launch artwork back over it if the call arrives while policy is checked.
    if (priorityIncoming) { setStartupReady(true); setStartupVisible(false); }
    else if (!startupReady && (updates.state.status === "checking" || updates.state.status === "allowed")) setStartupVisible(true);
  }, [priorityIncoming, startupReady, updates.state.status]);
  useEffect(() => {
    if (updates.state.status !== "allowed" || !startupReady || startupVisible || priorityIncoming) return;
    const request = new AbortController();
    void requestFirstLaunchPermissions(request.signal);
    return () => request.abort();
  }, [priorityIncoming, startupReady, startupVisible, updates.state.status]);
  const content = updates.state.status === "allowed"
    ? <AppContent priorityIncoming={priorityIncoming} startupCovered={startupVisible} onStartupReady={contentReady} onIncomingEvent={incoming.onEvent} onIncomingResult={incoming.onResult} updateIssue={updates.state.error} updateChecking={updates.state.checking} onRetryUpdate={updates.check} />
    : <AppUpdateScreen {...updates} />;
  const gateSettled = updates.state.status === "required" || updates.state.status === "error";
  return <View style={{flex:1}}>
    {content}
    {startupVisible && !priorityIncoming ? <LaunchScreen ready={gateSettled || updates.state.status === "allowed" && startupReady} onHidden={hideStartup} /> : null}
    {incoming.action ? <IncomingCallScreen {...incoming} action={incoming.action} allowed={updates.state.status==="allowed"} /> : null}
  </View>;
}

export function AppContent({priorityIncoming=false,startupCovered=false,onStartupReady,onIncomingEvent,onIncomingResult,updateIssue,updateChecking=false,onRetryUpdate}: {
  priorityIncoming?:boolean;
  startupCovered?:boolean;
  onStartupReady?:()=>void;
  onIncomingEvent?:(message:{type:string;data?:Record<string,unknown>})=>void;
  onIncomingResult?:(result:{callId:string;actionId:string;action:"open"|"answer";outcome:"handedOff"|"error"})=>void;
  updateIssue?:string;
  updateChecking?:boolean;
  onRetryUpdate?:()=>void;
}={}) {
  const cache = useMemo(() => readThemeCache(), []);
  const cached = cache.account?.theme ?? cache.default;
  const page = useMemo(() => html && withThemeCache(html, cache), [cache]);
  const webSource = useMemo(() => ({ html: page, baseUrl: "https://aurora.localhost/" }), [page]);
  const [theme, setTheme] = useState<Theme>("light");
  const [canvasOverride, setCanvasOverride] = useState<string | null>("#ffffff");
  const [palette, setPalette] = useState<NativePalette>({ ink: "#18181b", primary: cached?.colors.primary ?? "#c71862", contrast: "#ffffff", surface: "#ffffff", raised: "#f8f8fa" });
  const [failure, setFailure] = useState<string | null>(null);
  const [webGeneration, setWebGeneration] = useState(0);
  const [webMounted, setWebMounted] = useState(true);
  const [launched, setLaunched] = useState(priorityIncoming);
  const [launchVisible, setLaunchVisible] = useState(!priorityIncoming && !startupCovered);
  useEffect(() => {
    // A call can arrive after this content mounted but before launch finished.
    // Its handoff must never uncover or replay the launch artwork.
    if (priorityIncoming) { setLaunched(true); setLaunchVisible(false); }
  }, [priorityIncoming]);
  const webRef = useRef<WebView>(null);
  const webReady = useRef(false);
  const rendererFailures = useRef<number[]>([]);
  const remountTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitConfirmation = useRef<object | null>(null);
  const [nativeState, setNativeState] = useState<NativeMediaState | null>(null);
  const [nativeLayout, setNativeLayout] = useState<NativeMediaLayout | null>(null);
  const [giftLayer, setGiftLayer] = useState<GiftLayerState | null>(null);
  // Native VAP gifts draw above the WebView; the page keeps its queue and fallbacks.
  const gifts = useMemo(() => NATIVE_GIFTS_ENABLED ? createGiftPlayback(message => postToWeb(webRef, message), setGiftLayer) : null, []);
  const nativeInsets = useRef<NativeInsets>({ top: 0, right: 0, bottom: 0, left: 0 });
  const fullScreen = nativeLayout?.fullScreen === true;
  const nativeVideoActive = NATIVE_MEDIA_ENABLED && !!nativeLayout?.slots.some(slot => slot.kind === "local"
    ? !!nativeState?.local && nativeState.camera
    : !!nativeState?.remote && nativeState.remoteVideo);
  const reportInsets = useCallback((insets: NativeInsets) => {
    nativeInsets.current = insets;
    if (webReady.current) postToWeb(webRef, { type: "app.insets", data: insets });
  }, []);
  const bridgeRef = useRef<ReturnType<typeof createBridge> | null>(null);
  const nativeMedia = useMemo(() => NATIVE_MEDIA_ENABLED ? createNativeMedia(message => {
    if (message.type === "rtc.signal" || message.type === "call.end") bridgeRef.current?.handle(message as WebMessage);
    else { gifts?.event(message); postToWeb(webRef, message as AppMessage); }
  }, next => setNativeState(previous => previous?.local === next.local && previous?.remote === next.remote && previous?.hasVideo === next.hasVideo && previous?.remoteVideo === next.remoteVideo && previous?.camera === next.camera && previous?.facing === next.facing ? previous : next)) : null, [gifts]);

  // Everything the screens ask of the server goes through src/bridge.ts.
  const incomingEvent = useRef(onIncomingEvent); incomingEvent.current=onIncomingEvent;
  const bridge = useMemo(() => createBridge((msg) => {
    nativeMedia?.event(msg as {type:string;data?:Record<string,unknown>});
    if (gifts) { gifts.event(msg); if (msg.type === "data.catalog") gifts.catalog(msg.data); }
    postToWeb(webRef, msg);
    incomingEvent.current?.(msg as {type:string;data?:Record<string,unknown>});
  }), [nativeMedia, gifts]);
  bridgeRef.current = bridge;
  const documentLoading = useCallback(() => {
    webReady.current = false;
    exitConfirmation.current = null;
    bridge.documentLoading();
    nativeMedia?.stop();
    gifts?.stop();
    setNativeLayout(null);
  }, [bridge, nativeMedia, gifts]);
  useEffect(() => {
    if (failure) return;
    const timer = setTimeout(() => {
      if (webReady.current) return;
      reportDiagnostic({ category: "runtime", severity: "error", code: "WEBVIEW_STARTUP_TIMEOUT", action: "app.startup" });
      documentLoading();
      setFailure("The app could not load. Update Android System WebView and Chrome, then tap Retry.");
    }, DOCUMENT_READY_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [webGeneration, failure, documentLoading]);
  useEffect(() => () => {
    if (remountTimer.current) clearTimeout(remountTimer.current);
    nativeMedia?.close();
    gifts?.close();
    bridge.prepareForUpdate();
    bridge.close();
  }, [bridge, nativeMedia, gifts]);
  const onNativeDimensions = useCallback((kind: "local" | "remote", width: number, height: number) => {
    postToWeb(webRef, { type: "native.media.dimensions", data: { kind, width, height } });
  }, []);
  useEffect(() => {
    if (launched) return;
    const timer = setTimeout(() => setLaunched(true), LAUNCH_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [launched]);
  useEffect(() => {
    if (launched || failure || !page) onStartupReady?.();
  }, [launched, failure, page, onStartupReady]);
  const hideLaunch = useCallback(() => setLaunchVisible(false), []);
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      // Never fall through to Android while the document is loading or recovering:
      // Android 11 backgrounds the task, which looks like an unsolicited app close.
      if (webReady.current) postToWeb(webRef, { type: "app.back", data: {} });
      return true;
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    // The page can't tell the keyboard from a smaller window, so say when it is up;
    // the tab bar then steps aside instead of riding on top of the keyboard.
    const send = (open: boolean) => () => postToWeb(webRef, { type: "keyboard", data: { open } });
    const shown = Keyboard.addListener("keyboardDidShow", send(true));
    const hidden = Keyboard.addListener("keyboardDidHide", send(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  useEffect(() => {
    // Native app switching can precede WebView visibility changes. Give voice
    // capture/playback an explicit cleanup signal when the app loses focus.
    if (AppState.currentState === "background" || AppState.currentState === "inactive") gifts?.event({ type: "app.background" });
    const subscription = AppState.addEventListener("change", state => {
      gifts?.event({ type: state === "active" ? "app.foreground" : "app.background" });
      if (state !== "active") { postToWeb(webRef, { type: "app.background", data: {} }); }
      else { nativeMedia?.event({ type: "app.foreground", data: {} }); postToWeb(webRef, { type: "app.foreground", data: {} }); }
    });
    return () => subscription.remove();
  }, [nativeMedia, gifts]);

  const requestExit = useCallback(() => {
    if (!webReady.current || exitConfirmation.current) return;
    const confirmation = {};
    exitConfirmation.current = confirmation;
    const dismiss = () => {
      if (exitConfirmation.current !== confirmation) return false;
      exitConfirmation.current = null;
      return webReady.current;
    };
    Alert.alert("Close BinzoLive?", "Are you sure you want to close the app?", [
      { text: "Cancel", style: "cancel", onPress: dismiss },
      { text: "Close app", onPress: () => { if (dismiss()) BackHandler.exitApp(); } },
    ], { cancelable: true, onDismiss: dismiss });
  }, []);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    if (!isTrustedDocument(event.nativeEvent.url)) return;
    const msg = parseWebMessage(event.nativeEvent.data);
    if (!msg) return;
    if (msg.type === "native.media") {
      if (nativeMedia) void nativeMedia.handle(msg.data);
    } else if (isGiftMessage(msg)) {
      if (gifts) gifts.handle(msg);
      else if (msg.type === "gift.play") postToWeb(webRef, { type: "gift.playback", data: { playId: msg.data.playId, type: "error", code: "unsupported", started: false } });
    } else if (msg.type === "call.ringing") {
      // Selection only: the controller correlates this ID with authenticated
      // incoming events. Waiting callers cannot own another call's capture.
      nativeMedia?.event(msg);
      bridge.handle(msg);
    } else if (msg.type === "native.media.layout") {
      if (nativeMedia) {
        setNativeLayout(msg.data);
        postToWeb(webRef, { type: "app.insets", data: nativeInsets.current });
      }
    } else if (msg.type === "ready") {
      webReady.current = true;
      postToWeb(webRef, { type: "app.insets", data: nativeInsets.current });
      bridge.handle(msg);
    } else if (msg.type === "app.launched") {
      setLaunched(true);
    } else if (msg.type === "call.nativeResult") {
      onIncomingResult?.(msg.data);
    } else if (msg.type === "app.exit.request") {
      requestExit();
    } else if (msg.type === "theme") {
      if (msg.data.theme === "light" || msg.data.theme === "dark") setTheme(msg.data.theme);
      const color = msg.data.canvas;
      setCanvasOverride(typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : null);
      // Replace the palette, rather than merging it, so returning to login clears
      // the previous account's colors when the web theme attributes are removed.
      const next: NativePalette = { ink: msg.data.ink, primary: msg.data.primary, contrast: msg.data.contrast, surface: msg.data.surface, raised: msg.data.raised };
      setPalette(previous => Object.keys(next).every(key => previous[key as keyof NativePalette] === next[key as keyof NativePalette]) ? previous : next);
    } else if (msg.type === "ui.haptic") {
      // Older page bundles may still send this message. UI feedback is visual.
      return;
    } else if (msg.type === "screen.secure") {
      // Video calls and chats: screenshots and screen recordings show nothing while they are open.
      void (msg.data.on ? ScreenCapture.preventScreenCaptureAsync(PRIVATE_SCREEN) : ScreenCapture.allowScreenCaptureAsync(PRIVATE_SCREEN)).catch(() => {});
    } else bridge.handle(msg);
  }, [bridge, requestExit, onIncomingResult, nativeMedia, gifts]);

  // Without this a failed load is just a white screen with nothing in the logs.
  const onError = useCallback((event: { nativeEvent: { description?: string } }) => {
    reportDiagnostic({ category: "runtime", severity: "error", code: "WEBVIEW_LOAD_FAILED", action: "app.startup" });
    documentLoading();
    setFailure(event.nativeEvent.description || "The BinzoLive bundle failed to load.");
  }, [documentLoading]);

  // A terminated Android renderer's WebView cannot be reused. Remove it for a
  // complete native commit before mounting the replacement; replacing it in a
  // single Fabric commit can recycle the dead view into a permanent black frame.
  const restartDocument = useCallback((showLaunch: boolean) => {
    if (remountTimer.current) clearTimeout(remountTimer.current);
    webRef.current = null;
    setWebMounted(false);
    documentLoading();
    setFailure(null);
    if (showLaunch) {
      // A manual retry is a fresh start. Automatic renderer recovery keeps the
      // stable canvas in place instead of replaying the full launch animation.
      setLaunched(false);
      if (!startupCovered) setLaunchVisible(true);
    }
    remountTimer.current = setTimeout(() => {
      remountTimer.current = null;
      setWebGeneration(generation => generation + 1);
      setWebMounted(true);
    }, WEBVIEW_REMOUNT_DELAY_MS);
  }, [documentLoading, startupCovered]);
  const reload = useCallback(() => {
    rendererFailures.current = [];
    restartDocument(true);
    return true;
  }, [restartDocument]);
  const rendererGone = useCallback(() => {
    reportDiagnostic({ category: "runtime", severity: "error", code: "WEBVIEW_RENDERER_TERMINATED", action: "app.renderer" });
    const now = Date.now();
    const recent = rendererFailures.current.filter(time => now - time < 60000);
    rendererFailures.current = [...recent, now];
    if (recent.length < 2) restartDocument(false);
    else {
      if (remountTimer.current) clearTimeout(remountTimer.current);
      remountTimer.current = null;
      webRef.current = null;
      setWebMounted(false);
      documentLoading();
      setFailure("The app stopped loading. Close other apps to free memory, then tap Retry.");
    }
    return true;
  }, [documentLoading, restartDocument]);

  const canvas = canvasOverride ?? CANVAS[theme];
  const ink = palette.ink ?? INK[theme];
  const primary = palette.primary ?? "#c71862";
  const contrast = palette.contrast ?? "#ffffff";

  return (
    <SafeAreaProvider>
      {/* Edge-to-edge Android (including Expo Go) can overlay the keyboard without
          resizing the WebView or its visual viewport. Resize its native container
          by the actual keyboard overlap, so every web composer stays visible. */}
      <KeyboardShell fullScreen={fullScreen} style={[styles.safe, { backgroundColor: canvas }]} accessibilityElementsHidden={launchVisible} importantForAccessibility={launchVisible ? "no-hide-descendants" : "auto"}>
        <SafeAreaView edges={fullScreen ? [] : ["top", "right", "bottom", "left"]} style={[styles.safe, { backgroundColor: canvas }]}>
          <StatusBar style={fullScreen || theme === "dark" ? "light" : "dark"} />
          {updateIssue && !priorityIncoming && !fullScreen && <View style={[styles.connectionNotice, { backgroundColor: palette.raised ?? canvas }]}>
            <Text style={[styles.connectionText, { color: ink }]} accessibilityLiveRegion="polite">{updateIssue}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Retry connection" accessibilityState={{ disabled: updateChecking, busy: updateChecking }} disabled={updateChecking} onPress={onRetryUpdate} style={styles.connectionRetry}>
              {updateChecking ? <ActivityIndicator size="small" color={primary} /> : <Text style={[styles.connectionRetryText, { color: primary }]}>Retry</Text>}
            </Pressable>
          </View>}
          {failure || !page ? (
            <View style={styles.center}>
              <Text style={[styles.failTitle, { color: ink }]}>BinzoLive could not start</Text>
              <Text style={[styles.failBody, { color: ink }]}>
                {failure ?? "The app could not load. Please install the latest BinzoLive update."}
              </Text>
              <Pressable onPress={reload} style={[styles.retry, { backgroundColor: primary }]}>
                <Text style={[styles.retryText, { color: contrast }]}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <View style={[styles.safe, { backgroundColor: canvas }]}>
            {nativeVideoActive && <NativeMediaLayer state={nativeState} layout={nativeLayout} onDimensions={onNativeDimensions} />}
            {webMounted && <WebView
              key={webGeneration}
              ref={webRef}
              style={[styles.web, { backgroundColor: nativeVideoActive ? "transparent" : canvas }]}
              originWhitelist={["https://aurora.localhost", "about:blank"]}
              source={webSource}
              onShouldStartLoadWithRequest={request => isTrustedDocument(request.url)}
              setSupportMultipleWindows={false}
              allowFileAccess={false}
              allowFileAccessFromFileURLs={false}
              allowUniversalAccessFromFileURLs={false}
              mixedContentMode="never"
              injectedJavaScript={THEME_BRIDGE}
              onLoadStart={documentLoading}
              onMessage={onMessage}
              onError={onError}
              onRenderProcessGone={rendererGone}
              onContentProcessDidTerminate={rendererGone}
              // The page is a single 100dvh screen that scrolls its own inner
              // containers, so the WebView's outer scroll view is left alone:
              // disabling it is an iOS-only no-op here that can block inner scroll.
              javaScriptEnabled
              webviewDebuggingEnabled={typeof __DEV__ !== "undefined" && __DEV__}
              domStorageEnabled
              saveFormDataDisabled
              bounces={false}
              overScrollMode="never"
              setBuiltInZoomControls={false}
              textZoom={100}
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              keyboardDisplayRequiresUserAction={false}
              automaticallyAdjustContentInsets={false}
              contentInsetAdjustmentBehavior="never"
            />}
            {gifts && webMounted && <GiftAnimationLayer state={giftLayer} onEvent={gifts.viewEvent} />}
            </View>
          )}
        </SafeAreaView>
      </KeyboardShell>
      {launchVisible && <LaunchScreen ready={launched || !!failure || !page} onHidden={hideLaunch} />}
      <SafeAreaReporter onChange={reportInsets} />
    </SafeAreaProvider>
  );
}

/* The keyboard's padding is measured from the screen's bottom edge, so it already covers the
   navigation bar or home indicator; the SafeAreaView inside still pads for that inset too.
   Taking the inset out of the keyboard padding seats every composer right on the keyboard
   instead of above an empty strip. */
function SafeAreaReporter({ onChange }: { onChange: (insets: NativeInsets) => void }) {
  const insets = useSafeAreaInsets();
  useEffect(() => onChange(insets), [onChange, insets.top, insets.right, insets.bottom, insets.left]);
  return null;
}

function KeyboardShell({ fullScreen = false, ...props }: ComponentProps<typeof KeyboardAvoidingView> & { fullScreen?: boolean }) {
  const { bottom } = useSafeAreaInsets();
  return <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={fullScreen ? 0 : -bottom} {...props} />;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  web: { flex: 1 },
  connectionNotice: { flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 20, paddingRight: 8, paddingVertical: 4 },
  connectionText: { flex: 1, fontSize: 12, lineHeight: 18 },
  connectionRetry: { minWidth: 56, minHeight: 44, alignItems: "center", justifyContent: "center" },
  connectionRetryText: { fontSize: 12, fontWeight: "600" },
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 24 },
  failTitle: { fontSize: 17, fontWeight: "700", marginBottom: 8 },
  failBody: { fontSize: 13, opacity: 0.7, textAlign: "center", marginBottom: 20 },
  retry: { borderRadius: 10, paddingHorizontal: 22, paddingVertical: 10 },
  retryText: { fontWeight: "700", fontSize: 14 },
});
