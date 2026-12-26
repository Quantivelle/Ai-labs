use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Manager};

use super::database::now;
use crate::chat::{self, ActiveGeneration, ChatError, Generation};
use crate::db::Database;
use crate::db::chats::{self, Message};
use crate::keys::KeyService;
use crate::models;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SendReceipt {
    pub chat_id: i64,
    pub message: Message,
}

/// Saves the user's message and starts the reply streaming in the
/// background. The reply itself arrives through `chat:stream`,
/// `chat:done` and `chat:error` events; this only reports whether
/// sending could start, and returns the saved user message.
#[tauri::command]
pub async fn send_message(
    app: AppHandle,
    chat_id: Option<i64>,
    model_id: String,
    content: String,
) -> Result<SendReceipt, ChatError> {
    if content.trim().is_empty() {
        return Err(ChatError::InvalidInput);
    }
    let active: ActiveGeneration = (*app.state::<ActiveGeneration>()).clone();
    let Some(flag) = active.begin() else {
        return Err(ChatError::Busy);
    };
    match start(app, &active, &flag, chat_id, model_id, content).await {
        // The generation thread owns the slot now and releases it.
        Ok(receipt) => Ok(receipt),
        Err(error) => {
            active.end(&flag);
            Err(error)
        }
    }
}

async fn start(
    app: AppHandle,
    active: &ActiveGeneration,
    flag: &Arc<std::sync::atomic::AtomicBool>,
    chat_id: Option<i64>,
    model_id: String,
    content: String,
) -> Result<SendReceipt, ChatError> {
    // The key stays in Rust: read it here, hand it to the thread.
    let api_key = app
        .state::<KeyService>()
        .get_key()
        .map_err(ChatError::from)?
        .ok_or(ChatError::NoKey)?;

    // Only a model on the saved $0 list may be used, whatever the UI
    // asked for. Its context length also bounds the message.
    let lookup_app = app.clone();
    let lookup_id = model_id.clone();
    let model = tauri::async_runtime::spawn_blocking(move || {
        lookup_app
            .state::<Database>()
            .run(|db| models::cached_free_model(db, &lookup_id))
            .map_err(ChatError::from)
    })
    .await
    .map_err(|_| ChatError::Unavailable)??;
    let Some(model) = model else {
        return Err(ChatError::ModelNotFree);
    };
    if !chat::fits_context(&content, model.context_length) {
        return Err(ChatError::TooLong);
    }

    // A consented document rides along as a system line. If it and the
    // question cannot fit together, nothing is saved or sent.
    if let Some(chat_id) = chat_id {
        let lookup_app = app.clone();
        let attachment = tauri::async_runtime::spawn_blocking(move || {
            lookup_app
                .state::<Database>()
                .run(|db| chats::get_attachment(db, chat_id))
                .map_err(ChatError::from)
        })
        .await
        .map_err(|_| ChatError::Unavailable)??;
        if let Some(attachment) = attachment {
            if let Some(shared_text) = &attachment.shared_text {
                let fits = chat::document_fits(
                    &attachment.name,
                    shared_text,
                    &content,
                    model.context_length,
                );
                if !fits {
                    return Err(ChatError::TooLong);
                }
            }
        }
    }

    let save_app = app.clone();
    let save_content = content.clone();
    let context_length = model.context_length;
    let prepared = tauri::async_runtime::spawn_blocking(move || {
        save_app
            .state::<Database>()
            .run(|db| chat::prepare_send(db, chat_id, &save_content, context_length, now()))
            .map_err(ChatError::from)
    })
    .await
    .map_err(|_| ChatError::Unavailable)??;

    let receipt = SendReceipt {
        chat_id: prepared.chat_id,
        message: prepared.user_message.clone(),
    };
    let generation = Generation {
        chat_id: prepared.chat_id,
        model_id,
        api_key,
        history: prepared.history,
    };
    let run_flag = Arc::clone(flag);
    let end_flag = Arc::clone(flag);
    let thread_active = (*active).clone();
    std::thread::spawn(move || {
        chat::run_generation(app, generation, run_flag);
        thread_active.end(&end_flag);
    });
    Ok(receipt)
}

/// Asks the streaming reply, if any, to stop. The partial reply that
/// arrived is kept and reported through the usual done event.
#[tauri::command]
pub fn stop_generation(app: AppHandle) -> Result<(), ChatError> {
    app.state::<ActiveGeneration>().cancel();
    Ok(())
}
