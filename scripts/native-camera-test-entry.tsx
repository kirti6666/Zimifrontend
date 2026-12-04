import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { registerRootComponent } from "expo";
import { NativeCameraTest } from "../src/native-media/camera-test";

// Standalone diagnostic entry: never imports App, account/session storage,
// API clients, background push registration or application update checks.
// Embedded offline bundles use --dev false because Expo's devtools require a
// development server. This separate entry still requires explicit opt-in;
// production index.js/App.tsx never import it.
const OFFLINE_NATIVE_CAMERA_TEST = process.env.EXPO_PUBLIC_NATIVE_CAMERA_TEST === "1";
export function OfflineNativeCameraTest() {
  const [closed, setClosed] = useState(false);
  return OFFLINE_NATIVE_CAMERA_TEST && !closed ? <NativeCameraTest onClose={() => setClosed(true)} /> :
    <View style={styles.stopped}><Text style={styles.label}>{closed ? "Local camera test stopped" : "Local camera test disabled"}</Text></View>;
}

const styles = StyleSheet.create({
  stopped: { flex: 1, backgroundColor: "#0b0c0f", alignItems: "center", justifyContent: "center" },
  label: { color: "#ffffff", fontSize: 16 },
});

registerRootComponent(OfflineNativeCameraTest);
