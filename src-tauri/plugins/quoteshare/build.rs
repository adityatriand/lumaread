const COMMANDS: &[&str] = &["share_image", "install_apk", "open_notification_settings", "keep_screen_on"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}
