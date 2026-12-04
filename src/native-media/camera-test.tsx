import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { mediaDevices, type MediaStream } from "react-native-webrtc";

import { createNativeLoopback, type NativeLoopbackStats } from "./loopback";
import { NativeMediaLayer } from "./view";
import type { NativeMediaState } from "./controller";
import type { NativeMediaLayout, VideoSlot } from "./protocol";
import {
  BEAUTY_PROCESSOR, beautyStats, type BeautyStats, onBeautyStatus,
  releaseBeauty, setBeautyEnabled, SELFIE_PROCESSOR, nativeCameraMirroringAvailable,
} from "../../modules/binzo-media";

/* Development-only offline native camera/encoder+decoder loopback. No backend,
   account, license, signaling service, STUN or TURN is used. Microphone audio
   is decoded only by the local peer at volume zero, without playback or storage. */
export const NATIVE_CAMERA_TEST = typeof __DEV__ !== "undefined" && __DEV__ && process.env.EXPO_PUBLIC_NATIVE_CAMERA_TEST === "1";

const CAMERA = { facingMode: "user", width: 1920, height: 1440, frameRate: 30 } as const;

export function nativeCameraTestLayout(width: number, height: number, local: boolean, remote: boolean, expanded: boolean): NativeMediaLayout {
  const stage = { x: 0, y: 0, width, height, radius: 0, fit: "cover", layer: "base" } as const;
  const pip = { x: Math.max(12, width - 124), y: Math.max(240, height - 340), width: 112, height: 160, radius: 12, fit: "cover", layer: "overlay" } as const;
  const slots: VideoSlot[] = [];
  if (local) slots.push({ kind: "local", ...(expanded ? stage : pip) });
  if (remote) slots.push({ kind: "remote", ...(expanded ? pip : stage) });
  return { width, height, slots, fullScreen: true };
}

export function NativeCameraTest({ onClose }: { onClose: () => void }) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [stats, setStats] = useState<BeautyStats | null>(null);
  const [loopStats, setLoopStats] = useState<NativeLoopbackStats | null>(null);
  const [capture, setCapture] = useState("");
  const [message, setMessage] = useState("Starting camera...");
  const [cameraOn, setCameraOn] = useState(true);
  const [remoteShown, setRemoteShown] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [size, setSize] = useState({ width: 390, height: 844 });
  const [rendered, setRendered] = useState({ local: "waiting", remote: "waiting" });
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let cancelled = false, sampling = false;
    let loopback: ReturnType<typeof createNativeLoopback> | null = null;
    const started = Date.now();
    // Provider error messages can contain private diagnostics. Logs below contain
    // only whitelisted performance values, never errors or credentials.
    const failure = (error: unknown) => error instanceof Error ? error.name : "Error";
    const status = onBeautyStatus(next => { if (!cancelled) setMessage(`Beauty: ${next}`); });
    (async () => {
      try {
        const opened = await mediaDevices.getUserMedia({ audio: true, video: CAMERA });
        if (cancelled) { opened.getTracks().forEach(track => track.stop()); opened.release(false); return; }
        streamRef.current = opened;
        setStream(opened);
        const track = opened.getVideoTracks()[0];
        const settings = track?.getSettings();
        setCapture(settings ? `${settings.width}x${settings.height} @ ${settings.frameRate}` : "");
        // Exercise the same raw-frame orientation processor as production when
        // Beauty is disabled. Offline diagnostics never request an SDK license.
        setBeautyEnabled(false);
        track?._setVideoEffects([nativeCameraMirroringAvailable ? SELFIE_PROCESSOR : BEAUTY_PROCESSOR]);
        loopback = createNativeLoopback(opened, next => { if (!cancelled) setRemote(next); });
        await loopback.ready;
        if (!cancelled) setMessage("Loopback ready; tap Show remote");
      } catch (error) {
        loopback?.stop();
        if (!cancelled) setMessage(`Native benchmark could not start (${failure(error)})`);
      }
    })();
    const timer = setInterval(() => {
      if (cancelled || sampling) return;
      sampling = true;
      void (async () => {
        try {
          const beauty = beautyStats(), measured = await loopback?.sample();
          if (cancelled) return;
          setStats(beauty);
          if (measured) setLoopStats(measured);
          const camera = streamRef.current?.getVideoTracks()[0]?.getSettings();
          // No SDP, ICE, addresses, account data, license or provider response.
          console.log(`BinzoNative1080 ${JSON.stringify({
            elapsedMs: Date.now() - started,
            camera: { width: camera?.width || 0, height: camera?.height || 0, fps: camera?.frameRate || 0 },
            beauty: beauty ? {
              status: beauty.status, enabled: beauty.enabled, width: beauty.width || 0, height: beauty.height || 0,
              fps: beauty.fps || 0, inputWidth: beauty.inputWidth || 0, inputHeight: beauty.inputHeight || 0,
              inputFps: beauty.inputFps || 0, frameMs: beauty.frameMs || 0, frameMaxMs: beauty.frameMaxMs || 0,
              sdkMs: beauty.sdkMs || 0, dropped: beauty.dropped || 0,
            } : null,
            sender: measured?.sender || null, receiver: measured?.receiver || null,
            audio: measured?.audio || null,
            localRttMs: measured?.localRttMs || 0,
            senderState: measured?.senderState || "new", receiverState: measured?.receiverState || "new",
          })}`);
        } catch (error) {
          if (!cancelled) setMessage(`Native benchmark sampling failed (${failure(error)})`);
        } finally { sampling = false; }
      })();
    }, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      status?.remove();
      loopback?.stop();
      const opened = streamRef.current;
      streamRef.current = null;
      void releaseBeauty().finally(() => {
        opened?.getTracks().forEach(track => track.stop());
        opened?.release(false);
      });
    };
  }, []);

  const toggleCamera = () => {
    const enabled = !cameraOn;
    streamRef.current?.getVideoTracks().forEach(track => { track.enabled = enabled; });
    setCameraOn(enabled);
  };
  const layout = nativeCameraTestLayout(size.width, size.height, !!stream && cameraOn, !!remote && remoteShown, expanded);
  const mediaState: NativeMediaState = {
    local: stream, remote, hasVideo: !!stream, remoteVideo: !!remote && remoteShown,
    camera: cameraOn, microphone: true, facing: "user", playbackMuted: true,
    status: message, quality: "good", beautyStatus: stats?.status || "idle",
  };
  const pip = layout.slots.find(slot => slot.layer === "overlay");
  const lines = [
    "Offline member video test",
    message,
    expanded ? "Expanded self / Beauty layout" : "Member self-preview / remote stage",
    "Local peers only · audio playback muted · Beauty off",
    `capture ${capture || "..."}`,
    stats?.width ? `camera ${stats.cameraWidth}x${stats.cameraHeight} rot ${stats.rotation} -> processed ${stats.width}x${stats.height}` : "processed ...",
    stats?.fps ? `${stats.fps.toFixed(1)} fps / frame ${stats.frameMs?.toFixed(1)} ms / sdk ${stats.sdkMs?.toFixed(1)} ms / dropped ${stats.dropped}` : "",
    stats?.gl || "",
    stats ? `status ${stats.status} / supported ${stats.supported}` : "native module unavailable",
    loopStats ? `send ${loopStats.sender.width}x${loopStats.sender.height} ${loopStats.sender.fps.toFixed(1)} fps (${loopStats.sender.frames} encoded)` : "sender starting...",
    loopStats ? `receive ${loopStats.receiver.width}x${loopStats.receiver.height} ${loopStats.receiver.fps.toFixed(1)} fps (${loopStats.receiver.frames} decoded)` : "decoder starting...",
    loopStats ? `${loopStats.sender.codec} / local RTT ${loopStats.localRttMs.toFixed(1)} ms` : "",
    loopStats?.audio ? `audio ${loopStats.audio.packetsSent} sent / ${loopStats.audio.packetsReceived} received / ${loopStats.audio.totalSamplesReceived} samples` : "audio starting...",
    `render local ${rendered.local} / remote ${rendered.remote}`,
  ].filter(Boolean);

  return (
    <View style={styles.root} onLayout={event => setSize(event.nativeEvent.layout)}>
      <NativeMediaLayer state={mediaState} layout={layout} onDimensions={(kind, width, height) => setRendered(previous => ({ ...previous, [kind]: `${width}x${height}` }))} />
      <View style={styles.panel}>{lines.map(line => <Text key={line} style={styles.line}>{line}</Text>)}</View>
      {pip && <View pointerEvents="none" style={[styles.previewLabel, { left: pip.x, top: pip.y - 24, width: pip.width }]}><Text style={styles.line}>{pip.kind === "local" ? "Self preview" : "Decoded remote"}</Text></View>}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={remoteShown ? "Hide remote" : "Show remote"} accessibilityState={{ disabled: !remote }} disabled={!remote} onPress={() => setRemoteShown(!remoteShown)} style={styles.button}><Text style={styles.label}>{remoteShown ? "Hide remote" : "Show remote"}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "Member PiP" : "Expand self"} onPress={() => setExpanded(!expanded)} style={styles.button}><Text style={styles.label}>{expanded ? "Member PiP" : "Expand self"}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={cameraOn ? "Camera off" : "Camera on"} onPress={toggleCamera} style={styles.button}><Text style={styles.label}>{cameraOn ? "Camera off" : "Camera on"}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.button}><Text style={styles.label}>Close</Text></Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: "#000000" },
  panel: { position: "absolute", top: 32, left: 12, right: 12, padding: 8, borderRadius: 10, backgroundColor: "#00000099" },
  line: { color: "#ffffff", fontSize: 11, lineHeight: 16 },
  previewLabel: { position: "absolute", padding: 3, backgroundColor: "#00000099" },
  actions: { position: "absolute", bottom: 40, left: 12, right: 12, flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "space-between" },
  button: { minWidth: "45%", paddingHorizontal: 12, paddingVertical: 12, borderRadius: 10, backgroundColor: "#ffffffdd", alignItems: "center" },
  label: { color: "#101012", fontWeight: "700", fontSize: 14 },
});
