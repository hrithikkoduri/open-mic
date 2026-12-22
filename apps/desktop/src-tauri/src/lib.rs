//! Open Mic's desktop app (BACKLOG 9): one window with the repo's sessions on the left, the agent (Claude Code or
//! Codex) in a terminal, and beside it the watch page when the playground is on Runta, or the live Run view when it is
//! on this laptop. Every decision is the CLI's (`open-mic sessions --json`, `open-mic open --json`, app-bridge.ts):
//! this app only draws it.

mod pty;
mod shell;

use std::path::Path;

/// The repo's sessions, as the CLI's picker lists them (JSON).
#[tauri::command]
fn sessions(repo: String, codex: bool) -> Result<String, String> {
    let flag = if codex { " --codex" } else { "" };
    shell::run(&format!("{} sessions --json{flag}", shell::cli()), Path::new(&repo))
}

/// Opens session `index`: starts a shut-down playground if needed; the agent's command, where it runs, the watch link (JSON).
#[tauri::command]
async fn open_session(repo: String, index: usize, codex: bool) -> Result<String, String> {
    let flag = if codex { " --codex" } else { "" };
    tauri::async_runtime::spawn_blocking(move || shell::run(&format!("{} open --json --index {index}{flag}", shell::cli()), Path::new(&repo)))
        .await
        .map_err(|e| e.to_string())?
}

/// Asks for the agent's repo with macOS's own folder picker. None: they cancelled.
#[tauri::command]
async fn pick_repo() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = std::process::Command::new("osascript")
            .args(["-e", "POSIX path of (choose folder with prompt \"Pick your agent's repo\")"])
            .output()
            .map_err(|e| e.to_string())?;
        let path = String::from_utf8_lossy(&out.stdout).trim().trim_end_matches('/').to_string();
        if !out.status.success() || path.is_empty() {
            return Ok(None);
        }
        // The repo's top folder, as open-mic finds it.
        Ok(Some(shell::run("git rev-parse --show-toplevel", Path::new(&path)).map(|p| p.trim().to_string()).unwrap_or(path)))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The repo the app was started in, if any: its first argument or OPEN_MIC_REPO (for `open -a "Open Mic" --args <repo>`).
#[tauri::command]
fn initial_repo() -> Option<String> {
    std::env::args().nth(1).filter(|a| !a.starts_with('-')).or_else(|| std::env::var("OPEN_MIC_REPO").ok())
}

/// Opens a link (the watch page) in the person's browser.
#[tauri::command]
fn open_in_browser(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("only https links open".into());
    }
    std::process::Command::new("open").arg(&url).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(pty::Terminals::default())
        .invoke_handler(tauri::generate_handler![initial_repo, sessions, open_session, pick_repo, open_in_browser, pty::pty_open, pty::pty_write, pty::pty_resize, pty::pty_close])
        .run(tauri::generate_context!())
        .expect("error while running Open Mic");
}
