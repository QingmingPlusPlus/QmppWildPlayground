use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager, Runtime};

const DB_FILE_NAME: &str = "bytexplorer.db";

#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct StoredSettings {
    pub language: Option<String>,
    pub theme_mode: Option<String>,
    pub accent: Option<String>,
    pub font_size: Option<u8>,
    pub default_folder_path: Option<String>,
    pub icon_theme: Option<String>,
    pub plugins: HashMap<String, bool>,
}

fn default_font_size() -> u8 {
    13
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettingsInput {
    pub language: String,
    pub theme_mode: String,
    pub accent: String,
    #[serde(default = "default_font_size")]
    pub font_size: u8,
    pub default_folder_path: String,
    pub icon_theme: String,
    #[serde(default)]
    pub plugins: HashMap<String, bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteFolder {
    pub path: String,
    pub alias: String,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AppPersistenceSnapshot {
    pub settings: StoredSettings,
    pub favorites: Vec<FavoriteFolder>,
    pub last_root_dir: Option<String>,
}

pub struct SettingsDb {
    conn: Mutex<Connection>,
}

impl SettingsDb {
    pub fn open_for_app<R: Runtime>(app: &AppHandle<R>) -> Result<Self, String> {
        let base_dir = app
            .path()
            .app_data_dir()
            .or_else(|_| app.path().app_config_dir())
            .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;

        fs::create_dir_all(&base_dir)
            .map_err(|e| format!("Failed to create app data directory: {e}"))?;

        Self::open_at(&base_dir.join(DB_FILE_NAME))
    }

    pub fn open_at(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create database directory: {e}"))?;
            }
        }

        let conn = Connection::open(path)
            .map_err(|e| format!("Failed to open settings database {}: {e}", path.display()))?;
        init_schema(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("Failed to open in-memory settings database: {e}"))?;
        init_schema(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn load_snapshot(&self) -> Result<AppPersistenceSnapshot, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Settings database lock poisoned".to_string())?;

        let mut settings = StoredSettings::default();
        let mut last_root_dir: Option<String> = None;

        {
            let mut stmt = conn
                .prepare("SELECT key, value FROM app_settings")
                .map_err(|e| format!("Failed to prepare app_settings query: {e}"))?;
            let rows = stmt
                .query_map([], |row| {
                    let key: String = row.get(0)?;
                    let value: String = row.get(1)?;
                    Ok((key, value))
                })
                .map_err(|e| format!("Failed to query app_settings: {e}"))?;

            for row in rows {
                let (key, value) = row.map_err(|e| format!("Failed to read app_settings row: {e}"))?;
                match key.as_str() {
                    "language" if is_valid_language(&value) => {
                        settings.language = Some(value);
                    }
                    "theme_mode" if is_valid_theme_mode(&value) => {
                        settings.theme_mode = Some(value);
                    }
                    "accent" if is_valid_accent(&value) => {
                        settings.accent = Some(value);
                    }
                    "font_size" => {
                        if let Ok(parsed) = value.parse::<u8>() {
                            if (10..=24).contains(&parsed) {
                                settings.font_size = Some(parsed);
                            }
                        }
                    }
                    "default_folder_path" => {
                        settings.default_folder_path = Some(value);
                    }
                    "icon_theme" if is_valid_icon_theme(&value) => {
                        settings.icon_theme = Some(value);
                    }
                    "last_root_dir" => {
                        let trimmed = value.trim();
                        if !trimmed.is_empty() {
                            last_root_dir = Some(trimmed.to_string());
                        }
                    }
                    _ => {}
                }
            }
        }

        {
            let mut stmt = conn
                .prepare("SELECT plugin_id, enabled FROM plugin_settings")
                .map_err(|e| format!("Failed to prepare plugin_settings query: {e}"))?;
            let rows = stmt
                .query_map([], |row| {
                    let plugin_id: String = row.get(0)?;
                    let enabled: i64 = row.get(1)?;
                    Ok((plugin_id, enabled != 0))
                })
                .map_err(|e| format!("Failed to query plugin_settings: {e}"))?;

            for row in rows {
                let (plugin_id, enabled) =
                    row.map_err(|e| format!("Failed to read plugin_settings row: {e}"))?;
                settings.plugins.insert(plugin_id, enabled);
            }
        }

        let mut favorites = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT path, alias FROM favorite_folders ORDER BY sort_order ASC")
                .map_err(|e| format!("Failed to prepare favorite_folders query: {e}"))?;
            let rows = stmt
                .query_map([], |row| {
                    let path: String = row.get(0)?;
                    let alias: String = row.get(1)?;
                    Ok(FavoriteFolder { path, alias })
                })
                .map_err(|e| format!("Failed to query favorite_folders: {e}"))?;

            for row in rows {
                favorites.push(
                    row.map_err(|e| format!("Failed to read favorite_folders row: {e}"))?,
                );
            }
        }

        Ok(AppPersistenceSnapshot {
            settings,
            favorites,
            last_root_dir,
        })
    }

    pub fn save_settings(&self, settings: &AppSettingsInput) -> Result<(), String> {
        if !is_valid_language(&settings.language) {
            return Err(format!("Unsupported language: {}", settings.language));
        }
        if !is_valid_theme_mode(&settings.theme_mode) {
            return Err(format!("Unsupported theme mode: {}", settings.theme_mode));
        }
        if !is_valid_accent(&settings.accent) {
            return Err(format!("Unsupported accent color: {}", settings.accent));
        }
        if !is_valid_icon_theme(&settings.icon_theme) {
            return Err(format!("Unsupported icon theme: {}", settings.icon_theme));
        }
        if !(10..=24).contains(&settings.font_size) {
            return Err(format!("Unsupported font size: {}", settings.font_size));
        }

        let now = now_ms();
        let mut conn = self
            .conn
            .lock()
            .map_err(|_| "Settings database lock poisoned".to_string())?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to begin settings transaction: {e}"))?;

        {
            let mut upsert_stmt = tx
                .prepare(
                    "INSERT INTO app_settings (key, value, updated_at)
                     VALUES (?1, ?2, ?3)
                     ON CONFLICT(key) DO UPDATE SET
                       value = excluded.value,
                       updated_at = excluded.updated_at",
                )
                .map_err(|e| format!("Failed to prepare settings upsert: {e}"))?;

            let font_size_value = settings.font_size.to_string();
            let pairs = [
                ("language", settings.language.as_str()),
                ("theme_mode", settings.theme_mode.as_str()),
                ("accent", settings.accent.as_str()),
                ("font_size", font_size_value.as_str()),
                ("default_folder_path", settings.default_folder_path.as_str()),
                ("icon_theme", settings.icon_theme.as_str()),
            ];

            for (key, value) in pairs {
                upsert_stmt
                    .execute(params![key, value, now])
                    .map_err(|e| format!("Failed to save setting {key}: {e}"))?;
            }
        }

        tx.execute("DELETE FROM plugin_settings", [])
            .map_err(|e| format!("Failed to clear plugin settings: {e}"))?;

        {
            let mut plugin_stmt = tx
                .prepare(
                    "INSERT INTO plugin_settings (plugin_id, enabled, updated_at)
                     VALUES (?1, ?2, ?3)
                     ON CONFLICT(plugin_id) DO UPDATE SET
                       enabled = excluded.enabled,
                       updated_at = excluded.updated_at",
                )
                .map_err(|e| format!("Failed to prepare plugin settings insert: {e}"))?;

            for (plugin_id, enabled) in &settings.plugins {
                let clean_id = plugin_id.trim();
                if clean_id.is_empty() {
                    continue;
                }
                let flag: i64 = if *enabled { 1 } else { 0 };
                plugin_stmt
                    .execute(params![clean_id, flag, now])
                    .map_err(|e| format!("Failed to save plugin setting {clean_id}: {e}"))?;
            }
        }

        tx.commit()
            .map_err(|e| format!("Failed to commit settings transaction: {e}"))?;

        Ok(())
    }

    pub fn save_favorites(&self, favorites: &[FavoriteFolder]) -> Result<(), String> {
        let now = now_ms();
        let mut conn = self
            .conn
            .lock()
            .map_err(|_| "Settings database lock poisoned".to_string())?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed to begin favorites transaction: {e}"))?;

        tx.execute("DELETE FROM favorite_folders", [])
            .map_err(|e| format!("Failed to clear favorite folders: {e}"))?;

        {
            let mut insert_stmt = tx
                .prepare(
                    "INSERT INTO favorite_folders (path, alias, sort_order, updated_at)
                     VALUES (?1, ?2, ?3, ?4)",
                )
                .map_err(|e| format!("Failed to prepare favorite insert: {e}"))?;

            let mut seen = HashSet::new();
            let mut sort_order = 0i64;
            for item in favorites {
                let clean_path = item.path.trim();
                if clean_path.is_empty() {
                    continue;
                }
                let canonical = canonical_favorite_key(clean_path);
                if !seen.insert(canonical) {
                    continue;
                }
                let clean_alias = item.alias.trim();
                insert_stmt
                    .execute(params![clean_path, clean_alias, sort_order, now])
                    .map_err(|e| format!("Failed to save favorite folder {clean_path}: {e}"))?;
                sort_order += 1;
            }
        }

        tx.commit()
            .map_err(|e| format!("Failed to commit favorites transaction: {e}"))?;

        Ok(())
    }

    pub fn save_last_root_dir(&self, path: Option<&str>) -> Result<(), String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "Settings database lock poisoned".to_string())?;

        match path.map(str::trim).filter(|p| !p.is_empty()) {
            Some(clean_path) => {
                let now = now_ms();
                conn.execute(
                    "INSERT INTO app_settings (key, value, updated_at)
                     VALUES ('last_root_dir', ?1, ?2)
                     ON CONFLICT(key) DO UPDATE SET
                       value = excluded.value,
                       updated_at = excluded.updated_at",
                    params![clean_path, now],
                )
                .map_err(|e| format!("Failed to save last_root_dir: {e}"))?;
            }
            None => {
                conn.execute("DELETE FROM app_settings WHERE key = 'last_root_dir'", [])
                    .map_err(|e| format!("Failed to clear last_root_dir: {e}"))?;
            }
        }

        Ok(())
    }
}

fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA foreign_keys = ON;
        PRAGMA busy_timeout = 5000;

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS plugin_settings (
            plugin_id TEXT PRIMARY KEY,
            enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS favorite_folders (
            path TEXT PRIMARY KEY,
            alias TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        ",
    )
    .map_err(|e| format!("Failed to initialize settings schema: {e}"))
}

fn is_valid_language(value: &str) -> bool {
    matches!(value, "en" | "zh-CN" | "zh-TW")
}

fn is_valid_theme_mode(value: &str) -> bool {
    matches!(value, "system" | "light" | "dark")
}

fn is_valid_accent(value: &str) -> bool {
    matches!(value, "zinc" | "slate" | "blue" | "emerald" | "amber")
}

fn is_valid_icon_theme(value: &str) -> bool {
    matches!(value, "outline" | "duotone" | "filled" | "badge")
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn canonical_favorite_key(path: &str) -> String {
    let trimmed = path.trim();
    if cfg!(windows) {
        let mut normalized = trimmed.replace('/', "\\");
        while normalized.ends_with('\\') {
            let bytes = normalized.as_bytes();
            if bytes.len() == 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
                break;
            }
            if normalized == "\\\\" {
                break;
            }
            normalized.pop();
        }
        normalized.to_lowercase()
    } else {
        let mut normalized = trimmed.to_string();
        while normalized.len() > 1 && normalized.ends_with('/') {
            normalized.pop();
        }
        normalized
    }
}

#[tauri::command]
pub fn load_persisted_state(
    db: tauri::State<'_, SettingsDb>,
) -> Result<AppPersistenceSnapshot, String> {
    db.load_snapshot()
}

#[tauri::command]
pub fn save_app_settings(
    db: tauri::State<'_, SettingsDb>,
    settings: AppSettingsInput,
) -> Result<(), String> {
    db.save_settings(&settings)
}

#[tauri::command]
pub fn save_favorites(
    db: tauri::State<'_, SettingsDb>,
    favorites: Vec<FavoriteFolder>,
) -> Result<(), String> {
    db.save_favorites(&favorites)
}

#[tauri::command]
pub fn save_last_root_dir(
    db: tauri::State<'_, SettingsDb>,
    path: Option<String>,
) -> Result<(), String> {
    db.save_last_root_dir(path.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn make_temp_db_path(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time")
            .as_nanos();
        std::env::temp_dir()
            .join(format!("bx_settings_test_{label}_{}_{}", std::process::id(), nanos))
            .join(DB_FILE_NAME)
    }

    fn valid_settings_input() -> AppSettingsInput {
        let mut plugins = HashMap::new();
        plugins.insert("png-inspector".to_string(), false);
        plugins.insert("text-viewer".to_string(), true);

        AppSettingsInput {
            language: "zh-CN".to_string(),
            theme_mode: "dark".to_string(),
            accent: "blue".to_string(),
            font_size: 15,
            default_folder_path: r"D:\workspace\demo".to_string(),
            icon_theme: "duotone".to_string(),
            plugins,
        }
    }

    #[test]
    fn fresh_db_returns_empty_snapshot() {
        let db = SettingsDb::open_in_memory().expect("open in-memory db");
        let snapshot = db.load_snapshot().expect("load snapshot");

        assert_eq!(snapshot.settings, StoredSettings::default());
        assert!(snapshot.favorites.is_empty());
        assert_eq!(snapshot.last_root_dir, None);
    }

    #[test]
    fn round_trips_settings_across_disk_reopen() {
        let db_path = make_temp_db_path("round_trip");
        let parent_dir = db_path.parent().unwrap().to_path_buf();

        {
            let db = SettingsDb::open_at(&db_path).expect("open db");
            db.save_settings(&valid_settings_input())
                .expect("save settings");
            db.save_last_root_dir(Some(r"D:\workspace\last"))
                .expect("save last root dir");
        }

        // Reopen existing DB to verify schema idempotency and on-disk persistence.
        let reopened = SettingsDb::open_at(&db_path).expect("reopen db");
        let snapshot = reopened.load_snapshot().expect("load snapshot");

        assert_eq!(snapshot.settings.language.as_deref(), Some("zh-CN"));
        assert_eq!(snapshot.settings.theme_mode.as_deref(), Some("dark"));
        assert_eq!(snapshot.settings.accent.as_deref(), Some("blue"));
        assert_eq!(snapshot.settings.font_size, Some(15));
        assert_eq!(
            snapshot.settings.default_folder_path.as_deref(),
            Some(r"D:\workspace\demo")
        );
        assert_eq!(snapshot.settings.icon_theme.as_deref(), Some("duotone"));
        assert_eq!(snapshot.settings.plugins.get("png-inspector"), Some(&false));
        assert_eq!(snapshot.settings.plugins.get("text-viewer"), Some(&true));
        assert_eq!(
            snapshot.last_root_dir.as_deref(),
            Some(r"D:\workspace\last")
        );

        drop(reopened);
        let _ = fs::remove_dir_all(&parent_dir);
    }

    #[test]
    fn resetting_settings_clears_plugins_and_preserves_last_root_and_favorites() {
        let db = SettingsDb::open_in_memory().expect("open db");
        db.save_settings(&valid_settings_input())
            .expect("save settings");
        db.save_last_root_dir(Some(r"C:\projects"))
            .expect("save last root dir");
        db.save_favorites(&[FavoriteFolder {
            path: r"C:\fav".to_string(),
            alias: "Fav".to_string(),
        }])
        .expect("save favorites");

        let reset = AppSettingsInput {
            language: "en".to_string(),
            theme_mode: "system".to_string(),
            accent: "zinc".to_string(),
            font_size: 13,
            default_folder_path: String::new(),
            icon_theme: "outline".to_string(),
            plugins: HashMap::new(),
        };
        db.save_settings(&reset).expect("save reset settings");

        let snapshot = db.load_snapshot().expect("load snapshot");
        assert_eq!(snapshot.settings.language.as_deref(), Some("en"));
        assert!(snapshot.settings.plugins.is_empty());
        assert_eq!(snapshot.last_root_dir.as_deref(), Some(r"C:\projects"));
        assert_eq!(
            snapshot.favorites,
            vec![FavoriteFolder {
                path: r"C:\fav".to_string(),
                alias: "Fav".to_string(),
            }]
        );
    }

    #[test]
    fn rejects_invalid_enum_on_save_and_ignores_invalid_values_on_load() {
        let db = SettingsDb::open_in_memory().expect("open db");

        let mut bad = valid_settings_input();
        bad.theme_mode = "solarized".to_string();
        assert!(db.save_settings(&bad).is_err());

        let mut bad_font = valid_settings_input();
        bad_font.font_size = 99;
        assert!(db.save_settings(&bad_font).is_err());

        {
            let conn = db.conn.lock().unwrap();
            conn.execute(
                "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, 0)",
                params!["language", "fr"],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, 0)",
                params!["accent", "neon-pink"],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, 0)",
                params!["icon_theme", "glass"],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, 0)",
                params!["font_size", "99"],
            )
            .unwrap();
        }

        let snapshot = db.load_snapshot().expect("load snapshot");
        assert_eq!(snapshot.settings.language, None);
        assert_eq!(snapshot.settings.accent, None);
        assert_eq!(snapshot.settings.icon_theme, None);
        assert_eq!(snapshot.settings.font_size, None);
    }

    #[test]
    fn save_favorites_deduplicates_trims_skips_blanks_and_replaces() {
        let db = SettingsDb::open_in_memory().expect("open db");
        db.save_favorites(&[FavoriteFolder {
            path: r"C:\old".to_string(),
            alias: "Old".to_string(),
        }])
        .expect("seed favorites");

        let sep_dup = if cfg!(windows) {
            r"d:\folder\Alpha\"
        } else {
            "/folder/Alpha/"
        };
        let first = if cfg!(windows) {
            r"  D:\Folder\alpha  "
        } else {
            "  /folder/Alpha  "
        };
        let second = if cfg!(windows) {
            r"D:\Folder\beta"
        } else {
            "/folder/beta"
        };

        db.save_favorites(&[
            FavoriteFolder {
                path: "   ".to_string(),
                alias: "Blank".to_string(),
            },
            FavoriteFolder {
                path: first.to_string(),
                alias: "  Primary  ".to_string(),
            },
            FavoriteFolder {
                path: sep_dup.to_string(),
                alias: "Duplicate".to_string(),
            },
            FavoriteFolder {
                path: second.to_string(),
                alias: String::new(),
            },
        ])
        .expect("save favorites");

        let snapshot = db.load_snapshot().expect("load snapshot");
        assert_eq!(
            snapshot.favorites,
            vec![
                FavoriteFolder {
                    path: first.trim().to_string(),
                    alias: "Primary".to_string(),
                },
                FavoriteFolder {
                    path: second.to_string(),
                    alias: String::new(),
                },
            ]
        );
    }

    #[test]
    fn save_last_root_dir_sets_updates_and_clears_without_affecting_other_keys() {
        let db = SettingsDb::open_in_memory().expect("open db");
        db.save_settings(&valid_settings_input())
            .expect("save settings");

        db.save_last_root_dir(Some(r"D:\one")).expect("set one");
        assert_eq!(
            db.load_snapshot().unwrap().last_root_dir.as_deref(),
            Some(r"D:\one")
        );

        db.save_last_root_dir(Some(r"  D:\two  ")).expect("set two");
        assert_eq!(
            db.load_snapshot().unwrap().last_root_dir.as_deref(),
            Some(r"D:\two")
        );

        db.save_last_root_dir(Some("   ")).expect("clear blank");
        let after_blank = db.load_snapshot().unwrap();
        assert_eq!(after_blank.last_root_dir, None);
        assert_eq!(after_blank.settings.language.as_deref(), Some("zh-CN"));

        db.save_last_root_dir(Some(r"D:\three")).expect("set three");
        db.save_last_root_dir(None).expect("clear none");
        let after_none = db.load_snapshot().unwrap();
        assert_eq!(after_none.last_root_dir, None);
        assert_eq!(after_none.settings.accent.as_deref(), Some("blue"));
    }
}
