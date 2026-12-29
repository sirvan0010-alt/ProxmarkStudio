import test from "node:test";
import assert from "node:assert/strict";

import {
  gitBlobSha1,
  patchBridgeC,
  patchComms,
  patchBridgeRs,
  patchReconnectHeader,
  patchReconnectCaller,
  patchStreamBridge,
  patchStreamCommand,
  patchCommandOutputModel,
  patchPullStreamBridge,
  patchPullStreamCommands,
  patchPullStreamLib,
  replaceOnce,
} from "./patch-proxmark-plugin.mjs";

test("Git blob identity uses the canonical Git object header", () => {
  assert.equal(
    gitBlobSha1(Buffer.from("test")),
    "30d74d258442c7c65512eafab474568dd706c430",
  );
});

test("C bridge validates repeated opens and propagates OpenProxmark failure", () => {
  const fixture = String.raw`
    if (g_opened) {
        return PM3X_OK;
    }

    pm3x_ensure_init();

    const char *requested = (port != NULL && port[0] != '\0') ? port : NULL;

    OpenProxmark(&g_session.current_device, requested, false, 20, false, USART_BAUD_RATE);

    if (!g_session.pm3_present) {
`;
  const patched = patchBridgeC(fixture);
  assert.equal(patched.split("PM3X_PHASE6_P0_OPEN_VALIDATION").length - 1, 2);
  assert.match(patched, /strcmp\(active, requested\) != 0/);
  assert.match(patched, /if \(!OpenProxmark\(&g_session\.current_device/);
});

test("both upstream open paths check thread creation and roll back allocation", () => {
  const fixture = [
    "static pthread_t reconnect_thread;",
    "        // start the communication thread",
    "        pthread_create(&communication_thread, NULL, &uart_communication, &g_conn);",
    "        return true;",
    "        // start the communication thread",
    "        pthread_create(&communication_thread, NULL, &uart_communication, &g_conn);",
    "        return true;",
    "void StartReconnectProxmark(void) {",
    "    pthread_create(&reconnect_thread, NULL, &uart_reconnect, &g_conn);",
    "}",
    "",
  ].join("\n");
  const patched = patchComms(fixture);
  assert.equal(
    patched.split("int thread_status = pthread_create(&communication_thread").length - 1,
    2,
  );
  assert.equal(patched.split("PM3X_PHASE6_P0_THREAD_START").length - 1, 2);
  assert.equal(patched.split("if (allocated_device) {").length - 1, 2);
  assert.equal(patched.includes("pthread_create(&communication_thread, NULL, &uart_communication, &g_conn);\n        return true;"), false);
  assert.match(patched, /bool StartReconnectProxmark\(void\)/);
  assert.match(patched, /PTHREAD_CREATE_DETACHED/);
  assert.match(patched, /pthread_attr_init\(&attr\)/);
  assert.match(patched, /pthread_attr_setdetachstate\(&attr, PTHREAD_CREATE_DETACHED\)/);
  assert.match(patched, /if \(thread_status != 0\)/);
  assert.match(patched, /int thread_status = pthread_create\(&reconnect_thread/);
  assert.equal(patched.includes("static pthread_t reconnect_thread;"), false);
});


test("Rust command auto-open and HOME mutation move under the session mutex", () => {
  const fixture = [
    "/// Last error reported by the bridge, if any.",
    "pub fn last_error() -> String {",
    "    unsafe { cstr_to_string(pm3x_last_error()) }",
    "}",
    "",
    "/// Overrides the `HOME` directory used by the client for `~/.proxmark3`.",
    "pub fn set_home(dir: &Path) {",
    "    if let Ok(value) = CString::new(dir.to_string_lossy().as_bytes()) {",
    "        unsafe { pm3x_set_home(value.as_ptr()) };",
    "    }",
    "}",
    "",
    "    if let Some(home) = home {",
    "        set_home(home);",
    "    }",
    "    let port_c = match port {",
    "",
    "    let _guard = lock();",
    "    let status = unsafe {",
    "        pm3x_open(match &port_c {",
    "",
    "    // Opening an offline session is cheap and lets `execute()` work without an",
    "    // explicit `connect()` call.",
    "    if unsafe { pm3x_is_open() } == 0 {",
    "        connect(None, home)?;",
    "    }",
    "",
    "    let command_c = cstring(command)?;",
    "    let mut raw: *mut c_char = std::ptr::null_mut();",
    "",
    "    let _guard = lock();",
    "    let status = unsafe { pm3x_execute(command_c.as_ptr(), &mut raw) };",
    "",
    "pub fn disconnect() -> Result<SessionInfo, Error> {",
    "    let _guard = lock();",
    "    let status = unsafe { pm3x_close() };",
    "    if status != 0 { return Err(Error::client(last_error())); }",
    "    Ok(status_unlocked())",
    "}",
    "",
    "    // Opening an offline session is cheap and lets `execute_stream()` work",
    "    // without an explicit `connect()` call.",
    "    if unsafe { pm3x_is_open() } == 0 {",
    "        connect(None, home)?;",
    "    }",
    "",
    "    let command_c = cstring(command)?;",
    "    let mut state = StreamState {",
    "        on_chunk,",
    "        pending: Vec::new(),",
    "        collected: Vec::new(),",
    "    };",
    "",
    "    let status = {",
    "        let _guard = lock();",
    "        unsafe {",
    "            pm3x_execute_stream(",
    "",
  ].join("\n");
  const patched = patchBridgeRs(fixture);
  assert.equal(patched.split("PM3X_PHASE6_P0_LOCKED_AUTO_OPEN").length - 1, 3);
  assert.equal(patched.split("ensure_open_unlocked(home)?;").length - 1, 2);
  assert.equal(patched.includes("connect(None, home)?;"), false);
  assert.match(patched, /let _guard = lock\(\);\n    set_home_unlocked\(home\);/);
  const disconnect = patched.match(/pub fn disconnect\(\)[\s\S]*?\n}\n/)?.[0] ?? "";
  assert.match(disconnect, /let _guard = lock\(\);[\s\S]*pm3x_close\(\)/);
  assert.match(patched, /let status = \{\s*let _guard = lock\(\);[\s\S]*?ensure_open_unlocked\(home\)\?;[\s\S]*?pm3x_execute_stream\(/);
});


test("reconnect worker API propagates thread creation failure to its caller", () => {
  const header = patchReconnectHeader("void StartReconnectProxmark(void);");
  assert.match(header, /bool StartReconnectProxmark\(void\);/);
  const caller = patchReconnectCaller(
    "        StartReconnectProxmark();\n        c_update_reconnect_prompt = true;\n",
  );
  assert.match(caller, /if \(StartReconnectProxmark\(\)\)/);
  assert.match(caller, /Automatic reconnect could not start/);
  assert.match(caller, /c_update_reconnect_prompt = false;/);
});

test("overlay replacement fails closed if the pinned upstream anchor drifts", () => {
  assert.throws(
    () => replaceOnce("changed upstream source", "expected source", "patched", "test anchor"),
    /Expected exactly one upstream match/,
  );
  assert.throws(
    () => replaceOnce("anchor anchor", "anchor", "patched", "duplicate anchor"),
    /Expected exactly one upstream match/,
  );
});

test("stream bridge supports optional collection and reports delivered characters", () => {
  const fixture = [
    "struct StreamState<F> {","    on_chunk: F,","    pending: Vec<u8>,","    collected: Vec<u8>,","}",
    "    state.collected.extend_from_slice(bytes);","    state.pending.extend_from_slice(bytes);",
    "    let valid = match std::str::from_utf8(&state.pending) {","        Ok(_) => state.pending.len(),","        Err(error) => error.valid_up_to(),","    };","    if valid > 0 {",
    "        let text = String::from_utf8_lossy(&state.pending[..valid]).into_owned();","        (state.on_chunk)(&text);","        state.pending.drain(..valid);","    }",
    "pub fn execute_stream<F>(","    command: &str,","    home: Option<&Path>,","    on_chunk: F,",") -> Result<CommandOutput, Error>","where","    F: FnMut(&str) + Send,","{","    let started = Instant::now();",
    "        on_chunk,","        pending: Vec::new(),","        collected: Vec::new(),","    };",
    "        let text = String::from_utf8_lossy(&state.pending).into_owned();","        (state.on_chunk)(&text);",
    "    let output = String::from_utf8_lossy(&state.collected).into_owned();","    Ok(CommandOutput {","        status,","        output: ansi::sanitize(&output),","        duration_ms: started.elapsed().as_millis() as u64,","    })",
    "    Ok(CommandOutput {","        status,","        output: ansi::sanitize(&output),","        duration_ms: started.elapsed().as_millis() as u64,","    })",
  ].join("\n");
  const patched = patchStreamBridge(fixture);
  assert.match(patched, /execute_stream_with_options\(command, home, true, on_chunk\)/);
  assert.match(patched, /collected: collect_output\.then\(Vec::new\)/);
  assert.match(patched, /if let Some\(collected\) = state\.collected\.as_mut\(\)/);
  assert.match(patched, /streamed_chars: state\.streamed_chars/);
  assert.match(patched, /error\.error_len\(\)/);
  assert.match(patched, /Keep at most an incomplete UTF-8 suffix/);
  assert.match(patched, /loop \{/);
  assert.match(patched, /streamed_chars: 0/);
});

test("Tauri stream command batches events and keeps full collection enabled by default", () => {
  const fixture = [
    "use serde::Serialize;","use tauri::{AppHandle, Emitter, Runtime};",
    "/// Executes one client command and forwards its output as it is produced","/// through the `proxmark3://output` event.  The final, complete output is also","/// returned.  Commands are serialised, so only one stream runs at a time.",
    "pub async fn execute_stream<R: Runtime>(","    app: AppHandle<R>,","    command: String,",") -> Result<CommandOutput, Error> {","    let home = home_dir().cloned();","    tauri::async_runtime::spawn_blocking(move || {","        let emitter = app.clone();","        bridge::execute_stream(&command, home.as_deref(), move |chunk| {","            let _ = emitter.emit(\"proxmark3://output\", OutputChunk { chunk: chunk.to_string() });","        })","    })","    .await","    .map_err(|error| Error::Join(error.to_string()))?","}",
  ].join("\n");
  const patched = patchStreamCommand(fixture);
  assert.match(patched, /collect_output: Option<bool>/);
  assert.match(patched, /collect_output\.unwrap_or\(true\)/);
  assert.match(patched, /Duration::from_millis\(16\)/);
  assert.match(patched, /pending\.len\(\) >= 16 \* 1024/);
  assert.match(patched, /TERMINAL_STREAM_EVENT_DELIVERY_FAILED/);
  assert.match(patched, /stream_id: Option<String>/);
  assert.match(patched, /StreamCompleteEvent/);
  assert.match(patched, /complete: true/);
  assert.match(patched, /let mut delivery_failed = emit_failed/);
  assert.match(patched, /let mut emitted_chars = 0usize/);
  assert.match(patched, /std::time::Instant::now\(\)/);
  assert.match(patched, /std::time::Duration::from_millis\(16\)/);
});

test("CommandOutput exposes a stream completeness counter", () => {
  const patched = patchCommandOutputModel("    /// Wall clock duration of the call.\n    pub duration_ms: u64,");
  assert.match(patched, /pub streamed_chars: usize/);
});


test("APP-001.1 native pull bridge forwards raw bytes through a bounded non-blocking queue", () => {
  const fixture = [
    "use std::sync::{Mutex, MutexGuard};",
    "fn status_unlocked() -> SessionInfo {",
  ].join("\n");
  const patched = patchPullStreamBridge(fixture);
  assert.match(patched, /use std::sync::\{Arc, Mutex, MutexGuard\}/);
  assert.match(patched, /use std::sync::atomic::\{AtomicBool, AtomicU64, Ordering\}/);
  assert.match(patched, /bytes\.chunks\(4096\)/);
  assert.match(patched, /state\.sender\.try_send\(part\.to_vec\(\)\)/);
  assert.match(patched, /state\.dropped_bytes\.fetch_add/);
  assert.match(patched, /ensure_open_unlocked\(home\)\?;\s*on_started\(\);/);
});

test("APP-001.1 commands expose bounded start/read/close lifecycle", () => {
  const fixture = [
    "use tauri::{AppHandle, Emitter, Runtime};",
    "pub struct OutputChunk {",
    "    pub chunk: String,",
    "}",
    "/// Current session state.",
  ].join("\n");
  const patched = patchPullStreamCommands(fixture);
  assert.match(patched, /PULL_QUEUE_CHUNKS: usize = 16/);
  assert.match(patched, /PULL_BATCH_CHUNKS: usize = 4/);
  assert.match(patched, /mpsc::sync_channel\(PULL_QUEUE_CHUNKS\)/);
  assert.match(patched, /pub async fn start_stream/);
  assert.match(patched, /pub fn read_stream_chunk/);
  assert.match(patched, /pub fn close_stream/);
  assert.match(patched, /receiver\.try_recv\(\)/);
  assert.match(patched, /producer_done\.store\(true, Ordering::Release\)/);
  assert.match(patched, /bridge::execute_stream_pull/);
  assert.match(patched, /ready_rx\.recv\(\)/);
});

test("APP-001.1 registers native pull commands and manages one stream registry", () => {
  const fixture = [
    "            commands::input,",
    "        .setup(|app, _api| {",
    "            let sandboxed",
  ].join("\n");
  const patched = patchPullStreamLib(fixture);
  assert.match(patched, /commands::start_stream/);
  assert.match(patched, /commands::read_stream_chunk/);
  assert.match(patched, /commands::close_stream/);
  assert.match(patched, /app\.manage\(commands::StreamRegistry::default\(\)\)/);
  assert.match(patched, /PM3X_APP001_PULL_STREAM_REGISTRATION/);
});
