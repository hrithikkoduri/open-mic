//! Running a tool the way the person's own terminal would: with their login shell's PATH, so a GUI app finds
//! `open-mic`, `claude`, `codex`, `node` and `tmux` where they put them. The login shell runs once, to read that PATH.

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::OnceLock;

/// The person's PATH, as their login shell sets it, then the folders installers put tools in (Claude Code's own
/// installer uses ~/.local/bin), so a tool installed a moment ago from this app is found without a restart.
pub fn login_path() -> &'static str {
    static PATH: OnceLock<String> = OnceLock::new();
    PATH.get_or_init(|| {
        let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
        let mut path = Command::new(shell)
            .args(["-lc", "printf %s \"$PATH\""])
            .output()
            .ok()
            .map(|out| String::from_utf8_lossy(&out.stdout).to_string())
            .filter(|path| !path.is_empty())
            .unwrap_or_else(|| std::env::var("PATH").unwrap_or_default());
        let home = std::env::var("HOME").unwrap_or_default();
        for extra in [
            format!("{home}/.local/bin"),
            "/opt/homebrew/bin".into(),
            "/usr/local/bin".into(),
        ] {
            if !path.split(':').any(|dir| dir == extra) {
                path = format!("{path}:{extra}");
            }
        }
        path
    })
}

/// `text` as one word of a shell line.
pub fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "'\\''"))
}

/// How to run Open Mic's CLI: OPEN_MIC_CLI when set (a checkout: `node …/dist/open-mic.mjs`), else the engine the
/// app carries (engine.rs), else `open-mic` as the person installed it.
pub fn cli() -> String {
    if let Ok(cli) = std::env::var("OPEN_MIC_CLI") {
        return cli;
    }
    match crate::engine::get() {
        Some(engine) => format!(
            "{} {}",
            quote(&engine.node.to_string_lossy()),
            quote(&engine.root.join("dist/open-mic.mjs").to_string_lossy())
        ),
        None => "open-mic".into(),
    }
}

/// `script` through `sh -c` with the person's PATH, in `dir`: its stdout when it succeeds, else its stderr.
pub fn run(script: &str, dir: &Path) -> Result<String, String> {
    run_with(script, dir, &[], None)
}

/// As `run`, with extra environment (a watch link's token stays out of the process list) and text for its stdin (a key).
pub fn run_with(
    script: &str,
    dir: &Path,
    env: &[(&str, &str)],
    stdin: Option<&str>,
) -> Result<String, String> {
    let mut child = Command::new("/bin/sh")
        .arg("-c")
        .arg(script)
        .env("PATH", login_path())
        .envs(env.iter().copied())
        .current_dir(dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| error.to_string())?;
    if let Some(mut pipe) = child.stdin.take() {
        if let Some(text) = stdin {
            let _ = pipe.write_all(text.as_bytes());
        }
    }
    let output = child
        .wait_with_output()
        .map_err(|error| error.to_string())?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if err.is_empty() {
            format!("exited with {}", output.status)
        } else {
            err
        })
    }
}
