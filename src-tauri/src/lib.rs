mod chat;
mod commands;
mod db;
mod documents;
mod keys;
mod models;
mod sidecar;
#[cfg(test)]
mod test_support;

use tauri::{Emitter, Manager};

use sidecar::SidecarError;

use db::Database;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }

            let path = app.path().app_data_dir()?.join(db::DATABASE_FILE);
            app.manage(Database::new(path));
            app.manage(keys::KeyService::new_default());
            app.manage(chat::ActiveGeneration::new());
            // The desktop Python sidecar. Its model calls come back
            // into Rust, so the key never enters that process.
            let llm_handle = app.handle().clone();
            let llm: sidecar::LlmHandler =
                std::sync::Arc::new(move |model_id, messages| {
                    let key = llm_handle
                        .state::<keys::KeyService>()
                        .get_key()
                        .map_err(SidecarError::from)?
                        .ok_or(SidecarError::NoKey)?;
                    let model = llm_handle
                        .state::<db::Database>()
                        .run(|db| models::cached_free_model(db, model_id))
                        .map_err(SidecarError::from)?;
                    if model.is_none() {
                        return Err(SidecarError::ModelNotFree);
                    }
                    chat::complete_once(&key, model_id, messages)
                        .map_err(SidecarError::from)
                });
            let sink_handle = app.handle().clone();
            let sink: sidecar::StepSink =
                std::sync::Arc::new(move |job_id, index, code, output| {
                    let _ = sink_handle.emit(
                        "sidecar:step",
                        serde_json::json!({
                            "jobId": job_id,
                            "index": index,
                            "code": code,
                            "output": output,
                        }),
                    );
                });
            app.manage(std::sync::Arc::new(sidecar::SidecarManager::new(
                llm, sink,
            )));
            // Open the database early, without delaying the first screen.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn_blocking(move || {
                if let Err(error) = handle.state::<Database>().run(|_| Ok(())) {
                    log::error!("The database is not ready: {error:?}");
                }
            });
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        // Used only from Rust. No capability grants the UI its commands.
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            commands::chat::send_message,
            commands::chat::stop_generation,
            commands::chats::add_message,
            commands::chats::create_chat,
            commands::chats::create_document_chat,
            commands::chats::delete_chat,
            commands::chats::get_document,
            commands::chats::list_chats,
            commands::chats::list_messages,
            commands::chats::remove_document,
            commands::chats::rename_chat,
            commands::chats::share_document,
            commands::documents::open_document,
            commands::keys::delete_openrouter_key,
            commands::keys::get_openrouter_key_status,
            commands::keys::set_openrouter_key,
            commands::models::list_free_models,
            commands::models::refresh_free_models,
            commands::notes::create_note,
            commands::notes::delete_note,
            commands::notes::get_note,
            commands::notes::list_notes,
            commands::notes::update_note,
            commands::sidecar::run_sidecar_job,
            commands::sidecar::sidecar_status,
            commands::sidecar::stop_sidecar_job,
        ])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        eprintln!("AI Labs could not start: {error}");
        std::process::exit(1);
    }
}
