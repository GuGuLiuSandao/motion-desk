use clap::{Parser, Subcommand};
use motion_bridge::*;
use serde_json::{Value, json};
use std::{
    env, fs,
    path::PathBuf,
    process::{self, Command, Stdio},
    thread::sleep,
    time::{Duration, Instant},
};

#[derive(Parser)]
#[command(about = "动览本地控制台，结果使用 JSON 输出", version)]
struct Cli {
    #[command(subcommand)]
    command: Action,
    /// 明确指定桌面可执行文件
    #[arg(long, global = true, value_name = "EXE")]
    app: Option<PathBuf>,
}
#[derive(Subcommand)]
enum Action {
    /// 列出 GLB 动作和序号，无需启动动览
    List {
        file: PathBuf,
        #[arg(long)]
        filter: Option<String>,
    },
    /// 导入并按指定顺序同屏对比（默认前四段）
    Show {
        file: PathBuf,
        /// 可重复，使用完整动作名或带 # 的一基序号
        #[arg(long = "clip")]
        clips: Vec<String>,
        /// 给选中动作追加标签，可重复
        #[arg(long = "tag")]
        tags: Vec<String>,
        #[arg(long)]
        paused: bool,
        /// 跟随同一路径的写入，保留上一版
        #[arg(long)]
        watch: bool,
    },
    /// 用指定文件更新选中模型，保留查看位置
    Refresh {
        file: PathBuf,
        #[arg(long)]
        compare: bool,
    },
    /// 查看打开的格子、动作、标签和时间
    Status,
}

fn launch(app: Option<PathBuf>) -> Result<(), String> {
    let here = env::current_exe().map_err(|e| e.to_string())?;
    let dir = here.parent().unwrap();
    let exe = app
        .or_else(|| env::var_os("MOTION_DESK_APP").map(PathBuf::from))
        .or_else(|| {
            let name = if cfg!(windows) {
                "motion-desk.exe"
            } else {
                "motion-desk"
            };
            [
                dir.join("bundle/macos/动览.app/Contents/MacOS/motion-desk"),
                dir.join(name),
            ]
            .into_iter()
            .find(|file| file.is_file())
        })
        .ok_or("找不到动览，请指定 --app 或先启动新版桌面应用")?;
    // Use Launch Services so the GUI survives its invoking terminal/agent.
    #[cfg(target_os = "macos")]
    if let Some(bundle) = exe
        .ancestors()
        .find(|p| p.extension().is_some_and(|e| e == "app"))
    {
        let status = Command::new("/usr/bin/open")
            .arg("-n")
            .arg(bundle)
            .status()
            .map_err(|e| e.to_string())?;
        return if status.success() {
            Ok(())
        } else {
            Err("动览启动失败".into())
        };
    }
    Command::new(exe)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}
fn run() -> Result<Value, Box<dyn std::error::Error>> {
    let args = Cli::parse();
    let mut job = Job {
        id: format!("{}-{}", process::id(), now()),
        op: "status".into(),
        path: None,
        picks: vec![],
        tags: vec![],
        paused: false,
        watch: false,
        created: now(),
    };
    match args.command {
        Action::List { file, filter } => {
            let names = clips(&file)?;
            let q = filter.unwrap_or_default().to_lowercase();
            let entries: Vec<_> = names
                .iter()
                .enumerate()
                .filter(|(_, n)| n.to_lowercase().contains(&q))
                .map(|(i, name)| json!({"index":i+1,"name":name}))
                .collect();
            return Ok(json!({"file":file,"clips":entries,"total":names.len()}));
        }
        Action::Show {
            file,
            clips: requested,
            tags,
            paused,
            watch,
        } => {
            let file = file.canonicalize()?;
            job.picks = select(&clips(&file)?, &requested)?;
            if tags.len() > 24
                || tags
                    .iter()
                    .any(|s| s.trim().is_empty() || s.chars().count() > 32)
            {
                return Err("最多 24 个非空标签，每个最多 32 个字".into());
            }
            job.path = Some(file);
            job.op = "show".into();
            job.tags = tags;
            job.paused = paused;
            job.watch = watch;
        }
        Action::Refresh { file, compare } => {
            let file = file.canonicalize()?;
            clips(&file)?;
            job.path = Some(file);
            job.op = if compare { "compare" } else { "refresh" }.into();
        }
        Action::Status => {}
    }
    let dir = handoff_dir()?;
    let _sender = lock(&dir, "sender.lock").map_err(|_| "另一个导入请求正在执行")?;
    if let Ok(guard) = lock(&dir, "viewer.lock") {
        drop(guard);
        if job.op != "show" {
            return Err("请先打开动览或运行 show".into());
        }
        launch(args.app)?;
    }
    let start = Instant::now();
    let request = dir.join("request.json");
    let reply = dir.join(format!("{}.reply", job.id));
    // A timed-out request can only be removed by the sender holding sender.lock.
    if request.exists() {
        fs::remove_file(&request)?
    }
    write_json(&request, &job)?;
    while start.elapsed() < Duration::from_secs(TIMEOUT) {
        if reply.exists() {
            let result: Value = serde_json::from_slice(&fs::read(&reply)?)?;
            fs::remove_file(reply)?;
            if let Some(msg) = result["error"].as_str() {
                return Err(msg.to_string().into());
            }
            return Ok(result);
        }
        sleep(Duration::from_millis(100))
    }
    let _ = fs::remove_file(request);
    Err("未收到动览确认，请检查桌面应用是否正在运行".into())
}
fn main() {
    match run() {
        Ok(v) => println!("{v}"),
        Err(e) => {
            eprintln!("{}", json!({"error":e.to_string()}));
            process::exit(1)
        }
    }
}
