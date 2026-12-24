//! Open Mic's desktop app: a home with the agents it knows, their audits and sessions; a page for each audit; and a
//! studio for each session, with the coding agent (Claude Code or Codex) in a real terminal behind its conversation.
//! Every decision is the CLI's (`open-mic agents --json`, `open-mic open --json`; app-agents.ts, app-bridge.ts): this
//! app only draws it.

mod engine;
mod link;
mod pty;
mod shell;

use std::path::{Path, PathBuf};

/// The agents the app knows, each with its audit and sessions (JSON, runner app-agents.ts).
#[tauri::command]
async fn agents() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        shell::run(&format!("{} agents --json", shell::cli()), &home())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Adds or forgets an agent. `what`, {"folder": …} or {"link": …}, goes to the CLI on stdin: it is free text.
#[tauri::command]
async fn change_agents(add: bool, what: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let flag = if add { "--add" } else { "--forget" };
        shell::run_with(
            &format!("{} agents --json {flag}", shell::cli()),
            &home(),
            &[],
            Some(&what),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The coding agent's command for the audit (JSON): to read the agent, to answer `question` (on stdin: free text), or to
/// carry on from the audit open-mic.dev made.
#[tauri::command]
async fn open_audit(
    repo: String,
    question: Option<String>,
    pick_up: bool,
    codex: bool,
) -> Result<String, String> {
    let what = if pick_up { "--pick-up" } else { "--audit" };
    let flag = if codex { " --codex" } else { "" };
    tauri::async_runtime::spawn_blocking(move || {
        shell::run_with(
            &format!("{} open --json {what}{flag}", shell::cli()),
            Path::new(&repo),
            &[],
            question.as_deref(),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

fn home() -> PathBuf {
    PathBuf::from(std::env::var("HOME").unwrap_or_else(|_| "/".into()))
}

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

/// Opens session `index` (starts a shut-down playground if needed), a new one on what was picked from the audit (`picks`,
/// JSON: core audit-record.ts Picked), or the playground `there` on its own computer, once that is set up: the agent's command, where it runs, the watch link (JSON).
#[tauri::command]
async fn open_session(
    repo: String,
    index: Option<usize>,
    picks: Option<String>,
    there: Option<String>,
    codex: bool,
) -> Result<String, String> {
    let flag = if codex { " --codex" } else { "" };
    let what = match (index, &picks, there) {
        (_, _, Some(name)) => format!("--there {}", word(&name)?),
        (_, Some(_), None) => "--picks".into(),
        (Some(i), None, None) => format!("--index {i}"),
        (None, None, None) => return Err("which session?".into()),
    };
    tauri::async_runtime::spawn_blocking(move || {
        shell::run_with(
            &format!("{} open --json {what}{flag}", shell::cli()),
            Path::new(&repo),
            &[],
            picks.as_deref(),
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

/// Saves the session's report as a PDF in Downloads and shows it in Finder. Answers as the CLI does (JSON).
#[tauri::command]
async fn save_report(
    repo: String,
    playground: String,
    watch: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let script = format!(
            "{} report-pdf --json --playground {}",
            shell::cli(),
            word(&playground)?
        );
        let answer = run_watching(&script, &repo, watch.as_deref())?;
        let saved: serde_json::Value = serde_json::from_str(&answer).unwrap_or_default();
        if let Some(file) = saved["file"].as_str() {
            let _ = std::process::Command::new("open")
                .args(["-R", file])
                .spawn();
        }
        Ok(answer)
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
        let out = shell::run(&format!("{} machine --json{flag}", shell::cli()), &home())?;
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

/// The keys Open Mic has of the user's (JSON, runner app-keys.ts): what each is for and where it is kept, never a value.
/// With `remove`, their ids joined by commas, it removes exactly those.
#[tauri::command]
async fn secrets(remove: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut script = format!("{} secrets --json", shell::cli());
        if let Some(ids) = &remove {
            let ids = ids.split(',').map(word).collect::<Result<Vec<_>, _>>()?;
            script += &format!(" --remove {}", ids.join(","));
        }
        shell::run(&script, &home())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The user's GitHub repos to pick an agent from, or what is needed to list them (JSON, runner app-github.ts).
#[tauri::command]
async fn repos() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        shell::run(&format!("{} repos --json", shell::cli()), &home())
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
        .manage(link::Opened::default())
        .setup(|app| {
            engine::init(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            initial_repo,
            initial_session,
            machine,
            leave,
            secrets,
            repos,
            agents,
            change_agents,
            open_audit,
            sessions,
            open_session,
            studio,
            submit,
            doc,
            save_report,
            pick_repo,
            open_in_browser,
            link::take_link,
            pty::pty_open,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_close
        ])
        .build(tauri::generate_context!())
        .expect("error while running Open Mic")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                if let Some(url) = urls.into_iter().find(|u| u.scheme() == "openmic") {
                    link::arrived(_app, url.to_string());
                }
            }
        });
}
