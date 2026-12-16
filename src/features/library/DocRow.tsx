import { MoreHorizontal, MoreVertical } from "lucide-react";
import { formatSize, timeAgo } from "../../lib/format";
import type { LibraryItem } from "./types";

interface Props { item: LibraryItem; grid?: boolean; onOpen: () => void; onRemove: () => void; onStats?: () => void; onSummary?: () => void; onEdit?: () => void; onReset?: () => void; onShelves?: () => void }

// What the reader imported (CBZ, TXT, MD), not the EPUB it became
export const formatLabel = (doc: LibraryItem["doc"]) => (doc.source ?? doc.format).toUpperCase();

export function Cover({ item, large }: { item: LibraryItem; large?: boolean }) {
  const { doc } = item;
  return doc.cover ? (
    <img className={`cover${large ? " large" : ""}`} src={doc.cover} alt="" />
  ) : (
    <span className={`cover placeholder ${doc.format}${large ? " large" : ""}`} aria-hidden="true">{formatLabel(doc)}</span>
  );
}

export function ProgressBar({ percent }: { percent: number }) {
  return (
    <span className="progress" role="progressbar" aria-valuenow={Math.round(percent * 100)} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${percent * 100}%` }} />
    </span>
  );
}

export function DocRow({ item, grid, onOpen, onRemove, onStats, onSummary, onEdit, onReset, onShelves }: Props) {
  const { doc, progress } = item;
  return (
    <li className="doc-row">
      <button className="doc-open" onClick={onOpen}>
        <Cover item={item} />
        <span className="doc-text">
          <span className="doc-title">{doc.title}</span>
          <span className="muted small">
            {doc.author ? `${doc.author} · ` : ""}{formatLabel(doc)} · {formatSize(doc.size)}{doc.shelves?.length ? ` · ${doc.shelves.join(", ")}` : ""}
          </span>
        </span>
        <span className="doc-status">
          <span className="muted small">{doc.openedAt ? `Last read ${timeAgo(doc.openedAt)}` : "Not started"}</span>
          {progress && (
            <span className="doc-progress">
              <ProgressBar percent={progress.percent} />
              <span className="muted small">{Math.round(progress.percent * 100)}%</span>
            </span>
          )}
        </span>
      </button>
      <details
        className="menu"
        onToggle={(e) => {
          const el = e.currentTarget;
          if (!el.open) return;
          document.querySelectorAll<HTMLDetailsElement>("details.menu[open]").forEach((d) => {
            if (d !== el) d.removeAttribute("open");
          });
          // Opens leftward and down by default; flip whichever way would leave the content area or the window
          el.classList.remove("opens-right", "opens-up");
          const list = el.querySelector(".menu-items")!.getBoundingClientRect();
          const area = (el.closest(".shell-main") ?? document.body).getBoundingClientRect();
          if (list.left < area.left) el.classList.add("opens-right");
          if (list.bottom > window.innerHeight) el.classList.add("opens-up");
        }}
      >
        <summary aria-label={`More actions for ${doc.title}`}>{grid ? <MoreVertical size={20} /> : <MoreHorizontal size={18} />}</summary>
        <div className="menu-items">
          {onEdit && <button className="menu-neutral" onClick={(e) => (e.currentTarget.closest("details")?.removeAttribute("open"), onEdit())}>Edit details</button>}
          {onShelves && <button className="menu-neutral" onClick={(e) => (e.currentTarget.closest("details")?.removeAttribute("open"), onShelves())}>Shelves…</button>}
          {onSummary && <button className="menu-neutral" onClick={(e) => (e.currentTarget.closest("details")?.removeAttribute("open"), onSummary())}>Summary</button>}
          {onStats && <button className="menu-neutral" onClick={(e) => (e.currentTarget.closest("details")?.removeAttribute("open"), onStats())}>Reading stats</button>}
          {onReset && (progress || doc.openedAt) && (
            <button className="menu-neutral" onClick={(e) => (e.currentTarget.closest("details")?.removeAttribute("open"), onReset())}>Reset progress</button>
          )}
          <button onClick={(e) => (e.currentTarget.closest("details")?.removeAttribute("open"), onRemove())}>Remove from device</button>
        </div>
      </details>
    </li>
  );
}
