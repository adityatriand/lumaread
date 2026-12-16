# Pending development

What is planned, waiting on a decision, or deliberately not built. Last updated 2026-12-16.

## In progress: more book formats (batches A–C)

Each format is converted to EPUB at import (like CBZ, TXT and Markdown), so the reader, search, highlights, read
aloud and sync work on it unchanged. Code: `src/features/library/convert.ts`, `convertBook.ts`, `detectFormat.ts`.

| Format | How | Status |
| :-- | :-- | :-- |
| FB2, FB2.ZIP | foliate-js `fb2.js` → EPUB | Built, needs checking with real files |
| HTML / HTM / XHTML | Own converter; scripts, styles and linked files dropped, inline images kept | Built, needs checking |
| CBR (RAR 4/5), CB7 (7z), CBT (TAR) | libarchive.js (WASM, worker at `/vendor/libarchive/`) → comic path | Built, needs checking |
| MOBI, AZW3 (KF8) | foliate-js `mobi.js` → EPUB, images/CSS/fonts copied in | Built, needs checking. DRM books are refused with a clear message |

Known limits:
- Links inside converted MOBI/AZW3/FB2 books are rewritten to chapter level; a link to a spot mid-chapter may land
  at the chapter start.
- HTML pages lose images that were separate files (only `data:` images come along).
- No CBR/CB7 password support.

## Next: batches D and E (not started)

| Batch | Formats | Approach | Rough cost |
| :-- | :-- | :-- | :-- |
| D | DOCX, ODT, RTF | DOCX through a library (e.g. mammoth), ODT is zipped XML, RTF needs a parser | ~200–350k tokens |
| E | DjVu | Its own page renderer, like the PDF reader | ~300–500k tokens |

Check each library's licence before adding it (the app has no licence yet and ships to other devices). DjVu
libraries are the main question.
