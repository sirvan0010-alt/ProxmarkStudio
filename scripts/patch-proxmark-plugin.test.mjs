import test from "node:test";
import assert from "node:assert/strict";

import {
  gitBlobSha1,
  patchBridgeC,
  patchComms,
  patchBridgeRs,
  patchReconnectHeader,
  patchReconnectCaller,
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
