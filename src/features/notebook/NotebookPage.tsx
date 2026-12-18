import { Download, Plus } from "lucide-react";
import { ViewToggle } from "../../components/ViewToggle";
import { Toast, type ToastKind } from "../../components/Toast";
import { useEffect, useMemo, useState } from "react";
import type { Anchor } from "../../lib/anchor";
import { deleteAnnotation, listAnnotations, saveAnnotation, type Annotation } from "../../lib/db";
import { timeAgo } from "../../lib/format";
import { saveTextFile } from "../../lib/saveFile";
import type { LibraryItem } from "../library/types";
import { startAnchor } from "../reader/startAnchor";
import { Select } from "../../components/Select";
import { ShareQuoteDialog } from "../share/ShareQuoteDialog";
import { AnnotationEditor } from "./AnnotationEditor";
import { toCsv, toMarkdown, type ExportRow } from "./exportNotes";

interface Props { items: LibraryItem[]; grid?: boolean; onGridChange?: (grid: boolean) => void; onOpenAt: (item: LibraryItem, at?: Anchor) => void }

type Tab = "highlights" | "notes";

const closeMenu = (e: { currentTarget: Element }) => e.currentTarget.closest("details")?.removeAttribute("open");

export function NotebookPage({ items, grid = false, onGridChange, onOpenAt }: Props) {
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [tab, setTab] = useState<Tab>("highlights");
  const [docId, setDocId] = useState("");
  const [editing, setEditing] = useState<Annotation>();
  const [message, setMessage] = useState<{ kind: ToastKind; text: string }>();
  const [sharing, setSharing] = useState<Annotation>();

  const byId = useMemo(() => new Map(items.map((i) => [i.doc.id, i])), [items]);

  useEffect(() => {
    listAnnotations().then(setAnnotations, () => setMessage({ kind: "error", text: "Your notebook could not be loaded." }));
  }, []);

  const inScope = annotations.filter((a) => byId.has(a.docId) && (!docId || a.docId === docId));
  const shown = inScope
    .filter((a) => (tab === "highlights" ? a.anchor : a.note))
    .sort((a, b) => b.updatedAt - a.updatedAt);

  async function persist(a: Annotation) {
    await saveAnnotation(a);
    setAnnotations((list) => [...list.filter((x) => x.id !== a.id), a]);
  }

  async function exportAs(kind: "md" | "csv") {
    // Document order, then position within it, so the export reads like the book
    const rows: ExportRow[] = inScope
      .map((a) => ({ doc: byId.get(a.docId)!.doc, annotation: a }))
      .sort((x, y) => x.doc.title.localeCompare(y.doc.title) || x.annotation.createdAt - y.annotation.createdAt);
    const name = `lumaread-notes-${new Date().toISOString().slice(0, 10)}.${kind}`;
    try {
      if (await saveTextFile(name, kind === "md" ? toMarkdown(rows) : toCsv(rows))) setMessage({ kind: "success", text: `Exported ${rows.length} items.` });
    } catch {
      setMessage({ kind: "error", text: "Export failed. Try another location." });
    }
  }

  function newNote() {
    const now = Date.now();
    setEditing({ id: crypto.randomUUID(), docId, color: "yellow", createdAt: now, updatedAt: now, version: 0 });
  }

  return (
    <div className="screen">
      <header className="page-header">
        <h1>Highlights &amp; Notes</h1>
        {onGridChange && <ViewToggle grid={grid} onChange={onGridChange} />}
        <details className="menu export-menu">
          <summary className={`button${inScope.length ? "" : " disabled"}`} aria-disabled={!inScope.length}>
            <Download size={16} aria-hidden="true" /> Export
          </summary>
          {inScope.length > 0 && (
            <div className="menu-items">
              <button className="menu-neutral" onClick={(e) => (closeMenu(e), exportAs("md"))}>Markdown (.md)</button>
              <button className="menu-neutral" onClick={(e) => (closeMenu(e), exportAs("csv"))}>Spreadsheet (.csv)</button>
            </div>
          )}
        </details>
      </header>

      <div className="toolbar-row">
        <div className="tabs" role="tablist">
          {(["highlights", "notes"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t === "highlights" ? "Highlights" : "Notes"}
            </button>
          ))}
        </div>
        <Select
          label="Document"
          className="doc-filter"
          value={docId}
          options={[{ value: "", label: "All documents" }, ...items.map((i) => ({ value: i.doc.id, label: i.doc.title }))]}
          onChange={setDocId}
        />
      </div>

      {shown.length === 0 ? (
        <p className="empty muted">
          {tab === "highlights" ? "Select text while reading to highlight it." : "Notes you add to highlights or documents appear here."}
        </p>
      ) : (
        <ul className={grid ? "note-list grid" : "note-list"}>
          {shown.map((a) => {
            const item = byId.get(a.docId)!;
            return (
              <li key={a.id} className={`note-card hl-border-${a.color}`}>
                <button className="note-open" onClick={() => onOpenAt(item, a.anchor && startAnchor(a.anchor))}>
                  {a.anchor && <span className="note-quote">“{a.anchor.quote.exact}”</span>}
                  {a.note && <span className="note-text">{a.note}</span>}
                  <span className="muted small">{[item.doc.title, a.label, timeAgo(a.updatedAt)].filter(Boolean).join(" · ")}</span>
                </button>
                <div className="note-actions">
                  {a.anchor && <button className="link" onClick={() => setSharing(a)}>Share</button>}
                  <button className="link" onClick={() => setEditing(a)}>Edit</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {tab === "notes" && (
        <button className="fab" onClick={newNote} disabled={!docId} title={docId ? "New note" : "Pick a document first"} aria-label="New note">
          <Plus size={22} />
        </button>
      )}

      {editing && (
        <AnnotationEditor
          annotation={editing}
          onSave={(a) => {
            // A new document note with no text isn't worth keeping
            if (!a.anchor && !a.note) return;
            persist({ ...a, updatedAt: Date.now(), version: a.version + 1 }).catch(() => setMessage({ kind: "error", text: "Could not save." }));
          }}
          onDelete={(a) => deleteAnnotation(a.id).then(() => setAnnotations((list) => list.filter((x) => x.id !== a.id)))}
          onClose={() => setEditing(undefined)}
          onShare={setSharing}
        />
      )}
      {sharing && (
        <ShareQuoteDialog
          quote={sharing.anchor!.quote.exact}
          title={byId.get(sharing.docId)!.doc.title}
          author={byId.get(sharing.docId)!.doc.author}
          location={sharing.label}
          onClose={() => setSharing(undefined)}
        />
      )}
      {message && <Toast kind={message.kind} onDismiss={() => setMessage(undefined)}>{message.text}</Toast>}
    </div>
  );
}
