/* Set at build time. `npm run build:play` sets EXPO_PUBLIC_DISTRIBUTION=play
   for the Google Play app bundle: Google Play updates it, and it sells coins
   and premium themes only through Google Play Billing. Every other build is
   the directly installed APK with its own updater and PayPlus checkout. */
function buildDistribution(): string | undefined {
  /* Keep the exact member expression: the bundler replaces it with the value. */
  try { return process.env.EXPO_PUBLIC_DISTRIBUTION; } catch { return undefined; }
}
export const PLAY_DISTRIBUTION = buildDistribution() === "play";
export const PLAY_STORE_URL = "market://details?id=com.aurora.liveapp";
export const PLAY_STORE_WEB_URL = "https://play.google.com/store/apps/details?id=com.aurora.liveapp";
/* The current Terms of Service and Community Guidelines version (website /terms). */
export const TERMS_VERSION = "2026-12-24";
