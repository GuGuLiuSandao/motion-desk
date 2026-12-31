use motion_bridge::{Job, TIMEOUT, clips, handoff_dir, lock, now, write_json};
use serde_json::{Value, json};
use std::{
    fs::{self, File},
    io,
    path::{Path, PathBuf},
    sync::Mutex,
    time::SystemTime,
};
use tauri::{State, WebviewWindow, ipc::Response};

type Stamp = (SystemTime, u64);
fn stamp(p: &Path) -> Option<Stamp> {
    let m = p.metadata().ok()?;
    Some((m.modified().ok()?, m.len()))
}
struct Watch {
    path: PathBuf,
    current: Stamp,
    pending: Option<Stamp>,
}
struct Mailbox {
    _lock: File,
    dir: PathBuf,
    pending: Option<Job>,
    watching: Option<Watch>,
    watch_error: Option<String>,
}
pub struct Bridge(Mutex<Mailbox>);
impl Bridge {
    pub fn open() -> io::Result<Self> {
        let dir = handoff_dir()?;
        Ok(Self(Mutex::new(Mailbox {
            _lock: lock(&dir, "viewer.lock")?,
            dir,
            pending: None,
            watching: None,
            watch_error: None,
        })))
    }
}
impl Mailbox {
    fn take(&mut self, watch: bool, ready: bool) -> io::Result<Option<Job>> {
        if let Some(job) = &self.pending {
            if job.created.saturating_add(TIMEOUT) > now() {
                return Ok(None);
            }
            self.pending = None;
        }
        let path = self.dir.join("request.json");
        if path.exists() {
            let data = fs::read(&path)?;
            let parsed = serde_json::from_slice::<Job>(&data);
            // Status is read-only and should work in an open review dialog.
            if !ready
                && let Ok(job) = &parsed
                && job.op != "status"
                && job.created.saturating_add(TIMEOUT) > now()
            {
                return Ok(None);
            }
            // Consume a broken request once, instead of failing every poll.
            fs::remove_file(path)?;
            let j = parsed?;
            if j.created.saturating_add(TIMEOUT) <= now()
                || j.id.is_empty()
                || !j.id.bytes().all(|c| c.is_ascii_digit() || c == b'-')
            {
                return Ok(None);
            }
            return Ok(Some(j));
        }
        if ready
            && watch
            && let Some(w) = self.watching.as_mut()
            && let Some(value) = stamp(&w.path)
        {
            if value == w.current || value.1 == 0 {
                w.pending = None
            } else if w.pending == Some(value) {
                return Ok(Some(Job {
                    id: "auto".into(),
                    op: "watch".into(),
                    path: Some(w.path.clone()),
                    picks: vec![],
                    tags: vec![],
                    paused: false,
                    watch: true,
                    created: now(),
                }));
            } else {
                w.pending = Some(value)
            }
        }
        Ok(None)
    }
}

#[tauri::command]
pub fn next_job(
    state: State<'_, Bridge>,
    window: WebviewWindow,
    watch: bool,
    ready: bool,
) -> Result<Option<Value>, String> {
    let mut b = state.0.lock().map_err(|_| "bridge busy")?;
    let Some(j) = b.take(watch, ready).map_err(|e| e.to_string())? else {
        return Ok(None);
    };
    if j.op != "watch" && j.op != "status" {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    let data = json!({
        "id": j.id,
        "op": j.op,
        "name": j.path.as_deref().and_then(Path::file_name).and_then(|n| n.to_str()),
        "picks": j.picks,
        "tags": j.tags,
        "watch": j.watch,
        "paused": j.paused,
    });
    b.pending = Some(j);
    Ok(Some(data))
}

#[tauri::command]
pub async fn job_bytes(state: State<'_, Bridge>, id: String) -> Result<Response, String> {
    let path = state
        .0
        .lock()
        .map_err(|_| "bridge busy")?
        .pending
        .as_ref()
        .filter(|j| j.id == id)
        .and_then(|j| j.path.clone())
        .ok_or("没有待处理的 GLB")?;
    tauri::async_runtime::spawn_blocking(move || {
        clips(&path).map_err(|e| e.to_string())?;
        fs::read(path).map(Response::new).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn job_done(state: State<'_, Bridge>, id: String, mut result: Value) -> Result<(), String> {
    let mut b = state.0.lock().map_err(|_| "bridge busy")?;
    let Some(job) = b.pending.as_ref().filter(|j| j.id == id) else {
        return Err("请求已过期".into());
    };
    let job = job.clone();
    if job.op == "watch" {
        // The editor may have gained focus during a slow read. In this case
        // leave the stamp pending so the same revision can be offered later.
        if result["deferred"] == true {
            b.pending = None;
            return Ok(());
        }
        if let Some(w) = b.watching.as_mut()
            && let Some(stamp) = w.pending.take()
        {
            w.current = stamp;
        }
    }
    if job.op == "watch" || job.op == "show" {
        b.watch_error = result
            .get("error")
            .and_then(Value::as_str)
            .map(str::to_owned);
    }
    if job.op == "status" {
        // The UI can pause following or replace a watched file with a new
        // source. A stale path in the mailbox is not an active subscription.
        let watching = b.watching.is_some() && result["watching"].as_bool().unwrap_or(true);
        result["watchError"] = if watching {
            json!(b.watch_error)
        } else {
            Value::Null
        };
        result["watching"] = json!(watching);
        result["dirty"] = json!(
            watching
                && b.watching
                    .as_ref()
                    .is_some_and(|w| stamp(&w.path) != Some(w.current))
        );
    }
    if job.op != "watch" {
        write_json(&b.dir.join(format!("{}.reply", id)), &result).map_err(|e| e.to_string())?;
    }
    if job.op == "show" && result.get("error").is_none() {
        b.watching = job.path.filter(|_| job.watch).and_then(|p| {
            Some(Watch {
                current: stamp(&p)?,
                path: p,
                pending: None,
            })
        })
    }
    b.pending = None;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dialogs_defer_changes_but_allow_status_and_recover_from_bad_requests() {
        let dir = std::env::temp_dir().join(format!("motion-mailbox-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let mut mailbox = Mailbox {
            _lock: lock(&dir, "viewer.lock").unwrap(),
            dir: dir.clone(),
            pending: None,
            watching: None,
            watch_error: None,
        };
        let request = dir.join("request.json");
        let mut job = Job {
            id: "123-4".into(),
            op: "show".into(),
            path: None,
            picks: vec![],
            tags: vec![],
            paused: true,
            watch: false,
            created: now(),
        };
        write_json(&request, &job).unwrap();
        assert!(mailbox.take(false, false).unwrap().is_none());
        assert!(request.is_file());
        assert_eq!(mailbox.take(false, true).unwrap().unwrap().op, "show");
        fs::write(&request, b"{").unwrap();
        assert!(mailbox.take(false, false).is_err());
        assert!(!request.exists());
        job.op = "status".into();
        write_json(&request, &job).unwrap();
        assert_eq!(mailbox.take(false, false).unwrap().unwrap().op, "status");
        drop(mailbox);
        fs::remove_file(dir.join("viewer.lock")).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
