//! Sending chat messages to OpenRouter, with streaming replies.
//!
//! The API key is read here, inside Rust, and is only ever sent to
//! OpenRouter as a header. It never reaches the UI, the logs, or an
//! error message. Replies stream to the UI as coalesced events, so a
//! slow device is not asked to redraw for every incoming token.

use std::io::{BufRead, BufReader, Read};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use rusqlite::Connection;
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::db::chats::{self, MAX_CONTENT_BYTES, Message, Role};
use crate::db::{Database, DatabaseError};
use crate::keys::KeyError;

const CHAT_COMPLETIONS_URL: &str = "https://openrouter.ai/api/v1/chat/completions";
/// A reply stream larger than this is cut off as a bad response.
const MAX_STREAM_BYTES: u64 = 8 * 1024 * 1024;
/// How often the growing reply is sent to the UI, at most.
const FLUSH_EVERY: Duration = Duration::from_millis(100);
/// The most saved messages considered for the request context.
const HISTORY_LIMIT: u32 = 200;
/// Rough per-message cost of role labels and JSON framing.
const MESSAGE_OVERHEAD_TOKENS: i64 = 4;

/// Event names sent to the UI. Payloads are `StreamPayload`,
/// `DonePayload` and `ErrorPayload` below.
pub const STREAM_EVENT: &str = "chat:stream";
pub const DONE_EVENT: &str = "chat:done";
pub const ERROR_EVENT: &str = "chat:error";

/// Why sending or streaming failed, sent to the UI as a code such as
/// `rate_limited`. The UI owns the wording. Text sent by the provider
/// is never included, so an error cannot leak reply or account text.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ChatError {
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
    Busy,
    InvalidInput,
    NotFound,
    Unavailable,
}

impl From<DatabaseError> for ChatError {
    fn from(error: DatabaseError) -> Self {
        match error {
            DatabaseError::InvalidInput => Self::InvalidInput,
            DatabaseError::NotFound => Self::NotFound,
            _ => Self::Unavailable,
        }
    }
}

impl From<KeyError> for ChatError {
    fn from(_error: KeyError) -> Self {
        Self::Unavailable
    }
}

/// The one reply that may be streaming at a time, and its stop flag.
#[derive(Clone, Default)]
pub struct ActiveGeneration {
    current: Arc<Mutex<Option<Arc<AtomicBool>>>>,
}

impl ActiveGeneration {
    pub fn new() -> Self {
        Self::default()
    }

    /// Claims the single slot. `None` when a reply is already streaming.
    pub fn begin(&self) -> Option<Arc<AtomicBool>> {
        let flag = Arc::new(AtomicBool::new(false));
        let mut slot = self.current.lock().unwrap_or_else(PoisonError::into_inner);
        if slot.is_some() {
            None
        } else {
            *slot = Some(Arc::clone(&flag));
            Some(flag)
        }
    }

    /// Releases the slot, but only the generation that claimed it.
    pub fn end(&self, flag: &Arc<AtomicBool>) {
        let mut slot = self.current.lock().unwrap_or_else(PoisonError::into_inner);
        if slot
            .as_ref()
            .is_some_and(|active| Arc::ptr_eq(active, flag))
        {
            *slot = None;
        }
    }

    /// Asks the streaming generation, if any, to stop.
    pub fn cancel(&self) {
        let slot = self.current.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(flag) = slot.as_ref() {
            flag.store(true, Ordering::Relaxed);
        }
    }
}

/// One saved message as sent to the model.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ContextLine {
    pub role: Role,
    pub content: String,
}

/// A rough token count: about three characters per token. Deliberately
/// conservative, so non-English text (which tokenizes less densely)
/// still fits. No tokenizer dependency stays small on low-end devices.
pub fn estimate_tokens(text: &str) -> i64 {
    (text.chars().count() as i64 + 2) / 3
}

fn message_cost(content: &str) -> i64 {
    estimate_tokens(content) + MESSAGE_OVERHEAD_TOKENS
}

/// History gets three quarters of the model's context; the rest is
/// left for the reply.
pub fn context_budget(context_length: i64) -> i64 {
    (context_length * 3 / 4).max(1)
}

/// Whether one new message fits the budget on its own.
pub fn fits_context(content: &str, context_length: i64) -> bool {
    message_cost(content) <= context_budget(context_length)
}

/// Whether a consented document prefix and a question fit the budget
/// together. Checked before anything is saved or sent.
pub fn document_fits(name: &str, shared: &str, question: &str, context_length: i64) -> bool {
    let line = document_system_line(name, shared);
    message_cost(&line) + message_cost(question) <= context_budget(context_length)
}

/// The system line that carries a shared document into the request. It
/// exists only in the request, never in the saved history. The file name
/// is display text, so quotes and control characters are flattened out.
pub fn document_system_line(name: &str, shared: &str) -> String {
    let name: String = name
        .chars()
        .map(|ch| {
            if ch == '"' || ch.is_control() {
                ' '
            } else {
                ch
            }
        })
        .collect();
    format!(
        "The user shared a document named \"{}\". Answer their questions about it.\n\n{}",
        name.trim(),
        shared
    )
}

/// Picks the newest saved messages that fit within `budget` tokens,
/// oldest first. The newest message is always kept; older ones drop
/// out of the request only, never out of the saved history.
fn build_with_budget(messages: &[Message], budget: i64) -> Vec<ContextLine> {
    let mut used = 0;
    let mut picked = Vec::new();
    for message in messages.iter().rev() {
        let cost = message_cost(&message.content);
        if !picked.is_empty() && used + cost > budget {
            break;
        }
        used += cost;
        picked.push(ContextLine {
            role: message.role,
            content: message.content.clone(),
        });
    }
    picked.reverse();
    picked
}

/// One line of the provider's stream, read as plain text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SseLine {
    /// New reply text.
    Text(String),
    /// The provider signalled the end of the reply.
    Done,
    /// Anything else: keep-alive comments, blank lines, and chunks
    /// that carry no text yet.
    Ignore,
}

/// Reads one stream line. Lines that are not `data:` are ignored, so
/// keep-alive comments from the provider are harmless.
pub fn parse_sse_line(line: &str) -> Result<SseLine, ChatError> {
    let Some(data) = line.trim_end().strip_prefix("data:") else {
        return Ok(SseLine::Ignore);
    };
    let data = data.trim();
    if data == "[DONE]" {
        return Ok(SseLine::Done);
    }
    let value: Value = serde_json::from_str(data).map_err(|_| ChatError::BadResponse)?;
    if value.get("error").is_some() {
        return Err(ChatError::ServerError);
    }
    let text = value
        .pointer("/choices/0/delta/content")
        .and_then(Value::as_str);
    Ok(match text {
        Some(text) => SseLine::Text(text.to_owned()),
        None => SseLine::Ignore,
    })
}

/// Maps an HTTP status to the failure the user should be told about.
/// The response body is not read, so provider text cannot leak out.
pub fn error_for_status(status: u16) -> ChatError {
    match status {
        401 => ChatError::InvalidKey,
        402 => ChatError::InsufficientCredits,
        404 => ChatError::ModelUnavailable,
        429 => ChatError::RateLimited,
        500..=599 => ChatError::ServerError,
        _ => ChatError::BadResponse,
    }
}

/// How a stream ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StreamEnd {
    Done,
    Cancelled,
}

/// The reply text so far, and how it ended. The text is returned even
/// on failure, so a partial reply can be kept.
pub struct StreamOutcome {
    pub text: String,
    pub end: Result<StreamEnd, ChatError>,
}

/// Reads a reply stream to its end (or stop, error, or size limit),
/// reporting the growing text through `on_text` after every chunk.
pub fn read_stream<R: BufRead>(
    reader: &mut R,
    cancelled: &AtomicBool,
    on_text: &mut dyn FnMut(&str),
) -> StreamOutcome {
    let mut text = String::new();
    let mut total_bytes: u64 = 0;
    let mut line = String::new();
    loop {
        if cancelled.load(Ordering::Relaxed) {
            return StreamOutcome {
                text,
                end: Ok(StreamEnd::Cancelled),
            };
        }
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) => {
                return StreamOutcome {
                    text,
                    end: Ok(StreamEnd::Done),
                };
            }
            Ok(read) => {
                total_bytes += read as u64;
                if total_bytes > MAX_STREAM_BYTES {
                    return StreamOutcome {
                        text,
                        end: Err(ChatError::BadResponse),
                    };
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => {
                return StreamOutcome {
                    text,
                    end: Err(ChatError::Offline),
                };
            }
        }
        match parse_sse_line(&line) {
            Ok(SseLine::Text(chunk)) => {
                text.push_str(&chunk);
                on_text(&text);
            }
            Ok(SseLine::Done) => {
                return StreamOutcome {
                    text,
                    end: Ok(StreamEnd::Done),
                };
            }
            Ok(SseLine::Ignore) => {}
            Err(error) => {
                return StreamOutcome {
                    text,
                    end: Err(error),
                };
            }
        }
    }
}

/// The reply as saved: capped at the message size limit, on a
/// character boundary.
fn trim_to_limit(text: &str) -> String {
    if text.len() <= MAX_CONTENT_BYTES {
        return text.to_owned();
    }
    let mut end = MAX_CONTENT_BYTES;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_owned()
}

/// The request body. Only the chat messages are sent: no files, no
/// device information, nothing else.
fn request_body(model_id: &str, history: &[ContextLine]) -> String {
    let messages: Vec<Value> = history
        .iter()
        .map(|line| json!({ "role": line.role.as_str(), "content": line.content }))
        .collect();
    json!({ "model": model_id, "messages": messages, "stream": true }).to_string()
}

/// One non-streaming completion, for the sidecar's model calls. The
/// key stays in Rust and only ever travels as a header; failures use
/// the same plain codes as streaming.
pub fn complete_once(
    api_key: &str,
    model_id: &str,
    messages: &[ContextLine],
) -> Result<String, ChatError> {
    let lines: Vec<Value> = messages
        .iter()
        .map(|line| json!({ "role": line.role.as_str(), "content": line.content }))
        .collect();
    let body = json!({ "model": model_id, "messages": lines, "stream": false }).to_string();
    let sent = chat_agent()
        .post(CHAT_COMPLETIONS_URL)
        .header("Authorization", format!("Bearer {api_key}"))
        .content_type("application/json")
        .send(body);
    let mut response = match sent {
        Ok(response) => response,
        Err(error) => {
            log::warn!("The chat request could not be sent: {error}");
            return Err(ChatError::Offline);
        }
    };
    let status = response.status().as_u16();
    if !(200..300).contains(&status) {
        log::warn!("The chat request was answered with status {status}.");
        return Err(error_for_status(status));
    }
    let mut text = String::new();
    response
        .body_mut()
        .as_reader()
        .read_to_string(&mut text)
        .map_err(|_| ChatError::BadResponse)?;
    let value: Value = serde_json::from_str(&text).map_err(|_| ChatError::BadResponse)?;
    value
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .and_then(|choice| choice.get("message"))
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or(ChatError::BadResponse)
}

fn chat_agent() -> ureq::Agent {
    // No overall time limit: a long reply may take minutes. Each phase
    // and each read has its own generous limit instead.
    ureq::Agent::new_with_config(
        ureq::config::Config::builder()
            .https_only(true)
            .http_status_as_error(false)
            .timeout_connect(Some(Duration::from_secs(10)))
            .timeout_recv_response(Some(Duration::from_secs(60)))
            .timeout_per_read(Some(Duration::from_secs(90)))
            .build(),
    )
}

/// What one generation needs. The key travels only inside Rust.
pub struct Generation {
    pub chat_id: i64,
    pub model_id: String,
    pub api_key: String,
    pub history: Vec<ContextLine>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamPayload {
    pub chat_id: i64,
    pub text: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DonePayload {
    pub chat_id: i64,
    /// The saved reply, or `None` when there was nothing to save.
    pub message: Option<Message>,
    pub stopped: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorPayload {
    pub chat_id: i64,
    pub code: ChatError,
}

/// Runs one generation on the calling (background) thread: sends the
/// request, streams the reply to the UI, saves what arrived, and
/// tells the UI how it ended.
pub fn run_generation(app: AppHandle, generation: Generation, cancelled: Arc<AtomicBool>) {
    let chat_id = generation.chat_id;
    let body = request_body(&generation.model_id, &generation.history);
    let sent = chat_agent()
        .post(CHAT_COMPLETIONS_URL)
        .header("Authorization", format!("Bearer {}", generation.api_key))
        .content_type("application/json")
        .send(body);
    let mut response = match sent {
        Ok(response) => response,
        Err(error) => {
            // The error text has no key in it; the key is never logged.
            log::warn!("The chat request could not be sent: {error}");
            let _ = app.emit(
                ERROR_EVENT,
                ErrorPayload {
                    chat_id,
                    code: ChatError::Offline,
                },
            );
            return;
        }
    };
    let status = response.status().as_u16();
    if !(200..300).contains(&status) {
        log::warn!("The chat request was answered with status {status}.");
        let _ = app.emit(
            ERROR_EVENT,
            ErrorPayload {
                chat_id,
                code: error_for_status(status),
            },
        );
        return;
    }

    let mut last_flush = Instant::now();
    let outcome = {
        let mut reader = BufReader::new(response.body_mut().as_reader());
        read_stream(&mut reader, &cancelled, &mut |text| {
            if last_flush.elapsed() >= FLUSH_EVERY {
                last_flush = Instant::now();
                let _ = app.emit(
                    STREAM_EVENT,
                    StreamPayload {
                        chat_id,
                        text: text.to_owned(),
                    },
                );
            }
        })
    };
    let text = trim_to_limit(&outcome.text);
    match outcome.end {
        Ok(StreamEnd::Done) => finish(&app, chat_id, &text, false),
        Ok(StreamEnd::Cancelled) => finish(&app, chat_id, &text, true),
        Err(code) => {
            save_assistant(&app, chat_id, &text);
            let _ = app.emit(ERROR_EVENT, ErrorPayload { chat_id, code });
        }
    }
}

fn finish(app: &AppHandle, chat_id: i64, text: &str, stopped: bool) {
    let message = save_assistant(app, chat_id, text);
    let _ = app.emit(
        DONE_EVENT,
        DonePayload {
            chat_id,
            message,
            stopped,
        },
    );
}

/// Saves the reply (unless it is empty). A partial reply is kept.
fn save_assistant(app: &AppHandle, chat_id: i64, text: &str) -> Option<Message> {
    if text.trim().is_empty() {
        return None;
    }
    let owned = text.to_owned();
    match app
        .state::<Database>()
        .run(|db| chats::add_message(db, chat_id, Role::Assistant, owned, now_ms()))
    {
        Ok(message) => Some(message),
        Err(error) => {
            log::error!("The reply could not be saved: {error:?}");
            None
        }
    }
}

/// The current time in milliseconds since 1970-01-01 UTC.
pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_millis() as i64)
}

/// What preparing a send produced.
pub struct Prepared {
    pub chat_id: i64,
    pub user_message: Message,
    pub history: Vec<ContextLine>,
}

/// Saves the user's message (creating the chat on the first message),
/// then picks the context window that will be sent.
pub fn prepare_send(
    db: &mut Connection,
    chat_id: Option<i64>,
    content: &str,
    context_length: i64,
    now: i64,
) -> Result<Prepared, DatabaseError> {
    let id = match chat_id {
        Some(id) => id,
        None => chats::create_chat(db, &chat_title(content), now)?.id,
    };
    let user_message = chats::add_message(db, id, Role::User, content.to_owned(), now)?;
    let recent = chats::list_recent_messages(db, id, HISTORY_LIMIT)?;

    // A consented document leads the request as a system line that is
    // never saved as a message. Its cost comes off the history budget.
    let system = chats::get_attachment(db, id)?.and_then(|attachment| {
        attachment
            .shared_text
            .as_ref()
            .map(|shared| document_system_line(&attachment.name, shared))
    });
    let budget = match &system {
        Some(line) => context_budget(context_length) - message_cost(line),
        None => context_budget(context_length),
    };
    let mut history = build_with_budget(&recent, budget);
    if let Some(line) = system {
        history.insert(
            0,
            ContextLine {
                role: Role::System,
                content: line,
            },
        );
    }

    Ok(Prepared {
        history,
        chat_id: id,
        user_message,
    })
}

/// A chat's first title: the start of its first message, one line.
pub fn chat_title(content: &str) -> String {
    let first = content.lines().next().unwrap_or("").trim();
    let title: String = first.chars().take(60).collect();
    let title = title.trim();
    if title.is_empty() {
        "Chat".to_owned()
    } else {
        title.to_owned()
    }
}

#[cfg(test)]
#[path = "chat_tests.rs"]
mod tests;
