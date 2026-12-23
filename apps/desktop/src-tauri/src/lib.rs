//! Open Mic's desktop app: one window with the repo's sessions on the left, the agent (Claude Code or
//! Codex) in a terminal, and beside it the watch page when the playground is on Runta, or the live Run view when it is
//! on this laptop. Every decision is the CLI's (`open-mic sessions --json`, `open-mic open --json`, app-bridge.ts):
//! this app only draws it.

mod engine;
mod pty;
mod shell;

use std::path::Path;

/// The repo's sessions, as the CLI's picker lists them (JSON).
#[tauri::command]
async fn sessions(repo: String, codex: bool) -> Result<String, String> {
    let flag = if codex { " --codex" } else { "" };
    tauri::async_runtime::spawn_blocking(move || {
        shell::run(
            &format!("{} sessions --json{flag}", shell::cli()),
            Path::new(&repo),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Opens session `index`: starts a shut-down playground if needed; the agent's command, where it runs, the watch link (JSON).
#[tauri::command]
async fn open_session(repo: String, index: usize, codex: bool) -> Result<String, String> {
    let flag = if codex { " --codex" } else { "" };
    tauri::async_runtime::spawn_blocking(move || {
        shell::run(
            &format!("{} open --json --index {index}{flag}", shell::cli()),
            Path::new(&repo),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A playground or form name as the CLI takes it: letters, digits, hyphens and a colon, so it is safe on a command line.
fn word(value: &str) -> Result<&str, String> {
    if !value.is_empty()
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == ':' || c == '_')
    {
        Ok(value)
    } else {
        Err(format!("not a name: {value}"))
    }
}

/// Runs a question about a session. `watch`, its watch link with the token, goes in the environment, never in the command.
fn run_watching(script: &str, repo: &str, watch: Option<&str>) -> Result<String, String> {
    let env: Vec<(&str, &str)> = watch
        .map(|w| ("OPEN_MIC_WATCH_URL", w))
        .into_iter()
        .collect();
    shell::run_with(script, Path::new(repo), &env, None)
}

/// Everything the studio shows for one session (JSON): the run, what is yours to do, the forms. `watch` is the watch
/// link of a session on Runta; it goes to the CLI in the environment.
#[tauri::command]
async fn studio(
    repo: String,
    playground: Option<String>,
    since: f64,
    moved_at: Option<String>,
    watch: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut script = format!("{} studio --json --since {}", shell::cli(), since as u64);
        if let Some(name) = &playground {
            script += &format!(" --playground {}", word(name)?);
        }
        if let Some(at) = &moved_at {
            if !at
                .chars()
                .all(|c| c.is_ascii_digit() || "TZ:.-".contains(c))
            {
                return Err(format!("not a time: {at}"));
            }
            script += &format!(" --moved-at {at}");
        }
        run_watching(&script, &repo, watch.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// One step of "Your move", done in the app: `value` (a key) goes to the CLI on stdin.
#[tauri::command]
async fn submit(repo: String, form: String, value: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        shell::run_with(
            &format!("{} submit --json --form {}", shell::cli(), word(&form)?),
            Path::new(&repo),
            &[],
            Some(value.as_deref().unwrap_or("")),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

/// One of the session's documents: "audit" or "report" (JSON with its text, when it is written).
#[tauri::command]
async fn doc(
    repo: String,
    playground: Option<String>,
    id: String,
    watch: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut script = format!("{} doc --json --id {}", shell::cli(), word(&id)?);
        if let Some(name) = &playground {
            script += &format!(" --playground {}", word(name)?);
        }
        run_watching(&script, &repo, watch.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Is this computer ready (JSON, runner app-machine.ts): the coding agents, Open Mic inside them, git. Adds this
/// build's Open Mic to Claude Code and Codex when it isn't there yet, or when `install` asks.
#[tauri::command]
async fn machine(install: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let carried = engine::get();
        // A new build of the app re-adds Open Mic to the agents once, so they run this build's tools. Otherwise it is
        // added only where it isn't working: an agent installed since, or one whose settings were reset.
        let fresh = carried.is_some_and(|e| !e.plugin_current());
        let flag = if fresh {
            " --install"
        } else if install {
            " --repair"
        } else {
            ""
        };
        let home = std::env::var("HOME").unwrap_or_else(|_| "/".into());
        let out = shell::run(
            &format!("{} machine --json{flag}", shell::cli()),
            Path::new(&home),
        )?;
        if let (true, Some(engine), Ok(answer)) = (
            fresh,
            carried,
            serde_json::from_str::<serde_json::Value>(&out),
        ) {
            let works = |agent: &str| {
                answer[agent]["installed"] == true && answer[agent]["problem"].is_null()
            };
            if works("claude") || works("codex") {
                engine.mark_plugin();
            }
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Ending things (JSON, runner app-leave.ts): `what` is "finish" (one session, needs `playground`) or "shutdown" (this
/// repo). Without `yes` it answers what would happen and changes nothing.
#[tauri::command]
async fn leave(
    repo: String,
    what: String,
    playground: Option<String>,
    yes: bool,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut script = format!("{} leave --json --what {}", shell::cli(), word(&what)?);
        if let Some(name) = &playground {
            script += &format!(" --playground {}", word(name)?);
        }
        if yes {
            script += " --yes";
        }
        shell::run(&script, Path::new(&repo))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Asks for the agent's repo with macOS's own folder picker. None: they cancelled.
#[tauri::command]
async fn pick_repo() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = std::process::Command::new("osascript")
            .args([
                "-e",
                "POSIX path of (choose folder with prompt \"Pick your agent's repo\")",
            ])
            .output()
            .map_err(|e| e.to_string())?;
        let path = String::from_utf8_lossy(&out.stdout)
            .trim()
            .trim_end_matches('/')
            .to_string();
        if !out.status.success() || path.is_empty() {
            return Ok(None);
        }
        // The repo's top folder, as open-mic finds it.
        Ok(Some(
            shell::run("git rev-parse --show-toplevel", Path::new(&path))
                .map(|p| p.trim().to_string())
                .unwrap_or(path),
        ))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The repo the app was started in, if any: its first argument or OPEN_MIC_REPO (for `open -a "Open Mic" --args <repo>`).
#[tauri::command]
fn initial_repo() -> Option<String> {
    std::env::args()
        .nth(1)
        .filter(|a| !a.starts_with('-'))
        .or_else(|| std::env::var("OPEN_MIC_REPO").ok())
}

/// The session the app was started in, if any: its second argument, a playground's name (`Open Mic <repo> <playground>`).
#[tauri::command]
fn initial_session() -> Option<String> {
    std::env::args().nth(2).filter(|a| !a.starts_with('-'))
}

/// Opens a link (the watch page) in the person's browser.
#[tauri::command]
fn open_in_browser(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("only https links open".into());
    }
    std::process::Command::new("open")
        .arg(&url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(pty::Terminals::default())
        .setup(|app| {
            engine::init(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            initial_repo,
            initial_session,
            machine,
            leave,
            sessions,
            open_session,
            studio,
            submit,
            doc,
            pick_repo,
            open_in_browser,
            pty::pty_open,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_close
        ])
        .run(tauri::generate_context!())
        .expect("error while running Open Mic");
}
