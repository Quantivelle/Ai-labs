use super::*;
use crate::db::chats::Message;
use std::io::Cursor;
use std::sync::atomic::AtomicBool;

fn message(id: i64, role: Role, content: &str) -> Message {
    Message {
        id,
        chat_id: 1,
        role,
        content: content.to_owned(),
        created_at: 0,
    }
}

#[test]
fn tokens_are_estimated_conservatively() {
    assert_eq!(estimate_tokens(""), 0);
    assert_eq!(estimate_tokens("ab"), 1);
    assert_eq!(estimate_tokens("abc"), 1);
    assert_eq!(estimate_tokens("abcd"), 2);
    assert_eq!(estimate_tokens("abcdef"), 2);
}

#[test]
fn the_window_keeps_the_newest_messages_that_fit() {
    // Context 40, budget 30. Each 30-char message costs 10 + 4 overhead.
    let messages = vec![
        message(1, Role::User, &"a".repeat(30)),
        message(2, Role::Assistant, &"b".repeat(30)),
        message(3, Role::User, &"c".repeat(30)),
    ];
    let window = build_context(&messages, 40);
    assert_eq!(window.len(), 2);
    assert_eq!(window[0].role, Role::Assistant);
    assert_eq!(window[1].content, "c".repeat(30));
}

#[test]
fn the_newest_message_is_always_kept() {
    let messages = vec![message(1, Role::User, &"a".repeat(3000))];
    let window = build_context(&messages, 40);
    assert_eq!(window.len(), 1);
    assert!(!fits_context(&messages[0].content, 40));
    assert!(fits_context("hello", 40));
}

#[test]
fn stream_lines_give_text_done_or_ignore() {
    let delta = "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}";
    assert_eq!(
        parse_sse_line(delta),
        Ok(SseLine::Text("Hel".to_owned()))
    );
    assert!(matches!(parse_sse_line("data: [DONE]"), Ok(SseLine::Done)));
    assert!(matches!(parse_sse_line(": keep-alive"), Ok(SseLine::Ignore)));
    assert!(matches!(parse_sse_line(""), Ok(SseLine::Ignore)));
    let no_text = "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\"}}]}";
    assert!(matches!(parse_sse_line(no_text), Ok(SseLine::Ignore)));
}

#[test]
fn broken_stream_lines_are_bad_responses() {
    assert_eq!(
        parse_sse_line("data: not json"),
        Err(ChatError::BadResponse)
    );
    let provider_error = "data: {\"error\":{\"message\":\"boom\"}}";
    assert_eq!(parse_sse_line(provider_error), Err(ChatError::ServerError));
}


#[test]
fn a_stream_is_read_to_its_end() {
    let body = "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\
        data: {\"choices\":[{\"delta\":{\"content\":\"lo\"}}]}\n\
        data: [DONE]\n";
    let mut reader = Cursor::new(body);
    let mut seen = Vec::new();
    let outcome = read_stream(&mut reader, &AtomicBool::new(false), &mut |text| {
        seen.push(text.to_owned());
    });
    assert_eq!(outcome.text, "Hello");
    assert_eq!(outcome.end, Ok(StreamEnd::Done));
    assert_eq!(seen.len(), 2);
    assert_eq!(seen[0], "Hel");
    assert_eq!(seen[1], "Hello");
}

#[test]
fn a_stopped_stream_keeps_what_arrived() {
    let body = "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n";
    let mut reader = Cursor::new(body);
    let outcome = read_stream(&mut reader, &AtomicBool::new(true), &mut |_| {});
    assert_eq!(outcome.text, "");
    assert_eq!(outcome.end, Ok(StreamEnd::Cancelled));
}

#[test]
fn a_broken_stream_keeps_the_partial_reply() {
    let body = "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n\
        data: not json\n";
    let mut reader = Cursor::new(body);
    let outcome = read_stream(&mut reader, &AtomicBool::new(false), &mut |_| {});
    assert_eq!(outcome.text, "Hel");
    assert_eq!(outcome.end, Err(ChatError::BadResponse));
}

#[test]
fn statuses_map_to_plain_failures() {
    assert_eq!(error_for_status(401), ChatError::InvalidKey);
    assert_eq!(
        error_for_status(402),
        ChatError::InsufficientCredits
    );
    assert_eq!(error_for_status(404), ChatError::ModelUnavailable);
    assert_eq!(error_for_status(429), ChatError::RateLimited);
    assert_eq!(error_for_status(503), ChatError::ServerError);
    assert_eq!(error_for_status(400), ChatError::BadResponse);
}

#[test]
fn titles_come_from_the_first_message() {
    assert_eq!(chat_title("  Hello world\nsecond line"), "Hello world");
    assert_eq!(chat_title("   \nnext"), "Chat");
    assert_eq!(chat_title(&"x".repeat(100)).chars().count(), 60);
}
