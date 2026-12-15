use serde::Serialize;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};

const MAX_SLICE_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirRootInfo {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub path: String,
    pub name: String,
    pub kind: String,
    pub size: u64,
    pub ext: String,
    pub modified_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMeta {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub size: u64,
    pub header_hex: String,
    pub magic_label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderSummary {
    pub path: String,
    pub name: String,
    pub file_count: usize,
    pub folder_count: usize,
    pub direct_bytes: u64,
}

pub fn normalize_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    normalize_path_str(&raw)
}

fn normalize_path_str(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{rest}");
    }
    if let Some(rest) = raw.strip_prefix(r"\\?\") {
        return rest.to_string();
    }
    raw.to_string()
}

pub fn extract_dir_name(path: &Path) -> String {
    if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
        if !name.is_empty() {
            return name.to_string();
        }
    }
    normalize_path(path)
}

pub fn detect_magic_label(bytes: &[u8]) -> String {
    if bytes.is_empty() {
        return "—".to_string();
    }
    if bytes.starts_with(&[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) {
        return "89 50 4E 47 (PNG)".to_string();
    }
    if bytes.starts_with(&[0x50, 0x4b, 0x03, 0x04]) {
        return "50 4B 03 04 (ZIP)".to_string();
    }
    if bytes.starts_with(&[0x00, 0x61, 0x73, 0x6d]) {
        return "00 61 73 6D (WASM)".to_string();
    }
    if bytes.starts_with(&[0x4d, 0x5a]) {
        return "4D 5A (MZ/PE)".to_string();
    }
    if bytes.starts_with(&[0x7f, 0x45, 0x4c, 0x46]) {
        return "7F 45 4C 46 (ELF)".to_string();
    }
    if bytes.starts_with(b"%PDF") {
        return "25 50 44 46 (PDF)".to_string();
    }
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        return "FF D8 FF (JPEG)".to_string();
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return "47 49 46 38 (GIF)".to_string();
    }
    if bytes.starts_with(&[0x1f, 0x8b]) {
        return "1F 8B (GZIP)".to_string();
    }

    bytes
        .iter()
        .take(4)
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(" ")
}

fn canonicalize_normalized(path: &Path) -> PathBuf {
    match fs::canonicalize(path) {
        Ok(canon) => PathBuf::from(normalize_path(&canon)),
        Err(_) => path.to_path_buf(),
    }
}

fn modified_to_ms(meta: &fs::Metadata) -> Option<u64> {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
}

#[tauri::command]
pub fn get_default_root_dir(app: AppHandle) -> Result<DirRootInfo, String> {
    let candidate = app
        .path()
        .home_dir()
        .ok()
        .filter(|p| p.is_dir())
        .or_else(|| std::env::current_dir().ok().filter(|p| p.is_dir()))
        .ok_or_else(|| "无法确定默认目录".to_string())?;

    let resolved = canonicalize_normalized(&candidate);
    Ok(DirRootInfo {
        path: normalize_path(&resolved),
        name: extract_dir_name(&resolved),
    })
}

#[tauri::command]
pub fn validate_dir(path: String) -> Result<DirRootInfo, String> {
    let raw = PathBuf::from(path.trim());
    if !raw.exists() {
        return Err("目录不存在".to_string());
    }
    if !raw.is_dir() {
        return Err("所选路径不是文件夹".to_string());
    }
    let canon = fs::canonicalize(&raw).map_err(|e| format!("无法访问目录: {e}"))?;
    let clean = PathBuf::from(normalize_path(&canon));
    Ok(DirRootInfo {
        path: normalize_path(&clean),
        name: extract_dir_name(&clean),
    })
}

#[tauri::command]
pub fn read_dir_entries(path: String) -> Result<Vec<FsEntry>, String> {
    let dir_path = PathBuf::from(path.trim());
    if !dir_path.is_dir() {
        return Err("目录不存在或不可访问".to_string());
    }

    let rd = fs::read_dir(&dir_path).map_err(|e| format!("读取目录失败: {e}"))?;
    let mut entries = Vec::new();

    for item in rd {
        let Ok(entry) = item else {
            continue;
        };
        let entry_path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.is_empty() {
            continue;
        }

        let Ok(meta) = entry.metadata() else {
            continue;
        };

        let is_dir = meta.is_dir();
        let kind = if is_dir { "folder" } else { "file" }.to_string();
        let size = if is_dir { 0 } else { meta.len() };
        let ext = if is_dir {
            String::new()
        } else {
            entry_path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default()
        };
        let modified_ms = modified_to_ms(&meta);

        entries.push(FsEntry {
            path: normalize_path(&entry_path),
            name,
            kind,
            size,
            ext,
            modified_ms,
        });
    }

    Ok(entries)
}

#[tauri::command]
pub fn get_file_meta(path: String) -> Result<FileMeta, String> {
    let file_path = PathBuf::from(path.trim());
    let meta = fs::metadata(&file_path).map_err(|e| format!("无法读取文件信息: {e}"))?;
    if !meta.is_file() {
        return Err("目标路径不是文件".to_string());
    }

    let mut file = File::open(&file_path).map_err(|e| format!("无法打开文件: {e}"))?;
    let mut header_buf = [0u8; 16];
    let n = file
        .read(&mut header_buf)
        .map_err(|e| format!("读取文件头失败: {e}"))?;
    let slice = &header_buf[..n];

    let header_hex = slice
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join("");

    let ext = file_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    Ok(FileMeta {
        path: normalize_path(&file_path),
        name: extract_dir_name(&file_path),
        ext,
        size: meta.len(),
        header_hex,
        magic_label: detect_magic_label(slice),
    })
}

fn read_slice_bytes(path: &Path, offset: u64, length: u32) -> Result<Vec<u8>, String> {
    let mut file = File::open(path).map_err(|e| format!("无法打开文件: {e}"))?;
    let file_len = file
        .metadata()
        .map_err(|e| format!("读取文件大小失败: {e}"))?
        .len();

    if offset >= file_len || length == 0 {
        return Ok(Vec::new());
    }

    let available = (file_len - offset) as usize;
    let to_read = (length as usize).min(MAX_SLICE_BYTES).min(available);
    if to_read == 0 {
        return Ok(Vec::new());
    }

    file.seek(SeekFrom::Start(offset))
        .map_err(|e| format!("定位文件偏移失败: {e}"))?;

    let mut buf = vec![0u8; to_read];
    let mut total_read = 0;
    while total_read < to_read {
        let n = file
            .read(&mut buf[total_read..])
            .map_err(|e| format!("读取文件字节失败: {e}"))?;
        if n == 0 {
            break;
        }
        total_read += n;
    }
    buf.truncate(total_read);
    Ok(buf)
}

#[tauri::command]
pub fn read_file_slice(
    path: String,
    offset: u64,
    length: u32,
) -> Result<tauri::ipc::Response, String> {
    let bytes = read_slice_bytes(Path::new(path.trim()), offset, length)?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub fn get_folder_summary(path: String) -> Result<FolderSummary, String> {
    let dir_path = PathBuf::from(path.trim());
    if !dir_path.is_dir() {
        return Err("文件夹不存在".to_string());
    }

    let rd = fs::read_dir(&dir_path).map_err(|e| format!("读取文件夹失败: {e}"))?;
    let mut file_count = 0usize;
    let mut folder_count = 0usize;
    let mut direct_bytes = 0u64;

    for item in rd.flatten() {
        let Ok(meta) = item.metadata() else {
            continue;
        };
        if meta.is_dir() {
            folder_count += 1;
        } else {
            file_count += 1;
            direct_bytes = direct_bytes.saturating_add(meta.len());
        }
    }

    Ok(FolderSummary {
        path: normalize_path(&dir_path),
        name: extract_dir_name(&dir_path),
        file_count,
        folder_count,
        direct_bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_file(label: &str, data: &[u8]) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time")
            .as_nanos();
        let file = std::env::temp_dir().join(format!(
            "bx_fs_test_{label}_{}_{}.bin",
            std::process::id(),
            nanos
        ));
        fs::write(&file, data).expect("write temp file");
        file
    }

    #[test]
    fn normalizes_windows_verbatim_paths() {
        assert_eq!(
            normalize_path_str(r"\\?\D:\workspace\test"),
            r"D:\workspace\test"
        );
        assert_eq!(
            normalize_path_str(r"\\?\UNC\server\share\dir"),
            r"\\server\share\dir"
        );
        assert_eq!(normalize_path_str(r"C:\Users\demo"), r"C:\Users\demo");
    }

    #[test]
    fn detects_magic_labels() {
        assert_eq!(detect_magic_label(&[]), "—");
        assert_eq!(
            detect_magic_label(&[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            "89 50 4E 47 (PNG)"
        );
        assert_eq!(
            detect_magic_label(&[0x50, 0x4b, 0x03, 0x04, 0x14]),
            "50 4B 03 04 (ZIP)"
        );
        assert_eq!(
            detect_magic_label(&[0x00, 0x61, 0x73, 0x6d, 0x01]),
            "00 61 73 6D (WASM)"
        );
        assert_eq!(detect_magic_label(&[0x4d, 0x5a, 0x90]), "4D 5A (MZ/PE)");
        assert_eq!(detect_magic_label(&[0x12, 0x34]), "12 34");
    }

    #[test]
    fn reads_file_slices_with_bounds() {
        let empty = make_temp_file("empty", &[]);
        assert_eq!(read_slice_bytes(&empty, 0, 16).unwrap(), Vec::<u8>::new());
        let _ = fs::remove_file(&empty);

        let data: Vec<u8> = (0u8..20).collect();
        let file = make_temp_file("slice", &data);

        assert_eq!(read_slice_bytes(&file, 4, 5).unwrap(), vec![4, 5, 6, 7, 8]);
        assert_eq!(
            read_slice_bytes(&file, 17, 100).unwrap(),
            vec![17, 18, 19]
        );
        assert_eq!(read_slice_bytes(&file, 20, 8).unwrap(), Vec::<u8>::new());
        assert_eq!(read_slice_bytes(&file, 50, 8).unwrap(), Vec::<u8>::new());

        let _ = fs::remove_file(&file);
    }
}
