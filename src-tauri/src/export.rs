use std::{io::Write, path::Path};
use tauri::ipc::{InvokeBody, Request};

fn media_type(bytes: &[u8]) -> Result<&'static str, String> {
    if bytes.starts_with(b"GIF89a") || bytes.starts_with(b"GIF87a") {
        Ok("gif")
    } else if bytes.get(4..8) == Some(b"ftyp") {
        Ok("mp4")
    } else {
        Err("无法识别导出格式".into())
    }
}

fn write_media(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let ext = media_type(bytes)?;
    if !path
        .extension()
        .is_some_and(|s| s.eq_ignore_ascii_case(ext))
    {
        return Err(format!("请使用 .{ext} 扩展名"));
    }
    // Keep an existing movie intact if a write is interrupted or the disk fills up.
    let dir = path.parent().ok_or("无效的保存路径")?;
    let mut file = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
    file.write_all(bytes).map_err(|e| e.to_string())?;
    file.persist(path).map_err(|e| e.to_string())?;
    Ok(())
}

// The WebView supplies only the encoded file, never a destination path.
#[tauri::command]
pub async fn save_export(request: Request<'_>) -> Result<bool, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("导出数据无效".into());
    };
    let ext = media_type(bytes)?;
    let Some(file) = rfd::AsyncFileDialog::new()
        .set_title("保存动览导出文件")
        .add_filter(ext.to_uppercase(), &[ext])
        .set_file_name(format!("Motion-Desk-{}.{ext}", motion_bridge::now()))
        .save_file()
        .await
    else {
        return Ok(false);
    };
    write_media(file.path(), bytes)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn saves_media_and_refuses_mismatched_extensions() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("review.GIF");
        write_media(&path, b"GIF89a-test").unwrap();
        assert!(write_media(&path, b"1234ftyp-test").is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"GIF89a-test");
        let path = dir.path().join("review.mp4");
        write_media(&path, b"1234ftyp-test").unwrap();
        assert!(write_media(&path, b"glTF-test").is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"1234ftyp-test");
    }
}
