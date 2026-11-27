use std::{fs, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Manager};

pub struct RecentFiles(pub Mutex<Vec<String>>);

fn storage_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("recent-files.json"))
        .map_err(|e| e.to_string())
}

pub fn load(app: &AppHandle) -> RecentFiles {
    let paths = storage_path(app)
        .ok()
        .and_then(|p| fs::read(p).ok())
        .and_then(|bytes| serde_json::from_slice::<Vec<String>>(&bytes).ok())
        .unwrap_or_default();
    RecentFiles(Mutex::new(paths.into_iter().take(10).collect()))
}

fn persist(app: &AppHandle, paths: &[String]) -> Result<(), String> {
    let target = storage_path(app)?;
    fs::create_dir_all(target.parent().ok_or("Invalid history path")?)
        .map_err(|e| e.to_string())?;
    let temporary = target.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(
        &temporary,
        serde_json::to_vec(paths).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    fs::rename(temporary, target).map_err(|e| e.to_string())
}

pub fn promote(paths: &mut Vec<String>, path: String) {
    paths.retain(|entry| entry != &path);
    paths.insert(0, path);
    paths.truncate(10);
}

#[tauri::command]
pub fn record_recent_file(app: AppHandle, path: String) -> Result<(), String> {
    let canonical = fs::canonicalize(path).map_err(|e| e.to_string())?;
    if !canonical.is_file() {
        return Err("Not a file".into());
    }
    let path = canonical.to_string_lossy().into_owned();
    let state = app.state::<RecentFiles>();
    let mut paths = state.0.lock().map_err(|e| e.to_string())?;
    if paths.first() == Some(&path) {
        return Ok(());
    }
    let mut next = paths.clone();
    promote(&mut next, path);
    persist(&app, &next)?;
    *paths = next;
    drop(paths);
    app.set_menu(crate::menu::build_menu(&app).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn clear(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<RecentFiles>();
    let mut paths = state.0.lock().map_err(|e| e.to_string())?;
    persist(app, &[])?;
    paths.clear();
    drop(paths);
    app.set_menu(crate::menu::build_menu(app).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::promote;
    #[test]
    fn newest_first_unique_and_bounded() {
        let mut paths = Vec::new();
        for i in 0..15 {
            promote(&mut paths, format!("{i}.mmd"));
        }
        assert_eq!(paths.len(), 10);
        promote(&mut paths, "10.mmd".into());
        assert_eq!(paths[0], "10.mmd");
        assert_eq!(paths.len(), 10);
        assert_eq!(paths.iter().filter(|p| *p == "10.mmd").count(), 1);
    }
}
