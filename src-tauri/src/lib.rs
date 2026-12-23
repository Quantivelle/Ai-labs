mod commands;
mod documents;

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
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        // Used only from Rust. No capability grants the UI its commands.
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![commands::documents::open_document])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        eprintln!("AI Labs could not start: {error}");
        std::process::exit(1);
    }
}
