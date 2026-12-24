//! Terminals in the window: the agent (Claude Code or Codex) and the Run view each run in a real PTY here, drawn by
//! xterm.js in the page. Output goes to the page as events; keys come back as commands.

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

use crate::shell;

struct Term {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
pub struct Terminals {
    next: AtomicU32,
    open: Mutex<HashMap<u32, Term>>,
}

#[derive(Clone, Serialize)]
struct Data {
    id: u32,
    data: String,
}

#[derive(Clone, Serialize)]
struct Exit {
    id: u32,
}

/// The longest prefix of `bytes` that is whole UTF-8; the rest waits for the next read (a character split across reads).
fn whole_utf8(bytes: &[u8]) -> usize {
    match std::str::from_utf8(bytes) {
        Ok(_) => bytes.len(),
        Err(e) if e.error_len().is_none() => e.valid_up_to(),
        Err(_) => bytes.len(),
    }
}

/// Starts `command` (a shell line) in `cwd` on a new PTY; its output arrives as `pty://data` events, its end as `pty://exit`.
#[tauri::command]
pub fn pty_open(
    app: AppHandle,
    terms: State<'_, Terminals>,
    command: String,
    cwd: String,
    cols: u16,
    rows: u16,
) -> Result<u32, String> {
    let pair = native_pty_system()
        .openpty(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;
    let mut cmd = CommandBuilder::new("/bin/sh");
    cmd.args(["-c", &command]);
    cmd.cwd(&cwd);
    cmd.env("PATH", shell::login_path());
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env("OPEN_MIC_WINDOW", "1"); // the agent's Open Mic tools know a panel runs beside it (window-note.ts)
    cmd.env("OPEN_MIC_APP", "1"); // and that it is this app, which shows the audit itself
    if let Ok(home) = std::env::var("HOME") {
        cmd.env("HOME", home);
    }
    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("couldn't start {command}: {e}"))?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let id = terms.next.fetch_add(1, Ordering::SeqCst) + 1;
    terms.open.lock().unwrap().insert(
        id,
        Term {
            master: pair.master,
            writer,
            child,
        },
    );
    std::thread::spawn(move || {
        let mut pending = Vec::<u8>::new();
        let mut chunk = [0u8; 16384];
        loop {
            match reader.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    pending.extend_from_slice(&chunk[..n]);
                    let whole = whole_utf8(&pending);
                    let text = String::from_utf8_lossy(&pending[..whole]).to_string();
                    pending.drain(..whole);
                    let _ = app.emit("pty://data", Data { id, data: text });
                }
            }
        }
        let _ = app.emit("pty://exit", Exit { id });
    });
    Ok(id)
}

#[tauri::command]
pub fn pty_write(terms: State<'_, Terminals>, id: u32, data: String) -> Result<(), String> {
    let mut open = terms.open.lock().unwrap();
    let term = open.get_mut(&id).ok_or("that terminal is closed")?;
    term.writer
        .write_all(data.as_bytes())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn pty_resize(
    terms: State<'_, Terminals>,
    id: u32,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let open = terms.open.lock().unwrap();
    let term = open.get(&id).ok_or("that terminal is closed")?;
    term.master
        .resize(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())
}

/// Stops what runs in the terminal (the agent on the laptop stops; one on the playground computer keeps running there).
#[tauri::command]
pub fn pty_close(terms: State<'_, Terminals>, id: u32) {
    if let Some(mut term) = terms.open.lock().unwrap().remove(&id) {
        let _ = term.child.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::whole_utf8;

    #[test]
    fn keeps_a_character_split_across_reads_for_the_next_read() {
        let snowman = "a☃".as_bytes();
        assert_eq!(whole_utf8(&snowman[..2]), 1);
        assert_eq!(whole_utf8(snowman), snowman.len());
    }
}
