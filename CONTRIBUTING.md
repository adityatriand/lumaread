# Contributing to LumaRead

Thanks for helping. This guide covers reporting issues, setting up a development build, and how releases are made.

Using an AI coding agent? Point it at [AGENTS.md](AGENTS.md).

## Reporting bugs and ideas

Open an issue on [GitHub](https://github.com/adityatriand/lumaread/issues). For a bug, include your platform and app version (Settings → About), what you did, what you expected, and what happened. A sample file helps when the problem is with one book, if you can share it.

## Pull requests

- Keep each pull request small and focused on one change.
- Say what changed and why, and how you checked it (`pnpm build`, `pnpm test`, `pnpm test:e2e`, or a manual check in `pnpm tauri dev`).
- LumaRead must keep working offline (the network is only for actions the user starts, such as downloading a book) and keep all user data on the device. Changes that add accounts, servers or analytics will not be accepted.
- Contributions are accepted under the [MIT License](LICENSE).

## Setup

### Prerequisites

| Tool | For |
| :-- | :-- |
| [Node.js](https://nodejs.org) + [pnpm](https://pnpm.io) | web build, tests |
| [Rust](https://rustup.rs) + [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/) | desktop app |
| Android SDK + NDK | Android app only |
| `unzip` | building the dictionaries |

### Install

```sh
git clone https://github.com/adityatriand/lumaread.git
cd lumaread
pnpm install
pnpm setup:data        # once: builds data/dictionaries (~16 MB), downloads and verifies data/translation (~41 MB)
pnpm setup:summarize   # optional: DistilBART ONNX for AI summary rewrite (~284 MB)
pnpm tauri dev         # desktop dev window
```

> [!NOTE]
> `data/` is generated, not committed (attribution files stay tracked). If dictionaries/translation are missing, the build stops and tells you to run `pnpm setup:data`. The summarization pack is optional to embed; the app can also download it on first AI rewrite.

## Development

| Command | What it does |
| :-- | :-- |
| `pnpm tauri dev` | Desktop dev window (Vite on port 1420) |
| `pnpm build` | Type-check + web build |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | Playwright in Chrome (stands in for the Android WebView) and WebKit (for the macOS app), against `vite preview` with the app's CSP |
| `pnpm setup:summarize` | Optional DistilBART ONNX pack (~284 MB) for AI summary rewrite |
| `pnpm tauri android dev` | Android dev build |

```sh
# Android
export ANDROID_HOME=$HOME/Library/Android/sdk
export NDK_HOME=$ANDROID_HOME/ndk/29.0.14206865
pnpm tauri android build --apk --debug --target aarch64
```

E2E tests stub `globalThis.isTauri` and Tauri's IPC to drive the UI in a browser. In a plain browser the app shows only an "open the app" screen (`src/main.tsx`).

<details>
<summary><b>Platform gotchas worth knowing</b></summary>

- **WebKit streams:** the macOS webview can't `for await` a `ReadableStream`, which pdf.js uses for text extraction. `src/lib/pdf.ts` polyfills it; without it, search indexing and scanned-PDF detection (and so OCR) silently fail in the app.
- **`%PDF` in scripts:** Tauri picks MIME types by sniffing content, so a script with `%PDF` in its first 1 KB would be served as `application/pdf`. The Vite build refuses such a chunk.
- **Read aloud:** macOS uses the webview's `speechSynthesis`. The Android WebView has none, so `src-tauri/plugins/readaloud` drives Android's TextToSpeech. Indonesian may need an offline voice installed in Android Settings → Text-to-speech.
- **Wi-Fi sync:** devices find each other by UDP broadcast on port 47321 and talk over TCP while the Sync page is open. Pairing is ECDH (P-256) confirmed by a 6-digit code on both screens; messages are AES-256-GCM encrypted in the web app, so the native side only relays ciphertext. macOS 15+ asks once for Local Network access (`src-tauri/Info.plist`); Android holds a multicast lock only while syncing.
- **EPUB in WebKit:** `allowScriptedContent` is needed for selection, links and keys to work in the macOS app; book scripts stay blocked by an injected CSP.
- **Pinch zoom:** the viewport and Android WebView refuse page zoom so chrome stays usable; enlarge EPUB text with A+/A− and PDF with the Zoom control.

</details>

## Release

> [!NOTE]
> Maintainer only. Publishing a release needs write access to this repository, the Drive folder that serves updates, and the Android signing key. Contributors don't need this section: build and test locally with the commands above, then open a pull request.

One command bumps the version, commits, pushes, and builds the Apple Silicon DMG and the ARM64 APK. Android rejects an update whose version is not higher. The bump writes the same number into `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. Tauri turns that into Android's versionCode (`major * 1000000 + minor * 1000 + patch`), so a patch bump is enough.

```sh
pnpm release                 # upload the installers with rclone, then delete the build output
pnpm release --manual        # copy LumaRead-macos-aarch64.dmg and LumaRead-android-arm64.apk into ~/Downloads
pnpm release --finish        # after those Drive files are replaced: write version.txt, then delete the build output
pnpm release minor           # bump the minor (or major) instead of the patch
```

`--rclone` is the default. `--manual` leaves `version.txt` unchanged until `pnpm release --finish`, so installed apps are not offered the new version before the files exist. Replace the Drive files in place. A second copy gets a new id and breaks updates.

The individual steps are still available:

```sh
pnpm version:bump                                              # 1.1.0 → 1.1.1 (or: pnpm version:bump minor | major)
pnpm tauri build --target aarch64-apple-darwin --bundles dmg   # Apple Silicon
pnpm tauri build --target x86_64-apple-darwin --bundles dmg    # Intel Macs (rustup target add x86_64-apple-darwin)
pnpm tauri android build --apk --target aarch64                 # signed APK for 64-bit ARM phones (nearly all in use)
pnpm publish:update                                            # rclone only, after a local build
```

| Platform | Signing |
| :-- | :-- |
| **macOS** | Ad-hoc signed (`signingIdentity: "-"`), macOS 13.3+. Without a Developer ID, the first launch shows "unidentified developer": right-click the app → Open once. Notarized builds need an Apple Developer account |
| **Android** | Release key in `~/.lumaread-release/` (`lumaread-release.jks` + `keystore.properties`), read by `src-tauri/gen/android/app/build.gradle.kts`. Set `LUMAREAD_KEYSTORE_PROPERTIES` for another location (CI). Nothing secret is in the repo |

> [!WARNING]
> Back up `~/.lumaread-release/`. Without that key, no update can ever be signed for installed Android apps.

- **Version** is bumped by `pnpm release` before a build. Android's versionCode is derived from it.
- **Updates:** `pnpm release` overwrites the DMG, APK, and `version.txt` in the shared Google Drive folder, so the folder stays one build in size and nothing is stored in the git repo. `pnpm release --manual` copies the same file names into Downloads for a hand upload, and `pnpm release --finish` writes `version.txt` once those files are replaced. Settings → About → Check for updates downloads that build and installs it. On macOS it runs `xattr -cr` after install. The upload uses rclone (`brew install rclone`), signed in once on this Mac to the Drive folder.
- **Size:** Tauri compresses the web assets (~46 MB, mostly translation models) into the native binary, so each CPU architecture in a package carries its own copy. A universal APK (4 ABIs) is ~187 MB; one architecture per package is ~50 MB. Add `--target armv7` for old 32-bit phones; x86 / x86_64 are only emulators.

## Architecture

```mermaid
flowchart LR
  subgraph Shell["Tauri 2 shell (Rust)"]
    P["fs · dialog · quoteshare · readaloud · lansync"]
  end
  subgraph App["Webview (React)"]
    R["Reader<br/>PDF · EPUB engines"] --> F["Highlights · Bookmarks · OCR<br/>Lookup · Read aloud · Stats"]
  end
  DB[("IndexedDB v8")]
  V["/vendor/* offline assets<br/>pdf.js · tesseract · Bergamot · dictionaries"]
  App --> DB
  App --> V
  App -- IPC --> Shell
```

Reader engines take and emit LumaRead's own anchors (`src/lib/anchor.ts`), never pdf.js / epub.js locations. That keeps stored progress, highlights and bookmarks independent of library internals.

<details>
<summary><b>Project layout</b></summary>

```
src/lib/                       db.ts (IndexedDB v8), anchor.ts, hash.ts, pdf.ts, rects.ts, saveFile.ts, zip.ts
src/components/                AppShell, Select, ConfirmDialog, useOutsideClose
src/features/library/          import (+ CBZ/TXT/MD → EPUB in convert.ts), Home, Library, shelves
src/features/reader/           ReaderView, PdfReader, EpubReader, ReaderChrome, BookmarkMenu, FindBar
src/features/bookmarks/        Bookmarks page
src/features/sync/             merge rules, wire format + crypto, pairing & sync protocol, Sync page
src/features/readaloud/        speech (voices + sentence chunks), playback hook, player bar
src/features/notebook/         Highlights & Notes, editor, Markdown/CSV export
src/features/summary/          extractive TF–IDF + optional DistilBART rewrite (abstractive.ts)
src/features/search/           text indexing (+ scanned-PDF detection), search
src/features/ocr/              tesseract worker, OCR queue, selectable OCR text layer
src/features/lookup/           dictionary, stemmers, Bergamot translation client
src/features/stats/            reading sessions, timer, charts, Stats page, achievement card
src/features/share/            card canvas, quote card, share dialog
src/features/settings/         reading prefs, privacy, licences
scripts/                       build-dictionaries, fetch-translation-models, fetch-summarization-model
vite.config.ts                 vendor-assets plugin: serves offline runtime files at /vendor/*
src-tauri/                     Rust shell, CSP, capabilities, Android project in gen/android
src-tauri/plugins/quoteshare/  Android share sheet via FileProvider (no storage permission)
src-tauri/plugins/readaloud/   Android TextToSpeech for read aloud
src-tauri/plugins/lansync/     Wi-Fi sync transport: UDP discovery + TCP relay of encrypted messages
```

Size added by offline features: pdf.js assets 3.5 MB, OCR 7.8 MB, dictionaries ~16 MB (JSON, compresses well), translation ~46 MB. Optional summarization pack ~284 MB.

</details>
