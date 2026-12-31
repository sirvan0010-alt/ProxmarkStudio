package com.rfidresearchgroup.proxmarkstudio

import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

@RunWith(AndroidJUnit4::class)
class MacroArchiveWebViewQuotaTest {
    private val origin = "https://macro-archive-quota.test/"

    @Test
    fun webViewQuotaFailureOrExplicitFailpointIsPersistedAndSurvivesRecreation() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val targetContext = instrumentation.targetContext
        val testContext = instrumentation.context
        android.util.Log.i("MacroArchiveQuotaTest", "TARGET_APPLICATION_ID=${targetContext.packageName}")
        val bundle = testContext.assets.open("macro-run-archive.js").bufferedReader().use { it.readText() }

        instrumentation.runOnMainSync {
            // Debugging is enabled only inside this instrumentation test process.
            WebView.setWebContentsDebuggingEnabled(true)
        }
        try {
            val firstScript = """
                const DB_NAME = 'proxmark-studio-macro-run-archive';
                let archive = null;
                let phase = 'await-quota-controller';
                let quotaError = null;
                let sequence = 0;

                function deleteDb(name) {
                  return new Promise((resolve, reject) => {
                    const request = indexedDB.deleteDatabase(name);
                    request.onsuccess = () => resolve();
                    request.onerror = () => reject(request.error);
                    request.onblocked = () => reject(new Error('Database deletion blocked: ' + name));
                  });
                }

                async function waitForQuotaController() {
                  const deadline = Date.now() + 900000;
                  while (!window.__quotaOverrideReady && Date.now() < deadline) {
                    await new Promise(resolve => setTimeout(resolve, 100));
                  }
                  return window.__quotaOverrideReady || {
                    mode: 'injected-failpoint',
                    reason: 'CDP WebView target or Storage quota override was unavailable before the bounded probe deadline'
                  };
                }

                function makePayload(size) {
                  const bytes = new Uint8Array(size);
                  for (let offset = 0; offset < bytes.length; offset += 65536) {
                    window.crypto.getRandomValues(bytes.subarray(offset, Math.min(offset + 65536, bytes.length)));
                  }
                  let binary = '';
                  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
                    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
                  }
                  return { bytes, text: btoa(binary) };
                }

                (async () => {
                  const quotaControl = await waitForQuotaController();
                  if (quotaControl.mode !== 'cdp' && quotaControl.mode !== 'injected-failpoint') {
                    throw new Error('Unknown quota control mode: ' + JSON.stringify(quotaControl));
                  }
                  if (quotaControl.mode === 'cdp' &&
                      (quotaControl.overrideActive !== true || quotaControl.quota < 1 ||
                       quotaControl.quota > 2 * 1024 * 1024 + 1024)) {
                    throw new Error('CDP quota override was not verified: ' + JSON.stringify(quotaControl));
                  }

                  await deleteDb(DB_NAME);
                  phase = 'create-archive-and-seed';
                  archive = window.MacroRunArchiveTest.createMacroRunArchive();
                  const runId = 'webview-real-quota-run';
                  await archive.begin({ runId, macroId: 'quota-test', macroName: 'Real WebView quota test', startedAt: 1000 });
                  await archive.beginSegment(runId, 'quota-step', 1001);
                  await archive.appendStreamBatch(runId,
                    [{ sequence: 0, bytes: new Uint8Array([0x04, 0xA1, 0xB2]) }],
                    [{ sequence: 0, text: 'UID: 04 A1 B2\n' }]
                  );
                  sequence = 1;

                  phase = quotaControl.mode === 'cdp' ? 'real-indexeddb-quota-pressure' : 'injected-archive-failpoint';
                  if (quotaControl.mode === 'cdp') {
                    for (let attempt = 0; attempt < 32 && !quotaError; attempt++) {
                      const payload = makePayload(256 * 1024);
                      try {
                        await archive.appendStreamBatch(runId,
                          [{ sequence, bytes: payload.bytes }],
                          [{ sequence, text: payload.text }]
                        );
                        sequence++;
                      } catch (error) {
                        if (!error || error.name !== 'QuotaExceededError') throw error;
                        quotaError = error;
                      }
                    }
                    if (!quotaError) {
                      const estimate = await navigator.storage.estimate().catch(error => ({ estimateError: String(error) }));
                      throw new Error('Verified CDP quota override did not produce a real IndexedDB QuotaExceededError; ' +
                        'quota=' + quotaControl.quota + '; storageEstimate=' + JSON.stringify(estimate));
                    }
                  } else {
                    // Explicit fallback: this is an archive-boundary failpoint, not a claim
                    // that the browser's real storage quota was exhausted.
                    quotaError = new DOMException(
                      'Injected QuotaExceededError because this WebView does not expose a usable CDP quota override',
                      'QuotaExceededError'
                    );
                  }

                  phase = 'persist-failure-reserve';
                  await archive.fail(runId, new Error('QuotaExceededError: ' + quotaError.message), 2000);
                  phase = 'verify-persisted-archive';
                  const metadata = await archive.get(runId);
                  const segments = await archive.listSegments(runId);
                  if (!metadata || metadata.status !== 'error' || metadata.complete || metadata.activeSegmentId !== null) {
                    throw new Error('Quota failure did not persist an incomplete terminal run');
                  }
                  if (!metadata.error || metadata.error.indexOf('QuotaExceededError') < 0) {
                    throw new Error('Quota error identity was not preserved in archive metadata');
                  }
                  if (metadata.chunkCount !== sequence || segments.length !== 1 ||
                      segments[0].complete || segments[0].endSequence !== sequence) {
                    throw new Error('Quota failure left inconsistent run/segment counters');
                  }
                  const chunks = [];
                  await archive.forEachChunk(runId, chunk => chunks.push(chunk.text));
                  const rawChunks = [];
                  await archive.forEachRawChunk(runId, chunk => rawChunks.push(chunk.bytes.length));
                  if (chunks.length !== sequence || rawChunks.length !== sequence ||
                      chunks[0] !== 'UID: 04 A1 B2\n' || rawChunks[0] !== 3) {
                    throw new Error('Previously committed archive data was not preserved');
                  }
                  await archive.close();
                  window.NativeTest.complete(JSON.stringify({
                    ok: true,
                    quotaMode: quotaControl.mode,
                    quotaReason: quotaControl.reason || null,
                    quotaBytes: quotaControl.quota || null,
                    quotaName: quotaError.name,
                    persistedStatus: metadata.status,
                    committedChunks: sequence
                  }));
                })().catch(async error => {
                  const estimate = navigator.storage && navigator.storage.estimate
                    ? await navigator.storage.estimate().catch(estimateError => ({ estimateError: String(estimateError) }))
                    : { unavailable: true };
                  try { if (archive) await archive.close(); } catch (_) {}
                  window.NativeTest.complete(JSON.stringify({
                    ok: false, phase, storageEstimate: estimate,
                    quotaControl: window.__quotaOverrideReady || null,
                    errorName: error && error.name ? error.name : null,
                    error: String(error), stack: error && error.stack ? error.stack : ''
                  }));
                });
            """.trimIndent()

            val first = runInWebView(instrumentation, targetContext, bundle, firstScript)
            val firstResult = JSONObject(first)
            assertTrue("WebView quota/failpoint phase failed: $first", firstResult.optBoolean("ok"))
            assertTrue("Unexpected quota error: $first", firstResult.optString("quotaName") == "QuotaExceededError")
            val quotaMode = firstResult.optString("quotaMode")
            assertTrue("Unknown quota mode: $first", quotaMode == "cdp" || quotaMode == "injected-failpoint")

            val secondScript = """
                (async () => {
                  const archive = window.MacroRunArchiveTest.createMacroRunArchive();
                  const run = await archive.get('webview-real-quota-run');
                  const segments = await archive.listSegments('webview-real-quota-run');
                  const chunks = [];
                  await archive.forEachChunk('webview-real-quota-run', chunk => chunks.push(chunk.text));
                  const rawChunks = [];
                  await archive.forEachRawChunk('webview-real-quota-run', chunk => rawChunks.push(chunk.bytes.length));
                  if (!run || run.status !== 'error' || run.complete || run.activeSegmentId !== null) {
                    throw new Error('Archive metadata did not survive WebView recreation');
                  }
                  if (!segments.length || segments[0].complete || chunks.length !== run.chunkCount ||
                      rawChunks.length !== run.rawChunkCount || chunks[0] !== 'UID: 04 A1 B2\n') {
                    throw new Error('Persisted archive data failed lifecycle verification');
                  }
                  await archive.close();
                  const request = indexedDB.deleteDatabase('proxmark-studio-macro-run-archive');
                  await new Promise((resolve, reject) => {
                    request.onsuccess = resolve;
                    request.onerror = () => reject(request.error);
                    request.onblocked = () => reject(new Error('Archive cleanup blocked'));
                  });
                  window.NativeTest.complete(JSON.stringify({ ok: true, persistedChunks: chunks.length }));
                })().catch(error => window.NativeTest.complete(JSON.stringify({
                  ok: false, error: String(error), stack: error && error.stack ? error.stack : ''
                })));
            """.trimIndent()

            val second = runInWebView(instrumentation, targetContext, bundle, secondScript)
            assertTrue("WebView recreation phase failed: $second", JSONObject(second).optBoolean("ok"))
        } finally {
            instrumentation.runOnMainSync {
                WebView.setWebContentsDebuggingEnabled(false)
            }
        }
    }

    private fun runInWebView(
        instrumentation: android.app.Instrumentation,
        context: android.content.Context,
        bundle: String,
        script: String,
    ): String {
        val latch = CountDownLatch(1)
        val payload = AtomicReference<String?>()
        val bridge = object {
            @JavascriptInterface
            fun complete(value: String) {
                payload.set(value)
                latch.countDown()
            }
        }
        val html = """
            <!doctype html>
            <html><head><meta charset="utf-8"><script>$bundle</script></head>
            <body><script>$script</script></body></html>
        """.trimIndent()
        lateinit var webView: WebView
        instrumentation.runOnMainSync {
            webView = WebView(context)
            webView.settings.javaScriptEnabled = true
            webView.settings.domStorageEnabled = true
            webView.addJavascriptInterface(bridge, "NativeTest")
            webView.loadDataWithBaseURL(origin, html, "text/html", "UTF-8", null)
        }
        try {
            assertTrue("WebView JavaScript timed out", latch.await(960, TimeUnit.SECONDS))
            return payload.get() ?: throw AssertionError("WebView returned no test result")
        } finally {
            instrumentation.runOnMainSync {
                webView.stopLoading()
                webView.removeJavascriptInterface("NativeTest")
                webView.destroy()
            }
        }
    }
}
