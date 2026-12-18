export const THEMES = {
  light: { background: "#ffffff", color: "#1f1f2e" },
  dark: { background: "#16161d", color: "#e6e6ee" },
  sepia: { background: "#f6efdf", color: "#433422" },
};
export const LINE_HEIGHTS = { compact: 1.4, normal: 1.65, relaxed: 1.9 };

export type Theme = keyof typeof THEMES;
export type LineSpacing = keyof typeof LINE_HEIGHTS;
export type AppTheme = "light" | "dark" | "system";
// continuous = vertical scroll; spread = two pages side by side (desktop); horizontal = swipe left–right (mobile)
export type Layout = "continuous" | "spread" | "horizontal";

export type FontFamily = "serif" | "sans";
export type TextAlign = "book" | "justify" | "left"; // book = the book's own alignment
export type Margins = "narrow" | "normal" | "wide";
export type Accent = "purple" | "blue" | "green" | "rose" | "orange";
export type UiScale = "small" | "normal" | "large";

export interface ReadingPrefs {
  fontSize: number;
  lineSpacing: LineSpacing;
  theme: Theme;
  appTheme: AppTheme;
  layout: Layout;
  fontFamily: FontFamily;
  textAlign: TextAlign;
  margins: Margins;
  comicZoom: "fit" | "page"; // how a comic opens in Scroll: fill the width, or one whole page per screen
  rtl: boolean; // comics read right to left (manga): page order, swipes and arrow keys flip
  keepAwake: boolean;
  tapTurn: boolean; // tap the left or right edge to turn pages (paged layouts)
  pinBars: boolean; // keep the reader's bars on screen instead of fading them away
  idleMinutes: number; // the reading timer pauses after this long without input
  dailyGoal: number; // minutes a day, 0 = no goal
  accent: Accent;
  uiScale: UiScale;
  libraryView: "list" | "grid";
  notebookView: "list" | "grid";
  bookmarksView: "list" | "grid";
}

const DEFAULTS: ReadingPrefs = {
  fontSize: 100, lineSpacing: "normal", theme: "light", appTheme: "light", layout: "continuous",
  fontFamily: "serif", textAlign: "book", margins: "normal", comicZoom: "fit", rtl: false,
  keepAwake: false, tapTurn: false, pinBars: false, idleMinutes: 10, dailyGoal: 0,
  accent: "purple", uiScale: "normal", libraryView: "list", notebookView: "list", bookmarksView: "list",
};

export const FONT_STACKS: Record<FontFamily, string> = {
  serif: `"Source Serif 4 Variable", "Noto Serif", serif`,
  sans: `system-ui, -apple-system, Roboto, "Noto Sans", sans-serif`,
};
export const UI_ZOOM: Record<UiScale, number> = { small: 0.9, normal: 1, large: 1.15 };

// Device kind, not window width: a narrow desktop window still gets desktop layouts
export const isPhone = () => /Android|iPhone|iPad/i.test(navigator.userAgent) || matchMedia("(pointer: coarse)").matches;

// Each device offers its own pair of layouts; a value saved on the other kind of device falls back to scrolling
export const LAYOUTS: { value: Layout; label: string }[] = isPhone()
  ? [{ value: "continuous", label: "Scroll" }, { value: "horizontal", label: "Swipe" }]
  : [{ value: "continuous", label: "Scroll" }, { value: "spread", label: "Side" }];

export const effectiveLayout = (l: Layout): Layout => (LAYOUTS.some((o) => o.value === l) ? l : "continuous");

export const applyAppTheme = (t: AppTheme) => (document.documentElement.dataset.theme = t);
export const applyAccent = (a: Accent) => (document.documentElement.dataset.accent = a);

const KEY = "reading-prefs";

export function loadPrefs(): ReadingPrefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function storePrefs(p: ReadingPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Prefs just won't persist
  }
}
