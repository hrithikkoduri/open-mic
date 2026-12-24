//! A link that opened the app: openmic://audit?repo=owner/name, from an audit on open-mic.dev. Any page can send one, so
//! nothing is done with it here: it is kept until the page asks (it may not have loaded yet), and the page asks the user.
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct Opened(Mutex<Option<String>>);

pub fn arrived(app: &AppHandle, url: String) {
    if let Ok(mut kept) = app.state::<Opened>().0.lock() {
        *kept = Some(url);
    }
    let _ = app.emit("link-arrived", ());
}

/// The link that arrived, once.
#[tauri::command]
pub fn take_link(opened: State<Opened>) -> Option<String> {
    opened.0.lock().ok().and_then(|mut kept| kept.take())
}
