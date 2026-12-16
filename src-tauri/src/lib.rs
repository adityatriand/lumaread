mod catalog;
mod download;
mod update;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_quoteshare::init())
        .plugin(tauri_plugin_readaloud::init())
        .plugin(tauri_plugin_lansync::init())
        .invoke_handler(tauri::generate_handler![
            catalog::catalog_link,
            catalog::catalog_search,
            catalog::custom_search,
            download::download_book,
            download::cancel_download,
            download::download_folder,
            update::check_update,
            update::install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
