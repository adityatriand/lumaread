import { open } from "@tauri-apps/plugin-dialog";
import { Toast, type ToastKind } from "../../components/Toast";
import { askToNotify, canNotify, notifyIfAway, openNotificationSettings } from "../../lib/notify";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ChevronRight, Download, Folder, Landmark, TriangleAlert } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { patchDoc } from "../../lib/db";
import { formatSize, timeAgo } from "../../lib/format";
import { catalogLink, searchCatalog, searchCustom, type CatalogHit, type CatalogId } from "./catalog";
import { downloadBook } from "./downloadBook";

const FOLDER_KEY = "lumaread-download-folder";
const OPTS_KEY = "lumaread-download-options";
const CUSTOM_KEY = "lumaread-custom-sources";
const HISTORY_KEY = "lumaread-download-history";

const SOURCES: { id: CatalogId; name: string; blurb: string; mark: ReactNode }[] = [
  { id: "gutenberg", name: "Project Gutenberg", blurb: "Free ebooks from Project Gutenberg.", mark: "PG" },
  { id: "archive", name: "Internet Archive", blurb: "Free books and texts you can download.", mark: <Landmark size={18} aria-hidden="true" /> },
  { id: "comics", name: "Comics", blurb: "Free CBZ and CBR comics from the Internet Archive.", mark: "C" },
];

// docId: the library book it became; key: the search result or link it came from (both missing on older records)
interface DownloadRecord { id: string; title: string; author: string; cover: string; at: number; ok: boolean; error?: string; docId?: string; key?: string }

// Whether a downloaded book is still in the library. Older records have no docId, so they go by title.
const inLibrary = (r: DownloadRecord, docs: { id: string; title: string }[]) => (r.docId ? docs.some((d) => d.id === r.docId) : docs.some((d) => d.title === r.title));

function loadHistory(): DownloadRecord[] {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as DownloadRecord[];
    return Array.isArray(list) ? list.filter((item) => item?.id && item.title && typeof item.at === "number") : [];
  } catch {
    return [];
  }
}

interface CustomSource { id: string; name: string; host: string; search?: string }

function loadCustom(): CustomSource[] {
  try {
    const list = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "[]") as CustomSource[];
    return Array.isArray(list) ? list.filter((s) => s?.id && s.name && s.host) : [];
  } catch {
    return [];
  }
}

// A failed link has no book title yet: name it after its file, or its site
function linkName(raw: string) {
  try {
    const url = new URL(raw);
    const file = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "");
    return file.replace(/\.[a-z0-9]{2,5}$/i, "") || url.hostname.replace(/^www\./, "");
  } catch {
    return raw;
  }
}

function hostOf(raw: string) {
  const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Use an http or https link.");
  return url.hostname.replace(/^www\./, "");
}

function BookCover({ title, cover, large = true, error = false }: { title: string; cover?: string; large?: boolean; error?: boolean }) {
  const [failed, setFailed] = useState(false);
  const className = large ? "cover large" : "cover";
  if (error && !cover) return <span className={`${className} placeholder failed`} aria-hidden="true">!</span>;
  if (!cover || failed) return <span className={`${className} placeholder epub`} aria-hidden="true">{title.slice(0, 1)}</span>;
  return <img className={className} src={cover} alt="" onError={() => setFailed(true)} />;
}

type Progress = { received: number; total?: number };

function DownloadProgress({ progress }: { progress?: Progress }) {
  const pct = progress?.total ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : undefined;
  return (
    <span className="progress-detail">
      <span className="progress" role="progressbar" aria-label="Download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span className={pct == null ? "indeterminate" : undefined} style={pct == null ? undefined : { width: `${pct}%` }} />
      </span>
      <span className="muted small">{progress?.total ? `${formatSize(progress.received)} of ${formatSize(progress.total)}` : progress ? formatSize(progress.received) : "Starting…"}</span>
    </span>
  );
}

// Progress sits in the row that started the download, so it's clear which book is coming
function HitRow({ hit, busy, progress, owned, onDownload, onCancel }: { hit: CatalogHit; busy?: string; progress?: Progress; owned?: boolean; onDownload: (hit: CatalogHit) => void; onCancel: () => void }) {
  return (
    <li className="hit-row">
      <BookCover title={hit.title} cover={hit.cover} />
      <span>
        <strong>{hit.title}</strong>
        {(hit.author || hit.size) && <span className="muted small">{[hit.author, hit.size && formatSize(hit.size)].filter(Boolean).join(" · ")}</span>}
        {hit.blurb && <span className="muted small hit-blurb">{hit.blurb}</span>}
        {owned && <span className="small hit-owned">Already in your library</span>}
        {busy === hit.id && <DownloadProgress progress={progress} />}
      </span>
      {busy === hit.id ? (
        <button type="button" className="button" onClick={onCancel}>Cancel</button>
      ) : (
        <button type="button" className="button primary" disabled={!!busy || owned} onClick={() => onDownload(hit)}>
          {owned ? "Downloaded" : "Download"}
        </button>
      )}
    </li>
  );
}

interface Opts { metadata: boolean; notify: boolean }

function loadOpts(): Opts {
  try {
    return { metadata: true, notify: true, ...JSON.parse(localStorage.getItem(OPTS_KEY) ?? "{}") };
  } catch {
    return { metadata: true, notify: true };
  }
}

const CANCELLED = "Download cancelled."; // the Rust side's message when the reader stops a download

function failText(e: unknown) {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Couldn't download that link.";
}

export function DownloaderPage({ library, onImported }: { library: { id: string; title: string }[]; onImported: () => void }) {
  const [folder, setFolder] = useState("");
  const [opts, setOpts] = useState(loadOpts);
  const [source, setSource] = useState<string>();
  const [customs, setCustoms] = useState(loadCustom);
  const [customName, setCustomName] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CatalogHit[]>([]);
  const [history, setHistory] = useState(loadHistory);
  const [toast, setToast] = useState<{ kind: ToastKind; text: string }>();
  const [notifyBlocked, setNotifyBlocked] = useState(false);

  // "Notify" is on but the system says no: show how to allow it, and look again when the reader comes back from Settings
  useEffect(() => {
    if (!opts.notify) return setNotifyBlocked(false);
    const look = () => void canNotify().then((ok) => setNotifyBlocked(!ok));
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [opts.notify]);
  const [progress, setProgress] = useState<Progress>();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    const saved = localStorage.getItem(FOLDER_KEY);
    if (saved) {
      setFolder(saved);
      return;
    }
    invoke<string>("download_folder").then(
      (path) => {
        setFolder(path);
        localStorage.setItem(FOLDER_KEY, path);
      },
      () => setFolder(""),
    );
  }, []);

  function storeOpts(next: Opts) {
    setOpts(next);
    localStorage.setItem(OPTS_KEY, JSON.stringify(next));
  }

  async function changeFolder() {
    const picked = await open({ directory: true, title: "Download location" });
    if (typeof picked !== "string") return;
    setFolder(picked);
    localStorage.setItem(FOLDER_KEY, picked);
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(undefined), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function remember(entry: Omit<DownloadRecord, "id" | "at">) {
    setHistory((prev) => {
      const next = [{ ...entry, id: crypto.randomUUID(), at: Date.now() }, ...prev].slice(0, 40);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      return next;
    });
  }

  async function save(link: string, hit?: CatalogHit) {
    if (opts.notify) void askToNotify(); // now, while the reader is here, so the "done" note can show later from the background
    setBusy(hit?.id ?? "link");
    setError(undefined);
    setMessage(undefined);
    setProgress(undefined);
    let unlisten: (() => void) | undefined;
    const fallback = hit?.title || linkName(link);
    try {
      unlisten = await listen<Progress>("download-progress", (event) => setProgress(event.payload));
      const doc = await downloadBook(link, folder || undefined);
      if (!opts.metadata) {
        const title = hit?.title || doc.fileName?.replace(/\.[^.]+$/, "") || doc.title;
        await patchDoc(doc.id, { title, author: hit?.author ?? "", cover: undefined, editedAt: Date.now() });
      }
      const title = opts.metadata ? doc.title : hit?.title || doc.title;
      remember({ title, author: hit?.author || doc.author || "", cover: opts.metadata ? hit?.cover || doc.cover || "" : hit?.cover || "", ok: true, docId: doc.id, key: hit ? `${source}:${hit.id}` : link });
      setToast({ kind: "success", text: `“${title}” is in your library.` });
      if (opts.notify) void notifyIfAway("Download complete", `${title} is ready to read offline.`);
      setMessage(`“${title}” is in your library and saved to the download folder.`);
      if (!hit) setUrl("");
      onImported();
    } catch (err) {
      const text = failText(err);
      // Stopped on purpose: no failure in the history, no error, no notification
      if (text === CANCELLED) return setToast({ kind: "info", text: `Download of “${fallback}” cancelled.` });
      setError(text);
      setToast({ kind: "error", text });
      if (opts.notify) void notifyIfAway("Download failed", `${fallback}: ${text}`);
      remember({ title: fallback, author: hit?.author || "", cover: hit?.cover || "", ok: false, error: text });
    } finally {
      unlisten?.();
      setProgress(undefined);
      setBusy(undefined);
    }
  }

  async function downloadHit(hit: CatalogHit) {
    if (busy) return;
    if (!custom && !SOURCES.some((s) => s.id === source)) return;
    setBusy(hit.id);
    setError(undefined);
    try {
      const link = custom ? hit.id : await catalogLink(source as CatalogId, hit.id);
      await save(link, hit);
    } catch (err) {
      const text = failText(err);
      setError(text);
      setToast({ kind: "error", text });
      remember({ title: hit.title, author: hit.author, cover: hit.cover, ok: false, error: text });
      setBusy(undefined);
    }
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const builtIn = SOURCES.some((s) => s.id === source);
    if (!custom?.search && !builtIn) return;
    setBusy("search");
    setError(undefined);
    setHits([]);
    try {
      const list = custom?.search ? await searchCustom(custom.search, query) : await searchCatalog(source as CatalogId, query);
      setHits(list);
      if (!list.length) setError(custom ? "No books matched. The search link should return a JSON list of { title, url }." : source === "comics" ? "No free comic matched." : "No free EPUB or PDF matched.");
    } catch (err) {
      setError(failText(err));
    } finally {
      setBusy(undefined);
    }
  }

  function addSource(e: FormEvent) {
    e.preventDefault();
    const name = customName.trim();
    const search = customUrl.trim();
    if (!name) return;
    if (!search.includes("{query}")) {
      setError("Put {query} in the search link where the words should go.");
      return;
    }
    let host: string;
    try {
      host = hostOf(search.replaceAll("{query}", "q"));
    } catch {
      setError("Paste an http or https search link.");
      return;
    }
    if (customs.some((s) => s.search === search)) {
      setError("That search link is already added.");
      return;
    }
    const next = [...customs, { id: crypto.randomUUID(), name, host, search }];
    setCustoms(next);
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
    setCustomName("");
    setCustomUrl("");
    setError(undefined);
  }

  function removeSource(id: string) {
    const next = customs.filter((s) => s.id !== id);
    setCustoms(next);
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(next));
    if (source === id) setSource(undefined);
  }

  async function pasteLink(e: FormEvent) {
    e.preventDefault();
    const link = url.trim();
    if (!link || busy) return;
    await save(link);
  }

  const cancelDownload = () => void invoke("cancel_download").catch(() => undefined);
  // A result downloaded before whose book is still in the library can't be downloaded twice
  const owned = (hit: CatalogHit) => history.some((r) => r.ok && r.key === `${source}:${hit.id}` && inLibrary(r, library));
  const catalog = SOURCES.find((s) => s.id === source);
  const custom = customs.find((s) => s.id === source);

  return (
    <div className="screen">
      <header className="page-header">
        <div>
          <h1>Book Downloader</h1>
          <p className="muted">Free books and comics, saved on this device and ready to read offline.</p>
        </div>
      </header>

      <h2 className="section-label">Default Download Location</h2>
      <section className="card download-location">
        <div className="location-row">
          <div className="location-path">
            <Folder size={16} aria-hidden="true" />
            <span>{folder || "Library on this device"}</span>
          </div>
          <button type="button" className="button" onClick={changeFolder}>Change…</button>
        </div>
        <form className="download-form" onSubmit={pasteLink}>
          <label className="field">
            <span className="muted small">Or paste a link</span>
            <input className="text-input" type="url" inputMode="url" placeholder="https://…" value={url} disabled={!!busy} onChange={(e) => setUrl(e.currentTarget.value)} />
          </label>
          <button className="button primary" type="submit" disabled={!!busy || !url.trim()}>
            <Download size={16} aria-hidden="true" />
            {busy === "link" ? "Downloading…" : "Download"}
          </button>
          {busy === "link" && <button type="button" className="button" onClick={cancelDownload}>Cancel</button>}
        </form>
        {busy === "link" && <DownloadProgress progress={progress} />}
      </section>

      <h2 className="section-label">{catalog?.name ?? custom?.name ?? "Supported Sources"}</h2>
      <section className="card">
        {catalog ? (
          <>
            <button type="button" className="link" onClick={() => (setSource(undefined), setHits([]), setError(undefined))}>Back</button>
            <form className="download-form" onSubmit={search}>
              <label className="field">
                <span className="muted small">Title or author</span>
                <input className="text-input" value={query} disabled={!!busy} onChange={(e) => setQuery(e.currentTarget.value)} />
              </label>
              <button className="button primary" type="submit" disabled={!!busy || !query.trim()}>{busy === "search" ? "Searching…" : "Search"}</button>
            </form>
            <ul className="hit-list">
              {hits.map((hit) => (
                <HitRow key={hit.id} hit={hit} busy={busy} progress={progress} owned={owned(hit)} onDownload={downloadHit} onCancel={cancelDownload} />
              ))}
            </ul>
          </>
        ) : custom ? (
          <>
            <button type="button" className="link" onClick={() => (setSource(undefined), setHits([]), setError(undefined))}>Back</button>
            {custom.search ? (
              <>
                <p className="muted small">Type a title or author. Your words replace {"{query}"} in this source’s search link.</p>
                <form className="download-form" onSubmit={search}>
                  <label className="field">
                    <span className="muted small">Title or author</span>
                    <input className="text-input" value={query} disabled={!!busy} onChange={(e) => setQuery(e.currentTarget.value)} />
                  </label>
                  <button className="button primary" type="submit" disabled={!!busy || !query.trim()}>{busy === "search" ? "Searching…" : "Search"}</button>
                </form>
                <ul className="hit-list">
                  {hits.map((hit) => (
                    <HitRow key={hit.id} hit={hit} busy={busy} progress={progress} owned={owned(hit)} onDownload={downloadHit} onCancel={cancelDownload} />
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted">This source has no search link. Remove it and add it again with {"{query}"} in the link.</p>
            )}
          </>
        ) : (
          <div className="source-list">
            {SOURCES.map((s) => (
              <button key={s.id} type="button" className="source-row" onClick={() => (setSource(s.id), setQuery(""), setHits([]), setError(undefined), setMessage(undefined))}>
                <span className={`source-mark source-mark-${s.id}`}>{s.mark}</span>
                <span className="source-copy">
                  <strong>{s.name}</strong>
                  <span className="muted small">{s.blurb}</span>
                </span>
                <span className="source-status">Available <ChevronRight size={14} aria-hidden="true" /></span>
              </button>
            ))}
            {customs.map((s) => (
              <div key={s.id} className="source-row">
                <button type="button" className="source-open" onClick={() => (setSource(s.id), setError(undefined), setMessage(undefined))}>
                  <span className="source-mark source-mark-custom">{s.name.slice(0, 1).toUpperCase()}</span>
                  <span className="source-copy">
                    <strong>{s.name}</strong>
                    <span className="muted small">{s.search ?? s.host}</span>
                  </span>
                  <span className="source-status">Custom <ChevronRight size={14} aria-hidden="true" /></span>
                </button>
                <button type="button" className="link" onClick={() => removeSource(s.id)}>Remove</button>
              </div>
            ))}
            <form className="download-form" onSubmit={addSource}>
              <label className="field">
                <span className="muted small">Add a source</span>
                <input className="text-input" placeholder="Name" value={customName} onChange={(e) => setCustomName(e.currentTarget.value)} />
              </label>
              <label className="field">
                <span className="muted small">Search link</span>
                <input className="text-input" type="text" inputMode="url" placeholder="https://example.com/search?q={query}" value={customUrl} onChange={(e) => setCustomUrl(e.currentTarget.value)} />
              </label>
              <button className="button" type="submit" disabled={!customName.trim() || !customUrl.trim()}>Add</button>
            </form>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="muted" role="status">{message}</p>}
      </section>

      <h2 className="section-label">Download History</h2>
      <section className="card">
        {history.length === 0 ? (
          <p className="muted">Nothing downloaded yet.</p>
        ) : (
          <ul className="hit-list">
            {history.map((item) => (
              <li key={item.id} className="hit-row">
                <BookCover title={item.title} cover={item.cover} large={false} error={!item.ok} />
                <span>
                  <strong>{item.title}</strong>
                  {item.author && <span className="muted small">{item.author}</span>}
                  {!item.ok && <span className="small hit-fail">{item.error ?? "Download failed."}</span>}
                  <span className="muted small">{timeAgo(item.at)}{item.ok && !inLibrary(item, library) ? " · Deleted from the library" : ""}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <h2 className="section-label">Download Options</h2>
      <section className="card option-list">
        <div className="option-row">
          <span>
            <strong>Auto-download metadata</strong>
            <span className="muted small">Fetch book details (title, author, cover) automatically.</span>
          </span>
          <button type="button" className="switch" role="switch" aria-checked={opts.metadata} aria-label="Auto-download metadata" onClick={() => storeOpts({ ...opts, metadata: !opts.metadata })} />
        </div>
        <div className="option-row">
          <span>
            <strong>Notify when download is complete</strong>
            <span className="muted small">Show a notification when a book is ready.</span>
          </span>
          <button type="button" className="switch" role="switch" aria-checked={opts.notify} aria-label="Notify when download is complete" onClick={() => (!opts.notify && void askToNotify().then((ok) => setNotifyBlocked(!ok)), storeOpts({ ...opts, notify: !opts.notify }))} />
        </div>
        {notifyBlocked && (
          <div className="notify-blocked" role="status">
            <TriangleAlert size={16} aria-hidden="true" />
            <span className="small">Notifications are off for LumaRead, so a finished download only shows here. Allow them in your device's settings.</span>
            <button type="button" className="button" onClick={openNotificationSettings}>Open settings</button>
          </div>
        )}
      </section>
      {toast && (
        <Toast kind={toast.kind} onDismiss={() => setToast(undefined)}>
          <p>{toast.text}</p>
        </Toast>
      )}
    </div>
  );
}
