//! Single-user local handoff. The CLI serializes jobs, and the desktop only
//! exposes bytes of the active GLB to the WebView, never a general file API.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub const APP_ID: &str = "local.motiondesk.viewer";
pub const TIMEOUT: u64 = 90;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Job {
    pub id: String,
    pub op: String,
    pub path: Option<PathBuf>,
    pub picks: Vec<usize>,
    pub tags: Vec<String>,
    pub paused: bool,
    pub watch: bool,
    pub created: u64,
}

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn write_json(file: &Path, data: &impl Serialize) -> io::Result<()> {
    let tmp = file.with_extension("new");
    fs::write(&tmp, serde_json::to_vec(data)?)?;
    fs::rename(tmp, file)
}
// A per-process override lets tests run a separate workbench without
// opening the operator's library or posting jobs to a live review window.
pub fn data_dir() -> io::Result<PathBuf> {
    if let Some(path) = std::env::var_os("MOTION_DESK_DATA_DIR") {
        let path = PathBuf::from(path);
        if !path.is_absolute() {
            return Err(io::Error::other("MOTION_DESK_DATA_DIR 必须是绝对路径"));
        }
        return Ok(path);
    }
    Ok(dirs::data_local_dir()
        .ok_or_else(|| io::Error::other("找不到本机数据目录"))?
        .join(APP_ID))
}

pub fn handoff_dir() -> io::Result<PathBuf> {
    let dir = data_dir()?.join("bridge");
    fs::create_dir_all(&dir)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))?;
    }
    Ok(dir)
}
pub fn lock(dir: &Path, name: &str) -> io::Result<File> {
    let f = File::options()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(dir.join(name))?;
    f.try_lock()?;
    Ok(f)
}

// Read only the JSON chunk. Listing a large animation pack requires no GPU.
pub fn clips(file: &Path) -> io::Result<Vec<String>> {
    let bad = || io::Error::other("需要完整的 GLB 2.0 文件，请检查是否仍是 Git LFS 指针");
    let read_error = |error: io::Error| {
        if error.kind() == io::ErrorKind::UnexpectedEof {
            io::Error::other("GLB 文件不完整，请等待写入完成或重新导出")
        } else {
            error
        }
    };
    if !file
        .extension()
        .is_some_and(|x| x.eq_ignore_ascii_case("glb"))
    {
        return Err(bad());
    }
    let mut f = File::open(file)?;
    let mut h = [0; 20];
    f.read_exact(&mut h).map_err(read_error)?;
    let size = f.metadata()?.len();
    let num = |i| u32::from_le_bytes(h[i..i + 4].try_into().unwrap()) as usize;
    if !f.metadata()?.is_file()
        || &h[..4] != b"glTF"
        || num(4) != 2
        || num(8) as u64 != size
        || &h[16..] != b"JSON"
        || num(12) > 64 * 1024 * 1024
        || num(12) + 20 > num(8)
    {
        return Err(bad());
    }
    let mut buf = vec![0; num(12)];
    f.read_exact(&mut buf).map_err(read_error)?;
    let json: Value = serde_json::from_slice(&buf)
        .map_err(|_| io::Error::other("无法解析 GLB 动作目录，请检查导出文件是否完整"))?;
    if json["asset"]["version"] != "2.0" {
        return Err(bad());
    }
    let mut items = vec![];
    if let Some(animations) = json["animations"].as_array() {
        for (i, a) in animations.iter().enumerate() {
            items.push(
                a["name"]
                    .as_str()
                    .filter(|n| !n.is_empty())
                    .map(str::to_owned)
                    .unwrap_or_else(|| format!("动作 {}", i + 1)),
            )
        }
    }
    if items.is_empty() {
        items.push("静态模型".into())
    }
    Ok(items)
}

pub fn select(names: &[String], requested: &[String]) -> Result<Vec<usize>, String> {
    if requested.is_empty() {
        return Ok((0..names.len().min(4)).collect());
    }
    if requested.len() > 6 {
        return Err("最多同时选择 6 段动作".into());
    }
    requested
        .iter()
        .map(|q| {
            if let Some(i) = q.strip_prefix('#').and_then(|n| n.parse::<usize>().ok()) {
                if (1..=names.len()).contains(&i) {
                    return Ok(i - 1);
                }
                return Err(format!("动作序号超出范围：{q}"));
            }
            let matches: Vec<_> = names.iter().enumerate().filter(|(_, n)| *n == q).collect();
            match matches.as_slice() {
                [(i, _)] => Ok(*i),
                [] => Err(format!("未找到动作 {q}，请先用 list 查询")),
                _ => Err(format!("动作重名 {q}，请使用 #序号")),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names_and_indexes() {
        let names = ["静止", "跑", "跑", "攀爬"].map(String::from);
        assert_eq!(
            select(&names, &["攀爬".into(), "#2".into()]).unwrap(),
            [3, 1]
        );
        for s in ["#0", "#5", "跑", "其他"] {
            assert!(select(&names, &[s.into()]).is_err())
        }
        assert!(select(&names, &vec!["跑".into(); 7]).is_err());
    }
    #[test]
    fn partial_export_reports_an_actionable_error() {
        let path = std::env::temp_dir().join(format!("motion-partial-{}.glb", std::process::id()));
        let mut file = File::create_new(&path).unwrap();
        std::io::Write::write_all(&mut file, b"glTF").unwrap();
        drop(file);
        let error = clips(&path).unwrap_err();
        fs::remove_file(path).unwrap();
        assert!(error.to_string().contains("不完整"));
    }

    #[test]
    fn list_clip_names_from_json_chunk() {
        let json = br#"{"asset":{"version":"2.0"},"animations":[{"name":"A"},{}]}"#;
        let mut data = Vec::from(*b"glTF");
        data.extend(2u32.to_le_bytes());
        data.extend((20 + json.len() as u32).to_le_bytes());
        data.extend((json.len() as u32).to_le_bytes());
        data.extend(b"JSON");
        data.extend(json);
        let path = std::env::temp_dir().join(format!("motion-list-{}.glb", std::process::id()));
        let mut file = File::create_new(&path).unwrap();
        std::io::Write::write_all(&mut file, &data).unwrap();
        drop(file);
        let result = clips(&path);
        fs::remove_file(path).unwrap();
        assert_eq!(result.unwrap(), ["A", "动作 2"]);
    }
}
