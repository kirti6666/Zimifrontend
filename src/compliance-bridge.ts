import { AppState, Linking } from "react-native";
import { ApiError, errorMessage } from "./api/client";
import type { api } from "./api/endpoints";
import type { ReportReason, ReportTarget } from "./api/types";
import { PLAY_DISTRIBUTION } from "./distribution";
import { playBilling, validPlayPurchase, type PlayPurchase } from "./play-billing";

/* Google Play requirements kept out of the main bridge: Play Billing for coins
   and premium themes (Play build only), permanent account deletion, Terms
   acceptance and abuse reports. */
export type ComplianceWebMessage =
  | { type: "play.catalog.load"; data: { requestId: number } }
  | { type: "play.purchase"; data: { kind: "coins" | "premium"; packId?: string; requestId: number } }
  | { type: "account.delete"; data: { confirmed: true; requestId: number } }
  | { type: "account.terms.accept"; data: { version: string; requestId: number } }
  | { type: "report.submit"; data: { targetType: ReportTarget; targetId: string; reason: ReportReason; details?: string; requestId: number } }
  | { type: "legal.open"; data: { page: LegalPage } };

export const LEGAL_PAGES = ["terms", "privacy-policy", "child-safety", "delete-account"] as const;
export type LegalPage = typeof LEGAL_PAGES[number];

export interface PlayCatalogView {
  available: boolean; coinsAllowed: boolean; message?: string;
  coins: { packId: string; productId: string; coins: number; bonusCoins: number; name: string; price: string }[];
  premium: { productId: string; price: string } | null;
}
export type PlayResultStatus = "credited" | "already_credited" | "pending" | "canceled" | "error";
export type ComplianceAppMessage =
  | { type: "play.catalog"; data: PlayCatalogView & { requestId: number } }
  | { type: "play.purchase.result"; data: { requestId: number; status: PlayResultStatus; kind: "coins" | "premium"; coins?: number; message?: string } }
  | { type: "account.deleted"; data: { requestId: number } }
  | { type: "account.delete.error"; data: { message: string; requestId: number } }
  | { type: "account.terms.accepted"; data: { version: string; requestId: number } }
  | { type: "account.terms.error"; data: { message: string; requestId: number } }
  | { type: "report.sent"; data: { requestId: number } }
  | { type: "report.error"; data: { message: string; requestId: number } };

type ComplianceApi = Pick<typeof api, "deleteAccount" | "acceptTerms" | "report" | "playCatalog" | "settlePlayPurchase">;
interface Deps {
  api: ComplianceApi;
  emit: (message: ComplianceAppMessage) => void;
  /** Changes whenever the account, session or WebView document changes. */
  key: () => string;
  signedIn: () => boolean;
  refreshWallet: () => void;
  reloadThemes: () => void;
  logout: () => Promise<void>;
}

const unavailable = "Google Play purchases aren't available on this device. Update Google Play and try again.";

export function createComplianceBridge(deps: Deps) {
  const settling = new Map<string, Promise<"credited" | "already_credited" | "pending" | "failed">>();

  /** The server checks the token with Google, credits it once, then consumes
   * or acknowledges it. Repeating a token is safe. */
  const settle = (purchase: PlayPurchase) => {
    const token = purchase.purchaseToken;
    const existing = settling.get(token);
    if (existing) return existing;
    const work = (async () => {
      if (purchase.state !== "purchased") return "pending" as const;
      try {
        const result = await deps.api.settlePlayPurchase(purchase.productIds[0]!, token);
        if (result.status !== "pending") { if (result.kind === "premium") deps.reloadThemes(); else deps.refreshWallet(); }
        return result.status;
      } catch (error) {
        // A purchase made by another BinzoLive account on this phone stays with that account.
        if (error instanceof ApiError && ["PLAY_PURCHASE_OWNED_ELSEWHERE", "PLAY_PURCHASE_REVERTED", "PLAY_PURCHASE_CANCELED"].includes(error.code ?? "")) return "failed" as const;
        throw error;
      }
    })().finally(() => settling.delete(token));
    settling.set(token, work);
    return work;
  };

  /** Finishes purchases Google Play reported while the app was closed or offline. */
  let restoring: Promise<void> | undefined;
  const restore = () => {
    if (!PLAY_DISTRIBUTION || !playBilling || !deps.signedIn() || restoring) return restoring;
    restoring = (async () => {
      try {
        const purchases = (await playBilling.purchases()).filter(validPlayPurchase);
        for (const purchase of purchases) if (purchase.state === "purchased" && !purchase.acknowledged) await settle(purchase).catch(() => {});
      } catch { /* Google Play is unavailable; the next start or resume retries. */ }
    })().finally(() => { restoring = undefined; });
    return restoring;
  };
  const appState = PLAY_DISTRIBUTION ? AppState.addEventListener("change", next => { if (next === "active") void restore(); }) : undefined;

  async function loadCatalog(requestId: number) {
    const key = deps.key();
    const reply = (data: PlayCatalogView) => { if (deps.key() === key) deps.emit({ type: "play.catalog", data: { ...data, requestId } }); };
    if (!PLAY_DISTRIBUTION || !playBilling) { reply({ available: false, coinsAllowed: false, coins: [], premium: null, message: unavailable }); return; }
    try {
      const catalog = await deps.api.playCatalog();
      if (!catalog.enabled) { reply({ available: false, coinsAllowed: false, coins: [], premium: null, message: "Purchases are temporarily unavailable. Please try again later." }); return; }
      const ids = [...catalog.coinProducts.map(item => item.productId), ...(catalog.premiumProductId ? [catalog.premiumProductId] : [])];
      const prices = new Map((await playBilling.products(ids)).map(item => [item.productId, item.formattedPrice]));
      reply({
        available: true, coinsAllowed: catalog.coinsAllowed,
        coins: catalog.coinProducts.filter(item => prices.has(item.productId)).map(item => ({ ...item, price: prices.get(item.productId)! })),
        premium: prices.has(catalog.premiumProductId) ? { productId: catalog.premiumProductId, price: prices.get(catalog.premiumProductId)! } : null,
      });
      void restore();
    } catch (error) {
      reply({ available: false, coinsAllowed: false, coins: [], premium: null, message: errorMessage(error) });
    }
  }

  async function purchase(data: { kind: "coins" | "premium"; packId?: string; requestId: number }) {
    const key = deps.key(), { kind, requestId } = data;
    const reply = (status: PlayResultStatus, extra: { coins?: number; message?: string } = {}) => {
      if (deps.key() === key) deps.emit({ type: "play.purchase.result", data: { requestId, status, kind, ...extra } });
    };
    if (!PLAY_DISTRIBUTION || !playBilling) { reply("error", { message: unavailable }); return; }
    try {
      // A fresh catalog carries the account tag Google Play stores with the purchase.
      const catalog = await deps.api.playCatalog();
      const productId = kind === "premium" ? catalog.premiumProductId : catalog.coinProducts.find(item => item.packId === data.packId)?.productId;
      if (!catalog.enabled || !catalog.accountTag || !productId) { reply("error", { message: "This item isn't available right now. Please refresh and try again." }); return; }
      if (kind === "coins" && !catalog.coinsAllowed) { reply("error", { message: "Coins are available for member accounts." }); return; }
      const result = await playBilling.purchase(productId, catalog.accountTag);
      if (result.status === "canceled") { reply("canceled"); return; }
      if (result.status === "owned") {
        // An earlier purchase is still waiting for the server: finish it now.
        await restore();
        reply("already_credited");
        return;
      }
      const mine = result.purchases.filter(validPlayPurchase).filter(item => item.productIds[0] === productId);
      if (!mine.length) { reply("error", { message: "Google Play didn't return this purchase. If you were charged, it will be added automatically." }); return; }
      if (mine.every(item => item.state === "pending")) { reply("pending"); return; }
      let coins = 0, status: PlayResultStatus = "already_credited";
      for (const item of mine) {
        const settled = await settle(item);
        if (settled === "credited") status = "credited";
        else if (settled === "pending" && status !== "credited") status = "pending";
        else if (settled === "failed") { reply("error", { message: "This Google Play purchase belongs to another account." }); return; }
        if (settled === "credited" || settled === "already_credited")
          coins += kind === "coins" ? catalog.coinProducts.find(product => product.productId === productId)?.coins ?? 0 : 0;
      }
      reply(status, kind === "coins" ? { coins } : {});
    } catch (error) {
      // A paid purchase that could not be confirmed yet is retried on the next start.
      reply("error", { message: errorMessage(error) });
    }
  }

  async function handle(msg: ComplianceWebMessage): Promise<void> {
    const key = deps.key(), current = () => deps.key() === key;
    switch (msg.type) {
      case "play.catalog.load": return loadCatalog(msg.data.requestId);
      // Fixed public pages only; the WebView never opens arbitrary addresses.
      case "legal.open": await Linking.openURL(`https://binzolive.com/${msg.data.page}`); return;
      case "play.purchase": return purchase(msg.data);
      case "account.delete": {
        try {
          await deps.api.deleteAccount();
          if (!current()) return;
          deps.emit({ type: "account.deleted", data: { requestId: msg.data.requestId } });
          await deps.logout();
        } catch (error) {
          if (current()) deps.emit({ type: "account.delete.error", data: { message: errorMessage(error), requestId: msg.data.requestId } });
        }
        return;
      }
      case "account.terms.accept": {
        try {
          await deps.api.acceptTerms(msg.data.version);
          if (current()) deps.emit({ type: "account.terms.accepted", data: { version: msg.data.version, requestId: msg.data.requestId } });
        } catch (error) {
          if (current()) deps.emit({ type: "account.terms.error", data: { message: errorMessage(error), requestId: msg.data.requestId } });
        }
        return;
      }
      case "report.submit": {
        const { requestId, ...input } = msg.data;
        try {
          await deps.api.report(input);
          if (current()) deps.emit({ type: "report.sent", data: { requestId } });
        } catch (error) {
          if (current()) deps.emit({ type: "report.error", data: { message: errorMessage(error), requestId } });
        }
        return;
      }
    }
  }

  return {
    handle,
    /** Called once a signed-in session is ready. */
    sessionStarted: () => { void restore(); },
    close: () => { appState?.remove(); },
  };
}
