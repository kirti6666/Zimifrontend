import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { BinzoGiftView, giftPlayerAvailable, type GiftViewEvent } from "../../modules/binzo-gift-player";
import type { GiftLayerState } from "./controller";
import { GIFT_PLAYBACK_RATE, type GiftRect } from "./protocol";

// Android builds with the native player; iOS and older builds keep web playback.
export const NATIVE_GIFTS_ENABLED = giftPlayerAvailable && !!BinzoGiftView;

/** The animation's own proportions, centred in the page's playback box (contain). */
export function giftFrame(state: Pick<GiftLayerState, "rect" | "viewport" | "width" | "height">, layerWidth: number): GiftRect | null {
  if (!layerWidth || state.viewport.width <= 0 || state.rect.width <= 0 || state.rect.height <= 0) return null;
  const scale = layerWidth / state.viewport.width;
  const boxWidth = state.rect.width * scale, boxHeight = state.rect.height * scale;
  const fit = Math.min(boxWidth / state.width, boxHeight / state.height);
  const width = Math.round(state.width * fit), height = Math.round(state.height * fit);
  return { x: Math.round(state.rect.x * scale + (boxWidth - width) / 2), y: Math.round(state.rect.y * scale + (boxHeight - height) / 2), width, height };
}

/** A transparent layer above the WebView. It never takes touches; the native
 * surface exists only while a gift plays and hides (keeps time) while the page
 * covers its playback box with a sheet or dialog. */
export function GiftAnimationLayer({ state, onEvent }: { state: GiftLayerState | null; onEvent: (event: GiftViewEvent) => void }) {
  const [width, setWidth] = useState(0);
  const NativeView = BinzoGiftView;
  if (!NativeView) return null;
  const frame = state ? giftFrame(state, width) : null;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {state && frame ? <NativeView pointerEvents="none" source={{ playId: state.playId, path: state.path, sha256: state.sha256, playbackRate: GIFT_PLAYBACK_RATE }}
      style={{ position: "absolute", left: frame.x, top: frame.y, width: frame.width, height: frame.height, opacity: state.hidden ? 0 : 1 }}
      onGiftEvent={event => onEvent(event.nativeEvent)} /> : null}
  </View>;
}
