use serde::Serialize;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const MAX_SLICE_BYTES: usize = 4 * 1024 * 1024;
const HEADER_HEX_BYTES: usize = 16;
const TEXT_SNIFF_SAMPLE_BYTES: usize = 8192;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirRootInfo {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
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
    pub magic_label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashRecord {
    pub trash_path: String,
    pub original_path: String,
    pub name: String,
    pub kind: String,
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
    pub is_text: bool,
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
    if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return "52 49 46 46 (WebP)".to_string();
    }
    if bytes.starts_with(&[0x42, 0x4d]) {
        return "42 4D (BMP)".to_string();
    }
    if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        return "00 00 01 00 (ICO)".to_string();
    }
    if bytes.starts_with(&[0x1f, 0x8b]) {
        return "1F 8B (GZIP)".to_string();
    }
    if is_svg_magic(bytes) {
        return "3C 73 76 67 (SVG)".to_string();
    }

    bytes
        .iter()
        .take(4)
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(" ")
}

fn is_svg_magic(bytes: &[u8]) -> bool {
    let without_bom = bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes);
    if without_bom.is_empty() {
        return false;
    }
    let cap = without_bom.len().min(4096);
    let slice = trim_incomplete_utf8_tail(&without_bom[..cap]);
    let Ok(text) = std::str::from_utf8(slice) else {
        return false;
    };
    let lower = text.trim_start().to_ascii_lowercase();
    if lower.starts_with("<svg") {
        return true;
    }
    if lower.starts_with("<?xml") && lower.contains("<svg") {
        return true;
    }
    false
}

fn is_known_binary_magic(bytes: &[u8]) -> bool {
    if bytes.len() < 2 {
        return false;
    }
    if bytes.len() >= 8 && bytes.starts_with(&[0x89, 0x50, 0x4e, 0x47]) {
        return true; // PNG
    }
    if bytes.starts_with(&[0x50, 0x4b, 0x03, 0x04]) {
        return true; // ZIP / OOXML
    }
    if bytes.starts_with(&[0x00, 0x61, 0x73, 0x6d]) {
        return true; // WASM
    }
    if bytes.starts_with(&[0x4d, 0x5a]) {
        return true; // MZ / PE
    }
    if bytes.starts_with(&[0x7f, 0x45, 0x4c, 0x46]) {
        return true; // ELF
    }
    if bytes.starts_with(b"%PDF") {
        return true; // PDF
    }
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        return true; // JPEG
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return true; // GIF
    }
    if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return true; // WebP
    }
    if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        return true; // ICO
    }
    if bytes.starts_with(&[0x1f, 0x8b]) {
        return true; // GZIP
    }
    false
}

fn trim_incomplete_utf8_tail(sample: &[u8]) -> &[u8] {
    let mut end = sample.len();
    let mut cont = 0usize;
    while end > 0 && cont < 3 && (sample[end - 1] & 0xc0) == 0x80 {
        end -= 1;
        cont += 1;
    }
    if end > 0 {
        let lead = sample[end - 1];
        let needed = if (lead & 0xe0) == 0xc0 {
            2
        } else if (lead & 0xf0) == 0xe0 {
            3
        } else if (lead & 0xf8) == 0xf0 {
            4
        } else {
            0
        };
        if needed > 0 && cont + 1 < needed {
            return &sample[..end - 1];
        }
    }
    sample
}

/// Content-sniffing text detector matching prototype's `detectTextInfo` (samples up to 8 KB).
pub fn detect_is_text(bytes: &[u8], is_truncated: bool) -> bool {
    if bytes.is_empty() {
        return true;
    }
    if is_known_binary_magic(bytes) {
        return false;
    }

    let truncated = is_truncated || bytes.len() > TEXT_SNIFF_SAMPLE_BYTES;
    let sample = &bytes[..bytes.len().min(TEXT_SNIFF_SAMPLE_BYTES)];

    // 1. BOM headers (UTF-8, UTF-16 LE, UTF-16 BE)
    if sample.starts_with(&[0xef, 0xbb, 0xbf])
        || sample.starts_with(&[0xff, 0xfe])
        || sample.starts_with(&[0xfe, 0xff])
    {
        return true;
    }

    // 2. Scan sample for NUL bytes and disallowed control characters
    let mut control_count = 0usize;
    for &b in sample {
        if b == 0x00 {
            return false;
        }
        if b < 0x20 && !matches!(b, 0x09 | 0x0a | 0x0d | 0x0c | 0x0b) {
            control_count += 1;
        }
    }

    if control_count * 100 > sample.len() {
        return false;
    }

    // 3. Validate strict UTF-8 on sample (trimming partial multi-byte tail if truncated)
    let utf8_slice = if truncated {
        trim_incomplete_utf8_tail(sample)
    } else {
        sample
    };
    std::str::from_utf8(utf8_slice).is_ok()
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

fn read_magic_label(path: &Path) -> String {
    let Ok(mut file) = File::open(path) else {
        return "—".to_string();
    };
    let mut buf = [0u8; HEADER_HEX_BYTES];
    let mut total = 0usize;
    while total < buf.len() {
        match file.read(&mut buf[total..]) {
            Ok(0) => break,
            Ok(n) => total += n,
            Err(_) => return "—".to_string(),
        }
    }
    detect_magic_label(&buf[..total])
}

fn extract_ext(path: &Path, is_dir: bool) -> String {
    if is_dir {
        return String::new();
    }
    path.extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default()
}

fn build_fs_entry(path: &Path) -> Result<FsEntry, String> {
    let meta = fs::metadata(path).map_err(|e| format!("无法读取文件信息: {e}"))?;
    let is_dir = meta.is_dir();
    let kind = if is_dir { "folder" } else { "file" }.to_string();
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| extract_dir_name(path));
    let size = if is_dir { 0 } else { meta.len() };
    let modified_ms = modified_to_ms(&meta);
    let magic_label = if is_dir {
        "—".to_string()
    } else {
        read_magic_label(path)
    };

    Ok(FsEntry {
        path: normalize_path(path),
        name,
        kind,
        size,
        ext: extract_ext(path, is_dir),
        modified_ms,
        magic_label,
    })
}

fn validate_entry_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("名称不能为空".to_string());
    }
    if trimmed == "."
        || trimmed == ".."
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('\0')
    {
        return Err("名称包含非法字符".to_string());
    }
    Ok(trimmed.to_string())
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("复制目录失败: {e}"))?;
    let rd = fs::read_dir(src).map_err(|e| format!("读取目录失败: {e}"))?;
    for item in rd {
        let entry = item.map_err(|e| format!("读取目录项失败: {e}"))?;
        let src_child = entry.path();
        let dst_child = dst.join(entry.file_name());
        if src_child.is_dir() {
            copy_dir_recursive(&src_child, &dst_child)?;
        } else {
            fs::copy(&src_child, &dst_child).map_err(|e| format!("复制文件失败: {e}"))?;
        }
    }
    Ok(())
}

fn move_path(src: &Path, dst: &Path) -> Result<(), String> {
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    let meta = fs::metadata(src).map_err(|e| format!("读取目标信息失败: {e}"))?;
    if meta.is_dir() {
        copy_dir_recursive(src, dst)?;
        fs::remove_dir_all(src).map_err(|e| format!("移动目录失败: {e}"))?;
    } else {
        fs::copy(src, dst).map_err(|e| format!("移动文件失败: {e}"))?;
        fs::remove_file(src).map_err(|e| format!("移动文件失败: {e}"))?;
    }
    Ok(())
}

fn unique_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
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

/// Root locations the explorer can switch between.
/// On Windows every mounted drive letter (`C:\`, `D:\`, …); elsewhere the filesystem root.
#[cfg(windows)]
fn collect_drives() -> Vec<DriveInfo> {
    let mut drives = Vec::new();
    for letter in b'A'..=b'Z' {
        let name = format!("{}:", letter as char);
        let path = format!("{name}\\");
        if Path::new(&path).is_dir() {
            drives.push(DriveInfo { path, name });
        }
    }
    drives
}

#[cfg(not(windows))]
fn collect_drives() -> Vec<DriveInfo> {
    vec![DriveInfo {
        path: "/".to_string(),
        name: "/".to_string(),
    }]
}

#[tauri::command(async)]
pub fn list_drives() -> Vec<DriveInfo> {
    collect_drives()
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
        let ext = extract_ext(&entry_path, is_dir);
        let modified_ms = modified_to_ms(&meta);
        let magic_label = if is_dir {
            "—".to_string()
        } else {
            read_magic_label(&entry_path)
        };

        entries.push(FsEntry {
            path: normalize_path(&entry_path),
            name,
            kind,
            size,
            ext,
            modified_ms,
            magic_label,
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
    let mut sample_buf = vec![0u8; TEXT_SNIFF_SAMPLE_BYTES];
    let mut total_read = 0usize;
    while total_read < sample_buf.len() {
        let n = file
            .read(&mut sample_buf[total_read..])
            .map_err(|e| format!("读取文件头失败: {e}"))?;
        if n == 0 {
            break;
        }
        total_read += n;
    }
    let sample = &sample_buf[..total_read];
    let header_slice = &sample[..sample.len().min(HEADER_HEX_BYTES)];

    let header_hex = header_slice
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join("");

    let is_truncated = meta.len() > total_read as u64;
    let is_text = detect_is_text(sample, is_truncated);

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
        magic_label: detect_magic_label(sample),
        is_text,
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

#[tauri::command]
pub fn create_folder(parent: String, name: String) -> Result<FsEntry, String> {
    let parent_path = PathBuf::from(parent.trim());
    if !parent_path.is_dir() {
        return Err("父文件夹不存在或不可访问".to_string());
    }
    let name = validate_entry_name(&name)?;
    let target = parent_path.join(&name);
    if target.exists() {
        return Err(format!("名称「{name}」已存在"));
    }
    fs::create_dir(&target).map_err(|e| format!("新建文件夹失败: {e}"))?;
    build_fs_entry(&target)
}

#[tauri::command]
pub fn rename_entry(path: String, new_name: String) -> Result<FsEntry, String> {
    let src = PathBuf::from(path.trim());
    if !src.exists() {
        return Err("目标不存在".to_string());
    }
    let new_name = validate_entry_name(&new_name)?;
    let old_name = src
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_string();
    if new_name == old_name {
        return build_fs_entry(&src);
    }

    let parent = src
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."));
    let target = parent.join(&new_name);

    if target.exists() {
        let same_entry = match (fs::canonicalize(&src), fs::canonicalize(&target)) {
            (Ok(a), Ok(b)) => a == b,
            _ => false,
        };
        if !same_entry {
            return Err(format!("名称「{new_name}」已存在"));
        }
        // Case-only rename (e.g. on Windows): go through a temporary name.
        let temp = parent.join(format!(
            ".bx-rename-{}-{}",
            std::process::id(),
            unique_nanos()
        ));
        fs::rename(&src, &temp).map_err(|e| format!("重命名失败: {e}"))?;
        if let Err(e) = fs::rename(&temp, &target) {
            let _ = fs::rename(&temp, &src);
            return Err(format!("重命名失败: {e}"));
        }
        return build_fs_entry(&target);
    }

    fs::rename(&src, &target).map_err(|e| format!("重命名失败: {e}"))?;
    build_fs_entry(&target)
}

#[tauri::command]
pub fn delete_entry(app: AppHandle, path: String) -> Result<TrashRecord, String> {
    let src = PathBuf::from(path.trim());
    if !src.exists() {
        return Err("目标不存在".to_string());
    }
    let meta = fs::metadata(&src).map_err(|e| format!("无法读取目标信息: {e}"))?;
    let is_dir = meta.is_dir();
    let name = src
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| extract_dir_name(&src));

    let trash_root = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("无法定位回收站目录: {e}"))?
        .join("trash");
    fs::create_dir_all(&trash_root).map_err(|e| format!("无法创建回收站目录: {e}"))?;
    let trash_path = trash_root.join(format!(
        "{}_{}_{}",
        std::process::id(),
        unique_nanos(),
        name
    ));
    move_path(&src, &trash_path)?;

    Ok(TrashRecord {
        trash_path: normalize_path(&trash_path),
        original_path: normalize_path(&src),
        name,
        kind: if is_dir { "folder" } else { "file" }.to_string(),
    })
}

#[tauri::command]
pub fn restore_deleted(trash_path: String, original_path: String) -> Result<FsEntry, String> {
    let src = PathBuf::from(trash_path.trim());
    let dst = PathBuf::from(original_path.trim());
    if !src.exists() {
        return Err("回收站中找不到该目标".to_string());
    }
    if dst.exists() {
        return Err("原位置已存在同名文件或文件夹".to_string());
    }
    if let Some(parent) = dst.parent() {
        if !parent.as_os_str().is_empty() && !parent.is_dir() {
            return Err("原父文件夹不存在".to_string());
        }
    }
    move_path(&src, &dst)?;
    build_fs_entry(&dst)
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
    fn lists_existing_drive_roots() {
        let drives = collect_drives();
        assert!(!drives.is_empty(), "at least one root should be listed");
        for drive in &drives {
            assert!(
                Path::new(&drive.path).is_dir(),
                "{} should be an existing directory",
                drive.path
            );
        }
    }

    #[test]
    #[cfg(windows)]
    fn lists_drive_of_current_dir() {
        let cwd = std::env::current_dir().expect("current dir");
        let letter = cwd
            .to_string_lossy()
            .chars()
            .next()
            .expect("drive letter")
            .to_ascii_uppercase();
        let expected = format!("{letter}:\\");
        assert!(
            collect_drives()
                .iter()
                .any(|d| d.path.eq_ignore_ascii_case(&expected)),
            "{expected} should be listed"
        );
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
    fn detects_extended_image_magic_labels() {
        // WebP: RIFF....WEBP
        let webp = b"RIFF\x24\x00\x00\x00WEBPVP8 ";
        assert_eq!(detect_magic_label(webp), "52 49 46 46 (WebP)");

        // Non-WebP RIFF (e.g. WAV / AVI) should NOT match WebP
        let wav = b"RIFF\x24\x00\x00\x00WAVEfmt ";
        assert_eq!(detect_magic_label(wav), "52 49 46 46");
        let avi = b"RIFF\x24\x00\x00\x00AVI LIST";
        assert_eq!(detect_magic_label(avi), "52 49 46 46");

        // BMP: 42 4D
        let bmp = [0x42, 0x4d, 0x36, 0x00, 0x00, 0x00, 0x00, 0x00];
        assert_eq!(detect_magic_label(&bmp), "42 4D (BMP)");

        // ICO: 00 00 01 00
        let ico = [0x00, 0x00, 0x01, 0x00, 0x02, 0x00];
        assert_eq!(detect_magic_label(&ico), "00 00 01 00 (ICO)");

        // SVG: direct <svg> (with optional whitespace or UTF-8 BOM)
        assert_eq!(
            detect_magic_label(b"<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"),
            "3C 73 76 67 (SVG)"
        );
        assert_eq!(
            detect_magic_label(b"  \r\n\t<SVG viewBox=\"0 0 24 24\"/>"),
            "3C 73 76 67 (SVG)"
        );
        assert_eq!(
            detect_magic_label(b"\xef\xbb\xbf<svg width=\"16\" height=\"16\"/>"),
            "3C 73 76 67 (SVG)"
        );

        // SVG: <?xml ...> prolog containing <svg>
        let xml_svg = b"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\"/>";
        assert_eq!(detect_magic_label(xml_svg), "3C 73 76 67 (SVG)");

        // Non-SVG XML should NOT match SVG
        let plain_xml = b"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<root><item/></root>";
        assert_eq!(detect_magic_label(plain_xml), "3C 3F 78 6D");

        // Binary sniffing for WebP / GIF / ICO vs SVG text
        assert!(!detect_is_text(webp, false));
        assert!(!detect_is_text(b"GIF89a\x01\x00\x01\x00", false));
        assert!(!detect_is_text(&ico, false));
        assert!(detect_is_text(xml_svg, false));
    }

    #[test]
    fn get_file_meta_detects_xml_prolog_svg() {
        let svg_bytes =
            b"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 16 16\"/>";
        let svg_file = make_temp_file("meta_svg", svg_bytes);
        let svg_meta = get_file_meta(svg_file.to_string_lossy().into_owned()).unwrap();
        assert!(svg_meta.is_text);
        assert_eq!(svg_meta.magic_label, "3C 73 76 67 (SVG)");
        let _ = fs::remove_file(&svg_file);
    }

    #[test]
    fn creates_renames_and_restores_entries() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time")
            .as_nanos();
        let base = std::env::temp_dir().join(format!(
            "bx_fs_ops_{}_{}",
            std::process::id(),
            nanos
        ));
        fs::create_dir_all(&base).expect("create base");

        let created = create_folder(base.to_string_lossy().into_owned(), "alpha".into())
            .expect("create folder");
        assert_eq!(created.name, "alpha");
        assert_eq!(created.kind, "folder");
        assert!(Path::new(&created.path).is_dir());

        let renamed = rename_entry(created.path.clone(), "beta".into()).expect("rename");
        assert_eq!(renamed.name, "beta");
        assert!(Path::new(&renamed.path).is_dir());
        assert!(!Path::new(&created.path).exists());

        let moved = base.join("moved");
        move_path(Path::new(&renamed.path), &moved).expect("move to trash");
        assert!(moved.is_dir());
        assert!(!Path::new(&renamed.path).exists());

        let restored = restore_deleted(
            moved.to_string_lossy().into_owned(),
            renamed.path.clone(),
        )
        .expect("restore");
        assert_eq!(restored.name, "beta");
        assert!(Path::new(&restored.path).is_dir());
        assert!(!moved.exists());

        let _ = fs::remove_dir_all(&base);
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

    #[test]
    fn sniffs_text_vs_binary_content() {
        // Empty file -> text
        assert!(detect_is_text(&[], false));

        // Plain ASCII & UTF-8 text (including CJK)
        assert!(detect_is_text(b"Hello, ByteXplorer!\nLine 2\tOK\r\n", false));
        assert!(detect_is_text("你好，ByteXplorer 文本检测 🚀\n".as_bytes(), false));

        // UTF-8 BOM, UTF-16 LE BOM, UTF-16 BE BOM
        assert!(detect_is_text(&[0xef, 0xbb, 0xbf, b'a', b'b'], false));
        assert!(detect_is_text(&[0xff, 0xfe, b'H', 0x00, b'i', 0x00], false));
        assert!(detect_is_text(&[0xfe, 0xff, 0x00, b'H', 0x00, b'i'], false));

        // Truncated multi-byte UTF-8 character at end of 8 KB sample
        let mut truncated_utf8 = b"hello ".to_vec();
        truncated_utf8.extend_from_slice(&[0xe4, 0xb8]); // first 2 bytes of '中' (E4 B8 AD)
        assert!(detect_is_text(&truncated_utf8, true));
        assert!(!detect_is_text(&truncated_utf8, false));

        // PNG binary
        let png = [
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
        ];
        assert!(!detect_is_text(&png, false));

        // ZIP / WASM / EXE / ELF / PDF / JPEG / GZIP
        assert!(!detect_is_text(&[0x50, 0x4b, 0x03, 0x04, 0x14, 0x00], false));
        assert!(!detect_is_text(&[0x00, 0x61, 0x73, 0x6d, 0x01, 0x00], false));
        assert!(!detect_is_text(&[0x4d, 0x5a, 0x90, 0x00], false));
        assert!(!detect_is_text(&[0x7f, 0x45, 0x4c, 0x46, 0x02], false));
        assert!(!detect_is_text(b"%PDF-1.7\n", false));
        assert!(!detect_is_text(&[0xff, 0xd8, 0xff, 0xe0], false));
        assert!(!detect_is_text(&[0x1f, 0x8b, 0x08, 0x00], false));

        // Generic NUL-containing binary & invalid UTF-8 & high control-char ratio
        assert!(!detect_is_text(b"abc\x00def", false));
        assert!(!detect_is_text(&[0x80, 0x81, 0xfe, 0xff], false));
        assert!(!detect_is_text(&[0x01, 0x02, 0x03, b'a', b'b'], false));
    }

    #[test]
    fn get_file_meta_populates_header_and_is_text() {
        let png_bytes = [
            0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48,
            0x44, 0x52, 0x00, 0x00, 0x00, 0x10,
        ];
        let png_file = make_temp_file("meta_png", &png_bytes);
        let png_meta = get_file_meta(png_file.to_string_lossy().into_owned()).unwrap();
        assert!(!png_meta.is_text);
        assert_eq!(png_meta.header_hex.len(), 32);
        assert_eq!(png_meta.magic_label, "89 50 4E 47 (PNG)");
        let _ = fs::remove_file(&png_file);

        let text_content = "const x = 42;\n".repeat(700); // > 8192 bytes
        let text_file = make_temp_file("meta_text", text_content.as_bytes());
        let text_meta = get_file_meta(text_file.to_string_lossy().into_owned()).unwrap();
        assert!(text_meta.is_text);
        assert_eq!(text_meta.header_hex.len(), 32);
        let _ = fs::remove_file(&text_file);

        let empty_file = make_temp_file("meta_empty", &[]);
        let empty_meta = get_file_meta(empty_file.to_string_lossy().into_owned()).unwrap();
        assert!(empty_meta.is_text);
        assert_eq!(empty_meta.header_hex, "");
        assert_eq!(empty_meta.magic_label, "—");
        let _ = fs::remove_file(&empty_file);
    }
}
