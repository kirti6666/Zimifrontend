package expo.modules.binzoplaybilling

import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Google Play Billing for the Google Play build: one-time products only (coin
 * packs and the premium themes unlock). The server verifies every purchase
 * token with Google, credits it once, and consumes or acknowledges it there, so
 * this module never consumes or acknowledges anything itself.
 */
class BinzoPlayBillingModule : Module() {
  private var client: BillingClient? = null
  private var connecting = false
  private val waiting = mutableListOf<Pair<Promise, (BillingClient) -> Unit>>()
  private var purchaseInFlight: Promise? = null
  private val details = mutableMapOf<String, ProductDetails>()

  private val updates = PurchasesUpdatedListener { result, purchases ->
    val promise = synchronized(this) { purchaseInFlight.also { purchaseInFlight = null } } ?: return@PurchasesUpdatedListener
    when (result.responseCode) {
      BillingClient.BillingResponseCode.OK ->
        promise.resolve(mapOf("status" to "ok", "purchases" to (purchases ?: emptyList()).map(::purchaseMap)))
      BillingClient.BillingResponseCode.USER_CANCELED ->
        promise.resolve(mapOf("status" to "canceled", "purchases" to emptyList<Map<String, Any>>()))
      // An earlier purchase of this product is still waiting for the server.
      BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED ->
        promise.resolve(mapOf("status" to "owned", "purchases" to emptyList<Map<String, Any>>()))
      else -> promise.reject(code(result), message(result, "Google Play could not complete this purchase."), null)
    }
  }

  private fun code(result: BillingResult) = "PLAY_BILLING_${result.responseCode}"
  private fun message(result: BillingResult, fallback: String) =
    when (result.responseCode) {
      BillingClient.BillingResponseCode.BILLING_UNAVAILABLE -> "Google Play Billing is not available on this device or account."
      BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE, BillingClient.BillingResponseCode.SERVICE_DISCONNECTED,
      BillingClient.BillingResponseCode.NETWORK_ERROR -> "Couldn't reach Google Play. Check your connection and try again."
      BillingClient.BillingResponseCode.ITEM_UNAVAILABLE -> "This item isn't available on Google Play right now."
      else -> fallback
    }

  private fun purchaseMap(purchase: Purchase): Map<String, Any> = mapOf(
    "productIds" to purchase.products,
    "purchaseToken" to purchase.purchaseToken,
    "orderId" to (purchase.orderId ?: ""),
    "state" to when (purchase.purchaseState) {
      Purchase.PurchaseState.PURCHASED -> "purchased"
      Purchase.PurchaseState.PENDING -> "pending"
      else -> "unknown"
    },
    "acknowledged" to purchase.isAcknowledged,
    "accountTag" to (purchase.accountIdentifiers?.obfuscatedAccountId ?: ""),
    "quantity" to purchase.quantity,
  )

  /** Runs `block` on a connected client, connecting once for all callers. */
  private fun withClient(promise: Promise, block: (BillingClient) -> Unit) {
    val context = appContext.reactContext
    if (context == null) {
      promise.reject("PLAY_BILLING_UNAVAILABLE", "Google Play Billing is unavailable right now.", null)
      return
    }
    val start: BillingClient
    synchronized(this) {
      val current = client ?: BillingClient.newBuilder(context)
        .setListener(updates)
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .build().also { client = it }
      if (current.isReady) {
        start = current
      } else {
        waiting += promise to block
        if (connecting) return
        connecting = true
        start = current
      }
    }
    if (start.isReady && synchronized(this) { waiting.none { it.first === promise } }) {
      block(start)
      return
    }
    start.startConnection(object : BillingClientStateListener {
      override fun onBillingSetupFinished(result: BillingResult) {
        val queued = synchronized(this@BinzoPlayBillingModule) { connecting = false; waiting.toList().also { waiting.clear() } }
        for ((pending, run) in queued) {
          if (result.responseCode == BillingClient.BillingResponseCode.OK) run(start)
          else pending.reject(code(result), message(result, "Google Play Billing is unavailable on this device."), null)
        }
      }

      override fun onBillingServiceDisconnected() {
        val queued = synchronized(this@BinzoPlayBillingModule) { connecting = false; waiting.toList().also { waiting.clear() } }
        for ((pending, _) in queued) pending.reject("PLAY_BILLING_DISCONNECTED", "Couldn't reach Google Play. Please try again.", null)
      }
    })
  }

  private fun query(billing: BillingClient, ids: List<String>, promise: Promise, done: (List<ProductDetails>) -> Unit) {
    val products = ids.distinct().map {
      QueryProductDetailsParams.Product.newBuilder().setProductId(it).setProductType(BillingClient.ProductType.INAPP).build()
    }
    if (products.isEmpty()) { done(emptyList()); return }
    billing.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(products).build()) { result, found ->
      if (result.responseCode != BillingClient.BillingResponseCode.OK) {
        promise.reject(code(result), message(result, "Couldn't load prices from Google Play."), null)
        return@queryProductDetailsAsync
      }
      val list = found.productDetailsList
      synchronized(this) { for (item in list) details[item.productId] = item }
      done(list)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("BinzoPlayBilling")

    /** Localized Google Play prices for the given one-time product IDs. */
    AsyncFunction("products") { ids: List<String>, promise: Promise ->
      withClient(promise) { billing ->
        query(billing, ids, promise) { list ->
          promise.resolve(list.mapNotNull { item ->
            val offer = item.oneTimePurchaseOfferDetails ?: return@mapNotNull null
            mapOf(
              "productId" to item.productId,
              "title" to item.name,
              "formattedPrice" to offer.formattedPrice,
              "priceMicros" to offer.priceAmountMicros.toDouble(),
              "currency" to offer.priceCurrencyCode,
            )
          })
        }
      }
    }

    /** Opens the Google Play purchase sheet. The account tag ties the purchase to the signed-in account. */
    AsyncFunction("purchase") { productId: String, accountTag: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("PLAY_BILLING_NO_ACTIVITY", "Open BinzoLive and try again.", null)
        return@AsyncFunction
      }
      if (synchronized(this@BinzoPlayBillingModule) { purchaseInFlight != null }) {
        promise.reject("PLAY_BILLING_BUSY", "A Google Play purchase is already open.", null)
        return@AsyncFunction
      }
      withClient(promise) { billing ->
        val launch = { item: ProductDetails ->
          val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(item).build()))
            .setObfuscatedAccountId(accountTag)
            .build()
          val claimed = synchronized(this@BinzoPlayBillingModule) {
            if (purchaseInFlight != null) false else { purchaseInFlight = promise; true }
          }
          if (!claimed) promise.reject("PLAY_BILLING_BUSY", "A Google Play purchase is already open.", null)
          else activity.runOnUiThread {
            val result = billing.launchBillingFlow(activity, params)
            if (result.responseCode != BillingClient.BillingResponseCode.OK) {
              synchronized(this@BinzoPlayBillingModule) { if (purchaseInFlight === promise) purchaseInFlight = null }
              if (result.responseCode == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED)
                promise.resolve(mapOf("status" to "owned", "purchases" to emptyList<Map<String, Any>>()))
              else promise.reject(code(result), message(result, "Google Play could not start this purchase."), null)
            }
          }
        }
        val cached = synchronized(this@BinzoPlayBillingModule) { details[productId] }
        if (cached != null) launch(cached)
        else query(billing, listOf(productId), promise) { list ->
          val item = list.firstOrNull { it.productId == productId }
          if (item == null) promise.reject("PLAY_BILLING_ITEM_UNAVAILABLE", "This item isn't available on Google Play right now.", null)
          else launch(item)
        }
      }
    }

    /** Purchases Google Play still holds for this app: unconsumed coin packs and the premium unlock. */
    AsyncFunction("purchases") { promise: Promise ->
      withClient(promise) { billing ->
        billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build()) { result, purchases ->
          if (result.responseCode != BillingClient.BillingResponseCode.OK)
            promise.reject(code(result), message(result, "Couldn't check Google Play purchases."), null)
          else promise.resolve(purchases.map(::purchaseMap))
        }
      }
    }

    OnDestroy {
      synchronized(this@BinzoPlayBillingModule) {
        purchaseInFlight?.reject("PLAY_BILLING_CLOSED", "The purchase was interrupted.", null)
        purchaseInFlight = null
        client?.endConnection()
        client = null
      }
    }
  }
}
