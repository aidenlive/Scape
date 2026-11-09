//! Scape desktop shell (macOS first; also builds for Windows/Linux).
//!
//! The UI is the same web build as the browser app. Native responsibilities:
//!  - a window with an overlay title bar that matches the app chrome;
//!  - receiving audio files from Finder ("Open With", drag onto the Dock icon,
//!    or command-line arguments) and handing them to the web app;
//!  - reading exactly those files — `read_file` refuses any path the user did
//!    not explicitly open, so the webview cannot read arbitrary files.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tauri::{Emitter, Manager, State};

const AUDIO_EXTENSIONS: &[&str] = &[
    "wav", "wave", "aif", "aiff", "aifc", "flac", "mp3", "m4a", "alac", "caf", "ogg", "oga", "opus", "wv", "ape", "aac",
];
const OPEN_EVENT: &str = "scape://open-files";
const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024 * 1024;

#[derive(Default)]
struct OpenFiles {
    /// Paths the user opened with Scape; the only paths `read_file` serves.
    allowed: Mutex<HashSet<PathBuf>>,
    /// Paths received before the web app was ready to listen.
    pending: Mutex<Vec<String>>,
    ready: AtomicBool,
}

fn is_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn canonical(path: &Path) -> Option<PathBuf> {
    let p = std::fs::canonicalize(path).ok()?;
    (p.is_file() && is_audio(&p)).then_some(p)
}

/// Register opened paths and deliver them to the web app (now or when it is ready).
fn deliver(app: &tauri::AppHandle, paths: Vec<PathBuf>) {
    let state = app.state::<OpenFiles>();
    let mut out = Vec::new();
    {
        let mut allowed = state.allowed.lock().unwrap();
        for p in paths.iter().filter_map(|p| canonical(p)) {
            out.push(p.to_string_lossy().into_owned());
            allowed.insert(p);
        }
    }
    if out.is_empty() {
        return;
    }
    if state.ready.load(Ordering::SeqCst) {
        let _ = app.emit(OPEN_EVENT, out);
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    } else {
        state.pending.lock().unwrap().extend(out);
    }
}

/// Files opened before the UI loaded. Calling this marks the UI as ready.
#[tauri::command]
fn pending_open_files(state: State<'_, OpenFiles>) -> Vec<String> {
    state.ready.store(true, Ordering::SeqCst);
    std::mem::take(&mut *state.pending.lock().unwrap())
}

/// Read a file the user opened with Scape. Returned as a raw ArrayBuffer.
#[tauri::command]
fn read_file(path: String, state: State<'_, OpenFiles>) -> Result<tauri::ipc::Response, String> {
    let p = std::fs::canonicalize(&path).map_err(|_| "File not found.".to_string())?;
    if !state.allowed.lock().unwrap().contains(&p) {
        return Err("Scape can only read files you opened with it.".into());
    }
    let meta = std::fs::metadata(&p).map_err(|e| e.to_string())?;
    if meta.len() > MAX_FILE_BYTES {
        return Err("This file is too large to import.".into());
    }
    let bytes = std::fs::read(&p).map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(OpenFiles::default())
        .invoke_handler(tauri::generate_handler![read_file, pending_open_files])
        .setup(|app| {
            // Files passed on the command line (Windows/Linux "Open with", `open -a Scape file.wav`).
            let args: Vec<PathBuf> = std::env::args_os().skip(1).map(PathBuf::from).collect();
            deliver(app.handle(), args);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Scape")
        .run(|_app, _event| {
            // macOS delivers Finder opens (and Dock drops) as RunEvent::Opened.
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            if let tauri::RunEvent::Opened { urls } = _event {
                let paths = urls.into_iter().filter_map(|u| u.to_file_path().ok()).collect();
                deliver(_app, paths);
            }
        });
}
