//! The desktop Python sidecar: a helper process the Rust backend
//! spawns lazily to run multi-step (RLM) jobs.
//!
//! The sidecar speaks newline-delimited JSON on its stdin/stdout.
//! Model calls stay in Rust: the sidecar sends `llm_request` lines
//! and this module answers them through the injected handler, so the
//! API key never enters the helper process. On mobile platforms the
//! sidecar does not exist; status reports that and jobs are refused.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex, MutexGuard, PoisonError};
use std::thread;

use serde::Serialize;
use serde_json::{json, Value};

use crate::chat::{ChatError, ContextLine, Role};
use crate::db::DatabaseError;
use crate::keys::KeyError;

/// Answers one model call from the sidecar. Production reads the key
/// and checks the free-model list; tests substitute a fake.
pub type LlmHandler =
    Arc<dyn Fn(&str, &[ContextLine]) -> Result<String, SidecarError> + Send + Sync>;

/// Reports one RLM step: (job id, step index, code, output).
pub type StepSink = Arc<dyn Fn(u64, u32, Option<String>, String) + Send + Sync>;

/// Why a sidecar operation failed, sent to the UI as a code. Model
/// failures reuse the chat codes so the wording stays consistent.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SidecarError {
    DesktopOnly,
    Busy,
    InvalidInput,
    NoKey,
    InvalidKey,
    InsufficientCredits,
    ModelUnavailable,
    ModelNotFree,
    RateLimited,
    Offline,
    ServerError,
    BadResponse,
    TooLong,
    Unavailable,
    AppRequired,
    SidecarUnavailable,
    SidecarFailed,
    TooManySteps,
    Cancelled,
    Unknown,
}

impl SidecarError {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::DesktopOnly => "desktop_only",
            Self::Busy => "busy",
            Self::InvalidInput => "invalid_input",
            Self::NoKey => "no_key",
            Self::InvalidKey => "invalid_key",
            Self::InsufficientCredits => "insufficient_credits",
            Self::ModelUnavailable => "model_unavailable",
            Self::ModelNotFree => "model_not_free",
            Self::RateLimited => "rate_limited",
            Self::Offline => "offline",
            Self::ServerError => "server_error",
            Self::BadResponse => "bad_response",
            Self::TooLong => "too_long",
            Self::Unavailable => "unavailable",
            Self::AppRequired => "app_required",
            Self::SidecarUnavailable => "sidecar_unavailable",
            Self::SidecarFailed => "sidecar_failed",
            Self::TooManySteps => "too_many_steps",
            Self::Cancelled => "cancelled",
            Self::Unknown => "unknown",
        }
    }

    fn from_code(code: &str) -> Self {
        match code {
            "desktop_only" => Self::DesktopOnly,
            "busy" => Self::Busy,
            "invalid_input" => Self::InvalidInput,
            "no_key" => Self::NoKey,
            "invalid_key" => Self::InvalidKey,
            "insufficient_credits" => Self::InsufficientCredits,
            "model_unavailable" => Self::ModelUnavailable,
            "model_not_free" => Self::ModelNotFree,
            "rate_limited" => Self::RateLimited,
            "offline" => Self::Offline,
            "server_error" => Self::ServerError,
            "bad_response" => Self::BadResponse,
            "too_long" => Self::TooLong,
            "unavailable" => Self::Unavailable,
            "app_required" => Self::AppRequired,
            "sidecar_unavailable" => Self::SidecarUnavailable,
            "sidecar_failed" => Self::SidecarFailed,
            "too_many_steps" => Self::TooManySteps,
            "cancelled" => Self::Cancelled,
            _ => Self::Unknown,
        }
    }
}

impl From<ChatError> for SidecarError {
    fn from(error: ChatError) -> Self {
        match error {
            ChatError::NoKey => Self::NoKey,
            ChatError::InvalidKey => Self::InvalidKey,
            ChatError::InsufficientCredits => Self::InsufficientCredits,
            ChatError::ModelUnavailable => Self::ModelUnavailable,
            ChatError::ModelNotFree => Self::ModelNotFree,
            ChatError::RateLimited => Self::RateLimited,
            ChatError::Offline => Self::Offline,
            ChatError::ServerError => Self::ServerError,
            ChatError::BadResponse => Self::BadResponse,
            ChatError::TooLong => Self::TooLong,
            ChatError::Busy => Self::Busy,
            ChatError::InvalidInput => Self::InvalidInput,
            ChatError::NotFound | ChatError::Unavailable => Self::Unavailable,
        }
    }
}

impl From<KeyError> for SidecarError {
    fn from(_error: KeyError) -> Self {
        Self::Unavailable
    }
}

impl From<DatabaseError> for SidecarError {
    fn from(error: DatabaseError) -> Self {
        match error {
            DatabaseError::InvalidInput => Self::InvalidInput,
            _ => Self::Unavailable,
        }
    }
}

/// What the UI needs to say about the sidecar: whether this platform
/// has one at all, whether its program is present, and whether it is
/// currently running. Checking never starts the process.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SidecarStatus {
    pub desktop_only: bool,
    pub available: bool,
    pub running: bool,
}

const fn is_mobile() -> bool {
    cfg!(any(target_os = "android", target_os = "ios"))
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// How to start the helper: a fixed program (tests, or development
/// through env vars) or the bundled binary next to the app.
#[derive(Debug, Clone)]
enum Program {
    Fixed { program: String, arg: Option<String> },
    Bundled,
}

struct RunningHandle {
    stdin: Mutex<ChildStdin>,
    pending: Mutex<HashMap<u64, mpsc::Sender<Result<String, SidecarError>>>>,
    next_id: AtomicU64,
    cancelled: AtomicBool,
}

struct Running {
    handle: Arc<RunningHandle>,
    child: Child,
}

/// Owns the helper process. One job at a time; the process starts on
/// first use, a crashed process is forgotten so the next job starts
/// a fresh copy, and stopping a job kills the process outright.
pub struct SidecarManager {
    state: Arc<Mutex<Option<Running>>>,
    busy: AtomicBool,
    llm: LlmHandler,
    sink: StepSink,
    program: Program,
}

impl SidecarManager {
    /// Production manager: the bundled binary, unless the
    /// AI_LABS_SIDECAR_PROGRAM / AI_LABS_SIDECAR_ARG env vars point
    /// at a development interpreter instead.
    pub fn new(llm: LlmHandler, sink: StepSink) -> Self {
        let program = match (
            std::env::var("AI_LABS_SIDECAR_PROGRAM"),
            std::env::var("AI_LABS_SIDECAR_ARG"),
        ) {
            (Ok(program), Ok(arg)) if !program.is_empty() => Program::Fixed {
                program,
                arg: Some(arg),
            },
            (Ok(program), _) if !program.is_empty() => Program::Fixed {
                program,
                arg: None,
            },
            _ => Program::Bundled,
        };
        Self::with_spec(program, llm, sink)
    }

    /// A manager that starts a fixed program; used by tests.
    pub fn with_program(
        program: String,
        arg: Option<String>,
        llm: LlmHandler,
        sink: StepSink,
    ) -> Self {
        Self::with_spec(Program::Fixed { program, arg }, llm, sink)
    }

    fn with_spec(program: Program, llm: LlmHandler, sink: StepSink) -> Self {
        Self {
            state: Arc::new(Mutex::new(None)),
            busy: AtomicBool::new(false),
            llm,
            sink,
            program,
        }
    }

    pub fn status(&self) -> SidecarStatus {
        if is_mobile() {
            return SidecarStatus {
                desktop_only: true,
                available: false,
                running: false,
            };
        }
        SidecarStatus {
            desktop_only: false,
            available: self.resolve().is_some(),
            running: lock(&self.state).is_some(),
        }
    }

    /// Starts a job and returns its id plus a channel that resolves
    /// with the final answer or the reason it failed. Steps go to
    /// the sink. Only one job runs at a time.
    pub fn begin_job(
        &self,
        question: &str,
        text: Option<&str>,
        model_id: &str,
    ) -> Result<(u64, mpsc::Receiver<Result<String, SidecarError>>), SidecarError> {
        if is_mobile() {
            return Err(SidecarError::DesktopOnly);
        }
        if self.busy.swap(true, Ordering::AcqRel) {
            return Err(SidecarError::Busy);
        }
        match self.begin_inner(question, text, model_id) {
            Ok(started) => Ok(started),
            Err(error) => {
                self.busy.store(false, Ordering::Release);
                Err(error)
            }
        }
    }

    fn begin_inner(
        &self,
        question: &str,
        text: Option<&str>,
        model_id: &str,
    ) -> Result<(u64, mpsc::Receiver<Result<String, SidecarError>>), SidecarError> {
        let handle = self.ensure_started()?;
        let id = handle.next_id.fetch_add(1, Ordering::SeqCst);
        let (sender, receiver) = mpsc::channel();
        lock(&handle.pending).insert(id, sender);
        let request = json!({
            "id": id,
            "method": "run_job",
            "params": {
                "question": question,
                "text": text,
                "model_id": model_id,
            },
        });
        if let Err(error) = write_json(&handle, &request) {
            lock(&handle.pending).remove(&id);
            return Err(error);
        }
        Ok((id, receiver))
    }

    /// Releases the single job slot; call once the job's channel
    /// has resolved.
    pub fn end_job(&self) {
        self.busy.store(false, Ordering::Release);
    }

    /// Stops the running job by killing the helper process. The
    /// job's channel resolves with `Cancelled`.
    pub fn stop_job(&self) {
        let running = lock(&self.state).take();
        if let Some(mut running) = running {
            running.handle.cancelled.store(true, Ordering::SeqCst);
            drain(&running.handle, SidecarError::Cancelled);
            let _ = running.child.kill();
            let _ = running.child.wait();
        }
        self.busy.store(false, Ordering::Release);
    }

    fn resolve(&self) -> Option<(String, Option<String>)> {
        match &self.program {
            Program::Fixed { program, arg } => {
                // A bare name is looked up on PATH at spawn time; a
                // path must exist to count as available.
                let has_path = program.contains('/') || program.contains('\\');
                if has_path && !std::path::Path::new(program).is_file() {
                    return None;
                }
                Some((program.clone(), arg.clone()))
            }
            Program::Bundled => {
                let exe = std::env::current_exe().ok()?;
                let dir = exe.parent()?;
                let name = if cfg!(windows) {
                    "ai-labs-sidecar.exe"
                } else {
                    "ai-labs-sidecar"
                };
                let candidate = dir.join(name);
                candidate
                    .is_file()
                    .then(|| (candidate.to_string_lossy().into_owned(), None))
            }
        }
    }

    fn ensure_started(&self) -> Result<Arc<RunningHandle>, SidecarError> {
        let mut slot = lock(&self.state);
        if let Some(running) = slot.as_mut() {
            match running.child.try_wait() {
                Ok(None) => return Ok(Arc::clone(&running.handle)),
                _ => *slot = None,
            }
        }
        let (program, arg) = self.resolve().ok_or(SidecarError::SidecarUnavailable)?;
        let mut command = Command::new(&program);
        if let Some(arg) = &arg {
            command.arg(arg);
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|_| SidecarError::SidecarUnavailable)?;
        let stdin = child.stdin.take().ok_or(SidecarError::SidecarFailed)?;
        let stdout = child.stdout.take().ok_or(SidecarError::SidecarFailed)?;
        let stderr = child.stderr.take().ok_or(SidecarError::SidecarFailed)?;
        let handle = Arc::new(RunningHandle {
            stdin: Mutex::new(stdin),
            pending: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(1),
            cancelled: AtomicBool::new(false),
        });
        // Drain stderr so a chatty helper can never block on a full
        // pipe. Its text is diagnostic only and is not shown.
        thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for _line in reader.lines() {}
        });
        let reader_handle = Arc::clone(&handle);
        let llm = Arc::clone(&self.llm);
        let sink = Arc::clone(&self.sink);
        let state = Arc::clone(&self.state);
        thread::spawn(move || read_loop(stdout, reader_handle, llm, sink, state));
        *slot = Some(Running {
            handle: Arc::clone(&handle),
            child,
        });
        Ok(handle)
    }
}

impl Drop for SidecarManager {
    fn drop(&mut self) {
        if let Some(mut running) = lock(&self.state).take() {
            let _ = running.child.kill();
            let _ = running.child.wait();
        }
    }
}

/// Reads the helper's stdout until it closes, routing step events to
/// the sink, model requests to handler threads, and job results to
/// their waiting channels.
fn read_loop(
    stdout: impl std::io::Read,
    handle: Arc<RunningHandle>,
    llm: LlmHandler,
    sink: StepSink,
    state: Arc<Mutex<Option<Running>>>,
) {
    let reader = BufReader::new(stdout);
    for line in reader.lines() {
        let Ok(line) = line else { break };
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Ok(value) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        match value.get("type").and_then(Value::as_str) {
            Some("llm_request") => {
                let llm = Arc::clone(&llm);
                let writer = Arc::clone(&handle);
                thread::spawn(move || answer_llm_request(&writer, &llm, &value));
            }
            Some("step") => {
                if let Some(id) = value.get("id").and_then(Value::as_u64) {
                    let index = value.get("index").and_then(Value::as_u64).unwrap_or(0);
                    let code = value
                        .get("code")
                        .and_then(Value::as_str)
                        .map(str::to_owned);
                    let output = value
                        .get("output")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_owned();
                    sink(id, index as u32, code, output);
                }
            }
            _ => {
                if let Some(id) = value.get("id").and_then(Value::as_u64) {
                    let sender = lock(&handle.pending).remove(&id);
                    if let Some(sender) = sender {
                        let _ = sender.send(job_result(&value));
                    }
                }
            }
        }
    }
    // The process ended. Forget it first, so the next job starts a
    // fresh copy, then fail everything still outstanding.
    {
        let mut slot = lock(&state);
        if slot
            .as_ref()
            .is_some_and(|running| Arc::ptr_eq(&running.handle, &handle))
        {
            *slot = None;
        }
    }
    let error = if handle.cancelled.load(Ordering::SeqCst) {
        SidecarError::Cancelled
    } else {
        SidecarError::SidecarFailed
    };
    drain(&handle, error);
}

fn answer_llm_request(handle: &RunningHandle, llm: &LlmHandler, value: &Value) {
    let call_id = value.get("call_id").and_then(Value::as_u64).unwrap_or(0);
    let model_id = value.get("model_id").and_then(Value::as_str).unwrap_or("");
    let mut messages = Vec::new();
    if let Some(items) = value.get("messages").and_then(Value::as_array) {
        for item in items {
            let role = match item.get("role").and_then(Value::as_str) {
                Some("system") => Role::System,
                Some("assistant") => Role::Assistant,
                _ => Role::User,
            };
            let content = item.get("content").and_then(Value::as_str).unwrap_or("");
            messages.push(ContextLine {
                role,
                content: content.to_owned(),
            });
        }
    }
    let reply = match llm(model_id, &messages) {
        Ok(content) => json!({ "call_id": call_id, "result": { "content": content } }),
        Err(error) => json!({ "call_id": call_id, "error": { "code": error.as_str() } }),
    };
    let _ = write_json(handle, &reply);
}

fn job_result(value: &Value) -> Result<String, SidecarError> {
    if let Some(error) = value.get("error") {
        let code = error.get("code").and_then(Value::as_str).unwrap_or("");
        return Err(SidecarError::from_code(code));
    }
    value
        .get("result")
        .and_then(|result| result.get("answer"))
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or(SidecarError::SidecarFailed)
}

fn drain(handle: &RunningHandle, error: SidecarError) {
    let waiting: Vec<_> = lock(&handle.pending).drain().map(|(_, tx)| tx).collect();
    for tx in waiting {
        let _ = tx.send(Err(error));
    }
}

fn write_json(handle: &RunningHandle, value: &Value) -> Result<(), SidecarError> {
    let mut line =
        serde_json::to_string(value).map_err(|_| SidecarError::SidecarFailed)?;
    line.push('\n');
    let mut stdin = lock(&handle.stdin);
    stdin
        .write_all(line.as_bytes())
        .map_err(|_| SidecarError::SidecarFailed)?;
    stdin.flush().map_err(|_| SidecarError::SidecarFailed)
}

#[cfg(test)]
#[path = "sidecar_tests.rs"]
mod tests;
