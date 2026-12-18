import { Headphones, Search } from "lucide-react";
import { Toast, type ToastKind } from "../../components/Toast";
import { useEffect, useRef, useState } from "react";
import { confirmDanger } from "../../components/ConfirmDialog";
import type { Anchor } from "../../lib/anchor";
import { isComic, deleteAnnotation, deleteBookmark, listAnnotations, listBookmarks, saveAnnotation, saveBookmark, type Annotation, type Bookmark, type HighlightColor } from "../../lib/db";
import { LookupPanel } from "../lookup/LookupPanel";
import { ShareQuoteDialog } from "../share/ShareQuoteDialog";
import { ReadAloudBar } from "../readaloud/ReadAloudBar";
import { useReadAloud } from "../readaloud/useReadAloud";
import { ReadingTimer } from "../stats/ReadingTimer";
import { useReadingSession } from "../stats/useReadingSession";
import { keepScreenOn } from "../../lib/keepAwake";
import { AnnotationEditor } from "../notebook/AnnotationEditor";
import { citation } from "../notebook/citation";
import { BookmarkMenu } from "./BookmarkMenu";
import { FindBar } from "./FindBar";
import { ComicReader } from "./ComicReader";
import { EpubReader } from "./EpubReader";
import { PdfReader } from "./PdfReader";
import { SelectionToolbar } from "./SelectionToolbar";
import type { ReaderProps, TextBridge, TextSelection } from "./types";

// One count per page. A phone scroll fires a new EPUB location on almost every line, so the raw
// location would record hundreds of pages and the pages-per-hour pace would be nonsense. A comic in Side shows two
// pages ("Page 3–4 / 40") and both count; an EPUB whose page numbers are still being worked out reports only its
// chapter, and counts nothing until they are ready (otherwise its landing page counted twice).
function readingPageKeys(anchor: Anchor, label: string): string[] {
  if (anchor.kind === "pdf") return [`pdf:${anchor.page}`];
  const page = /Page (\d+)(?:–(\d+))? \/ \d+/.exec(label);
  if (!page) return [];
  const from = Number(page[1]);
  return Array.from({ length: Number(page[2] ?? from) - from + 1 }, (_, i) => `epub:${from + i}`);
}

type Props = Omit<ReaderProps, "annotations" | "onSelect" | "onAnnotationClick" | "tools" | "goTo" | "textRef"> & {
  next?: { title: string; open: () => void }; // the next book of this one's series, offered near the end
};

// Near the end of a book that has a next one in its series, offer to open it
const NEXT_AT = 0.97;

export function ReaderView(props: Props) {
  const [nearEnd, setNearEnd] = useState(false);
  const [nextDismissed, setNextDismissed] = useState(false);
  const { doc } = props;
  const session = useReadingSession(doc.id, props.prefs.idleMinutes);
  // Settings → Reader: keep the screen awake while this book is open
  useEffect(() => (props.prefs.keepAwake ? keepScreenOn() : undefined), [props.prefs.keepAwake]);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [editing, setEditing] = useState<Annotation>();
  const [message, setMessage] = useState<{ kind: ToastKind; text: string }>();
  const [lookup, setLookup] = useState<string>();
  const [sharing, setSharing] = useState<{ quote: string; location?: string }>();
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [here, setHere] = useState<{ anchor: Anchor; label: string }>();
  const [goTo, setGoTo] = useState<{ anchor: Anchor }>();
  const textRef = useRef<TextBridge>(null);
  const [finding, setFinding] = useState(false);
  const [findFocus, setFindFocus] = useState(0);

  // ⌘F / Ctrl+F opens find (EPUB chapter frames forward it here)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "f") return;
      e.preventDefault();
      setFinding(true);
      setFindFocus((n) => n + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Esc goes back to the library, unless it is closing something on top of the book (dialog, popover, find, a field)
  const { onClose } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || finding || (e.target as Element).closest?.("input, textarea, [contenteditable]")) return;
      if (document.querySelector("[role=dialog], [role=alertdialog]")) return;
      e.preventDefault(); // handled here, so the macOS window doesn't also take Esc as "leave full screen"
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finding, onClose]);
  // Listening counts as reading for the timer, even with no input
  const player = useReadAloud(doc.id, textRef, session.touch, (text) => setMessage({ kind: "warning", text }));

  useEffect(() => {
    listAnnotations(doc.id).then(setAnnotations, () => setMessage({ kind: "error", text: "Highlights could not be loaded." }));
    listBookmarks(doc.id).then(setBookmarks, () => setMessage({ kind: "error", text: "Bookmarks could not be loaded." }));
  }, [doc.id]);

  async function addBookmark(name: string) {
    if (!here) return;
    const b: Bookmark = { id: crypto.randomUUID(), docId: doc.id, anchor: here.anchor, label: here.label, name: name || here.label, createdAt: Date.now() };
    try {
      await saveBookmark(b);
      setBookmarks((list) => [...list, b]);
      setMessage({ kind: "success", text: "Bookmark saved." });
    } catch {
      setMessage({ kind: "error", text: "Could not save. Your device storage may be full." });
    }
  }

  async function removeBookmark(id: string) {
    const b = bookmarks.find((x) => x.id === id);
    if (!b || !(await confirmDanger(`Delete the bookmark “${b.name}”?`, "It's removed from this device and, at the next sync, from your other devices."))) return;
    deleteBookmark(id).then(() => setBookmarks((list) => list.filter((b) => b.id !== id)), () => setMessage({ kind: "error", text: "Could not delete." }));
  }

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(undefined), 2500);
    return () => clearTimeout(t);
  }, [message]);

  async function persist(a: Annotation) {
    try {
      await saveAnnotation(a);
      setAnnotations((list) => [...list.filter((x) => x.id !== a.id), a]);
    } catch {
      setMessage({ kind: "error", text: "Could not save. Your device storage may be full." });
    }
  }

  function create(color: HighlightColor, openEditor = false) {
    if (!selection) return;
    const now = Date.now();
    const a: Annotation = { id: crypto.randomUUID(), docId: doc.id, anchor: selection.anchor, label: selection.label, color, createdAt: now, updatedAt: now, version: 1 };
    persist(a);
    selection.clear();
    setSelection(null);
    if (openEditor) setEditing(a);
  }

  async function copy() {
    if (!selection) return;
    try {
      await navigator.clipboard.writeText(citation(doc, selection.anchor));
      setMessage({ kind: "success", text: "Quote copied with source." });
    } catch {
      setMessage({ kind: "warning", text: "Copy is not available here." });
    }
    selection.clear();
    setSelection(null);
  }

  const Reader = doc.format === "pdf" ? PdfReader : isComic(doc) ? ComicReader : EpubReader;
  const marked = !!here && bookmarks.some((b) => b.label === here.label);

  return (
    <>
      <Reader
        {...props}
        goTo={goTo}
        textRef={textRef}
        tools={
          <>
            <button className="icon-button" aria-label="Find in book" aria-pressed={finding} onClick={() => setFinding((f) => !f)}>
              <Search size={20} className={finding ? "accent" : undefined} />
            </button>
            <button
              className="icon-button"
              aria-label={player.state === "off" ? "Read aloud" : "Stop reading aloud"}
              aria-pressed={player.state !== "off"}
              onClick={player.state === "off" ? player.play : player.stop}
            >
              <Headphones size={20} className={player.state !== "off" ? "accent" : undefined} />
            </button>
            <BookmarkMenu bookmarks={bookmarks} here={here} onAdd={addBookmark} onDelete={removeBookmark} onGo={(b) => setGoTo({ anchor: b.anchor })} />
          </>
        }
        onLocation={(anchor, percent, label) => {
          for (const key of readingPageKeys(anchor, label)) session.location(key, percent);
          if (percent >= NEXT_AT) setNearEnd(true);
          setHere({ anchor, label });
          props.onLocation(anchor, percent, label);
        }}
        annotations={annotations}
        onSelect={setSelection}
        onAnnotationClick={(id) => setEditing(annotations.find((a) => a.id === id))}
      />
      {selection && (
        <SelectionToolbar
          selection={selection}
          onHighlight={(c) => create(c)}
          onNote={() => create("yellow", true)}
          onCopy={copy}
          onTranslate={() => (setLookup(selection.anchor.quote.exact), setSelection(null))}
          onShare={() => (setSharing({ quote: selection.anchor.quote.exact, location: selection.label }), setSelection(null))}
        />
      )}
      {lookup && <LookupPanel key={lookup} text={lookup} onClose={() => setLookup(undefined)} />}
      {editing && (
        <AnnotationEditor
          key={editing.id}
          annotation={editing}
          onSave={(a) => persist({ ...a, updatedAt: Date.now(), version: a.version + 1 })}
          onDelete={(a) =>
            deleteAnnotation(a.id).then(
              () => setAnnotations((list) => list.filter((x) => x.id !== a.id)),
              () => setMessage({ kind: "error", text: "Could not delete." }),
            )
          }
          onClose={() => setEditing(undefined)}
          onShare={(a) => setSharing({ quote: a.anchor!.quote.exact, location: a.label })}
        />
      )}
      {sharing && <ShareQuoteDialog {...sharing} title={doc.title} author={doc.author} onClose={() => setSharing(undefined)} />}
      {marked && <div className="bookmark-ribbon" aria-hidden="true" />}
      {finding && <FindBar docId={doc.id} bridge={textRef} scanned={doc.scanned} focusSignal={findFocus} onClose={() => setFinding(false)} />}
      <ReadingTimer docId={doc.id} session={session} />
      <ReadAloudBar player={player} location={here?.label} chapters={doc.format === "epub"} />
      {message && <Toast kind={message.kind}>{message.text}</Toast>}
      {props.next && nearEnd && !nextDismissed && !message && (
        <Toast kind="info" onDismiss={() => setNextDismissed(true)} action={<button type="button" onClick={props.next.open}>Read next</button>}>
          <p>Next in the series: {props.next.title}</p>
        </Toast>
      )}
    </>
  );
}
