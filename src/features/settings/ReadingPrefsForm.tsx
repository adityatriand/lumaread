import { AlignJustify, AlignLeft, BookOpen, Columns2, Menu, MoveHorizontal, MoveVertical } from "lucide-react";
import { LAYOUTS, LINE_HEIGHTS, THEMES, effectiveLayout, type Accent, type AppTheme, type Layout, type LineSpacing, type ReadingPrefs, type Theme } from "./prefs";

interface Props {
  prefs: ReadingPrefs;
  onChange: (p: ReadingPrefs) => void;
  format?: "pdf" | "epub"; // PDFs and comics (pages are images) keep their own typography, so font and spacing only show for EPUB
}

const SPACING_ICONS = { compact: AlignJustify, normal: Menu, relaxed: AlignLeft };
const LAYOUT_ICONS: Record<Layout, typeof BookOpen> = { continuous: MoveVertical, spread: Columns2, horizontal: MoveHorizontal };
const label = (s: string) => s[0].toUpperCase() + s.slice(1);

export function ReadingPrefsForm({ prefs, onChange, format }: Props) {
  const set = (next: Partial<ReadingPrefs>) => onChange({ ...prefs, ...next });
  const layout = effectiveLayout(prefs.layout);

  return (
    <div className="prefs">
      <fieldset>
        <legend>Page layout</legend>
        <div className="segmented wide" role="radiogroup" aria-label="Page layout">
          {LAYOUTS.map(({ value, label: text }) => {
            const Icon = LAYOUT_ICONS[value];
            return (
              <button key={value} role="radio" aria-checked={layout === value} aria-pressed={layout === value} onClick={() => set({ layout: value })}>
                <Icon size={16} aria-hidden="true" /> {text}
              </button>
            );
          })}
        </div>
      </fieldset>

      {format !== "pdf" && (
        <>
          <fieldset>
            <legend>Font size</legend>
            <div className="segmented">
              <button onClick={() => set({ fontSize: Math.max(70, prefs.fontSize - 10) })} aria-label="Smaller text">A−</button>
              <span aria-live="polite">{prefs.fontSize}%</span>
              <button onClick={() => set({ fontSize: Math.min(200, prefs.fontSize + 10) })} aria-label="Larger text">A+</button>
            </div>
          </fieldset>

          <fieldset>
            <legend>Line spacing</legend>
            <div className="segmented">
              {(Object.keys(LINE_HEIGHTS) as LineSpacing[]).map((s) => {
                const Icon = SPACING_ICONS[s];
                return (
                  <button key={s} aria-label={label(s)} aria-pressed={prefs.lineSpacing === s} onClick={() => set({ lineSpacing: s })}>
                    <Icon size={18} />
                  </button>
                );
              })}
            </div>
          </fieldset>
        </>
      )}

      <fieldset>
        <legend>Page color</legend>
        <div className="theme-options">
          {(Object.keys(THEMES) as Theme[]).map((t) => (
            <label key={t} className="theme-option">
              <input type="radio" name="page-theme" checked={prefs.theme === t} onChange={() => set({ theme: t })} />
              <span className="swatch" style={{ background: THEMES[t].background }} />
              {label(t)}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

const APP_THEMES: { value: AppTheme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match system" },
];

export function AppThemePicker({ prefs, onChange }: Pick<Props, "prefs" | "onChange">) {
  return (
    <div className="theme-cards" role="radiogroup" aria-label="App theme">
      {APP_THEMES.map((t) => (
        <label key={t.value} className="theme-card">
          <span className={`theme-preview app-${t.value}`} />
          <span><input type="radio" name="app-theme" checked={prefs.appTheme === t.value} onChange={() => onChange({ ...prefs, appTheme: t.value })} /> {t.label}</span>
        </label>
      ))}
    </div>
  );
}

function Choice<T extends string | number | boolean>({ legend, value, options, onChange }: { legend: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="segmented">
        {options.map(([v, text]) => (
          <button key={String(v)} aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="option-row">
      <span>
        <strong>{label}</strong>
        <span className="muted small">{hint}</span>
      </span>
      <button type="button" className="switch" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />
    </div>
  );
}

// Settings → Reading, below the options the reader's own panel shares
export function ReadingMoreForm({ prefs, onChange }: Pick<Props, "prefs" | "onChange">) {
  const set = (next: Partial<ReadingPrefs>) => onChange({ ...prefs, ...next });
  return (
    <>
      <section className="card settings-detail prefs">
        <h2>Text</h2>
        <p className="muted small">For EPUB, MOBI, FB2, text and web pages.</p>
        <Choice legend="Typeface" value={prefs.fontFamily} options={[["serif", "Serif"], ["sans", "Sans"]]} onChange={(fontFamily) => set({ fontFamily })} />
        <Choice legend="Alignment" value={prefs.textAlign} options={[["book", "As the book"], ["justify", "Justified"], ["left", "Left"]]} onChange={(textAlign) => set({ textAlign })} />
        <Choice legend="Margins" value={prefs.margins} options={[["narrow", "Narrow"], ["normal", "Normal"], ["wide", "Wide"]]} onChange={(margins) => set({ margins })} />
      </section>
      <section className="card settings-detail prefs">
        <h2>Comics</h2>
        <Choice legend="Open in Scroll at" value={prefs.comicZoom} options={[["fit", "Fit width"], ["page", "Fit page"]]} onChange={(comicZoom) => set({ comicZoom })} />
        <Choice legend="Reading direction" value={prefs.rtl} options={[[false, "Left to right"], [true, "Right to left (manga)"]]} onChange={(rtl) => set({ rtl })} />
      </section>
      <section className="card settings-detail option-list">
        <h2>Reader</h2>
        <Toggle label="Keep the screen on" hint="The screen stays awake while a book is open." checked={prefs.keepAwake} onChange={(keepAwake) => set({ keepAwake })} />
        <Toggle label="Tap edges to turn pages" hint="In Side and Swipe, tap the left or right edge for the previous or next page; the middle shows the bars." checked={prefs.tapTurn} onChange={(tapTurn) => set({ tapTurn })} />
        <Toggle label="Always show the bars" hint="Keep the top and bottom bars on screen instead of fading them while you read." checked={prefs.pinBars} onChange={(pinBars) => set({ pinBars })} />
      </section>
      <section className="card settings-detail prefs">
        <h2>Reading timer</h2>
        <Choice legend="Pause after no input for" value={prefs.idleMinutes} options={[[5, "5 min"], [10, "10 min"], [20, "20 min"]]} onChange={(idleMinutes) => set({ idleMinutes })} />
        <Choice legend="Daily goal" value={prefs.dailyGoal} options={[[0, "Off"], [15, "15 min"], [30, "30 min"], [60, "1 hour"]]} onChange={(dailyGoal) => set({ dailyGoal })} />
      </section>
    </>
  );
}

const ACCENTS: { value: Accent; label: string; color: string }[] = [
  { value: "purple", label: "Purple", color: "#5b5bd6" },
  { value: "blue", label: "Blue", color: "#2563eb" },
  { value: "green", label: "Green", color: "#15803d" },
  { value: "rose", label: "Rose", color: "#e11d48" },
  { value: "orange", label: "Orange", color: "#ea580c" },
];

// Settings → Appearance, below the theme
export function AppearanceMoreForm({ prefs, onChange }: Pick<Props, "prefs" | "onChange">) {
  const set = (next: Partial<ReadingPrefs>) => onChange({ ...prefs, ...next });
  return (
    <section className="card settings-detail prefs">
      <fieldset>
        <legend>Accent colour</legend>
        <div className="theme-options">
          {ACCENTS.map((a) => (
            <label key={a.value} className="theme-option">
              <input type="radio" name="accent" checked={prefs.accent === a.value} onChange={() => set({ accent: a.value })} />
              <span className="swatch" style={{ background: a.color }} />
              {a.label}
            </label>
          ))}
        </div>
      </fieldset>
      <Choice legend="App text size" value={prefs.uiScale} options={[["small", "Small"], ["normal", "Default"], ["large", "Large"]]} onChange={(uiScale) => set({ uiScale })} />
      <Choice legend="Library view" value={prefs.libraryView} options={[["list", "List"], ["grid", "Covers"]]} onChange={(libraryView) => set({ libraryView })} />
      <Choice legend="Highlights & notes view" value={prefs.notebookView} options={[["list", "List"], ["grid", "Grid"]]} onChange={(notebookView) => set({ notebookView })} />
      <Choice legend="Bookmarks view" value={prefs.bookmarksView} options={[["list", "List"], ["grid", "Grid"]]} onChange={(bookmarksView) => set({ bookmarksView })} />
    </section>
  );
}
