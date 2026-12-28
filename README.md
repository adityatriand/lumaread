<div align="center">

<img src="public/lumaread-logo-horizontal.png" alt="LumaRead" width="320" />

**A private reading library for macOS and Android that works offline.**<br />
Read EPUB and PDF, highlight, take notes, look words up, translate, listen, and track your reading, all on your device.

![Version](https://img.shields.io/badge/version-1.1.19-5b5bd6)
![Platforms](https://img.shields.io/badge/platforms-macOS%2013.3%2B%20%7C%20Android-1b1b2f)
![Offline](https://img.shields.io/badge/reading-works%20offline-2ea44f)
![License](https://img.shields.io/badge/license-MIT-blue)

[Screenshots](#screenshots) · [Download](#download) · [Features](#features) · [Offline and online](#offline-and-online) · [Your data](#your-data) · [Credits](#credits) · [Contributing](#contributing)

</div>

---

## Why LumaRead

- **Private by design.** No accounts, no servers, no analytics. Your books and notes stay on your device.
- **Offline by default.** Reading, PDF rendering, OCR, dictionaries, translation and read-aloud run on the device. The app only goes online when you ask it to; see [Offline and online](#offline-and-online).
- **Mac and phone.** The same app on macOS and Android, kept in step by Wi-Fi sync between your own devices.

## Screenshots

| Library | Reader |
| :-: | :-: |
| ![Library](docs/screenshots/library.png) | ![Reader](docs/screenshots/reader.png) |
| **Highlights & notes** | **Reading stats** |
| ![Highlights and notes](docs/screenshots/notes.png) | ![Reading stats](docs/screenshots/stats.png) |

## Download

Both installers are in the [LumaRead Google Drive folder](https://drive.google.com/drive/folders/1sYUxeuj1pVH2Rvw8orpCgWPr2AsCt_gt).

| Platform | Download | Requires |
| :-- | :-- | :-- |
| macOS (Apple Silicon) | [LumaRead-macos-aarch64.dmg](https://drive.google.com/drive/folders/1sYUxeuj1pVH2Rvw8orpCgWPr2AsCt_gt) | macOS 13.3 or later |
| Android (64-bit ARM) | [LumaRead-android-arm64.apk](https://drive.google.com/drive/folders/1sYUxeuj1pVH2Rvw8orpCgWPr2AsCt_gt) | Android phone with a 64-bit ARM chip (nearly all in use) |

- **macOS:** the app is not notarized, so the first launch shows "unidentified developer". Right-click the app, choose **Open**, and confirm once.
- **Android:** allow installing apps from your browser or file manager when asked, then open the APK.
- **Updates:** Settings → About → **Check for updates** downloads and installs the newest build.

## Features

### Library
| | |
| :-- | :-- |
| **Import** | EPUB and PDF, plus MOBI/AZW3 (without DRM), FB2, comics (CBZ, CBR, CB7, CBT), TXT, Markdown and HTML (converted to EPUB on import, so highlights, search, read aloud and sync work on them too). Format is checked from file contents, duplicates are caught by SHA-256, files up to 200 MB, cover thumbnails |
| **Details** | Titles and authors from metadata or from `Title - Author` file names, editable afterwards |
| **Home & Library** | Continue reading, recent files; format tabs (E-books, PDF, Comics, Text), filter by shelf and status, sort by recent, added, title, author or progress |
| **Shelves** | Put books on your own shelves from a book's menu; rename or delete shelves under Manage shelves |

### Reading
| | |
| :-- | :-- |
| **PDF** | pdf.js viewer with zoom presets and selectable text. JBIG2 / JPEG 2000 scans, CJK and non-embedded fonts render offline |
| **EPUB** | Chapters, font size, line spacing, Source Serif 4. The book's own scripts are always blocked |
| **Focus mode** | Header and footer float away so the page fills the screen. Tap the page (or hover an edge on desktop) to bring them back |
| **Page colour** | Light, Sepia or Dark for both EPUB and PDF. Sepia tints the PDF page itself, not just the margins |
| **Layouts** | Desktop: Scroll or Side by side (book spreads, cover alone). Phone: Scroll or Swipe, one page per swipe |
| **Bookmarks** | Name a place, jump back from the reader or the Bookmarks page, rename or delete. A ribbon marks bookmarked pages |
| **Find in book** | ⌘F / Ctrl+F or the search button: every match in the open book, ignoring case and accents, highlighted page by page |
| **Read aloud** | Uses the device's installed voices, follows along highlighting the sentence, 0.75×–2× speed, sleep timer (15 / 30 / 60 min or end of chapter). Scanned pages are run through OCR just before they're read |
| **Progress** | Saved as a versioned anchor and restored on reopen. Jumping in from a highlight, note, bookmark or search hit doesn't overwrite your last-read page |

### Notes & knowledge
| | |
| :-- | :-- |
| **Highlights & notes** | 4 colours, notes on highlights or whole documents, copy a quote with its source |
| **Summary** | On-device extractive overview (library ⋮ → Summary). **Rewrite with AI** downloads DistilBART once (~284 MB) into the device cache, or uses `pnpm setup:summarize` / `LUMAREAD_EMBED_SUMMARIZE=1` if you embed it — never uploaded |
| **Export** | Markdown or CSV through the system save dialog. CSV is formula-safe with a UTF-8 BOM |
| **Search** | Titles, book text, highlights and notes, ignoring case and accents. Results open the right page or chapter (⌘K / Ctrl+K) |
| **OCR** | tesseract.js (Indonesian + English) for scanned PDFs. The page being read is recognised automatically; recognised words are selectable, highlightable and searchable |
| **Dictionary** | Open English WordNet and Indonesian Wiktionary, with Indonesian root finding (`menatap` → `tatap`) |
| **Translation** | Indonesian ⇄ English with Mozilla's Bergamot models, entirely on the device |

### Habits & sharing
| | |
| :-- | :-- |
| **Reading timer** | Total time on the book. Pauses itself when the window is hidden or after 10 minutes without input; tap to pause or resume |
| **Reading stats** | Active time, pages, streaks, pace and time left, for 7 / 30 / 90 days, all books or one, as charts or tables |
| **Achievement cards** | Story or square image with a bar or line chart (days on the x axis, minutes on the y axis) |
| **Quote cards** | Any highlight as a 1080×1920 story or 1080×1080 square (Luma / Paper / Night). Android opens the system share sheet; desktop saves or copies the image |
| **Wi-Fi sync** | Pair your Mac and phone once (both screens show the same 6-digit code), then **Sync now** copies books both ways and merges progress, highlights, notes, bookmarks and reading stats. Newest change wins, deletions carry over, and a book removed from one device is never deleted elsewhere. No internet or account involved |
| **Safe deletes** | Removing a book, resetting progress or deleting a highlight, note or bookmark always asks first |
| **App theme** | Light (default), Dark, or follow the system |

## Offline and online

**Works with no connection:** importing your own files, reading EPUB, PDF, comics and text, highlights and notes, search, OCR, dictionary, translation, read-aloud, the extractive summary, reading stats, quote and achievement cards, and export.

**Goes online only when you start it:**

| Action | Connects to | What is sent |
| :-- | :-- | :-- |
| Downloading books | Project Gutenberg (`gutenberg.org`) and Internet Archive (`archive.org`) | Your search text, then the download of the book you pick |
| **Rewrite with AI** (summary) | Hugging Face, once, to fetch the DistilBART model (~284 MB) | Nothing from your books; the model then runs on the device. Builds with the model embedded skip this |
| **Check for updates** | Google Drive, where the installers are hosted | A plain download request for the version file and installer |
| **Wi-Fi sync** | Your own paired devices on the local network | Your library, progress and notes; not the internet |

The app never checks for updates or downloads anything on its own, and there are no accounts, ads or analytics.

## Your data

Books, highlights, notes, OCR results and reading stats live in the app's own storage on the device. They are never uploaded; the only place they go is your own paired devices through Wi-Fi sync, encrypted.

> [!IMPORTANT]
> Your library is stored inside the app. Uninstalling the app deletes it. Export your highlights and notes (Markdown / CSV) as a backup.

## Credits

LumaRead stands on these open projects (also listed in the app under Settings → About & licences):

| Component | By | Licence |
| :-- | :-- | :-- |
| PDF rendering | PDF.js — Mozilla | Apache-2.0 |
| EPUB rendering | epub.js — FuturePress | BSD-2-Clause |
| MOBI, AZW3 and FB2 import | foliate-js — John Factotum | MIT |
| CBR, CB7 and CBT import | libarchive.js — Nika Begiashvili; libarchive | MIT; BSD-2-Clause |
| Text recognition (OCR) | Tesseract & tesseract.js, Indonesian and English data | Apache-2.0 |
| Offline translation | Bergamot translator & Firefox Translations models — Mozilla | MPL-2.0 |
| Optional book summary (AI) | DistilBART CNN 6-6 ONNX — Xenova / sshleifer; Transformers.js | Apache-2.0 |
| English dictionary | Open English WordNet 2025 contributors | CC BY 4.0 |
| Indonesian dictionary | Wiktionary contributors, via kaikki.org (first three senses) | CC BY-SA 4.0 |
| Reading typeface | Source Serif 4 — Adobe | SIL OFL 1.1 |
| Icons | Lucide | ISC |

## Contributing

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, development and release notes.

## License

[MIT](LICENSE) © 2026 Aditya Tri Ananda. Contributions are accepted under the same license. The third-party components above keep their own licences.

<div align="center">
<sub>© 2026 Aditya Tri Ananda</sub>
</div>
