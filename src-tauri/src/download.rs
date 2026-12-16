//! Fetch a link the reader pasted. The webview CSP blocks arbitrary hosts, so the request runs here.
use reqwest::header::{CONTENT_DISPOSITION, CONTENT_TYPE, HeaderMap};
use reqwest::Url;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, ipc::Response};

// Same cap as importFile.
const MAX_BYTES: usize = 200 * 1024 * 1024;

// One download runs at a time (the page disables the others), so one flag is enough to stop it
static CANCEL: AtomicBool = AtomicBool::new(false);
pub const CANCELLED: &str = "Download cancelled.";

#[tauri::command]
pub fn cancel_download() {
    CANCEL.store(true, Ordering::SeqCst);
}

#[derive(Clone, Serialize)]
struct DownloadProgress {
    received: u64,
    total: Option<u64>,
}

#[tauri::command]
pub async fn download_book(app: AppHandle, url: String, folder: Option<String>) -> Result<Response, String> {
    CANCEL.store(false, Ordering::SeqCst);
    let (name, bytes) = fetch_book(&app, url.trim()).await?;
    let dir = match folder.map(|p| p.trim().to_string()).filter(|p| !p.is_empty()) {
        Some(path) => PathBuf::from(path),
        None => default_books_dir(&app)?,
    };
    save_copy(&dir, &name, &bytes)?;
    Ok(Response::new(pack(&name, &bytes)))
}

#[tauri::command]
pub fn download_folder(app: AppHandle) -> Result<String, String> {
    Ok(default_books_dir(&app)?.to_string_lossy().into_owned())
}

pub(crate) fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("LumaRead")
        .connect_timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            match attempt.url().scheme() {
                "http" | "https" if attempt.previous().len() < 8 => attempt.follow(),
                _ => attempt.error(std::io::Error::other("That link is not http or https.")),
            }
        }))
        .build()
        .map_err(|_| "Couldn't start the download.".to_string())
}

async fn fetch_book(app: &AppHandle, raw: &str) -> Result<(String, Vec<u8>), String> {
    if raw.is_empty() {
        return Err("Paste a link.".into());
    }
    let url = parse_http(raw)?;
    let mut resp = client()?
        .get(url)
        .send()
        .await
        .map_err(|_| "Couldn't reach that link.".to_string())?;
    if CANCEL.load(Ordering::SeqCst) {
        return Err(CANCELLED.into());
    }
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("That link returned {status}."));
    }
    let final_url = resp.url().clone();
    let headers = resp.headers().clone();
    let total = resp.content_length();
    let _ = app.emit("download-progress", DownloadProgress { received: 0, total });
    let mut buf = Vec::new();
    let mut reported = 0usize;
    while let Some(chunk) = resp.chunk().await.map_err(|_| "The download stopped.".to_string())? {
        // Checked per chunk: a cancel takes effect on the next piece that arrives
        if CANCEL.load(Ordering::SeqCst) {
            return Err(CANCELLED.into());
        }
        if buf.len().saturating_add(chunk.len()) > MAX_BYTES {
            return Err("That file is larger than 200 MB.".into());
        }
        buf.extend_from_slice(&chunk);
        if buf.len() - reported >= 256 * 1024 {
            reported = buf.len();
            let _ = app.emit("download-progress", DownloadProgress { received: reported as u64, total });
        }
    }
    let _ = app.emit("download-progress", DownloadProgress { received: buf.len() as u64, total });
    if buf.is_empty() {
        return Err("That link had no file.".into());
    }
    let name = file_name(&final_url, &headers, &buf);
    if book_ext(&name) && looks_like_html(&buf) {
        return Err("That link returned a web page, not the book file. Paste the direct download link.".into());
    }
    Ok((name, buf))
}

fn default_books_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let mut dir = app.path().app_data_dir().map_err(|_| "Couldn't find the app folder.".to_string())?;
    dir.push("Books");
    std::fs::create_dir_all(&dir).map_err(|_| "Couldn't create the download folder.".to_string())?;
    Ok(dir)
}

/// Write the file under `dir` only. A name like `../x` is reduced to its last segment.
fn save_copy(dir: &Path, name: &str, bytes: &[u8]) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|_| "Couldn't create the download folder.".to_string())?;
    let dir = dir.canonicalize().map_err(|_| "The download folder is missing.".to_string())?;
    let safe = sanitize(name);
    let mut path = dir.join(&safe);
    if path.exists() {
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let (stem, ext) = safe.rsplit_once('.').unwrap_or((safe.as_str(), ""));
        let next = if ext.is_empty() { format!("{stem}-{stamp}") } else { format!("{stem}-{stamp}.{ext}") };
        path = dir.join(next);
    }
    if path.parent() != Some(dir.as_path()) {
        return Err("Couldn't save the file.".into());
    }
    std::fs::write(&path, bytes).map_err(|_| "Couldn't save the file in the download folder.".to_string())
}

fn parse_http(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw).map_err(|_| "Paste a full http or https link.".to_string())?;
    match url.scheme() {
        "http" | "https" => Ok(url),
        _ => Err("Paste a full http or https link.".into()),
    }
}

fn looks_like_html(body: &[u8]) -> bool {
    let head = body.get(..64).unwrap_or(body);
    let text = String::from_utf8_lossy(head).trim_start().to_ascii_lowercase();
    text.starts_with("<!doctype html") || text.starts_with("<html")
}

fn book_ext(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    [".epub", ".pdf", ".mobi", ".azw", ".azw3", ".fb2", ".fb2.zip", ".cbz", ".cbr", ".cb7", ".cbt"]
        .iter()
        .any(|ext| lower.ends_with(ext))
}

fn file_name(url: &Url, headers: &HeaderMap, body: &[u8]) -> String {
    let from_header = headers.get(CONTENT_DISPOSITION).and_then(|v| v.to_str().ok()).and_then(disposition_filename);
    let mut name = sanitize(&from_header.unwrap_or_else(|| name_from_url(url)));
    if !has_ext(&name) {
        let ct = headers.get(CONTENT_TYPE).and_then(|v| v.to_str().ok());
        if let Some(ext) = ext_for(ct) {
            name = format!("{name}.{ext}");
        } else if looks_like_html(body) {
            name = format!("{name}.html");
        }
    }
    name
}

fn name_from_url(url: &Url) -> String {
    url.path_segments()
        .and_then(|mut parts| parts.next_back())
        .filter(|s| !s.is_empty())
        .map(percent_decode)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "download".into())
}

fn disposition_filename(value: &str) -> Option<String> {
    let lower = value.to_ascii_lowercase();
    if let Some(idx) = lower.find("filename*=") {
        let rest = value[idx + "filename*=".len()..].trim().split(';').next()?.trim().trim_matches('"');
        let encoded = rest.split_once("''").map(|(_, name)| name).unwrap_or(rest);
        let decoded = percent_decode(encoded);
        if !decoded.is_empty() {
            return Some(decoded);
        }
    }
    let idx = lower.find("filename=")?;
    let rest = value[idx + "filename=".len()..].trim();
    let name = if let Some(quoted) = rest.strip_prefix('"') {
        quoted.split('"').next()?.to_string()
    } else {
        rest.split(';').next()?.trim().to_string()
    };
    (!name.is_empty()).then_some(name)
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(v) = u8::from_str_radix(&input[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn sanitize(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or(raw);
    let cleaned: String = base.chars().filter(|c| !c.is_control()).take(180).collect();
    let cleaned = cleaned.trim().trim_matches('.').to_string();
    if cleaned.is_empty() { "download".into() } else { cleaned }
}

fn has_ext(name: &str) -> bool {
    matches!(name.rsplit_once('.'), Some((base, ext)) if !base.is_empty() && !ext.is_empty() && ext.len() <= 8 && !ext.contains(' '))
}

fn ext_for(content_type: Option<&str>) -> Option<&'static str> {
    let ct = content_type?.split(';').next()?.trim().to_ascii_lowercase();
    Some(match ct.as_str() {
        "application/pdf" | "application/x-pdf" => "pdf",
        "application/epub+zip" => "epub",
        "application/x-mobipocket-ebook" => "mobi",
        "text/html" | "application/xhtml+xml" => "html",
        "text/plain" => "txt",
        "text/markdown" => "md",
        "application/x-fictionbook+xml" | "application/fb2+xml" => "fb2",
        "application/vnd.comicbook+zip" | "application/x-cbz" => "cbz",
        "application/vnd.comicbook-rar" | "application/x-cbr" => "cbr",
        "application/x-cb7" | "application/x-7z-compressed" => "cb7",
        "application/x-cbt" => "cbt",
        _ => return None,
    })
}

/// `u16` big-endian name length, utf-8 name, then the file bytes.
fn pack(name: &str, bytes: &[u8]) -> Vec<u8> {
    let name = name.as_bytes();
    let len = name.len().min(u16::MAX as usize);
    let mut out = Vec::with_capacity(2 + len + bytes.len());
    out.extend_from_slice(&(len as u16).to_be_bytes());
    out.extend_from_slice(&name[..len]);
    out.extend_from_slice(bytes);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_http() {
        assert!(parse_http("file:///tmp/a.epub").is_err());
        assert!(parse_http("javascript:alert(1)").is_err());
        assert!(parse_http("https://example.com/a.epub").is_ok());
    }

    #[test]
    fn names_a_file_and_a_web_page() {
        let url = Url::parse("https://books.example/shelf/My%20Book").unwrap();
        let mut headers = HeaderMap::new();
        headers.insert(CONTENT_DISPOSITION, "attachment; filename=\"Night.epub\"".parse().unwrap());
        assert_eq!(file_name(&url, &headers, b"PK"), "Night.epub");

        headers.clear();
        headers.insert(CONTENT_TYPE, "text/html; charset=utf-8".parse().unwrap());
        assert_eq!(file_name(&url, &headers, b"<!doctype html><p>Hi"), "My Book.html");
    }

    #[test]
    fn web_page_pretending_to_be_an_epub_is_refused() {
        let url = Url::parse("https://books.example/get").unwrap();
        let mut headers = HeaderMap::new();
        headers.insert(
            CONTENT_DISPOSITION,
            "attachment; filename*=UTF-8''book.epub".parse().unwrap(),
        );
        let body = b"<!DOCTYPE html><html>login</html>";
        let name = file_name(&url, &headers, body);
        assert_eq!(name, "book.epub");
        assert!(book_ext(&name) && looks_like_html(body));
    }

    #[test]
    fn pack_prefixes_the_name() {
        let packed = pack("a.epub", b"XYZ");
        assert_eq!(&packed[..2], &6u16.to_be_bytes());
        assert_eq!(&packed[2..8], b"a.epub");
        assert_eq!(&packed[8..], b"XYZ");
    }

    #[test]
    fn save_copy_cannot_leave_the_folder() {
        let dir = std::env::temp_dir().join(format!("lumaread-dl-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        save_copy(&dir, "../outside.epub", b"hi").unwrap();
        assert!(dir.join("outside.epub").is_file());
        assert!(!std::env::temp_dir().join("outside.epub").exists());
        std::fs::remove_dir_all(&dir).ok();
    }
}
