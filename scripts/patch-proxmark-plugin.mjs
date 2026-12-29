#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const EXPECTED = {
  "shim/pm3_bridge.c": "2350cd17b82110d8cef47e4db9ef11610c0da928",
  "src/bridge.rs": "602ef96e2673217b5d56a9659de8fa14bceae7b2",
  "src/commands.rs": "a16f74976bf1f54bf9ea5d6408b5a31d6f38f8ae",
  "src/models.rs": "6cbadf159e86c84769c112997a9b294951ae0e75",
  "proxmark3/client/src/comms.c": "88e8b748b7217a0aa4c85f852c61e079a368f6a9",
  "proxmark3/client/src/comms.h": "3d24240b92fd54cbecc553752e235c77df11c60a",
  "proxmark3/client/src/proxmark3.c": "81584432d69a85d0ba2e11edaf26933641f091c2",
};
const MARKERS = {
  "shim/pm3_bridge.c": ["PM3X_PHASE6_P0_OPEN_VALIDATION", 2],
  "src/bridge.rs": ["PM3X_TERM001_BOUNDED_STREAM_OUTPUT", 1],
  "src/commands.rs": ["PM3X_TERM001_STREAM_BATCHING", 1],
  "src/models.rs": ["PM3X_TERM001_STREAM_COUNT", 1],
  "proxmark3/client/src/comms.c": ["PM3X_PHASE6_P0_THREAD_START", 2],
  "proxmark3/client/src/comms.h": ["PM3X_PHASE6_P0_RECONNECT_API", 1],
  "proxmark3/client/src/proxmark3.c": ["PM3X_PHASE6_P0_RECONNECT_RESULT", 1],
};

function gitBlobSha1(bytes) {
  return crypto.createHash("sha1")
    .update(Buffer.from("blob " + bytes.length + "\0"))
    .update(bytes)
    .digest("hex");
}
function replaceOnce(source, before, after, label) {
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`Expected exactly one upstream match for ${label}`);
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}
function replaceNthBlock(source, marker, replacement, occurrence, label) {
  let start = -1;
  let from = 0;
  for (let i = 0; i <= occurrence; i++) {
    start = source.indexOf(marker, from);
    if (start < 0) throw new Error(`Missing ${label} block ${i + 1}`);
    from = start + marker.length;
  }
  const endToken = "        return true;";
  const end = source.indexOf(endToken, start);
  if (end < 0) throw new Error(`Missing end of ${label} block`);
  return source.slice(0, start) + replacement + source.slice(end + endToken.length);
}

function patchBridgeC(source) {
  source = replaceOnce(source,
`    if (g_opened) {
        return PM3X_OK;
    }

    pm3x_ensure_init();

    const char *requested = (port != NULL && port[0] != '\\0') ? port : NULL;
`,
`    const char *requested = (port != NULL && port[0] != '\\0') ? port : NULL;

    // PM3X_PHASE6_P0_OPEN_VALIDATION: an open session is reusable only when
    // the caller requests the same transport (or leaves the port unspecified).
    if (g_opened) {
        if (requested != NULL) {
            if (g_offline) {
                pm3x_set_error("an offline session is already open; disconnect before opening '%s'", requested);
                return PM3X_E_DEVICE;
            }
            const char *active = pm3x_port();
            if (active == NULL || active[0] == '\\0' || strcmp(active, requested) != 0) {
                pm3x_set_error("session already open on '%s'; refusing requested port '%s'",
                               active != NULL ? active : "", requested);
                return PM3X_E_DEVICE;
            }
        }
        return PM3X_OK;
    }

    pm3x_ensure_init();
`, "pm3x_open already-open handling");
  source = replaceOnce(source,
`    OpenProxmark(&g_session.current_device, requested, false, 20, false, USART_BAUD_RATE);

    if (!g_session.pm3_present) {
`,
`    // PM3X_PHASE6_P0_OPEN_VALIDATION: propagate the real upstream open result.
    if (!OpenProxmark(&g_session.current_device, requested, false, 20, false, USART_BAUD_RATE)) {
        pm3x_set_error("cannot open the Proxmark3 transport on '%s'", requested);
        g_session.pm3_present = false;
        g_session.current_device = NULL;
        return PM3X_E_DEVICE;
    }

    if (!g_session.pm3_present) {
`, "OpenProxmark return value");
  return source;
}

const threadBlock = (blockAfterAck) => `        bool allocated_device = false;
        if (*dev == NULL) {
            *dev = calloc(1, sizeof(pm3_device_t));
            if (*dev == NULL) {
                PrintAndLogEx(ERR, "Failed to allocate memory for pm3_device_t");
                uart_close(sp);
                sp = NULL;
                return false;
            }
            allocated_device = true;
        }
        (*dev)->g_conn = &g_conn; // TODO g_conn shouldn't be global

        if (port != g_conn.serial_port_name) {
            uint16_t len = MIN(strlen(port), FILE_PATH_SIZE - 1);
            memset(g_conn.serial_port_name, 0, FILE_PATH_SIZE);
            memcpy(g_conn.serial_port_name, port, len);
        }
        g_conn.run = true;
        g_conn.block_after_ACK = ${blockAfterAck};
        // Flags to tell where to add CRC on sent replies
        g_conn.send_with_crc_on_usb = false;
        g_conn.send_with_crc_on_fpc = true;
        // "Session" flag, to tell via which interface next msgs should be sent: USB or FPC USART
        g_conn.send_via_fpc_usart = false;

        // PM3X_PHASE6_P0_THREAD_START: clear exit flags before the new thread
        // can run; check pthread_create and roll back every resource on failure.
        __atomic_clear(&comm_thread_dead, __ATOMIC_SEQ_CST);
        __atomic_clear(&reconnect_ok, __ATOMIC_SEQ_CST);
        int thread_status = pthread_create(&communication_thread, NULL, &uart_communication, &g_conn);
        if (thread_status != 0) {
            g_conn.run = false;
            __atomic_store_n(&comm_thread_dead, true, __ATOMIC_SEQ_CST);
            if (allocated_device) {
                free(*dev);
                *dev = NULL;
            }
            uart_close(sp);
            sp = NULL;
            g_session.pm3_present = false;
            PrintAndLogEx(ERR, "Failed to start Proxmark3 communication thread (error %d)", thread_status);
            return false;
        }

        g_session.pm3_present = true; // TODO support for multiple devices
        fflush(stdout);
        return true;`;

function patchComms(source) {
  const marker = "        // start the communication thread";
  source = replaceNthBlock(source, marker, threadBlock("false"), 0, "OpenProxmarkSilent");
  source = replaceNthBlock(source, marker, threadBlock("flash_mode"), 0, "OpenProxmark");
  source = replaceOnce(source, "static pthread_t reconnect_thread;\n", "", "obsolete joinable reconnect handle");
  source = replaceOnce(source,
`void StartReconnectProxmark(void) {
    pthread_create(&reconnect_thread, NULL, &uart_reconnect, &g_conn);
}
`,
`/* PM3X_PHASE6_P0_RECONNECT_THREAD: detach the worker and report startup failure. */
bool StartReconnectProxmark(void) {
    pthread_attr_t attr;
    int attr_status = pthread_attr_init(&attr);
    if (attr_status != 0) {
        PrintAndLogEx(ERR, "Failed to initialize reconnect thread attributes (error %d)", attr_status);
        return false;
    }

    attr_status = pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED);
    if (attr_status != 0) {
        (void)pthread_attr_destroy(&attr);
        PrintAndLogEx(ERR, "Failed to configure detached reconnect thread (error %d)", attr_status);
        return false;
    }

    pthread_t reconnect_thread;
    int thread_status = pthread_create(&reconnect_thread, &attr, &uart_reconnect, &g_conn);
    int destroy_status = pthread_attr_destroy(&attr);
    if (thread_status != 0) {
        PrintAndLogEx(ERR, "Failed to start Proxmark3 reconnect thread (error %d)", thread_status);
        return false;
    }
    if (destroy_status != 0) {
        PrintAndLogEx(WARNING, "Failed to destroy reconnect thread attributes (error %d)", destroy_status);
    }
    return true;
}
`, "StartReconnectProxmark checked detached worker");
  return source;
}

function patchReconnectHeader(source) {
  return replaceOnce(source,
    "void StartReconnectProxmark(void);",
    "/* PM3X_PHASE6_P0_RECONNECT_API: caller handles worker startup failure. */\nbool StartReconnectProxmark(void);",
    "StartReconnectProxmark header contract");
}

function patchReconnectCaller(source) {
  return replaceOnce(source,
`        StartReconnectProxmark();
        c_update_reconnect_prompt = true;
`,
`        // PM3X_PHASE6_P0_RECONNECT_RESULT: do not leave a silent reconnect failure.
        if (StartReconnectProxmark()) {
            c_update_reconnect_prompt = true;
        } else {
            PrintAndLogEx(ERR, "Automatic reconnect could not start; use \\"hw connect\\" to reconnect");
            c_update_reconnect_prompt = false;
        }
`, "check_comm reconnect result");
}

function patchBridgeRs(source) {
  source = replaceOnce(source,
`/// Last error reported by the bridge, if any.
pub fn last_error() -> String {
    unsafe { cstr_to_string(pm3x_last_error()) }
}
`,
`/// Last error reported by the bridge, if any.
pub fn last_error() -> String {
    unsafe { cstr_to_string(pm3x_last_error()) }
}

// PM3X_PHASE6_P0_LOCKED_AUTO_OPEN: these helpers are called only while
// PM3_LOCK is held, so session inspection, optional open and command execution
// form one atomic operation with respect to connect/disconnect.
fn set_home_unlocked(home: Option<&Path>) {
    if let Some(dir) = home {
        if let Ok(value) = CString::new(dir.to_string_lossy().as_bytes()) {
            unsafe { pm3x_set_home(value.as_ptr()) };
        }
    }
}

fn ensure_open_unlocked(home: Option<&Path>) -> Result<(), Error> {
    set_home_unlocked(home);
    if unsafe { pm3x_is_open() } == 0 {
        let status = unsafe { pm3x_open(std::ptr::null()) };
        if status != 0 {
            let detail = last_error();
            return Err(Error::client(if detail.is_empty() {
                format!("cannot open an offline Proxmark3 session (status {status})")
            } else {
                detail
            }));
        }
    }
    Ok(())
}
`, "bridge.rs locked HOME helpers");

  source = replaceOnce(source,
`pub fn set_home(dir: &Path) {
    if let Ok(value) = CString::new(dir.to_string_lossy().as_bytes()) {
        unsafe { pm3x_set_home(value.as_ptr()) };
    }
}
`,
`pub fn set_home(dir: &Path) {
    let _guard = lock();
    set_home_unlocked(Some(dir));
}
`, "set_home lock");

  source = replaceOnce(source,
`    if let Some(home) = home {
        set_home(home);
    }
    let port_c = match port {
`,
`    let port_c = match port {
`, "connect pre-lock HOME");
  source = replaceOnce(source,
`    let _guard = lock();
    let status = unsafe {
        pm3x_open(match &port_c {
`,
`    let _guard = lock();
    set_home_unlocked(home);
    let status = unsafe {
        pm3x_open(match &port_c {
`, "connect locked HOME");

  source = replaceOnce(source,
`    if unsafe { pm3x_is_open() } == 0 {
        connect(None, home)?;
    }

    let command_c = cstring(command)?;
    let mut raw: *mut c_char = std::ptr::null_mut();

    let _guard = lock();
    let status = unsafe { pm3x_execute(command_c.as_ptr(), &mut raw) };
`,
`    // PM3X_PHASE6_P0_LOCKED_AUTO_OPEN: hold the mutex through auto-open and execute.
    let command_c = cstring(command)?;
    let mut raw: *mut c_char = std::ptr::null_mut();

    let _guard = lock();
    ensure_open_unlocked(home)?;
    let status = unsafe { pm3x_execute(command_c.as_ptr(), &mut raw) };
`, "execute locked auto-open");

  source = replaceOnce(source,
`    if unsafe { pm3x_is_open() } == 0 {
        connect(None, home)?;
    }

    let command_c = cstring(command)?;
    let mut state = StreamState {
        on_chunk,
        pending: Vec::new(),
        collected: Vec::new(),
    };

    let status = {
        let _guard = lock();
        unsafe {
            pm3x_execute_stream(
`,
`    // PM3X_PHASE6_P0_LOCKED_AUTO_OPEN: hold the mutex through auto-open and stream.
    let command_c = cstring(command)?;
    let mut state = StreamState {
        on_chunk,
        pending: Vec::new(),
        collected: Vec::new(),
    };

    let status = {
        let _guard = lock();
        ensure_open_unlocked(home)?;
        unsafe {
            pm3x_execute_stream(
`, "execute_stream locked auto-open");
  return source;
}

function patchStreamBridge(source) {
  source = replaceOnce(source, ["struct StreamState<F> {","    on_chunk: F,","    pending: Vec<u8>,","    collected: Vec<u8>,","}"].join("\n"), ["// PM3X_TERM001_BOUNDED_STREAM_OUTPUT: collect full output only for callers that request it.","struct StreamState<F> {","    on_chunk: F,","    pending: Vec<u8>,","    collected: Option<Vec<u8>>,","    streamed_chars: usize,","}"].join("\n"), "optional stream collection state");
  source = replaceOnce(source, ["    state.collected.extend_from_slice(bytes);","    state.pending.extend_from_slice(bytes);"].join("\n"), ["    if let Some(collected) = state.collected.as_mut() {","        collected.extend_from_slice(bytes);","    }","    state.pending.extend_from_slice(bytes);"].join("\n"), "optional stream collection");
  source = replaceOnce(source, [
    "    let valid = match std::str::from_utf8(&state.pending) {",
    "        Ok(_) => state.pending.len(),",
    "        Err(error) => error.valid_up_to(),",
    "    };",
    "    if valid > 0 {",
    "        let text = String::from_utf8_lossy(&state.pending[..valid]).into_owned();",
    "        (state.on_chunk)(&text);",
    "        state.pending.drain(..valid);",
    "    }",
  ].join("\\n"), [
    "    // Keep at most an incomplete UTF-8 suffix (three bytes) between C reads.",
    "    // Invalid bytes are replaced for display, then consumed so malformed",
    "    // device output cannot grow the pending buffer without a bound.",
    "    loop {",
    "        match std::str::from_utf8(&state.pending) {",
    "            Ok(_) => {",
    "                if state.pending.is_empty() { break; }",
    "                let text = std::str::from_utf8(&state.pending).expect(\"validated UTF-8 stream prefix\").to_owned();",
    "                state.streamed_chars += text.chars().count();",
    "                (state.on_chunk)(&text);",
    "                state.pending.clear();",
    "                break;",
    "            }",
    "            Err(error) => {",
    "                let valid = error.valid_up_to();",
    "                if valid > 0 {",
    "                    let text = std::str::from_utf8(&state.pending[..valid]).expect(\"validated UTF-8 stream prefix\").to_owned();",
    "                    state.streamed_chars += text.chars().count();",
    "                    (state.on_chunk)(&text);",
    "                    state.pending.drain(..valid);",
    "                    continue;",
    "                }",
    "                if let Some(invalid_len) = error.error_len() {",
    "                    let text = String::from_utf8_lossy(&state.pending[..invalid_len]).into_owned();",
    "                    state.streamed_chars += text.chars().count();",
    "                    (state.on_chunk)(&text);",
    "                    state.pending.drain(..invalid_len);",
    "                    continue;",
    "                }",
    "                // A valid but incomplete multibyte sequence; wait for next read.",
    "                break;",
    "            }",
    "        }",
    "    }",
  ].join("\\n"), "bounded UTF-8 stream decoder");
  source = replaceOnce(source, ["pub fn execute_stream<F>(","    command: &str,","    home: Option<&Path>,","    on_chunk: F,",") -> Result<CommandOutput, Error>","where","    F: FnMut(&str) + Send,","{","    let started = Instant::now();"].join("\n"), ["pub fn execute_stream<F>(","    command: &str,","    home: Option<&Path>,","    on_chunk: F,",") -> Result<CommandOutput, Error>","where","    F: FnMut(&str) + Send,","{","    execute_stream_with_options(command, home, true, on_chunk)","}","","/// Stream output with optional full-output collection. Existing callers retain","/// complete-output behavior by default; the terminal archives each chunk in IndexedDB.","pub fn execute_stream_with_options<F>(","    command: &str,","    home: Option<&Path>,","    collect_output: bool,","    on_chunk: F,",") -> Result<CommandOutput, Error>","where","    F: FnMut(&str) + Send,","{","    let started = Instant::now();"].join("\n"), "stream collection option");
  source = replaceOnce(source, ["        on_chunk,","        pending: Vec::new(),","        collected: Vec::new(),","    };"].join("\n"), ["        on_chunk,","        pending: Vec::new(),","        collected: collect_output.then(Vec::new),","        streamed_chars: 0,","    };"].join("\n"), "optional collection initialization");
  source = replaceOnce(source, ["        let text = String::from_utf8_lossy(&state.pending).into_owned();","        (state.on_chunk)(&text);"].join("\n"), ["        let text = String::from_utf8_lossy(&state.pending).into_owned();","        state.streamed_chars += text.chars().count();","        (state.on_chunk)(&text);"].join("\n"), "trailing stream character accounting");
  source = replaceOnce(source, ["    let output = String::from_utf8_lossy(&state.collected).into_owned();","    Ok(CommandOutput {","        status,","        output: ansi::sanitize(&output),","        duration_ms: started.elapsed().as_millis() as u64,","    })"].join("\n"), ["    let output = state.collected.as_deref()","        .map(|bytes| String::from_utf8_lossy(bytes).into_owned())","        .unwrap_or_default();","    Ok(CommandOutput {","        status,","        output: ansi::sanitize(&output),","        duration_ms: started.elapsed().as_millis() as u64,","        streamed_chars: state.streamed_chars,","    })"].join("\n"), "stream output result");
  source = replaceOnce(source, ["    Ok(CommandOutput {","        status,","        output: ansi::sanitize(&output),","        duration_ms: started.elapsed().as_millis() as u64,","    })"].join("\n"), ["    Ok(CommandOutput {","        status,","        output: ansi::sanitize(&output),","        duration_ms: started.elapsed().as_millis() as u64,","        streamed_chars: 0,","    })"].join("\n"), "non-stream output counter");
  return source;
}

function patchStreamCommand(source) {
  source = replaceOnce(source, ["/// Executes one client command and forwards its output as it is produced","/// through the \`proxmark3://output\` event.  The final, complete output is also","/// returned.  Commands are serialised, so only one stream runs at a time."].join("\n"), ["/// Executes one client command and forwards its output in bounded event batches.","/// A final same-channel marker confirms all chunks reached the frontend callback."].join("\n"), "stream command documentation");
  source = replaceOnce(source, ["pub async fn execute_stream<R: Runtime>(","    app: AppHandle<R>,","    command: String,",") -> Result<CommandOutput, Error> {","    let home = home_dir().cloned();","    tauri::async_runtime::spawn_blocking(move || {","        let emitter = app.clone();","        bridge::execute_stream(&command, home.as_deref(), move |chunk| {","            let _ = emitter.emit(\"proxmark3://output\", OutputChunk { chunk: chunk.to_string() });","        })","    })","    .await","    .map_err(|error| Error::Join(error.to_string()))?","}"].join("\n"), ["pub async fn execute_stream<R: Runtime>(","    app: AppHandle<R>,","    command: String,","    collect_output: Option<bool>,","    stream_id: Option<String>,",") -> Result<CommandOutput, Error> {","    #[derive(Clone, Serialize)]","    #[serde(rename_all = \"camelCase\")]","    struct StreamCompleteEvent {","        stream_id: String,","        streamed_chars: Option<usize>,","        complete: bool,","    }","    let home = home_dir().cloned();","    tauri::async_runtime::spawn_blocking(move || {","        let emitter = app.clone();","        let mut pending = String::new();","        let mut last_emit = std::time::Instant::now();","        let mut emit_failed = false;","        let mut emitted_chars = 0usize;","        // PM3X_TERM001_STREAM_BATCHING: coalesce bursts and cap normal event batches.","        let result = bridge::execute_stream_with_options(","            &command,","            home.as_deref(),","            collect_output.unwrap_or(true),","            |chunk| {","                if emit_failed { return; }","                pending.push_str(chunk);","                if pending.len() >= 16 * 1024 || last_emit.elapsed() >= std::time::Duration::from_millis(16) {","                    let payload = std::mem::take(&mut pending);","                    let payload_chars = payload.chars().count();","                    if emitter.emit(\"proxmark3://output\", OutputChunk { chunk: payload }).is_err() {","                        emit_failed = true;","                        pending.clear();","                    } else {","                        emitted_chars += payload_chars;","                    }","                    last_emit = std::time::Instant::now();","                }","            },","        );","        if !pending.is_empty() && !emit_failed {","            let payload_chars = pending.chars().count();","            if emitter.emit(\"proxmark3://output\", OutputChunk { chunk: pending }).is_err() {","                emit_failed = true;","            } else {","                emitted_chars += payload_chars;","            }","        }","        let mut delivery_failed = emit_failed;","        if let Some(stream_id) = stream_id {","            let streamed_chars = if delivery_failed { None } else { Some(emitted_chars) };","            if emitter.emit(\"proxmark3://output\", StreamCompleteEvent { stream_id, streamed_chars, complete: true }).is_err() {","                delivery_failed = true;","            }","        }","        if delivery_failed {","            return Err(Error::client(\"TERMINAL_STREAM_EVENT_DELIVERY_FAILED: output or completion event could not be delivered; archive may be incomplete\"));","        }","        result","    })","    .await","    .map_err(|error| Error::Join(error.to_string()))?","}"].join("\n"), "stream command batching, emitted count and completion barrier");
  return source;
}

function patchCommandOutputModel(source) {
  return replaceOnce(source, ["    /// Wall clock duration of the call.","    pub duration_ms: u64,"].join("\n"), ["    /// Wall clock duration of the call.","    pub duration_ms: u64,","    // PM3X_TERM001_STREAM_COUNT: compare native callback output with delivered UI chunks.","    pub streamed_chars: usize,"].join("\n"), "stream completeness counter");
}
function applyOne(pluginDir, relative, transform) {
  const file = path.join(pluginDir, relative);
  const bytes = fs.readFileSync(file);
  const actual = gitBlobSha1(bytes);
  const [marker, expectedCount] = MARKERS[relative];
  const verify = (text) => {
    const count = text.split(marker).length - 1;
    if (count !== expectedCount) {
      throw new Error("Incomplete or modified overlay in " + relative +
        ": marker count " + count + ", expected " + expectedCount);
    }
    if (relative === "shim/pm3_bridge.c" &&
        !text.includes("if (!OpenProxmark(&g_session.current_device")) {
      throw new Error("OpenProxmark return value is not checked");
    }
    if (relative === "src/bridge.rs" &&
        (!text.includes("ensure_open_unlocked(home)?;") ||
         text.includes("connect(None, home)?;"))) {
      throw new Error("Rust command auto-open is not protected by the session lock");
    }
    if (relative === "src/bridge.rs" &&
        (!text.includes("PM3X_PHASE6_P0_LOCKED_AUTO_OPEN") ||
         !text.includes("PM3X_TERM001_BOUNDED_STREAM_OUTPUT") ||
         !text.includes("collect_output.then(Vec::new)") ||
         !text.includes("streamed_chars: state.streamed_chars"))) {
      throw new Error("Terminal stream output is not optional or countable");
    }
    if (relative === "src/commands.rs" &&
        (!text.includes("PM3X_TERM001_STREAM_BATCHING") ||
         !text.includes("collect_output.unwrap_or(true)") ||
         !text.includes("std::time::Duration::from_millis(16)") ||
         !text.includes("TERMINAL_STREAM_EVENT_DELIVERY_FAILED") ||
         !text.includes("stream_id: Option<String>") ||
         !text.includes("StreamCompleteEvent") ||
         !text.includes("complete: true") ||
         !text.includes("let mut delivery_failed = emit_failed") ||
         !text.includes("let mut emitted_chars = 0usize"))) {
      throw new Error("Terminal output event batching or delivery failure handling is missing");
    }
    if (relative === "src/models.rs" &&
        (!text.includes("PM3X_TERM001_STREAM_COUNT") ||
         !text.includes("pub streamed_chars: usize"))) {
      throw new Error("Command output does not expose a stream completeness counter");
    }
    if (relative === "src/bridge.rs") {
      const disconnect = text.match(/pub fn disconnect\(\)[\s\S]*?\n}\n/);
      if (!disconnect ||
          !/let _guard = lock\(\);[\s\S]*pm3x_close\(\)/.test(disconnect[0])) {
        throw new Error("Native disconnect is not serialized with command execution");
      }
      const stream = text.match(/let status = \{\s*let _guard = lock\(\);[\s\S]*?pm3x_execute_stream\(/);
      if (!stream || !/ensure_open_unlocked\(home\)\?;/.test(stream[0])) {
        throw new Error("Streaming execution is not serialized with native disconnect");
      }
    }
    if (relative === "proxmark3/client/src/comms.c" &&
        text.split("int thread_status = pthread_create(&communication_thread").length - 1 !== 2) {
      throw new Error("Communication thread startup is not checked in both open paths");
    }
    if (relative === "proxmark3/client/src/comms.c" &&
        (!text.includes("PM3X_PHASE6_P0_RECONNECT_THREAD") ||
         !text.includes("bool StartReconnectProxmark(void)") ||
         !text.includes("PTHREAD_CREATE_DETACHED") ||
         !text.includes("pthread_attr_init(&attr)") ||
         !text.includes("pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED)") ||
         !text.includes("if (thread_status != 0)") ||
         text.includes("static pthread_t reconnect_thread;"))) {
      throw new Error("Reconnect worker startup is not checked and detached");
    }
    if (relative === "proxmark3/client/src/comms.h" &&
        (!text.includes("PM3X_PHASE6_P0_RECONNECT_API") ||
         !text.includes("bool StartReconnectProxmark(void);"))) {
      throw new Error("Reconnect worker API does not expose startup failure");
    }
    if (relative === "proxmark3/client/src/proxmark3.c" &&
        (!text.includes("PM3X_PHASE6_P0_RECONNECT_RESULT") ||
         !text.includes("if (StartReconnectProxmark())") ||
         !text.includes("Automatic reconnect could not start"))) {
      throw new Error("Reconnect caller does not handle worker startup failure");
    }
  };
  if (actual === EXPECTED[relative]) {
    const patched = Buffer.from(transform(bytes.toString("utf8")), "utf8");
    verify(patched.toString("utf8"));
    fs.writeFileSync(file, patched);
    console.log("patched " + relative + ": " + actual + " -> " + gitBlobSha1(patched));
    return;
  }
  const text = bytes.toString("utf8");
  if (text.includes(marker)) {
    verify(text);
    console.log("already patched and verified: " + relative);
    return;
  }
  throw new Error("Unexpected upstream source for " + relative +
    ": git-blob-sha1=" + actual + "; expected " + EXPECTED[relative]);
}

function main() {
  const pluginDir = process.argv[2];
  if (!pluginDir) throw new Error("Usage: patch-proxmark-plugin.mjs <extracted-plugin-dir>");
  const manifest = fs.readFileSync(path.join(pluginDir, "Cargo.toml"), "utf8");
  if (!manifest.includes('name = "tauri-plugin-proxmark3"') ||
      !manifest.includes('version = "0.2.9"')) {
    throw new Error("Refusing to patch an unexpected tauri-plugin-proxmark3 crate");
  }
  applyOne(pluginDir, "shim/pm3_bridge.c", patchBridgeC);
  applyOne(pluginDir, "src/bridge.rs", (source) => patchStreamBridge(patchBridgeRs(source)));
  applyOne(pluginDir, "src/commands.rs", patchStreamCommand);
  applyOne(pluginDir, "src/models.rs", patchCommandOutputModel);
  applyOne(pluginDir, "proxmark3/client/src/comms.c", patchComms);
  applyOne(pluginDir, "proxmark3/client/src/comms.h", patchReconnectHeader);
  applyOne(pluginDir, "proxmark3/client/src/proxmark3.c", patchReconnectCaller);
  console.log("Pinned Proxmark3 plugin P0 + TERM-001 stream overlays applied and verified.");
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main();
}

export { gitBlobSha1, patchBridgeC, patchBridgeRs, patchStreamBridge, patchStreamCommand, patchCommandOutputModel, patchComms, patchReconnectHeader, patchReconnectCaller, replaceOnce };
