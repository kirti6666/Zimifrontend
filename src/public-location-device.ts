import { Alert, AppState, PermissionsAndroid, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import type * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import { queuePermissionRequest } from "./permission-requests";
import type { LocationRead } from "./public-location";
import type { PublicLocation } from "./api/types";

const STORAGE = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const keyFor = (userId: string) => `zimi.public-location.v1.${userId}`;
const unavailable: LocationRead = { status: "unavailable" };
const denied: LocationRead = { status: "denied" };
type LocationApi = typeof import("expo-location");
let locationApi: LocationApi | undefined;
function loadLocation(): LocationApi | null {
  if (locationApi) return locationApi;
  // Reloading Metro cannot add native code to an installed APK. Do not evaluate
  // expo-location (which requires ExpoLocation at import time) on older binaries.
  try {
    if (!requireOptionalNativeModule("ExpoLocation")) return null;
    locationApi = require("expo-location") as LocationApi;
    return locationApi;
  } catch { return null; }
}
const text = (value: unknown) => typeof value === "string" && value.trim().length <= 100 &&
  !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : "";

export function cityFromAddress(address: Location.LocationGeocodedAddress): PublicLocation | null {
  // Never substitute district, street, postcode, region or an inferred phone country.
  const city = text(address.city), iso = text(address.isoCountryCode).toUpperCase();
  let country = text(address.country);
  // Keep public country names compatible with the existing country chips even
  // when the device geocoder returns a name in the phone's local language.
  if (country && /^[A-Z]{2}$/.test(iso)) {
    try { country = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }).of(iso) || country; }
    catch { /* Older runtimes retain the geocoder's public country label. */ }
  }
  return city && country ? { city, country } : null;
}

function confirmSharing(current: () => boolean): Promise<boolean> {
  return new Promise(resolve => {
    if (!current()) { resolve(false); return; }
    Alert.alert("Share your city?", "BinzoLive can automatically show your city and country on your profile and in chats. Your exact address and GPS coordinates are not shared.", [
      { text: "Not now", style: "cancel", onPress: () => resolve(false) },
      { text: "Share city", onPress: () => resolve(current()) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

async function permission(location: LocationApi, requested: boolean, current: () => boolean): Promise<boolean> {
  if (Platform.OS === "android") {
    const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
    if (await PermissionsAndroid.check(coarse)) return true;
    if (!requested || !current()) return false;
    return await PermissionsAndroid.request(coarse) === PermissionsAndroid.RESULTS.GRANTED;
  }
  let access = await location.getForegroundPermissionsAsync();
  if (!access.granted && requested && access.canAskAgain && current()) access = await location.requestForegroundPermissionsAsync();
  return access.granted;
}

/** A single bounded foreground sample; leaving the app releases its subscription. */
function position(location: LocationApi, current: () => boolean): Promise<Location.LocationObject | null> {
  return new Promise(resolve => {
    let done = false, subscription: Location.LocationSubscription | undefined;
    const finish = (value: Location.LocationObject | null) => {
      if (done) return;
      done = true; clearTimeout(timer); activity.remove(); subscription?.remove(); resolve(value);
    };
    const activity = AppState.addEventListener("change", state => { if (state !== "active") finish(null); });
    const timer = setTimeout(() => finish(null), 15000);
    if (!current()) { finish(null); return; }
    void location.watchPositionAsync({ accuracy: location.Accuracy.Low, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: false },
      sample => finish(current() ? sample : null), () => finish(null)).then(value => {
      if (done || !current()) { value.remove(); finish(null); } else subscription = value;
    }, () => finish(null));
  });
}

export async function readDeviceCity(userId: string, requested: boolean, current: () => boolean): Promise<LocationRead> {
  if (!["android", "ios"].includes(Platform.OS) || !current()) return unavailable;
  const locationApi = loadLocation();
  if (!locationApi) return unavailable;
  try {
    const allowed = await queuePermissionRequest(async () => {
      if (!current()) return false;
      let consent = await SecureStore.getItemAsync(keyFor(userId), STORAGE);
      if (!current()) return false;
      let askPermission = requested;
      if (consent !== "yes") {
        if (consent === "no" && !requested) return false;
        const accepted = await confirmSharing(current);
        if (!current()) return false;
        await SecureStore.setItemAsync(keyFor(userId), accepted ? "yes" : "no", STORAGE);
        if (!accepted) return false;
        consent = "yes"; askPermission = true;
      }
      return current() && await permission(locationApi, askPermission, current);
    });
    if (!current()) return unavailable;
    if (!allowed) return denied;
    if (!await locationApi.hasServicesEnabledAsync() || !current()) return unavailable;
    const sample = await position(locationApi, current);
    if (!sample || !current()) return unavailable;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const addresses = await Promise.race([
      locationApi.reverseGeocodeAsync({ latitude: sample.coords.latitude, longitude: sample.coords.longitude }),
      new Promise<null>(resolve => { timeout = setTimeout(() => resolve(null), 10000); }),
    ]).finally(() => clearTimeout(timeout));
    if (!current()) return unavailable;
    const location = addresses?.map(cityFromAddress).find(value => value !== null);
    return location ? { status: "found", location } : unavailable;
  } catch { return unavailable; }
}
