import type { OcrStatus } from "./useOcr";

// Scanned books and comics always show where text recognition stands, so a page that isn't searchable yet isn't a mystery
export function OcrStatusBar({ status, onRecognizeAll, what = "Scanned book" }: { status: OcrStatus; onRecognizeAll: () => void; what?: string }) {
  const { recognized, total, busyPage, wholeBook, failed } = status;
  const done = total > 0 && recognized >= total;
  const working = busyPage !== undefined;
  const text = failed
    ? "Text recognition failed on a page."
    : done
      ? "All pages recognized — the whole book is searchable."
      : working
        ? wholeBook
          ? `Recognizing all pages… ${recognized} of ${total}`
          : `Recognizing text on page ${busyPage}…`
        : `${what} · text recognized on ${recognized} of ${total} pages`;

  return (
    <div className={`ocr-status${working ? " working" : ""}`} role="status">
      {working && <span className="spinner" aria-hidden="true" />}
      <span className="ocr-text">{text}</span>
      {!done && !wholeBook && (
        <button className="link" onClick={onRecognizeAll}>{failed ? "Retry" : "Recognize all pages"}</button>
      )}
      {total > 0 && (
        <span className="ocr-progress" aria-hidden="true"><span style={{ width: `${(recognized / total) * 100}%` }} /></span>
      )}
    </div>
  );
}
