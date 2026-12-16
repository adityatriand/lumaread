import { invoke } from "@tauri-apps/api/core";

// Keeps the screen on until the returned function is called. Android sets its window flag through the helper plugin
// (the WebView's Wake Lock isn't dependable there); elsewhere the web Wake Lock, taken again whenever the app returns,
// since the system drops it when the window is hidden.
export function keepScreenOn(): () => void {
  if (/Android/i.test(navigator.userAgent)) {
    invoke("plugin:quoteshare|keep_screen_on", { on: true }).catch(() => undefined);
    return () => void invoke("plugin:quoteshare|keep_screen_on", { on: false }).catch(() => undefined);
  }
  let lock: WakeLockSentinel | undefined;
  let live = true;
  const take = () => {
    if (document.visibilityState !== "visible" || !navigator.wakeLock) return;
    navigator.wakeLock.request("screen").then((l) => (live ? (lock = l) : void l.release()), () => undefined);
  };
  take();
  document.addEventListener("visibilitychange", take);
  return () => {
    live = false;
    document.removeEventListener("visibilitychange", take);
    void lock?.release();
  };
}
