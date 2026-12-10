import type { GiftDeviceCapabilities } from "../../modules/binzo-gift-player";
import type { GiftAnimation, GiftAnimationVariant, VapQuality } from "./protocol";

export type GiftDeviceClass = "low" | "standard" | "high";

/* ActivityManager reports total RAM below the advertised size (a "4 GB" phone
   reports about 3.6 GB), so the limits sit under the nominal 3 GB and 6 GB. */
const LOW_RAM_MB = 2800;
const HIGH_RAM_MB = 5200;
const HIGH_SCREEN_LONG_SIDE = 2000;

/** Device class from what Android reports: RAM, low-RAM flag, cores and screen. */
export function giftDeviceClass(device: GiftDeviceCapabilities | null): GiftDeviceClass {
  if (!device || !device.hardwareAvc) return "low";
  if (device.lowRam || device.totalRamMb < LOW_RAM_MB || device.cores <= 4 || device.sdk < 26) return "low";
  const longSide = Math.max(device.screenWidth, device.screenHeight);
  return device.totalRamMb >= HIGH_RAM_MB && device.cores >= 8 && longSide >= HIGH_SCREEN_LONG_SIDE ? "high" : "standard";
}

const ORDER: Record<GiftDeviceClass, VapQuality[]> = {
  // 1080p animations only outside calls: a call already keeps the hardware
  // decoder and GPU busy with the other person's video.
  high: ["high", "standard", "low"],
  standard: ["standard", "low", "high"],
  low: ["low", "standard", "high"],
};

export type VariantChoice = {
  inCall: boolean;
  /** Steps down one quality after this session showed dropped frames or decoder failures. */
  downgrade: number;
  supported: (variant: GiftAnimationVariant) => boolean;
};

/** The variant this device should play, or null when no hardware decoder can. */
export function chooseGiftVariant(animation: GiftAnimation, deviceClass: GiftDeviceClass, choice: VariantChoice): GiftAnimationVariant | null {
  let order = ORDER[deviceClass];
  if (choice.inCall && deviceClass === "high") order = ORDER.standard;
  for (let step = 0; step < choice.downgrade && order !== ORDER.low; step++) order = order === ORDER.high ? ORDER.standard : ORDER.low;
  for (const quality of order) {
    const variant = animation.variants.find(item => item.quality === quality);
    if (variant && choice.supported(variant)) return variant;
  }
  return null;
}
