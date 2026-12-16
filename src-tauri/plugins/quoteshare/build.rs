const COMMANDS: &[&str] = &["share_image", "install_apk", "open_notification_settings"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}
