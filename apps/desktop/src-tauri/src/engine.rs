//! Open Mic's engine, carried in the app: the built package (CLI, MCP server, harness, skill, plugin files) and the
//! Node that runs it (scripts/bundle-engine.mjs puts both in the app's resources). So the person installs nothing:
//! no `npm install -g open-mic`, no Node. The package is copied to the app's data folder, because Claude Code and Codex
//! read it as a plugin and its .mcp.json must name this Node by its full path (the app's own folder is read-only).

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use tauri::{AppHandle, Manager};

pub struct Engine {
    pub node: PathBuf,
    /// The package's copy in the app's data folder: the plugin Claude Code and Codex read.
    pub root: PathBuf,
    /// Which build this is: changes with a new version of the app, or when the app is moved.
    stamp: String,
}

static ENGINE: OnceLock<Option<Engine>> = OnceLock::new();

/// Called once at start. With OPEN_MIC_CLI set (a checkout), or in a build without an engine, there is none and the
/// app runs `open-mic` as it is found.
pub fn init(app: &AppHandle) {
    ENGINE.get_or_init(|| {
        if std::env::var("OPEN_MIC_CLI").is_ok() {
            return None;
        }
        match install(app) {
            Ok(engine) => engine,
            Err(why) => {
                eprintln!("open mic: couldn't set up the carried engine: {why}");
                None
            }
        }
    });
}

pub fn get() -> Option<&'static Engine> {
    ENGINE.get().and_then(|e| e.as_ref())
}

fn stamp_of(node: &Path, package: &Path) -> Result<String, String> {
    let cli = fs::metadata(package.join("dist/open-mic.mjs")).map_err(|e| e.to_string())?;
    let modified = cli
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    Ok(format!("{}\n{}\n{}", node.display(), cli.len(), modified))
}

fn copy_dir(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(from).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let target = to.join(entry.file_name());
        if entry.file_type().map_err(|e| e.to_string())?.is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), &target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn install(app: &AppHandle) -> Result<Option<Engine>, String> {
    let carried = app
        .path()
        .resource_dir()
        .map_err(|e| e.to_string())?
        .join("engine");
    let node = carried.join("node");
    let package = carried.join("package");
    if !node.is_file() || !package.join("dist/open-mic.mjs").is_file() {
        return Ok(None);
    }
    let root = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("engine");
    let stamp = stamp_of(&node, &package)?;
    if fs::read_to_string(root.join(".stamp")).ok().as_deref() != Some(stamp.as_str()) {
        let _ = fs::remove_dir_all(&root);
        copy_dir(&package, &root)?;
        let mcp = serde_json::json!({ "mcpServers": { "open-mic": { "command": node, "args": ["${CLAUDE_PLUGIN_ROOT}/dist/open-mic-mcp.mjs"] } } });
        fs::write(
            root.join(".mcp.json"),
            serde_json::to_string_pretty(&mcp).map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string())?;
        fs::write(root.join(".stamp"), &stamp).map_err(|e| e.to_string())?;
    }
    Ok(Some(Engine { node, root, stamp }))
}

impl Engine {
    fn plugin_stamp(&self) -> PathBuf {
        self.root.join(".plugin-stamp")
    }
    /// Has this build's package been added to Claude Code or Codex already?
    pub fn plugin_current(&self) -> bool {
        fs::read_to_string(self.plugin_stamp()).ok().as_deref() == Some(self.stamp.as_str())
    }
    pub fn mark_plugin(&self) {
        let _ = fs::write(self.plugin_stamp(), &self.stamp);
    }
}
