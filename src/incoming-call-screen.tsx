import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, BackHandler, Easing, Image, Pressable, ScrollView, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { readThemeCache } from "./theme-cache";
import { api } from "./api/endpoints";
import { getSessionVersion, getToken } from "./session";
import { ApiError } from "./api/client";
import { beginUpdateActivity } from "./app-update-activity";
import { dismissIncomingCallNotification, releaseLockScreenCall } from "./native-push-notifications";
import { releaseVerifiedIncomingRinging, startVerifiedIncomingRinging, stopIncomingRinging } from "./call-ringing";
import type { UpdateState } from "./app-update-controller";
import { clearIncomingCallAction, getIncomingCallAction, getVerifiedIncomingCall, onIncomingCallAction, requestIncomingCallAction, retryIncomingCallAction, setVerifiedIncomingCall, startIncomingCallActions, type NativeCallAction } from "./incoming-call-actions";

type Incoming = NonNullable<Awaited<ReturnType<typeof api.notificationCall>>>;
type NativeResult = { callId: string; actionId: string; action: "open" | "answer"; outcome: "handedOff" | "error" };

/** Verify the signed-in recipient immediately above the update gate. Native
 * build metadata is unrelated to this lookup; the bridge owns acceptance. */
export function useIncomingCall(_state: UpdateState) {
  const [action, setAction] = useState<NativeCallAction | null>(getIncomingCallAction());
  const [verified, setVerified] = useState<Incoming | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const lease = useRef<{ callId: string; finish: () => void } | null>(null);
  useEffect(() => {
    if (action?.action !== "open" || !verified || verified.callId !== action.callId) return;
    startVerifiedIncomingRinging(verified);
    return releaseVerifiedIncomingRinging;
  }, [action?.actionId, action?.action, verified?.callId, verified?.expiresAt]);
  useEffect(() => {
    const stop = startIncomingCallActions();
    const unsubscribe = onIncomingCallAction(setAction);
    return () => { unsubscribe(); stop(); lease.current?.finish(); lease.current = null; };
  }, []);
  useEffect(() => {
    if (!action || lease.current?.callId !== action.callId) { lease.current?.finish(); lease.current = null; }
    setVerified(null); setError("");
    if (!action) return;
    const selected = action, session = getSessionVersion();
    let active = true, timer: ReturnType<typeof setTimeout> | undefined;
    const applicable = () => active && getIncomingCallAction()?.actionId === selected.actionId &&
      getIncomingCallAction()?.action === selected.action && Date.parse(selected.expiresAt) > Date.now() && getSessionVersion() === session;
    const finish = () => {
      if (!applicable()) return;
      void dismissIncomingCallNotification(selected.callId);
      // Declined or no longer joinable: nothing to show over the lock screen.
      releaseLockScreenCall(selected.callId);
      clearIncomingCallAction(selected.actionId);
    };
    const check = async (fresh=false) => {
      try {
        if (!await getToken()) { finish(); return; }
        if (!applicable()) return;
        // Decline is terminal cleanup, available even to an outdated build.
        // The endpoint still verifies the signed-in participant.
        if (selected.action === "decline") { await api.declineCall(selected.callId); finish(); return; }
        const incoming = (!fresh&&getVerifiedIncomingCall(selected.actionId, session)) || await api.notificationCall(selected.callId);
        if (!applicable()) return;
        if (!incoming || incoming.recipientId !== selected.recipientId) { finish(); return; }
        setVerified(incoming); setVerifiedIncomingCall(selected.actionId, incoming, session);
        if (selected.action === "open") startVerifiedIncomingRinging(incoming);
        if (!lease.current) lease.current = { callId: selected.callId, finish: beginUpdateActivity("call", selected.callId) };
        // Recheck while the native surface covers startup, so a cancelled call
        // disappears even if its terminal push or socket event was missed.
        timer = setTimeout(() => { void check(true); }, 5000);
      } catch (problem) {
        if (!applicable()) return;
        if (problem instanceof ApiError && [401, 403, 404].includes(problem.status)) { finish(); return; }
        setError(problem instanceof ApiError && problem.status === 426 ? "Update the app to answer this call." : "Couldn't connect. Check your connection and try again.");
      }
    };
    void check();
    return () => { active = false; clearTimeout(timer); };
  }, [action, retry]);
  const onEvent = useCallback((message: { type: string; data?: Record<string, unknown> }) => {
    const selected = getIncomingCallAction();
    if (!selected) return;
    if (message.type === "session" && (message.data?.user as { id?: string } | undefined)?.id !== selected.recipientId || ["session.none", "session.expired"].includes(message.type)) {
      releaseLockScreenCall(selected.callId); clearIncomingCallAction(selected.actionId); return;
    }
    if (["call.connected", "call.created", "verify.connected"].includes(message.type) && message.data?.callId !== selected.callId) {
      clearIncomingCallAction(selected.actionId); return;
    }
    if (message.data?.callId !== selected.callId) return;
    // The answered call ended or failed before connecting: nothing to show over the lock screen.
    if (message.type === "call.ended" || message.type === "call.failed") releaseLockScreenCall(selected.callId);
    if (["call.connected", "call.ended", "call.failed"].includes(message.type) || message.type === "call.nativeResult" && message.data?.actionId === selected.actionId && message.data?.action === selected.action) clearIncomingCallAction(selected.actionId);
  }, []);
  const onResult = useCallback((result: NativeResult) => onEvent({ type: "call.nativeResult", data: result }), [onEvent]);
  return { action, verified, error, onEvent, onResult,
    choose: (choice: "answer" | "decline") => { if (action) { stopIncomingRinging(action.callId);requestIncomingCallAction(action.actionId, choice); } },
    retry: () => { if(action)retryIncomingCallAction(action.actionId);setRetry(value => value + 1); },
    close: () => { if (action) { releaseLockScreenCall(action.callId); clearIncomingCallAction(action.actionId); } },
  };
}

export function IncomingCallScreen({ action, verified, error, allowed, choose, retry, close }: {
  action: NativeCallAction; verified: Incoming | null; error: string; allowed: boolean;
  choose(action: "answer" | "decline"): void; retry(): void; close(): void;
}) {
  useEffect(() => { const back = BackHandler.addEventListener("hardwareBackPress", () => true); return () => back.remove(); }, []);
  const name = verified?.from.name || action.callerName;
  const voice = verified?.voice ?? action.callKind === "audio";
  const connecting = action.action === "answer", declining = action.action === "decline";
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  const cache = readThemeCache(), theme = cache.account?.id === action.recipientId ? cache.account.theme : cache.default;
  const dark = theme?.mode === "dark", ink = dark ? "#ffffff" : "#101012", muted = dark ? "#a7adb7" : "#626570";
  const canvas = dark ? "#000000" : "#ffffff", surface = dark ? "#1b1d22" : "#f3f4f6", accent = theme?.colors.primary ?? "#c71862";
  const avatar = verified?.from.avatarUrl || action.callerAvatarUrl;
  const [failedAvatar, setFailedAvatar] = useState<string | undefined>();
  const answered = useRef<string | null>(null);
  const swipe = useRef<{ id: string; x: number; y: number } | null>(null);
  const cancelledSwipe = useRef(false);
  if (connecting) answered.current = action.actionId;
  const answerOnce = () => {
    if (action.action !== "open" || answered.current === action.actionId) return;
    answered.current = action.actionId; choose("answer");
  };
  const beginSwipe = (event: GestureResponderEvent) => {
    const point = event.nativeEvent;
    if (point.touches.length !== 1) { swipe.current = null; cancelledSwipe.current = true; return; }
    cancelledSwipe.current = false;
    swipe.current = { id: point.identifier, x: point.pageX, y: point.pageY };
  };
  const endSwipe = (event: GestureResponderEvent) => {
    const start = swipe.current, point = event.nativeEvent; swipe.current = null;
    if (!start || cancelledSwipe.current || point.identifier !== start.id) return;
    const rise = start.y - point.pageY;
    if (rise >= 40 && rise > Math.abs(point.pageX - start.x)) answerOnce();
  };
  const busy = (connecting || declining) && !error;
  const status = error || (declining ? "Declining call…" : connecting ? allowed ? voice ? "Preparing your microphone…" : "Preparing your camera and microphone…" : "Getting your call ready…" : "Only you and your caller can join");
  // Cold startup can precede the bundled call stage. Keep its first frame a
  // call canvas, never a second Incoming/Answer page. The web stage acknowledges
  // mounting before this surface is removed; capture and server acceptance can
  // then finish on that same visible call stage.
  if (connecting || declining && answered.current === action.actionId) {
    const callInk = voice ? ink : "#ffffff", callMuted = voice ? muted : "#c4c4cc";
    return <SafeAreaProvider><SafeAreaView style={[styles.surface, styles.callSurface, { backgroundColor: voice ? canvas : "#08090c" }]} accessibilityViewIsModal accessibilityLabel={voice ? "Voice call" : "Video call"} onLayout={() => { void SplashScreen.hideAsync().catch(() => {}); }}>
      <StatusBar style={!voice || dark ? "light" : "dark"} />
      <View style={styles.callIdentity}><Text style={[styles.callName, { color: callInk }]} accessibilityRole="header">{name}</Text><Text style={[styles.callKind, { color: callMuted }]}>{voice ? "Voice call" : "Video call"}</Text></View>
      <View style={styles.callFeedback}>
        {busy && <ActivityIndicator color={callInk} accessibilityLabel={declining ? "Ending call" : "Connecting call"} />}
        <Text style={[styles.callStatus, { color: error ? "#ff9399" : callMuted }]} accessibilityLiveRegion="polite">{error || (declining ? "Ending call…" : "Connecting…")}</Text>
        {!!error && <Pressable accessibilityRole="button" accessibilityLabel="Retry call connection" onPress={retry} style={({ pressed }) => [styles.retry, styles.callRetry, pressed && styles.pressed]}><Text style={styles.callRetryText}>Retry connection</Text></Pressable>}
      </View>
      <View style={styles.callFooter}><Pressable accessibilityRole="button" accessibilityLabel="End call" accessibilityState={{ disabled: declining && !error, busy: declining && !error }} onPress={() => choose("decline")} disabled={declining && !error} style={({ pressed }) => [styles.callEnd, styles.decline, declining && !error && styles.disabled, pressed && styles.pressed]}><CallGlyph decline /></Pressable><Text style={[styles.caption, { color: callInk }]}>End call</Text></View>
    </SafeAreaView></SafeAreaProvider>;
  }
  return <SafeAreaProvider><SafeAreaView style={[styles.surface, { backgroundColor: canvas }]} accessibilityViewIsModal onLayout={() => { void SplashScreen.hideAsync().catch(() => {}); }}>
    <StatusBar style={dark ? "light" : "dark"} />
    <ScrollView bounces={false} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.heading}><Text style={[styles.brand, { color: muted }]}>BinzoLive</Text>
        <Text style={[styles.kind, { color: ink }]}>{`Incoming ${voice ? "voice" : "video"} call`}</Text></View>
      <View style={styles.identity}>
        <View style={styles.stage} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {!busy && <Ripple color={accent} size={120} delay={0} />}
          {!busy && <Ripple color={accent} size={120} delay={1200} />}
          <View style={[styles.avatar, { backgroundColor: surface, borderColor: accent }]}>
            <Text style={[styles.initials, { color: ink }]}>{initials || "B"}</Text>
            {avatar && failedAvatar !== avatar && <Image key={avatar} source={{ uri: avatar }} style={styles.photo} resizeMode="cover" onError={() => setFailedAvatar(avatar)} />}
          </View>
        </View>
        <Text style={[styles.name, { color: ink }]} accessibilityRole="header">{name}</Text>
        {verified && <Text style={[styles.price, { color: muted }]}>{verified.fromHost ? verified.rate ? `${verified.rate} coins/min · charged after answering` : "Free call" : "Private call"}</Text>}
        <View style={styles.feedback}>
          {busy && <ActivityIndicator color={accent} accessibilityLabel={declining ? "Declining call" : "Connecting call"} />}
          <Text style={[styles.status, { color: error ? (dark ? "#ff9399" : "#b42334") : muted }]} accessibilityLiveRegion="polite">{status}</Text>
          {!!error && <Pressable accessibilityRole="button" accessibilityLabel="Try call again" onPress={retry} style={({ pressed }) => [styles.retry, { backgroundColor: surface }, pressed && styles.pressed]}><Text style={[styles.retryText, { color: ink }]}>Try again</Text></Pressable>}
        </View>
      </View>
      <View style={styles.actions}>
        <View style={styles.action}><Pressable accessibilityRole="button" accessibilityLabel="Decline call" accessibilityState={{ disabled: declining && !error, busy: declining && !error }} onPress={() => { if (!declining || error) choose("decline"); }} disabled={declining && !error} style={({ pressed }) => [styles.circle, styles.decline, declining && !error && styles.disabled, pressed && styles.pressed]}><CallGlyph decline /></Pressable><Text style={[styles.caption, { color: ink }]}>{declining ? "Declining…" : "Decline"}</Text></View>
        {!declining && <View style={styles.action}>{!connecting && <Ripple color="#16a34a" size={80} delay={0} fill duration={1600} />}<Pressable accessibilityRole="button" accessibilityLabel="Answer call" accessibilityHint="Tap or swipe up to answer" accessibilityState={{ disabled: connecting && !error, busy: connecting && !error }} cancelable={false}
          onTouchStart={beginSwipe} onTouchEnd={endSwipe} onTouchCancel={() => { swipe.current = null; cancelledSwipe.current = true; }}
          onTouchMove={event => { if (event.nativeEvent.touches.length > 1) { swipe.current = null; cancelledSwipe.current = true; } }}
          onPress={event => { if (connecting) { if (error) retry(); } else if (!cancelledSwipe.current || !event.nativeEvent.touches) answerOnce(); }} disabled={connecting && !error} style={({ pressed }) => [styles.circle, styles.answer, connecting && !error && styles.disabled, pressed && styles.pressed]}><CallGlyph video={!voice} /></Pressable><Text style={[styles.caption, { color: ink }]}>{connecting ? error ? "Try again" : "Connecting…" : "Answer"}</Text></View>}
      </View>
      {!!error && <Pressable accessibilityRole="button" accessibilityLabel="Back to app" onPress={close} style={styles.back}><Text style={[styles.status, { color: muted }]}>Back to app</Text></Pressable>}
    </ScrollView>
  </SafeAreaView></SafeAreaProvider>;
}
/** A ringing ripple (or Answer's halo with `fill`). Looped motion is kept for a
 * call that waits on the person, and is skipped under Reduce motion. */
function Ripple({ color, size, delay, fill = false, duration = 2400 }: { color: string; size: number; delay: number; fill?: boolean; duration?: number }) {
  const progress = useRef(new Animated.Value(0)).current;
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true, loop: Animated.CompositeAnimation | undefined;
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (!active) return;
      setReduced(reduce);
      if (reduce) return;
      loop = Animated.sequence([Animated.delay(delay), Animated.loop(Animated.timing(progress, { toValue: 1, duration, easing: Easing.out(Easing.quad), useNativeDriver: true }))]);
      loop.start();
    }).catch(() => {});
    return () => { active = false; loop?.stop(); };
  }, [progress, delay, duration]);
  if (reduced) return null;
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, fill ? 1.45 : 1.6] });
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [fill ? .45 : .75, 0] });
  return <Animated.View pointerEvents="none" style={[styles.ripple, { width: size, height: size, borderRadius: size / 2, opacity, transform: [{ scale }] },
    fill ? { backgroundColor: color } : { borderColor: color, borderWidth: 2 }]} />;
}
function CallGlyph({ video = false, decline = false }: { video?: boolean; decline?: boolean }) {
  return <View style={styles.glyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {video ? <><View style={styles.camera} /><View style={styles.cameraLens} /></> : <View style={[styles.handset, !decline && styles.handsetAnswer]}><View style={[styles.earpiece, styles.earpieceLeft]} /><View style={[styles.earpiece, styles.earpieceRight]} /></View>}
  </View>;
}
const styles = StyleSheet.create({
  callSurface:{paddingHorizontal:22,paddingTop:16,paddingBottom:28},callIdentity:{gap:5},callName:{fontSize:18,fontWeight:"700"},callKind:{fontSize:12},
  callFeedback:{flex:1,alignItems:"center",justifyContent:"center",gap:12},callStatus:{fontSize:14,textAlign:"center",lineHeight:21},callRetry:{backgroundColor:"#292a30"},callRetryText:{color:"#ffffff",fontSize:14,fontWeight:"600"},
  callFooter:{alignItems:"center",gap:10},callEnd:{width:60,height:60,borderRadius:30,alignItems:"center",justifyContent:"center"},
  surface:{position:"absolute",top:0,left:0,right:0,bottom:0},content:{flexGrow:1,paddingHorizontal:24,paddingTop:28,paddingBottom:28,alignItems:"center"},
  heading:{alignItems:"center",gap:10},brand:{fontSize:13,fontWeight:"600"},kind:{fontSize:16,fontWeight:"500"},
  identity:{flex:1,alignItems:"center",justifyContent:"center",paddingVertical:40,width:"100%"},avatar:{width:120,height:120,borderRadius:60,borderWidth:3,alignItems:"center",justifyContent:"center",overflow:"hidden"},photo:{position:"absolute",width:"100%",height:"100%"},
  stage:{width:200,height:200,alignItems:"center",justifyContent:"center"},ripple:{position:"absolute"},
  initials:{fontSize:38,fontWeight:"600"},name:{fontSize:28,lineHeight:36,fontWeight:"600",textAlign:"center",marginTop:24},price:{fontSize:14,lineHeight:21,textAlign:"center",marginTop:10},
  feedback:{alignItems:"center",gap:4,marginTop:20,width:"100%"},status:{fontSize:13,lineHeight:20,textAlign:"center",marginVertical:4},actions:{flexDirection:"row",justifyContent:"space-evenly",width:"100%",maxWidth:360,gap:28},
  action:{alignItems:"center",gap:12,minWidth:104},circle:{width:80,height:80,borderRadius:40,alignItems:"center",justifyContent:"center"},decline:{backgroundColor:"#d83b4b"},answer:{backgroundColor:"#16a34a"},
  caption:{fontSize:14,fontWeight:"600"},retry:{minHeight:44,paddingHorizontal:20,paddingVertical:12,borderRadius:10,marginTop:8},retryText:{fontSize:14,fontWeight:"600"},back:{minHeight:44,justifyContent:"center",marginTop:16},
  pressed:{transform:[{scale:.94}],opacity:.85},disabled:{opacity:.55},glyph:{width:34,height:34,alignItems:"center",justifyContent:"center"},
  camera:{width:23,height:19,borderWidth:2.5,borderColor:"#fff",borderRadius:4,marginRight:7},cameraLens:{position:"absolute",right:0,width:0,height:0,borderTopWidth:7,borderBottomWidth:7,borderRightWidth:8,borderTopColor:"transparent",borderBottomColor:"transparent",borderRightColor:"#fff"},
  handset:{width:30,height:18,borderTopWidth:4,borderColor:"#fff",borderTopLeftRadius:16,borderTopRightRadius:16},handsetAnswer:{transform:[{rotate:"135deg"}]},earpiece:{position:"absolute",top:1,width:8,height:10,borderRadius:2,backgroundColor:"#fff"},earpieceLeft:{left:-1,transform:[{rotate:"16deg"}]},earpieceRight:{right:-1,transform:[{rotate:"-16deg"}]},
});
