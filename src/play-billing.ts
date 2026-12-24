import { requireOptionalNativeModule } from "expo";
import { PLAY_DISTRIBUTION } from "./distribution";

export interface PlayProduct { productId: string; title: string; formattedPrice: string; priceMicros: number; currency: string }
export interface PlayPurchase {
  productIds: string[]; purchaseToken: string; orderId: string; state: "purchased" | "pending" | "unknown";
  acknowledged: boolean; accountTag: string; quantity: number;
}
interface NativeBilling {
  products(ids: string[]): Promise<PlayProduct[]>;
  purchase(productId: string, accountTag: string): Promise<{ status: "ok" | "canceled" | "owned"; purchases: PlayPurchase[] }>;
  purchases(): Promise<PlayPurchase[]>;
}

/* Present only in the Google Play build. The direct APK keeps PayPlus. */
export const playBilling: NativeBilling | null = PLAY_DISTRIBUTION ? requireOptionalNativeModule<NativeBilling>("BinzoPlayBilling") : null;

const productId = (value: unknown) => typeof value === "string" && /^[a-z0-9][a-z0-9._]{0,138}$/.test(value);
export function validPlayPurchase(value: unknown): value is PlayPurchase {
  const p = value as PlayPurchase;
  return !!p && Array.isArray(p.productIds) && p.productIds.length === 1 && productId(p.productIds[0]) &&
    typeof p.purchaseToken === "string" && p.purchaseToken.length >= 10 && p.purchaseToken.length <= 4096 &&
    ["purchased", "pending", "unknown"].includes(p.state);
}
