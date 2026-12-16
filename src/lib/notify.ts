import { invoke } from "@tauri-apps/api/core";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";

export async function canNotify(): Promise<boolean> {
  try {
    return await isPermissionGranted();
  } catch {
    return false;
  }
}

// After a refusal the system stops asking (Android after two, macOS after one), so the reader turns it back on in
// LumaRead's page of the system settings, which this opens
export const openNotificationSettings = () => invoke("plugin:quoteshare|open_notification_settings").catch(() => undefined);

// Ask while the reader is looking (a prompt that pops up later, from a background tab, gets dismissed unread)
export async function askToNotify(): Promise<boolean> {
  try {
    return (await isPermissionGranted()) || (await requestPermission()) === "granted";
  } catch {
    return false;
  }
}

// A system notification, only when LumaRead isn't in front; inside the app a toast says the same thing
export async function notifyIfAway(title: string, body: string) {
  if (document.visibilityState === "visible" && document.hasFocus()) return;
  try {
    if (await isPermissionGranted()) sendNotification({ title, body });
  } catch {
    // no notification support: the toast is still there when the reader comes back
  }
}
