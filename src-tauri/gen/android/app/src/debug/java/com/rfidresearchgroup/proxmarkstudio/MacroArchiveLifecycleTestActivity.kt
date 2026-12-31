package com.rfidresearchgroup.proxmarkstudio

import android.app.Activity
import android.os.Bundle
import android.util.AtomicFile
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.FrameLayout
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets
import java.util.concurrent.atomic.AtomicBoolean

class MacroArchiveLifecycleTestActivity : Activity() {
    private val completed = AtomicBoolean(false)
    private var webView: WebView? = null
    private lateinit var resultFile: AtomicFile

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        resultFile = AtomicFile(File(filesDir, "macro-archive-process-death.json"))
        val mode = intent.getStringExtra("mode")
        if (mode != "seed" && mode != "verify") {
            finishWithResult(JSONObject().put("ok", false).put("mode", mode).put("error", "Unknown lifecycle mode").toString())
            return
        }

        val bundle = try {
            assets.open("macro-run-archive.js").bufferedReader().use { it.readText() }
        } catch (error: Exception) {
            finishWithResult(JSONObject().put("ok", false).put("mode", mode).put("error", error.toString()).toString())
            return
        }

        val script = if (mode == "seed") seedScript else verifyScript
        val html = """
            <!doctype html>
            <html><head><meta charset="utf-8"><script>$bundle</script></head>
            <body><script>$script</script></body></html>
        """.trimIndent()

        val bridge = object {
            @JavascriptInterface
            fun complete(value: String) {
                finishWithResult(value)
            }
        }

        val view = WebView(this)
        webView = view
        view.settings.javaScriptEnabled = true
        view.settings.domStorageEnabled = true
        view.addJavascriptInterface(bridge, "NativeLifecycle")
        setContentView(view, FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT,
        ))
        view.loadDataWithBaseURL(ORIGIN, html, "text/html", "UTF-8", null)
    }

    private fun finishWithResult(value: String) {
        if (!completed.compareAndSet(false, true)) return
        try {
            val stream = resultFile.startWrite()
            try {
                stream.write(value.toByteArray(StandardCharsets.UTF_8))
                stream.fd.sync()
                resultFile.finishWrite(stream)
            } catch (error: Exception) {
                resultFile.failWrite(stream)
                throw error
            }
        } catch (error: Exception) {
            android.util.Log.e(TAG, "Could not persist lifecycle test result", error)
        }
        // Keep the debug Activity in the foreground until the host controller
        // force-stops the target package. This guarantees the process is alive
        // at the checkpoint and makes the subsequent process-death assertion real.
        runOnUiThread {
            webView?.stopLoading()
        }
    }

    override fun onDestroy() {
        webView?.let { view ->
            view.removeJavascriptInterface("NativeLifecycle")
            view.stopLoading()
            view.destroy()
        }
        webView = null
        super.onDestroy()
    }

    private companion object {
        const val TAG = "MacroArchiveLifecycle"
        const val ORIGIN = "https://macro-archive-quota.test/"
        const val DB_NAME = "proxmark-studio-macro-run-archive"
        const val RUN_ID = "process-death-recovery-run"

        val seedScript = """
            const DB_NAME = '$DB_NAME';
            const RUN_ID = '$RUN_ID';
            function deleteDb(name) {
              return new Promise((resolve, reject) => {
                const request = indexedDB.deleteDatabase(name);
                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
                request.onblocked = () => reject(new Error('Archive DB deletion blocked'));
              });
            }
            (async () => {
              await deleteDb(DB_NAME);
              const archive = window.MacroRunArchiveTest.createMacroRunArchive();
              await archive.begin({ runId: RUN_ID, macroId: 'process-death-test', macroName: 'Process death recovery', startedAt: 3000 });
              await archive.beginSegment(RUN_ID, 'process-death-step', 3001);
              await archive.appendStreamBatch(RUN_ID,
                [{ sequence: 0, bytes: new Uint8Array([0x04, 0xA1, 0xB2, 0xC3]) }],
                [{ sequence: 0, text: 'Process-death archive checkpoint\\n' }]
              );
              await archive.fail(RUN_ID, new Error('QuotaExceededError: process-death recovery checkpoint'), 3002);
              const run = await archive.get(RUN_ID);
              const segments = await archive.listSegments(RUN_ID);
              const chunks = [];
              await archive.forEachChunk(RUN_ID, chunk => chunks.push(chunk.text));
              const rawChunks = [];
              await archive.forEachRawChunk(RUN_ID, chunk => rawChunks.push(chunk.bytes.length));
              if (!run || run.status !== 'error' || run.complete || run.activeSegmentId !== null ||
                  !run.error || !run.error.includes('QuotaExceededError') ||
                  segments.length !== 1 || segments[0].complete ||
                  chunks.length !== 1 || chunks[0] !== 'Process-death archive checkpoint\\n' ||
                  rawChunks.length !== 1 || rawChunks[0] !== 4) {
                throw new Error('Could not create a consistent incomplete error archive checkpoint');
              }
              await archive.close();
              NativeLifecycle.complete(JSON.stringify({
                ok: true, mode: 'seed', status: run.status, chunks: chunks.length,
                rawBytes: rawChunks[0], error: run.error
              }));
            })().catch(error => NativeLifecycle.complete(JSON.stringify({
              ok: false, mode: 'seed', error: String(error), stack: error && error.stack ? error.stack : ''
            })));
        """.trimIndent()

        val verifyScript = """
            const DB_NAME = '$DB_NAME';
            const RUN_ID = '$RUN_ID';
            function deleteDb(name) {
              return new Promise((resolve, reject) => {
                const request = indexedDB.deleteDatabase(name);
                request.onsuccess = () => resolve();
                request.onerror = () => reject(request.error);
                request.onblocked = () => reject(new Error('Archive cleanup blocked'));
              });
            }
            (async () => {
              const archive = window.MacroRunArchiveTest.createMacroRunArchive();
              const run = await archive.get(RUN_ID);
              const segments = await archive.listSegments(RUN_ID);
              const chunks = [];
              await archive.forEachChunk(RUN_ID, chunk => chunks.push(chunk.text));
              const rawChunks = [];
              await archive.forEachRawChunk(RUN_ID, chunk => rawChunks.push(chunk.bytes.length));
              if (!run || run.status !== 'error' || run.complete || run.activeSegmentId !== null ||
                  !run.error || !run.error.includes('QuotaExceededError') ||
                  segments.length !== 1 || segments[0].complete ||
                  chunks.length !== 1 || chunks[0] !== 'Process-death archive checkpoint\\n' ||
                  rawChunks.length !== 1 || rawChunks[0] !== 4) {
                throw new Error('Archive metadata or raw/text chunks did not survive Android process death');
              }
              await archive.close();
              await deleteDb(DB_NAME);
              NativeLifecycle.complete(JSON.stringify({
                ok: true, mode: 'verify', status: run.status, chunks: chunks.length,
                rawBytes: rawChunks[0], error: run.error
              }));
            })().catch(error => NativeLifecycle.complete(JSON.stringify({
              ok: false, mode: 'verify', error: String(error), stack: error && error.stack ? error.stack : ''
            })));
        """.trimIndent()
    }
}
