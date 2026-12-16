import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { BookOpen, ChevronLeft, ChevronRight, Info, Languages, Palette, ScanText, Shield } from "lucide-react";
import { useEffect, useState } from "react";
import { formatSize } from "../../lib/format";
import { AppThemePicker, AppearanceMoreForm, ReadingMoreForm, ReadingPrefsForm } from "./ReadingPrefsForm";
import type { ReadingPrefs } from "./prefs";

interface Props { prefs: ReadingPrefs; onChange: (p: ReadingPrefs) => void }

// Shown in-app because CC BY / CC BY-SA require visible attribution and MPL/Apache ask for notices
const CREDITS: [string, string, string][] = [
  ["PDF rendering", "PDF.js — Mozilla", "Apache-2.0"],
  ["EPUB rendering", "epub.js — FuturePress", "BSD-2-Clause"],
  ["MOBI, AZW3 and FB2 import", "foliate-js — John Factotum", "MIT"],
  ["CBR, CB7 and CBT import", "libarchive.js — Nika Begiashvili; libarchive", "MIT; BSD-2-Clause"],
  ["Text recognition (OCR)", "Tesseract & tesseract.js, Indonesian and English language data", "Apache-2.0"],
  ["Offline translation", "Bergamot translator & Firefox Translations models — Mozilla", "MPL-2.0"],
  ["Optional book summary (AI)", "DistilBART CNN 6-6 ONNX — Xenova / sshleifer; Transformers.js", "Apache-2.0"],
  ["English dictionary", "Open English WordNet 2025 — Open English WordNet contributors", "CC BY 4.0"],
  ["Indonesian dictionary", "Wiktionary contributors, extracted by kaikki.org; adapted (first three senses)", "CC BY-SA 4.0"],
  ["Reading typeface", "Source Serif 4 — Adobe", "SIL OFL 1.1"],
  ["Icons", "Lucide", "ISC"],
];

const SECTIONS = ["reading", "appearance"] as const;
type Section = (typeof SECTIONS)[number] | "home";

export function SettingsPage({ prefs, onChange }: Props) {
  const [section, setSection] = useState<Section>("home");

  return (
    <div className="screen">
      <header className="page-header">
        <div>
          {section !== "home" && (
            <button type="button" className="link" onClick={() => setSection("home")}><ChevronLeft size={16} aria-hidden="true" /> Settings</button>
          )}
          <h1>{section === "reading" ? "Reading" : section === "appearance" ? "Appearance" : "Settings"}</h1>
          <p className="muted">
            {section === "reading" && "Adjust reading behavior and options."}
            {section === "appearance" && "Choose a theme for the app."}
            {section === "home" && "Customize your reading experience and learn more about LumaRead."}
          </p>
        </div>
      </header>

      {section === "home" && (
        <div className="settings-home">
          <div className="settings-shortcuts">
            <button type="button" className="card settings-shortcut" onClick={() => setSection("reading")}>
              <span className="settings-icon"><BookOpen size={18} aria-hidden="true" /></span>
              <span className="source-copy">
                <strong>Reading</strong>
                <span className="muted small">Adjust reading behavior and options.</span>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
            <button type="button" className="card settings-shortcut" onClick={() => setSection("appearance")}>
              <span className="settings-icon"><Palette size={18} aria-hidden="true" /></span>
              <span className="source-copy">
                <strong>Appearance</strong>
                <span className="muted small">Choose a theme for the app.</span>
              </span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
          <section className="card info-card">
            <span className="settings-icon"><Languages size={18} aria-hidden="true" /></span>
            <span className="source-copy">
              <strong>Translation &amp; Dictionary</strong>
              <span className="muted small">Select text while reading and tap Translate. Indonesian ⇄ English translation and both dictionaries run on this device, so lookups work offline and nothing you select is sent anywhere.</span>
            </span>
          </section>
          <FilesCard />
          <section className="card info-card">
            <span className="settings-icon"><Shield size={18} aria-hidden="true" /></span>
            <span className="source-copy">
              <strong>Privacy</strong>
              <span className="muted small">Your files, highlights, reading progress and settings stay on this device. Text recognition, dictionary and translation run here too. Sync only talks to devices you paired, over your Wi-Fi, and only while its page is open. Uninstalling the app removes your library, so export your highlights and notes to keep a copy.</span>
            </span>
          </section>
          <section className="card info-card">
            <span className="settings-icon"><Info size={18} aria-hidden="true" /></span>
            <span className="source-copy">
              <strong>About &amp; Licences</strong>
              <Updates />
              <dl className="credits">
                {CREDITS.map(([what, who, licence]) => (
                  <div key={what}>
                    <dt>{what}</dt>
                    <dd>{who} · <span className="muted">{licence}</span></dd>
                  </div>
                ))}
              </dl>
            </span>
          </section>
        </div>
      )}

      {section === "reading" && (
        <section className="card settings-detail">
          <h2>Reading preferences</h2>
          <ReadingPrefsForm prefs={prefs} onChange={onChange} />
        </section>
      )}
      {section === "reading" && <ReadingMoreForm prefs={prefs} onChange={onChange} />}
      {section === "appearance" && (
        <section className="card settings-detail">
          <h2>Theme</h2>
          <AppThemePicker prefs={prefs} onChange={onChange} />
        </section>
      )}
      {section === "appearance" && <AppearanceMoreForm prefs={prefs} onChange={onChange} />}
    </div>
  );
}

interface UpdateStatus { current: string; latest?: string; available: boolean; url?: string; message: string }
interface UpdateProgress { received: number; total?: number; phase: "download" | "install" }

function Updates() {
  const [version, setVersion] = useState<string>();
  const [status, setStatus] = useState<string>();
  const [progress, setProgress] = useState<UpdateProgress>();
  const [busy, setBusy] = useState(false);
  const android = /Android/i.test(navigator.userAgent);

  useEffect(() => {
    getVersion().then(setVersion, () => undefined);
  }, []);

  async function check() {
    setBusy(true);
    setProgress(undefined);
    setStatus("Checking for updates…");
    let unlisten: (() => void) | undefined;
    try {
      const info = await invoke<UpdateStatus>("check_update");
      if (!info.available || !info.url) {
        setStatus(info.message);
        return;
      }
      setStatus(`Downloading ${info.latest ?? "the update"}…`);
      unlisten = await listen<UpdateProgress>("update-progress", (event) => {
        setProgress(event.payload);
        if (event.payload.phase === "install") {
          setStatus(android ? "Confirm the install if Android asks. LumaRead will reopen." : "Installing. LumaRead will reopen.");
        }
      });
      await invoke("install_update", { url: info.url });
      setStatus(android ? "Confirm the install if Android asks. LumaRead will reopen." : "Installing. LumaRead will reopen.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
      setProgress(undefined);
    } finally {
      unlisten?.();
      setBusy(false);
    }
  }

  const pct = progress?.total ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : undefined;

  return (
    <div className="update-row">
      <p className="muted">{version ? `Version ${version}` : "LumaRead"}</p>
      <button className="button" disabled={busy} onClick={check}>Check for updates</button>
      {progress && (
        <div
          className="progress update-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
          aria-label="Update download"
        >
          <span className={pct == null ? "indeterminate" : undefined} style={pct == null ? undefined : { width: `${pct}%` }} />
        </div>
      )}
      {progress?.phase === "download" && progress.total ? (
        <p className="muted small">{formatSize(progress.received)} of {formatSize(progress.total)}</p>
      ) : null}
      {status && <p className="muted small" role="status">{status}</p>}
    </div>
  );
}

function FilesCard() {
  const [usage, setUsage] = useState<string>();
  useEffect(() => {
    navigator.storage?.estimate?.().then(({ usage: used = 0 }) => setUsage(formatSize(used)), () => undefined);
  }, []);
  return (
    <section className="card info-card">
      <span className="settings-icon"><ScanText size={18} aria-hidden="true" /></span>
      <span className="source-copy">
        <strong>OCR &amp; Files</strong>
        <span className="muted small">Scanned PDFs are recognised automatically, Indonesian and English, as you read. Use “Recognize all pages” in the reader to make a whole book searchable. EPUB and PDF up to 200 MB.</span>
      </span>
      {usage && <span className="storage-chip">Library storage on this device: {usage}</span>}
    </section>
  );
}
