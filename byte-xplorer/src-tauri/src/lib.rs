mod fs_commands;
mod plugins;

use plugins::PluginRegistry;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .register_uri_scheme_protocol("bxplugin", |ctx, request| {
            plugins::handle_bxplugin_request(ctx.app_handle(), request)
        })
        .setup(|app| {
            let loaded = plugins::load_all_plugins(app.handle());
            app.manage(PluginRegistry::new(loaded));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            plugins::list_plugins,
            fs_commands::get_default_root_dir,
            fs_commands::validate_dir,
            fs_commands::read_dir_entries,
            fs_commands::get_file_meta,
            fs_commands::read_file_slice,
            fs_commands::get_folder_summary,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
