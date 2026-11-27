mod ai;
mod commands;
mod file_associations;
mod file_open;
mod fonts;
mod keyring;
mod menu;
mod recent_files;
mod sharing;
mod spaces;
use tauri::Manager;

use std::sync::Mutex;
use std::time::Duration;

use tokio_util::sync::CancellationToken;

use ai::HttpClient;
use commands::ai::CancelState;
use file_open::PendingFileOpen;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(PendingFileOpen(Mutex::new(None)))
        // Shared `reqwest::Client` so every AI provider request reuses one
        // connection pool instead of paying TLS/DNS setup per request.
        //
        // A connect timeout, but deliberately no total request timeout: a
        // chat stream is open for as long as the model keeps writing, so a
        // deadline on the whole request would cut off long replies. An
        // unreachable host is the case worth bounding — without this it
        // sits in the OS's own connect retry for well over a minute with
        // the panel simply spinning. `expect` matches `Client::new()`,
        // which panics on the same TLS-backend failure.
        .manage(HttpClient(
            reqwest::Client::builder()
                .connect_timeout(Duration::from_secs(10))
                .build()
                .expect("TLS backend failed to initialize"),
        ))
        // Holds the `CancellationToken` for the in-flight AI stream, if any,
        // so `cancel_ai_stream` can stop it and a new `send_ai_message` call
        // can supersede it. `None` means no stream is currently running.
        .manage(CancelState(Mutex::new(None::<CancellationToken>)))
        .invoke_handler(tauri::generate_handler![
            file_associations::file_association_status,
            file_associations::set_default_diagram_viewer,
            sharing::export_space_zip,
            sharing::import_space_zip,
            spaces::list_spaces,
            spaces::connect_space,
            spaces::manage_space,
            spaces::space_files,
            spaces::save_space_diagram,
            spaces::space_context,
            recent_files::record_recent_file,
            fonts::list_monospace_fonts,
            file_open::take_pending_file_open,
            commands::ai::list_ai_providers,
            commands::ai::save_ai_api_key,
            commands::ai::delete_ai_api_key,
            commands::ai::test_ai_provider,
            commands::ai::send_ai_message,
            commands::ai::cancel_ai_stream,
        ])
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            // Explicitly keep native window decorations aligned with the bundled icon.
            if let Some(icon) = app.default_window_icon() {
                for window in app.webview_windows().values() {
                    window.set_icon(icon.clone())?;
                }
            }

            // Must run before the webview mounts: the frontend drains the
            // buffered path once on mount, and there is no second chance.
            #[cfg(not(any(target_os = "macos", target_os = "ios", target_os = "android")))]
            file_open::handle_cli_file_open(app.handle());

            app.manage(recent_files::load(app.handle()));
            let app_menu = menu::build_menu(app.handle())?;
            app.set_menu(app_menu)?;

            Ok(())
        })
        .on_menu_event(|app, event| {
            menu::handle_menu_event(app, event);
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|_app_handle, _event| {
        #[cfg(any(target_os = "macos", target_os = "ios", target_os = "android"))]
        if let tauri::RunEvent::Opened { urls } = _event {
            file_open::handle_opened_urls(_app_handle, urls);
        }
    });
}
