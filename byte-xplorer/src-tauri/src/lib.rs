mod fs_commands;
mod plugins;
mod settings_db;

use plugins::PluginRegistry;
use settings_db::SettingsDb;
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
            let db = SettingsDb::open_for_app(app.handle())
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
            app.manage(db);
            let loaded = plugins::load_all_plugins(app.handle());
            app.manage(PluginRegistry::new(loaded));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            plugins::list_plugins,
            fs_commands::get_default_root_dir,
            fs_commands::list_drives,
            fs_commands::validate_dir,
            fs_commands::read_dir_entries,
            fs_commands::get_file_meta,
            fs_commands::read_file_slice,
            fs_commands::get_folder_summary,
            fs_commands::create_folder,
            fs_commands::rename_entry,
            fs_commands::delete_entry,
            fs_commands::restore_deleted,
            settings_db::load_persisted_state,
            settings_db::save_app_settings,
            settings_db::save_favorites,
            settings_db::save_last_root_dir,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
