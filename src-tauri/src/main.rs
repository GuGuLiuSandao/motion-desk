#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod bridge;
mod export;
#[cfg(all(test, windows, feature = "custom-protocol"))]
mod native_test;
use motion_library::{Library, Tags};
use std::sync::Mutex;
use tauri::{Manager, State};

type Store = Mutex<Library>;

#[tauri::command]
fn load_notes(db: State<'_, Store>, asset: String) -> Result<Vec<String>, String> {
    let lib = db.lock().map_err(|_| "意见库暂时不可用")?;
    lib.notes(&asset).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_note(
    db: State<'_, Store>,
    asset: String,
    id: String,
    payload: Option<String>,
) -> Result<(), String> {
    if asset.len() != 64
        || !asset.bytes().all(|c| c.is_ascii_hexdigit())
        || id.is_empty()
        || id.len() > 80
        || payload.as_ref().is_some_and(|p| p.len() > 32 * 1024)
    {
        return Err("意见标识无效或内容过长".into());
    }
    if let Some(text) = &payload {
        let entry: serde_json::Value = serde_json::from_str(text).map_err(|_| "意见格式无效")?;
        if entry["id"] != id || entry["asset"] != asset || !entry["note"].is_string() {
            return Err("意见与原文件不匹配".into());
        }
    }
    let lib = db.lock().map_err(|_| "意见库暂时不可用")?;
    lib.write_note(&asset, &id, payload.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn load_tags(db: State<'_, Store>, asset: String) -> Result<Tags, String> {
    let lib = db.lock().map_err(|_| "标签库暂时不可用")?;
    lib.tags(&asset).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_tags(
    db: State<'_, Store>,
    asset: String,
    clip: u32,
    labels: Vec<String>,
) -> Result<(), String> {
    if asset.is_empty()
        || asset.len() > 256
        || labels.len() > 24
        || labels.iter().any(|l| l.chars().count() > 32)
    {
        return Err("最多 24 个标签，每个不超过 32 个字".into());
    }
    let mut lib = db.lock().map_err(|_| "标签库暂时不可用")?;
    lib.replace(&asset, clip, &labels)
        .map_err(|e| e.to_string())
}

fn application() -> tauri::Builder<tauri::Wry> {
    tauri::Builder::default()
        .setup(|app| {
            app.manage(bridge::Bridge::open()?);
            let dir = if std::env::var_os("MOTION_DESK_DATA_DIR").is_some() {
                motion_bridge::data_dir()?
            } else {
                app.path().app_local_data_dir()?
            };
            std::fs::create_dir_all(&dir)?;
            app.manage(Mutex::new(Library::open(&dir.join("library.sqlite3"))?));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_notes,
            write_note,
            export::save_export,
            load_tags,
            save_tags,
            bridge::next_job,
            bridge::job_bytes,
            bridge::job_done,
            #[cfg(all(test, windows, feature = "custom-protocol"))]
            native_test::checkpoint
        ])
}

fn main() {
    application()
        .run(tauri::generate_context!())
        .expect("动览启动失败");
}
