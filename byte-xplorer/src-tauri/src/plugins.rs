use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use tauri::http::{Method, Request, Response, StatusCode};
use tauri::{AppHandle, Manager, Runtime};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PluginMatch {
    #[serde(default)]
    pub extensions: Vec<String>,
    #[serde(default)]
    pub magic_hex: Vec<String>,
    #[serde(default)]
    pub text: bool,
    #[serde(default)]
    pub fallback: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub entry: String,
    #[serde(default)]
    pub style: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub priority: i32,
    #[serde(default)]
    pub r#match: PluginMatch,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDescriptor {
    pub id: String,
    pub name: String,
    pub version: String,
    pub priority: i32,
    pub icon: Option<String>,
    pub r#match: PluginMatch,
    pub entry_url: String,
    pub style_url: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone)]
pub struct LoadedPlugin {
    pub descriptor: PluginDescriptor,
    pub root_dir: PathBuf,
}

pub struct PluginRegistry(pub Mutex<HashMap<String, LoadedPlugin>>);

impl PluginRegistry {
    pub fn new(plugins: HashMap<String, LoadedPlugin>) -> Self {
        Self(Mutex::new(plugins))
    }
}

pub fn is_valid_plugin_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_'))
}

pub fn resolve_safe_plugin_file(root_dir: &Path, rel_path: &str) -> Option<PathBuf> {
    let clean = rel_path.trim_start_matches(['/', '\\']);
    if clean.is_empty() {
        return None;
    }

    let rel = Path::new(clean);
    if rel.is_absolute() {
        return None;
    }
    for comp in rel.components() {
        match comp {
            Component::Normal(_) | Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
        }
    }

    let canonical_root = fs::canonicalize(root_dir).ok()?;
    let target = fs::canonicalize(root_dir.join(rel)).ok()?;
    if !target.starts_with(&canonical_root) || !target.is_file() {
        return None;
    }
    Some(target)
}

pub fn build_plugin_url(plugin_id: &str, rel_path: &str) -> String {
    let clean_rel = rel_path
        .trim()
        .replace('\\', "/")
        .trim_start_matches("./")
        .trim_start_matches('/')
        .to_string();
    if cfg!(target_os = "windows") {
        format!("http://bxplugin.localhost/{plugin_id}/{clean_rel}")
    } else {
        format!("bxplugin://localhost/{plugin_id}/{clean_rel}")
    }
}

fn scan_plugins_in_dir(dir: &Path, source: &str, registry: &mut HashMap<String, LoadedPlugin>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };

    for entry in entries.flatten() {
        let plugin_dir = entry.path();
        if !plugin_dir.is_dir() {
            continue;
        }
        let manifest_path = plugin_dir.join("manifest.json");
        if !manifest_path.is_file() {
            continue;
        }

        let raw_manifest = match fs::read_to_string(&manifest_path) {
            Ok(s) => s,
            Err(err) => {
                eprintln!("[plugins] failed to read {}: {err}", manifest_path.display());
                continue;
            }
        };

        let manifest: PluginManifest = match serde_json::from_str(&raw_manifest) {
            Ok(m) => m,
            Err(err) => {
                eprintln!(
                    "[plugins] malformed manifest {}: {err}",
                    manifest_path.display()
                );
                continue;
            }
        };

        if !is_valid_plugin_id(&manifest.id) {
            eprintln!(
                "[plugins] invalid plugin id {:?} in {}",
                manifest.id,
                manifest_path.display()
            );
            continue;
        }

        if resolve_safe_plugin_file(&plugin_dir, &manifest.entry).is_none() {
            eprintln!(
                "[plugins] entry {:?} missing or unsafe for plugin {}",
                manifest.entry, manifest.id
            );
            continue;
        }

        let style_url = manifest.style.as_deref().and_then(|s| {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                return None;
            }
            if resolve_safe_plugin_file(&plugin_dir, trimmed).is_some() {
                Some(build_plugin_url(&manifest.id, trimmed))
            } else {
                eprintln!(
                    "[plugins] style {:?} missing or unsafe for plugin {}",
                    trimmed, manifest.id
                );
                None
            }
        });

        let canonical_dir = fs::canonicalize(&plugin_dir).unwrap_or(plugin_dir);
        let entry_url = build_plugin_url(&manifest.id, &manifest.entry);
        let id = manifest.id.clone();

        let descriptor = PluginDescriptor {
            id: manifest.id,
            name: manifest.name,
            version: manifest.version,
            priority: manifest.priority,
            icon: manifest.icon,
            r#match: manifest.r#match,
            entry_url,
            style_url,
            source: source.to_string(),
        };

        registry.insert(
            id,
            LoadedPlugin {
                descriptor,
                root_dir: canonical_dir,
            },
        );
    }
}

fn resolve_builtin_plugins_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    if let Ok(override_dir) = std::env::var("BX_PLUGINS_DIR") {
        let trimmed = override_dir.trim();
        if !trimmed.is_empty() {
            return Some(PathBuf::from(trimmed));
        }
    }

    if cfg!(debug_assertions) {
        return Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../plugins-dist"));
    }

    app.path().resource_dir().ok().map(|p| p.join("plugins"))
}

pub fn load_all_plugins<R: Runtime>(app: &AppHandle<R>) -> HashMap<String, LoadedPlugin> {
    let mut registry = HashMap::new();

    if let Some(builtin_dir) = resolve_builtin_plugins_dir(app) {
        scan_plugins_in_dir(&builtin_dir, "builtin", &mut registry);
    }

    if let Ok(app_data) = app.path().app_data_dir() {
        let user_dir = app_data.join("plugins");
        let _ = fs::create_dir_all(&user_dir);
        scan_plugins_in_dir(&user_dir, "user", &mut registry);
    }

    registry
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let hi = (bytes[i + 1] as char).to_digit(16)?;
            let lo = (bytes[i + 2] as char).to_digit(16)?;
            out.push(((hi << 4) | lo) as u8);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn content_type_for_path(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("js" | "mjs") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") => "application/json; charset=utf-8",
        Some("wasm") => "application/wasm",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("html" | "htm") => "text/html; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn build_error_response(status: StatusCode, msg: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header("Content-Type", "text/plain; charset=utf-8")
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Methods", "GET, OPTIONS")
        .header("Cache-Control", "no-cache")
        .body(msg.as_bytes().to_vec())
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

pub fn handle_bxplugin_request<R: Runtime>(
    app: &AppHandle<R>,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    if request.method() == Method::OPTIONS {
        return Response::builder()
            .status(StatusCode::NO_CONTENT)
            .header("Access-Control-Allow-Origin", "*")
            .header("Access-Control-Allow-Methods", "GET, OPTIONS")
            .header("Access-Control-Allow-Headers", "*")
            .header("Cache-Control", "no-cache")
            .body(Vec::new())
            .unwrap_or_else(|_| Response::new(Vec::new()));
    }

    if request.method() != Method::GET {
        return build_error_response(StatusCode::METHOD_NOT_ALLOWED, "Method not allowed");
    }

    let raw_path = request.uri().path().trim_start_matches('/');
    let Some((plugin_id, raw_rel)) = raw_path.split_once('/') else {
        return build_error_response(StatusCode::BAD_REQUEST, "Invalid plugin asset path");
    };

    if !is_valid_plugin_id(plugin_id) {
        return build_error_response(StatusCode::BAD_REQUEST, "Invalid plugin id");
    }

    let Some(rel_path) = percent_decode(raw_rel) else {
        return build_error_response(StatusCode::BAD_REQUEST, "Invalid percent-encoding");
    };

    let root_dir = {
        let Some(registry) = app.try_state::<PluginRegistry>() else {
            return build_error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Plugin registry unavailable",
            );
        };
        let Ok(guard) = registry.0.lock() else {
            return build_error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Plugin registry lock poisoned",
            );
        };
        guard.get(plugin_id).map(|p| p.root_dir.clone())
    };

    let Some(root_dir) = root_dir else {
        return build_error_response(StatusCode::NOT_FOUND, "Plugin not found");
    };

    let Some(target_file) = resolve_safe_plugin_file(&root_dir, &rel_path) else {
        return build_error_response(StatusCode::FORBIDDEN, "Forbidden or missing plugin asset");
    };

    let Ok(bytes) = fs::read(&target_file) else {
        return build_error_response(StatusCode::NOT_FOUND, "Failed to read plugin asset");
    };

    Response::builder()
        .status(StatusCode::OK)
        .header("Content-Type", content_type_for_path(&target_file))
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Methods", "GET, OPTIONS")
        .header("Cache-Control", "no-cache")
        .body(bytes)
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

#[tauri::command]
pub fn list_plugins(registry: tauri::State<'_, PluginRegistry>) -> Vec<PluginDescriptor> {
    let Ok(guard) = registry.0.lock() else {
        return Vec::new();
    };
    let mut list: Vec<PluginDescriptor> = guard.values().map(|p| p.descriptor.clone()).collect();
    list.sort_by(|a, b| b.priority.cmp(&a.priority).then_with(|| a.id.cmp(&b.id)));
    list
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "bx_plugin_test_{label}_{}_{}",
            std::process::id(),
            nanos
        ));
        fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    #[test]
    fn validates_plugin_ids() {
        assert!(is_valid_plugin_id("hex-viewer"));
        assert!(is_valid_plugin_id("png_chunks_2"));
        assert!(!is_valid_plugin_id(""));
        assert!(!is_valid_plugin_id("HexViewer"));
        assert!(!is_valid_plugin_id("../escape"));
        assert!(!is_valid_plugin_id("a/b"));
        assert!(!is_valid_plugin_id(&"a".repeat(65)));
    }

    #[test]
    fn rejects_path_traversal_and_resolves_valid_files() {
        let base = make_temp_dir("traversal");
        let plugin_dir = base.join("hex-viewer");
        let outside_file = base.join("secret.txt");
        fs::create_dir_all(&plugin_dir).unwrap();
        fs::write(plugin_dir.join("index.js"), "export default {}").unwrap();
        fs::write(&outside_file, "secret").unwrap();

        assert!(resolve_safe_plugin_file(&plugin_dir, "index.js").is_some());
        assert!(resolve_safe_plugin_file(&plugin_dir, "./index.js").is_some());
        assert!(resolve_safe_plugin_file(&plugin_dir, "../secret.txt").is_none());
        assert!(resolve_safe_plugin_file(&plugin_dir, "missing.js").is_none());
        assert!(resolve_safe_plugin_file(&plugin_dir, "/etc/passwd").is_none());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn scans_and_overrides_plugins_by_id() {
        let base = make_temp_dir("override");
        let builtin = base.join("builtin");
        let user = base.join("user");
        let b_hex = builtin.join("hex-viewer");
        let u_hex = user.join("hex-viewer");
        fs::create_dir_all(&b_hex).unwrap();
        fs::create_dir_all(&u_hex).unwrap();

        fs::write(b_hex.join("index.js"), "export default {}").unwrap();
        fs::write(
            b_hex.join("manifest.json"),
            r#"{"id":"hex-viewer","name":"Hex Builtin","version":"1.0.0","entry":"index.js","priority":10,"match":{"fallback":true}}"#,
        )
        .unwrap();

        fs::write(u_hex.join("index.js"), "export default {}").unwrap();
        fs::write(
            u_hex.join("manifest.json"),
            r#"{"id":"hex-viewer","name":"Hex User","version":"1.1.0","entry":"index.js","priority":20,"match":{"fallback":true}}"#,
        )
        .unwrap();

        let mut map = HashMap::new();
        scan_plugins_in_dir(&builtin, "builtin", &mut map);
        scan_plugins_in_dir(&user, "user", &mut map);

        let loaded = map.get("hex-viewer").expect("plugin loaded");
        assert_eq!(loaded.descriptor.name, "Hex User");
        assert_eq!(loaded.descriptor.source, "user");
        assert_eq!(loaded.descriptor.priority, 20);

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn deserializes_plugin_match_text_flag() {
        let with_text: PluginMatch =
            serde_json::from_str(r#"{"extensions":["txt"],"text":true}"#).unwrap();
        assert!(with_text.text);
        assert!(!with_text.fallback);
        assert_eq!(with_text.extensions, vec!["txt"]);

        let without_text: PluginMatch =
            serde_json::from_str(r#"{"extensions":["png"],"fallback":false}"#).unwrap();
        assert!(!without_text.text);
        assert!(!without_text.fallback);
    }
}
