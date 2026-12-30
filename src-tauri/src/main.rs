#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod bridge;
use motion_library::{Library, Tags};
use std::sync::Mutex;
use tauri::{Manager, State};

type Store = Mutex<Library>;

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

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            app.manage(bridge::Bridge::open()?);
            let dir = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Mutex::new(Library::open(&dir.join("library.sqlite3"))?));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_tags,
            save_tags,
            bridge::next_job,
            bridge::job_bytes,
            bridge::job_done
        ])
        .run(tauri::generate_context!())
        .expect("动览启动失败");
}
