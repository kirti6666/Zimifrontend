package com.binzolive.giftwebcachesmoke;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;

/** Checks the native shell's exact loadDataWithBaseURL origin. All stored
 * bytes and WebView state belong to this isolated, disposable test package. */
public final class GiftWebCacheSmoke extends Instrumentation {
  private Bundle arguments;
  private static final String ORIGIN = "https://aurora.localhost/";
  private static final String CACHE = "binzo-gift-web-cache-smoke-v1";
  private static final String KEY = "https://gift-cache-fixture.invalid/rose.webp?v=1";
  private static final String BYTES = "[0,1,2,127,128,254,255]";

  @Override public void onCreate(Bundle arguments) { super.onCreate(arguments); this.arguments = arguments; start(); }

  public static final class Bridge {
    final CountDownLatch done = new CountDownLatch(1);
    volatile String result;
    @JavascriptInterface public void report(String text) { result = text; done.countDown(); }
  }

  private JSONObject page(boolean write) throws Exception {
    Bridge bridge = new Bridge();
    AtomicReference<WebView> current = new AtomicReference<>();
    String script = "(async function(){try{"
      + "var info={origin:location.origin,protocol:location.protocol,secure:isSecureContext,cacheStorage:typeof caches==='object'};"
      + "if(!info.secure||!info.cacheStorage)throw new Error('Secure CacheStorage unavailable: '+JSON.stringify(info));"
      + "var cache=await caches.open('" + CACHE + "');"
      + (write ? "localStorage.setItem('gift-cache-smoke','saved');await cache.put('" + KEY + "',new Response(new Blob([new Uint8Array(" + BYTES + ")],{type:'image/webp'}),{headers:{'Content-Type':'image/webp'}}));" : "")
      + "info.marker=localStorage.getItem('gift-cache-smoke');info.caches=await caches.keys();"
      + "var response=await cache.match('" + KEY + "');if(!response)throw new Error('Stored response missing: '+JSON.stringify(info));"
      + "info.bytes=Array.from(new Uint8Array(await response.arrayBuffer()));info.contentType=response.headers.get('Content-Type');"
      + "GiftSmoke.report(JSON.stringify(info));"
      + "}catch(error){GiftSmoke.report(JSON.stringify({error:String(error)}));}})();";
    try {
      runOnMainSync(() -> {
        WebView view = new WebView(getTargetContext());
        current.set(view);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowFileAccessFromFileURLs(false);
        view.getSettings().setAllowUniversalAccessFromFileURLs(false);
        view.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.addJavascriptInterface(bridge, "GiftSmoke");
        view.setWebViewClient(new WebViewClient() {
          @Override public void onPageFinished(WebView webView, String url) { webView.evaluateJavascript(script, null); }
        });
        view.loadDataWithBaseURL(ORIGIN, "<!doctype html><html><body>Gift cache test</body></html>", "text/html", "UTF-8", null);
      });
      if (!bridge.done.await(30, TimeUnit.SECONDS)) throw new AssertionError("WebView CacheStorage operation timed out");
      // CacheStorage writes its index asynchronously. An immediate process kill
      // after put() resolves can lose a just-created cache on this WebView.
      // Give the engine its observed commit window; this test proves retained
      // data across a restart, not crash-durable writes at every instant.
      if (write) Thread.sleep(3000);
      JSONObject result = new JSONObject(bridge.result);
      if (result.has("error")) throw new AssertionError(result.getString("error"));
      if (!result.getBoolean("secure") || !"https:".equals(result.getString("protocol"))) throw new AssertionError("Unexpected security context: " + result);
      if (!"https://aurora.localhost".equals(result.getString("origin"))) throw new AssertionError("Unexpected origin: " + result);
      if (!BYTES.equals(result.getJSONArray("bytes").toString())) throw new AssertionError("Cached bytes changed: " + result);
      if (!"image/webp".equals(result.getString("contentType"))) throw new AssertionError("Cached MIME type changed: " + result);
      return result;
    } finally {
      runOnMainSync(() -> {
        WebView view = current.get();
        if (view != null) { view.stopLoading(); view.removeJavascriptInterface("GiftSmoke"); view.destroy(); }
      });
    }
  }

  @Override public void onStart() {
    Bundle result = new Bundle();
    try {
      boolean resume = arguments != null && "resume".equals(arguments.getString("phase"));
      page(!resume);
      JSONObject recreated = page(false);
      result.putString("stream", "PASS gift WebView cache " + (resume ? "process restart" : "initial write")
        + ": " + recreated + "; commitWaitMs=3000; WebView="
        + (Build.VERSION.SDK_INT >= 26 ? WebView.getCurrentWebViewPackage().versionName : "unknown") + "\n");
      finish(Activity.RESULT_OK, result);
    } catch (Throwable error) {
      result.putString("stream", "FAIL gift WebView cache: " + error + "\n");
      finish(Activity.RESULT_CANCELED, result);
    }
  }
}
