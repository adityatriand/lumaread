//! Search Project Gutenberg and the Internet Archive, then return a direct file URL.
//! Only https hosts for those catalogs. A restricted Archive item is refused.
use std::future::Future;
use std::pin::Pin;
use std::task::Poll;
use std::time::Duration;

use reqwest::Url;
use serde::Serialize;
use serde_json::Value;

#[derive(Serialize)]
pub struct CatalogHit {
    id: String,
    title: String,
    author: String,
    cover: String,
    blurb: String,
    size: Option<u64>, // bytes of the file a download would fetch, when the catalog says
}

#[tauri::command]
pub async fn catalog_search(source: String, query: String) -> Result<Vec<CatalogHit>, String> {
    let query = plain_query(&query);
    if query.is_empty() {
        return Err("Type a title or author.".into());
    }
    match source.as_str() {
        "gutenberg" => search_gutenberg(&query).await,
        "archive" => search_archive(&query, false).await,
        "comics" => search_archive(&query, true).await,
        _ => Err("Unknown catalog.".into()),
    }
}

#[tauri::command]
pub async fn catalog_link(source: String, id: String) -> Result<String, String> {
    match source.as_str() {
        "gutenberg" => gutenberg_link(&id).await,
        "archive" => archive_link(&id, false).await,
        "comics" => archive_link(&id, true).await,
        _ => Err("Unknown catalog.".into()),
    }
}

fn plain_query(raw: &str) -> String {
    raw.chars()
        .map(|c| if c.is_alphanumeric() || c.is_whitespace() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .take(12)
        .collect::<Vec<_>>()
        .join(" ")
}

async fn get_bytes(url: Url) -> Result<Vec<u8>, String> {
    read_body(url, None).await
}

async fn read_body(url: Url, timeout: Option<Duration>) -> Result<Vec<u8>, String> {
    let mut req = crate::download::client()?.get(url);
    if let Some(timeout) = timeout {
        req = req.timeout(timeout);
    }
    let mut resp = req.send().await.map_err(|_| "Couldn't reach that catalog.".to_string())?;
    if !resp.status().is_success() {
        return Err(format!("The catalog returned {}.", resp.status()));
    }
    let mut buf = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|_| "The catalog response stopped.".to_string())? {
        if buf.len().saturating_add(chunk.len()) > 2 * 1024 * 1024 {
            return Err("The catalog response was too large.".into());
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf)
}

async fn get_json(url: Url) -> Result<Value, String> {
    let buf = get_bytes(url).await?;
    serde_json::from_slice(&buf).map_err(|_| "The catalog response could not be read.".to_string())
}

async fn search_gutenberg(query: &str) -> Result<Vec<CatalogHit>, String> {
    // Official OPDS search. gutendex.com was returning 503, and Gutenberg asks people not to scrape the HTML.
    let url = Url::parse_with_params("https://www.gutenberg.org/ebooks/search.opds/", [("query", query)]).map_err(|_| "Couldn't search.".to_string())?;
    let xml = String::from_utf8(get_bytes(url).await?).map_err(|_| "The catalog response could not be read.".to_string())?;
    let mut hits = gutenberg_hits(&xml);
    attach_gutenberg_details(&mut hits).await;
    Ok(hits)
}

async fn gutenberg_link(id: &str) -> Result<String, String> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return Err("That book has no download.".into());
    }
    Ok(format!("https://www.gutenberg.org/ebooks/{id}.epub3.images"))
}

fn gutenberg_hits(xml: &str) -> Vec<CatalogHit> {
    xml.split("<entry>").skip(1).filter_map(gutenberg_entry).take(20).collect()
}

fn gutenberg_entry(entry: &str) -> Option<CatalogHit> {
    let title = xml_text(entry, "title")?;
    if matches!(title.as_str(), "Authors" | "Subjects" | "Bookshelves" | "No records found.") {
        return None;
    }
    let id = entry.split("/ebooks/").nth(1)?.split(['.', '"', '?']).next()?;
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let author = xml_text(entry, "content").unwrap_or_default();
    let cover = format!("https://www.gutenberg.org/cache/epub/{id}/pg{id}.cover.small.jpg");
    Some(CatalogHit { id: id.to_string(), title, author, cover, blurb: String::new(), size: None })
}

async fn attach_gutenberg_details(hits: &mut [CatalogHit]) {
    if hits.is_empty() {
        return;
    }
    // The search feed has no summary or size. Each book's OPDS page has both, and they have to load together.
    type Details = Option<(Option<String>, Option<u64>)>;
    let futs: Vec<Pin<Box<dyn Future<Output = Details> + Send>>> =
        hits.iter().map(|hit| Box::pin(gutenberg_details(hit.id.clone())) as Pin<Box<dyn Future<Output = Details> + Send>>).collect();
    for (hit, details) in hits.iter_mut().zip(join_all(futs).await) {
        let Some((blurb, size)) = details else { continue };
        if let Some(blurb) = blurb {
            hit.blurb = blurb;
        }
        hit.size = size;
    }
}

async fn gutenberg_details(id: String) -> Option<(Option<String>, Option<u64>)> {
    let url = Url::parse(&format!("https://www.gutenberg.org/ebooks/{id}.opds")).ok()?;
    let bytes = read_body(url, Some(Duration::from_secs(8))).await.ok()?;
    let xml = String::from_utf8(bytes).ok()?;
    Some((summary_text(&xml), epub_length(&xml, &id)))
}

// The size of the EPUB gutenberg_link downloads, from its acquisition link's length attribute
fn epub_length(xml: &str, id: &str) -> Option<u64> {
    let href = format!("/ebooks/{id}.epub3.images\"");
    let link = xml.split("<link").find(|link| link.contains(&href))?;
    link.split("length=\"").nth(1)?.split('"').next()?.parse().ok()
}

fn summary_text(xml: &str) -> Option<String> {
    let raw = xml.split("Summary:").nth(1)?.split("</p>").next().unwrap_or("");
    let text = clip_blurb(&decode_xml(&strip_tags(raw)));
    (!text.is_empty()).then_some(text)
}

fn strip_tags(raw: &str) -> String {
    let mut out = String::new();
    let mut tag = false;
    for c in raw.chars() {
        match c {
            '<' => tag = true,
            '>' => tag = false,
            _ if !tag => out.push(c),
            _ => {}
        }
    }
    out
}

fn clip_blurb(raw: &str) -> String {
    let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let end = text.char_indices().nth(280).map(|(i, _)| i).unwrap_or(text.len());
    if end == text.len() {
        return text;
    }
    let cut = text[..end].rfind(' ').unwrap_or(end);
    format!("{}…", text[..cut].trim_end())
}

async fn join_all<T: Send>(mut futs: Vec<Pin<Box<dyn Future<Output = T> + Send>>>) -> Vec<T> {
    let n = futs.len();
    let mut out: Vec<Option<T>> = (0..n).map(|_| None).collect();
    let mut done = vec![false; n];
    std::future::poll_fn(|cx| {
        let mut pending = false;
        for i in 0..n {
            if done[i] {
                continue;
            }
            match futs[i].as_mut().poll(cx) {
                Poll::Ready(value) => {
                    out[i] = Some(value);
                    done[i] = true;
                }
                Poll::Pending => pending = true,
            }
        }
        if pending { Poll::Pending } else { Poll::Ready(()) }
    })
    .await;
    out.into_iter().map(|value| value.expect("join finished")).collect()
}

fn xml_text(entry: &str, tag: &str) -> Option<String> {
    let rest = if tag == "content" {
        entry.split("<content").nth(1)?.split('>').nth(1)?.split("</content").next()?
    } else {
        entry.split(&format!("<{tag}>")).nth(1)?.split(&format!("</{tag}>")).next()?
    };
    let text = decode_xml(rest.trim());
    (!text.is_empty()).then_some(text)
}

fn decode_xml(raw: &str) -> String {
    raw.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'")
}

async fn search_archive(query: &str, comic: bool) -> Result<Vec<CatalogHit>, String> {
    let q = if comic {
        format!(r#"format:("Comic Book ZIP" OR "Comic Book RAR" OR CBZ OR CBR) AND NOT collection:printdisabled AND (title:"{query}" OR creator:"{query}")"#)
    } else {
        format!("mediatype:texts AND format:(EPUB) AND NOT collection:printdisabled AND (title:\"{query}\" OR creator:\"{query}\")")
    };
    let url = Url::parse_with_params(
        "https://archive.org/advancedsearch.php",
        [("q", q.as_str()), ("fl[]", "identifier"), ("rows", "20"), ("page", "1"), ("output", "json")],
    )
    .map_err(|_| "Couldn't search.".to_string())?;
    // fl[] for title and creator as well. parse_with_params keeps one fl[]. Append the rest.
    let mut url = url;
    url.query_pairs_mut().append_pair("fl[]", "title").append_pair("fl[]", "creator").append_pair("fl[]", "description");
    let json = get_json(url).await?;
    let mut hits = Vec::new();
    for doc in json.pointer("/response/docs").and_then(|v| v.as_array()).into_iter().flatten() {
        let Some(id) = doc.get("identifier").and_then(|v| v.as_str()).filter(|id| archive_id_ok(id)) else { continue };
        let title = string_field(doc.get("title")).unwrap_or_else(|| "Untitled".into());
        let author = string_field(doc.get("creator")).unwrap_or_default();
        let blurb = string_field(doc.get("description")).map(|text| clip_blurb(&text)).unwrap_or_default();
        let cover = format!("https://archive.org/services/img/{id}");
        hits.push(CatalogHit { id: id.to_string(), title, author, cover, blurb, size: None });
    }
    attach_archive_sizes(&mut hits, comic).await;
    Ok(hits)
}

// The search API has no per-file size; each item's metadata does. Loaded together, like Gutenberg's details.
async fn attach_archive_sizes(hits: &mut [CatalogHit], comic: bool) {
    let futs: Vec<Pin<Box<dyn Future<Output = Option<u64>> + Send>>> =
        hits.iter().map(|hit| Box::pin(archive_size(hit.id.clone(), comic)) as Pin<Box<dyn Future<Output = Option<u64>> + Send>>).collect();
    for (hit, size) in hits.iter_mut().zip(join_all(futs).await) {
        hit.size = size;
    }
}

async fn archive_size(id: String, comic: bool) -> Option<u64> {
    let url = Url::parse(&format!("https://archive.org/metadata/{id}")).ok()?;
    let meta: Value = serde_json::from_slice(&read_body(url, Some(Duration::from_secs(8))).await.ok()?).ok()?;
    archive_pick(&meta, comic)?.1
}

async fn archive_link(id: &str, comic: bool) -> Result<String, String> {
    if !archive_id_ok(id) {
        return Err("That book has no download.".into());
    }
    let url = Url::parse(&format!("https://archive.org/metadata/{id}")).map_err(|_| "That book has no download.".to_string())?;
    let meta = get_json(url).await?;
    // A multi-issue item still has one file URL. The first CBZ or CBR is the one that downloads.
    archive_file(&meta, id, comic)
}

fn archive_id_ok(id: &str) -> bool {
    let mut chars = id.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphanumeric())
        && id.len() <= 200
        && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-'))
}

fn string_field(value: Option<&Value>) -> Option<String> {
    match value? {
        Value::String(s) => Some(s.clone()),
        Value::Array(list) => list.iter().find_map(|v| v.as_str()).map(str::to_string),
        _ => None,
    }
}

fn archive_file(meta: &Value, id: &str, comic: bool) -> Result<String, String> {
    let restricted = meta.pointer("/metadata/access-restricted-item");
    let blocked = restricted.and_then(|v| v.as_bool()) == Some(true) || restricted.and_then(|v| v.as_str()) == Some("true");
    if blocked {
        return Err("This book isn't free to download.".into());
    }
    let missing = if comic { "That comic has no CBZ, CBR or PDF." } else { "That book has no EPUB or PDF." };
    let (name, _) = archive_pick(meta, comic).ok_or(missing)?;
    let encoded = name.split('/').map(encode_segment).collect::<Vec<_>>().join("/");
    Ok(format!("https://archive.org/download/{id}/{encoded}"))
}

// The file a download takes (best-ranked, not private) and its size; Archive sends sizes as strings
fn archive_pick(meta: &Value, comic: bool) -> Option<(&str, Option<u64>)> {
    let mut best: Option<(u8, &str, Option<u64>)> = None;
    for file in meta.get("files")?.as_array()? {
        if file.get("private").and_then(|v| v.as_str()) == Some("true") {
            continue;
        }
        let name = file.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let format = file.get("format").and_then(|v| v.as_str()).unwrap_or("");
        let Some(rank) = file_rank(name, format, comic) else { continue };
        if best.is_none_or(|b| rank < b.0) {
            let size = file.get("size").and_then(|v| v.as_str().and_then(|s| s.parse().ok()).or_else(|| v.as_u64()));
            best = Some((rank, name, size));
        }
    }
    best.map(|(_, name, size)| (name, size))
}

fn file_rank(name: &str, format: &str, comic: bool) -> Option<u8> {
    let lower = name.to_ascii_lowercase();
    if lower.contains("encrypted") || lower.contains(".acsm") || lower.contains("_lcp") {
        return None;
    }
    let format = format.to_ascii_lowercase();
    if comic {
        if format.contains("comic book zip") || lower.ends_with(".cbz") {
            return Some(0);
        }
        if format.contains("comic book rar") || lower.ends_with(".cbr") {
            return Some(1);
        }
        if lower.ends_with(".cb7") || lower.ends_with(".cbt") {
            return Some(2);
        }
        if format == "pdf" || format == "text pdf" || lower.ends_with(".pdf") {
            return Some(3);
        }
        return None;
    }
    if format == "epub" || lower.ends_with(".epub") {
        Some(0)
    } else if format == "pdf" || format == "text pdf" || lower.ends_with(".pdf") {
        Some(1)
    } else {
        None
    }
}

fn encode_segment(segment: &str) -> String {
    let mut out = String::new();
    for b in segment.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

/// `{query}` in the link is replaced with the words the reader typed.
#[tauri::command]
pub async fn custom_search(template: String, query: String) -> Result<Vec<CatalogHit>, String> {
    let url = search_url(template.trim(), query.trim())?;
    let json = get_json(url).await.map_err(|e| {
        if e == "The catalog response could not be read." {
            "That search link must return JSON: a list of { \"title\", \"url\" }.".into()
        } else {
            e
        }
    })?;
    Ok(custom_hits(&json))
}

fn search_url(template: &str, query: &str) -> Result<Url, String> {
    if !template.contains("{query}") {
        return Err("Put {query} in the search link where the words should go.".into());
    }
    if query.is_empty() {
        return Err("Type a title or author.".into());
    }
    if query.len() > 200 {
        return Err("That search is too long.".into());
    }
    let filled = template.replace("{query}", &encode_segment(query));
    let url = Url::parse(&filled).map_err(|_| "That search link is not a valid http or https link.".to_string())?;
    match url.scheme() {
        "http" | "https" => Ok(url),
        _ => Err("That search link is not a valid http or https link.".into()),
    }
}

fn custom_hits(value: &Value) -> Vec<CatalogHit> {
    let list = value.as_array().cloned().or_else(|| {
        ["results", "items", "books", "docs"].iter().find_map(|key| value.get(key).and_then(|v| v.as_array()).cloned())
    });
    let Some(list) = list else { return Vec::new() };
    let mut hits = Vec::new();
    for item in list {
        let title = item.get("title").and_then(|v| v.as_str()).unwrap_or("").trim();
        let file = ["url", "download", "href", "link"].iter().find_map(|key| item.get(*key).and_then(|v| v.as_str()));
        let Some(file) = file else { continue };
        let Ok(url) = Url::parse(file) else { continue };
        if url.scheme() != "http" && url.scheme() != "https" || title.is_empty() {
            continue;
        }
        let author = item.get("author").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let cover = ["cover", "image", "thumbnail"]
            .iter()
            .find_map(|key| item.get(*key).and_then(|v| v.as_str()))
            .filter(|raw| Url::parse(raw).is_ok_and(|url| url.scheme() == "https"))
            .unwrap_or("")
            .to_string();
        let blurb = ["description", "synopsis", "summary"]
            .iter()
            .find_map(|key| item.get(*key).and_then(|v| v.as_str()))
            .map(clip_blurb)
            .unwrap_or_default();
        let size = item.get("size").and_then(|v| v.as_u64().or_else(|| v.as_str().and_then(|s| s.parse().ok())));
        hits.push(CatalogHit { id: file.to_string(), title: title.to_string(), author, cover, blurb, size });
        if hits.len() == 20 {
            break;
        }
    }
    hits
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gutenberg_size_is_the_downloaded_epub() {
        let xml = r#"<link type="application/epub+zip" length="609138" href="https://www.gutenberg.org/ebooks/1342.epub.noimages"/>
            <link type="application/epub+zip" length="24712345" href="https://www.gutenberg.org/ebooks/1342.epub3.images"/>"#;
        assert_eq!(epub_length(xml, "1342"), Some(24712345));
        assert_eq!(epub_length(xml, "84"), None);
    }

    #[test]
    fn query_drops_operators() {
        assert_eq!(plain_query("  pride AND (prejudice)  "), "pride AND prejudice");
        assert_eq!(plain_query("https://annas-archive.gl/x"), "https annas archive gl x");
    }

    #[test]
    fn gutenberg_opds_keeps_books_only() {
        let xml = r#"<feed><entry><title>Authors</title><link href="/ebooks/authors/search.opds"/></entry>
            <entry><title>Pride &amp; Prejudice</title><content type="text">Jane Austen</content><link href="/ebooks/1342.opds"/></entry>
            <entry><title>No records found.</title></entry></feed>"#;
        let hits = gutenberg_hits(xml);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].id, "1342");
        assert_eq!(hits[0].title, "Pride & Prejudice");
        assert_eq!(hits[0].author, "Jane Austen");
        assert_eq!(hits[0].cover, "https://www.gutenberg.org/cache/epub/1342/pg1342.cover.small.jpg");
        assert!(hits[0].blurb.is_empty());
    }

    #[test]
    fn summary_keeps_the_paragraph() {
        let xml = r#"<content type="xhtml"><p>Summary: A short tale of <a href="/x">pride</a> &amp; rain.</p></content>"#;
        assert_eq!(summary_text(xml).as_deref(), Some("A short tale of pride & rain."));
        let long = format!("<p>Summary: {}</p>", "word ".repeat(200));
        let text = summary_text(&long).unwrap();
        assert!(text.ends_with('…'));
        assert!(text.chars().count() <= 281);
    }

    #[test]
    fn archive_skips_restricted_and_encrypted() {
        let restricted = serde_json::json!({
            "metadata": { "access-restricted-item": "true" },
            "files": [{ "name": "book.epub", "format": "EPUB" }]
        });
        assert!(archive_file(&restricted, "id", false).is_err());

        let files = serde_json::json!({
            "metadata": { "identifier": "pride" },
            "files": [
                { "name": "lend_encrypted.epub", "format": "EPUB" },
                { "name": "Pride and Prejudice.pdf", "format": "Text PDF" },
                { "name": "pg.epub", "format": "EPUB" }
            ]
        });
        assert_eq!(archive_file(&files, "pride", false).unwrap(), "https://archive.org/download/pride/pg.epub");

        let comic = serde_json::json!({
            "files": [
                { "name": "issue.pdf", "format": "Text PDF" },
                { "name": "issue.cbz", "format": "Comic Book ZIP" }
            ]
        });
        assert_eq!(archive_file(&comic, "issue", true).unwrap(), "https://archive.org/download/issue/issue.cbz");
        assert_eq!(archive_file(&comic, "issue", false).unwrap(), "https://archive.org/download/issue/issue.pdf");
    }

    #[test]
    fn search_link_fills_the_query() {
        let url = search_url("https://books.example/search?q={query}", "pride prejudice").unwrap();
        assert_eq!(url.as_str(), "https://books.example/search?q=pride%20prejudice");
        assert!(search_url("https://books.example/search", "pride").is_err());
        assert!(search_url("file:///tmp/{query}", "pride").is_err());
    }

    #[test]
    fn custom_hits_read_a_list_of_files() {
        let list = serde_json::json!([
            { "title": "Night", "author": "Ada", "url": "https://books.example/night.epub", "cover": "https://books.example/night.jpg", "description": "A long night." },
            { "title": "Skip", "url": "javascript:alert(1)" }
        ]);
        let hits = custom_hits(&list);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].title, "Night");
        assert_eq!(hits[0].id, "https://books.example/night.epub");
        assert_eq!(hits[0].cover, "https://books.example/night.jpg");
        assert_eq!(hits[0].blurb, "A long night.");

        let wrapped = serde_json::json!({ "results": [{ "title": "Day", "download": "https://books.example/day.pdf" }] });
        assert_eq!(custom_hits(&wrapped)[0].id, "https://books.example/day.pdf");
    }
}
