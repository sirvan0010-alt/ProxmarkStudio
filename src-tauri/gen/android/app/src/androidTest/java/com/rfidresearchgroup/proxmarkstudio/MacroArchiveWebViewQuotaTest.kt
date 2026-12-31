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
    fun webViewQuotaFailureAndLargeArchiveExportImportRoundTripSurvivesRecreation() {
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
                  const deleteDb = () => new Promise((resolve, reject) => {
                    const request = indexedDB.deleteDatabase('proxmark-studio-macro-run-archive');
                    request.onsuccess = resolve;
                    request.onerror = () => reject(request.error);
                    request.onblocked = () => reject(new Error('Archive cleanup blocked'));
                  });
                  await deleteDb();

                  // Exercise the production exportBundle/importBundle path in a real Android WebView.
                  // 512 x 16 KiB raw chunks plus 512 x 16 KiB text chunks = 16 MiB of payload.
                  const largeArchive = window.MacroRunArchiveTest.createMacroRunArchive();
                  const largeRunId = 'android-large-export-import-roundtrip';
                  const chunkSize = 16 * 1024;
                  const chunkCount = 512;
                  let expectedTextHash = 2166136261;
                  let expectedRawHash = 2166136261;
                  let expectedTextChars = 0;
                  const updateHash = (hash, value) => Math.imul(hash ^ value, 16777619) >>> 0;
                  await largeArchive.begin({ runId: largeRunId, macroId: 'android-large-test',
                    macroName: 'Android large archive export/import', startedAt: 4000 });
                  await largeArchive.beginSegment(largeRunId, 'large-stream', 4001);
                  for (let base = 0; base < chunkCount; base += 8) {
                    const rawBatch = [];
                    const textBatch = [];
                    for (let index = base; index < Math.min(base + 8, chunkCount); index++) {
                      const bytes = new Uint8Array(chunkSize);
                      for (let offset = 0; offset < chunkSize; offset++) {
                        const value = (index * 31 + offset * 17) & 0xff;
                        bytes[offset] = value;
                        expectedRawHash = updateHash(expectedRawHash, value);
                      }
                      const text = String.fromCharCode(65 + (index % 26)).repeat(chunkSize);
                      for (let offset = 0; offset < text.length; offset++) {
                        expectedTextHash = updateHash(expectedTextHash, text.charCodeAt(offset));
                      }
                      expectedTextChars += text.length;
                      rawBatch.push({ sequence: index, bytes, capturedAt: 5000 + index });
                      textBatch.push({ sequence: index, text, capturedAt: 5000 + index });
                    }
                    await largeArchive.appendStreamBatch(largeRunId, rawBatch, textBatch);
                  }
                  await largeArchive.finishSegment(largeRunId, 'large-stream', 6000);
                  await largeArchive.finish(largeRunId, 'success', expectedTextChars, 6001);
                  const sourceMetadata = await largeArchive.get(largeRunId);
                  if (!sourceMetadata || sourceMetadata.chunkCount !== chunkCount ||
                      sourceMetadata.rawChunkCount !== chunkCount ||
                      sourceMetadata.outputBytes !== chunkCount * chunkSize ||
                      sourceMetadata.outputChars !== expectedTextChars) {
                    throw new Error('Large archive source metadata is inconsistent: ' + JSON.stringify(sourceMetadata));
                  }
                  const exportedBlob = await largeArchive.exportBundle(largeRunId, 7000);
                  if (exportedBlob.type.indexOf('application/json') !== 0 || exportedBlob.size < 18 * 1024 * 1024) {
                    throw new Error('Large archive export is unexpectedly small or has wrong MIME type: ' +
                      JSON.stringify({ type: exportedBlob.type, size: exportedBlob.size }));
                  }
                  const exportedText = await exportedBlob.text();
                  if (exportedText.length < exportedBlob.size / 2 ||
                      !exportedText.includes('android-large-export-import-roundtrip')) {
                    throw new Error('Large archive export Blob could not be read completely');
                  }
                  await largeArchive.close();
                  await deleteDb();

                  const restoredArchive = window.MacroRunArchiveTest.createMacroRunArchive();
                  const importedRunId = await restoredArchive.importBundle(exportedText);
                  if (importedRunId !== largeRunId) throw new Error('Large archive import returned a different run ID');
                  const restoredMetadata = await restoredArchive.get(largeRunId);
                  const restoredSegments = await restoredArchive.listSegments(largeRunId);
                  let restoredTextHash = 2166136261;
                  let restoredRawHash = 2166136261;
                  let restoredTextChars = 0;
                  let restoredTextChunks = 0;
                  let restoredRawBytes = 0;
                  let restoredRawChunks = 0;
                  await restoredArchive.forEachChunk(largeRunId, chunk => {
                    if (chunk.sequence !== restoredTextChunks) throw new Error('Imported text sequence gap');
                    for (let offset = 0; offset < chunk.text.length; offset++) {
                      restoredTextHash = updateHash(restoredTextHash, chunk.text.charCodeAt(offset));
                    }
                    restoredTextChars += chunk.text.length;
                    restoredTextChunks++;
                  });
                  await restoredArchive.forEachRawChunk(largeRunId, chunk => {
                    if (chunk.sequence !== restoredRawChunks) throw new Error('Imported raw sequence gap');
                    for (const value of chunk.bytes) restoredRawHash = updateHash(restoredRawHash, value);
                    restoredRawBytes += chunk.bytes.byteLength;
                    restoredRawChunks++;
                  });
                  if (!restoredMetadata || restoredMetadata.status !== 'success' || !restoredMetadata.complete ||
                      restoredMetadata.chunkCount !== chunkCount || restoredMetadata.rawChunkCount !== chunkCount ||
                      restoredMetadata.outputChars !== expectedTextChars || restoredMetadata.outputBytes !== chunkCount * chunkSize ||
                      restoredSegments.length !== 1 || !restoredSegments[0].complete ||
                      restoredTextChunks !== chunkCount || restoredRawChunks !== chunkCount ||
                      restoredTextChars !== expectedTextChars || restoredRawBytes !== chunkCount * chunkSize ||
                      restoredTextHash !== expectedTextHash || restoredRawHash !== expectedRawHash) {
                    throw new Error('Large archive export/import integrity mismatch: ' + JSON.stringify({
                      metadata: restoredMetadata, segments: restoredSegments.length,
                      textChunks: restoredTextChunks, rawChunks: restoredRawChunks,
                      textChars: restoredTextChars, rawBytes: restoredRawBytes,
                      expectedTextHash, restoredTextHash, expectedRawHash, restoredRawHash
                    }));
                  }
                  await restoredArchive.close();
                  await deleteDb();
                  window.NativeTest.complete(JSON.stringify({
                    ok: true, persistedChunks: chunks.length,
                    largeExportBytes: exportedBlob.size, largeRawBytes: restoredRawBytes,
                    largeTextChars: restoredTextChars, largeRawChunks: restoredRawChunks,
                    largeTextChunks: restoredTextChunks, rawHash: restoredRawHash, textHash: restoredTextHash
                  }));
                })().catch(error => window.NativeTest.complete(JSON.stringify({
                  ok: false, error: String(error), stack: error && error.stack ? error.stack : ''
                })));
            """.trimIndent()

            val second = runInWebView(instrumentation, targetContext, bundle, secondScript)
            val secondResult = JSONObject(second)
            assertTrue("WebView recreation/large export-import phase failed: $second", secondResult.optBoolean("ok"))
            assertTrue("Large Android export was not exercised: $second",
                secondResult.optLong("largeExportBytes") >= 18L * 1024 * 1024)
            assertTrue("Large Android raw-byte round-trip failed: $second",
                secondResult.optLong("largeRawBytes") == 8L * 1024 * 1024)
            assertTrue("Large Android text round-trip failed: $second",
                secondResult.optLong("largeTextChars") == 8L * 1024 * 1024)
            assertTrue("Large Android chunk counts changed: $second",
                secondResult.optInt("largeRawChunks") == 512 && secondResult.optInt("largeTextChunks") == 512)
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
