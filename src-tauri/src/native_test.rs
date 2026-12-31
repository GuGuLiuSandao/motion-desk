//! Windows integration test only. Run via npm run test:desktop so motionctl,
//! SQLite, the compiled web assets and WebView2 share an isolated directory.
use serde_json::Value;
use std::path::Path;
use tauri::webview::PageLoadEvent;

fn pass() -> String {
    let name = std::env::var("MOTION_DESK_PASS").unwrap();
    assert!(matches!(name.as_str(), "first" | "reopen"));
    name
}

#[tauri::command]
pub fn checkpoint(app: tauri::AppHandle, step: String, result: Value) -> Result<(), String> {
    if !matches!(
        step.as_str(),
        "ready" | "linked" | "returned" | "restored" | "done" | "failure"
    ) {
        return Err("unknown checkpoint".to_owned());
    }
    let dir = motion_bridge::data_dir().map_err(|e| e.to_string())?;
    let path = dir.join(format!("{}-{step}.json", pass()));
    motion_bridge::write_json(&path, &result).map_err(|e| e.to_string())?;
    println!("{step} {result}");
    if step == "done" || step == "failure" {
        app.exit(i32::from(step == "failure"));
    }
    Ok(())
}

#[test]
#[ignore = "requires Windows WebView2 and the local integration test driver"]
fn run_workbench() {
    let dir = motion_bridge::data_dir().unwrap();
    let test_root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .join("test-results");
    assert!(dir.starts_with(test_root));
    assert!(dir.join("fixture-ready").is_file());
    let app = super::application()
        .any_thread()
        .on_page_load(|webview, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished) {
                webview
                    .eval(include_str!("../../tests/native-flow.js"))
                    .unwrap();
            }
        })
        .build(tauri::generate_context!())
        .unwrap();
    let handle = app.handle().clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(90));
        handle.exit(2);
    });
    assert_eq!(app.run_return(|_, _| {}), 0);
    assert!(dir.join(format!("{}-done.json", pass())).exists());
}
